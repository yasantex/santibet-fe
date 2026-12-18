// ── v3.5 books: House (SantiBet takes the other side) and sports Exchange ──
//
// Money is kobo as digit strings. A market's books come from
// GET /house/markets/:id; House bets are quoted, then accepted by quote id.

import type { ExchangeFunding, ExchangeQuoteBonus } from './exchange.types'

export type BookModeApi = 'HOUSE' | 'EXCHANGE'
export type BookStatus = 'OPEN' | 'SUSPENDED' | 'CLOSED'

export interface HouseConfig {
  defaultOddsFormat: 'PERCENT' | 'DECIMAL'
  shareValueMinor: string
  quoteTtlSeconds: number
  priceToleranceBps: number
  minOdds: number
}

export interface BookExchangeSide {
  odds: string | null
  amountMinor: string
}

export interface BookOutcome {
  outcomeId: string
  label: string
  /** Decimal odds; null when the book has no price for it. */
  odds: string | null
  /** Largest stake accepted right now; "0" when suspended. */
  maxStakeMinor: string
  feedObservedAt: string | null
  /** Dynamic House: display probability, bounded to 1–99%. */
  displayProbability?: number
  /** Dynamic House: what one share costs now, margin included. */
  executablePriceMinor?: string
  /** Exchange books only. */
  exchange?: {
    /** Margin-free probability from the provider's odds. Reference only. */
    referenceProbability: number | null
    /** Best odds to back now, and the stake available at them. */
    bestBack: BookExchangeSide
    /** Best odds to lay now, and the backers' stake available at them. */
    bestLay: BookExchangeSide
    backAvailableMinor: string
    layAvailableMinor: string
  }
}

export interface MarketBookView {
  bookId: string
  mode: BookModeApi
  status: BookStatus
  suspensionReason: string | null
  buyEnabled: boolean
  sellEnabled: boolean
  isLive: boolean
  outcomes: BookOutcome[]
}

export interface HouseMarketView {
  marketId: string
  pricingPolicy: string | null
  shareValueMinor: string
  books: MarketBookView[]
}

export interface Charge {
  code: string
  label: string
  /** Rate on the profit, in basis points (800 = 8%). */
  rateBps: number
  amountMinor: string
}

export interface HouseQuote {
  quoteId: string
  version: number
  expiresAt: string
  bookId: string
  marketId: string
  outcomeId: string
  mode: 'HOUSE'
  pricingPolicy: string
  stakeMinor: string
  odds: string
  grossPayoutMinor: string
  charges: Charge[]
  chargeVersion: number
  netProfitMinor: string
  /** What a win credits, exactly. Authoritative. */
  netPayoutMinor: string
  /** Display only. */
  netOdds: string
  maxStakeMinor: string
  reasonCodes: string[]
  feedObservedAt: string | null
  // Dynamic share markets.
  shares?: string
  shareValueMinor?: string
  averagePriceMinor?: string
  fairAmountMinor?: string
  marginMinor?: string
  roundingMinor?: string
  /** What the shares cost; the rest of the stake stays in the wallet. */
  chargeMinor?: string
  remainderMinor?: string
  priceVersion?: number
  // Live (in-play).
  isLive?: boolean
  placementDelaySeconds?: number
  quoteTtlSeconds?: number
}

export interface HouseQuotePayload {
  bookId: string
  outcomeId: string
  stake: string
}

export interface HouseBetPayload {
  quoteId: string
  idempotencyKey: string
  acceptedToleranceBps?: number
}

export interface HouseBetResponse {
  orderId: string
  status: string
  bookId: string
  mode: 'HOUSE'
  receipt: HouseQuote
}

export interface HouseComboQuote {
  quoteId: string
  expiresAt: string
  mode: 'HOUSE'
  legs: {
    bookId: string
    marketId: string
    outcomeId: string
    eventId: string
    odds: string
  }[]
  combinedOdds: string
  stakeMinor: string
  grossPayoutMinor: string
  charges: Charge[]
  chargeVersion: number
  netProfitMinor: string
  netPayoutMinor: string
  netOdds: string
  maxStakeMinor: string
  reasonCodes: string[]
  cashOut?: { available: boolean; reason: string | null }
}

export interface HouseComboQuotePayload {
  legs: { bookId: string; outcomeId: string }[]
  stake: string
}

export interface HouseCashOutQuote {
  positionId: string
  available: boolean
  reason: string | null
  quantity?: string
  positionQuantity?: string
  remainingGrossPayoutMinor?: string
  fairProbability?: number
  marginBps?: number
  valueMinor?: string
  charges?: Charge[]
  netProceedsMinor?: string
  maxQuantity?: string
  reasonCodes?: string[]
}

// ── Sports Exchange (back / lay) ─────────────────────────────────────────

export type BackLay = 'BACK' | 'LAY'

