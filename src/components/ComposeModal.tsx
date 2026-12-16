import { useEffect, useState } from 'react';
import { Send, X } from 'lucide-react';
import { sendEmail } from '../api';

export interface ComposeDraft {
  to: string;
  cc?: string;
  subject: string;
  body: string;
  threadId?: string;
  inReplyTo?: string;
  references?: string;
  title?: string;
}

interface ComposeModalProps {
  draft: ComposeDraft;
  fromEmail: string;
  onClose: () => void;
  onSent: () => void;
}

export function ComposeModal({ draft, fromEmail, onClose, onSent }: ComposeModalProps) {
  const [to, setTo] = useState(draft.to);
  const [cc, setCc] = useState(draft.cc ?? '');
  const [subject, setSubject] = useState(draft.subject);
  const [body, setBody] = useState(draft.body);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        onClose();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  async function submitSend() {
    if (!to.trim()) {
      setError('Please enter at least one recipient.');
      return;
    }

    setSending(true);
    setError(null);
    try {
      await sendEmail({
        to: to.trim(),
        cc: cc.trim() || undefined,
        subject: subject.trim() || '(No subject)',
        body,
        threadId: draft.threadId,
        inReplyTo: draft.inReplyTo,
        references: draft.references,
      });
      onSent();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send email');
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-zinc-950/40 p-3 backdrop-blur-[2px] sm:items-center sm:p-6">
      <div className="flex w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-2xl dark:border-zinc-800 dark:bg-zinc-900">
        <div className="flex items-center justify-between border-b border-zinc-200 bg-zinc-50 px-5 py-3.5 dark:border-zinc-800 dark:bg-zinc-900/80">
          <div className="flex items-center gap-2">
            <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              {draft.title || 'New Message'}
            </span>
            <span className="text-xs text-zinc-400 dark:text-zinc-500">· {fromEmail}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-200/70 hover:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submitSend();
          }}
          className="flex flex-col"
        >
          {error && (
            <div className="mx-5 mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/50 dark:text-red-300">
              {error}
            </div>
          )}

          <div className="divide-y divide-zinc-100 px-5 dark:divide-zinc-800">
            <div className="flex items-center gap-3 py-2.5">
              <label className="w-14 text-xs font-medium text-zinc-400 dark:text-zinc-500">
                To
              </label>
              <input
                type="text"
                value={to}
                onChange={(e) => setTo(e.target.value)}
                placeholder="recipient@example.com"
                className="flex-1 bg-transparent text-sm text-zinc-900 outline-none placeholder:text-zinc-300 dark:text-zinc-100 dark:placeholder:text-zinc-600"
                autoFocus
              />
            </div>

            <div className="flex items-center gap-3 py-2.5">
              <label className="w-14 text-xs font-medium text-zinc-400 dark:text-zinc-500">
                Cc
              </label>
              <input
                type="text"
                value={cc}
                onChange={(e) => setCc(e.target.value)}
                placeholder="Optional"
                className="flex-1 bg-transparent text-sm text-zinc-900 outline-none placeholder:text-zinc-300 dark:text-zinc-100 dark:placeholder:text-zinc-600"
              />
            </div>

            <div className="flex items-center gap-3 py-2.5">
              <label className="w-14 text-xs font-medium text-zinc-400 dark:text-zinc-500">
                Subject
              </label>
              <input
                type="text"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="Subject"
                className="flex-1 bg-transparent text-sm font-medium text-zinc-900 outline-none placeholder:text-zinc-300 dark:text-zinc-100 dark:placeholder:text-zinc-600"
              />
            </div>
          </div>

          <div className="border-t border-zinc-100 px-5 py-4 dark:border-zinc-800">
            <textarea
              value={body}
              onChange={(e) => setBody(e.target.value)}
              onKeyDown={(e) => {
                if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                  e.preventDefault();
                  void submitSend();
                }
              }}
              rows={11}
              placeholder="Write your message..."
              className="w-full resize-y bg-transparent text-sm leading-relaxed text-zinc-800 outline-none placeholder:text-zinc-300 dark:text-zinc-200 dark:placeholder:text-zinc-600"
            />
          </div>

          <div className="flex items-center justify-between border-t border-zinc-200 bg-zinc-50 px-5 py-3 dark:border-zinc-800 dark:bg-zinc-900/80">
            <span className="text-[11px] text-zinc-400 dark:text-zinc-500">
              Ctrl/Cmd + Enter to send
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg px-3.5 py-2 text-xs font-medium text-zinc-600 hover:bg-zinc-200/70 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
              >
                Discard
              </button>
              <button
                type="submit"
                disabled={sending}
                className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-4 py-2 text-xs font-semibold text-white transition hover:bg-zinc-800 disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
              >
                <Send className="h-3.5 w-3.5" />
                {sending ? 'Sending...' : 'Send'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
