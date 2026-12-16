import { useEffect, useRef, useState } from 'react';
import { Check, ChevronsUpDown, LogOut, Plus, Trash2 } from 'lucide-react';
import type { UserProfile } from '../types';

interface AccountSwitcherProps {
  currentUser: UserProfile;
  accounts: UserProfile[];
  onSwitch: (email: string) => Promise<void>;
  onRemove: (email?: string) => Promise<void>;
}

function getInitials(name: string, email: string): string {
  const source = (name || email).trim();
  const parts = source.split(/\s+/);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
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
    if (open) {
      document.addEventListener('mousedown', handleOutside);
    }
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [open]);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left transition hover:bg-zinc-200/70 dark:hover:bg-zinc-800/80"
      >
        <div className="flex min-w-0 items-center gap-2.5">
          {currentUser.picture ? (
            <img
              src={currentUser.picture}
              alt={currentUser.name}
              className="h-8 w-8 shrink-0 rounded-full object-cover ring-1 ring-zinc-200 dark:ring-zinc-700"
            />
          ) : (
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-zinc-900 text-xs font-semibold text-white dark:bg-zinc-100 dark:text-zinc-900">
              {getInitials(currentUser.name, currentUser.email)}
            </div>
          )}
          <div className="min-w-0">
            <div className="truncate text-[13px] font-semibold leading-tight text-zinc-900 dark:text-zinc-100">
              {currentUser.name}
            </div>
            <div className="truncate text-[11px] text-zinc-500 dark:text-zinc-400">
              {currentUser.email}
            </div>
          </div>
        </div>
        <ChevronsUpDown className="h-3.5 w-3.5 shrink-0 text-zinc-400 dark:text-zinc-500" />
      </button>

      {open && (
        <div className="absolute left-0 right-0 top-full z-40 mt-1.5 overflow-hidden rounded-xl border border-zinc-200 bg-white py-1.5 shadow-xl dark:border-zinc-800 dark:bg-zinc-900">
          <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
            Accounts ({accounts.length})
          </div>

          <div className="max-h-56 overflow-y-auto">
            {accounts.map((acc) => {
              const isActive = acc.email === currentUser.email;
              return (
                <div
                  key={acc.email}
                  className="group flex items-center justify-between px-2 py-1 hover:bg-zinc-50 dark:hover:bg-zinc-800/60"
                >
                  <button
                    type="button"
                    onClick={() => {
                      setOpen(false);
                      if (!isActive) void onSwitch(acc.email);
                    }}
                    className="flex min-w-0 flex-1 items-center gap-2.5 rounded-lg px-1.5 py-1 text-left"
                  >
                    {acc.picture ? (
                      <img
                        src={acc.picture}
                        alt={acc.name}
                        className="h-6 w-6 shrink-0 rounded-full object-cover"
                      />
                    ) : (
                      <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-zinc-800 text-[10px] font-medium text-white dark:bg-zinc-200 dark:text-zinc-900">
                        {getInitials(acc.name, acc.email)}
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-xs font-medium text-zinc-900 dark:text-zinc-100">
                        {acc.name}
                      </div>
                      <div className="truncate text-[11px] text-zinc-500 dark:text-zinc-400">
                        {acc.email}
                      </div>
                    </div>
                    {isActive && <Check className="h-3.5 w-3.5 shrink-0 text-blue-500" />}
                  </button>

                  {accounts.length > 1 && (
                    <button
                      type="button"
                      onClick={() => {
                        setOpen(false);
                        void onRemove(acc.email);
                      }}
                      title={`Remove ${acc.email}`}
                      className="ml-1 rounded p-1 text-zinc-400 opacity-0 transition hover:bg-red-50 hover:text-red-600 group-hover:opacity-100 dark:hover:bg-red-950/60 dark:hover:text-red-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          <div className="my-1 border-t border-zinc-100 dark:border-zinc-800" />

          <a
            href="/api/auth/login"
            className="flex items-center gap-2 px-3 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-50 hover:text-zinc-950 dark:text-zinc-300 dark:hover:bg-zinc-800/60 dark:hover:text-white"
          >
            <Plus className="h-3.5 w-3.5 text-zinc-500 dark:text-zinc-400" />
            Add Google account
          </a>

          <button
            type="button"
            onClick={() => {
              setOpen(false);
              void onRemove();
            }}
            className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs font-medium text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign out all accounts
          </button>
        </div>
      )}
    </div>
  );
}
