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
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    font-size: 14px;
    line-height: 1.6;
    color: #1e293b;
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
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-3">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onBack}
            className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 md:hidden"
            title="Back to list"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => onAction(message.id, 'archive')}
            className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100"
            title="Archive"
          >
            <Archive className="h-4 w-4" />
            <span className="hidden sm:inline">Archive</span>
          </button>

          <button
            type="button"
            onClick={() => onAction(message.id, isTrash ? 'untrash' : 'trash')}
            className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-red-50 hover:text-red-600"
            title={isTrash ? 'Restore from Trash' : 'Move to Trash'}
          >
            <Trash2 className="h-4 w-4" />
            <span className="hidden sm:inline">{isTrash ? 'Restore' : 'Trash'}</span>
          </button>

          <button
            type="button"
            onClick={() => onAction(message.id, message.isUnread ? 'markRead' : 'markUnread')}
            className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100"
            title={message.isUnread ? 'Mark as read' : 'Mark as unread'}
          >
            {message.isUnread ? <MailOpen className="h-4 w-4" /> : <Mail className="h-4 w-4" />}
            <span className="hidden sm:inline">
              {message.isUnread ? 'Mark read' : 'Mark unread'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => onAction(message.id, message.isStarred ? 'unstar' : 'star')}
            className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100"
            title={message.isStarred ? 'Remove star' : 'Star message'}
          >
            <Star
              className={`h-4 w-4 ${
                message.isStarred ? 'fill-amber-400 text-amber-400' : 'text-slate-500'
              }`}
            />
          </button>
        </div>

        <button
          type="button"
          onClick={() => onReply(message)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
        >
          <Reply className="h-3.5 w-3.5" />
          Reply
        </button>
      </div>

      {/* Header & Body */}
      <div className="flex-1 overflow-y-auto p-6">
        <h1 className="text-xl font-semibold text-slate-900">{message.subject}</h1>

        <div className="mt-4 flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 pb-4 text-xs text-slate-600">
          <div className="space-y-1">
            <div>
              <span className="font-semibold text-slate-800">{message.from}</span>
            </div>
            <div>
              <span className="text-slate-400">To: </span>
              <span>{message.to}</span>
            </div>
            {message.cc && (
              <div>
                <span className="text-slate-400">Cc: </span>
                <span>{message.cc}</span>
              </div>
            )}
          </div>
          <div className="text-slate-500">{message.date}</div>
        </div>

        {message.attachments.length > 0 && (
          <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3">
            <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-slate-700">
              <Paperclip className="h-3.5 w-3.5" />
              Attachments ({message.attachments.length})
            </div>
            <div className="flex flex-wrap gap-2">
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
                    className="inline-flex items-center gap-2 rounded-lg bg-white px-3 py-1.5 text-xs font-medium text-slate-700 shadow-xs ring-1 ring-slate-200 hover:bg-slate-100"
                  >
                    <Download className="h-3.5 w-3.5 text-blue-600" />
                    <span className="max-w-[200px] truncate">{att.filename}</span>
                    <span className="text-slate-400">({formatBytes(att.size)})</span>
                  </a>
                );
              })}
            </div>
          </div>
        )}

        <div className="mt-5">
          {message.html ? (
            <iframe
              title="Email content"
              srcDoc={buildSandboxedHtml(message.html)}
              sandbox="allow-popups allow-popups-to-escape-sandbox"
              className="min-h-[420px] w-full border-0"
            />
          ) : (
            <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed text-slate-800">
              {message.text || message.snippet}
            </pre>
          )}
        </div>
      </div>
    </div>
  );
}
