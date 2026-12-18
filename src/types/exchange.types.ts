import type { Charge } from './house.types'

// ── Exchange (GET/POST /api/exchange/*) ──────────────────────────────
//
// Customers trade shares with each other; SantiBet never takes the other
// side. Money is in kobo (minor units) as digit strings, share counts are
// integers. A share pays `payoutUnitMinor` (₦100 today) if its outcome wins.

export type ExchangeMarketState =
  | 'TRADING_OPEN'
  | 'TRADING_CLOSED'
  | 'RESOLVED'
  | 'VOIDED'

/** Why indicative prices are missing. NOT_EXCHANGE_MARKET = no Exchange here. */
export type ExchangeUnavailableReason =
  | 'NOT_EXCHANGE_MARKET'
  | 'NO_REFERENCE'
  | 'STALE_REFERENCE'
  | 'MARKET_CLOSED'

export interface ExchangeProbability {
  outcomeId: string
  label: string
  /** 0–1, margin-free. */
  probability: number
}

export interface ExchangeReferenceSnapshot {
  probabilities: ExchangeProbability[]
  fetchedAt: string
}

export interface ExchangeReference {
  source: 'POLYMARKET'
  original: ExchangeReferenceSnapshot | null
  latest: ExchangeReferenceSnapshot | null
  confirmedAt: string | null
  stale: boolean
}

/** A reference-derived price. Not tradeable: only `book.available` is. */
export interface ExchangeIndicative {
  outcomeId: string
  label: string
  priceMinor: string
  probability: number
  decimalOdds: string
}

export interface ExchangeLevel {
  priceMinor: string
  quantity: number
}

export interface ExchangeBookOutcome {
  outcomeId: string
  label: string
  /** Cheapest price a buy matches at right now. */
  bestAvailablePriceMinor: string | null
  /** Highest price a customer is waiting to buy at. */
  bestBidPriceMinor: string | null
  /** Shares you can buy now, by price (from sellers and the other side). */
  available: ExchangeLevel[]
  /** Buy orders waiting on this outcome, by price. */
  resting: ExchangeLevel[]
}

export interface ExchangeBook {
  outcomes: ExchangeBookOutcome[]
  lastTrade: {
    outcomeId: string
    priceMinor: string
    quantity: number
    executedAt: string
  } | null
  matchedShares: number
}

export interface ExchangeMarketPrice {
  outcomeId: string
  priceMinor: string
  source: 'LAST_TRADE' | 'REFERENCE'
}

export interface ExchangeMarket {
  marketId: string
  title: string
  state: ExchangeMarketState
  closeTime: string | null
  payoutUnitMinor: string
  currency: 'NGN'
  reference: ExchangeReference
  indicative: ExchangeIndicative[] | null
  unavailableReason: ExchangeUnavailableReason | null
  book: ExchangeBook | null
  marketPrices: ExchangeMarketPrice[] | null
}

export interface ExchangeMarketListResponse {
  data: ExchangeMarket[]
}

export type ExchangeSide = 'BUY' | 'SELL'
export type ExchangeTimeInForce = 'GTC' | 'IOC' | 'FOK'
export type ExchangeFunding = 'CASH' | 'BONUS'
export type ExchangeOrderStatus =
  | 'OPEN_UNMATCHED'
  | 'PARTIALLY_FILLED'
  | 'FILLED'
  | 'CANCELLED'
  | 'EXPIRED_AT_CLOSE'

export interface ExchangeFill {
  id: string
  kind: 'MINT' | 'TRANSFER'
  quantity: number
  priceMinor: string
  feeMinor: string
  commissionMinor: string
  payoutUnitMinor: string
  maker: boolean
  executedAt: string
}

export interface ExchangeOrder {
  id: string
  marketId: string
  outcomeId: string
  clientOrderId: string | null
  side: ExchangeSide
  timeInForce: ExchangeTimeInForce
  funding: ExchangeFunding
  status: ExchangeOrderStatus
  quantity: number
  filledQuantity: number
  remainingQuantity: number
  limitPriceMinor: string
  averageFillPriceMinor: string | null
  payoutUnitMinor: string
  feeBps: number
  holds: {
    principalHeldMinor: string
    feeHeldMinor: string
    principalUsedMinor: string
    feeUsedMinor: string
    stillHeldMinor: string
    releasedMinor: string
  }
  proceeds: { grossMinor: string; netMinor: string } | null
  fills: ExchangeFill[]
  createdAt: string
  endedAt: string | null
}

