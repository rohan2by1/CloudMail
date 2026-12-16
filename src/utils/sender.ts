const AVATAR_PALETTE = [
  'bg-stone-200/80 text-stone-700 dark:bg-stone-700/40 dark:text-stone-300',
  'bg-slate-200/80 text-slate-700 dark:bg-slate-700/40 dark:text-slate-300',
  'bg-zinc-200/80 text-zinc-700 dark:bg-zinc-700/45 dark:text-zinc-300',
  'bg-amber-900/10 text-stone-700 dark:bg-amber-200/10 dark:text-stone-300',
  'bg-emerald-900/10 text-emerald-900/75 dark:bg-emerald-300/10 dark:text-emerald-200/75',
  'bg-rose-900/10 text-rose-900/75 dark:bg-rose-300/10 dark:text-rose-200/75',
];

/** Returns a deterministic Tailwind color class pair for a sender's avatar. */
export function getAvatarTone(sender: string): string {
  let hash = 0;
  for (let i = 0; i < sender.length; i++) {
    hash = (hash * 31 + sender.charCodeAt(i)) | 0;
  }
  return AVATAR_PALETTE[Math.abs(hash) % AVATAR_PALETTE.length];
}

/** Extracts up to two uppercase initials from a sender name or email string. */
export function getSenderInitials(sender: string): string {
  const clean = sender.replace(/<[^>]+>/g, '').replace(/"/g, '').trim();
  const parts = clean.split(/\s+/);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return clean.slice(0, 2).toUpperCase() || '?';
}

/** Extracts the display name from an RFC 2822 "Name <email>" string. */
export function formatSender(from: string): string {
  const match = from.match(/^"?([^"<]+)"?\s*<.+>$/);
  return match ? match[1].trim() : from;
}

/** Extracts the email address from an RFC 2822 "Name <email>" string, if present. */
export function extractSenderEmail(from: string): string | null {
  const match = from.match(/<([^>]+)>/);
  return match ? match[1].trim() : null;
}
