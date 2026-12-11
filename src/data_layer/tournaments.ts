import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type {
  EnterTournamentPayload,
  TournamentBoard,
  TournamentBoardPeriod,
  TournamentBoardRow,
  TournamentDay,
  TournamentEntry,
} from '../types/tournament.types'

/*
 * MOCK DATA. The tournament API doesn't exist yet: every hook below answers
 * from local sample data after a short delay, so the screens behave like the
 * real thing (loading states, refetch after entering). When the backend
 * ships, replace each queryFn/mutationFn with an `apiClient` call and delete
 * the mock section; the hooks' names and return types can stay.
 */

/** Points for a right call: longer odds earn more. 2.10 → 210 pts. */
export const pointsForOdds = (odds: number) => Math.round(odds * 100)

// ---------------------------------------------------------------- mock data

const MOCK_DELAY_MS = 400
const wait = <T>(value: T) =>
  new Promise<T>((resolve) => setTimeout(() => resolve(value), MOCK_DELAY_MS))

const dayKey = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

const daysAgo = (n: number) => {
  const d = new Date()
  d.setDate(d.getDate() - n)
  return d
}

/** Today's entries close at 8 PM local (or in 3 hours, if that's passed). */
const todayClose = () => {
  const close = new Date()
  close.setHours(20, 0, 0, 0)
  if (close.getTime() <= Date.now()) return new Date(Date.now() + 3 * 3600_000)
  return close
}

/** Monday 00:00 of next week. */
const nextMonday = () => {
  const d = new Date()
  d.setHours(0, 0, 0, 0)
  d.setDate(d.getDate() + (((8 - d.getDay()) % 7) || 7))
  return d
}

// The player's entry for today, kept across reloads in this browser only.
const ENTRY_STORAGE_KEY = 'sb_mock_tournament_entry'

const readStoredEntry = (dayId: string): TournamentEntry | null => {
  try {
    const raw = localStorage.getItem(ENTRY_STORAGE_KEY)
    if (!raw) return null
    const saved = JSON.parse(raw) as { dayId: string; entry: TournamentEntry }
    return saved.dayId === dayId ? saved.entry : null
  } catch {
    return null
  }
}

const storeEntry = (dayId: string, entry: TournamentEntry) => {
  try {
    localStorage.setItem(ENTRY_STORAGE_KEY, JSON.stringify({ dayId, entry }))
  } catch {
    // Storage blocked: the entry lasts until reload.
  }
}

let sessionEntry: { dayId: string; entry: TournamentEntry } | null = null

const mockToday = (): TournamentDay => {
  const id = `day-${dayKey(new Date())}`
  const myEntry =
    (sessionEntry?.dayId === id ? sessionEntry.entry : null) ?? readStoredEntry(id)
  return {
    id,
    date: dayKey(new Date()),
    question: 'Arsenal vs Chelsea: who wins?',
    subtitle: 'Premier League · Full time result',
    category: 'Football',
    status: 'OPEN',
    closesAt: todayClose().toISOString(),
    outcomes: [
      { id: 'home', label: 'Arsenal', odds: 2.1 },
      { id: 'draw', label: 'Draw', odds: 3.4 },
      { id: 'away', label: 'Chelsea', odds: 3.25 },
    ],
    winningOutcomeId: null,
    players: 2847 + (myEntry ? 1 : 0),
    minStake: '10000',
    maxStake: '500000',
    myEntry,
  }
}

const settledDay = (
  n: number,
  question: string,
  subtitle: string,
  category: string,
  outcomes: TournamentDay['outcomes'],
  winningOutcomeId: string,
  players: number,
  myPick: { outcomeId: string; stake: string } | null,
): TournamentDay => {
  const date = daysAgo(n)
  const close = new Date(date)
  close.setHours(20, 0, 0, 0)
  const picked = myPick && outcomes.find((o) => o.id === myPick.outcomeId)
  return {
    id: `day-${dayKey(date)}`,
    date: dayKey(date),
    question,
    subtitle,
    category,
    status: 'SETTLED',
    closesAt: close.toISOString(),
    outcomes,
    winningOutcomeId,
    players,
    minStake: '10000',
    maxStake: '500000',
    myEntry: picked
      ? {
          outcomeId: picked.id,
          stake: myPick.stake,
          odds: picked.odds,
          pointsIfRight: pointsForOdds(picked.odds),
          pointsEarned:
            picked.id === winningOutcomeId ? pointsForOdds(picked.odds) : 0,
          placedAt: close.toISOString(),
        }
      : null,
  }
}

