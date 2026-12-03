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
