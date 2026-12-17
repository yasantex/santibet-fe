import { formatKobo } from './bonus'
import { formatCurrency, formatDate, toMajorUnits } from './functions'

const naira = (minor: number) => formatCurrency(toMajorUnits(minor))

/** A player's own limit kind, as the refusals name it in `limit`. */
const PERIOD_WORD: Record<string, string> = {
  DAY: 'daily',
  WEEK: 'weekly',
  MONTH: 'monthly',
}
const periodWord = (limit: unknown) =>
  typeof limit === 'string' ? (PERIOD_WORD[limit.split('_').pop() ?? ''] ?? null) : null

/**
 * Refusals about the account rather than the bet, sent by every betting route
 * (older and v3.5) and by deposits. Extra fields sit next to `code`, not
 * inside `details`:
 * - 403 SELF_EXCLUDED with `endsAt` (null = permanent) or `until` (v3.5). Also
 *   sent when a linked account is self-excluded; never mention that account.
 * - 403 UNDERAGE: a date of birth on file is under 18.
 * - 403 KYC_REQUIRED (with `kycStatus`): only while the back-office switch
 *   `betting-requires-kyc` is on.
 * - 403 LOSS_LIMIT_REACHED / TIME_LIMIT_REACHED (`limit`, `resetsAt`): one of
 *   the player's own limits is used up. Cash-outs, cancels and withdrawals are
 *   never refused this way.
 * - 422 DEPOSIT_LIMIT (`limit`, `remainingMinor`, `resetsAt`).
 * - 422 MODE_RETIRED: the market takes no new bets after the cutover.
 */
export const accountRefusalText = (
  data: unknown,
  action: 'bet' | 'deposit' = 'bet',
): string | null => {
  if (!data || typeof data !== 'object') return null
  const d = data as {
    code?: unknown
    endsAt?: unknown
    until?: unknown
    limit?: unknown
    resetsAt?: unknown
    remainingMinor?: unknown
  }
  const resets = typeof d.resetsAt === 'string' ? formatDate(d.resetsAt) : null
  switch (d.code) {
    case 'SELF_EXCLUDED': {
      const ends = typeof d.endsAt === 'string' ? d.endsAt : typeof d.until === 'string' ? d.until : null
      const what = action === 'deposit' ? 'deposit' : 'bet'
      return ends
        ? `Your account is self-excluded until ${formatDate(ends)}. You can’t ${what} until then.`
        : `Your account is permanently self-excluded, so you can’t ${what}.`
    }
    case 'LOSS_LIMIT_REACHED': {
      const period = periodWord(d.limit)
      return `You’ve reached your ${period ? `${period} ` : ''}loss limit.${
        resets ? ` Betting reopens ${resets}.` : ''
      }`
    }
    case 'TIME_LIMIT_REACHED':
      return `You’ve used your betting time for today.${resets ? ` Betting reopens ${resets}.` : ''}`
    case 'DEPOSIT_LIMIT': {
      const remaining =
        typeof d.remainingMinor === 'string' || typeof d.remainingMinor === 'number'
          ? Number(d.remainingMinor)
          : null
      const until = resets ? ` until ${resets}` : ''
      if (remaining != null && remaining > 0)
        return `This is over your deposit limit. You can deposit ${naira(remaining)} more${until}.`
      const period = periodWord(d.limit)
      return `You’ve reached your ${period ? `${period} ` : ''}deposit limit${
        resets ? `. You can deposit again ${resets}` : ''
      }.`
    }
    case 'MODE_RETIRED':
      return 'This market no longer takes new bets.'
    // The market moved to House / Exchange books (e.g. by the backfill)
    // while this page still showed the older slip.
    case 'USE_BOOK_QUOTE':
    case 'USE_BOOK_ORDER':
      return 'This market now takes bets against SantiBet and against other players on Peer. Refresh the page to bet on it.'
    case 'UNDERAGE':
      return 'You must be 18 or older to bet on SantiBet.'
    case 'KYC_REQUIRED':
      return action === 'deposit'
        ? 'Verify your identity to deposit.'
        : 'Verify your identity to place bets.'
    default:
      return null
  }
}

/**
 * Rewrites raw kobo in a server message as naira, e.g. "Minimum deposit is
 * 10000 minor units" → "Minimum deposit is ₦100". The amount is read from the
 * message itself, so it follows whatever minimum the back office has set.
 */
export const withNairaAmounts = (message: string): string =>
  message.replace(/(\d[\d,]*)\s*minor units?/gi, (_, minor: string) =>
    formatKobo(minor.replace(/,/g, '')),
  )

/** Kobo still allowed on a DEPOSIT_LIMIT refusal, if any. */
export const depositRoomMinor = (data: unknown): number | null => {
  if (!data || typeof data !== 'object') return null
  const d = data as { code?: unknown; remainingMinor?: unknown }
  if (d.code !== 'DEPOSIT_LIMIT') return null
  const n = Number(d.remainingMinor)
  return Number.isFinite(n) && n > 0 ? n : null
}
