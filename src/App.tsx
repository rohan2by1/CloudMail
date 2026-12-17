import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Archive,
  FileText,
  Inbox,
  Lock,
  Mail,
  Menu,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  PenSquare,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Star,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import {
  ApiError,
  fetchAuthMe,
  fetchMessageDetail,
  fetchMessages,
  lockWorkspace,
  logout,
  modifyMessage,
  setActiveAccountHeader,
  switchAccount,
} from './api';
import { AccountSwitcher } from './components/AccountSwitcher';
import { CloudMailIcon } from './components/CloudMailIcon';
import { ComposeModal, type ComposeDraft } from './components/ComposeModal';
import { MessageView } from './components/MessageView';
import { PinLockScreen } from './components/PinLockScreen';
import { PinSettingsModal } from './components/PinSettingsModal';
import type {
  AuthState,
  MessageAction,
  MessageDetail,
  MessageSummary,
} from './types';
import { formatSender, getAvatarTone, getSenderInitials } from './utils/sender';

const MAIL_FOLDERS = [
  { id: 'INBOX', label: 'Inbox', icon: Inbox },
  { id: 'STARRED', label: 'Starred', icon: Star },
  { id: 'SENT', label: 'Sent', icon: Send },
  { id: 'DRAFT', label: 'Drafts', icon: FileText },
  { id: 'ALL', label: 'All Mail', icon: Mail },
] as const;

const MANAGE_FOLDERS = [
  { id: 'TRASH', label: 'Trash', icon: Trash2 },
  { id: 'SPAM', label: 'Spam', icon: AlertCircle },
] as const;

const ALL_FOLDERS = [...MAIL_FOLDERS, ...MANAGE_FOLDERS];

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

