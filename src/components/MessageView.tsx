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
import {
  extractSenderEmail,
  formatSender,
  getAvatarTone,
  getSenderInitials,
} from '../utils/sender';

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

function buildSandboxedHtml(html: string): string {
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<base target="_blank" />
<style>
  html, body {
    margin: 0;
    padding: 0;
    font-family: "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", Roboto, sans-serif;
    font-size: 14px;
    line-height: 1.65;
    color: #0f172a;
    background: #ffffff;
    word-break: break-word;
    overflow-x: auto;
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
  const senderName = formatSender(message.from);
  const senderEmail = extractSenderEmail(message.from);

  return (
    <div className="flex h-full flex-col bg-white dark:bg-zinc-950">
      {/* Toolbar */}
      <div className="flex h-13 shrink-0 items-center justify-between border-b border-slate-200 px-4 dark:border-zinc-800/80">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onBack}
            className="mr-1 rounded-lg p-1.5 text-slate-600 transition-colors hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:text-zinc-400 dark:hover:bg-zinc-800 lg:hidden"
            aria-label="Back to message list"
            title="Back to list"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => onAction(message.id, 'archive')}
            className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:text-zinc-400 dark:hover:bg-zinc-800/80 dark:hover:text-zinc-100"
            title="Archive (E)"
          >
            <Archive className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Archive</span>
          </button>

          <button
            type="button"
            onClick={() => onAction(message.id, isTrash ? 'untrash' : 'trash')}
            className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:bg-red-50 hover:text-red-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 dark:text-zinc-400 dark:hover:bg-red-950/50 dark:hover:text-red-400"
            title={isTrash ? 'Restore' : 'Trash (#)'}
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">{isTrash ? 'Restore' : 'Trash'}</span>
          </button>

          <div className="mx-1 h-4 w-px bg-slate-200 dark:bg-zinc-800" aria-hidden="true" />

          <button
            type="button"
            onClick={() => onAction(message.id, message.isUnread ? 'markRead' : 'markUnread')}
            className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:text-zinc-400 dark:hover:bg-zinc-800/80 dark:hover:text-zinc-100"
            title={message.isUnread ? 'Mark read' : 'Mark unread'}
          >
            {message.isUnread ? (
              <MailOpen className="h-3.5 w-3.5" />
            ) : (
              <Mail className="h-3.5 w-3.5" />
            )}
            <span className="hidden sm:inline">
              {message.isUnread ? 'Mark read' : 'Mark unread'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => onAction(message.id, message.isStarred ? 'unstar' : 'star')}
            aria-pressed={message.isStarred}
            aria-label={message.isStarred ? 'Remove star' : 'Star message'}
            className="rounded-lg p-1.5 text-slate-500 transition-colors hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:hover:bg-zinc-800/80"
            title={message.isStarred ? 'Unstar (S)' : 'Star (S)'}
          >
            <Star
              className={`h-3.5 w-3.5 transition-colors ${
                message.isStarred
                  ? 'fill-amber-400 text-amber-400'
                  : 'text-slate-400 dark:text-zinc-500'
              }`}
            />
          </button>
        </div>

        <button
          type="button"
          onClick={() => onReply(message)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-zinc-950"
        >
          <Reply className="h-3.5 w-3.5" />
          Reply
        </button>
      </div>

      {/* Email Header & Body */}
      <div className="flex-1 overflow-y-auto px-5 py-6 sm:px-8">
        <div className="mx-auto max-w-3xl">
          <h1 className="text-xl font-semibold leading-snug tracking-tight text-slate-950 dark:text-zinc-50">
            {message.subject || '(No subject)'}
          </h1>

          <div className="mt-4 flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4 dark:border-zinc-800/80">
            <div className="flex min-w-0 items-start gap-3">
              <div
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${getAvatarTone(
                  senderName
                )}`}
              >
                {getSenderInitials(senderName)}
              </div>
              <div className="min-w-0 space-y-0.5 text-xs">
                <div className="flex flex-wrap items-baseline gap-1.5">
                  <span className="font-semibold text-slate-900 dark:text-zinc-100">
                    {senderName}
                  </span>
                  {senderEmail && (
                    <span className="truncate text-[11px] text-slate-500 dark:text-zinc-400">
                      &lt;{senderEmail}&gt;
                    </span>
                  )}
                </div>
                <div className="truncate text-slate-500 dark:text-zinc-400">
                  To: {message.to}
                </div>
                {message.cc && (
                  <div className="truncate text-slate-500 dark:text-zinc-400">
                    Cc: {message.cc}
                  </div>
                )}
              </div>
            </div>
            <time className="shrink-0 text-[11px] tabular-nums text-slate-500 dark:text-zinc-400">
              {message.date}
            </time>
          </div>

          {message.attachments.length > 0 && (
            <div className="mt-4 flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-zinc-800 dark:bg-zinc-900/70">
              <Paperclip className="h-3.5 w-3.5 shrink-0 text-slate-400 dark:text-zinc-500" />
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
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:border-blue-300 hover:bg-blue-50/50 hover:text-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:border-blue-500/40 dark:hover:bg-zinc-700"
                  >
                    <Download className="h-3 w-3 text-slate-500 dark:text-zinc-400" />
                    <span className="max-w-[180px] truncate">{att.filename}</span>
                    <span className="text-[11px] tabular-nums text-slate-400 dark:text-zinc-500">
                      {formatBytes(att.size)}
                    </span>
                  </a>
                );
              })}
            </div>
          )}

          <div className="mt-5">
            {message.html ? (
              <div className="overflow-hidden rounded-xl border border-slate-200/90 bg-white p-4 dark:border-zinc-800">
                <iframe
                  title="Email content"
                  srcDoc={buildSandboxedHtml(message.html)}
                  sandbox="allow-popups allow-popups-to-escape-sandbox"
                  className="min-h-[580px] w-full border-0"
                />
              </div>
            ) : (
              <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed text-slate-800 dark:text-zinc-200">
                {message.text || message.snippet}
              </pre>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
