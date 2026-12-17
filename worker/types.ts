export interface AppEnv extends Env {
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  SESSION_SECRET?: string;
  MAIL_KV?: KVNamespace;
}

export interface UserProfile {
  email: string;
  name: string;
  picture?: string;
}

export interface SessionData {
  accessToken: string;
  refreshToken?: string;
  expiresAt: number;
  user: UserProfile;
}

export interface AccountsStore {
  activeEmail: string;
  accounts: Record<string, SessionData>;
}

export interface PinLockConfig {
  pinHash: string;
  salt: string;
  version: string;
  failedAttempts: number;
  lockedUntil: number | null;
  updatedAt: number;
}

export interface PinUnlockToken {
  version: string;
  unlockedAt: number;
}

export interface GmailHeader {
  name: string;
  value: string;
}

export interface GmailMessagePart {
  partId?: string;
  mimeType?: string;
  filename?: string;
  headers?: GmailHeader[];
  body?: {
    attachmentId?: string;
    size?: number;
    data?: string;
  };
  parts?: GmailMessagePart[];
}

export interface GmailAttachment {
  attachmentId: string;
  filename: string;
  mimeType: string;
  size: number;
  contentId?: string;
}
