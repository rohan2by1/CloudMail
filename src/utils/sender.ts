const AVATAR_PALETTE = [
  'bg-orange-100 text-orange-800 dark:bg-orange-500/20 dark:text-orange-300',
  'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300',
  'bg-violet-100 text-violet-700 dark:bg-violet-500/20 dark:text-violet-300',
  'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300',
  'bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300',
  'bg-cyan-100 text-cyan-800 dark:bg-cyan-500/20 dark:text-cyan-300',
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
