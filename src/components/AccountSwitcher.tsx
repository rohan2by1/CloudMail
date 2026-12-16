import { useEffect, useId, useRef, useState } from 'react';
import { Check, ChevronsUpDown, LogOut, Plus, Trash2 } from 'lucide-react';
import type { UserProfile } from '../types';
import { getSenderInitials } from '../utils/sender';

interface AccountSwitcherProps {
  currentUser: UserProfile;
  accounts: UserProfile[];
  compact?: boolean;
  onSwitch: (email: string) => Promise<void>;
  onRemove: (email?: string) => Promise<void>;
}

export function AccountSwitcher({
  currentUser,
  accounts,
  compact = false,
  onSwitch,
  onRemove,
}: AccountSwitcherProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuId = useId();

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    function handleEscape(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    }
    if (open) {
      document.addEventListener('mousedown', handleOutside);
      document.addEventListener('keydown', handleEscape);
    }
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [open]);

  return (
    <div ref={containerRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls={menuId}
        aria-label={`Switch Google account (${currentUser.email})`}
        title={compact ? `${currentUser.name} (${currentUser.email})` : undefined}
        className={`flex min-h-11 w-full items-center rounded-xl border border-transparent text-left transition-colors duration-150 hover:bg-slate-200/70 active:bg-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 dark:focus-visible:ring-zinc-400 sm:min-h-10 dark:hover:bg-zinc-800/80 dark:active:bg-zinc-800 ${
          compact ? 'justify-center p-1.5' : 'justify-between gap-2 px-2 py-1.5'
        }`}
      >
        <div className={`flex min-w-0 items-center ${compact ? '' : 'gap-2.5'}`}>
          {currentUser.picture ? (
            <img
              src={currentUser.picture}
              alt={currentUser.name}
              width={32}
              height={32}
              className="h-8 w-8 shrink-0 rounded-full object-cover ring-1 ring-slate-300 dark:ring-zinc-700"
            />
          ) : (
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-700 text-xs font-semibold text-white dark:bg-zinc-300 dark:text-zinc-950">
              {getSenderInitials(currentUser.name || currentUser.email)}
            </div>
          )}
          {!compact && (
            <div className="min-w-0">
              <div className="truncate text-[13px] font-semibold leading-tight text-slate-900 dark:text-zinc-100">
                {currentUser.name}
              </div>
              <div className="truncate text-[11px] text-slate-600 dark:text-zinc-400">
                {currentUser.email}
              </div>
            </div>
          )}
        </div>
        {!compact && (
          <ChevronsUpDown
            aria-hidden="true"
            className="h-3.5 w-3.5 shrink-0 text-slate-500 dark:text-zinc-400"
          />
        )}
      </button>

      {open && (
        <div
          id={menuId}
          aria-label="Google accounts"
          className="animate-cm-pop absolute left-0 top-full z-40 mt-1.5 w-full min-w-[236px] overflow-hidden rounded-xl border border-slate-200 bg-white py-1.5 shadow-lg dark:border-zinc-700 dark:bg-zinc-900"
        >
          <div className="px-3 py-1.5 text-[11px] font-semibold text-slate-600 dark:text-zinc-400">
            Accounts ({accounts.length})
          </div>

          <div className="max-h-56 space-y-0.5 overflow-y-auto px-1.5">
            {accounts.map((acc) => {
              const isActive = acc.email === currentUser.email;
              return (
                <div
                  key={acc.email}
                  className="flex items-center justify-between gap-1 rounded-lg hover:bg-slate-100/80 dark:hover:bg-zinc-800/70"
                >
                  <button
                    type="button"
                    aria-current={isActive ? 'true' : undefined}
                    onClick={() => {
                      setOpen(false);
                      if (!isActive) void onSwitch(acc.email);
                    }}
                    className="flex min-h-11 min-w-0 flex-1 items-center gap-2.5 rounded-lg px-2 py-1.5 text-left active:bg-slate-200/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 dark:focus-visible:ring-zinc-400 sm:min-h-9 dark:active:bg-zinc-800"
                  >
                    {acc.picture ? (
                      <img
                        src={acc.picture}
                        alt=""
                        width={24}
                        height={24}
                        className="h-6 w-6 shrink-0 rounded-full object-cover"
                      />
                    ) : (
                      <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-slate-700 text-[10px] font-semibold text-white dark:bg-zinc-300 dark:text-zinc-950">
                        {getSenderInitials(acc.name || acc.email)}
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-xs font-medium text-slate-900 dark:text-zinc-100">
                        {acc.name}
                      </div>
                      <div className="truncate text-[11px] text-slate-600 dark:text-zinc-400">
                        {acc.email}
                      </div>
                    </div>
                    {isActive && (
                      <Check
                        aria-hidden="true"
                        className="h-4 w-4 shrink-0 text-slate-700 dark:text-zinc-300"
                      />
                    )}
                  </button>

                  {accounts.length > 1 && (
                    <button
                      type="button"
                      onClick={() => {
                        setOpen(false);
                        void onRemove(acc.email);
                      }}
                      aria-label={`Remove ${acc.email}`}
                      title={`Remove ${acc.email}`}
                      className="flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-lg text-slate-600 transition-colors hover:bg-rose-900/10 hover:text-rose-900/80 active:bg-rose-900/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-700/50 sm:min-h-8 sm:min-w-8 dark:text-zinc-400 dark:hover:bg-rose-950/40 dark:hover:text-rose-200/80 dark:active:bg-rose-950/60"
                    >
                      <Trash2 aria-hidden="true" className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          <div className="my-1 border-t border-slate-200 dark:border-zinc-800" />

          <a
            href="/api/auth/login"
            className="flex min-h-11 items-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-950 active:bg-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-slate-500 dark:focus-visible:ring-zinc-400 sm:min-h-9 dark:text-zinc-200 dark:hover:bg-zinc-800/80 dark:hover:text-white dark:active:bg-zinc-800"
          >
            <Plus aria-hidden="true" className="h-3.5 w-3.5 text-slate-600 dark:text-zinc-400" />
            Add Google account
          </a>

          <button
            type="button"
            onClick={() => {
              setOpen(false);
              void onRemove();
            }}
            className="flex min-h-11 w-full items-center gap-2 px-3 py-2 text-left text-xs font-medium text-rose-900/80 transition-colors hover:bg-rose-900/10 active:bg-rose-900/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-rose-700/50 sm:min-h-9 dark:text-rose-300/80 dark:hover:bg-rose-950/40 dark:active:bg-rose-950/60"
          >
            <LogOut aria-hidden="true" className="h-3.5 w-3.5" />
            Sign out all accounts
          </button>
        </div>
      )}
    </div>
  );
}
