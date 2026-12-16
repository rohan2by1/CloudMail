import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Archive,
  ChevronRight,
  FileText,
  Inbox,
  Mail,
  PenSquare,
  RefreshCw,
  Search,
  Send,
  Star,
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
  const [auth, setAuth] = useState<AuthState | null>(null);
  const [authLoading, setAuthLoading] = useState(true);

  const [activeFolder, setActiveFolder] = useState<string>('INBOX');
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
      <div className="flex h-full items-center justify-center bg-white">
        <RefreshCw className="h-4 w-4 animate-spin text-zinc-400" />
      </div>
    );
  }

  if (!auth?.authenticated || !auth.user) {
    return (
      <div className="flex min-h-full items-center justify-center bg-zinc-50 p-6">
        <div className="w-full max-w-sm rounded-xl border border-zinc-200 bg-white p-7 shadow-sm">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-zinc-900 text-white">
              <Mail className="h-4 w-4" />
            </div>
            <span className="text-base font-semibold tracking-tight text-zinc-950">CloudMail</span>
          </div>

          <p className="mt-3 text-[13px] leading-relaxed text-zinc-500">
            Connect one or more Google accounts to read, search, and send email from anywhere.
          </p>

          {authError && (
            <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              Sign-in error: <span className="font-semibold">{authError}</span>
            </div>
          )}

          {!auth?.configured ? (
            <div className="mt-5 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs leading-relaxed text-amber-900">
              <div className="font-semibold">OAuth Credentials Required</div>
              <p className="mt-1">
                Set <code>GOOGLE_CLIENT_ID</code>, <code>GOOGLE_CLIENT_SECRET</code>, and{' '}
                <code>SESSION_SECRET</code>.
              </p>
            </div>
          ) : (
            <a
              href="/api/auth/login"
              className="mt-5 flex w-full items-center justify-center gap-2 rounded-lg bg-zinc-900 px-4 py-2.5 text-xs font-medium text-white transition hover:bg-zinc-800"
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
    <div className="flex h-full bg-white text-zinc-900">
      {/* Left Rail: Accounts & Folders */}
      <aside className="hidden w-56 shrink-0 flex-col border-r border-zinc-200 bg-zinc-50/70 p-3 sm:flex">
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
          className="mt-3 flex items-center justify-between rounded-lg bg-zinc-900 px-3 py-2 text-xs font-medium text-white transition hover:bg-zinc-800"
        >
          <span className="flex items-center gap-2">
            <PenSquare className="h-3.5 w-3.5" />
            Compose
          </span>
          <kbd className="rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] text-zinc-400">C</kbd>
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
                className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-[13px] transition ${
                  active
                    ? 'bg-zinc-200/75 font-medium text-zinc-950'
                    : 'text-zinc-600 hover:bg-zinc-200/40 hover:text-zinc-900'
                }`}
              >
                <Icon className={`h-3.5 w-3.5 ${active ? 'text-zinc-900' : 'text-zinc-400'}`} />
                {folder.label}
              </button>
            );
          })}
        </nav>
      </aside>

      {/* Middle Pane: Search & Message List */}
      <section
        className={`flex min-h-0 w-full flex-col border-r border-zinc-200 bg-white lg:w-[380px] lg:shrink-0 ${
          selectedId ? 'hidden lg:flex' : 'flex'
        }`}
      >
        {/* Mobile Header */}
        <div className="flex items-center justify-between gap-2 border-b border-zinc-200 px-3 py-2 sm:hidden">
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
            onClick={() =>
              setComposeDraft({ title: 'New Message', to: '', subject: '', body: '' })
            }
            className="rounded-lg bg-zinc-900 p-2 text-white"
            title="Compose"
          >
            <PenSquare className="h-4 w-4" />
          </button>
        </div>

        {/* Search & Folder Controls */}
        <div className="flex h-12 shrink-0 items-center gap-2 border-b border-zinc-200 px-3">
          <select
            value={activeFolder}
            onChange={(e) => setActiveFolder(e.target.value)}
            className="rounded-md border border-zinc-200 bg-zinc-50 px-2 py-1 text-xs font-medium text-zinc-800 sm:hidden"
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
            className="flex flex-1 items-center gap-2 rounded-lg bg-zinc-100/80 px-2.5 py-1.5 focus-within:bg-white focus-within:ring-1 focus-within:ring-zinc-300"
          >
            <Search className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
            <input
              ref={searchInputRef}
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search mail ( / )"
              className="w-full bg-transparent text-xs text-zinc-900 outline-none placeholder:text-zinc-400"
            />
            {searchInput && (
              <button
                type="button"
                onClick={() => {
                  setSearchInput('');
                  setSearchQuery('');
                }}
                className="text-zinc-400 hover:text-zinc-700"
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
            className="rounded-md p-1.5 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900"
            title="Refresh (R)"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loadingList ? 'animate-spin' : ''}`} />
          </button>
        </div>

        {listError && (
          <div className="m-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            {listError}
          </div>
        )}

        <div className="flex-1 divide-y divide-zinc-100 overflow-y-auto">
          {messages.length === 0 && !loadingList ? (
            <div className="flex h-48 flex-col items-center justify-center p-6 text-center text-xs text-zinc-400">
              No messages in {FOLDERS.find((f) => f.id === activeFolder)?.label}.
            </div>
          ) : (
            messages.map((msg) => {
              const isSelected = selectedId === msg.id;
              return (
                <div
                  key={msg.id}
                  onClick={() => void handleSelectMessage(msg)}
                  className={`group relative cursor-pointer px-4 py-3 transition ${
                    isSelected
                      ? 'bg-zinc-100/90'
                      : 'bg-white hover:bg-zinc-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      {msg.isUnread && (
                        <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-blue-600" />
                      )}
                      <span
                        className={`truncate text-[13px] ${
                          msg.isUnread ? 'font-semibold text-zinc-950' : 'font-normal text-zinc-700'
                        }`}
                      >
                        {formatSender(msg.from)}
                      </span>
                    </div>

                    <div className="flex shrink-0 items-center gap-1">
                      <div className="hidden items-center gap-0.5 group-hover:flex">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleAction(msg.id, 'archive');
                          }}
                          className="rounded p-1 text-zinc-400 hover:bg-zinc-200/70 hover:text-zinc-800"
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
                          className="rounded p-1 text-zinc-400 hover:bg-red-50 hover:text-red-600"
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
                        className="p-0.5 text-zinc-300 hover:text-amber-500"
                        aria-label="Star"
                      >
                        <Star
                          className={`h-3.5 w-3.5 ${
                            msg.isStarred ? 'fill-amber-400 text-amber-400' : ''
                          }`}
                        />
                      </button>

                      <span className="ml-1 text-[11px] tabular-nums text-zinc-400">
                        {formatShortDate(msg.internalDate, msg.date)}
                      </span>
                    </div>
                  </div>

                  <div
                    className={`mt-0.5 truncate text-xs ${
                      msg.isUnread ? 'font-medium text-zinc-900' : 'text-zinc-600'
                    }`}
                  >
                    {msg.subject}
                  </div>
                  <div className="mt-0.5 truncate text-[11px] text-zinc-400">{msg.snippet}</div>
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
                className="rounded-md border border-zinc-200 px-3.5 py-1.5 text-xs font-medium text-zinc-600 hover:bg-zinc-50 disabled:opacity-50"
              >
                {loadingList ? 'Loading...' : 'Load more'}
              </button>
            </div>
          )}
        </div>
      </section>

      {/* Right Pane: Reading View */}
      <main className={`min-w-0 flex-1 bg-white ${selectedId ? 'flex' : 'hidden lg:flex'}`}>
        {loadingDetail ? (
          <div className="flex flex-1 items-center justify-center text-xs text-zinc-400">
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
            <Mail className="mb-2.5 h-7 w-7 text-zinc-200" />
            <p className="text-xs font-medium text-zinc-500">No message selected</p>
            <p className="mt-1 text-[11px] text-zinc-400">
              Signed in as {auth.user.email}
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
