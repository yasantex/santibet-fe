import type { MarketCardVM, OutcomeVM, RawMarket } from '../types/market.types'
import type { FormatDateTimeOptions } from '../types/types'
import type { WalletBalance } from '../types/wallet.types'
import type { Bet, BetPosition, PortfolioSummary } from '../types/bet.types'
import { formatOdds } from './odds'

export function getInitials(first: string, last: string): string {
  return `${first?.[0] ?? ''}${last?.[0] ?? ''}`.toUpperCase()
}

export const formatNaira = (amount: number) => {
  const abs = Math.abs(amount)
  const formatted = abs.toLocaleString('en-NG', {
    minimumFractionDigits: abs % 1 !== 0 ? 2 : 0,
    maximumFractionDigits: 2,
  })
  const sign = amount < 0 ? '-' : amount > 0 ? '+' : ''
  return `${sign}₦${formatted}`
}

/** The platform is Naira-denominated end to end. */
export const NAIRA = '₦'

/**
 * The backend stores and transacts money in minor units (kobo): ₦100 is
 * represented as 10000. Convert at the API boundary — minor units in
 * requests/responses, major (Naira) units everywhere in the UI.
 */
export const toMinorUnits = (amount: string | number): number =>
  Math.round(((typeof amount === 'number' ? amount : parseFloat(amount)) || 0) * 100)

export const toMajorUnits = (amount: string | number): number =>
  ((typeof amount === 'number' ? amount : parseFloat(amount)) || 0) / 100

/**
 * Naira the player can stake right now. A bet draws on trading first, then
 * winnings, and `total` is exactly trading + winnings (pending deposits and
 * withdrawals are not in it).
 */
export const spendableBalance = (wallet?: WalletBalance | null): number =>
  toMajorUnits(wallet?.total ?? 0)

/** Cash held for Exchange orders nobody has matched yet, in naira; 0 on an API
 *  that doesn't send it. */
export const waitingToMatchCash = (summary?: PortfolioSummary | null): number =>
  toMajorUnits(summary?.waitingToMatch?.held.cash.amount ?? 0)

/** Cash that can be withdrawn, in naira. Only winnings qualify: deposits in
 *  `trading` must be bet first. Falls back to `winnings` on an older API. */
export const withdrawableBalance = (wallet?: WalletBalance | null): number =>
  toMajorUnits(wallet?.withdrawable ?? wallet?.winnings ?? 0)

/** A pool (parimutuel) position: no share price, no live value, no cash-out. */
export const isPoolPosition = (position: BetPosition): boolean =>
  position.executionModel
    ? position.executionModel === 'PARIMUTUEL'
    : (position.estimated ?? false)

/** A pool (parimutuel) bet: no share price; `odds` are the live effective odds. */
export const isPoolBet = (bet: Bet): boolean =>
  bet.executionModel ? bet.executionModel === 'PARIMUTUEL' : (bet.estimated ?? false)

/** "₦63" a share, or a pool bet's odds ("1.79x"). */
export const betPriceLabel = (bet: Bet): string =>
  isPoolBet(bet)
    ? Number(bet.odds) > 0
      ? formatOdds(bet.odds)
      : 'Pool'
    : formatSharePrice(Number(bet.price))

/** Bonus-funded: settles on the market only, never cashed out. */
export const isBonusPosition = (position: BetPosition): boolean =>
  position.fundedBy === 'BONUS'

/** Whether to offer Cash out. Never on a bonus bet; otherwise falls back to
 *  "open and not a pool" on an API that doesn't send `cashOutAvailable`. */
export const canCashOut = (position: BetPosition): boolean =>
  !isBonusPosition(position) &&
  (position.cashOutAvailable ??
    (position.status === 'OPEN' && !isPoolPosition(position)))

/**
 * Live mark for an OPEN position, in naira. Pool (parimutuel) positions have no
 * value until the market closes, so `value`/`pnl` come back null — show the
 * estimated payout instead of a ₦0 value and a full-stake "loss".
 */
