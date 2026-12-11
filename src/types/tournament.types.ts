/**
 * Daily Tournament: one market a day that every player can bet on. A right
 * call earns points (more for longer odds) and points rank the leaderboard.
 *
 * Shapes are a frontend proposal until the backend API exists. Money is kobo
 * strings, like the rest of the API.
 */

export type TournamentDayStatus = 'OPEN' | 'CLOSED' | 'SETTLED'

export interface TournamentOutcome {
  id: string
  label: string
  /** Decimal odds, e.g. 2.1. */
  odds: number
}

export interface TournamentEntry {
  outcomeId: string
  /** Kobo. */
  stake: string
  /** The odds the entry was placed at. */
  odds: number
  /** Points if this outcome wins. */
  pointsIfRight: number
  /** Set once the day settles: points earned (0 if wrong). */
  pointsEarned: number | null
  placedAt: string
}

export interface TournamentDay {
  id: string
  /** The tournament day, YYYY-MM-DD. */
  date: string
  question: string
  /** Short context line, e.g. "Premier League · Sat 8:00 PM". */
  subtitle: string
  category: string
  status: TournamentDayStatus
  /** Entries close at this time. */
  closesAt: string
  outcomes: TournamentOutcome[]
  /** Set when SETTLED. */
  winningOutcomeId: string | null
  players: number
  /** Kobo. */
  minStake: string
  /** Kobo. */
  maxStake: string
  /** The signed-in player's entry, if any. */
  myEntry: TournamentEntry | null
}

export type TournamentBoardPeriod = 'weekly' | 'all_time'

export interface TournamentBoardRow {
  rank: number
  handle: string
  points: number
  /** Days called right. */
  correct: number
  /** Days entered. */
  played: number
  /** Consecutive right calls up to today. */
  streak: number
}

export interface TournamentPrize {
  fromRank: number
  toRank: number
  /** Kobo, per player in the range. */
  amount: string
}

export interface TournamentBoard {
  period: TournamentBoardPeriod
  rows: TournamentBoardRow[]
  total: number
  /** The signed-in player's row; null if they haven't entered. */
  me: TournamentBoardRow | null
  /** When the weekly board resets (null for all-time). */
  resetsAt: string | null
  /** Weekly prizes (empty for all-time). */
  prizes: TournamentPrize[]
}

export interface EnterTournamentPayload {
  dayId: string
  outcomeId: string
  /** Kobo. */
  stake: string
}