export interface SportsExchangeFill {
  fillId: string
  shares: number
  odds: string
  /** BACK: your stake in this fill. LAY: the backer's stake you took. */
  stakeMinor: string
  liabilityMinor: string | null
  grossPayoutMinor: string
  charges: Charge[]
  /** Fixed: what this fill credits if it wins. */
  netPayoutMinor: string
  netOdds: string
  counterpartyType: 'CUSTOMER' | 'SANTIBET'
  executedAt: string
}

export interface SportsExchangeOrder {
  orderId: string
  bookId: string | null
  mode: 'EXCHANGE'
  /** The contract traded (the market itself, or its outcome contract). */
  marketId: string
  outcomeId: string
  outcome: string
  side: BackLay
  requestedOdds: string | null
  limitOdds: string
  status:
    | 'OPEN_UNMATCHED'
    | 'PARTIALLY_FILLED'
    | 'FILLED'
    | 'CANCELLED'
    | 'EXPIRED_AT_CLOSE'
  stakeMinor: string
  liabilityMinor: string | null
  matchedStakeMinor: string
  matchedByCustomersStakeMinor: string
  matchedBySantiBetStakeMinor: string
  unmatchedStakeMinor: string
  /** True while part is unmatched: that part is not a bet yet. */
  conditional: boolean
  fills: SportsExchangeFill[]
  /** BONUS: the profit only (the bonus stake is used up). */
  netPayoutMinor: string
  /** What paid: the stake on a back, the liability on a lay. */
  funding: ExchangeFunding
  userBonusId: string | null
  createdAt: string
}

export interface SportsExchangeOrderList {
  data: SportsExchangeOrder[]
  nextCursor: string | null
}

export interface SportsExchangeOrderPayload {
  bookId: string
  outcomeId: string
  side: BackLay
  odds: string
  stake: string
  idempotencyKey: string
  timeInForce?: 'GTC' | 'IOC' | 'FOK'
  /** Always sent, so the server never applies a bonus default the slip
   *  didn't show. */
  useBonus: boolean
  /** Which bonus. Left out: the one that expires first. */
  userBonusId?: string
}

/** `POST /bets/exchange/quote`: prices a back/lay order. Places nothing. */
export interface SportsExchangeQuotePayload {
  bookId: string
  outcomeId: string
  side: BackLay
  odds: string
  /** Kobo. */
  stake: string
  useBonus?: boolean
  userBonusId?: string
}

/**
 * What a back/lay order pays if it wins, after every charge. When the
 * Exchange commission rate is above 0, `charges` carries an
 * `EXCHANGE_COMMISSION` line (on profit only); show it like the others.
 */
export interface SportsExchangeQuote {
  side: BackLay
  odds: string
  shares: number
  stakeMinor: string
  /** LAY only. */
  liabilityMinor: string | null
  exchangeCommissionBps: number
  grossPayoutMinor: string
  charges: Charge[]
  /** What a win credits, after every charge. Show before the player
   *  confirms. Bonus: the profit only (the bonus stake is used up). */
  netPayoutMinor: string
  /** Display only. */
  netOdds: string
  funding: ExchangeFunding
  /** Null when cash pays. If `eligible` is false, show `reason` and block
   *  the bet: placing it would be refused with `code`. */
  bonus: ExchangeQuoteBonus | null
}

// ── Responsible gambling ───────────────────────────────────────────────────

export type SelfExclusionPeriod = '24h' | '7d' | '30d' | '6m' | '1y' | 'permanent'

export interface ResponsibleGambling {
  /** Kobo strings; null = no limit. Keys as the API names them. */
  limits?: Record<string, string | null> | null
  selfExclusion?: {
    active?: boolean
    until?: string | null
    permanent?: boolean
    startedAt?: string | null
  } | null
  periods?: SelfExclusionPeriod[]
  /** The player's own limits (PR #419); same shape as GET /limits `data`. */
  ownLimits?: OwnLimit[]
}

/** Limits a player sets on themselves. Money kinds are kobo; TIME_DAY is
 *  minutes (1–1440). Periods run on Lagos time. */
export type OwnLimitKind =
  | 'DEPOSIT_DAY'
  | 'DEPOSIT_WEEK'
  | 'DEPOSIT_MONTH'
  | 'LOSS_DAY'
  | 'LOSS_WEEK'
  | 'LOSS_MONTH'
  | 'TIME_DAY'

export interface OwnLimit {
  kind: OwnLimitKind
  /** In force now; null = none yet. */
  value: string | null
  /** A raise or removal waiting to apply; `value: null` = being removed. */
  pending: { value: string | null; from: string } | null
}

export interface OwnLimitsResponse {
  data: OwnLimit[]
  kinds: OwnLimitKind[]
}

export interface SetOwnLimitPayload {
  kind: OwnLimitKind
  /** Kobo (or minutes for TIME_DAY) as a string; null removes the limit. */
  value: string | null
}

export interface SetOwnLimitResponse {
  limit: OwnLimit
  appliesAt: string | null
  /** True when a raise or removal waits (24h by default). */
  waited: boolean
}
