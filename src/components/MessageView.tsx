import {
  Archive,
  ArrowLeft,
  Download,
  Mail,
  MailOpen,
  Paperclip,
  Reply,
  Star,
  Trash2,
} from 'lucide-react';
import type { MessageAction, MessageDetail } from '../types';

interface MessageViewProps {
  message: MessageDetail;
  onBack: () => void;
  onAction: (id: string, action: MessageAction) => Promise<void>;
  onReply: (message: MessageDetail) => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function senderInitials(from: string): string {
  const clean = from.replace(/<[^>]+>/g, '').replace(/"/g, '').trim();
  const parts = clean.split(/\s+/);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return clean.slice(0, 2).toUpperCase() || '?';
}

function buildSandboxedHtml(html: string): string {
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<base target="_blank" />
<style>
  body {
    margin: 0;
    padding: 0;
    font-family: -apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", Roboto, sans-serif;
    font-size: 14px;
    line-height: 1.6;
    color: #18181b;
    word-break: break-word;
  }
  img { max-width: 100%; height: auto; }
  a { color: #2563eb; }
</style>
</head>
<body>${html}</body>
</html>`;
}

export function MessageView({ message, onBack, onAction, onReply }: MessageViewProps) {
  const isTrash = message.labelIds.includes('TRASH');

  return (
    <div className="flex h-full flex-col bg-white">
      {/* Slim Action Toolbar */}
      <div className="flex h-12 shrink-0 items-center justify-between border-b border-zinc-200 px-4">
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={onBack}
            className="mr-1 rounded-md p-1.5 text-zinc-600 hover:bg-zinc-100 lg:hidden"
            title="Back to list"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => onAction(message.id, 'archive')}
            className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900"
            title="Archive"
          >
            <Archive className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Archive</span>
          </button>

          <button
            type="button"
            onClick={() => onAction(message.id, isTrash ? 'untrash' : 'trash')}
            className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium text-zinc-600 hover:bg-red-50 hover:text-red-600"
            title={isTrash ? 'Restore' : 'Trash'}
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">{isTrash ? 'Restore' : 'Trash'}</span>
          </button>

          <button
            type="button"
            onClick={() => onAction(message.id, message.isUnread ? 'markRead' : 'markUnread')}
            className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900"
            title={message.isUnread ? 'Mark read' : 'Mark unread'}
          >
            {message.isUnread ? <MailOpen className="h-3.5 w-3.5" /> : <Mail className="h-3.5 w-3.5" />}
            <span className="hidden sm:inline">
              {message.isUnread ? 'Read' : 'Unread'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => onAction(message.id, message.isStarred ? 'unstar' : 'star')}
            className="rounded-md p-1.5 text-zinc-500 hover:bg-zinc-100"
            title={message.isStarred ? 'Unstar' : 'Star'}
          >
            <Star
              className={`h-3.5 w-3.5 ${
                message.isStarred ? 'fill-amber-400 text-amber-400' : 'text-zinc-400'
              }`}
            />
          </button>
        </div>

        <button
          type="button"
          onClick={() => onReply(message)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-zinc-800"
        >
          <Reply className="h-3.5 w-3.5" />
          Reply
        </button>
      </div>

      {/* Email Header & Body */}
      <div className="flex flex-1 flex-col overflow-y-auto px-6 py-5">
        <h1 className="text-lg font-semibold tracking-tight text-zinc-950">{message.subject}</h1>

        <div className="mt-4 flex items-start justify-between gap-4 border-b border-zinc-100 pb-4">
          <div className="flex min-w-0 items-start gap-3">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-zinc-100 text-xs font-semibold text-zinc-700 ring-1 ring-zinc-200/80">
              {senderInitials(message.from)}
            </div>
            <div className="min-w-0 space-y-0.5 text-xs">
              <div className="truncate font-semibold text-zinc-900">{message.from}</div>
              <div className="truncate text-zinc-500">To: {message.to}</div>
              {message.cc && <div className="truncate text-zinc-500">Cc: {message.cc}</div>}
            </div>
          </div>
          <div className="shrink-0 text-[11px] tabular-nums text-zinc-400">{message.date}</div>
        </div>

        {message.attachments.length > 0 && (
          <div className="mt-4 flex flex-wrap items-center gap-2 rounded-lg border border-zinc-200 bg-zinc-50/70 p-2.5">
            <Paperclip className="h-3.5 w-3.5 text-zinc-400" />
            {message.attachments.map((att) => {
              const href = `/api/gmail/messages/${encodeURIComponent(
                message.id
              )}/attachments/${encodeURIComponent(att.attachmentId)}?filename=${encodeURIComponent(
                att.filename
              )}&mimeType=${encodeURIComponent(att.mimeType)}`;
              return (
                <a
                  key={att.attachmentId}
                  href={href}
                  className="inline-flex items-center gap-1.5 rounded-md border border-zinc-200 bg-white px-2.5 py-1 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
                >
                  <Download className="h-3 w-3 text-zinc-500" />
                  <span className="max-w-[180px] truncate">{att.filename}</span>
                  <span className="text-[11px] tabular-nums text-zinc-400">
                    {formatBytes(att.size)}
                  </span>
                </a>
              );
            })}
          </div>
        )}

        <div className="mt-5 flex-1">
          {message.html ? (
            <iframe
              title="Email content"
              srcDoc={buildSandboxedHtml(message.html)}
              sandbox="allow-popups allow-popups-to-escape-sandbox"
              className="h-full min-h-[480px] w-full border-0"
            />
          ) : (
            <pre className="whitespace-pre-wrap font-sans text-[13px] leading-relaxed text-zinc-800">
              {message.text || message.snippet}
            </pre>
          )}
        </div>
      </div>
    </div>
  );
}
