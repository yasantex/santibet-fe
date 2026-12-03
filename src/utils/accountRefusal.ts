import { formatDate } from './functions'

/**
 * Refusals about the account rather than the bet, sent by the older betting
 * routes (bets, combos, Exchange buys) and by deposits:
 * - 403 SELF_EXCLUDED with `endsAt` (null = permanent). v3.5 House routes
 *   send `until` instead; both are read.
 * - 403 UNDERAGE: a date of birth on file is under 18.
 * - 403 KYC_REQUIRED (with `kycStatus`): only while the back-office switch
 *   `trade-requires-kyc` is on.
 * Extra fields sit next to `code`, not inside `details`.
 */
export const accountRefusalText = (
  data: unknown,
  action: 'bet' | 'deposit' = 'bet',
): string | null => {
  if (!data || typeof data !== 'object') return null
  const d = data as { code?: unknown; endsAt?: unknown; until?: unknown }
  switch (d.code) {
    case 'SELF_EXCLUDED': {
      const ends = typeof d.endsAt === 'string' ? d.endsAt : typeof d.until === 'string' ? d.until : null
      const what = action === 'deposit' ? 'deposit' : 'bet'
      return ends
        ? `Your account is self-excluded until ${formatDate(ends)}. You can’t ${what} until then.`
        : `Your account is permanently self-excluded, so you can’t ${what}.`
    }
    // The market moved to House / Exchange books (e.g. by the backfill)
    // while this page still showed the older slip.
    case 'USE_BOOK_QUOTE':
    case 'USE_BOOK_ORDER':
      return 'This market now takes bets Against the House and on the Exchange. Refresh the page to bet on it.'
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
