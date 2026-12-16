import { useEffect, useId, useRef } from 'react';

interface PinDigitInputProps {
  label: string;
  value: string;
  onChange: (next: string) => void;
  onComplete?: (pin: string) => void;
  disabled?: boolean;
  showDigits?: boolean;
  autoFocus?: boolean;
  hasError?: boolean;
}

export function PinDigitInput({
  label,
  value,
  onChange,
  onComplete,
  disabled = false,
  showDigits = false,
  autoFocus = false,
  hasError = false,
}: PinDigitInputProps) {
  const groupId = useId();
  const inputRefs = useRef<Array<HTMLInputElement | null>>([]);
  const digits = Array.from({ length: 4 }, (_, i) => value[i] ?? '');

  useEffect(() => {
    if (autoFocus && !disabled) {
      inputRefs.current[0]?.focus();
    }
  }, [autoFocus, disabled]);

  function updateAt(index: number, char: string) {
    const arr = Array.from({ length: 4 }, (_, i) => value[i] ?? '');
    arr[index] = char;
    const next = arr.join('').slice(0, 4);
    onChange(next);
    if (next.length === 4 && /^\d{4}$/.test(next) && onComplete) {
      onComplete(next);
    }
  }

  function handleChange(index: number, raw: string) {
    const clean = raw.replace(/\D/g, '');
    if (!clean) {
      updateAt(index, '');
      return;
    }

    if (clean.length > 1) {
      const pasted = clean.slice(0, 4);
      const arr = Array.from({ length: 4 }, (_, i) => value[i] ?? '');
      const startIdx = pasted.length === 4 ? 0 : index;
      for (let offset = 0; offset < pasted.length && startIdx + offset < 4; offset++) {
        arr[startIdx + offset] = pasted[offset];
      }
      const next = arr.join('').slice(0, 4);
      onChange(next);
      const focusIdx = Math.min(startIdx + pasted.length, 3);
      inputRefs.current[focusIdx]?.focus();
      if (next.length === 4 && /^\d{4}$/.test(next) && onComplete) {
        onComplete(next);
      }
      return;
    }

    updateAt(index, clean);
    if (index < 3) {
      inputRefs.current[index + 1]?.focus();
    }
  }

  function handleKeyDown(index: number, e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Backspace') {
      if (digits[index]) {
        e.preventDefault();
        const arr = Array.from({ length: 4 }, (_, i) => value[i] ?? '');
        arr[index] = '';
        onChange(arr.join(''));
      } else if (index > 0) {
        e.preventDefault();
        const arr = Array.from({ length: 4 }, (_, i) => value[i] ?? '');
        arr[index - 1] = '';
        onChange(arr.join(''));
        inputRefs.current[index - 1]?.focus();
      }
    } else if (e.key === 'ArrowLeft' && index > 0) {
      e.preventDefault();
      inputRefs.current[index - 1]?.focus();
    } else if (e.key === 'ArrowRight' && index < 3) {
      e.preventDefault();
      inputRefs.current[index + 1]?.focus();
    }
  }

  return (
    <div>
      <div
        id={groupId}
        className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-zinc-300"
      >
        {label}
      </div>
      <div
        role="group"
        aria-labelledby={groupId}
        className="grid grid-cols-4 gap-2.5"
      >
        {digits.map((digit, index) => (
          <input
            key={index}
            ref={(el) => {
              inputRefs.current[index] = el;
            }}
            type={showDigits ? 'text' : 'password'}
            inputMode="numeric"
            pattern="[0-9]*"
            maxLength={4}
            autoComplete="off"
            disabled={disabled}
            value={digit}
            aria-label={`${label}, digit ${index + 1} of 4`}
            onChange={(e) => handleChange(index, e.target.value)}
            onKeyDown={(e) => handleKeyDown(index, e)}
            onFocus={(e) => e.currentTarget.select()}
            className={`h-12 w-full rounded-xl border text-center text-lg font-bold tracking-widest tabular-nums transition-colors focus:outline-none focus:ring-2 disabled:opacity-50 ${
              hasError
                ? 'border-rose-900/35 bg-rose-900/5 text-rose-950 focus:border-rose-900/60 focus:ring-rose-900/15 dark:border-rose-400/30 dark:bg-rose-950/25 dark:text-rose-200 dark:focus:border-rose-400/50'
                : 'border-slate-300 bg-slate-50 text-slate-950 focus:border-slate-500 focus:bg-white focus:ring-slate-500/20 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-50 dark:focus:border-zinc-400 dark:focus:bg-zinc-900'
            }`}
          />
        ))}
      </div>
    </div>
  );
}