const mockHistory = (): TournamentDay[] => [
  settledDay(
    1,
    'Will Bitcoin close above $100,000 today?',
    'Crypto · Closes at midnight UTC',
    'Crypto',
    [
      { id: 'yes', label: 'Yes', odds: 1.75 },
      { id: 'no', label: 'No', odds: 2.05 },
    ],
    'yes',
    2611,
    { outcomeId: 'yes', stake: '50000' },
  ),
  settledDay(
    2,
    'Real Madrid vs Barcelona: who wins?',
    'La Liga · Full time result',
    'Football',
    [
      { id: 'home', label: 'Real Madrid', odds: 2.4 },
      { id: 'draw', label: 'Draw', odds: 3.6 },
      { id: 'away', label: 'Barcelona', odds: 2.7 },
    ],
    'draw',
    3104,
    { outcomeId: 'home', stake: '100000' },
  ),
  settledDay(
    3,
    'Lakers vs Celtics: who wins?',
    'NBA · Including overtime',
    'Basketball',
    [
      { id: 'home', label: 'Lakers', odds: 2.25 },
      { id: 'away', label: 'Celtics', odds: 1.65 },
    ],
    'home',
    1982,
    { outcomeId: 'home', stake: '20000' },
  ),
  settledDay(
    4,
    'Super Eagles vs Ghana: over 2.5 goals?',
    'International friendly · Full time',
    'Football',
    [
      { id: 'over', label: 'Over 2.5', odds: 2.3 },
      { id: 'under', label: 'Under 2.5', odds: 1.6 },
    ],
    'under',
    2240,
    null,
  ),
  settledDay(
    5,
    'Man City vs Liverpool: who wins?',
    'Premier League · Full time result',
    'Football',
    [
      { id: 'home', label: 'Man City', odds: 1.95 },
      { id: 'draw', label: 'Draw', odds: 3.7 },
      { id: 'away', label: 'Liverpool', odds: 3.6 },
    ],
    'home',
    2958,
    { outcomeId: 'home', stake: '50000' },
  ),
]

const HANDLES = [
  'naija_oracle', 'tolu_picks', 'lagosline', 'kingsley_k', 'bigbola',
  'emeka.wins', 'sharpshooter', 'ada_bets', 'oluwaseun9', 'the_tipster',
  'ibadan_boy', 'chioma_xo', 'jollofjack', 'danfo_dan', 'kano_king',
  'yemi_ace', 'abuja_ace', 'mr_odds', 'funke.f', 'swiftkay',
  'zainab_z', 'portharcourt', 'tunde_tips', 'blessing_b', 'okafor_o',
  'segun_s', 'amaka_m', 'lekki_lad', 'femi_f', 'goal_getter',
]

const ME_HANDLE = 'you'

const boardRows = (period: TournamentBoardPeriod): TournamentBoardRow[] => {
  const scale = period === 'weekly' ? 1 : 6.2
  return HANDLES.map((handle, i) => {
    const played = period === 'weekly' ? 6 - (i % 3 === 0 ? 1 : 0) : 40 - (i % 9)
    const correct = Math.max(1, Math.round(played * (0.82 - i * 0.017)))
    return {
      rank: i + 1,
      handle,
      points: Math.round((1460 - i * 41 - (i % 4) * 7) * scale),
      correct,
      played,
      streak: Math.max(0, 5 - Math.floor(i / 3) - (i % 2)),
    }
  })
}

const mockBoard = (period: TournamentBoardPeriod): TournamentBoard => {
  const rows = boardRows(period)
  // The signed-in player sits mid-table, between the 13th and 14th rows.
  const meRank = 14
  const above = rows[meRank - 2]
  const me: TournamentBoardRow = {
    rank: meRank,
    handle: ME_HANDLE,
    points: above.points - 12,
    correct: period === 'weekly' ? 3 : 24,
    played: period === 'weekly' ? 4 : 37,
    streak: 1,
  }
  return {
    period,
    rows: rows.map((r) => (r.rank >= meRank ? { ...r, rank: r.rank + 1 } : r)),
    total: period === 'weekly' ? 4126 : 18934,
    me,
    resetsAt: period === 'weekly' ? nextMonday().toISOString() : null,
    prizes:
      period === 'weekly'
        ? [
            { fromRank: 1, toRank: 1, amount: '10000000' },
            { fromRank: 2, toRank: 2, amount: '5000000' },
            { fromRank: 3, toRank: 3, amount: '2500000' },
            { fromRank: 4, toRank: 10, amount: '500000' },
          ]
        : [],
  }
}

// -------------------------------------------------------------------- hooks

/** Today's tournament market and the player's entry. */
export const useTournamentToday = () =>
  useQuery({
    queryKey: ['tournament', 'today'],
    queryFn: () => wait(mockToday()),
  })

/** Recent settled days, newest first. */
export const useTournamentHistory = () =>
  useQuery({
    queryKey: ['tournament', 'history'],
    queryFn: () => wait(mockHistory()),
  })

/** The points leaderboard. */
export const useTournamentBoard = (period: TournamentBoardPeriod) =>
  useQuery({
    queryKey: ['tournament', 'board', period],
    queryFn: () => wait(mockBoard(period)),
  })

/** Places today's entry: one bet per player per day. */
export const useEnterTournament = () => {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (payload: EnterTournamentPayload) => {
      const day = mockToday()
      if (day.id !== payload.dayId) throw new Error('This tournament has closed.')
      if (day.myEntry) throw new Error('You’ve already entered today.')
      const outcome = day.outcomes.find((o) => o.id === payload.outcomeId)
      if (!outcome) throw new Error('Pick an outcome.')
      const entry: TournamentEntry = {
        outcomeId: outcome.id,
        stake: payload.stake,
        odds: outcome.odds,
        pointsIfRight: pointsForOdds(outcome.odds),
        pointsEarned: null,
        placedAt: new Date().toISOString(),
      }
      sessionEntry = { dayId: day.id, entry }
      storeEntry(day.id, entry)
      return wait(entry)
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['tournament'] })
    },
  })
}
