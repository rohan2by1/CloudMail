import type { AuthState, MessageAction, MessageDetail, MessageSummary } from './types';

async function apiJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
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

export function logout(): Promise<{ ok: boolean }> {
  return apiJson<{ ok: boolean }>('/api/auth/logout', { method: 'POST' });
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
