import type { BetKind } from './bet.types'

// ── Raw API shapes (GET /api/market/*) ───────────────────────────────

export type MarketStatus =
  | 'open'
  | 'closed'
  | 'settled'
  | 'paused'
  | 'voided'
  | 'disputed'
  | 'unknown'
export type MarketProvider = 'polymarket' | 'kalshi'

/** How a market prices bets: a pool (no share price, odds float until
 *  close, no cash-out), hedged with a trading partner, or SantiBet's own book. */
export type ExecutionModel = 'PARIMUTUEL' | 'EXECUTION_LINKED' | 'INTERNAL'

export interface ApiOutcome {
  id: string
  label: string
  price: number // probability in [0, 1]
}
//
export interface MarketCardVM {
  id: string
  question: string
  outcomes: OutcomeVM[]
  yesPercent: number
  noPercent: number
  volume: string
  openTime?: string
  closeTime?: string
}

export interface OutcomeVM {
  id: string
  label: string
  percent: number
}

export interface MarketOutcome {
  id: string
  label: string
  price: number
}
export interface RawMarket {
  id: string
  provider: string
  eventId: string
  title: string
  subtitle: string
  status: 'open' | 'closed' | string
  outcomes: MarketOutcome[]
  volume: number
  liquidity?: number
  openTime: string
  closeTime: string
  resolvedOutcomeId?: string | null
}

export interface ApiMarket {
  id: string
  provider: MarketProvider
  eventId: string
  title: string
  subtitle: string
  status: MarketStatus
  outcomes: ApiOutcome[]
  volume: number
  liquidity: number
  openTime: string
  closeTime: string
  resolvedOutcomeId?: string | null
  rules?: string | null
  /** Minimum stake for this market, in kobo (minor units). */
  minStakeMinor?: number | string | null
}

export interface MarketResponse {
  data: RawMarket[]
}

export interface ApiMarketListResponse {
  data: ApiMarket[]
  cursor: string | null
}

export interface ApiEvent {
  id: string
  provider: MarketProvider
  title: string
  category: string
  closeTime: string
  markets: ApiMarket[]
}

export interface ApiEventListResponse {
  data: ApiEvent[]
  cursor: string | null
}

export interface Quote {
  marketId: string
  outcomeId: string
  bid: number
  ask: number
  mid: number
  last: number
  ts: string
}

export interface OrderBookLevel {
  price: number
  size: number
}

export interface OrderBook {
  marketId: string
  outcomeId: string
  bids: OrderBookLevel[]
  asks: OrderBookLevel[]
  ts: string
}

export interface MarketTrade {
  id: string
  marketId: string
  outcomeId: string
  /** 0–1; null on pool markets. */
  price: number | null
  /** Shares; null on pool bets and combo legs. */
  size: number | null
  /** `sell` = a cash-out. */
  side: 'buy' | 'sell'
  /** Naira: the stake, or the cash-out paid. Null on combo legs. */
  amount?: number | null
  /** A leg of a combo (no amount of its own). */
  combo?: boolean
  ts: string
}

// GET /api/lobby/markets/{idOrSlug}/history — OHLC candles + recent trades.
export interface MarketCandle {
  at: string
  open: number
  high: number
  low: number
  close: number
  volume: number
}

export interface MarketHistoryTick {
  outcomeId: string
  side?: 'buy' | 'sell'
  price: number | null
  size: number | null
  /** Kobo, as a string: the stake, or the cash-out paid. */
  amount?: string | null
  combo?: boolean
  at: string
}