function findAdjacentMessage(
  id: string,
  visibleMessages: MessageSummary[],
  allMessages: MessageSummary[]
): MessageSummary | null {
  const visibleIdx = visibleMessages.findIndex((m) => m.id === id);
  if (visibleIdx !== -1) {
    return visibleMessages[visibleIdx + 1] ?? visibleMessages[visibleIdx - 1] ?? null;
  }

  const allIdx = allMessages.findIndex((m) => m.id === id);
  if (allIdx === -1) return null;

  const visibleIds = new Set(visibleMessages.map((m) => m.id));
  for (let i = allIdx + 1; i < allMessages.length; i += 1) {
    if (visibleIds.has(allMessages[i].id)) return allMessages[i];
  }
  for (let i = allIdx - 1; i >= 0; i -= 1) {
    if (visibleIds.has(allMessages[i].id)) return allMessages[i];
  }
  return null;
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

  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const [messages, setMessages] = useState<MessageSummary[]>([]);
  const [nextPageToken, setNextPageToken] = useState<string | null>(null);
  const [loadingList, setLoadingList] = useState(false);
  const [listError, setListError] = useState<string | null>(null);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedMessage, setSelectedMessage] = useState<MessageDetail | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  const [composeDraft, setComposeDraft] = useState<ComposeDraft | null>(null);
  const [pinSettingsOpen, setPinSettingsOpen] = useState(false);
  const [authError] = useState<string | null>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('auth_error');
  });

  const searchInputRef = useRef<HTMLInputElement>(null);
  const mobileMenuTriggerRef = useRef<HTMLButtonElement>(null);
  const mobileDrawerCloseRef = useRef<HTMLButtonElement>(null);
  const mobileDrawerRef = useRef<HTMLDivElement>(null);
  const selectedIdRef = useRef<string | null>(null);
  selectedIdRef.current = selectedId;
  const selectionRequestIdRef = useRef(0);

  const closeMobileNav = useCallback(() => {
    setMobileNavOpen(false);
    requestAnimationFrame(() => {
      mobileMenuTriggerRef.current?.focus();
    });
  }, []);

  // Manage mobile drawer keyboard navigation (Escape + Tab focus trap)
  useEffect(() => {
    if (!mobileNavOpen) return;
    mobileDrawerCloseRef.current?.focus();

    function onDrawerKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeMobileNav();
        return;
      }
      if (e.key !== 'Tab' || !mobileDrawerRef.current) return;
      const focusable = Array.from(
        mobileDrawerRef.current.querySelectorAll<HTMLElement>(
          'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), [tabindex]:not([tabindex="-1"])'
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

    window.addEventListener('keydown', onDrawerKeyDown);
    return () => window.removeEventListener('keydown', onDrawerKeyDown);
  }, [mobileNavOpen, closeMobileNav]);

  const loadAuth = useCallback(async () => {
    setAuthLoading(true);
    try {
      const state = await fetchAuthMe();
      setActiveAccountHeader(state.user?.email ?? null);
      setAuth(state);
    } catch {
      setActiveAccountHeader(null);
      setAuth({
        authenticated: false,
        configured: false,
        user: null,
        accounts: [],
        pinEnabled: false,
        pinLocked: false,
      });
    } finally {
      setAuthLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAuth();
  }, [loadAuth]);

  const handleLockedApiError = useCallback(
    (err: unknown): boolean => {
      if (err instanceof ApiError && err.status === 423) {
        setComposeDraft(null);
        setPinSettingsOpen(false);
        setMobileNavOpen(false);
        setSelectedId(null);
        setSelectedMessage(null);
        setMessages([]);
        void loadAuth();
        return true;
      }
      return false;
    },
    [loadAuth]
  );

  const loadMessages = useCallback(
    async (opts?: { pageToken?: string; append?: boolean }) => {
      if (!auth?.authenticated || !auth.user || auth.pinLocked) return;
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
        if (handleLockedApiError(err)) return;
        setListError(err instanceof Error ? err.message : 'Failed to load messages');
      } finally {
        setLoadingList(false);
      }
    },
    [auth?.authenticated, auth?.user, auth?.pinLocked, activeFolder, searchQuery, handleLockedApiError]
  );

  const clearSelection = useCallback(() => {
    selectionRequestIdRef.current += 1;
    selectedIdRef.current = null;
    setSelectedId(null);
    setSelectedMessage(null);
    setLoadingDetail(false);
  }, []);

  useEffect(() => {
    if (auth?.authenticated && auth.user && !auth.pinLocked) {
      clearSelection();
      void loadMessages();
    }
  }, [auth?.authenticated, auth?.user?.email, auth?.pinLocked, activeFolder, searchQuery, loadMessages, clearSelection]);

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
    const reqId = ++selectionRequestIdRef.current;
    selectedIdRef.current = msg.id;
    setSelectedId(msg.id);
    setSelectedMessage(null);
    setLoadingDetail(true);
    setListError(null);
    try {
      const detail = await fetchMessageDetail(msg.id);
      if (selectionRequestIdRef.current !== reqId) return;
      setSelectedMessage(detail);
      if (msg.isUnread) {
        await modifyMessage(msg.id, 'markRead');
        setMessages((prev) =>
          prev.map((m) => (m.id === msg.id ? { ...m, isUnread: false } : m))
        );
        if (selectionRequestIdRef.current === reqId) {
          setSelectedMessage((prev) => (prev ? { ...prev, isUnread: false } : prev));
        }
      }
    } catch (err) {
      if (selectionRequestIdRef.current !== reqId) return;
      selectedIdRef.current = null;
      setSelectedId(null);
      setSelectedMessage(null);
      if (handleLockedApiError(err)) return;
      setListError(err instanceof Error ? err.message : 'Failed to open message');
    } finally {
      if (selectionRequestIdRef.current === reqId) {
        setLoadingDetail(false);
      }
    }
  }, [handleLockedApiError]);

  const handleAction = useCallback(
    async (id: string, action: MessageAction) => {
      setListError(null);
      try {
        await modifyMessage(id, action);

        if (action === 'archive' || action === 'trash' || action === 'untrash') {
          const wasSelected = selectedIdRef.current === id;
          const nextMessage = wasSelected
            ? findAdjacentMessage(id, visibleMessages, messages)
            : null;
          setMessages((prev) => prev.filter((m) => m.id !== id));
          if (wasSelected) {
            if (nextMessage) {
              void handleSelectMessage(nextMessage);
            } else {
              clearSelection();
            }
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
      } catch (err) {
        if (handleLockedApiError(err)) return;
        setListError(err instanceof Error ? err.message : 'Action failed. Try again.');
      }
    },
    [selectedMessage?.id, visibleMessages, messages, handleSelectMessage, clearSelection, handleLockedApiError]
  );

  // Keyboard shortcuts: c = compose, / = search, r = refresh, j/k = navigate, e = archive, s = star, Delete = trash
  useEffect(() => {
    if (!auth?.authenticated || auth.pinLocked) return;
    function onKeyDown(e: KeyboardEvent) {
      const tag = (e.target as HTMLElement)?.tagName;
      if (
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        composeDraft ||
        pinSettingsOpen ||
        mobileNavOpen
      ) {
        return;
      }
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
      } else if (e.key === 'Delete' && selectedId) {
        e.preventDefault();
        const current =
          selectedMessage?.id === selectedId
            ? selectedMessage
            : messages.find((m) => m.id === selectedId);
        const isTrash = current?.labelIds.includes('TRASH');
        void handleAction(selectedId, isTrash ? 'untrash' : 'trash');
      } else if (e.key === 'Escape' && selectedId) {
        clearSelection();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    auth?.authenticated,
    auth?.pinLocked,
    composeDraft,
    pinSettingsOpen,
    mobileNavOpen,
    loadMessages,
    visibleMessages,
    selectedId,
    selectedMessage,
    messages,
    handleSelectMessage,
    handleAction,
    clearSelection,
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
    setListError(null);
    try {
      const res = await switchAccount(email);
      setActiveAccountHeader(res.user.email);
      setSelectedId(null);
      setSelectedMessage(null);
      setMessages([]);
      setAuth((prev) =>
        prev
          ? { ...prev, user: res.user, accounts: res.accounts }
          : {
              authenticated: true,
              configured: true,
              user: res.user,
              accounts: res.accounts,
              pinEnabled: false,
              pinLocked: false,
            }
      );
    } catch (err) {
      if (handleLockedApiError(err)) return;
      setListError(err instanceof Error ? err.message : 'Could not switch account.');
    }
  }

  async function handleRemoveAccount(email?: string) {
    setListError(null);
    try {
      const res = await logout(email);
      if (!res.user || res.accounts.length === 0) {
        setActiveAccountHeader(null);
        setAuth({
          authenticated: false,
          configured: auth?.configured ?? true,
          user: null,
          accounts: [],
          pinEnabled: false,
          pinLocked: false,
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
          : {
              authenticated: true,
              configured: true,
              user: res.user,
              accounts: res.accounts,
              pinEnabled: false,
              pinLocked: false,
            }
      );
    } catch (err) {
      if (handleLockedApiError(err)) return;
      setListError(err instanceof Error ? err.message : 'Could not sign out.');
    }
  }

  async function handleLockNow() {
    try {
      await lockWorkspace();
    } finally {
      setComposeDraft(null);
      setPinSettingsOpen(false);
      setMobileNavOpen(false);
      setSelectedId(null);
      setSelectedMessage(null);
      setMessages([]);
      setSearchInput('');
      setSearchQuery('');
      setActiveAccountHeader(null);
      setAuth((prev) =>
        prev
          ? {
              ...prev,
              user: null,
              accounts: [],
              pinEnabled: true,
              pinLocked: true,
            }
          : prev
      );
    }
  }

  if (authLoading) {
    return (
      <main className="flex h-full items-center justify-center bg-white p-6 dark:bg-zinc-950">
        <div role="status" className="flex flex-col items-center gap-3 text-center">
          <CloudMailIcon size="lg" />
          <div className="flex items-center gap-2 text-xs font-medium text-slate-600 dark:text-zinc-400">
            <RefreshCw aria-hidden="true" className="h-3.5 w-3.5 animate-spin text-slate-700 dark:text-zinc-300" />
            Loading CloudMail workspace...
          </div>
        </div>
      </main>
    );
  }

  if (auth?.authenticated && auth.pinEnabled && auth.pinLocked) {
    return (
      <PinLockScreen
        theme={theme}
        initialCooldownSeconds={auth.retryAfterSeconds ?? 0}
        onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
        onUnlocked={loadAuth}
        onResetAndSignOut={() => handleRemoveAccount()}
      />
    );
  }

  if (!auth?.authenticated || !auth.user) {
    return (
      <main className="flex min-h-full items-center justify-center bg-slate-50 p-4 sm:p-6 dark:bg-zinc-950">
        <div className="animate-cm-pop w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 sm:p-7 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <CloudMailIcon size="md" />
              <div>
                <h1 className="text-base font-bold tracking-tight text-slate-950 dark:text-zinc-50">
                  CloudMail
                </h1>
                <p className="text-xs font-medium text-slate-600 dark:text-zinc-400">
                  Gmail web workspace
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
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

          <p className="mt-4 text-sm leading-relaxed text-slate-700 dark:text-zinc-300">
            Connect one or more Google accounts to read, search, and send email in a keyboard-first
            workspace.
          </p>

          {authError && (
            <div
              role="alert"
              className="mt-4 rounded-lg border border-rose-900/20 bg-rose-900/5 px-3 py-2 text-xs text-rose-900/80 dark:border-rose-300/20 dark:bg-rose-950/30 dark:text-rose-200/80"
            >
              Sign-in error: <span className="font-semibold">{authError}</span>
            </div>
          )}

          {!auth?.configured ? (
            <div className="mt-5 rounded-lg border border-stone-300 bg-stone-100/80 p-3.5 text-xs leading-relaxed text-stone-800 dark:border-zinc-700 dark:bg-zinc-800/60 dark:text-zinc-200">
              <div className="font-semibold">OAuth credentials required</div>
              <p className="mt-1">
                Configure <code>GOOGLE_CLIENT_ID</code>, <code>GOOGLE_CLIENT_SECRET</code>, and{' '}
                <code>SESSION_SECRET</code> in your worker environment.
              </p>
            </div>
          ) : (
            <a
              href="/api/auth/login"
              className="mt-6 flex min-h-11 w-full items-center justify-center rounded-xl bg-slate-800 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-slate-700 active:bg-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 focus-visible:ring-offset-2 dark:bg-zinc-200 dark:text-zinc-950 dark:hover:bg-zinc-300 dark:focus-visible:ring-zinc-400 dark:focus-visible:ring-offset-zinc-900"
            >
              Sign in with Google
            </a>
          )}
        </div>
      </main>
    );
  }

  const activeFolderMeta = ALL_FOLDERS.find((f) => f.id === activeFolder);
  const showingMessageDetail = Boolean(selectedMessage);

  function renderFolderButton(
    folder: (typeof ALL_FOLDERS)[number],
    collapsed: boolean,
    isMobileSheet = false
  ) {
    const Icon = folder.icon;
    const active = activeFolder === folder.id;
    const showUnreadBadge = folder.id === 'INBOX' && activeFolder === 'INBOX' && unreadCount > 0;

    return (
      <button
        key={folder.id}
        type="button"
        aria-current={active ? 'page' : undefined}
        aria-label={
          collapsed
            ? `${folder.label}${showUnreadBadge ? ` (${unreadCount} unread)` : ''}`
            : undefined
        }
        title={collapsed ? folder.label : undefined}
        onClick={() => {
          setActiveFolder(folder.id);
          if (isMobileSheet) closeMobileNav();
        }}
        className={`relative flex w-full items-center rounded-lg text-[13px] transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 dark:focus-visible:ring-zinc-400 ${
          isMobileSheet ? 'min-h-11 px-3 py-2' : 'min-h-9 px-2.5 py-1.5'
        } ${collapsed ? 'justify-center' : 'justify-between'} ${
          active
            ? 'bg-slate-200/75 font-semibold text-slate-900 active:bg-slate-200 dark:bg-zinc-800 dark:text-zinc-100 dark:active:bg-zinc-700'
            : 'text-slate-700 hover:bg-slate-200/60 hover:text-slate-950 active:bg-slate-200 dark:text-zinc-300 dark:hover:bg-zinc-800/70 dark:hover:text-white dark:active:bg-zinc-800'
        }`}
      >
        {active && (
          <span
            aria-hidden="true"
            className="absolute left-0 top-1/2 h-4 w-1 -translate-y-1/2 rounded-r bg-slate-700 dark:bg-zinc-300"
          />
        )}
        <span className={`flex items-center ${collapsed ? '' : 'gap-2.5 pl-1'}`}>
          <Icon
            aria-hidden="true"
            className={`h-4 w-4 shrink-0 ${
              active
                ? 'text-slate-900 dark:text-zinc-100'
                : 'text-slate-600 dark:text-zinc-400'
            }`}
          />
          {!collapsed && <span>{folder.label}</span>}
        </span>
        {!collapsed && showUnreadBadge && (
          <span className="rounded-full bg-slate-700 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums leading-none text-white dark:bg-zinc-300 dark:text-zinc-950">
            {unreadCount}
          </span>
        )}
      </button>
    );
  }

  return (
    <div className="flex h-full min-w-0 overflow-hidden bg-white text-slate-900 dark:bg-zinc-950 dark:text-zinc-100">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-slate-800 focus:px-3 focus:py-2 focus:text-xs focus:font-semibold focus:text-white focus:outline-none focus:ring-2 focus:ring-slate-400 dark:focus:bg-zinc-200 dark:focus:text-zinc-950"
      >
        Skip to mail content
      </a>

      {/* Tablet & Desktop Left Navigation Rail */}
      <aside
        aria-label="Workspace navigation"
        className={`hidden min-h-0 shrink-0 flex-col border-r border-slate-200 bg-slate-50 p-3 transition-[width] duration-150 md:flex dark:border-zinc-800 dark:bg-zinc-900/60 ${
          sidebarCollapsed ? 'w-16 items-center px-2' : 'w-56 lg:w-60'
        }`}
      >
        <div
          className={`mb-2 flex w-full items-center ${
            sidebarCollapsed ? 'justify-center' : 'justify-between px-1'
          }`}
        >
          {!sidebarCollapsed && (
            <div className="flex items-center gap-2 py-1">
              <CloudMailIcon size="xs" />
              <span className="text-sm font-bold tracking-tight text-slate-950 dark:text-zinc-50">
                CloudMail
              </span>
            </div>
          )}

          <button
            type="button"
            onClick={() => setSidebarCollapsed((c) => !c)}
            aria-expanded={!sidebarCollapsed}
            aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="flex min-h-9 min-w-9 items-center justify-center rounded-lg text-slate-600 transition-colors hover:bg-slate-200/70 hover:text-slate-950 active:bg-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 dark:focus-visible:ring-zinc-400 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100 dark:active:bg-zinc-700"
          >
            {sidebarCollapsed ? (
              <PanelLeftOpen aria-hidden="true" className="h-4 w-4" />
            ) : (
              <PanelLeftClose aria-hidden="true" className="h-4 w-4" />
            )}
          </button>
        </div>

        <div className="w-full">
          <AccountSwitcher
            currentUser={auth.user}
            accounts={auth.accounts}
            compact={sidebarCollapsed}
            onSwitch={handleSwitchAccount}
            onRemove={handleRemoveAccount}
          />
        </div>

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
          aria-label={sidebarCollapsed ? 'Compose new message' : undefined}
          title={sidebarCollapsed ? 'New Message (C)' : undefined}
          className={`mt-3 flex min-h-10 w-full items-center rounded-xl bg-slate-800 text-xs font-semibold text-white transition-colors hover:bg-slate-700 active:bg-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 focus-visible:ring-offset-2 dark:bg-zinc-200 dark:text-zinc-950 dark:hover:bg-zinc-300 dark:focus-visible:ring-zinc-400 dark:focus-visible:ring-offset-zinc-900 ${
            sidebarCollapsed ? 'justify-center p-2' : 'justify-between px-3.5 py-2'
          }`}
        >
          <span className="flex items-center gap-2">
            <PenSquare aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
            {!sidebarCollapsed && <span>New Message</span>}
          </span>
          {!sidebarCollapsed && (
            <kbd className="rounded bg-slate-700 px-1.5 py-0.5 font-sans text-[10px] font-semibold text-slate-200 dark:bg-zinc-300 dark:text-zinc-900">
              C
            </kbd>
          )}
        </button>

        <nav aria-label="Mail folders" className="mt-4 w-full min-h-0 flex-1 space-y-4 overflow-y-auto">
          <div>
            {!sidebarCollapsed && (
              <div className="mb-1 px-2.5 text-[11px] font-semibold text-slate-600 dark:text-zinc-400">
                Mail
              </div>
            )}
            <div className="space-y-0.5">
              {MAIL_FOLDERS.map((folder) => renderFolderButton(folder, sidebarCollapsed))}
            </div>
          </div>

          <div>
            {!sidebarCollapsed && (
              <div className="mb-1 px-2.5 text-[11px] font-semibold text-slate-600 dark:text-zinc-400">
                Manage
              </div>
            )}
            <div className="space-y-0.5">
              {MANAGE_FOLDERS.map((folder) => renderFolderButton(folder, sidebarCollapsed))}
            </div>
          </div>
        </nav>

        <div className="mt-2 w-full space-y-1.5 border-t border-slate-200 pt-2.5 dark:border-zinc-800">
          {!sidebarCollapsed && (
            <div className="flex items-center justify-between px-2 pb-0.5 text-[11px] text-slate-600 dark:text-zinc-400">
              <span>J/K navigate</span>
              <span>E archive · S star</span>
            </div>
          )}

          {auth.pinEnabled ? (
            <>
              <button
                type="button"
                onClick={() => void handleLockNow()}
                aria-label={sidebarCollapsed ? 'Lock workspace' : undefined}
                title={sidebarCollapsed ? 'Lock workspace' : undefined}
                className={`flex min-h-9 w-full items-center rounded-lg text-xs font-medium text-slate-700 transition-colors hover:bg-slate-200/70 hover:text-slate-950 active:bg-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 dark:focus-visible:ring-zinc-400 dark:text-zinc-300 dark:hover:bg-zinc-800/80 dark:hover:text-white dark:active:bg-zinc-800 ${
                  sidebarCollapsed ? 'justify-center p-2' : 'justify-between px-2.5 py-2'
                }`}
              >
                <span className="flex items-center gap-2">
                  <Lock aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
                  {!sidebarCollapsed && <span>Lock workspace</span>}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setPinSettingsOpen(true)}
                aria-label={sidebarCollapsed ? 'PIN lock settings' : undefined}
                title={sidebarCollapsed ? 'PIN lock settings' : undefined}
                className={`flex min-h-9 w-full items-center rounded-lg text-xs font-medium text-slate-700 transition-colors hover:bg-slate-200/70 hover:text-slate-950 active:bg-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 dark:focus-visible:ring-zinc-400 dark:text-zinc-300 dark:hover:bg-zinc-800/80 dark:hover:text-white dark:active:bg-zinc-800 ${
                  sidebarCollapsed ? 'justify-center p-2' : 'justify-between px-2.5 py-2'
                }`}
              >
                <span className="flex items-center gap-2">
                  <ShieldCheck
                    aria-hidden="true"
                    className="h-3.5 w-3.5 shrink-0 text-slate-700 dark:text-zinc-300"
                  />
                  {!sidebarCollapsed && <span>PIN settings</span>}
                </span>
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => setPinSettingsOpen(true)}
              aria-label={sidebarCollapsed ? 'Set PIN lock' : undefined}
              title={sidebarCollapsed ? 'Set PIN lock' : undefined}
              className={`flex min-h-9 w-full items-center rounded-lg text-xs font-medium text-slate-700 transition-colors hover:bg-slate-200/70 hover:text-slate-950 active:bg-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 dark:focus-visible:ring-zinc-400 dark:text-zinc-300 dark:hover:bg-zinc-800/80 dark:hover:text-white dark:active:bg-zinc-800 ${
                sidebarCollapsed ? 'justify-center p-2' : 'justify-between px-2.5 py-2'
              }`}
            >
              <span className="flex items-center gap-2">
                <Lock aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
                {!sidebarCollapsed && <span>Set PIN lock</span>}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            title={theme === 'dark' ? 'Light mode' : 'Dark mode'}
            className={`flex min-h-9 w-full items-center rounded-lg text-xs font-medium text-slate-700 transition-colors hover:bg-slate-200/70 hover:text-slate-950 active:bg-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 dark:focus-visible:ring-zinc-400 dark:text-zinc-300 dark:hover:bg-zinc-800/80 dark:hover:text-white dark:active:bg-zinc-800 ${
              sidebarCollapsed ? 'justify-center p-2' : 'justify-between px-2.5 py-2'
            }`}
          >
            <span className="flex items-center gap-2">
              {theme === 'dark' ? (
                <Sun aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
              ) : (
                <Moon aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
              )}
              {!sidebarCollapsed && <span>{theme === 'dark' ? 'Light mode' : 'Dark mode'}</span>}
            </span>
          </button>
        </div>
      </aside>

      {/* Mobile Navigation Drawer (< 768px) */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden">
          <div
            aria-hidden="true"
            onClick={closeMobileNav}
            className="fixed inset-0 bg-slate-950/50 dark:bg-black/65"
          />
          <div
            ref={mobileDrawerRef}
            id="mobile-nav-drawer"
            role="dialog"
            aria-modal="true"
            aria-label="Navigation menu"
            className="animate-cm-pop relative z-10 flex h-full w-72 max-w-[85vw] flex-col border-r border-slate-200 bg-slate-50 p-3 shadow-xl dark:border-zinc-800 dark:bg-zinc-900"
          >
            <div className="mb-2 flex items-center justify-between px-1">
              <div className="flex items-center gap-2">
                <CloudMailIcon size="sm" />
                <span className="text-sm font-bold tracking-tight text-slate-950 dark:text-zinc-50">
                  CloudMail
                </span>
              </div>
              <button
                ref={mobileDrawerCloseRef}
                type="button"
                onClick={closeMobileNav}
                aria-label="Close navigation menu"
                className="flex min-h-11 min-w-11 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-200/70 hover:text-slate-950 active:bg-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 dark:focus-visible:ring-zinc-400 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:active:bg-zinc-700"
              >
                <X aria-hidden="true" className="h-4 w-4" />
              </button>
            </div>

            <AccountSwitcher
              currentUser={auth.user}
              accounts={auth.accounts}
              onSwitch={handleSwitchAccount}
              onRemove={handleRemoveAccount}
            />

            <button
              type="button"
              onClick={() => {
                setMobileNavOpen(false);
                setComposeDraft({ title: 'New Message', to: '', subject: '', body: '' });
              }}
              className="mt-3 flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-slate-800 px-3.5 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-slate-700 active:bg-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 dark:bg-zinc-200 dark:text-zinc-950 dark:hover:bg-zinc-300 dark:focus-visible:ring-zinc-400"
            >
              <PenSquare aria-hidden="true" className="h-4 w-4" />
              New Message
            </button>

            <nav aria-label="Mail folders" className="mt-4 min-h-0 flex-1 space-y-4 overflow-y-auto">
              <div>
                <div className="mb-1 px-3 text-[11px] font-semibold text-slate-600 dark:text-zinc-400">
                  Mail
                </div>
                <div className="space-y-1">
                  {MAIL_FOLDERS.map((folder) => renderFolderButton(folder, false, true))}
                </div>
              </div>
              <div>
                <div className="mb-1 px-3 text-[11px] font-semibold text-slate-600 dark:text-zinc-400">
                  Manage
                </div>
                <div className="space-y-1">
                  {MANAGE_FOLDERS.map((folder) => renderFolderButton(folder, false, true))}
                </div>
              </div>
            </nav>

            <div className="mt-2 space-y-1 border-t border-slate-200 pt-2.5 dark:border-zinc-800">
              {auth.pinEnabled ? (
                <>
                  <button
                    type="button"
                    onClick={() => void handleLockNow()}
                    className="flex min-h-11 w-full items-center justify-between rounded-lg px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-200/70 hover:text-slate-950 active:bg-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 dark:focus-visible:ring-zinc-400 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:active:bg-zinc-700"
                  >
                    <span className="flex items-center gap-2">
                      <Lock aria-hidden="true" className="h-4 w-4" />
                      Lock workspace
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileNavOpen(false);
                      setPinSettingsOpen(true);
                    }}
                    className="flex min-h-11 w-full items-center justify-between rounded-lg px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-200/70 hover:text-slate-950 active:bg-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 dark:focus-visible:ring-zinc-400 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:active:bg-zinc-700"
                  >
                    <span className="flex items-center gap-2">
                      <ShieldCheck
                        aria-hidden="true"
                        className="h-4 w-4 text-slate-700 dark:text-zinc-300"
                      />
                      PIN settings
                    </span>
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setMobileNavOpen(false);
                    setPinSettingsOpen(true);
                  }}
                  className="flex min-h-11 w-full items-center justify-between rounded-lg px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-200/70 hover:text-slate-950 active:bg-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 dark:focus-visible:ring-zinc-400 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:active:bg-zinc-700"
                >
                  <span className="flex items-center gap-2">
                    <Lock aria-hidden="true" className="h-4 w-4" />
                    Set PIN lock
                  </span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
                className="flex min-h-11 w-full items-center justify-between rounded-lg px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-200/70 hover:text-slate-950 active:bg-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 dark:focus-visible:ring-zinc-400 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:active:bg-zinc-700"
              >
                <span className="flex items-center gap-2">
                  {theme === 'dark' ? (
                    <Sun aria-hidden="true" className="h-4 w-4" />
                  ) : (
                    <Moon aria-hidden="true" className="h-4 w-4" />
                  )}
                  {theme === 'dark' ? 'Light mode' : 'Dark mode'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Middle Pane: Search, Filter & Message List */}
      <section
        aria-label="Message list"
        className={`flex min-h-0 min-w-0 w-full flex-col overflow-hidden border-r border-slate-200 bg-white lg:w-[360px] xl:w-[400px] lg:shrink-0 dark:border-zinc-800 dark:bg-zinc-950 ${
          selectedId ? 'hidden lg:flex' : 'flex'
        }`}
      >
        {/* Mobile Header (< 768px) */}
        <header className="flex min-h-14 items-center justify-between gap-2 border-b border-slate-200 px-3 py-1.5 md:hidden dark:border-zinc-800">
          <div className="flex min-w-0 items-center gap-1.5">
            <button
              ref={mobileMenuTriggerRef}
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-expanded={mobileNavOpen}
              aria-controls="mobile-nav-drawer"
              aria-label="Open navigation menu"
              className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-100 active:bg-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 dark:focus-visible:ring-zinc-400 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800 dark:active:bg-zinc-700"
            >
              <Menu aria-hidden="true" className="h-4 w-4" />
              <span>Menu</span>
            </button>
            <span className="truncate px-1 text-sm font-bold tracking-tight text-slate-950 dark:text-zinc-50">
              CloudMail
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            {auth.pinEnabled && (
              <button
                type="button"
                onClick={() => void handleLockNow()}
                className="flex min-h-11 min-w-11 items-center justify-center rounded-lg text-slate-700 hover:bg-slate-100 active:bg-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 dark:focus-visible:ring-zinc-400 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:active:bg-zinc-700"
                aria-label="Lock workspace"
                title="Lock workspace"
              >
                <Lock aria-hidden="true" className="h-4 w-4" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
              className="flex min-h-11 min-w-11 items-center justify-center rounded-lg text-slate-700 hover:bg-slate-100 active:bg-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 dark:focus-visible:ring-zinc-400 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:active:bg-zinc-700"
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              title={theme === 'dark' ? 'Light mode' : 'Dark mode'}
            >
              {theme === 'dark' ? (
                <Sun aria-hidden="true" className="h-4 w-4" />
              ) : (
                <Moon aria-hidden="true" className="h-4 w-4" />
              )}
            </button>
            <button
              type="button"
              onClick={() =>
                setComposeDraft({ title: 'New Message', to: '', subject: '', body: '' })
              }
              className="inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-slate-800 px-3 text-xs font-semibold text-white hover:bg-slate-700 active:bg-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 dark:bg-zinc-200 dark:text-zinc-950 dark:hover:bg-zinc-300 dark:focus-visible:ring-zinc-400"
              aria-label="Compose new message"
              title="Compose"
            >
              <PenSquare aria-hidden="true" className="h-4 w-4" />
              <span>Compose</span>
            </button>
          </div>
        </header>

        {/* Search & Refresh */}
        <div className="flex min-h-14 shrink-0 items-center gap-2 border-b border-slate-200 px-3 py-2 dark:border-zinc-800">
          <form
            role="search"
            onSubmit={(e) => {
              e.preventDefault();
              setSearchQuery(searchInput);
            }}
            className="flex min-h-11 flex-1 items-center gap-2 rounded-lg border border-slate-300 bg-slate-50 px-3 transition-colors focus-within:border-slate-500 focus-within:bg-white focus-within:ring-2 focus-within:ring-slate-500/20 sm:min-h-9 dark:border-zinc-700 dark:bg-zinc-900 dark:focus-within:border-zinc-400 dark:focus-within:bg-zinc-900"
          >
            <label htmlFor="mail-search" className="sr-only">
              Search mail
            </label>
            <Search
              aria-hidden="true"
              className="h-4 w-4 shrink-0 text-slate-600 dark:text-zinc-400"
            />
            <input
              id="mail-search"
              ref={searchInputRef}
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search mail..."
              className="w-full min-w-0 bg-transparent text-xs text-slate-900 outline-none placeholder:text-slate-500 dark:text-zinc-100 dark:placeholder:text-zinc-400"
            />
            {searchInput ? (
              <button
                type="button"
                onClick={() => {
                  setSearchInput('');
                  setSearchQuery('');
                }}
                className="flex min-h-9 min-w-9 items-center justify-center rounded text-slate-600 hover:bg-slate-200/70 hover:text-slate-900 active:bg-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 dark:focus-visible:ring-zinc-400 sm:min-h-7 sm:min-w-7 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-white"
                aria-label="Clear search"
              >
                <X aria-hidden="true" className="h-3.5 w-3.5" />
              </button>
            ) : (
              <kbd className="hidden rounded border border-slate-300 bg-white px-1.5 py-0.5 font-sans text-[10px] font-medium text-slate-600 sm:inline-block dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
                /
              </kbd>
            )}
          </form>

          <button
            type="button"
            onClick={() => void loadMessages()}
            disabled={loadingList}
            className="flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-lg border border-transparent text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-950 active:bg-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 dark:focus-visible:ring-zinc-400 disabled:opacity-50 sm:min-h-9 sm:min-w-9 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-white dark:active:bg-zinc-700"
            aria-label="Refresh messages"
            title="Refresh (R)"
          >
            <RefreshCw
              aria-hidden="true"
              className={`h-4 w-4 ${loadingList ? 'animate-spin' : ''}`}
            />
          </button>
        </div>

        {/* Folder Heading & All / Unread Filter Bar */}
        <div className="flex items-center justify-between gap-2 border-b border-slate-200/80 px-4 py-2 dark:border-zinc-800">
          <div className="flex min-w-0 items-center gap-2">
            {showingMessageDetail ? (
              <h2 className="truncate text-xs font-semibold text-slate-900 dark:text-zinc-100">
                {activeFolderMeta?.label}
              </h2>
            ) : (
              <h1 className="truncate text-xs font-semibold text-slate-900 dark:text-zinc-100">
                {activeFolderMeta?.label}
              </h1>
            )}
            {searchQuery && (
              <span className="max-w-[140px] truncate rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-700 dark:bg-zinc-800 dark:text-zinc-300">
                “{searchQuery}”
              </span>
            )}
          </div>

          <div
            role="group"
            aria-label="Filter messages"
            className="flex shrink-0 items-center gap-1 rounded-lg bg-slate-100 p-0.5 dark:bg-zinc-900"
          >
            <button
              type="button"
              aria-pressed={listFilter === 'all'}
              onClick={() => setListFilter('all')}
              className={`min-h-9 rounded-md px-3 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 dark:focus-visible:ring-zinc-400 sm:min-h-7 sm:px-2.5 ${
                listFilter === 'all'
                  ? 'bg-white text-slate-950 shadow-2xs dark:bg-zinc-800 dark:text-zinc-50'
                  : 'text-slate-700 hover:text-slate-950 dark:text-zinc-300 dark:hover:text-white'
              }`}
            >
              All
            </button>
            <button
              type="button"
              aria-pressed={listFilter === 'unread'}
              onClick={() => setListFilter('unread')}
              className={`min-h-9 rounded-md px-3 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 dark:focus-visible:ring-zinc-400 sm:min-h-7 sm:px-2.5 ${
                listFilter === 'unread'
                  ? 'bg-white text-slate-950 shadow-2xs dark:bg-zinc-800 dark:text-zinc-50'
                  : 'text-slate-700 hover:text-slate-950 dark:text-zinc-300 dark:hover:text-white'
              }`}
            >
              Unread{unreadCount > 0 ? ` (${unreadCount})` : ''}
            </button>
          </div>
        </div>

        {/* Inline Error Banner when messages already exist */}
        {listError && messages.length > 0 && (
          <div
            role="alert"
            className="m-3 flex items-center justify-between gap-2 rounded-lg border border-rose-900/20 bg-rose-900/5 px-3 py-2 text-xs text-rose-900/80 dark:border-rose-300/20 dark:bg-rose-950/30 dark:text-rose-200/80"
          >
            <span className="min-w-0 flex-1 break-words">{listError}</span>
            <button
              type="button"
              onClick={() => setListError(null)}
              aria-label="Dismiss error"
              className="flex min-h-8 min-w-8 shrink-0 items-center justify-center rounded text-rose-900/80 hover:bg-rose-900/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-700/50 dark:text-rose-200/80 dark:hover:bg-rose-950/40"
            >
              <X aria-hidden="true" className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        <div
          id={!showingMessageDetail ? 'main-content' : undefined}
          tabIndex={-1}
          className="min-h-0 flex-1 overflow-y-auto outline-none"
        >
          {loadingList && messages.length === 0 ? (
            <div role="status" aria-busy="true" className="divide-y divide-slate-200/80 dark:divide-zinc-800">
              <span className="sr-only">Loading {activeFolderMeta?.label} messages...</span>
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} aria-hidden="true" className="flex gap-3 px-4 py-3.5">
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
          ) : listError && messages.length === 0 ? (
            <div
              role="alert"
              className="flex h-64 flex-col items-center justify-center p-6 text-center"
            >
              <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-rose-900/5 text-rose-900/80 dark:bg-rose-950/30 dark:text-rose-200/80">
                <AlertCircle aria-hidden="true" className="h-5 w-5" />
              </div>
              <p className="text-sm font-semibold text-slate-900 dark:text-zinc-100">
                Could not load {activeFolderMeta?.label}
              </p>
              <p className="mt-1 max-w-xs text-xs text-slate-600 dark:text-zinc-400">
                {listError}
              </p>
              <button
                type="button"
                onClick={() => void loadMessages()}
                className="mt-4 inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-100 active:bg-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 dark:focus-visible:ring-zinc-400 sm:min-h-9 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800"
              >
                <RefreshCw aria-hidden="true" className="h-3.5 w-3.5" />
                Try again
              </button>
            </div>
          ) : visibleMessages.length === 0 ? (
            <div className="flex h-64 flex-col items-center justify-center p-6 text-center">
              <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 text-slate-600 dark:bg-zinc-900 dark:text-zinc-400">
                <Inbox aria-hidden="true" className="h-5 w-5" />
              </div>
              <p className="text-sm font-semibold text-slate-900 dark:text-zinc-100">
                {searchQuery
                  ? `No results for “${searchQuery}”`
                  : listFilter === 'unread'
                    ? `No unread messages in ${activeFolderMeta?.label}`
                    : `${activeFolderMeta?.label} is empty`}
              </p>
              <p className="mt-1 max-w-xs text-xs text-slate-600 dark:text-zinc-400">
                {searchQuery
                  ? 'Try a different sender name, subject keyword, or clear the search.'
                  : listFilter === 'unread'
                    ? 'Switch back to All to view read messages in this folder.'
                    : `Messages in ${activeFolderMeta?.label} for ${auth.user.email} will appear here.`}
              </p>
              {searchQuery || listFilter === 'unread' ? (
                <button
                  type="button"
                  onClick={() => {
                    setListFilter('all');
                    setSearchInput('');
                    setSearchQuery('');
                  }}
                  className="mt-4 min-h-11 rounded-lg border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-100 active:bg-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 dark:focus-visible:ring-zinc-400 sm:min-h-9 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800"
                >
                  {searchQuery ? 'Clear search' : 'Show all messages'}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void loadMessages()}
                  className="mt-4 inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-100 active:bg-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 dark:focus-visible:ring-zinc-400 sm:min-h-9 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800"
                >
                  <RefreshCw aria-hidden="true" className="h-3.5 w-3.5" />
                  Refresh folder
                </button>
              )}
            </div>
          ) : (
            <ul className="divide-y divide-slate-200/80 dark:divide-zinc-800">
              {visibleMessages.map((msg) => {
                const isSelected = selectedId === msg.id;
                const senderName = formatSender(msg.from);
                const isTrash = msg.labelIds.includes('TRASH');
                return (
                  <li
                    key={msg.id}
                    className={`flex items-stretch border-l-2 transition-colors duration-150 ${
                      isSelected
                        ? 'border-l-slate-700 bg-slate-100/80 dark:border-l-zinc-300 dark:bg-zinc-800/50'
                        : 'border-l-transparent bg-white hover:bg-slate-50 dark:bg-zinc-950 dark:hover:bg-zinc-900/60'
                    }`}
                  >
                    <button
                      type="button"
                      aria-current={isSelected ? 'true' : undefined}
                      onClick={() => void handleSelectMessage(msg)}
                      className="flex min-w-0 flex-1 items-start gap-3 px-4 py-3.5 text-left active:bg-slate-100/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-slate-500 dark:focus-visible:ring-zinc-400 dark:active:bg-zinc-900"
                    >
                      {/* Sender Avatar */}
                      <div className="relative mt-0.5 shrink-0" aria-hidden="true">
                        <div
                          className={`flex h-8 w-8 items-center justify-center rounded-full text-[11px] font-semibold ${getAvatarTone(
                            senderName
                          )}`}
                        >
                          {getSenderInitials(senderName)}
                        </div>
                        {msg.isUnread && (
                          <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-slate-700 ring-2 ring-white dark:bg-zinc-300 dark:ring-zinc-950" />
                        )}
                      </div>

                      {/* Content */}
                      <div className="min-w-0 flex-1">
                        {msg.isUnread && <span className="sr-only">Unread: </span>}
                        <div className="flex items-baseline justify-between gap-2">
                          <span
                            className={`truncate text-[13px] ${
                              msg.isUnread
                                ? 'font-semibold text-slate-950 dark:text-zinc-50'
                                : 'font-medium text-slate-800 dark:text-zinc-200'
                            }`}
                          >
                            {senderName}
                          </span>

                          <time className="shrink-0 text-[11px] tabular-nums text-slate-600 dark:text-zinc-400">
                            {formatShortDate(msg.internalDate, msg.date)}
                          </time>
                        </div>

                        <div
                          className={`mt-0.5 truncate text-xs ${
                            msg.isUnread
                              ? 'font-semibold text-slate-900 dark:text-zinc-100'
                              : 'text-slate-700 dark:text-zinc-300'
                          }`}
                        >
                          {msg.subject || '(No subject)'}
                        </div>
                        <div className="mt-0.5 truncate text-[11px] text-slate-600 dark:text-zinc-400">
                          {msg.snippet}
                        </div>
                      </div>
                    </button>

                    {/* Sibling Row Action Buttons (never nested inside the row button) */}
                    <div className="flex shrink-0 items-start gap-0.5 pr-2 pt-2.5">
                      <button
                        type="button"
                        onClick={() => void handleAction(msg.id, 'archive')}
                        className="hidden min-h-8 min-w-8 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-200/80 hover:text-slate-900 active:bg-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 dark:focus-visible:ring-zinc-400 sm:flex dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
                        aria-label={`Archive ${msg.subject || 'message'}`}
                        title="Archive"
                      >
                        <Archive aria-hidden="true" className="h-3.5 w-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleAction(msg.id, isTrash ? 'untrash' : 'trash')}
                        className="hidden min-h-8 min-w-8 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-rose-900/10 hover:text-rose-900/80 active:bg-rose-900/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-700/50 sm:flex dark:text-zinc-400 dark:hover:bg-rose-950/40 dark:hover:text-rose-200/80"
                        aria-label={
                          isTrash
                            ? `Restore ${msg.subject || 'message'}`
                            : `Move ${msg.subject || 'message'} to trash`
                        }
                        title={isTrash ? 'Restore' : 'Move to trash'}
                      >
                        <Trash2 aria-hidden="true" className="h-3.5 w-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          void handleAction(msg.id, msg.isStarred ? 'unstar' : 'star')
                        }
                        className="flex min-h-11 min-w-11 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-200/70 hover:text-stone-800 active:bg-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 sm:min-h-8 sm:min-w-8 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-200 dark:focus-visible:ring-zinc-400"
                        aria-label={
                          msg.isStarred
                            ? `Remove star from ${msg.subject || 'message'}`
                            : `Star ${msg.subject || 'message'}`
                        }
                        aria-pressed={msg.isStarred}
                        title={msg.isStarred ? 'Unstar' : 'Star'}
                      >
                        <Star
                          aria-hidden="true"
                          className={`h-4 w-4 sm:h-3.5 sm:w-3.5 ${
                            msg.isStarred
                              ? 'fill-amber-600/35 text-amber-900/75 dark:fill-amber-300/30 dark:text-amber-200/80'
                              : ''
                          }`}
                        />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}

          {nextPageToken && (
            <div className="p-3 text-center">
              <button
                type="button"
                onClick={() => void loadMessages({ pageToken: nextPageToken, append: true })}
                disabled={loadingList}
                className="min-h-11 rounded-lg border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-100 active:bg-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 dark:focus-visible:ring-zinc-400 disabled:opacity-50 sm:min-h-9 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800"
              >
                {loadingList ? 'Loading more messages...' : 'Load more'}
              </button>
            </div>
          )}
        </div>
      </section>

      {/* Right Pane: Reading View */}
      <main
        id={showingMessageDetail ? 'main-content' : undefined}
        tabIndex={-1}
        aria-label="Message content"
        className={`min-h-0 min-w-0 flex-1 overflow-hidden bg-white outline-none dark:bg-zinc-950 ${
          selectedId ? 'flex' : 'hidden lg:flex'
        }`}
      >
        {loadingDetail ? (
          <div
            role="status"
            className="flex flex-1 items-center justify-center gap-2 p-6 text-xs font-medium text-slate-600 dark:text-zinc-400"
          >
            <RefreshCw
              aria-hidden="true"
              className="h-4 w-4 animate-spin text-slate-700 dark:text-zinc-300"
            />
            Loading message...
          </div>
        ) : selectedMessage ? (
          <div className="flex h-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
            <MessageView
              message={selectedMessage}
              onBack={clearSelection}
              onAction={handleAction}
              onReply={handleReply}
            />
          </div>
        ) : (
          <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
            <CloudMailIcon size="lg" className="mb-3 h-12 w-12" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-zinc-100">
              Select an email to read
            </h2>
            <p className="mt-1 text-xs text-slate-600 dark:text-zinc-400">{auth.user.email}</p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-2 text-[11px] text-slate-600 dark:text-zinc-400">
              <span className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 dark:border-zinc-800 dark:bg-zinc-900">
                C Compose
              </span>
              <span className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 dark:border-zinc-800 dark:bg-zinc-900">
                / Search
              </span>
              <span className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 dark:border-zinc-800 dark:bg-zinc-900">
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

      {pinSettingsOpen && (
        <PinSettingsModal
          pinEnabled={auth.pinEnabled}
          onClose={() => setPinSettingsOpen(false)}
          onUpdated={loadAuth}
        />
      )}
    </div>
  );
}
