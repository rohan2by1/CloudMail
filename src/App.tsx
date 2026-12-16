import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Archive,
  ChevronRight,
  FileText,
  Inbox,
  Mail,
  Moon,
  PenSquare,
  RefreshCw,
  Search,
  Send,
  Star,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import {
  fetchAuthMe,
  fetchMessageDetail,
  fetchMessages,
  logout,
  modifyMessage,
  setActiveAccountHeader,
  switchAccount,
} from './api';
import { AccountSwitcher } from './components/AccountSwitcher';
import { ComposeModal, type ComposeDraft } from './components/ComposeModal';
import { MessageView } from './components/MessageView';
import type {
  AuthState,
  MessageAction,
  MessageDetail,
  MessageSummary,
} from './types';
import { formatSender, getAvatarTone, getSenderInitials } from './utils/sender';

const FOLDERS = [
  { id: 'INBOX', label: 'Inbox', icon: Inbox },
  { id: 'STARRED', label: 'Starred', icon: Star },
  { id: 'SENT', label: 'Sent', icon: Send },
  { id: 'DRAFT', label: 'Drafts', icon: FileText },
  { id: 'ALL', label: 'All Mail', icon: Mail },
  { id: 'TRASH', label: 'Trash', icon: Trash2 },
  { id: 'SPAM', label: 'Spam', icon: AlertCircle },
] as const;

