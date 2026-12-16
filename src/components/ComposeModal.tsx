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
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-zinc-950/30 p-3 sm:items-center sm:p-6">
      <div className="flex w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-zinc-200 bg-zinc-50/70 px-4 py-3">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-zinc-900">
              {draft.title || 'New Message'}
            </span>
            <span className="text-[11px] text-zinc-400">from {fromEmail}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 text-zinc-400 hover:bg-zinc-200/60 hover:text-zinc-700"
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
            <div className="mx-4 mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {error}
            </div>
          )}

          <div className="divide-y divide-zinc-100 px-4">
            <div className="flex items-center gap-3 py-2">
              <label className="w-14 text-xs text-zinc-400">To</label>
              <input
                type="text"
                value={to}
                onChange={(e) => setTo(e.target.value)}
                placeholder="recipient@example.com"
                className="flex-1 bg-transparent text-[13px] text-zinc-900 outline-none placeholder:text-zinc-300"
                autoFocus
              />
            </div>

            <div className="flex items-center gap-3 py-2">
              <label className="w-14 text-xs text-zinc-400">Cc</label>
              <input
                type="text"
                value={cc}
                onChange={(e) => setCc(e.target.value)}
                placeholder="Optional"
                className="flex-1 bg-transparent text-[13px] text-zinc-900 outline-none placeholder:text-zinc-300"
              />
            </div>

            <div className="flex items-center gap-3 py-2">
              <label className="w-14 text-xs text-zinc-400">Subject</label>
              <input
                type="text"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="Subject"
                className="flex-1 bg-transparent text-[13px] font-medium text-zinc-900 outline-none placeholder:text-zinc-300"
              />
            </div>
          </div>

          <div className="border-t border-zinc-100 px-4 py-3">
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
              className="w-full resize-y bg-transparent text-[13px] leading-relaxed text-zinc-800 outline-none placeholder:text-zinc-300"
            />
          </div>

          <div className="flex items-center justify-between border-t border-zinc-200 bg-zinc-50/70 px-4 py-2.5">
            <span className="text-[11px] text-zinc-400">Ctrl/Cmd + Enter to send</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg px-3 py-1.5 text-xs font-medium text-zinc-600 hover:bg-zinc-200/60"
              >
                Discard
              </button>
              <button
                type="submit"
                disabled={sending}
                className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-3.5 py-1.5 text-xs font-medium text-white transition hover:bg-zinc-800 disabled:opacity-50"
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
