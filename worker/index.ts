import { Hono } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import {
  decryptJson,
  encryptJson,
  fromBase64Url,
  generateRandomToken,
  hashPin,
  isValidFourDigitPin,
  timingSafeEqualStrings,
  verifyPinHash,
} from './crypto';
import {
  buildRawMimeEmail,
  ensureValidSession,
  extractMessageContent,
  getHeader,
  GmailAuthError,
  gmailFetch,
} from './gmail';
import type {
  AccountsStore,
  AppEnv,
  GmailHeader,
  GmailMessagePart,
  PinLockConfig,
  PinUnlockToken,
  SessionData,
  UserProfile,
} from './types';

const SESSION_COOKIE = 'gmail_session';
const STATE_COOKIE = 'oauth_state';
const PIN_CONFIG_COOKIE = 'gmail_pin_config';
const PIN_UNLOCK_COOKIE = 'gmail_pin_unlock';
const KV_LEGACY_SESSION_KEY = 'primary_session';
const KV_ACCOUNTS_KEY = 'accounts_store';
const KV_PIN_KEY = 'pin_lock_config';
const SESSION_MAX_AGE = 60 * 60 * 24 * 30; // 30 days
const PIN_MAX_FREE_ATTEMPTS = 5;

const GMAIL_SCOPES = [
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/gmail.send',
  'https://www.googleapis.com/auth/gmail.modify',
  'https://www.googleapis.com/auth/userinfo.email',
  'https://www.googleapis.com/auth/userinfo.profile',
].join(' ');

type Variables = {
  session: SessionData;
  store: AccountsStore;
};

const app = new Hono<{ Bindings: AppEnv; Variables: Variables }>();

// Structured JSON logging for Workers Observability
app.use('/api/*', async (c, next) => {
  const start = Date.now();
  await next();
  console.log(
    JSON.stringify({
      method: c.req.method,
      path: c.req.path,
      status: c.res.status,
      durationMs: Date.now() - start,
    })
  );
});

function isConfigured(env: AppEnv): boolean {
  return Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET && env.SESSION_SECRET);
}

function isHttps(url: string): boolean {
  return new URL(url).protocol === 'https:';
}

function getRedirectUri(requestUrl: string): string {
  const url = new URL(requestUrl);
  return `${url.origin}/api/auth/callback`;
}

async function saveStore(
  c: Parameters<typeof setCookie>[0],
  env: AppEnv,
  store: AccountsStore,
  secret: string
) {
  const encrypted = await encryptJson(store, secret);
  if (env.MAIL_KV) {
    await env.MAIL_KV.put(KV_ACCOUNTS_KEY, encrypted);
  }
  const activeSession = store.accounts[store.activeEmail];
  if (activeSession) {
    const cookieEncrypted = await encryptJson(activeSession, secret);
    setCookie(c, SESSION_COOKIE, cookieEncrypted, {
      httpOnly: true,
      secure: isHttps(c.req.url),
      sameSite: 'Lax',
      path: '/',
      maxAge: SESSION_MAX_AGE,
    });
  }
}

async function loadStore(
  c: Parameters<typeof getCookie>[0],
  env: AppEnv,
  secret: string
): Promise<AccountsStore | null> {
  if (env.MAIL_KV) {
    const kvEncrypted = await env.MAIL_KV.get(KV_ACCOUNTS_KEY);
    if (kvEncrypted) {
      const parsed = await decryptJson<AccountsStore>(kvEncrypted, secret);
      if (parsed && Object.keys(parsed.accounts).length > 0) {
        return parsed;
      }
    }

    // Migrate legacy single-account KV session if present
    const legacyEncrypted = await env.MAIL_KV.get(KV_LEGACY_SESSION_KEY);
    if (legacyEncrypted) {
      const legacy = await decryptJson<SessionData>(legacyEncrypted, secret);
      if (legacy) {
        const migrated: AccountsStore = {
          activeEmail: legacy.user.email,
          accounts: { [legacy.user.email]: legacy },
        };
        await saveStore(c, env, migrated, secret);
        await env.MAIL_KV.delete(KV_LEGACY_SESSION_KEY);
        return migrated;
      }
    }
  }

  // Fallback to cookie session (and migrate to KV if bound)
  const raw = getCookie(c, SESSION_COOKIE);
  if (!raw) return null;
  const cookieSession = await decryptJson<SessionData>(raw, secret);
  if (!cookieSession) return null;

  const store: AccountsStore = {
    activeEmail: cookieSession.user.email,
    accounts: { [cookieSession.user.email]: cookieSession },
  };
  if (env.MAIL_KV) {
    await saveStore(c, env, store, secret);
  }
  return store;
}

