import type {
  Bet,
  BetKind,
  BetKindFilter,
  BetPosition,
} from '../types/bet.types'
import { TERM_TIPS } from './glossary'

/** What each kind of bet is called on screen (slip, history, tabs). */
export const BET_KIND_LABEL: Record<BetKind, string> = {
  HOUSE: 'vs SantiBet',
  EXCHANGE: 'Peer',
  POOL: 'Pool',
  FIXED_ODDS: 'Fixed odds',
  COMBO: 'Combo',
}

/** One line on how each kind pays, for the slip and tooltips. */
export const BET_KIND_HINT: Record<BetKind, string> = {
  HOUSE: TERM_TIPS.house,
  EXCHANGE: TERM_TIPS.peer,
  POOL: "A share of the pool. Odds change until the market closes; if nobody bets against you, your stake comes back.",
  FIXED_ODDS: 'Fixed odds. Your payout is set when you bet.',
  COMBO: 'Several picks in one bet. Every pick must win.',
}

/**
 * A single bet's kind: the API's `betType`, else worked out from older
 * fields (`mode`, then whether it's a pool).
 */
export const betKindOf = (bet: Bet | BetPosition): BetKind => {
  if (bet.betType) return bet.betType
  if (bet.mode === 'HOUSE') return 'HOUSE'
  if (bet.mode === 'EXCHANGE') return 'EXCHANGE'
  const pool = bet.executionModel
    ? bet.executionModel === 'PARIMUTUEL'
    : (bet.estimated ?? false)
  return pool ? 'POOL' : 'FIXED_ODDS'
}

/**
 * Who a game's markets are bet against: SantiBet, other players (Peer), or
 * both. Empty when the API doesn't say, or they take no new bets.
 */
export const opponentKinds = (markets: { betTypes?: BetKind[] }[]): BetKind[] =>
  (['HOUSE', 'EXCHANGE'] as const).filter((kind) =>
    markets.some((m) => m.betTypes?.includes(kind)),
  )

type GameInfo = { category?: string; categorySlug?: string; live?: boolean }

/** Live games and esports are never vs SantiBet, so their cards, pages and
 *  slips leave the vs SantiBet / Peer badge off, as non-sports ones do. */
export const hidesOpponents = (game: GameInfo) =>
  !!game.live ||
  [game.categorySlug, game.category].some((c) => /^esports(-|$)/i.test(c ?? ''))

/** Only takes bets against other players, so it can't go on the bet slip
 *  (singles there are vs SantiBet or a pool, and combos never use Peer). */
export const isPeerOnly = (market: { betTypes?: BetKind[] }) =>
  !!market.betTypes?.length && market.betTypes.every((k) => k === 'EXCHANGE')

/** The Bet History tabs, in order. Exchange bets come from their own lists. */
export type BetKindTab = 'all' | BetKindFilter | 'exchange'

/** `tip`: what the kind means, for the tab's info icon. */
export const BET_KIND_TABS: { value: BetKindTab; label: string; tip?: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'house', label: BET_KIND_LABEL.HOUSE, tip: BET_KIND_HINT.HOUSE },
  { value: 'exchange', label: BET_KIND_LABEL.EXCHANGE, tip: BET_KIND_HINT.EXCHANGE },
  { value: 'combo', label: BET_KIND_LABEL.COMBO, tip: BET_KIND_HINT.COMBO },
  { value: 'pool', label: BET_KIND_LABEL.POOL, tip: BET_KIND_HINT.POOL },
  { value: 'fixed_odds', label: BET_KIND_LABEL.FIXED_ODDS, tip: BET_KIND_HINT.FIXED_ODDS },
]

export const isBetKindTab = (v: string | null): v is BetKindTab =>
  BET_KIND_TABS.some((t) => t.value === v)

/**
 * The lobby's bet-type tabs (`betType` on GET /lobby/events and /lobby/live).
 * Combo isn't here: it's a kind of bet, not something a market offers.
 */
export type LobbyBetTab = 'all' | 'house' | 'exchange' | 'pool' | 'fixed_odds'

export const LOBBY_BET_KIND: Record<Exclude<LobbyBetTab, 'all'>, BetKind> = {
  house: 'HOUSE',
  exchange: 'EXCHANGE',
  pool: 'POOL',
  fixed_odds: 'FIXED_ODDS',
}

export const LOBBY_BET_TABS: { value: LobbyBetTab; label: string; tip?: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'house', label: BET_KIND_LABEL.HOUSE, tip: BET_KIND_HINT.HOUSE },
  { value: 'exchange', label: BET_KIND_LABEL.EXCHANGE, tip: BET_KIND_HINT.EXCHANGE },
  { value: 'pool', label: BET_KIND_LABEL.POOL, tip: BET_KIND_HINT.POOL },
  { value: 'fixed_odds', label: BET_KIND_LABEL.FIXED_ODDS, tip: BET_KIND_HINT.FIXED_ODDS },
]

export const isLobbyBetTab = (v: string | null): v is LobbyBetTab =>
  LOBBY_BET_TABS.some((t) => t.value === v)

/** The `betType` query param for a tab; none for All. */
export const lobbyBetParam = (tab: LobbyBetTab) =>
  tab === 'all' ? undefined : tab

/**
 * Whether a market takes this kind of bet now. The server filters by
 * `betType` too; this keeps the page right until it does (and on a stale
 * page). A market without `betTypes` (older API) can't be judged, so it stays.
 */
export const marketTakesBetTab = (
  market: { betTypes?: BetKind[] },
  tab: LobbyBetTab,
) =>
  tab === 'all' ||
  !market.betTypes ||
  market.betTypes.includes(LOBBY_BET_KIND[tab])

/** Events with at least one matching market, each cut to those markets. */
export const eventsForBetTab = <
  E extends { markets: M[] },
  M extends { betTypes?: BetKind[] },
>(
  events: E[],
  tab: LobbyBetTab,
): E[] =>
  tab === 'all'
    ? events
    : events
        .map((e) => {
          const markets = e.markets.filter((m) => marketTakesBetTab(m, tab))
          return markets.length === e.markets.length ? e : { ...e, markets }
        })
        .filter((e) => e.markets.length > 0)
