import { isAxiosError } from 'axios'
import { accountRefusalText } from './accountRefusal'
import { formatMinor } from './exchange'
import { formatOdds } from './odds'
import type { OddsFormat } from './marketDisplay'

/** Odds as the customer's format shows them: "41%" or "2.40x". */
export const oddsLabel = (odds: string | number | null | undefined, format: OddsFormat) => {
  const o = Number(odds)
  if (!(o > 1)) return '-'
  if (format === 'odds') return formatOdds(o)
  const pct = 100 / o
  return pct < 1 ? '<1%' : `${Math.round(pct)}%`
}

/** A House outcome's price: its odds, or a dynamic market's display chance. */
export const bookOutcomeLabel = (
  o: { odds: string | null; displayProbability?: number },
  format: OddsFormat,
) => {
  if (o.odds && Number(o.odds) > 1) return oddsLabel(o.odds, format)
  const p = o.displayProbability
  if (p && p > 0) return format === 'odds' ? formatOdds(1 / p) : `${Math.round(p * 100)}%`
  return '—'
}

/** The other reading, for a small line under the main one. */
export const oddsSubLabel = (odds: string | number | null | undefined, format: OddsFormat) =>
  oddsLabel(odds, format === 'odds' ? 'percent' : 'odds')

/** Why a book isn't taking bets, in customer words. */
export const SUSPENSION_TEXT: Record<string, string> = {
  // AI markets: a late AI check pauses the House book until the next one.
  FEED_STALE: 'Paused while odds are updated',
  FEED_MISSING: 'No odds for this market yet',
  ADMIN_STOP: 'Betting is paused on this market',
  EMERGENCY_STOP: 'Betting is paused',
  PRICE_DIVERGENCE: 'Paused while odds are checked',
  LIVE_PENDING: 'Waiting for live odds',
  GOAL: 'Goal! Odds are being updated',
  VAR: 'VAR check. Odds are being updated',
  RED_CARD: 'Red card. Odds are being updated',
  PENALTY: 'Penalty. Odds are being updated',
  FEED_HALTED: 'Live odds are paused',
  LIVE_ENDED: 'Live betting has ended',
  IN_PLAY: 'The Exchange closes at kick-off',
  // An AI market switching from a pool to its new books (PR #421).
  BOOKS_OPENING: 'This market is opening. Try again in a moment',
}

export const suspensionText = (reason?: string | null) =>
  (reason && SUSPENSION_TEXT[reason]) || 'Betting is paused on this market'

const LIMIT_TEXT: Record<string, string> = {
  STAKE_PER_BET: 'your stake-per-bet limit',
  PURCHASES_PER_MARKET: 'your limit for this market',
  PURCHASES_PER_EVENT: 'your limit for this match',
  PAYOUT_PER_OUTCOME: 'your payout limit for this selection',
  OUTSTANDING_EXPOSURE: 'your open-bets limit',
  DAILY_STAKE: 'your daily stake limit',
  WEEKLY_STAKE: 'your weekly stake limit',
  MONTHLY_STAKE: 'your monthly stake limit',
}

const CODE_TEXT: Record<string, string> = {
  QUOTE_EXPIRED: 'Those odds expired. Check the new odds and confirm again.',
  PRICE_MOVED: 'The odds changed. Check the new odds and confirm again.',
  QUOTE_USED: 'That quote was already used. Try again.',
  IDEMPOTENCY_KEY_REUSED: 'Something changed. Try again.',
  LIMIT_EXCEEDED: 'This selection can’t take any more bets right now.',
  MARKET_SUSPENDED: 'Betting is paused on this market.',
  MARKET_NOT_OPEN: 'This market has closed.',
  FEED_STALE: 'Odds are being updated. Try again in a moment.',
  MIN_ODDS: 'These odds are below the minimum we accept.',
  STAKE_BELOW_MINIMUM: 'Your stake is below the minimum.',
  STAKE_ABOVE_MAXIMUM: 'Your stake is above the maximum for live bets.',
  STAKE_TOO_SMALL: 'Your stake is too small for these odds.',
  STAKE_INVALID: 'Enter a valid stake.',
  OUTCOME_NOT_FOUND: 'This selection isn’t available any more.',
  INSUFFICIENT_FUNDS: 'Not enough funds for this bet.',
  KYC_REQUIRED: 'Verify your identity to bet on this market.',
  SELF_EXCLUDED: 'Your account is self-excluded from betting.',
  UNDERAGE: 'You must be 18 or older to bet on SantiBet.',
  LIVE_BET_REFUSED: 'Something happened in the match before your bet went through, so it wasn’t placed.',
  ODDS_INVALID: 'Enter odds above 1.00.',
  ODDS_OUT_OF_RANGE: 'Those odds are too long. The highest is 100.00.',
  ORDER_NOT_FILLABLE: 'Not enough is on offer to match this in full now.',
  EXCHANGE_DISABLED: 'The Exchange is switched off for now.',
  COMBO_TOO_FEW_LEGS: 'Add at least two selections.',
  COMBO_TOO_MANY_LEGS: 'Too many selections for one combo.',
  COMBO_CORRELATED_LEGS: 'Only one selection per match can go in a combo.',
  COMBO_LEG_NOT_APPROVED: 'One of these selections can’t go in a combo.',
  COMBO_LEG_LIVE: 'Live selections can’t go in a combo.',
  // A Polymarket leg with no live quote when the combo was placed.
  COMBO_LEG_UNAVAILABLE: 'One of these selections has no price right now. Remove it or try again shortly.',
  CASH_OUT_NOT_AVAILABLE: 'Cash Out isn’t available on this bet right now.',
  CASH_OUT_VALUE_MOVED: 'The Cash Out value changed. Check the new amount.',
  ALREADY_EXCLUDED: 'You’re already excluded for at least that long.',
  MODE_RETIRED: 'This market no longer takes new bets.',
  LIMIT_INVALID: 'Enter a limit above 0. Betting time can be at most 1,440 minutes (24 hours).',
}