function getAccountList(store: AccountsStore): UserProfile[] {
  return Object.values(store.accounts).map((s) => s.user);
}

async function readJsonBody<T>(c: { req: { json: <J>() => Promise<J> } }): Promise<T | null> {
  try {
    return (await c.req.json()) as T;
  } catch {
    return null;
  }
}

async function savePinConfig(
  c: Parameters<typeof setCookie>[0],
  env: AppEnv,
  config: PinLockConfig,
  secret: string
) {
  const encrypted = await encryptJson(config, secret);
  if (env.MAIL_KV) {
    await env.MAIL_KV.put(KV_PIN_KEY, encrypted);
  }
  setCookie(c, PIN_CONFIG_COOKIE, encrypted, {
    httpOnly: true,
    secure: isHttps(c.req.url),
    sameSite: 'Lax',
    path: '/',
    maxAge: SESSION_MAX_AGE,
  });
}

async function loadPinConfig(
  c: Parameters<typeof getCookie>[0],
  env: AppEnv,
  secret: string
): Promise<PinLockConfig | null> {
  if (env.MAIL_KV) {
    const kvEncrypted = await env.MAIL_KV.get(KV_PIN_KEY);
    if (kvEncrypted) {
      const parsed = await decryptJson<PinLockConfig>(kvEncrypted, secret);
      if (parsed && parsed.pinHash && parsed.salt && parsed.version) {
        return parsed;
      }
    }
  }

  const raw = getCookie(c, PIN_CONFIG_COOKIE);
  if (!raw) return null;
  const parsed = await decryptJson<PinLockConfig>(raw, secret);
  if (!parsed || !parsed.pinHash || !parsed.salt || !parsed.version) return null;

  if (env.MAIL_KV) {
    await env.MAIL_KV.put(KV_PIN_KEY, raw);
  }
  return parsed;
}

async function clearPinConfig(c: Parameters<typeof deleteCookie>[0], env: AppEnv) {
  if (env.MAIL_KV) {
    await env.MAIL_KV.delete(KV_PIN_KEY);
  }
  deleteCookie(c, PIN_CONFIG_COOKIE, { path: '/' });
  deleteCookie(c, PIN_UNLOCK_COOKIE, { path: '/' });
}

async function setPinUnlockCookie(
  c: Parameters<typeof setCookie>[0],
  version: string,
  secret: string
) {
  const token: PinUnlockToken = { version, unlockedAt: Date.now() };
  const encrypted = await encryptJson(token, secret);
  setCookie(c, PIN_UNLOCK_COOKIE, encrypted, {
    httpOnly: true,
    secure: isHttps(c.req.url),
    sameSite: 'Lax',
    path: '/',
  });
}

async function isPinUnlocked(
  c: Parameters<typeof getCookie>[0],
  config: PinLockConfig,
  secret: string
): Promise<boolean> {
  const raw = getCookie(c, PIN_UNLOCK_COOKIE);
  if (!raw) return false;
  const token = await decryptJson<PinUnlockToken>(raw, secret);
  return Boolean(token && token.version === config.version);
}

async function getPinState(
  c: Parameters<typeof getCookie>[0],
  env: AppEnv,
  secret: string
): Promise<{
  pinEnabled: boolean;
  pinLocked: boolean;
  config: PinLockConfig | null;
  retryAfterSeconds: number;
}> {
  const config = await loadPinConfig(c, env, secret);
  if (!config) {
    return { pinEnabled: false, pinLocked: false, config: null, retryAfterSeconds: 0 };
  }
  const unlocked = await isPinUnlocked(c, config, secret);
  const retryAfterSeconds =
    config.lockedUntil && Date.now() < config.lockedUntil
      ? Math.ceil((config.lockedUntil - Date.now()) / 1000)
      : 0;
  return {
    pinEnabled: true,
    pinLocked: !unlocked,
    config,
    retryAfterSeconds,
  };
}

function getCooldownMs(failedAttempts: number): number {
  if (failedAttempts < PIN_MAX_FREE_ATTEMPTS) return 0;
  if (failedAttempts === PIN_MAX_FREE_ATTEMPTS) return 30_000;
  if (failedAttempts === PIN_MAX_FREE_ATTEMPTS + 1) return 60_000;
  return 300_000;
}

async function verifyAndRecordPinAttempt(
  c: Parameters<typeof setCookie>[0],
  env: AppEnv,
  secret: string,
  config: PinLockConfig,
  pin: string
): Promise<
  | { ok: true; config: PinLockConfig }
  | {
      ok: false;
      status: 401 | 429;
      error: string;
      retryAfterSeconds: number;
      attemptsRemaining: number;
    }