export const openPositionMark = (position: BetPosition) => {
  const staked = position.stake
    ? toMajorUnits(position.stake.amount)
    : (Number(position.shares) || 0) * (Number(position.avgPrice) || 0)
  // What lands in the wallet on a win: net of fees when the API says so.
  const payoutMoney = position.netReturn ?? position.potentialReturn
  const estPayout = payoutMoney ? toMajorUnits(payoutMoney.amount) : null
  if (position.estimated || position.currentValue == null) {
    return { staked, value: null, pnl: null, estPayout }
  }
  const value = toMajorUnits(position.currentValue.amount)
  const pnl = position.unrealizedPnl
    ? toMajorUnits(position.unrealizedPnl.amount)
    : value - staked
  return { staked, value, pnl, estPayout }
}

/**
 * Stake tied up in open bets, in naira, split by what funded it. Bonus stakes
 * are kept apart: they came from bonus credit, settle on the market only and
 * are never cash, so they don't belong in a cash "Total Balance". Combos are
 * cash-only (the bet slip never stakes bonus).
 */
export const openStakeSplit = (
  positions: BetPosition[],
  combos: { status: string; stake: { amount: string } }[] = [],
) => {
  let cash = 0
  let bonus = 0
  for (const p of positions) {
    if (p.status !== 'OPEN') continue
    const { staked } = openPositionMark(p)
    if (isBonusPosition(p)) bonus += staked
    else cash += staked
  }
  for (const c of combos) {
    if (c.status === 'OPEN') cash += toMajorUnits(c.stake.amount)
  }
  return { cash, bonus }
}

/**
 * Clean a typed naira amount: digits with at most one decimal point and two
 * decimal places (a second "." is dropped: "1.2." → "1.2"; "5.678" → "5.67").
 */
export const sanitizeAmount = (raw: string): string => {
  const [whole, ...rest] = raw.replace(/[^\d.]/g, '').split('.')
  return rest.length ? `${whole}.${rest.join('').slice(0, 2)}` : whole
}

/**
 * Format a money amount in Naira. The optional currency arg is accepted for
 * call-site compatibility but ignored — every balance and amount renders in ₦.
 * Expects an amount already in major (Naira) units — convert minor-unit
 * backend values with `toMajorUnits` before calling this.
 */
export const formatCurrency = (amount: string | number, currency?: string) => {
  void currency // accepted for call-site compatibility; always rendered in ₦
  const numericAmount =
    (typeof amount === 'number' ? amount : parseFloat(amount)) || 0

  const formattedNumber = new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(numericAmount)

  return `${NAIRA}${formattedNumber}`
}

