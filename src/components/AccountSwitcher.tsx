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
        className="flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left transition hover:bg-zinc-200/60"
      >
        <div className="flex min-w-0 items-center gap-2.5">
          {currentUser.picture ? (
            <img
              src={currentUser.picture}
              alt={currentUser.name}
              className="h-7 w-7 shrink-0 rounded-full object-cover ring-1 ring-zinc-200"
            />
          ) : (
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-zinc-900 text-[11px] font-semibold text-white">
              {getInitials(currentUser.name, currentUser.email)}
            </div>
          )}
          <div className="min-w-0">
            <div className="truncate text-[13px] font-semibold leading-tight text-zinc-900">
              {currentUser.name}
            </div>
            <div className="truncate text-[11px] text-zinc-500">{currentUser.email}</div>
          </div>
        </div>
        <ChevronsUpDown className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
      </button>

      {open && (
        <div className="absolute left-0 right-0 top-full z-40 mt-1.5 overflow-hidden rounded-xl border border-zinc-200 bg-white py-1 shadow-lg">
          <div className="px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
            Accounts ({accounts.length})
          </div>

          <div className="max-h-56 overflow-y-auto">
            {accounts.map((acc) => {
              const isActive = acc.email === currentUser.email;
              return (
                <div
                  key={acc.email}
                  className="group flex items-center justify-between px-2 py-1 hover:bg-zinc-50"
                >
                  <button
                    type="button"
                    onClick={() => {
                      setOpen(false);
                      if (!isActive) void onSwitch(acc.email);
                    }}
                    className="flex min-w-0 flex-1 items-center gap-2 rounded-md px-1 py-1 text-left"
                  >
                    {acc.picture ? (
                      <img
                        src={acc.picture}
                        alt={acc.name}
                        className="h-6 w-6 shrink-0 rounded-full object-cover"
                      />
                    ) : (
                      <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-zinc-800 text-[10px] font-medium text-white">
                        {getInitials(acc.name, acc.email)}
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-xs font-medium text-zinc-900">{acc.name}</div>
                      <div className="truncate text-[11px] text-zinc-500">{acc.email}</div>
                    </div>
                    {isActive && <Check className="h-3.5 w-3.5 shrink-0 text-zinc-900" />}
                  </button>

                  {accounts.length > 1 && (
                    <button
                      type="button"
                      onClick={() => {
                        setOpen(false);
                        void onRemove(acc.email);
                      }}
                      title={`Remove ${acc.email}`}
                      className="ml-1 rounded p-1 text-zinc-400 opacity-0 transition hover:bg-red-50 hover:text-red-600 group-hover:opacity-100"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          <div className="my-1 border-t border-zinc-100" />

          <a
            href="/api/auth/login"
            className="flex items-center gap-2 px-3 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-50 hover:text-zinc-950"
          >
            <Plus className="h-3.5 w-3.5 text-zinc-500" />
            Add Google account
          </a>

          <button
            type="button"
            onClick={() => {
              setOpen(false);
              void onRemove();
            }}
            className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs font-medium text-red-600 hover:bg-red-50"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign out all accounts
          </button>
        </div>
      )}
    </div>
  );
}
