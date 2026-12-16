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

const FOLDERS = [
  { id: 'INBOX', label: 'Inbox', icon: Inbox },
  { id: 'STARRED', label: 'Starred', icon: Star },
  { id: 'SENT', label: 'Sent', icon: Send },
  { id: 'DRAFT', label: 'Drafts', icon: FileText },
  { id: 'ALL', label: 'All Mail', icon: Mail },
  { id: 'TRASH', label: 'Trash', icon: Trash2 },
  { id: 'SPAM', label: 'Spam', icon: AlertCircle },
] as const;

const AVATAR_PALETTE = [
  'bg-blue-500/15 text-blue-700 dark:bg-blue-500/20 dark:text-blue-300',
  'bg-emerald-500/15 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300',
  'bg-violet-500/15 text-violet-700 dark:bg-violet-500/20 dark:text-violet-300',
  'bg-amber-500/15 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300',
  'bg-rose-500/15 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300',
  'bg-cyan-500/15 text-cyan-700 dark:bg-cyan-500/20 dark:text-cyan-300',
];

function getAvatarTone(sender: string): string {
  let hash = 0;
  for (let i = 0; i < sender.length; i++) {
    hash = (hash * 31 + sender.charCodeAt(i)) | 0;
  }
  return AVATAR_PALETTE[Math.abs(hash) % AVATAR_PALETTE.length];
}