> {
  const now = Date.now();
  if (config.lockedUntil && now < config.lockedUntil) {
    const retryAfterSeconds = Math.ceil((config.lockedUntil - now) / 1000);
    return {
      ok: false,
      status: 429,
      error: `Too many incorrect PIN attempts. Try again in ${retryAfterSeconds}s.`,
      retryAfterSeconds,
      attemptsRemaining: 0,
    };
  }

  const matches = await verifyPinHash(pin, config.salt, config.pinHash);
  if (!matches) {
    const failedAttempts = config.failedAttempts + 1;
    const cooldownMs = getCooldownMs(failedAttempts);
    const lockedUntil = cooldownMs > 0 ? now + cooldownMs : null;
    const updatedConfig: PinLockConfig = {
      ...config,
      failedAttempts,
      lockedUntil,
      updatedAt: now,
    };
    await savePinConfig(c, env, updatedConfig, secret);

    if (lockedUntil) {
      const retryAfterSeconds = Math.ceil(cooldownMs / 1000);
      return {
        ok: false,
        status: 429,
        error: `Too many incorrect PIN attempts. Try again in ${retryAfterSeconds}s.`,
        retryAfterSeconds,
        attemptsRemaining: 0,
      };
    }

    const attemptsRemaining = Math.max(PIN_MAX_FREE_ATTEMPTS - failedAttempts, 0);
    return {
      ok: false,
      status: 401,
      error:
        attemptsRemaining === 1
          ? 'Incorrect PIN. 1 attempt remaining before temporary lockout.'
          : `Incorrect PIN. ${attemptsRemaining} attempts remaining.`,
      retryAfterSeconds: 0,
      attemptsRemaining,
    };
  }

  if (config.failedAttempts > 0 || config.lockedUntil !== null) {
    const resetConfig: PinLockConfig = {
      ...config,
      failedAttempts: 0,
      lockedUntil: null,
      updatedAt: now,
    };
    await savePinConfig(c, env, resetConfig, secret);
    return { ok: true, config: resetConfig };
  }

  return { ok: true, config };
}

app.get('/api/health', async (c) => {
  const kvBound = Boolean(c.env.MAIL_KV);
  const kvHasSession = c.env.MAIL_KV
    ? Boolean((await c.env.MAIL_KV.get(KV_ACCOUNTS_KEY)) || (await c.env.MAIL_KV.get(KV_LEGACY_SESSION_KEY)))
    : false;
  return c.json({ ok: true, configured: isConfigured(c.env), kvBound, kvHasSession });
});

// Auth: check current user & connected accounts
app.get('/api/auth/me', async (c) => {
  const configured = isConfigured(c.env);
  if (!configured || !c.env.SESSION_SECRET) {
    return c.json({
      authenticated: false,
      configured: false,
      user: null,
      accounts: [],
      pinEnabled: false,
      pinLocked: false,
      retryAfterSeconds: 0,
    });
  }

  const store = await loadStore(c, c.env, c.env.SESSION_SECRET);
  if (!store || Object.keys(store.accounts).length === 0) {
    deleteCookie(c, SESSION_COOKIE, { path: '/' });
    return c.json({
      authenticated: false,
      configured: true,
      user: null,
      accounts: [],
      pinEnabled: false,
      pinLocked: false,
      retryAfterSeconds: 0,
    });
  }

  const pinState = await getPinState(c, c.env, c.env.SESSION_SECRET);
  if (pinState.pinLocked) {
    return c.json({
      authenticated: true,
      configured: true,
      user: null,
      accounts: [],
      pinEnabled: true,
      pinLocked: true,
      retryAfterSeconds: pinState.retryAfterSeconds,
    });
  }

  const requestedEmail = c.req.header('X-Account-Email');
  const activeSession =
    (requestedEmail && store.accounts[requestedEmail]) ||
    store.accounts[store.activeEmail] ||
    Object.values(store.accounts)[0];

  return c.json({
    authenticated: true,
    configured: true,
    user: activeSession.user,
    accounts: getAccountList(store),
    pinEnabled: pinState.pinEnabled,
    pinLocked: false,
    retryAfterSeconds: 0,
  });
});

