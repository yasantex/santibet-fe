/**
 * Tournaments (backend `feat/tournaments`, handoff updated 11 Dec 2026): a
 * free-to-play competition on real SantiBet markets. Players stake free
 * credits on questions, which are live SantiBet markets (most popular first,
 * backend PR #464, 15 Dec 2026); the board ranks net winnings (credits won − staked).
 *
 * Credits are whole numbers. Money (prizes) is kobo, sent as strings.
 * Every list comes back as `{ data: [...] }`.
 */

export type TournamentStatus = 'RUNNING' | 'STOPPED'

export interface ListResponse<T> {
  data: T[]
}

/** `GET /tournaments` item. */
export interface TournamentSummary {
  id: string
  /** Used in URLs. */
  slug: string
  name: string
  description: string | null
  status: TournamentStatus
  players: number
  joined: boolean
  /** Credits; null if not joined. */
  balance: number | null
  startedAt: string | null
  stoppedAt: string | null
}

export type TopUpEvery = 'DAILY' | 'WEEKLY'

export interface TournamentRules {
  startingCredits: number
  /** The minimum stake is always 1. */
  maxStake: number
  /** A pick returns at most stake × this. */
  maxPayoutMultiple: number
  /** A top-up brings the balance up to this… */
  topUpTo: number
  /** …only when it's below this… */
  topUpBelow: number
  /** …at most this often. */
  topUpEvery: TopUpEvery
  /** Settled picks needed to qualify for a weekly prize. */
  weeklyQualifyPicks: number
  /** Settled picks needed to qualify for a final prize. */
  finalQualifyPicks: number
}

export type PrizePeriod = 'WEEKLY' | 'FINAL'

export interface TournamentPrize {
  period: PrizePeriod
  rankFrom: number
  rankTo: number
  kind: 'CASH' | 'BONUS_CREDIT'
  /** Kobo, per player in the band. */
  amountKobo: string
}

export interface TournamentMe {
  joined: boolean
  balance: number | null
  joinedAt: string | null
  /** Set only while the balance is low enough for a top-up. */
  nextTopUpAt: string | null
}

/** `GET /tournaments/:slug` (and the join response). The summary fields
 *  (description, dates) are typed optional in case the page omits them. */
export interface TournamentDetail
  extends Partial<Pick<TournamentSummary, 'id' | 'description' | 'startedAt' | 'stoppedAt'>> {
  slug: string
  name: string
  status: TournamentStatus
  rules: TournamentRules
  prizes: TournamentPrize[]
  players: number
  me: TournamentMe
}

export type QuestionTab = 'open' | 'locked' | 'settled'
export type QuestionStatus = 'OPEN' | 'LOCKED' | 'SETTLED' | 'VOID'
export type PickStatus = 'OPEN' | 'WON' | 'LOST' | 'VOID'

export interface QuestionOutcome {
  id: string
  label: string
  /** Chance 0–1; only while the question is open. */
  price: number | null
  /** Decimal odds; only while open. */
  odds: number | null
}

export interface QuestionPick {
  outcomeId: string
  stake: number
  potentialPayout: number
  status: PickStatus
  /** Credits paid back; null until settled. */
  payout: number | null
}

export interface TournamentQuestion {
  /**
   * Equals `marketId` until someone picks on the market, then becomes the
   * question's own id, so it can change while the player is looking at it.
   * Key, cache and track by `marketId` instead.
   */
  id: string
  /** The stable key. The real market: "Back this with real money" links to it. */
  marketId: string
  /** Already includes the match name, e.g. "Wrexham vs Blackburn: Match Winner". */
  title: string
  status: QuestionStatus
  opensAt: string
  /** For a match in play, only the latest it could run to: don't count down to it. */
  locksAt: string
  /** A match being played. Missing on a backend without live matches. */
  inPlay?: boolean
  /** In play but paused (goal, red card, VAR…): show it, answers off. */
  suspended?: boolean
  /** The market's category, or null. */
  category: { id: string; name: string } | null
  outcomes: QuestionOutcome[]
  myPick: QuestionPick | null
  winningOutcomeId: string | null
}

/** A filter chip on the Open tab. `id: null` is "Other" and can't be filtered. */
export interface QuestionCategoryCount {
  id: string | null
  name: string
  count: number
}

/** `GET /tournaments/:slug/questions?status=&limit=&offset=&categoryId=`. */
export interface QuestionsPage {
  data: TournamentQuestion[]
  total: number
  /** Send back as `offset` for the next page; null when there are no more. */
  nextOffset: number | null
  /** Open tab only; empty on the other two. */
  categories: QuestionCategoryCount[]
}

/** `GET /tournaments/:slug/picks` item. */
export interface TournamentPickRow {
  id: string
  questionId: string
  marketId: string
  questionTitle: string
  outcomeId: string
  outcomeLabel: string
  stake: number
  /** For a match in play, the price once the wait is over. */
  priceAtPick: number
  potentialPayout: number
  status: PickStatus
  payout: number | null
  createdAt: string
  settledAt: string | null
}

export type CreditReason =
  | 'START'
  | 'TOP_UP'
  | 'STAKE'
  | 'PAYOUT'
  | 'VOID_REFUND'
  | 'ADMIN_ADJUST'

/** `GET /tournaments/:slug/credits` item. */
export interface CreditLine {
  id: string
  /** Signed: negative for a stake, positive for anything added. */
  delta: number
  balanceAfter: number
  reason: CreditReason
  note: string | null
  createdAt: string
}

export type BoardPeriod = 'week' | 'overall'

export interface BoardRow {
  rank: number
  handle: string
  /** Credits won − credits staked; negative when they've lost more. */
  netWinnings: number
  picksWon: number
  settledPicks: number
  /** 0–1. */
  winRate: number
  /** Has `qualifyPicks` settled picks, so can win a prize. */
  qualified: boolean
}

/** `GET /tournaments/:slug/leaderboard`. */
export interface TournamentBoard {
  period: BoardPeriod
  /** When this board's period began. */
  from: string | null
  /** Settled picks needed to qualify on this board. */
  qualifyPicks: number
  /** Ranked players, for paging. */
  total: number
  data: BoardRow[]
  /** The player's own row, for pinning. */
  me: BoardRow | null
}

export interface PickPayload {
  outcomeId: string
  stake: number
}

/** `POST …/pick`: the pick, plus the player's credits left after it. */
export interface PickResponse extends Partial<TournamentPickRow> {
  potentialPayout: number
  balance: number
}