function getSenderInitials(sender: string): string {
  const clean = sender.replace(/<[^>]+>/g, '').replace(/"/g, '').trim();
  const parts = clean.split(/\s+/);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return clean.slice(0, 2).toUpperCase() || '?';
}

function formatSender(from: string): string {
  const match = from.match(/^"?([^"<]+)"?\s*<.+>$/);
  return match ? match[1].trim() : from;
}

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

  // Keyboard shortcuts: c = compose, / = search, r = refresh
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
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [auth?.authenticated, composeDraft, loadMessages]);

  const visibleMessages = useMemo(() => {
    if (listFilter === 'unread') {
      return messages.filter((m) => m.isUnread);
    }
    return messages;
  }, [messages, listFilter]);

  async function handleSelectMessage(msg: MessageSummary) {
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
  }

  async function handleAction(id: string, action: MessageAction) {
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
  }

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
        <RefreshCw className="h-4 w-4 animate-spin text-zinc-400" />
      </div>
    );
  }

  if (!auth?.authenticated || !auth.user) {
    return (
      <div className="flex min-h-full items-center justify-center bg-zinc-50 p-6 dark:bg-zinc-950">
        <div className="w-full max-w-sm rounded-2xl border border-zinc-200 bg-white p-7 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900">
                <Mail className="h-4 w-4" />
              </div>
              <span className="text-base font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
                CloudMail
              </span>
            </div>

            <button
              type="button"
              onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
              className="rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
              title="Toggle theme"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>

          <p className="mt-3 text-[13px] leading-relaxed text-zinc-500 dark:text-zinc-400">
            Connect one or more Google accounts to read, search, and send email from anywhere.
          </p>

          {authError && (
            <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/50 dark:text-red-300">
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
              className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-zinc-900 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
            >
              Sign in with Google
              <ChevronRight className="h-3.5 w-3.5" />
            </a>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full bg-white text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100">
      {/* Left Rail: Accounts, Compose, Folders, Theme Toggle */}
      <aside className="hidden w-60 shrink-0 flex-col border-r border-zinc-200 bg-zinc-50/80 p-3 sm:flex dark:border-zinc-800/80 dark:bg-zinc-900/50">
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
          className="mt-3 flex items-center justify-between rounded-xl bg-zinc-900 px-3.5 py-2.5 text-xs font-semibold text-white shadow-xs transition hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
        >
          <span className="flex items-center gap-2">
            <PenSquare className="h-3.5 w-3.5" />
            New Message
          </span>
          <kbd className="rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] font-normal text-zinc-400 dark:bg-zinc-200 dark:text-zinc-600">
            C
          </kbd>
        </button>

        <nav className="mt-4 flex-1 space-y-0.5">
          {FOLDERS.map((folder) => {
            const Icon = folder.icon;
            const active = activeFolder === folder.id;
            return (
              <button
                key={folder.id}
                type="button"
                onClick={() => setActiveFolder(folder.id)}
                className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] transition ${
                  active
                    ? 'bg-zinc-200/80 font-semibold text-zinc-950 dark:bg-zinc-800 dark:text-zinc-50'
                    : 'text-zinc-600 hover:bg-zinc-200/40 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800/50 dark:hover:text-zinc-100'
                }`}
              >
                <Icon
                  className={`h-4 w-4 ${
                    active ? 'text-zinc-900 dark:text-zinc-100' : 'text-zinc-400 dark:text-zinc-500'
                  }`}
                />
                {folder.label}
              </button>
            );
          })}
        </nav>

        <div className="mt-2 border-t border-zinc-200/80 pt-2 dark:border-zinc-800/80">
          <button
            type="button"
            onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
            className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-xs font-medium text-zinc-600 transition hover:bg-zinc-200/50 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800/60 dark:hover:text-zinc-100"
          >
            <span className="flex items-center gap-2">
              {theme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
              {theme === 'dark' ? 'Light mode' : 'Dark mode'}
            </span>
          </button>
        </div>
      </aside>

      {/* Middle Pane: Search, Filter & Message List */}
      <section
        className={`flex min-h-0 w-full flex-col border-r border-zinc-200 bg-white lg:w-[400px] lg:shrink-0 dark:border-zinc-800/80 dark:bg-zinc-950 ${
          selectedId ? 'hidden lg:flex' : 'flex'
        }`}
      >
        {/* Mobile Header */}
        <div className="flex items-center justify-between gap-2 border-b border-zinc-200 px-3 py-2 sm:hidden dark:border-zinc-800/80">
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
            className="rounded-lg p-2 text-zinc-500 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
            title="Toggle theme"
          >
            {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={() =>
              setComposeDraft({ title: 'New Message', to: '', subject: '', body: '' })
            }
            className="rounded-lg bg-zinc-900 p-2 text-white dark:bg-zinc-100 dark:text-zinc-900"
            title="Compose"
          >
            <PenSquare className="h-4 w-4" />
          </button>
        </div>

        {/* Search & Refresh */}
        <div className="flex h-13 shrink-0 items-center gap-2 border-b border-zinc-200 px-3 dark:border-zinc-800/80">
          <select
            value={activeFolder}
            onChange={(e) => setActiveFolder(e.target.value)}
            className="rounded-lg border border-zinc-200 bg-zinc-50 px-2 py-1.5 text-xs font-medium text-zinc-800 sm:hidden dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200"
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
            className="flex flex-1 items-center gap-2 rounded-lg bg-zinc-100 px-3 py-1.5 focus-within:bg-white focus-within:ring-1 focus-within:ring-zinc-300 dark:bg-zinc-900 dark:focus-within:bg-zinc-900 dark:focus-within:ring-zinc-700"
          >
            <Search className="h-3.5 w-3.5 shrink-0 text-zinc-400 dark:text-zinc-500" />
            <input
              ref={searchInputRef}
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search mail ( / )"
              className="w-full bg-transparent text-xs text-zinc-900 outline-none placeholder:text-zinc-400 dark:text-zinc-100 dark:placeholder:text-zinc-500"
            />
            {searchInput && (
              <button
                type="button"
                onClick={() => {
                  setSearchInput('');
                  setSearchQuery('');
                }}
                className="text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
                aria-label="Clear search"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </form>

          <button
            type="button"
            onClick={() => void loadMessages()}
            disabled={loadingList}
            className="rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
            title="Refresh (R)"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loadingList ? 'animate-spin' : ''}`} />
          </button>
        </div>

        {/* All / Unread Filter Bar */}
        <div className="flex items-center justify-between border-b border-zinc-100 px-4 py-2 dark:border-zinc-800/60">
          <span className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">
            {FOLDERS.find((f) => f.id === activeFolder)?.label}
          </span>
          <div className="flex items-center gap-1 rounded-lg bg-zinc-100 p-0.5 dark:bg-zinc-900">
            <button
              type="button"
              onClick={() => setListFilter('all')}
              className={`rounded-md px-2.5 py-0.5 text-[11px] font-medium transition ${
                listFilter === 'all'
                  ? 'bg-white text-zinc-900 shadow-2xs dark:bg-zinc-800 dark:text-zinc-100'
                  : 'text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200'
              }`}
            >
              All
            </button>
            <button
              type="button"
              onClick={() => setListFilter('unread')}
              className={`rounded-md px-2.5 py-0.5 text-[11px] font-medium transition ${
                listFilter === 'unread'
                  ? 'bg-white text-zinc-900 shadow-2xs dark:bg-zinc-800 dark:text-zinc-100'
                  : 'text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200'
              }`}
            >
              Unread
            </button>
          </div>
        </div>

        {listError && (
          <div className="m-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/50 dark:text-red-300">
            {listError}
          </div>
        )}

        <div className="flex-1 divide-y divide-zinc-100 overflow-y-auto dark:divide-zinc-800/60">
          {visibleMessages.length === 0 && !loadingList ? (
            <div className="flex h-48 flex-col items-center justify-center p-6 text-center text-xs text-zinc-400 dark:text-zinc-500">
              No {listFilter === 'unread' ? 'unread ' : ''}messages in{' '}
              {FOLDERS.find((f) => f.id === activeFolder)?.label}.
            </div>
          ) : (
            visibleMessages.map((msg) => {
              const isSelected = selectedId === msg.id;
              const senderName = formatSender(msg.from);
              return (
                <div
                  key={msg.id}
                  onClick={() => void handleSelectMessage(msg)}
                  className={`group relative flex cursor-pointer gap-3 px-4 py-3.5 transition ${
                    isSelected
                      ? 'bg-zinc-100 dark:bg-zinc-900'
                      : 'bg-white hover:bg-zinc-50 dark:bg-zinc-950 dark:hover:bg-zinc-900/50'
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
                      <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-blue-500 ring-2 ring-white dark:ring-zinc-950" />
                    )}
                  </div>

                  {/* Content */}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`truncate text-[13px] ${
                          msg.isUnread
                            ? 'font-semibold text-zinc-950 dark:text-zinc-50'
                            : 'font-medium text-zinc-700 dark:text-zinc-300'
                        }`}
                      >
                        {senderName}
                      </span>

                      <div className="flex shrink-0 items-center gap-1">
                        <div className="hidden items-center gap-0.5 group-hover:flex">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleAction(msg.id, 'archive');
                            }}
                            className="rounded p-1 text-zinc-400 hover:bg-zinc-200/70 hover:text-zinc-800 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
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
                            className="rounded p-1 text-zinc-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/60 dark:hover:text-red-400"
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
                          className="p-0.5 text-zinc-300 hover:text-amber-500 dark:text-zinc-600"
                          aria-label="Star"
                        >
                          <Star
                            className={`h-3.5 w-3.5 ${
                              msg.isStarred ? 'fill-amber-400 text-amber-400' : ''
                            }`}
                          />
                        </button>

                        <span className="ml-1 text-[11px] tabular-nums text-zinc-400 dark:text-zinc-500">
                          {formatShortDate(msg.internalDate, msg.date)}
                        </span>
                      </div>
                    </div>

                    <div
                      className={`mt-0.5 truncate text-xs ${
                        msg.isUnread
                          ? 'font-semibold text-zinc-900 dark:text-zinc-100'
                          : 'text-zinc-600 dark:text-zinc-400'
                      }`}
                    >
                      {msg.subject}
                    </div>
                    <div className="mt-0.5 truncate text-[11px] text-zinc-400 dark:text-zinc-500">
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
                className="rounded-lg border border-zinc-200 px-4 py-1.5 text-xs font-medium text-zinc-600 hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-800 dark:text-zinc-400 dark:hover:bg-zinc-900"
              >
                {loadingList ? 'Loading...' : 'Load more'}
              </button>
            </div>
          )}
        </div>
      </section>

      {/* Right Pane: Reading View */}
      <main
        className={`min-w-0 flex-1 bg-white dark:bg-zinc-950 ${
          selectedId ? 'flex' : 'hidden lg:flex'
        }`}
      >
        {loadingDetail ? (
          <div className="flex flex-1 items-center justify-center text-xs text-zinc-400 dark:text-zinc-500">
            <RefreshCw className="mr-2 h-3.5 w-3.5 animate-spin" />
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
            <Mail className="mb-2.5 h-7 w-7 text-zinc-200 dark:text-zinc-800" />
            <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
              Select an email to read
            </p>
            <p className="mt-1 text-[11px] text-zinc-400 dark:text-zinc-500">
              {auth.user.email}
            </p>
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