// Auth: start Google OAuth 2.0 flow (supports adding additional accounts)
app.get('/api/auth/login', async (c) => {
  if (!isConfigured(c.env) || !c.env.SESSION_SECRET) {
    return c.json(
      {
        error:
          'Google OAuth is not configured. Set GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, and SESSION_SECRET.',
      },
      500
    );
  }

  const store = await loadStore(c, c.env, c.env.SESSION_SECRET);
  if (store && Object.keys(store.accounts).length > 0) {
    const pinState = await getPinState(c, c.env, c.env.SESSION_SECRET);
    if (pinState.pinLocked) {
      return c.redirect('/?pin_locked=1');
    }
  }

  const state = generateRandomToken(24);
  setCookie(c, STATE_COOKIE, state, {
    httpOnly: true,
    secure: isHttps(c.req.url),
    sameSite: 'Lax',
    path: '/',
    maxAge: 600,
  });

  const params = new URLSearchParams({
    client_id: c.env.GOOGLE_CLIENT_ID!,
    redirect_uri: getRedirectUri(c.req.url),
    response_type: 'code',
    scope: GMAIL_SCOPES,
    access_type: 'offline',
    prompt: 'select_account consent',
    state,
  });

  return c.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`);
});

// Auth: OAuth 2.0 callback
app.get('/api/auth/callback', async (c) => {
  if (!isConfigured(c.env)) {
    return c.redirect('/?auth_error=not_configured');
  }

  const error = c.req.query('error');
  if (error) {
    return c.redirect(`/?auth_error=${encodeURIComponent(error)}`);
  }

  const code = c.req.query('code');
  const state = c.req.query('state');
  const expectedState = getCookie(c, STATE_COOKIE);

  deleteCookie(c, STATE_COOKIE, { path: '/' });

  if (!code || !state || !expectedState || !(await timingSafeEqualStrings(state, expectedState))) {
    return c.redirect('/?auth_error=invalid_state');
  }

  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: c.env.GOOGLE_CLIENT_ID!,
      client_secret: c.env.GOOGLE_CLIENT_SECRET!,
      redirect_uri: getRedirectUri(c.req.url),
      grant_type: 'authorization_code',
    }).toString(),
  });

  if (!tokenRes.ok) {
    return c.redirect('/?auth_error=token_exchange_failed');
  }

  const tokenData = (await tokenRes.json()) as {
    access_token: string;
    refresh_token?: string;
    expires_in: number;
  };

  const userRes = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
    headers: { Authorization: `Bearer ${tokenData.access_token}` },
  });

  if (!userRes.ok) {
    return c.redirect('/?auth_error=userinfo_failed');
  }

  const userInfo = (await userRes.json()) as {
    email: string;
    name?: string;
    picture?: string;
  };

  const existingStore = await loadStore(c, c.env, c.env.SESSION_SECRET!);
  const previousAccount = existingStore?.accounts[userInfo.email];

  const newSession: SessionData = {
    accessToken: tokenData.access_token,
    refreshToken: tokenData.refresh_token ?? previousAccount?.refreshToken,
    expiresAt: Date.now() + tokenData.expires_in * 1000,
    user: {
      email: userInfo.email,
      name: userInfo.name || userInfo.email,
      picture: userInfo.picture,
    },
  };

  const updatedStore: AccountsStore = {
    activeEmail: userInfo.email,
    accounts: {
      ...(existingStore?.accounts ?? {}),
      [userInfo.email]: newSession,
    },
  };

  await saveStore(c, c.env, updatedStore, c.env.SESSION_SECRET!);
  return c.redirect('/');
});

// Auth: switch active account
app.post('/api/auth/switch', async (c) => {
  if (!isConfigured(c.env) || !c.env.SESSION_SECRET) {
    return c.json({ error: 'Not configured' }, 500);
  }
  const pinState = await getPinState(c, c.env, c.env.SESSION_SECRET);
  if (pinState.pinLocked) {
    return c.json({ error: 'Workspace is locked. Enter your 4-digit PIN.', locked: true }, 423);
  }
  const body = await readJsonBody<{ email?: string }>(c);
  const email = body?.email;
  if (!email) {
    return c.json({ error: 'Email is required' }, 400);
  }

  const store = await loadStore(c, c.env, c.env.SESSION_SECRET);
  if (!store || !store.accounts[email]) {
    return c.json({ error: 'Account not found' }, 404);
  }

  store.activeEmail = email;
  await saveStore(c, c.env, store, c.env.SESSION_SECRET);
  return c.json({
    ok: true,
    user: store.accounts[email].user,
    accounts: getAccountList(store),
  });
});

// Auth: remove a specific account (or all if no email provided)
app.post('/api/auth/logout', async (c) => {
  let emailToRemove: string | undefined;
  try {
    const body = (await c.req.json()) as { email?: string };
    emailToRemove = body?.email;
  } catch {
    // empty body means sign out all
  }

  if (emailToRemove && c.env.SESSION_SECRET) {
    const pinState = await getPinState(c, c.env, c.env.SESSION_SECRET);
    if (pinState.pinLocked) {
      return c.json({ error: 'Workspace is locked. Enter your 4-digit PIN.', locked: true }, 423);
    }
    const store = await loadStore(c, c.env, c.env.SESSION_SECRET);
    if (store && store.accounts[emailToRemove]) {
      delete store.accounts[emailToRemove];
      const remaining = Object.keys(store.accounts);
      if (remaining.length > 0) {
        if (store.activeEmail === emailToRemove) {
          store.activeEmail = remaining[0];
        }
        await saveStore(c, c.env, store, c.env.SESSION_SECRET);
        return c.json({
          ok: true,
          user: store.accounts[store.activeEmail].user,
          accounts: getAccountList(store),
        });
      }
    }
  }

  if (c.env.MAIL_KV) {
    await c.env.MAIL_KV.delete(KV_ACCOUNTS_KEY);
    await c.env.MAIL_KV.delete(KV_LEGACY_SESSION_KEY);
  }
  await clearPinConfig(c, c.env);
  deleteCookie(c, SESSION_COOKIE, { path: '/' });
  return c.json({ ok: true, user: null, accounts: [] });
});

// PIN Lock endpoints
app.post('/api/pin/setup', async (c) => {
  if (!isConfigured(c.env) || !c.env.SESSION_SECRET) {
    return c.json({ error: 'Server is not configured' }, 500);
  }
  const store = await loadStore(c, c.env, c.env.SESSION_SECRET);
  if (!store || Object.keys(store.accounts).length === 0) {
    return c.json({ error: 'Unauthorized' }, 401);
  }

  const existing = await loadPinConfig(c, c.env, c.env.SESSION_SECRET);
  if (existing) {
    return c.json({ error: 'PIN lock is already enabled' }, 409);
  }

  const body = await readJsonBody<{ pin?: unknown }>(c);
  if (!body || !isValidFourDigitPin(body.pin)) {
    return c.json({ error: 'PIN must be a 4-digit number.' }, 400);
  }

  const salt = generateRandomToken(16);
  const pinHash = await hashPin(body.pin, salt);
  const version = generateRandomToken(16);
  const config: PinLockConfig = {
    pinHash,
    salt,
    version,
    failedAttempts: 0,
    lockedUntil: null,
    updatedAt: Date.now(),
  };

  await savePinConfig(c, c.env, config, c.env.SESSION_SECRET);
  await setPinUnlockCookie(c, version, c.env.SESSION_SECRET);

  return c.json({ ok: true, pinEnabled: true, pinLocked: false });
});

app.post('/api/pin/unlock', async (c) => {
  if (!isConfigured(c.env) || !c.env.SESSION_SECRET) {
    return c.json({ error: 'Server is not configured' }, 500);
  }
  const store = await loadStore(c, c.env, c.env.SESSION_SECRET);
  if (!store || Object.keys(store.accounts).length === 0) {
    return c.json({ error: 'Unauthorized' }, 401);
  }

  const pinState = await getPinState(c, c.env, c.env.SESSION_SECRET);
  if (!pinState.config) {
    return c.json({ ok: true, pinEnabled: false, pinLocked: false });
  }

  const body = await readJsonBody<{ pin?: unknown }>(c);
  if (!body || !isValidFourDigitPin(body.pin)) {
    return c.json({ error: 'Enter a 4-digit PIN.' }, 400);
  }

  const result = await verifyAndRecordPinAttempt(
    c,
    c.env,
    c.env.SESSION_SECRET,
    pinState.config,
    body.pin
  );
  if (!result.ok) {
    return c.json(
      {
        error: result.error,
        retryAfterSeconds: result.retryAfterSeconds,
        attemptsRemaining: result.attemptsRemaining,
      },
      result.status
    );
  }

  await setPinUnlockCookie(c, result.config.version, c.env.SESSION_SECRET);
  return c.json({ ok: true, pinEnabled: true, pinLocked: false });
});

app.post('/api/pin/lock', async (c) => {
  if (!isConfigured(c.env) || !c.env.SESSION_SECRET) {
    return c.json({ error: 'Server is not configured' }, 500);
  }
  const store = await loadStore(c, c.env, c.env.SESSION_SECRET);
  if (!store || Object.keys(store.accounts).length === 0) {
    return c.json({ error: 'Unauthorized' }, 401);
  }

  deleteCookie(c, PIN_UNLOCK_COOKIE, { path: '/' });
  const config = await loadPinConfig(c, c.env, c.env.SESSION_SECRET);
  return c.json({ ok: true, pinEnabled: Boolean(config), pinLocked: Boolean(config) });
});

app.post('/api/pin/change', async (c) => {
  if (!isConfigured(c.env) || !c.env.SESSION_SECRET) {
    return c.json({ error: 'Server is not configured' }, 500);
  }
  const store = await loadStore(c, c.env, c.env.SESSION_SECRET);
  if (!store || Object.keys(store.accounts).length === 0) {
    return c.json({ error: 'Unauthorized' }, 401);
  }

  const pinState = await getPinState(c, c.env, c.env.SESSION_SECRET);
  if (!pinState.config) {
    return c.json({ error: 'PIN lock is not enabled.' }, 404);
  }
  if (pinState.pinLocked) {
    return c.json({ error: 'Workspace is locked. Unlock before changing your PIN.', locked: true }, 423);
  }

  const body = await readJsonBody<{ currentPin?: unknown; newPin?: unknown }>(c);
  if (!body || !isValidFourDigitPin(body.currentPin) || !isValidFourDigitPin(body.newPin)) {
    return c.json({ error: 'Current and new PINs must each be a 4-digit number.' }, 400);
  }

  const result = await verifyAndRecordPinAttempt(
    c,
    c.env,
    c.env.SESSION_SECRET,
    pinState.config,
    body.currentPin
  );
  if (!result.ok) {
    return c.json(
      {
        error: result.error,
        retryAfterSeconds: result.retryAfterSeconds,
        attemptsRemaining: result.attemptsRemaining,
      },
      result.status
    );
  }

  const salt = generateRandomToken(16);
  const pinHash = await hashPin(body.newPin, salt);
  const version = generateRandomToken(16);
  const nextConfig: PinLockConfig = {
    pinHash,
    salt,
    version,
    failedAttempts: 0,
    lockedUntil: null,
    updatedAt: Date.now(),
  };

  await savePinConfig(c, c.env, nextConfig, c.env.SESSION_SECRET);
  await setPinUnlockCookie(c, version, c.env.SESSION_SECRET);
  return c.json({ ok: true });
});

app.post('/api/pin/disable', async (c) => {
  if (!isConfigured(c.env) || !c.env.SESSION_SECRET) {
    return c.json({ error: 'Server is not configured' }, 500);
  }
  const store = await loadStore(c, c.env, c.env.SESSION_SECRET);
  if (!store || Object.keys(store.accounts).length === 0) {
    return c.json({ error: 'Unauthorized' }, 401);
  }

  const pinState = await getPinState(c, c.env, c.env.SESSION_SECRET);
  if (!pinState.config) {
    return c.json({ ok: true, pinEnabled: false, pinLocked: false });
  }
  if (pinState.pinLocked) {
    return c.json({ error: 'Workspace is locked. Unlock before disabling PIN lock.', locked: true }, 423);
  }

  const body = await readJsonBody<{ currentPin?: unknown }>(c);
  if (!body || !isValidFourDigitPin(body.currentPin)) {
    return c.json({ error: 'Enter your current 4-digit PIN.' }, 400);
  }

  const result = await verifyAndRecordPinAttempt(
    c,
    c.env,
    c.env.SESSION_SECRET,
    pinState.config,
    body.currentPin
  );
  if (!result.ok) {
    return c.json(
      {
        error: result.error,
        retryAfterSeconds: result.retryAfterSeconds,
        attemptsRemaining: result.attemptsRemaining,
      },
      result.status
    );
  }

  await clearPinConfig(c, c.env);
  return c.json({ ok: true, pinEnabled: false, pinLocked: false });
});

// Auth middleware for all /api/gmail/* routes
app.use('/api/gmail/*', async (c, next) => {
  if (!isConfigured(c.env) || !c.env.SESSION_SECRET) {
    return c.json({ error: 'Server is not configured' }, 500);
  }

  const store = await loadStore(c, c.env, c.env.SESSION_SECRET);
  if (!store || Object.keys(store.accounts).length === 0) {
    deleteCookie(c, SESSION_COOKIE, { path: '/' });
    return c.json({ error: 'Unauthorized' }, 401);
  }

  const pinState = await getPinState(c, c.env, c.env.SESSION_SECRET);
  if (pinState.pinLocked) {
    return c.json({ error: 'Workspace is locked. Enter your 4-digit PIN.', locked: true }, 423);
  }

  const requestedEmail = c.req.header('X-Account-Email');
  const targetEmail =
    requestedEmail && store.accounts[requestedEmail]
      ? requestedEmail
      : store.activeEmail && store.accounts[store.activeEmail]
        ? store.activeEmail
        : Object.keys(store.accounts)[0];

  const targetSession = store.accounts[targetEmail];

  try {
    const { session, refreshed } = await ensureValidSession(targetSession, c.env);
    if (refreshed) {
      store.accounts[targetEmail] = session;
      await saveStore(c, c.env, store, c.env.SESSION_SECRET);
    }
    c.set('session', session);
    c.set('store', store);
    await next();
  } catch (err) {
    if (err instanceof GmailAuthError) {
      delete store.accounts[targetEmail];
      const remaining = Object.keys(store.accounts);
      if (remaining.length > 0) {
        store.activeEmail = remaining[0];
        await saveStore(c, c.env, store, c.env.SESSION_SECRET);
      } else {
        if (c.env.MAIL_KV) {
          await c.env.MAIL_KV.delete(KV_ACCOUNTS_KEY);
        }
        deleteCookie(c, SESSION_COOKIE, { path: '/' });
      }
      return c.json({ error: err.message }, 401);
    }
    throw err;
  }
});

// List labels
app.get('/api/gmail/labels', async (c) => {
  const session = c.get('session');
  const res = await gmailFetch(session.accessToken, '/labels');
  if (!res.ok) {
    return c.json({ error: 'Failed to fetch labels' }, res.status as 400 | 401 | 403 | 500);
  }
  const data = (await res.json()) as {
    labels?: Array<{ id: string; name: string; type: string; messagesUnread?: number }>;
  };
  return c.json({ labels: data.labels ?? [] });
});

// List messages with metadata (capped at 20 per page for Workers Free 50-subrequest limit)
app.get('/api/gmail/messages', async (c) => {
  const session = c.get('session');
  const labelId = c.req.query('labelId') || 'INBOX';
  const q = c.req.query('q') || '';
  const pageToken = c.req.query('pageToken') || '';
  const requestedMax = Number(c.req.query('maxResults') || '20');
  const maxResults = Math.min(Math.max(Number.isFinite(requestedMax) ? requestedMax : 20, 1), 20);

  const params = new URLSearchParams({
    maxResults: String(maxResults),
  });
  if (labelId && labelId !== 'ALL') {
    params.append('labelIds', labelId);
  }
  if (q.trim()) {
    params.set('q', q.trim());
  }
  if (pageToken) {
    params.set('pageToken', pageToken);
  }

  const listRes = await gmailFetch(session.accessToken, `/messages?${params.toString()}`);
  if (!listRes.ok) {
    const errText = await listRes.text();
    return c.json({ error: 'Failed to list messages', details: errText }, 502);
  }

  const listData = (await listRes.json()) as {
    messages?: Array<{ id: string; threadId: string }>;
    nextPageToken?: string;
    resultSizeEstimate?: number;
  };

  const rawMessages = listData.messages ?? [];
  const metaParams = new URLSearchParams({
    format: 'metadata',
  });
  for (const h of ['From', 'To', 'Subject', 'Date']) {
    metaParams.append('metadataHeaders', h);
  }

  const details = await Promise.all(
    rawMessages.map(async (m) => {
      const msgRes = await gmailFetch(
        session.accessToken,
        `/messages/${encodeURIComponent(m.id)}?${metaParams.toString()}`
      );
      if (!msgRes.ok) return null;
      const msg = (await msgRes.json()) as {
        id: string;
        threadId: string;
        labelIds?: string[];
        snippet?: string;
        internalDate?: string;
        payload?: { headers?: GmailHeader[] };
      };
      const headers = msg.payload?.headers;
      return {
        id: msg.id,
        threadId: msg.threadId,
        labelIds: msg.labelIds ?? [],
        snippet: msg.snippet ?? '',
        internalDate: msg.internalDate ?? '',
        from: getHeader(headers, 'From'),
        to: getHeader(headers, 'To'),
        subject: getHeader(headers, 'Subject') || '(No subject)',
        date: getHeader(headers, 'Date'),
        isUnread: (msg.labelIds ?? []).includes('UNREAD'),
        isStarred: (msg.labelIds ?? []).includes('STARRED'),
      };
    })
  );

  return c.json({
    messages: details.filter((d): d is NonNullable<typeof d> => d !== null),
    nextPageToken: listData.nextPageToken ?? null,
    resultSizeEstimate: listData.resultSizeEstimate ?? 0,
  });
});

// Get full message details
app.get('/api/gmail/messages/:id', async (c) => {
  const session = c.get('session');
  const id = c.req.param('id');

  const res = await gmailFetch(
    session.accessToken,
    `/messages/${encodeURIComponent(id)}?format=full`
  );
  if (!res.ok) {
    return c.json({ error: 'Message not found' }, res.status === 404 ? 404 : 502);
  }

  const msg = (await res.json()) as {
    id: string;
    threadId: string;
    labelIds?: string[];
    snippet?: string;
    internalDate?: string;
    payload?: GmailMessagePart;
  };

  const headers = msg.payload?.headers;
  const { html, text, attachments } = extractMessageContent(msg.payload);

  return c.json({
    id: msg.id,
    threadId: msg.threadId,
    labelIds: msg.labelIds ?? [],
    snippet: msg.snippet ?? '',
    internalDate: msg.internalDate ?? '',
    from: getHeader(headers, 'From'),
    to: getHeader(headers, 'To'),
    cc: getHeader(headers, 'Cc'),
    subject: getHeader(headers, 'Subject') || '(No subject)',
    date: getHeader(headers, 'Date'),
    messageIdHeader: getHeader(headers, 'Message-ID'),
    referencesHeader: getHeader(headers, 'References'),
    isUnread: (msg.labelIds ?? []).includes('UNREAD'),
    isStarred: (msg.labelIds ?? []).includes('STARRED'),
    html,
    text,
    attachments,
  });
});

// Download attachment
app.get('/api/gmail/messages/:id/attachments/:attachmentId', async (c) => {
  const session = c.get('session');
  const id = c.req.param('id');
  const attachmentId = c.req.param('attachmentId');
  const filename = c.req.query('filename') || 'attachment';
  const mimeType = c.req.query('mimeType') || 'application/octet-stream';
  const inline = c.req.query('inline') === '1';
  const inlineImageTypes = /^image\/(?:png|jpeg|gif|webp|avif|bmp|tiff)$/i;
  if (inline && !inlineImageTypes.test(mimeType)) {
    return c.json({ error: 'Unsupported inline image type' }, 415);
  }

  const res = await gmailFetch(
    session.accessToken,
    `/messages/${encodeURIComponent(id)}/attachments/${encodeURIComponent(attachmentId)}`
  );
  if (!res.ok) {
    return c.json({ error: 'Attachment not found' }, 404);
  }

  const data = (await res.json()) as { data?: string };
  if (!data.data) {
    return c.json({ error: 'Empty attachment' }, 404);
  }

  const bytes = fromBase64Url(data.data);
  const safeFilename = filename.replace(/["\r\n]/g, '_');

  return new Response(bytes, {
    headers: {
      'Content-Type': mimeType,
      'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename="${safeFilename}"`,
      'X-Content-Type-Options': 'nosniff',
    },
  });
});

