import type {
  AuthState,
  MessageAction,
  MessageDetail,
  MessageSummary,
  UserProfile,
} from './types';

let currentAccountEmail: string | null = null;

export function setActiveAccountHeader(email: string | null) {
  currentAccountEmail = email;
}

async function apiJson<T>(url: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  if (currentAccountEmail) {
    headers.set('X-Account-Email', currentAccountEmail);
  }
  const res = await fetch(url, { ...init, headers });
  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const err = (await res.json()) as { error?: string };
      if (err.error) message = err.error;
    } catch {
      // ignore non-json error
    }
    throw new Error(message);
  }
  return (await res.json()) as T;
}

export function fetchAuthMe(): Promise<AuthState> {
  return apiJson<AuthState>('/api/auth/me');
}

export function switchAccount(
  email: string
): Promise<{ ok: boolean; user: UserProfile; accounts: UserProfile[] }> {
  return apiJson('/api/auth/switch', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email }),
  });
}

export function logout(
  email?: string
): Promise<{ ok: boolean; user: UserProfile | null; accounts: UserProfile[] }> {
  return apiJson('/api/auth/logout', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(email ? { email } : {}),
  });
}

export function fetchMessages(params: {
  labelId: string;
  q?: string;
  pageToken?: string;
}): Promise<{
  messages: MessageSummary[];
  nextPageToken: string | null;
  resultSizeEstimate: number;
}> {
  const qs = new URLSearchParams({ labelId: params.labelId });
  if (params.q?.trim()) qs.set('q', params.q.trim());
  if (params.pageToken) qs.set('pageToken', params.pageToken);
  return apiJson(`/api/gmail/messages?${qs.toString()}`);
}

export function fetchMessageDetail(id: string): Promise<MessageDetail> {
  return apiJson<MessageDetail>(`/api/gmail/messages/${encodeURIComponent(id)}`);
}

export function modifyMessage(id: string, action: MessageAction): Promise<{ ok: boolean }> {
  return apiJson<{ ok: boolean }>(`/api/gmail/messages/${encodeURIComponent(id)}/modify`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action }),
  });
}

export function sendEmail(payload: {
  to: string;
  cc?: string;
  subject: string;
  body: string;
  threadId?: string;
  inReplyTo?: string;
  references?: string;
}): Promise<{ ok: boolean; id: string; threadId: string }> {
  return apiJson('/api/gmail/messages/send', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}
