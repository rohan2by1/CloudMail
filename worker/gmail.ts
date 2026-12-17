import { fromBase64Url, toBase64Url } from './crypto';
import type { AppEnv, GmailAttachment, GmailHeader, GmailMessagePart, SessionData } from './types';

const GMAIL_API_BASE = 'https://gmail.googleapis.com/gmail/v1/users/me';
const textDecoder = new TextDecoder();
const textEncoder = new TextEncoder();

export class GmailAuthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'GmailAuthError';
  }
}

export async function ensureValidSession(
  session: SessionData,
  env: AppEnv
): Promise<{ session: SessionData; refreshed: boolean }> {
  if (session.expiresAt > Date.now() + 60_000) {
    return { session, refreshed: false };
  }

  if (!session.refreshToken || !env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) {
    throw new GmailAuthError('Session expired and cannot be refreshed');
  }

  const body = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID,
    client_secret: env.GOOGLE_CLIENT_SECRET,
    refresh_token: session.refreshToken,
    grant_type: 'refresh_token',
  });

  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });

  if (!tokenRes.ok) {
    throw new GmailAuthError('Failed to refresh Google access token');
  }

  const tokenJson = (await tokenRes.json()) as {
    access_token: string;
    expires_in: number;
    refresh_token?: string;
  };

  const updated: SessionData = {
    ...session,
    accessToken: tokenJson.access_token,
    refreshToken: tokenJson.refresh_token ?? session.refreshToken,
    expiresAt: Date.now() + tokenJson.expires_in * 1000,
  };

  return { session: updated, refreshed: true };
}

export async function gmailFetch(
  accessToken: string,
  path: string,
  init?: RequestInit
): Promise<Response> {
  const headers = new Headers(init?.headers);
  headers.set('Authorization', `Bearer ${accessToken}`);
  if (init?.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  return fetch(`${GMAIL_API_BASE}${path}`, {
    ...init,
    headers,
  });
}

export function getHeader(headers: GmailHeader[] | undefined, name: string): string {
  if (!headers) return '';
  const target = name.toLowerCase();
  return headers.find((h) => h.name.toLowerCase() === target)?.value ?? '';
}

export function decodeBase64UrlText(data?: string): string {
  if (!data) return '';
  try {
    return textDecoder.decode(fromBase64Url(data));
  } catch {
    return '';
  }
}

export function extractMessageContent(payload?: GmailMessagePart): {
  html: string;
  text: string;
  attachments: GmailAttachment[];
} {
  let html = '';
  let text = '';
  const attachments: GmailAttachment[] = [];

  function walk(part?: GmailMessagePart) {
    if (!part) return;

    const mime = (part.mimeType ?? '').toLowerCase();
    const filename = part.filename ?? '';
    const contentId = part.headers?.find((header) => header.name.toLowerCase() === 'content-id')?.value
      ?.trim()
      .replace(/^<|>$/g, '');

    if (part.body?.attachmentId && (filename || contentId)) {
      attachments.push({
        attachmentId: part.body.attachmentId,
        filename: filename || contentId || 'inline-image',
        mimeType: part.mimeType || 'application/octet-stream',
        size: part.body.size ?? 0,
        contentId,
      });
    } else if (mime === 'text/html' && part.body?.data && !html) {
      html = decodeBase64UrlText(part.body.data);
    } else if (mime === 'text/plain' && part.body?.data && !text) {
      text = decodeBase64UrlText(part.body.data);
    }

    if (part.parts) {
      for (const child of part.parts) {
        walk(child);
      }
    }
  }

  walk(payload);
  return { html, text, attachments };
}

function encodeMimeHeaderWord(value: string): string {
  // Encode non-ASCII header values using RFC 2047 UTF-8 Base64
  if (/^[\x20-\x7E]*$/.test(value)) {
    return value;
  }
  const bytes = textEncoder.encode(value);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return `=?UTF-8?B?${btoa(binary)}?=`;
}

export function buildRawMimeEmail(opts: {
  from: string;
  to: string;
  cc?: string;
  subject: string;
  body: string;
  inReplyTo?: string;
  references?: string;
}): string {
  const lines: string[] = [
    `From: ${opts.from}`,
    `To: ${opts.to}`,
  ];

  if (opts.cc?.trim()) {
    lines.push(`Cc: ${opts.cc.trim()}`);
  }

  lines.push(`Subject: ${encodeMimeHeaderWord(opts.subject)}`);

  if (opts.inReplyTo?.trim()) {
    lines.push(`In-Reply-To: ${opts.inReplyTo.trim()}`);
  }
  if (opts.references?.trim()) {
    lines.push(`References: ${opts.references.trim()}`);
  }

  lines.push('MIME-Version: 1.0');
  lines.push('Content-Type: text/plain; charset="UTF-8"');
  lines.push('Content-Transfer-Encoding: base64');
  lines.push('');

  const bodyBytes = textEncoder.encode(opts.body);
  let binary = '';
  for (let i = 0; i < bodyBytes.length; i++) {
    binary += String.fromCharCode(bodyBytes[i]);
  }
  lines.push(btoa(binary));

  const raw = lines.join('\r\n');
  return toBase64Url(textEncoder.encode(raw));
}