const formatVolume = (n: number): string => {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`
  return n.toFixed(0)
}

export const mapMarketToCard = (market: RawMarket): MarketCardVM => {
  const outcomes = market.outcomes.map((outcome) => ({
    id: outcome.id,
    label: outcome.label,
    percent: Math.round((outcome.price ?? 0) * 100),
  }))

  const percentageFor = (label: string) =>
    outcomes.find((outcome) => outcome.label.toLowerCase() === label)?.percent ?? 0

  return {
    id: market.id,
    question: market.title,
    outcomes,
    yesPercent: percentageFor('yes'),
    noPercent: percentageFor('no'),
    volume: formatVolume(market.volume),
    openTime: market.openTime,
    closeTime: market.closeTime,
  }
}

export const isSentimentMarket = (outcomes: OutcomeVM[]): boolean =>
  outcomes.length === 2 &&
  outcomes.every((o) => ['up', 'down'].includes(o.label.toLowerCase()))

// picks colour role per position: works for 2-way (blue/orange) and 3-way (blue/gray/red draw)
const outcomeColorForIndex = (index: number, total: number): string => {
  if (total === 3)
    return ['brand-blue', 'brand-gray', 'brand-red'][index] ?? 'brand-gray'
  return ['brand-blue', 'brand-orange'][index] ?? 'brand-gray'
}

export { outcomeColorForIndex }

export function formatDate(
  date: string | number | Date,
  {
    dateStyle = 'medium',
    timeStyle = 'short',
    locale,
  }: FormatDateTimeOptions = {},
): string {
  const d = new Date(date)

  if (isNaN(d.getTime())) return 'Invalid date'

  return new Intl.DateTimeFormat(locale, { dateStyle, timeStyle }).format(d);
}

/**
 * Market pricing helpers. Outcome `price` is a probability in [0, 1].
 * A share settles at ₦100, so price 0.63 -> ₦63. `percent` is the same integer.
 */
export const toCents = (price: number): number =>
  Math.round((Number(price) || 0) * 100)

/**
 * Whole percent for display. Rounds via one decimal first, so a price of
 * 0.285 shows 29% (as on Polymarket), not 28% (0.285 × 100 is 28.4999…).
 */
export const toPercent = (price: number): number =>
  Math.round(Math.round((Number(price) || 0) * 1000) / 10)

/**
 * Share price in Naira (out of ₦100), e.g. price 0.63 -> "₦63".
 * Pass either a probability (0..1) or an already-computed ₦-out-of-100 value.
 */
export const formatSharePrice = (priceOrCents: number): string => {
  const naira = priceOrCents <= 1 ? toCents(priceOrCents) : Math.round(priceOrCents)
  return `${NAIRA}${naira}`
}

/**
 * Compact number formatting, e.g. 45321 -> "45.3K", 2400000 -> "2.4M".
 */
export const formatCompact = (value: number | string): string => {
  const n = Number(value) || 0
  return new Intl.NumberFormat('en-US', {
    notation: 'compact',
    maximumFractionDigits: 1,
  }).format(n)
}

/** Compact amount in Naira, e.g. 45321 -> "₦45.3K". */
export const formatNairaCompact = (value: number | string): string =>
  `${NAIRA}${formatCompact(value)}`

/**
 * Human "closes in" timer for a market close time.
 * Returns "Closed", "Closes · 12:34" (mm:ss < 1h),
 * "Closes · 5h 12m" (< 1d) or "Closes · Aug 20" otherwise.
 */
export const formatCloseTimer = (iso?: string | null): string => {
  if (!iso) return ''
  const target = new Date(iso).getTime()
  if (Number.isNaN(target)) return ''
  const diff = target - Date.now()
  if (diff <= 0) return 'Closed'

  const totalMinutes = Math.floor(diff / 60000)
  const seconds = Math.floor((diff % 60000) / 1000)
  const minutes = totalMinutes % 60
  const hours = Math.floor(totalMinutes / 60) % 24
  const days = Math.floor(totalMinutes / (60 * 24))

  if (days >= 1) {
    return `Closes · ${new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
    }).format(target)}`
  }
  if (hours >= 1) return `Closes · ${hours}h ${minutes}m`
  return `Closes · ${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
}

/** Compact time since an ISO date: "57s ago", "6d ago", "1mo ago". */
export const timeAgo = (iso?: string | null): string => {
  if (!iso) return ''
  const then = new Date(iso).getTime()
  if (Number.isNaN(then)) return ''
  const s = Math.max(0, Math.floor((Date.now() - then) / 1000))
  if (s < 60) return `${s}s ago`
  if (s < 3600) return `${Math.floor(s / 60)}m ago`
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`
  if (s < 86400 * 30) return `${Math.floor(s / 86400)}d ago`
  if (s < 86400 * 365) return `${Math.floor(s / (86400 * 30))}mo ago`
  return `${Math.floor(s / (86400 * 365))}y ago`
}

export const scrollToTop = () =>
  window.scrollTo({ top: 0, left: 0, behavior: 'smooth' })
