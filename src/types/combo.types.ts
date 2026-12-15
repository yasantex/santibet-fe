import type { MarketSummary, Money, RefundReason } from './bet.types'
import type { EventTeam } from './market.types'

/**
 * One selection in a combo (parlay) bet slip. Self-contained so the slip can
 * render — and survive a refresh — without re-fetching the market. Combos are
 * sports-only: every leg comes from a different sporting event, and the combo
 * wins only if every leg wins.
 */
export interface ComboLeg {
  /** Market the selection belongs to (e.g. "Match Winner"). */
  marketId: string
  /** Parent event — one leg max per event (no correlated same-game legs). */
  eventId: string
  /** The selected outcome. */
  outcomeId: string
  outcomeLabel: string
  /** Market title, e.g. "Match Winner". */
  marketTitle: string
  /** Event/game title, e.g. "Arsenal vs Chelsea". */
  eventTitle: string
  /** League/competition (market subtitle), e.g. "Premier League". */
  league?: string
  imageUrl?: string | null
  /** Implied probability (0–1) captured when the leg was added. */
  price: number
  /** Per-market minimum stake (kobo), if known. */
  minStakeMinor?: number | null
  /** Market close time; a leg past it can no longer be placed. */
  closeTime?: string | null
  /** The event's teams (crests), captured when added from a card. */
  teams?: EventTeam[] | null
  addedAt: number
}

export interface ComboBetPayload {
  /** Stake for the whole combo, in kobo (minor units). */
  stake: string
  legs: { marketId: string; outcomeId: string }[]
  /** Combined odds the player accepted; the API answers 409
   *  `COMBO_ODDS_MOVED` if the live odds drifted past tolerance. */
  expectedCombinedOdds?: string
  /** Fresh per combo submitted; the same one on a retry, so it's placed once. */
  clientOrderId?: string
}

/** POST /bets/combo/quote — server-authoritative combo pricing. */
export interface ComboQuote {
  combinedOdds: string | null
  potentialReturn: Money
  minStakeMinor: string
  legs: {
    marketId: string
    outcomeId: string
    /** Price the leg would be accepted at, the house's combo margin included. */
    price: string | null
    /** The market's own price before the margin — what "odds moved" is judged on. */
    fairPrice?: string | null
    /** False once the leg can no longer be bet (closed, suspended, unpriced). */
    available: boolean
    /** Why it's unavailable: NO_ODDS = no bookmaker line yet (fine as a single). */
    reason?: 'UNAVAILABLE' | 'NO_ODDS' | null
  }[]
}

export interface ComboBetResponse {
  id: string
  status: string
  stake: Money
  /** Combined decimal odds the combo was accepted at. */
  combinedOdds: string | number
  potentialReturn: Money
  legs: {
    marketId: string
    outcomeId: string
    status: string
    price: string | number
  }[]
  createdAt: string
}

export type ComboStatus = 'OPEN' | 'WON' | 'LOST' | 'VOID'

/**
 * A placed combo as it appears in Portfolio / bet history (`combos` on
 * `GET /bets` and `GET /bets/positions`). Every leg must win for it to pay.
 */
export interface ComboTicket {
  id: string
  type: 'COMBO'
  status: ComboStatus
  stake: Money
  /** Combined decimal odds the combo was accepted at. */
  combinedOdds: string
  potentialReturn: Money
  /** Settled payout once resolved; null while open (and "0" on a loss). */
  payout: Money | null
  /** Set when the combo's stake came back. */
  refundReason?: RefundReason | null
  refundAmount?: Money | null
  legs: {
    marketId: string
    outcomeId: string
    outcomeLabel: string | null
    /** The leg's captured probability price (0–1). */
    price: string
    status: ComboStatus
    /** Why a VOID leg was voided. */
    voidReason?: RefundReason | null
    market: MarketSummary | null
  }[]
  createdAt: string
  settledAt: string | null
}
