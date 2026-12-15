const WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const MAX_ATTEMPTS = 10;

interface RateEntry {
  timestamps: number[];
}

const attempts = new Map<string, RateEntry>();

function prune(entry: RateEntry, now: number): number[] {
  return entry.timestamps.filter((t) => now - t < WINDOW_MS);
}

export function checkLoginRateLimit(key: string): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const entry = attempts.get(key);
  if (!entry) return { allowed: true, retryAfterSec: 0 };

  const recent = prune(entry, now);
  entry.timestamps = recent;

  if (recent.length >= MAX_ATTEMPTS) {
    const oldest = recent[0];
    const retryAfterSec = Math.max(1, Math.ceil((WINDOW_MS - (now - oldest)) / 1000));
    return { allowed: false, retryAfterSec };
  }
  return { allowed: true, retryAfterSec: 0 };
}

export function recordLoginFailure(key: string): void {
  const now = Date.now();
  const entry = attempts.get(key) ?? { timestamps: [] };
  entry.timestamps = [...prune(entry, now), now];
  attempts.set(key, entry);
}

export function clearLoginRateLimit(key: string): void {
  attempts.delete(key);
}
