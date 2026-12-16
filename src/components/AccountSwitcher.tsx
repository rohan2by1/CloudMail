import { useEffect, useRef, useState } from 'react';
import { Check, ChevronsUpDown, LogOut, Plus, Trash2 } from 'lucide-react';
import type { UserProfile } from '../types';
import { getSenderInitials } from '../utils/sender';

interface AccountSwitcherProps {
  currentUser: UserProfile;
  accounts: UserProfile[];
  onSwitch: (email: string) => Promise<void>;
  onRemove: (email?: string) => Promise<void>;
}

export function AccountSwitcher({
  currentUser,
  accounts,
  onSwitch,
  onRemove,
}: AccountSwitcherProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    function handleEscape(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setOpen(false);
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
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label="Switch Google account"
        className="flex w-full items-center justify-between gap-2 rounded-xl border border-transparent px-2 py-2 text-left transition-colors duration-150 hover:bg-slate-200/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:hover:bg-zinc-800/80"
      >
        <div className="flex min-w-0 items-center gap-2.5">
          {currentUser.picture ? (
            <img
              src={currentUser.picture}
              alt={currentUser.name}
              className="h-8 w-8 shrink-0 rounded-full object-cover ring-1 ring-slate-200 dark:ring-zinc-700"
            />
          ) : (
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-blue-600 text-xs font-semibold text-white">
              {getSenderInitials(currentUser.name || currentUser.email)}
            </div>
          )}
          <div className="min-w-0">
            <div className="truncate text-[13px] font-semibold leading-tight text-slate-900 dark:text-zinc-100">
              {currentUser.name}
            </div>
            <div className="truncate text-[11px] text-slate-500 dark:text-zinc-400">
              {currentUser.email}
            </div>
          </div>
        </div>
        <ChevronsUpDown className="h-3.5 w-3.5 shrink-0 text-slate-400 dark:text-zinc-500" />
      </button>

      {open && (
        <div
          role="menu"
          className="animate-cm-pop absolute left-0 right-0 top-full z-40 mt-1.5 overflow-hidden rounded-xl border border-slate-200 bg-white py-1.5 shadow-lg dark:border-zinc-800 dark:bg-zinc-900"
        >
          <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-zinc-500">
            Accounts ({accounts.length})
          </div>

          <div className="max-h-56 overflow-y-auto">
            {accounts.map((acc) => {
              const isActive = acc.email === currentUser.email;
              return (
                <div
                  key={acc.email}
                  className="group flex items-center justify-between px-2 py-0.5 hover:bg-slate-50 dark:hover:bg-zinc-800/60"
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setOpen(false);
                      if (!isActive) void onSwitch(acc.email);
                    }}
                    className="flex min-w-0 flex-1 items-center gap-2.5 rounded-lg px-1.5 py-1.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                  >
                    {acc.picture ? (
                      <img
                        src={acc.picture}
                        alt={acc.name}
                        className="h-6 w-6 shrink-0 rounded-full object-cover"
                      />
                    ) : (
                      <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-blue-600 text-[10px] font-semibold text-white">
                        {getSenderInitials(acc.name || acc.email)}
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-xs font-medium text-slate-900 dark:text-zinc-100">
                        {acc.name}
                      </div>
                      <div className="truncate text-[11px] text-slate-500 dark:text-zinc-400">
                        {acc.email}
                      </div>
                    </div>
                    {isActive && (
                      <Check className="h-3.5 w-3.5 shrink-0 text-blue-600 dark:text-blue-400" />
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
                      className="ml-1 rounded p-1 text-slate-400 opacity-0 transition-opacity duration-150 hover:bg-red-50 hover:text-red-600 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 group-hover:opacity-100 dark:hover:bg-red-950/60 dark:hover:text-red-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          <div className="my-1 border-t border-slate-100 dark:border-zinc-800" />

          <a
            href="/api/auth/login"
            role="menuitem"
            className="flex items-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-600 dark:text-zinc-300 dark:hover:bg-zinc-800/60 dark:hover:text-white"
          >
            <Plus className="h-3.5 w-3.5 text-slate-500 dark:text-zinc-400" />
            Add Google account
          </a>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              void onRemove();
            }}
            className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs font-medium text-red-600 transition-colors hover:bg-red-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-red-500 dark:text-red-400 dark:hover:bg-red-950/40"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign out all accounts
          </button>
        </div>
      )}
    </div>
  );
}
