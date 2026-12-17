import { useEffect, useRef, useState } from 'react';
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

function buildSandboxedHtml(
  html: string,
  messageId: string,
  attachments: MessageDetail['attachments']
): string {
  const inlineImageByContentId = new Map(
    attachments
      .filter((attachment) => attachment.contentId && attachment.mimeType.toLowerCase().startsWith('image/'))
      .map((attachment) => [attachment.contentId!.toLowerCase(), attachment])
  );
  const htmlWithInlineImages = html.replace(
    /(\bsrc\s*=\s*)(["'])cid:([^"']+)\2/gi,
    (match, prefix: string, quote: string, rawContentId: string) => {
      let contentId = rawContentId;
      try {
        contentId = decodeURIComponent(contentId);
      } catch {
        // Keep the original Content-ID if it contains malformed escaping.
      }
      const attachment = inlineImageByContentId.get(contentId.replace(/^<|>$/g, '').toLowerCase());
      if (!attachment) return match;

      const src = `/api/gmail/messages/${encodeURIComponent(messageId)}/attachments/${encodeURIComponent(
        attachment.attachmentId
      )}?mimeType=${encodeURIComponent(attachment.mimeType)}&inline=1`;
      return `${prefix}${quote}${src}${quote}`;
    }
  );

  return `<!doctype html>
<html lang="en">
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
  img { max-width: 100% !important; max-height: 80vh !important; height: auto !important; object-fit: contain; }
  a { color: #475569; }
</style>
</head>
<body>${htmlWithInlineImages}</body>
</html>`;
}

export function MessageView({ message, onBack, onAction, onReply }: MessageViewProps) {
  const [busyAction, setBusyAction] = useState<MessageAction | null>(null);
  const [emailBodyHeight, setEmailBodyHeight] = useState(0);
  const emailFrameRef = useRef<HTMLIFrameElement>(null);
  const isTrash = message.labelIds.includes('TRASH');
  const senderName = formatSender(message.from);
  const senderEmail = extractSenderEmail(message.from);

  useEffect(() => {
    const frame = emailFrameRef.current;
    if (!frame) return;

    let resizeObserver: ResizeObserver | undefined;
    let observedDocument: Document | undefined;

    const measureEmail = () => {
      const doc = frame.contentDocument;
      if (!doc?.body) return;

      const nextHeight = Math.max(doc.documentElement.scrollHeight, doc.body.scrollHeight);
      setEmailBodyHeight((currentHeight) =>
        currentHeight === nextHeight ? currentHeight : nextHeight
      );
    };

    const handleFrameLoad = () => {
      const doc = frame.contentDocument;
      if (!doc?.body) return;

      resizeObserver?.disconnect();
      observedDocument?.removeEventListener('load', measureEmail, true);
      observedDocument = doc;
      measureEmail();

      if (typeof ResizeObserver !== 'undefined') {
        resizeObserver = new ResizeObserver(measureEmail);
        resizeObserver.observe(doc.documentElement);
        resizeObserver.observe(doc.body);
      }
      doc.addEventListener('load', measureEmail, true);
    };

    frame.addEventListener('load', handleFrameLoad);
    if (frame.contentDocument?.readyState === 'complete') handleFrameLoad();

    return () => {
      frame.removeEventListener('load', handleFrameLoad);
      resizeObserver?.disconnect();
      observedDocument?.removeEventListener('load', measureEmail, true);
    };
  }, [message.html]);

  async function runAction(action: MessageAction) {
    setBusyAction(action);
    try {
      await onAction(message.id, action);
    } finally {
      setBusyAction(null);
    }
  }

  return (
    <div className="flex h-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-white dark:bg-zinc-950">
      {/* Toolbar */}
      <div className="flex min-h-14 shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-3 py-1.5 sm:px-4 dark:border-zinc-800">
        <div className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            onClick={onBack}
            className="mr-0.5 flex min-h-11 min-w-11 items-center justify-center rounded-lg text-slate-700 transition-colors hover:bg-slate-100 active:bg-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 dark:focus-visible:ring-zinc-400 lg:hidden dark:text-zinc-300 dark:hover:bg-zinc-800 dark:active:bg-zinc-700"
            aria-label="Back to message list"
            title="Back to list"
          >
            <ArrowLeft aria-hidden="true" className="h-4 w-4" />
          </button>

          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() => void runAction('archive')}
            aria-label="Archive message"
            className="inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-950 active:bg-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 dark:focus-visible:ring-zinc-400 disabled:opacity-50 sm:min-h-9 sm:min-w-0 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-white dark:active:bg-zinc-700"
            title="Archive (E)"
          >
            <Archive aria-hidden="true" className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Archive</span>
          </button>

          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() => void runAction(isTrash ? 'untrash' : 'trash')}
            aria-label={isTrash ? 'Restore message from trash' : 'Move message to trash'}
            className="inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-slate-700 transition-colors hover:bg-rose-900/10 hover:text-rose-900/80 active:bg-rose-900/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-700/50 disabled:opacity-50 sm:min-h-9 sm:min-w-0 dark:text-zinc-300 dark:hover:bg-rose-950/40 dark:hover:text-rose-200/80 dark:active:bg-rose-950/60"
            title={isTrash ? 'Restore (# / Delete)' : 'Move to trash (# / Delete)'}
          >
            <Trash2 aria-hidden="true" className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">{isTrash ? 'Restore' : 'Trash'}</span>
          </button>

          <div className="mx-0.5 hidden h-4 w-px bg-slate-200 sm:block dark:bg-zinc-800" aria-hidden="true" />

          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() => void runAction(message.isUnread ? 'markRead' : 'markUnread')}
            aria-label={message.isUnread ? 'Mark as read' : 'Mark as unread'}
            className="inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-950 active:bg-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 dark:focus-visible:ring-zinc-400 disabled:opacity-50 sm:min-h-9 sm:min-w-0 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-white dark:active:bg-zinc-700"
            title={message.isUnread ? 'Mark read (M)' : 'Mark unread (M)'}
          >
            {message.isUnread ? (
              <MailOpen aria-hidden="true" className="h-3.5 w-3.5" />
            ) : (
              <Mail aria-hidden="true" className="h-3.5 w-3.5" />
            )}
            <span className="hidden sm:inline">
              {message.isUnread ? 'Mark read' : 'Mark unread'}
            </span>
          </button>

          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() => void runAction(message.isStarred ? 'unstar' : 'star')}
            aria-pressed={message.isStarred}
            aria-label={message.isStarred ? 'Remove star' : 'Star message'}
            className="flex min-h-11 min-w-11 items-center justify-center rounded-lg text-slate-600 transition-colors hover:bg-slate-100 active:bg-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 dark:focus-visible:ring-zinc-400 disabled:opacity-50 sm:min-h-9 sm:min-w-9 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:active:bg-zinc-700"
            title={message.isStarred ? 'Unstar (S)' : 'Star (S)'}
          >
            <Star
              aria-hidden="true"
              className={`h-4 w-4 transition-colors ${
                message.isStarred
                  ? 'fill-amber-600/35 text-amber-900/75 dark:fill-amber-300/30 dark:text-amber-200/80'
                  : 'text-slate-500 dark:text-zinc-400'
              }`}
            />
          </button>
        </div>

        <button
          type="button"
          onClick={() => onReply(message)}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-slate-800 px-3.5 text-xs font-semibold text-white transition-colors hover:bg-slate-700 active:bg-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 focus-visible:ring-offset-2 sm:min-h-9 dark:bg-zinc-200 dark:text-zinc-950 dark:hover:bg-zinc-300 dark:focus-visible:ring-zinc-400 dark:focus-visible:ring-offset-zinc-950"
        >
          <Reply aria-hidden="true" className="h-3.5 w-3.5" />
          Reply
        </button>
      </div>

      {/* Email Header & Body */}
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-5 sm:px-8 sm:py-6">
        <div className="mx-auto max-w-3xl">
          <h1 className="break-words text-lg font-semibold leading-snug tracking-tight text-slate-950 sm:text-xl dark:text-zinc-50">
            {message.subject || '(No subject)'}
          </h1>

          <div className="mt-4 flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-4 dark:border-zinc-800">
            <div className="flex min-w-0 items-start gap-3">
              <div
                aria-hidden="true"
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${getAvatarTone(
                  senderName
                )}`}
              >
                {getSenderInitials(senderName)}
              </div>
              <div className="min-w-0 space-y-0.5 text-xs">
                <div className="flex flex-wrap items-baseline gap-1.5">
                  <span className="break-words font-semibold text-slate-900 dark:text-zinc-100">
                    {senderName}
                  </span>
                  {senderEmail && (
                    <span className="break-all text-[11px] text-slate-600 dark:text-zinc-400">
                      &lt;{senderEmail}&gt;
                    </span>
                  )}
                </div>
                <div className="break-words text-slate-600 dark:text-zinc-400">
                  To: {message.to}
                </div>
                {message.cc && (
                  <div className="break-words text-slate-600 dark:text-zinc-400">
                    Cc: {message.cc}
                  </div>
                )}
              </div>
            </div>
            <time className="shrink-0 text-[11px] tabular-nums text-slate-600 dark:text-zinc-400">
              {message.date}
            </time>
          </div>

          {message.attachments.length > 0 && (
            <div className="mt-4 flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-zinc-800 dark:bg-zinc-900">
              <Paperclip
                aria-hidden="true"
                className="h-4 w-4 shrink-0 text-slate-600 dark:text-zinc-400"
              />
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
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 transition-colors hover:border-slate-400 hover:bg-slate-100 hover:text-slate-950 active:bg-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 sm:min-h-9 sm:px-2.5 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:border-zinc-500 dark:hover:bg-zinc-700 dark:active:bg-zinc-600 dark:focus-visible:ring-zinc-400"
                  >
                    <Download
                      aria-hidden="true"
                      className="h-3.5 w-3.5 shrink-0 text-slate-600 dark:text-zinc-300"
                    />
                    <span className="max-w-[180px] truncate">{att.filename}</span>
                    <span className="text-[11px] tabular-nums text-slate-600 dark:text-zinc-400">
                      {formatBytes(att.size)}
                    </span>
                  </a>
                );
              })}
            </div>
          )}

          <div className="mt-5">
            {message.html ? (
              <div className="overflow-hidden rounded-xl border border-slate-200 bg-white p-3 sm:p-4 dark:border-zinc-700">
                <iframe
                  ref={emailFrameRef}
                  title="Email content"
                  srcDoc={buildSandboxedHtml(message.html, message.id, message.attachments)}
                  sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox"
                  className="block w-full border-0"
                  style={{ height: `${emailBodyHeight}px` }}
                />
              </div>
            ) : (
              <pre className="whitespace-pre-wrap break-words font-sans text-sm leading-relaxed text-slate-800 dark:text-zinc-200">
                {message.text || message.snippet}
              </pre>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
