import { useCallback, useEffect, useState } from 'react';
import {
  Delete,
  Eye,
  EyeOff,
  Lock,
  LogOut,
  Moon,
  RefreshCw,
  Sun,
} from 'lucide-react';
import { ApiError, unlockPin } from '../api';
import { CloudMailIcon } from './CloudMailIcon';
import { PinDigitInput } from './PinDigitInput';

interface PinLockScreenProps {
  theme: 'light' | 'dark';
  initialCooldownSeconds?: number;
  onToggleTheme: () => void;
  onUnlocked: () => Promise<void>;
  onResetAndSignOut: () => Promise<void>;
}

const KEYPAD_KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'] as const;

export function PinLockScreen({
  theme,
  initialCooldownSeconds = 0,
  onToggleTheme,
  onUnlocked,
  onResetAndSignOut,
}: PinLockScreenProps) {
  const [pin, setPin] = useState('');
  const [showDigits, setShowDigits] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(
    initialCooldownSeconds > 0
      ? `Too many incorrect PIN attempts. Try again in ${initialCooldownSeconds}s.`
      : null
  );
  const [cooldownSeconds, setCooldownSeconds] = useState(initialCooldownSeconds);
  const [confirmReset, setConfirmReset] = useState(false);
  const [resetting, setResetting] = useState(false);

  useEffect(() => {
    setCooldownSeconds(initialCooldownSeconds);
    if (initialCooldownSeconds > 0) {
      setError(`Too many incorrect PIN attempts. Try again in ${initialCooldownSeconds}s.`);
    }
  }, [initialCooldownSeconds]);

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

  const submitPin = useCallback(
    async (candidate: string) => {
      if (submitting || cooldownSeconds > 0 || !/^\d{4}$/.test(candidate)) return;
      setSubmitting(true);
      setError(null);
      try {
        await unlockPin(candidate);
        setPin('');
        await onUnlocked();
      } catch (err) {
        setPin('');
        if (err instanceof ApiError && err.retryAfterSeconds && err.retryAfterSeconds > 0) {
          setCooldownSeconds(err.retryAfterSeconds);
        }
        setError(err instanceof Error ? err.message : 'Incorrect PIN');
      } finally {
        setSubmitting(false);
      }
    },
    [submitting, cooldownSeconds, onUnlocked]
  );

  const appendDigit = useCallback(
    (digit: string) => {
      if (submitting || cooldownSeconds > 0 || pin.length >= 4) return;
      const next = `${pin}${digit}`;
      setPin(next);
      setError(null);
      if (next.length === 4) {
        void submitPin(next);
      }
    },
    [pin, submitting, cooldownSeconds, submitPin]
  );

  const handleBackspace = useCallback(() => {
    if (submitting || cooldownSeconds > 0 || pin.length === 0) return;
    setPin((prev) => prev.slice(0, -1));
  }, [submitting, cooldownSeconds, pin.length]);

  const handleClear = useCallback(() => {
    if (submitting || cooldownSeconds > 0) return;
    setPin('');
    setError(null);
  }, [submitting, cooldownSeconds]);

  // Allow typing digits anywhere on the lock screen even if focus is on a keypad button
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (confirmReset || submitting || cooldownSeconds > 0) return;
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT') return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      if (/^\d$/.test(e.key)) {
        e.preventDefault();
        appendDigit(e.key);
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        handleBackspace();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        handleClear();
      }
    }

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [confirmReset, submitting, cooldownSeconds, appendDigit, handleBackspace, handleClear]);

  const disabled = submitting || cooldownSeconds > 0;

  return (
    <main className="flex min-h-full items-center justify-center bg-slate-50 p-4 sm:p-6 dark:bg-zinc-950">
      <div className="animate-cm-pop w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-7 dark:border-zinc-800 dark:bg-zinc-900">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="relative shrink-0">
              <CloudMailIcon size="md" />
              <span className="absolute -bottom-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full bg-slate-900 text-white ring-2 ring-white dark:bg-zinc-100 dark:text-zinc-900 dark:ring-zinc-900">
                <Lock aria-hidden="true" className="h-2.5 w-2.5" />
              </span>
            </div>
            <div>
              <h1 className="text-base font-bold tracking-tight text-slate-950 dark:text-zinc-50">
                Workspace locked
              </h1>
              <p className="text-xs font-medium text-slate-600 dark:text-zinc-400">
                CloudMail PIN lock
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onToggleTheme}
            className="flex min-h-11 min-w-11 items-center justify-center rounded-lg text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 active:bg-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 dark:focus-visible:ring-zinc-400 sm:min-h-9 sm:min-w-9 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100 dark:active:bg-zinc-700"
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
          >
            {theme === 'dark' ? (
              <Sun aria-hidden="true" className="h-4 w-4" />
            ) : (
              <Moon aria-hidden="true" className="h-4 w-4" />
            )}
          </button>
        </div>

        <p className="mt-4 text-xs leading-relaxed text-slate-600 dark:text-zinc-400">
          Enter your 4-digit PIN to unlock your emails.
        </p>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submitPin(pin);
          }}
          className="mt-4 space-y-4"
        >
          <div className="space-y-2">
            <div className="flex items-center justify-end">
              <button
                type="button"
                onClick={() => setShowDigits((v) => !v)}
                className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 dark:focus-visible:ring-zinc-400 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
              >
                {showDigits ? (
                  <>
                    <EyeOff aria-hidden="true" className="h-3 w-3" />
                    Hide PIN
                  </>
                ) : (
                  <>
                    <Eye aria-hidden="true" className="h-3 w-3" />
                    Show PIN
                  </>
                )}
              </button>
            </div>

            <PinDigitInput
              label="4-digit PIN"
              value={pin}
              onChange={(next) => {
                setPin(next);
                if (error && cooldownSeconds === 0) setError(null);
              }}
              onComplete={(completePin) => {
                void submitPin(completePin);
              }}
              disabled={disabled}
              showDigits={showDigits}
              autoFocus
              hasError={Boolean(error)}
            />
          </div>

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

          {/* Numeric Keypad */}
          <div
            role="group"
            aria-label="PIN keypad"
            className="grid grid-cols-3 gap-2 pt-1"
          >
            {KEYPAD_KEYS.map((digit) => (
              <button
                key={digit}
                type="button"
                disabled={disabled}
                onClick={() => appendDigit(digit)}
                className="flex min-h-12 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-base font-semibold tabular-nums text-slate-900 transition-colors hover:bg-slate-100 active:bg-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 dark:focus-visible:ring-zinc-400 disabled:opacity-50 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100 dark:hover:bg-zinc-800 dark:active:bg-zinc-700"
              >
                {digit}
              </button>
            ))}

            <button
              type="button"
              disabled={disabled || pin.length === 0}
              onClick={handleClear}
              className="flex min-h-12 items-center justify-center rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 active:bg-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 dark:focus-visible:ring-zinc-400 disabled:opacity-40 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
            >
              Clear
            </button>

            <button
              type="button"
              disabled={disabled}
              onClick={() => appendDigit('0')}
              className="flex min-h-12 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-base font-semibold tabular-nums text-slate-900 transition-colors hover:bg-slate-100 active:bg-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 dark:focus-visible:ring-zinc-400 disabled:opacity-50 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100 dark:hover:bg-zinc-800 dark:active:bg-zinc-700"
            >
              0
            </button>

            <button
              type="button"
              disabled={disabled || pin.length === 0}
              onClick={handleBackspace}
              aria-label="Delete last digit"
              title="Backspace"
              className="flex min-h-12 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 active:bg-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 dark:focus-visible:ring-zinc-400 disabled:opacity-40 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
            >
              <Delete aria-hidden="true" className="h-4 w-4" />
            </button>
          </div>

          <button
            type="submit"
            disabled={disabled || pin.length !== 4}
            className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-slate-800 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-slate-700 active:bg-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 focus-visible:ring-offset-2 disabled:opacity-50 dark:bg-zinc-200 dark:text-zinc-950 dark:hover:bg-zinc-300 dark:focus-visible:ring-zinc-400 dark:focus-visible:ring-offset-zinc-900"
          >
            {submitting ? (
              <>
                <RefreshCw aria-hidden="true" className="h-4 w-4 animate-spin" />
                Unlocking...
              </>
            ) : (
              'Unlock'
            )}
          </button>
        </form>

        <div className="mt-5 border-t border-slate-200 pt-4 dark:border-zinc-800">
          {!confirmReset ? (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="flex w-full items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 dark:focus-visible:ring-zinc-400 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
            >
              <LogOut aria-hidden="true" className="h-3.5 w-3.5" />
              Forgot PIN? Sign out all accounts
            </button>
          ) : (
            <div className="space-y-2.5 rounded-xl border border-stone-300 bg-stone-100/80 p-3 text-xs dark:border-zinc-700 dark:bg-zinc-800/60">
              <p className="leading-relaxed text-stone-800 dark:text-zinc-200">
                Signing out clears your connected Google sessions and removes the PIN lock. You will
                need to sign in with Google again.
              </p>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={resetting}
                  onClick={() => setConfirmReset(false)}
                  className="min-h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 dark:focus-visible:ring-zinc-400 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={resetting}
                  onClick={async () => {
                    setResetting(true);
                    try {
                      await onResetAndSignOut();
                    } finally {
                      setResetting(false);
                    }
                  }}
                  className="min-h-9 rounded-lg bg-rose-800/85 px-3 text-xs font-semibold text-white hover:bg-rose-900/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-700/60 disabled:opacity-50 dark:bg-rose-900/80 dark:hover:bg-rose-800/90"
                >
                  {resetting ? 'Signing out...' : 'Sign out & reset'}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </main>
  );
}
