import { useEffect, useRef, useState } from 'react';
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

  const dialogRef = useRef<HTMLDivElement>(null);
  const toInputRef = useRef<HTMLInputElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  // Trap keyboard focus inside modal, close on Escape, and restore previous focus on close
  useEffect(() => {
    const previousFocus = document.activeElement as HTMLElement | null;
    const dialog = dialogRef.current;

    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault();
        onCloseRef.current();
        return;
      }
      if (e.key !== 'Tab' || !dialog) return;

      const focusable = Array.from(
        dialog.querySelectorAll<HTMLElement>(
          'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])'
        )
      );
      if (focusable.length === 0) return;

      const first = focusable[0];
      const last = focusable[focusable.length - 1];

      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }

    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      previousFocus?.focus?.();
    };
  }, []);

  async function submitSend() {
    if (!to.trim()) {
      setError('Enter at least one recipient email address.');
      toInputRef.current?.focus();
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

  const handleFieldFocus = (e: React.FocusEvent<HTMLElement>) => {
    e.currentTarget.scrollIntoView({ block: 'nearest' });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/50 p-2 sm:items-center sm:p-6 dark:bg-black/65"
      role="dialog"
      aria-modal="true"
      aria-labelledby="compose-modal-title"
    >
      <div
        ref={dialogRef}
        className="animate-cm-pop flex max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl dark:border-zinc-700 dark:bg-zinc-900"
      >
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-3 sm:px-5 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="flex min-w-0 items-center gap-2">
            <h2
              id="compose-modal-title"
              className="text-sm font-semibold text-slate-900 dark:text-zinc-100"
            >
              {draft.title || 'New Message'}
            </h2>
            <span className="truncate text-xs text-slate-600 dark:text-zinc-400">
              · {fromEmail}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-lg text-slate-600 transition-colors hover:bg-slate-200/80 hover:text-slate-900 active:bg-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 dark:focus-visible:ring-zinc-400 sm:min-h-9 sm:min-w-9 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100 dark:active:bg-zinc-700"
            aria-label="Close compose window"
          >
            <X aria-hidden="true" className="h-4 w-4" />
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submitSend();
          }}
          noValidate
          className="flex min-h-0 flex-1 flex-col"
        >
          <div className="min-h-0 flex-1 overflow-y-auto">
            {error && (
              <div
                id="compose-error"
                role="alert"
                className="mx-4 mt-3 rounded-lg border border-rose-900/20 bg-rose-900/5 px-3 py-2 text-xs font-medium text-rose-900/80 sm:mx-5 dark:border-rose-300/20 dark:bg-rose-950/30 dark:text-rose-200/80"
              >
                {error}
              </div>
            )}

            <div className="divide-y divide-slate-200/80 px-4 sm:px-5 dark:divide-zinc-800">
              <div className="flex items-center gap-3 py-2.5">
                <label
                  htmlFor="compose-to"
                  className="w-16 shrink-0 text-xs font-medium text-slate-700 dark:text-zinc-300"
                >
                  To
                </label>
                <input
                  ref={toInputRef}
                  id="compose-to"
                  type="text"
                  value={to}
                  onChange={(e) => {
                    setTo(e.target.value);
                    if (error) setError(null);
                  }}
                  onFocus={handleFieldFocus}
                  aria-invalid={Boolean(error && !to.trim())}
                  aria-describedby={error ? 'compose-error' : undefined}
                  placeholder="recipient@example.com"
                  className="min-h-9 flex-1 rounded bg-transparent px-1 text-sm text-slate-900 outline-none placeholder:text-slate-500 focus-visible:ring-2 focus-visible:ring-slate-500 dark:focus-visible:ring-zinc-400 dark:text-zinc-100 dark:placeholder:text-zinc-400"
                  autoFocus
                />
              </div>

              <div className="flex items-center gap-3 py-2.5">
                <label
                  htmlFor="compose-cc"
                  className="w-16 shrink-0 text-xs font-medium text-slate-700 dark:text-zinc-300"
                >
                  Cc
                </label>
                <input
                  id="compose-cc"
                  type="text"
                  value={cc}
                  onChange={(e) => setCc(e.target.value)}
                  onFocus={handleFieldFocus}
                  placeholder="Optional"
                  className="min-h-9 flex-1 rounded bg-transparent px-1 text-sm text-slate-900 outline-none placeholder:text-slate-500 focus-visible:ring-2 focus-visible:ring-slate-500 dark:focus-visible:ring-zinc-400 dark:text-zinc-100 dark:placeholder:text-zinc-400"
                />
              </div>

              <div className="flex items-center gap-3 py-2.5">
                <label
                  htmlFor="compose-subject"
                  className="w-16 shrink-0 text-xs font-medium text-slate-700 dark:text-zinc-300"
                >
                  Subject
                </label>
                <input
                  id="compose-subject"
                  type="text"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  onFocus={handleFieldFocus}
                  placeholder="Subject"
                  className="min-h-9 flex-1 rounded bg-transparent px-1 text-sm font-medium text-slate-900 outline-none placeholder:text-slate-500 focus-visible:ring-2 focus-visible:ring-slate-500 dark:focus-visible:ring-zinc-400 dark:text-zinc-100 dark:placeholder:text-zinc-400"
                />
              </div>
            </div>

            <div className="border-t border-slate-200/80 px-4 py-3 sm:px-5 sm:py-4 dark:border-zinc-800">
              <label
                htmlFor="compose-body"
                className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-zinc-300"
              >
                Message
              </label>
              <textarea
                id="compose-body"
                value={body}
                onChange={(e) => setBody(e.target.value)}
                onFocus={handleFieldFocus}
                onKeyDown={(e) => {
                  if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                    e.preventDefault();
                    void submitSend();
                  }
                }}
                rows={7}
                placeholder="Write your message..."
                className="min-h-[140px] w-full resize-y rounded bg-transparent p-1 text-sm leading-relaxed text-slate-900 outline-none placeholder:text-slate-500 focus-visible:ring-2 focus-visible:ring-slate-500 dark:focus-visible:ring-zinc-400 sm:min-h-[220px] dark:text-zinc-100 dark:placeholder:text-zinc-400"
              />
            </div>
          </div>

          <div className="flex shrink-0 items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-4 py-3 sm:px-5 dark:border-zinc-800 dark:bg-zinc-900">
            <span className="hidden text-[11px] text-slate-600 sm:inline dark:text-zinc-400">
              <kbd className="rounded border border-slate-300 bg-white px-1.5 py-0.5 font-sans text-[10px] font-medium text-slate-700 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
                Ctrl/Cmd + Enter
              </kbd>{' '}
              to send
            </span>
            <div className="ml-auto flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="min-h-11 rounded-lg px-4 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-200/80 active:bg-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 dark:focus-visible:ring-zinc-400 sm:min-h-9 sm:px-3.5 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-zinc-100 dark:active:bg-zinc-700"
              >
                Discard
              </button>
              <button
                type="submit"
                disabled={sending}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-slate-800 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-700 active:bg-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 focus-visible:ring-offset-2 disabled:opacity-50 sm:min-h-9 dark:bg-zinc-200 dark:text-zinc-950 dark:hover:bg-zinc-300 dark:focus-visible:ring-zinc-400 dark:focus-visible:ring-offset-zinc-900"
              >
                <Send aria-hidden="true" className="h-3.5 w-3.5" />
                {sending ? 'Sending...' : 'Send'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