export interface ExchangeOrderListResponse {
  data: ExchangeOrder[]
  nextCursor: string | null
}

export interface PlaceExchangeOrderPayload {
  marketId: string
  outcomeId: string
  side?: ExchangeSide
  quantity: number
  limitPriceMinor: string
  timeInForce?: ExchangeTimeInForce
  useBonus?: boolean
  /** BUY only: pay with this bonus (from `GET /bonuses/awards`). Left out,
   *  the backend uses the earliest-expiring bonus that can bet. */
  userBonusId?: string
  clientOrderId?: string
}

export type ExchangePositionStatus = 'OPEN' | 'SETTLED' | 'VOIDED' | 'CLOSED'

export interface ExchangePosition {
  id: string
  marketId: string
  marketTitle: string
  outcomeId: string
  outcomeLabel: string
  /** The market the player bet on. Differs from `marketId` on a sports bet,
   *  which trades as a hidden contract with no page of its own. */
  betMarketId?: string
  status: ExchangePositionStatus
  funding: ExchangeFunding
  quantity: number
  /** Shares tied up in a waiting sell order. */
  lockedQuantity: number
  soldQuantity: number
  soldNetMinor: string
  cashOutEligible: boolean
  costMinor: string
  feesMinor: string
  /** What the shares pay if they win, before commission. */
  grossEntitlementMinor: string
  averagePriceMinor: string
  result: 'WON' | 'LOST' | 'VOID' | null
  payoutMinor: string | null
  winningsCommissionMinor: string | null
  /** What reaches the wallet if this wins, after every charge. Exactly what
   *  settlement pays: show it as "To win" rather than working it out. */
  netIfWonMinor?: string
  /** The Exchange commission part of `netIfWonMinor`'s deductions. */
  exchangeCommissionIfWonMinor?: string
  /** Exchange commission actually taken, once settled. Null while open. */
  exchangeCommissionMinor?: string | null
  /** When the first shares matched. Not live yet: treat as optional. */
  openedAt?: string
  /** Null on a cashed-out (CLOSED) position. */
  settledAt: string | null
}

export interface ExchangePositionListResponse {
  data: ExchangePosition[]
}

export type ExchangeCashOutReason =
  | 'BONUS_FUNDED'
  | 'POSITION_CLOSED'
  | 'MARKET_CLOSED'
  | 'CASH_OUT_DISABLED'
  | 'NO_BUYERS'

export interface ExchangeCashOutQuote {
  positionId: string
  marketId: string
  outcomeId: string
  eligible: boolean
  reason: ExchangeCashOutReason | null
  sharesAvailable: number
  quantityRequested: number
  quantityExecutable: number
  /** Only offer an instant Cash Out when true. */
  instant: boolean
  grossMinor: string
  sellFeeMinor: string
  commissionMinor: string
  /** Exchange commission on profit; already taken off `netMinor`. */
  exchangeCommissionMinor?: string
  taxMinor: string
  netMinor: string
  minPriceMinor: string | null
  averagePriceMinor: string | null
  levels: ExchangeLevel[]
}

/**
 * `POST /exchange/orders/quote` (backend follow-up PR, not merged yet):
 * prices a share BUY, cash or bonus. Places nothing; doesn't check the cash
 * balance. `useBonus` / `userBonusId` work exactly as on the order.
 */
export interface ExchangeOrderQuotePayload {
  marketId: string
  outcomeId: string
  quantity: number
  limitPriceMinor: string
  useBonus?: boolean
  userBonusId?: string
}

/** The bonus a quote would pay with, and whether it can. */
export interface ExchangeQuoteBonus {
  userBonusId: string
  title: string
  eligible: boolean
  code: string | null
  reason: string | null
}

export interface ExchangeOrderQuote {
  marketId: string
  outcomeId: string
  quantity: number
  limitPriceMinor: string
  funding: ExchangeFunding
  /** Null when cash would pay. If `eligible` is false, show `reason`: the
   *  order would be refused with `code`. */
  bonus: ExchangeQuoteBonus | null
  stakeMinor: string
  feeMinor: string
  /** Stake plus purchase fee: what a bonus has to cover. */
  totalMinor: string
  grossPayoutMinor: string
  exchangeCommissionBps: number
  charges: Charge[]
  /** What reaches the withdrawable wallet on a win. Cash: stake plus profit.
   *  Bonus: the profit only (the bonus stake is used up). */
  netPayoutMinor: string
}

export interface ExchangeCashOutPayload {
  quantity: number
  minPriceMinor: string
  clientOrderId?: string
}