function formatShortDate(internalDate: string, fallback: string): string {
  const ms = Number(internalDate);
  if (!Number.isFinite(ms) || ms <= 0) return fallback;
  const date = new Date(ms);
  const now = new Date();
  if (date.toDateString() === now.toDateString()) {
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }
  return date.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

export default function App() {
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    const saved = localStorage.getItem('cloudmail_theme');
    if (saved === 'light' || saved === 'dark') return saved;
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  });

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    localStorage.setItem('cloudmail_theme', theme);
  }, [theme]);

  const [auth, setAuth] = useState<AuthState | null>(null);
  const [authLoading, setAuthLoading] = useState(true);

  const [activeFolder, setActiveFolder] = useState<string>('INBOX');
  const [listFilter, setListFilter] = useState<'all' | 'unread'>('all');
  const [searchInput, setSearchInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');

  const [messages, setMessages] = useState<MessageSummary[]>([]);
  const [nextPageToken, setNextPageToken] = useState<string | null>(null);
  const [loadingList, setLoadingList] = useState(false);
  const [listError, setListError] = useState<string | null>(null);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedMessage, setSelectedMessage] = useState<MessageDetail | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  const [composeDraft, setComposeDraft] = useState<ComposeDraft | null>(null);
  const [authError] = useState<string | null>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('auth_error');
  });

  const searchInputRef = useRef<HTMLInputElement>(null);

  const loadAuth = useCallback(async () => {
    setAuthLoading(true);
    try {
      const state = await fetchAuthMe();
      setActiveAccountHeader(state.user?.email ?? null);
      setAuth(state);
    } catch {
      setActiveAccountHeader(null);
      setAuth({ authenticated: false, configured: false, user: null, accounts: [] });
    } finally {
      setAuthLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAuth();
  }, [loadAuth]);

  const loadMessages = useCallback(
    async (opts?: { pageToken?: string; append?: boolean }) => {
      if (!auth?.authenticated || !auth.user) return;
      setLoadingList(true);
      setListError(null);
      try {
        const res = await fetchMessages({
          labelId: activeFolder,
          q: searchQuery,
          pageToken: opts?.pageToken,
        });
        setMessages((prev) => (opts?.append ? [...prev, ...res.messages] : res.messages));
        setNextPageToken(res.nextPageToken);
      } catch (err) {
        setListError(err instanceof Error ? err.message : 'Failed to load messages');
      } finally {
        setLoadingList(false);
      }
    },
    [auth?.authenticated, auth?.user, activeFolder, searchQuery]
  );

  useEffect(() => {
    if (auth?.authenticated && auth.user) {
      setSelectedId(null);
      setSelectedMessage(null);
      void loadMessages();
    }
  }, [auth?.authenticated, auth?.user?.email, activeFolder, searchQuery, loadMessages]);

  const visibleMessages = useMemo(() => {
    if (listFilter === 'unread') {
      return messages.filter((m) => m.isUnread);
    }
    return messages;
  }, [messages, listFilter]);

  const unreadCount = useMemo(
    () => messages.reduce((acc, m) => acc + (m.isUnread ? 1 : 0), 0),
    [messages]
  );

  const handleSelectMessage = useCallback(async (msg: MessageSummary) => {
    setSelectedId(msg.id);
    setLoadingDetail(true);
    try {
      const detail = await fetchMessageDetail(msg.id);
      setSelectedMessage(detail);
      if (msg.isUnread) {
        await modifyMessage(msg.id, 'markRead');
        setMessages((prev) =>
          prev.map((m) => (m.id === msg.id ? { ...m, isUnread: false } : m))
        );
        setSelectedMessage((prev) => (prev ? { ...prev, isUnread: false } : prev));
      }
    } catch (err) {
      setListError(err instanceof Error ? err.message : 'Failed to open message');
    } finally {
      setLoadingDetail(false);
    }
  }, []);

  const handleAction = useCallback(
    async (id: string, action: MessageAction) => {
      await modifyMessage(id, action);

      if (action === 'archive' || action === 'trash' || action === 'untrash') {
        setMessages((prev) => prev.filter((m) => m.id !== id));
        if (selectedId === id) {
          setSelectedId(null);
          setSelectedMessage(null);
        }
        return;
      }

      setMessages((prev) =>
        prev.map((m) => {
          if (m.id !== id) return m;
          if (action === 'markRead') return { ...m, isUnread: false };
          if (action === 'markUnread') return { ...m, isUnread: true };
          if (action === 'star') return { ...m, isStarred: true };
          if (action === 'unstar') return { ...m, isStarred: false };
          return m;
        })
      );

      if (selectedMessage?.id === id) {
        setSelectedMessage((prev) => {
          if (!prev) return prev;
          if (action === 'markRead') return { ...prev, isUnread: false };
          if (action === 'markUnread') return { ...prev, isUnread: true };
          if (action === 'star') return { ...prev, isStarred: true };
          if (action === 'unstar') return { ...prev, isStarred: false };
          return prev;
        });
      }
    },
    [selectedId, selectedMessage?.id]
  );

  // Keyboard shortcuts: c = compose, / = search, r = refresh, j/k = navigate, e = archive, s = star
  useEffect(() => {
    if (!auth?.authenticated) return;
    function onKeyDown(e: KeyboardEvent) {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || composeDraft) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.key === 'c') {
        e.preventDefault();
        setComposeDraft({ title: 'New Message', to: '', subject: '', body: '' });
      } else if (e.key === '/') {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if (e.key === 'r') {
        e.preventDefault();
        void loadMessages();
      } else if (e.key === 'j' || e.key === 'ArrowDown') {
        if (visibleMessages.length === 0) return;
        e.preventDefault();
        const idx = visibleMessages.findIndex((m) => m.id === selectedId);
        const next = visibleMessages[Math.min(idx + 1, visibleMessages.length - 1)];
        if (next && next.id !== selectedId) void handleSelectMessage(next);
      } else if (e.key === 'k' || e.key === 'ArrowUp') {
        if (visibleMessages.length === 0) return;
        e.preventDefault();
        const idx = visibleMessages.findIndex((m) => m.id === selectedId);
        const prev = visibleMessages[idx <= 0 ? 0 : idx - 1];
        if (prev && prev.id !== selectedId) void handleSelectMessage(prev);
      } else if (e.key === 'e' && selectedId) {
        e.preventDefault();
        void handleAction(selectedId, 'archive');
      } else if (e.key === 's' && selectedId) {
        e.preventDefault();
        const current = messages.find((m) => m.id === selectedId);
        if (current) void handleAction(selectedId, current.isStarred ? 'unstar' : 'star');
      } else if (e.key === 'Escape' && selectedId) {
        setSelectedId(null);
        setSelectedMessage(null);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    auth?.authenticated,
    composeDraft,
    loadMessages,
    visibleMessages,
    selectedId,
    messages,
    handleSelectMessage,
    handleAction,
  ]);

  function handleReply(msg: MessageDetail) {
    const subject = msg.subject.toLowerCase().startsWith('re:')
      ? msg.subject
      : `Re: ${msg.subject}`;
    const refs = [msg.referencesHeader, msg.messageIdHeader].filter(Boolean).join(' ');
    setComposeDraft({
      title: 'Reply',
      to: msg.from,
      subject,
      body: `\n\nOn ${msg.date}, ${msg.from} wrote:\n> ${(msg.text || msg.snippet)
        .split('\n')
        .join('\n> ')}`,
      threadId: msg.threadId,
      inReplyTo: msg.messageIdHeader,
      references: refs,
    });
  }

  async function handleSwitchAccount(email: string) {
    const res = await switchAccount(email);
    setActiveAccountHeader(res.user.email);
    setSelectedId(null);
    setSelectedMessage(null);
    setMessages([]);
    setAuth((prev) =>
      prev
        ? { ...prev, user: res.user, accounts: res.accounts }
        : { authenticated: true, configured: true, user: res.user, accounts: res.accounts }
    );
  }

  async function handleRemoveAccount(email?: string) {
    const res = await logout(email);
    if (!res.user || res.accounts.length === 0) {
      setActiveAccountHeader(null);
      setAuth({
        authenticated: false,
        configured: auth?.configured ?? true,
        user: null,
        accounts: [],
      });
      setMessages([]);
      setSelectedMessage(null);
      setSelectedId(null);
      return;
    }

    setActiveAccountHeader(res.user.email);
    setSelectedId(null);
    setSelectedMessage(null);
    setMessages([]);
    setAuth((prev) =>
      prev
        ? { ...prev, user: res.user, accounts: res.accounts }
        : { authenticated: true, configured: true, user: res.user, accounts: res.accounts }
    );
  }

  if (authLoading) {
    return (
      <div className="flex h-full items-center justify-center bg-white dark:bg-zinc-950">
        <div className="flex flex-col items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-600 text-white">
            <Mail className="h-5 w-5" />
          </div>
          <RefreshCw className="h-4 w-4 animate-spin text-slate-400" />
        </div>
      </div>
    );
  }

  if (!auth?.authenticated || !auth.user) {
    return (
      <div className="flex min-h-full items-center justify-center bg-slate-50 p-6 dark:bg-zinc-950">
        <div className="animate-cm-pop w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-7 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-600 text-white">
                <Mail className="h-4.5 w-4.5" />
              </div>
              <div>
                <span className="block text-base font-bold tracking-tight text-slate-950 dark:text-zinc-50">
                  CloudMail
                </span>
                <span className="block text-[11px] font-medium text-slate-500 dark:text-zinc-400">
                  Fast, distraction-free Gmail
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
              className="rounded-lg p-2 text-slate-500 transition-colors hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:text-zinc-400 dark:hover:bg-zinc-800"
              aria-label="Toggle theme"
              title="Toggle theme"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>

          <p className="mt-4 text-[13px] leading-relaxed text-slate-600 dark:text-zinc-400">
            Connect one or more Google accounts to read, search, and send email with a clean,
            keyboard-first workspace.
          </p>

          <div className="mt-4 flex flex-wrap gap-1.5">
            {['Multi-account', 'Keyboard-first', 'Edge-hosted'].map((tag) => (
              <span
                key={tag}
                className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-400"
              >
                {tag}
              </span>
            ))}
          </div>

          {authError && (
            <div
              role="alert"
              className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/50 dark:text-red-300"
            >
              Sign-in error: <span className="font-semibold">{authError}</span>
            </div>
          )}

          {!auth?.configured ? (
            <div className="mt-5 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs leading-relaxed text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-200">
              <div className="font-semibold">OAuth Credentials Required</div>
              <p className="mt-1">
                Set <code>GOOGLE_CLIENT_ID</code>, <code>GOOGLE_CLIENT_SECRET</code>, and{' '}
                <code>SESSION_SECRET</code>.
              </p>
            </div>
          ) : (
            <a
              href="/api/auth/login"
              className="mt-6 flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-zinc-900"
            >
              Sign in with Google
              <ChevronRight className="h-3.5 w-3.5" />
            </a>
          )}
        </div>
      </div>
    );
  }

  const activeFolderMeta = FOLDERS.find((f) => f.id === activeFolder);

  return (
    <div className="flex h-full bg-white text-slate-900 dark:bg-zinc-950 dark:text-zinc-100">
      {/* Left Rail: Brand, Accounts, Compose, Folders, Theme Toggle */}
      <aside className="hidden w-60 shrink-0 flex-col border-r border-slate-200 bg-slate-50/70 p-3 sm:flex dark:border-zinc-800/80 dark:bg-zinc-900/50">
        <div className="mb-2 flex items-center gap-2 px-2 py-1">
          <div className="flex h-6 w-6 items-center justify-center rounded-lg bg-blue-600 text-white">
            <Mail className="h-3.5 w-3.5" />
          </div>
          <span className="text-sm font-bold tracking-tight text-slate-950 dark:text-zinc-50">
            CloudMail
          </span>
        </div>

        <AccountSwitcher
          currentUser={auth.user}
          accounts={auth.accounts}
          onSwitch={handleSwitchAccount}
          onRemove={handleRemoveAccount}
        />

        <button
          type="button"
          onClick={() =>
            setComposeDraft({
              title: 'New Message',
              to: '',
              subject: '',
              body: '',
            })
          }
          className="mt-3 flex items-center justify-between rounded-xl bg-blue-600 px-3.5 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-zinc-900"
        >
          <span className="flex items-center gap-2">
            <PenSquare className="h-3.5 w-3.5" />
            New Message
          </span>
          <kbd className="rounded bg-blue-700/80 px-1.5 py-0.5 font-sans text-[10px] font-medium text-blue-100">
            C
          </kbd>
        </button>

        <nav aria-label="Mail folders" className="mt-4 flex-1 space-y-0.5">
          {FOLDERS.map((folder) => {
            const Icon = folder.icon;
            const active = activeFolder === folder.id;
            const showUnreadBadge = folder.id === 'INBOX' && activeFolder === 'INBOX' && unreadCount > 0;
            return (
              <button
                key={folder.id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => setActiveFolder(folder.id)}
                className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-[13px] transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                  active
                    ? 'bg-blue-50 font-semibold text-blue-700 dark:bg-blue-500/15 dark:text-blue-300'
                    : 'text-slate-600 hover:bg-slate-200/50 hover:text-slate-900 dark:text-zinc-400 dark:hover:bg-zinc-800/50 dark:hover:text-zinc-100'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon
                    className={`h-4 w-4 ${
                      active
                        ? 'text-blue-600 dark:text-blue-400'
                        : 'text-slate-400 dark:text-zinc-500'
                    }`}
                  />
                  {folder.label}
                </span>
                {showUnreadBadge && (
                  <span className="rounded-full bg-blue-600 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums leading-none text-white dark:bg-blue-500">
                    {unreadCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="mt-2 space-y-2 border-t border-slate-200/80 pt-2.5 dark:border-zinc-800/80">
          <div className="flex items-center justify-between px-2 text-[10px] text-slate-400 dark:text-zinc-500">
            <span>J/K navigate</span>
            <span>E archive · S star</span>
          </div>
          <button
            type="button"
            onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
            className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-200/50 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:text-zinc-400 dark:hover:bg-zinc-800/60 dark:hover:text-zinc-100"
          >
            <span className="flex items-center gap-2">
              {theme === 'dark' ? (
                <Sun className="h-3.5 w-3.5" />
              ) : (
                <Moon className="h-3.5 w-3.5" />
              )}
              {theme === 'dark' ? 'Light mode' : 'Dark mode'}
            </span>
          </button>
        </div>
      </aside>

      {/* Middle Pane: Search, Filter & Message List */}
      <section
        aria-label="Message list"
        className={`flex min-h-0 w-full flex-col border-r border-slate-200 bg-white lg:w-[400px] lg:shrink-0 dark:border-zinc-800/80 dark:bg-zinc-950 ${
          selectedId ? 'hidden lg:flex' : 'flex'
        }`}
      >
        {/* Mobile Header */}
        <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-3 py-2 sm:hidden dark:border-zinc-800/80">
          <div className="min-w-0 flex-1">
            <AccountSwitcher
              currentUser={auth.user}
              accounts={auth.accounts}
              onSwitch={handleSwitchAccount}
              onRemove={handleRemoveAccount}
            />
          </div>
          <button
            type="button"
            onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
            className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:text-zinc-400 dark:hover:bg-zinc-800"
            aria-label="Toggle theme"
            title="Toggle theme"
          >
            {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={() =>
              setComposeDraft({ title: 'New Message', to: '', subject: '', body: '' })
            }
            className="rounded-lg bg-blue-600 p-2 text-white hover:bg-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            aria-label="Compose new message"
            title="Compose"
          >
            <PenSquare className="h-4 w-4" />
          </button>
        </div>

        {/* Search & Refresh */}
        <div className="flex h-13 shrink-0 items-center gap-2 border-b border-slate-200 px-3 dark:border-zinc-800/80">
          <select
            aria-label="Select mail folder"
            value={activeFolder}
            onChange={(e) => setActiveFolder(e.target.value)}
            className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs font-medium text-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 sm:hidden dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200"
          >
            {FOLDERS.map((f) => (
              <option key={f.id} value={f.id}>
                {f.label}
              </option>
            ))}
          </select>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              setSearchQuery(searchInput);
            }}
            className="flex flex-1 items-center gap-2 rounded-lg border border-slate-200/80 bg-slate-100/70 px-3 py-1.5 transition-colors focus-within:border-blue-500 focus-within:bg-white focus-within:ring-2 focus-within:ring-blue-600/20 dark:border-zinc-800 dark:bg-zinc-900 dark:focus-within:border-blue-500 dark:focus-within:bg-zinc-900"
          >
            <Search className="h-3.5 w-3.5 shrink-0 text-slate-400 dark:text-zinc-500" />
            <input
              ref={searchInputRef}
              type="text"
              aria-label="Search mail"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search mail..."
              className="w-full bg-transparent text-xs text-slate-900 outline-none placeholder:text-slate-400 dark:text-zinc-100 dark:placeholder:text-zinc-500"
            />
            {searchInput ? (
              <button
                type="button"
                onClick={() => {
                  setSearchInput('');
                  setSearchQuery('');
                }}
                className="rounded p-0.5 text-slate-400 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:hover:text-zinc-200"
                aria-label="Clear search"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            ) : (
              <kbd className="hidden rounded border border-slate-200 bg-white px-1.5 py-0.5 font-sans text-[10px] font-medium text-slate-400 sm:inline-block dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-400">
                /
              </kbd>
            )}
          </form>

          <button
            type="button"
            onClick={() => void loadMessages()}
            disabled={loadingList}
            className="rounded-lg p-1.5 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
            aria-label="Refresh messages"
            title="Refresh (R)"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loadingList ? 'animate-spin' : ''}`} />
          </button>
        </div>

        {/* All / Unread Filter Bar */}
        <div className="flex items-center justify-between border-b border-slate-100 px-4 py-2 dark:border-zinc-800/60">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-slate-800 dark:text-zinc-200">
              {activeFolderMeta?.label}
            </span>
            {searchQuery && (
              <span className="max-w-[140px] truncate rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-medium text-blue-700 dark:bg-blue-500/15 dark:text-blue-300">
                “{searchQuery}”
              </span>
            )}
          </div>
          <div
            role="group"
            aria-label="Filter messages"
            className="flex items-center gap-0.5 rounded-lg bg-slate-100 p-0.5 dark:bg-zinc-900"
          >
            <button
              type="button"
              onClick={() => setListFilter('all')}
              className={`rounded-md px-2.5 py-0.5 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                listFilter === 'all'
                  ? 'bg-white text-slate-900 shadow-2xs dark:bg-zinc-800 dark:text-zinc-100'
                  : 'text-slate-500 hover:text-slate-800 dark:text-zinc-400 dark:hover:text-zinc-200'
              }`}
            >
              All
            </button>
            <button
              type="button"
              onClick={() => setListFilter('unread')}
              className={`rounded-md px-2.5 py-0.5 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                listFilter === 'unread'
                  ? 'bg-white text-slate-900 shadow-2xs dark:bg-zinc-800 dark:text-zinc-100'
                  : 'text-slate-500 hover:text-slate-800 dark:text-zinc-400 dark:hover:text-zinc-200'
              }`}
            >
              Unread{unreadCount > 0 ? ` (${unreadCount})` : ''}
            </button>
          </div>
        </div>

        {listError && (
          <div
            role="alert"
            className="m-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/50 dark:text-red-300"
          >
            {listError}
          </div>
        )}

        <div className="flex-1 divide-y divide-slate-100 overflow-y-auto dark:divide-zinc-800/60">
          {loadingList && messages.length === 0 ? (
            <div className="divide-y divide-slate-100 dark:divide-zinc-800/60">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="flex animate-pulse gap-3 px-4 py-3.5">
                  <div className="h-8 w-8 shrink-0 rounded-full bg-slate-200 dark:bg-zinc-800" />
                  <div className="flex-1 space-y-2">
                    <div className="flex justify-between">
                      <div className="h-3 w-28 rounded bg-slate-200 dark:bg-zinc-800" />
                      <div className="h-2.5 w-10 rounded bg-slate-100 dark:bg-zinc-900" />
                    </div>
                    <div className="h-3 w-3/4 rounded bg-slate-200/80 dark:bg-zinc-800/80" />
                    <div className="h-2.5 w-full rounded bg-slate-100 dark:bg-zinc-900" />
                  </div>
                </div>
              ))}
            </div>
          ) : visibleMessages.length === 0 ? (
            <div className="flex h-56 flex-col items-center justify-center p-6 text-center">
              <div className="mb-2.5 flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 text-slate-400 dark:bg-zinc-900 dark:text-zinc-600">
                <Inbox className="h-5 w-5" />
              </div>
              <p className="text-xs font-medium text-slate-600 dark:text-zinc-400">
                No {listFilter === 'unread' ? 'unread ' : ''}messages in {activeFolderMeta?.label}
              </p>
              {(listFilter === 'unread' || searchQuery) && (
                <button
                  type="button"
                  onClick={() => {
                    setListFilter('all');
                    setSearchInput('');
                    setSearchQuery('');
                  }}
                  className="mt-2.5 rounded-lg border border-slate-200 px-3 py-1 text-[11px] font-medium text-slate-600 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:border-zinc-800 dark:text-zinc-400 dark:hover:bg-zinc-900"
                >
                  Clear filters
                </button>
              )}
            </div>
          ) : (
            visibleMessages.map((msg) => {
              const isSelected = selectedId === msg.id;
              const senderName = formatSender(msg.from);
              return (
                <div
                  key={msg.id}
                  role="button"
                  tabIndex={0}
                  aria-current={isSelected ? 'true' : undefined}
                  onClick={() => void handleSelectMessage(msg)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      void handleSelectMessage(msg);
                    }
                  }}
                  className={`group relative flex cursor-pointer gap-3 border-l-2 px-4 py-3.5 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-600 ${
                    isSelected
                      ? 'border-l-blue-600 bg-blue-50/50 dark:border-l-blue-500 dark:bg-blue-950/25'
                      : 'border-l-transparent bg-white hover:bg-slate-50 dark:bg-zinc-950 dark:hover:bg-zinc-900/50'
                  }`}
                >
                  {/* Sender Avatar */}
                  <div className="relative mt-0.5 shrink-0">
                    <div
                      className={`flex h-8 w-8 items-center justify-center rounded-full text-[11px] font-semibold ${getAvatarTone(
                        senderName
                      )}`}
                    >
                      {getSenderInitials(senderName)}
                    </div>
                    {msg.isUnread && (
                      <span
                        className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-blue-600 ring-2 ring-white dark:bg-blue-500 dark:ring-zinc-950"
                        aria-label="Unread"
                      />
                    )}
                  </div>

                  {/* Content */}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`truncate text-[13px] ${
                          msg.isUnread
                            ? 'font-semibold text-slate-950 dark:text-zinc-50'
                            : 'font-medium text-slate-700 dark:text-zinc-300'
                        }`}
                      >
                        {senderName}
                      </span>

                      <div className="flex shrink-0 items-center gap-1">
                        <div className="hidden items-center gap-0.5 group-hover:flex group-focus-within:flex">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleAction(msg.id, 'archive');
                            }}
                            className="rounded p-1 text-slate-400 transition-colors hover:bg-slate-200/70 hover:text-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
                            aria-label="Archive message"
                            title="Archive"
                          >
                            <Archive className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleAction(msg.id, 'trash');
                            }}
                            className="rounded p-1 text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 dark:hover:bg-red-950/60 dark:hover:text-red-400"
                            aria-label="Move to trash"
                            title="Trash"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleAction(msg.id, msg.isStarred ? 'unstar' : 'star');
                          }}
                          className="rounded p-0.5 text-slate-300 transition-colors hover:text-amber-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:text-zinc-600"
                          aria-label={msg.isStarred ? 'Unstar message' : 'Star message'}
                          aria-pressed={msg.isStarred}
                        >
                          <Star
                            className={`h-3.5 w-3.5 ${
                              msg.isStarred ? 'fill-amber-400 text-amber-400' : ''
                            }`}
                          />
                        </button>

                        <span className="ml-1 text-[11px] tabular-nums text-slate-400 dark:text-zinc-500">
                          {formatShortDate(msg.internalDate, msg.date)}
                        </span>
                      </div>
                    </div>

                    <div
                      className={`mt-0.5 truncate text-xs ${
                        msg.isUnread
                          ? 'font-semibold text-slate-900 dark:text-zinc-100'
                          : 'text-slate-600 dark:text-zinc-400'
                      }`}
                    >
                      {msg.subject || '(No subject)'}
                    </div>
                    <div className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-zinc-500">
                      {msg.snippet}
                    </div>
                  </div>
                </div>
              );
            })
          )}

          {nextPageToken && (
            <div className="p-3 text-center">
              <button
                type="button"
                onClick={() => void loadMessages({ pageToken: nextPageToken, append: true })}
                disabled={loadingList}
                className="rounded-lg border border-slate-200 px-4 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 disabled:opacity-50 dark:border-zinc-800 dark:text-zinc-400 dark:hover:bg-zinc-900"
              >
                {loadingList ? 'Loading...' : 'Load more'}
              </button>
            </div>
          )}
        </div>
      </section>

      {/* Right Pane: Reading View */}
      <main
        aria-label="Message content"
        className={`min-w-0 flex-1 bg-white dark:bg-zinc-950 ${
          selectedId ? 'flex' : 'hidden lg:flex'
        }`}
      >
        {loadingDetail ? (
          <div className="flex flex-1 items-center justify-center text-xs text-slate-400 dark:text-zinc-500">
            <RefreshCw className="mr-2 h-3.5 w-3.5 animate-spin text-blue-600 dark:text-blue-400" />
            Loading message...
          </div>
        ) : selectedMessage ? (
          <div className="w-full">
            <MessageView
              message={selectedMessage}
              onBack={() => {
                setSelectedId(null);
                setSelectedMessage(null);
              }}
              onAction={handleAction}
              onReply={handleReply}
            />
          </div>
        ) : (
          <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-slate-200 bg-slate-50 text-slate-400 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-500">
              <Mail className="h-5 w-5" />
            </div>
            <p className="text-sm font-semibold text-slate-700 dark:text-zinc-300">
              Select an email to read
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">{auth.user.email}</p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-2 text-[11px] text-slate-400 dark:text-zinc-500">
              <span className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 dark:border-zinc-800 dark:bg-zinc-900">
                C Compose
              </span>
              <span className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 dark:border-zinc-800 dark:bg-zinc-900">
                / Search
              </span>
              <span className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 dark:border-zinc-800 dark:bg-zinc-900">
                J / K Navigate
              </span>
            </div>
          </div>
        )}
      </main>

      {composeDraft && (
        <ComposeModal
          draft={composeDraft}
          fromEmail={auth.user.email}
          onClose={() => setComposeDraft(null)}
          onSent={() => {
            setComposeDraft(null);
            if (activeFolder === 'SENT' || activeFolder === 'ALL') {
              void loadMessages();
            }
          }}
        />
      )}
    </div>
  );
}