// Send email or reply
app.post('/api/gmail/messages/send', async (c) => {
  const session = c.get('session');
  const body = (await c.req.json()) as {
    to?: string;
    cc?: string;
    subject?: string;
    body?: string;
    threadId?: string;
    inReplyTo?: string;
    references?: string;
  };

  if (!body.to?.trim()) {
    return c.json({ error: 'Recipient (to) is required' }, 400);
  }

  const raw = buildRawMimeEmail({
    from: session.user.email,
    to: body.to.trim(),
    cc: body.cc,
    subject: body.subject?.trim() || '(No subject)',
    body: body.body ?? '',
    inReplyTo: body.inReplyTo,
    references: body.references,
  });

  const payload: { raw: string; threadId?: string } = { raw };
  if (body.threadId?.trim()) {
    payload.threadId = body.threadId.trim();
  }

  const res = await gmailFetch(session.accessToken, '/messages/send', {
    method: 'POST',
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    const errText = await res.text();
    return c.json({ error: 'Failed to send email', details: errText }, 502);
  }

  const sent = (await res.json()) as { id: string; threadId: string };
  return c.json({ ok: true, id: sent.id, threadId: sent.threadId });
});

// Modify message labels / trash
app.post('/api/gmail/messages/:id/modify', async (c) => {
  const session = c.get('session');
  const id = c.req.param('id');
  const { action } = (await c.req.json()) as {
    action?: 'markRead' | 'markUnread' | 'star' | 'unstar' | 'archive' | 'trash' | 'untrash';
  };

  if (!action) {
    return c.json({ error: 'Action is required' }, 400);
  }

  if (action === 'trash' || action === 'untrash') {
    const res = await gmailFetch(session.accessToken, `/messages/${encodeURIComponent(id)}/${action}`, {
      method: 'POST',
    });
    if (!res.ok) {
      return c.json({ error: `Failed to ${action} message` }, 502);
    }
    return c.json({ ok: true });
  }

  const addLabelIds: string[] = [];
  const removeLabelIds: string[] = [];

  switch (action) {
    case 'markRead':
      removeLabelIds.push('UNREAD');
      break;
    case 'markUnread':
      addLabelIds.push('UNREAD');
      break;
    case 'star':
      addLabelIds.push('STARRED');
      break;
    case 'unstar':
      removeLabelIds.push('STARRED');
      break;
    case 'archive':
      removeLabelIds.push('INBOX');
      break;
    default:
      return c.json({ error: 'Unsupported action' }, 400);
  }

  const res = await gmailFetch(session.accessToken, `/messages/${encodeURIComponent(id)}/modify`, {
    method: 'POST',
    body: JSON.stringify({ addLabelIds, removeLabelIds }),
  });

  if (!res.ok) {
    return c.json({ error: 'Failed to update message' }, 502);
  }

  return c.json({ ok: true });
});

export default app;
