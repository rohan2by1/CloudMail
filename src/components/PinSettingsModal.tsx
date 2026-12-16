import { useEffect, useRef, useState } from 'react';
import { Eye, EyeOff, KeyRound, Lock, ShieldCheck, Trash2, X } from 'lucide-react';
import { ApiError, changePin, disablePin, setupPin } from '../api';
import { PinDigitInput } from './PinDigitInput';

interface PinSettingsModalProps {
  pinEnabled: boolean;
  onClose: () => void;
  onUpdated: () => Promise<void>;
}

export function PinSettingsModal({
  pinEnabled,
  onClose,
  onUpdated,
}: PinSettingsModalProps) {
  const [mode, setMode] = useState<'change' | 'disable'>('change');
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [showDigits, setShowDigits] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cooldownSeconds, setCooldownSeconds] = useState(0);

  const dialogRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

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

  useEffect(() => {
    if (cooldownSeconds <= 0) return;
    const timer = window.setInterval(() => {
      setCooldownSeconds((prev) => {
        if (prev <= 1) {
          setError(null);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldownSeconds]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (saving || cooldownSeconds > 0) return;
    setError(null);

    if (!pinEnabled) {
      if (!/^\d{4}$/.test(newPin)) {
        setError('Enter a 4-digit PIN.');
        return;
      }
      if (newPin !== confirmPin) {
        setError('PINs do not match.');
        setConfirmPin('');
        return;
      }
      setSaving(true);
      try {
        await setupPin(newPin);
        await onUpdated();
        onClose();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to enable PIN lock.');
      } finally {
        setSaving(false);
      }
      return;
    }

    if (!/^\d{4}$/.test(currentPin)) {
      setError('Enter your current 4-digit PIN.');
      return;
    }

    if (mode === 'disable') {
      setSaving(true);
      try {
        await disablePin(currentPin);
        await onUpdated();
        onClose();
      } catch (err) {
        setCurrentPin('');
        if (err instanceof ApiError && err.retryAfterSeconds && err.retryAfterSeconds > 0) {
          setCooldownSeconds(err.retryAfterSeconds);
        }
        setError(err instanceof Error ? err.message : 'Failed to disable PIN lock.');
      } finally {
        setSaving(false);
      }
      return;
    }

    if (!/^\d{4}$/.test(newPin)) {
      setError('Enter a new 4-digit PIN.');
      return;
    }
    if (newPin !== confirmPin) {
      setError('New PINs do not match.');
      setConfirmPin('');
      return;
    }

    setSaving(true);
    try {
      await changePin(currentPin, newPin);
      await onUpdated();
      onClose();
    } catch (err) {
      setCurrentPin('');
      if (err instanceof ApiError && err.retryAfterSeconds && err.retryAfterSeconds > 0) {
        setCooldownSeconds(err.retryAfterSeconds);
      }
      setError(err instanceof Error ? err.message : 'Failed to update PIN.');
    } finally {
      setSaving(false);
    }
  }

  const busy = saving || cooldownSeconds > 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/50 p-2 sm:items-center sm:p-6 dark:bg-black/65"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pin-settings-title"
    >
      <div
        ref={dialogRef}
        className="animate-cm-pop flex max-h-[92dvh] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl dark:border-zinc-700 dark:bg-zinc-900"
      >
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-3 sm:px-5 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="flex items-center gap-2">
            {pinEnabled ? (
              <ShieldCheck
                aria-hidden="true"
                className="h-4 w-4 text-slate-700 dark:text-zinc-300"
              />
            ) : (
              <Lock aria-hidden="true" className="h-4 w-4 text-slate-700 dark:text-zinc-300" />
            )}
            <h2
              id="pin-settings-title"
              className="text-sm font-semibold text-slate-900 dark:text-zinc-100"
            >
              {pinEnabled ? 'PIN lock settings' : 'Set 4-digit PIN lock'}
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close PIN lock settings"
            className="flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-lg text-slate-600 transition-colors hover:bg-slate-200/80 hover:text-slate-900 active:bg-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 dark:focus-visible:ring-zinc-400 sm:min-h-9 sm:min-w-9 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100 dark:active:bg-zinc-700"
          >
            <X aria-hidden="true" className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4 overflow-y-auto p-4 sm:p-5">
          {pinEnabled ? (
            <div
              role="tablist"
              aria-label="PIN management action"
              className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1 dark:bg-zinc-950"
            >
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'change'}
                onClick={() => {
                  setMode('change');
                  setError(null);
                }}
                className={`flex min-h-9 items-center justify-center gap-1.5 rounded-lg text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 dark:focus-visible:ring-zinc-400 ${
                  mode === 'change'
                    ? 'bg-white text-slate-950 shadow-2xs dark:bg-zinc-800 dark:text-zinc-50'
                    : 'text-slate-600 hover:text-slate-950 dark:text-zinc-400 dark:hover:text-zinc-100'
                }`}
              >
                <KeyRound aria-hidden="true" className="h-3.5 w-3.5" />
                Change PIN
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'disable'}
                onClick={() => {
                  setMode('disable');
                  setError(null);
                }}
                className={`flex min-h-9 items-center justify-center gap-1.5 rounded-lg text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 dark:focus-visible:ring-zinc-400 ${
                  mode === 'disable'
                    ? 'bg-white text-rose-900/80 shadow-2xs dark:bg-zinc-800 dark:text-rose-200/80'
                    : 'text-slate-600 hover:text-slate-950 dark:text-zinc-400 dark:hover:text-zinc-100'
                }`}
              >
                <Trash2 aria-hidden="true" className="h-3.5 w-3.5" />
                Turn off PIN
              </button>
            </div>
          ) : (
            <p className="text-xs leading-relaxed text-slate-600 dark:text-zinc-400">
              Protect your CloudMail workspace with a 4-digit numeric PIN. You will be asked for
              this PIN whenever you lock the workspace or open a new session.
            </p>
          )}

          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => setShowDigits((v) => !v)}
              className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 dark:focus-visible:ring-zinc-400 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
            >
              {showDigits ? (
                <>
                  <EyeOff aria-hidden="true" className="h-3 w-3" />
                  Hide digits
                </>
              ) : (
                <>
                  <Eye aria-hidden="true" className="h-3 w-3" />
                  Show digits
                </>
              )}
            </button>
          </div>

          {pinEnabled && (
            <PinDigitInput
              label="Current 4-digit PIN"
              value={currentPin}
              onChange={(next) => {
                setCurrentPin(next);
                if (error && cooldownSeconds === 0) setError(null);
              }}
              disabled={busy}
              showDigits={showDigits}
              autoFocus
              hasError={Boolean(error)}
            />
          )}

          {(!pinEnabled || mode === 'change') && (
            <>
              <PinDigitInput
                label={pinEnabled ? 'New 4-digit PIN' : 'Enter 4-digit PIN'}
                value={newPin}
                onChange={(next) => {
                  setNewPin(next);
                  if (error && cooldownSeconds === 0) setError(null);
                }}
                disabled={busy}
                showDigits={showDigits}
                autoFocus={!pinEnabled}
                hasError={Boolean(error)}
              />
              <PinDigitInput
                label="Confirm 4-digit PIN"
                value={confirmPin}
                onChange={(next) => {
                  setConfirmPin(next);
                  if (error && cooldownSeconds === 0) setError(null);
                }}
                disabled={busy}
                showDigits={showDigits}
                hasError={Boolean(error)}
              />
            </>
          )}

          {error && (
            <div
              role="alert"
              className="rounded-lg border border-rose-900/20 bg-rose-900/5 px-3 py-2 text-xs text-rose-900/80 dark:border-rose-300/20 dark:bg-rose-950/30 dark:text-rose-200/80"
            >
              {cooldownSeconds > 0
                ? `Too many incorrect PIN attempts. Try again in ${cooldownSeconds}s.`
                : error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 border-t border-slate-200 pt-3 dark:border-zinc-800">
            <button
              type="button"
              onClick={onClose}
              className="min-h-10 rounded-xl border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 dark:focus-visible:ring-zinc-400 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className={`min-h-10 rounded-xl px-4 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 disabled:opacity-50 ${
                pinEnabled && mode === 'disable'
                  ? 'bg-rose-800/85 text-white hover:bg-rose-900/90 focus-visible:ring-rose-700/60 dark:bg-rose-900/80 dark:hover:bg-rose-800/90'
                  : 'bg-slate-800 text-white hover:bg-slate-700 focus-visible:ring-slate-500 dark:bg-zinc-200 dark:text-zinc-950 dark:hover:bg-zinc-300 dark:focus-visible:ring-zinc-400'
              }`}
            >
              {saving
                ? 'Saving...'
                : !pinEnabled
                  ? 'Enable PIN lock'
                  : mode === 'disable'
                    ? 'Turn off PIN lock'
                    : 'Update PIN'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
