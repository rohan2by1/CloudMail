import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Archive,
  ChevronRight,
  FileText,
  Inbox,
  LogOut,
  Mail,
  PenSquare,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Star,
  Trash2,
} from 'lucide-react';
import {
  fetchAuthMe,
  fetchMessageDetail,
  fetchMessages,
  logout,
  modifyMessage,
} from './api';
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

  const loadAuth = useCallback(async () => {
    setAuthLoading(true);
    try {
      const state = await fetchAuthMe();
      setAuth(state);
    } catch {
      setAuth({ authenticated: false, configured: false, user: null });
    } finally {
      setAuthLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAuth();
  }, [loadAuth]);

  const loadMessages = useCallback(
    async (opts?: { pageToken?: string; append?: boolean }) => {
      if (!auth?.authenticated) return;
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
    [auth?.authenticated, activeFolder, searchQuery]
  );

  useEffect(() => {
    if (auth?.authenticated) {
      setSelectedId(null);
      setSelectedMessage(null);
      void loadMessages();
    }
  }, [auth?.authenticated, activeFolder, searchQuery, loadMessages]);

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

  async function handleLogout() {
    await logout();
    setAuth({ authenticated: false, configured: auth?.configured ?? true, user: null });
    setMessages([]);
    setSelectedMessage(null);
    setSelectedId(null);
  }

  if (authLoading) {
    return (
      <div className="flex h-full items-center justify-center bg-slate-50">
        <div className="flex items-center gap-3 text-sm font-medium text-slate-500">
          <RefreshCw className="h-4 w-4 animate-spin text-blue-600" />
          Loading CloudMail...
        </div>
      </div>
    );
  }

  if (!auth?.authenticated) {
    return (
      <div className="flex min-h-full flex-col items-center justify-center bg-gradient-to-br from-slate-50 via-blue-50/40 to-slate-100 p-6">
        <div className="w-full max-w-md rounded-2xl bg-white p-8 shadow-xl ring-1 ring-slate-200/80">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-blue-600 text-white shadow-md">
            <Mail className="h-6 w-6" />
          </div>

          <h1 className="mt-5 text-2xl font-bold tracking-tight text-slate-900">
            CloudMail
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">
            Access, search, and send emails from your Google account — hosted 100% free on
            Cloudflare Workers with encrypted stateless sessions.
          </p>

          {authError && (
            <div className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700">
              Sign-in error: <span className="font-semibold">{authError}</span>
            </div>
          )}

          {!auth?.configured ? (
            <div className="mt-6 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs leading-relaxed text-amber-900">
              <div className="font-semibold">OAuth Credentials Not Configured Yet</div>
              <p className="mt-1">
                Set <code className="rounded bg-amber-100 px-1">GOOGLE_CLIENT_ID</code>,{' '}
                <code className="rounded bg-amber-100 px-1">GOOGLE_CLIENT_SECRET</code>, and{' '}
                <code className="rounded bg-amber-100 px-1">SESSION_SECRET</code> in{' '}
                <code className="rounded bg-amber-100 px-1">.dev.vars</code> (local) or via{' '}
                <code className="rounded bg-amber-100 px-1">wrangler secret put</code> (production).
              </p>
            </div>
          ) : (
            <a
              href="/api/auth/login"
              className="mt-6 flex w-full items-center justify-center gap-3 rounded-xl bg-blue-600 px-4 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700"
            >
              Sign in with Google
              <ChevronRight className="h-4 w-4" />
            </a>
          )}

          <div className="mt-6 flex items-start gap-2.5 border-t border-slate-100 pt-5 text-xs text-slate-500">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
            <span>
              Your OAuth tokens are encrypted with AES-256-GCM inside an HttpOnly cookie. No
              third-party database stores your emails.
            </span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col bg-slate-50">
      {/* Top Bar */}
      <header className="flex h-14 shrink-0 items-center justify-between gap-4 border-b border-slate-200 bg-white px-4">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-600 text-white">
            <Mail className="h-4 w-4" />
          </div>
          <span className="text-base font-bold tracking-tight text-slate-900">CloudMail</span>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            setSearchQuery(searchInput);
          }}
          className="flex max-w-xl flex-1 items-center gap-2 rounded-xl bg-slate-100 px-3 py-1.5 focus-within:bg-white focus-within:ring-2 focus-within:ring-blue-500/40"
        >
          <Search className="h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search mail (e.g. from:alice, has:attachment)"
            className="w-full bg-transparent text-sm text-slate-800 outline-none placeholder:text-slate-400"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => {
                setSearchInput('');
                setSearchQuery('');
              }}
              className="text-xs font-medium text-slate-500 hover:text-slate-800"
            >
              Clear
            </button>
          )}
        </form>

        <div className="flex items-center gap-3">
          <div className="hidden items-center gap-2 sm:flex">
            {auth.user?.picture && (
              <img
                src={auth.user.picture}
                alt={auth.user.name}
                className="h-7 w-7 rounded-full object-cover"
              />
            )}
            <span className="max-w-[160px] truncate text-xs font-medium text-slate-700">
              {auth.user?.email}
            </span>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100"
            title="Sign out"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Sign out</span>
          </button>
        </div>
      </header>

      {/* Main Workspace */}
      <div className="flex min-h-0 flex-1">
        {/* Sidebar */}
        <aside className="hidden w-52 shrink-0 flex-col border-r border-slate-200 bg-white p-3 sm:flex">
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
            className="mb-4 flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-blue-700"
          >
            <PenSquare className="h-4 w-4" />
            Compose
          </button>

          <nav className="space-y-1">
            {FOLDERS.map((folder) => {
              const Icon = folder.icon;
              const active = activeFolder === folder.id;
              return (
                <button
                  key={folder.id}
                  type="button"
                  onClick={() => setActiveFolder(folder.id)}
                  className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-xs font-medium transition ${
                    active
                      ? 'bg-blue-50 text-blue-700'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  {folder.label}
                </button>
              );
            })}
          </nav>
        </aside>

        {/* Message List */}
        <section
          className={`flex min-h-0 w-full flex-col border-r border-slate-200 bg-white md:w-96 md:shrink-0 ${
            selectedId ? 'hidden md:flex' : 'flex'
          }`}
        >
          <div className="flex items-center justify-between border-b border-slate-200 px-4 py-2.5">
            <div className="flex items-center gap-2">
              <select
                value={activeFolder}
                onChange={(e) => setActiveFolder(e.target.value)}
                className="rounded-md bg-slate-100 px-2 py-1 text-xs font-semibold text-slate-800 sm:hidden"
              >
                {FOLDERS.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.label}
                  </option>
                ))}
              </select>
              <span className="hidden text-xs font-semibold uppercase tracking-wider text-slate-500 sm:inline">
                {FOLDERS.find((f) => f.id === activeFolder)?.label}
              </span>
            </div>

            <div className="flex items-center gap-1">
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
                className="rounded-lg p-1.5 text-blue-600 hover:bg-blue-50 sm:hidden"
                title="Compose"
              >
                <PenSquare className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => void loadMessages()}
                disabled={loadingList}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
                title="Refresh"
              >
                <RefreshCw className={`h-4 w-4 ${loadingList ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>

          {listError && (
            <div className="m-3 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700 ring-1 ring-red-200">
              {listError}
            </div>
          )}

          <div className="flex-1 divide-y divide-slate-100 overflow-y-auto">
            {messages.length === 0 && !loadingList ? (
              <div className="flex h-48 flex-col items-center justify-center p-6 text-center text-xs text-slate-400">
                <Archive className="mb-2 h-6 w-6 text-slate-300" />
                No messages found in this view.
              </div>
            ) : (
              messages.map((msg) => {
                const isSelected = selectedId === msg.id;
                return (
                  <div
                    key={msg.id}
                    onClick={() => void handleSelectMessage(msg)}
                    className={`cursor-pointer px-4 py-3 transition ${
                      isSelected
                        ? 'bg-blue-50/80'
                        : msg.isUnread
                          ? 'bg-white hover:bg-slate-50'
                          : 'bg-slate-50/40 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`truncate text-xs ${
                          msg.isUnread
                            ? 'font-bold text-slate-900'
                            : 'font-medium text-slate-700'
                        }`}
                      >
                        {formatSender(msg.from)}
                      </span>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleAction(msg.id, msg.isStarred ? 'unstar' : 'star');
                          }}
                          className="text-slate-400 hover:text-amber-500"
                          aria-label="Star"
                        >
                          <Star
                            className={`h-3.5 w-3.5 ${
                              msg.isStarred ? 'fill-amber-400 text-amber-400' : ''
                            }`}
                          />
                        </button>
                        <span className="text-[11px] text-slate-400">
                          {formatShortDate(msg.internalDate, msg.date)}
                        </span>
                      </div>
                    </div>

                    <div
                      className={`mt-1 truncate text-xs ${
                        msg.isUnread
                          ? 'font-semibold text-slate-900'
                          : 'font-normal text-slate-700'
                      }`}
                    >
                      {msg.subject}
                    </div>
                    <div className="mt-0.5 truncate text-[11px] text-slate-500">
                      {msg.snippet}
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
                  className="rounded-lg border border-slate-200 px-4 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                >
                  {loadingList ? 'Loading...' : 'Load more'}
                </button>
              </div>
            )}
          </div>
        </section>

        {/* Reading Pane */}
        <main className={`min-w-0 flex-1 bg-slate-50 ${selectedId ? 'flex' : 'hidden md:flex'}`}>
          {loadingDetail ? (
            <div className="flex flex-1 items-center justify-center text-xs text-slate-500">
              <RefreshCw className="mr-2 h-4 w-4 animate-spin text-blue-600" />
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
            <div className="flex flex-1 flex-col items-center justify-center p-8 text-center text-slate-400">
              <Mail className="mb-3 h-10 w-10 text-slate-300" />
              <p className="text-sm font-medium text-slate-500">Select an email to read</p>
              <p className="mt-1 text-xs">
                Or click Compose to send a new message from {auth.user?.email}
              </p>
            </div>
          )}
        </main>
      </div>

      {composeDraft && (
        <ComposeModal
          draft={composeDraft}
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