/** Codes whose wording depends on fields sent with them (dates, limits). */
const ACCOUNT_CODES = new Set([
  'SELF_EXCLUDED',
  'LOSS_LIMIT_REACHED',
  'TIME_LIMIT_REACHED',
  'MODE_RETIRED',
])

export interface BetError {
  code: string | null
  message: string
  details: Record<string, unknown>
}

/** A v3.5 error: its code, customer wording and the details sent with it. */
export const betError = (error: unknown, fallback: string): BetError => {
  if (!isAxiosError(error)) return { code: null, message: fallback, details: {} }
  const data = (error.response?.data ?? {}) as Record<string, unknown>
  const code = typeof data.code === 'string' ? data.code : null
  let message = (code && CODE_TEXT[code]) || (data.message as string) || fallback
  if (code === 'LIMIT_EXCEEDED') {
    // Singles and (since PR #419) House combos send `maxStakeMinor`.
    const max = Number(data.maxStakeMinor)
    const over =
      typeof data.limit === 'string' && LIMIT_TEXT[data.limit]
        ? `This bet is over ${LIMIT_TEXT[data.limit]}.`
        : null
    if (data.maxStakeMinor != null && Number.isFinite(max) && max > 0) {
      message = `${over ? `${over} ` : ''}The most you can stake is ${formatMinor(max)}.`
    } else if (over) {
      message = over
    } else if (data.scope === 'AI_TOTAL') {
      // SantiBet's limit across all AI markets (PR #421).
      message = 'This bet is over the limit right now.'
    }
  }
  if (code === 'MARKET_SUSPENDED' && typeof data.reason === 'string') {
    message = `${suspensionText(data.reason)}.`
  }
  if (code && ACCOUNT_CODES.has(code)) message = accountRefusalText(data) ?? message
  return { code, message, details: data }
}

// ── Exchange odds ladder ─────────────────────────────────────────────────

const LADDER: [number, number][] = [
  [2, 0.01],
  [3, 0.02],
  [4, 0.05],
  [6, 0.1],
  [10, 0.2],
  [20, 0.5],
  [30, 1],
  [50, 2],
  [100, 5],
]
const stepAt = (o: number) => LADDER.find(([max]) => o < max)?.[1] ?? 5
const round2 = (n: number) => Math.round(n * 100) / 100

/** Next odds up or down the betting ladder, between 1.01 and 100. */
export const stepOdds = (odds: number, dir: 1 | -1) => {
  const o = Number.isFinite(odds) && odds > 1 ? odds : 2
  const step = dir === 1 ? stepAt(o) : stepAt(o - 0.0001)
  return Math.min(100, Math.max(1.01, round2(o + dir * step)))
}

/** Snap free-typed odds onto the ladder. */
export const snapOdds = (odds: number) => {
  if (!(odds > 1)) return 1.01
  const step = stepAt(odds)
  return Math.min(100, Math.max(1.01, round2(Math.round(odds / step) * step)))
}

/** An Exchange order with an unmatched part still waiting. */
export const isSportsOrderLive = (o: { status: string }) =>
  o.status === 'OPEN_UNMATCHED' || o.status === 'PARTIALLY_FILLED'
