export interface UserProfile {
  email: string;
  name: string;
  picture?: string;
}

export interface AuthState {
  authenticated: boolean;
  configured: boolean;
  user: UserProfile | null;
  accounts: UserProfile[];
  pinEnabled: boolean;
  pinLocked: boolean;
  retryAfterSeconds?: number;
}

export interface MessageSummary {
  id: string;
  threadId: string;
  labelIds: string[];
  snippet: string;
  internalDate: string;
  from: string;
  to: string;
  subject: string;
  date: string;
  isUnread: boolean;
  isStarred: boolean;
}

export interface GmailAttachment {
  attachmentId: string;
  filename: string;
  mimeType: string;
  size: number;
  contentId?: string;
}

export interface MessageDetail extends MessageSummary {
  cc: string;
  messageIdHeader: string;
  referencesHeader: string;
  html: string;
  text: string;
  attachments: GmailAttachment[];
}

export type MessageAction =
  | 'markRead'
  | 'markUnread'
  | 'star'
  | 'unstar'
  | 'archive'
  | 'trash'
  | 'untrash';