export interface MarketHistoryResponse {
  marketId: string
  source: string
  /** What candle values measure: "PROBABILITY" (0..1) or an asset price ("USD"). */
  unit?: string
  /** Price-to-beat for up/down price markets (same unit as the candles). */
  strike?: number | null
  candles: MarketCandle[]
  trades: MarketHistoryTick[]
  // Below: the graph contract (backend response, 23 Dec 2026). Optional, so
  // the chart still works against an API that predates it.
  outcomeId?: string
  /** How the market came to us (IMPORTED, NATIVE…): the old `source` value. */
  marketSource?: string
  book?: HistoryBook
  /** The books this market has a series in. */
  books?: HistoryBook[]
  range?: string | null
  /** Width of each candle. */
  intervalSeconds?: number
  from?: string
  to?: string
  /** This market has a series in this book. */
  available?: boolean
  /** Earliest observation for this outcome and book, whatever the range. */
  historyStartsAt?: string | null
  /** Latest real observation (live tick, sync, feed confirmation or fill). */
  lastUpdatedAt?: string | null
  stale?: boolean
  staleAfterSeconds?: number | null
  /** Feed outages; always empty for now. */
  gaps?: { from: string; to: string }[]
  /** Latest observed price (0..1): append it so the line reaches now. */
  current?: { price: number; at: string } | null
  /** Probabilities (0..1); `change24h` in probability (0.01 = 1 point). */
  stats?: {
    open: number | null
    high: number | null
    low: number | null
    change24h: number | null
  } | null
}

/** Which pricing source a chart series comes from. Never mixed in one series. */
export type HistoryBook = 'reference' | 'exchange' | 'house'

/** GET /lobby/events/:id/history: every outcome's series on one grid. */
export interface EventHistoryResponse {
  eventId: string
  book: HistoryBook
  source: string
  unit: string
  range: string
  intervalSeconds: number
  from: string
  to: string
  series: (Omit<MarketHistoryResponse, 'trades' | 'strike'> & {
    marketId: string
    outcomeId: string
    label?: string
    marketLabel?: string
  })[]
}

/** Candle granularities the history endpoint accepts. */
export type ChartInterval = '1m' | '5m' | '15m' | '1h' | '6h' | '1d'
/** Chart time range shown as tabs. "live" is the most recent 1-minute ticks;
 *  the rest are look-back windows (last hour, 6 hours, day, week, month). */
export type ChartMode = 'live' | '1h' | '6h' | '1d' | '1w' | '1m' | 'all'

/** How chart values should be read: a % chance, or an asset price in USD. */
export type ChartUnit = 'percent' | 'usd'

export interface ChartPoint {
  t: number // epoch ms — used for ordering / the live tail
  time: string // display label (categorical axis)
  value: number
}

export interface MarketChart {
  points: ChartPoint[]
  trades: MarketTrade[]
  unit: ChartUnit
  /** Price-to-beat for up/down price markets, in `unit`. */
  strike: number | null
  /** Where the history comes from: polymarket, kalshi, santibet_exchange, santibet_house or spot. */
  source?: string
  book?: HistoryBook
  /** Books this market has a series in (empty on an older API). */
  books: HistoryBook[]
  /** False: no series in the asked book (the chart hides that option). */
  available: boolean
  stale?: boolean
  lastUpdatedAt?: string | null
  historyStartsAt?: string | null
  /** From the server, in percent / percentage points; null when unavailable. */
  stats?: {
    open: number | null
    high: number | null
    low: number | null
    change24h: number | null
  } | null
}

// ── Normalized UI shapes (what components render) ─────────────────────

export interface UiOutcome {
  id: string
  label: string
  price: number
  cents: number
  percent: number
  /** Best ask (0–1) — what a market buy pays. Lobby feed only. */
  ask?: number | null
  /** Best bid (0–1) — what a sell would get. Lobby feed only. */
  bid?: number | null
  /** The feed flagged this price as out of date. */
  stale?: boolean
  /** Server decimal odds (net of fees/rake). On pool markets this — not
   *  1 / price — is what a win pays per ₦1. Lobby feed only. */
  decimalOdds?: number | null
}

/** A team/competitor on a sports event (API-Sports fixtures). */
export interface EventTeam {
  name: string
  /** Readable short name ("Villa"); a 3-letter code when it equals `abbreviation`. */
  shortName?: string | null
  /** 3-letter code ("AST"). */
  abbreviation?: string | null
  logoUrl?: string | null
  record?: string | null
  side?: 'home' | 'away' | null
}

export interface UiMarket {
  id: string
  eventId: string
  provider: MarketProvider
  title: string
  /** Parent event title (e.g. "Hamburger SV vs 1. FC Köln"). Present when the
   *  market was normalized from an event feed; used to give generic market
   *  titles ("Match Winner") their game/event context on cards. */
  eventTitle?: string
  /** The match, when this market is in its "More Markets" event. */
  parentEventId?: string | null
  /** Football: the event's league, stamped from the event feed. */
  league?: { slug: string; name: string } | null
  /** Parent event's teams (with logos), stamped from the event feed. Absent on
   *  markets fetched on their own — the single-market endpoint omits them. */
  teams?: EventTeam[] | null
  /** A pinned daily question, stamped from the event feed. Only meaningful
   *  inside a category: the home feed shows it as an ordinary card. */
  pinned?: boolean
  subtitle: string
  category: string
  /** Category slug (lower-case). Matches `/category/:slug` routes even when
   *  the display name differs, e.g. "Real Estate" → "real-estate". */
  categorySlug?: string
  status: MarketStatus
  openTime: string
  closeTime: string
  /** Legacy SantiBet stakes plus partner volume in naira: not SantiBet activity alone. */
  volume: number
  /** SantiBet Exchange matched volume, naira. Null: no Exchange; undefined: older API. */
  matchedVolume?: number | null
  matchedVolume24h?: number | null
  /** Partner market's own volume (e.g. USD on Polymarket). */
  externalVolume?: number | null
  externalVolumeCurrency?: string | null
  externalVolumeSource?: string | null
  liquidity: number
  slug?: string
  imageUrl?: string | null
  live?: boolean
  seriesKey?: string | null
  durationSeconds?: number | null
  resolvedOutcomeId?: string | null
  rules?: string | null
  /** Minimum stake for this market, in kobo (minor units). */
  minStakeMinor?: number | null
  /** Lobby feed only; absent on the raw catalogue. */
  executionModel?: ExecutionModel | null
  /** How a new bet can be placed right now. Empty: no new bets. Absent on
   *  older APIs (fall back to the market's books). */
  betTypes?: BetKind[]
  /** v3.5: how the House book prices (SPORTS_FEED_ONLY, AI_DYNAMIC,
   *  POLYMARKET_DYNAMIC); null on legacy markets. */
  pricingPolicy?: string | null
  /** Filled single bets + combo legs. Lobby feed only. */
  tradeCount?: number | null
  /** The event's bets in the Trending window (`sort=most_bets` only). */
  recentBetCount?: number | null
  outcomes: UiOutcome[]
  /** Binary-market convenience accessors (derived from outcomes). */
  yes?: UiOutcome
  no?: UiOutcome
}

export interface UiEvent {
  id: string
  provider: MarketProvider
  title: string
  category: string
  /** Category slug (lower-case), for `/category/:slug` links. */
  categorySlug?: string
  closeTime: string
  slug?: string
  /** A "<match> - More Markets" event: the match it belongs to. */
  parentEventId?: string | null
  imageUrl?: string | null
  live?: boolean
  liveState?: LiveState | null
  /** Football: a live match tracker exists (GET /match-centre/:id). */
  matchCentre?: boolean
  /** Markets in the event. List feeds embed only a few of them, so this can
   *  exceed `markets.length`; the event endpoint returns them all. */
  marketCount?: number
  /** Admin-featured (Events → Featured); always gets a hero chart slide. */
  featured?: boolean
  /** A pinned daily question: listed first in its category, marked "Daily". */
  pinned?: boolean
  /** Where the event comes from: "IMPORTED" for partner markets, otherwise
   *  SantiBet's own (lobby feed only). */
  source?: string
  /** Sports fixtures: the two teams, with logos. */
  teams?: EventTeam[] | null
  /** Bets in the Trending window (`sort=most_bets` only). */
  recentBetCount?: number | null
  markets: UiMarket[]
}

// ── Lobby feed shapes (GET /api/lobby/*) — curated player feed ─────────

export type LobbyStatus =
  | 'OPEN'
  | 'CLOSED'
  | 'PAUSED'
  | 'SETTLED'
  | 'VOIDED'
  | 'DISPUTED'
  | 'UNKNOWN'

export interface LobbyOutcome {
  id: string
  label: string
  sortOrder: number
  price: number
  decimalOdds: number
  impliedPercent: number
  bid: number
  ask: number
  source: 'live' | 'stored' | 'none'
  stale: boolean
  at: string
}

export interface LobbyCategoryRef {
  slug: string
  name: string
  iconUrl: string | null
}

export interface LobbyCategory extends LobbyCategoryRef {
  /** Parent category slug for an admin-created subcategory; null at top level. */
  parentSlug: string | null
  eventCount: number
}

/** In-play state for a live (sports) event. */
export interface LiveState {
  status: string
  period?: string | null
  clock?: string | null
  scores: { competitor: string; score: number }[]
}

export interface LobbyMarket {
  id: string
  slug: string
  title: string
  subtitle: string
  rules: string | null
  status: LobbyStatus
  imageUrl: string | null
  feeBps: number
  volume: string
  /** Kobo, as a string. Null: no Exchange. "0": Exchange, nothing matched. */
  matchedVolume?: string | null
  matchedVolume24h?: string | null
  /** The partner market's own volume, in its own currency. */
  externalVolume?: string | null
  externalVolumeCurrency?: string | null
  externalVolumeSource?: string | null
  liquidity: string
  openTime: string
  closeTime: string
  live?: boolean
  seriesKey?: string | null
  durationSeconds?: number | null
  resolvedOutcomeId: string | null
  /** Minimum stake for this market, in kobo (minor units). */
  minStakeMinor?: number | string | null
  executionModel?: ExecutionModel
  /** How a new bet can be placed right now; empty = no new bets. */
  betTypes?: BetKind[]
  /** v3.5: set on House markets; null on legacy ones. */
  pricingPolicy?: string | null
  /** Filled single bets + combo legs on this market. */
  tradeCount?: number
  outcomes: LobbyOutcome[]
}

export interface LobbyEvent {
  id: string
  slug: string
  title: string
  subtitle: string
  imageUrl: string | null
  source: string
  provider: 'KALSHI' | 'POLYMARKET'
  category: LobbyCategoryRef | null
  closeTime: string
  parentEventId?: string | null
  league?: { slug: string; name: string; country: string | null } | null
  featured: boolean
  /** Daily question pinned to the top of its category (category feeds only). */
  pinned?: boolean
  hot?: boolean // operator-curated hot pick (admin → Events → Hot pick)
  live?: boolean
  liveState?: LiveState | null
  matchCentre?: boolean
  /** Sports fixtures: home/away teams with logos. */
  teams?: EventTeam[] | null
  marketCount: number
  /** `sort=most_bets` only: SantiBet bets in the trending window (default
   *  24h; at most 3 per player count). Totals, never who bet. */
  recentBetCount?: number
  bettorCount?: number
  /** Kobo. */
  recentStakeMinor?: string
  markets: LobbyMarket[]
}

export interface LobbyEventListResponse {
  data: LobbyEvent[]
  cursor: string | null
}

/** GET /api/lobby/search — slim event and market hits, no prices. */
type LobbySearchCategory = Pick<LobbyCategoryRef, 'slug' | 'name'>

export interface LobbySearchEvent {
  id: string
  slug: string
  title: string
  subtitle: string | null
  imageUrl: string | null
  category: LobbySearchCategory | null
}

export interface LobbySearchMarket {
  id: string
  slug: string
  title: string
  eventId: string
  eventTitle: string | null
  imageUrl: string | null
  category: LobbySearchCategory | null
}

export interface LobbySearchResponse {
  events: LobbySearchEvent[]
  markets: LobbySearchMarket[]
}

export interface LobbyHome {
  featured: LobbyEvent[]
  hotPicks?: LobbyEvent[]
  trending: LobbyEvent[]
  closingSoon: LobbyEvent[]
  categories: LobbyCategory[]
}