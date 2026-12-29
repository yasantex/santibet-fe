import { isChampionsLeagueWeek, leagueName, TOP_LEAGUES } from './footballLeagues'
import { groupedChoices, YES_LABELS } from './marketDisplay'
import { shortOutcomeLabel, teamsFromTitle } from './teamNames'
import { hidesOpponents, opponentKinds } from './betKind'
import type { BetKind } from '../types/bet.types'
import type { EventTeam, UiMarket, UiOutcome } from '../types/market.types'
import { volumeText } from './volume'

export type MatchColumn = 'moneyline' | 'spread' | 'total' | 'btts'

export const MATCH_COLUMN_LABELS: Record<MatchColumn, string> = {
  moneyline: 'Match Winner',
  // Nigerian bookmaker term for a spread.
  spread: 'Handicap',
  total: 'Over/Under',
  btts: 'Both teams to score',
}

/** One button in a match row: which market/outcome it bets, and its text. */
export type MatchPick = {
  market: UiMarket
  outcome: UiOutcome
  label: string
  /** Unshortened label, for the button's tooltip. */
  fullLabel?: string
}

export type SportsMatch = {
  key: string
  /** Event to open for every market (the main match, not "More Markets"). */
  eventId: string
  title: string
  teams: string[]
  /** The event's team records (with logos), when the feed provides them. */
  teamInfo: EventTeam[]
  league: string
  kickoff: number
  live: boolean
  /** SantiBet and external volume, e.g. "₦12K Vol. · ₦1.2M Ex Vol."; null when none. */
  volume: string | null
  /** vs SantiBet, Peer or both, across its markets; empty when live or esports. */
  opponents: BetKind[]
  cells: Partial<Record<MatchColumn, MatchPick[]>>
  /** Picks for a match with no moneyline: its main market's outcomes. */
  fallback?: MatchPick[]
  /** The market a card's question/buttons belong to. */
  lead: UiMarket
}

const MORE_MARKETS = / - More Markets$/i
const baseTitle = (m: UiMarket) =>
  (m.eventTitle || m.title).replace(MORE_MARKETS, '').trim()

const time = (iso?: string | null) => new Date(iso ?? '').getTime() || 0

/** Earliest close time among a match's markets; 0 when none has one
 *  (season-long futures like "Team Win Totals" ship `closeTime: null`). */
export const kickoffOf = (ms: UiMarket[]) => {
  const times = ms.map((m) => time(m.closeTime)).filter(Boolean)
  return times.length ? Math.min(...times) : 0
}

/** Whether a match has a usable kickoff time to show or group by. */
export const hasKickoff = (m: Pick<SportsMatch, 'kickoff'>) =>
  Number.isFinite(m.kickoff) && m.kickoff > 0

/** The line closest to a coin flip — the "main" spread or total. Lines still
 *  open come first. */
export const mainLine = (markets: UiMarket[]): UiMarket | undefined =>
  [...markets].sort(
    (a, b) =>
      Number(b.status === 'open') - Number(a.status === 'open') ||
      Math.abs((a.outcomes[0]?.price ?? 0) - 0.5) -
      Math.abs((b.outcomes[0]?.price ?? 0) - 0.5),
  )[0]

// A line counts as priced with this share of its match's deepest market, or
// this much in naira (a big match's winner market dwarfs its good lines).
const MIN_LIQUIDITY_SHARE = 0.05
const MIN_LIQUIDITY = 1_000_000

/**
 * Lines with real money behind them. One nobody trades sits near 50% whatever
 * the match ("Over 8.5 goals: 49%"), so it would pass for the main line.
 */
export const pricedLines = (lines: UiMarket[], matchMarkets: UiMarket[]) => {
  const deepest = Math.max(0, ...matchMarkets.map((m) => m.liquidity || 0))
  const enough = Math.min(deepest * MIN_LIQUIDITY_SHARE, MIN_LIQUIDITY)
  return lines.filter((m) => (m.liquidity || 0) >= enough)
}

const formatLine = (n: number) => (n > 0 ? `+${n}` : `${n}`)

export const isYesNo = (m: UiMarket) =>
  m.outcomes.length === 2 &&
  m.outcomes.some((o) => YES_LABELS.includes(o.label.trim().toLowerCase()))

/**
 * A match's winner market: API-Sports' "Match Winner" (Home / Draw / Away),
 * or a Polymarket game market titled like the match ("Hawks vs. Wizards")
 * whose outcomes are the teams.
 */
export const matchWinnerMarket = (markets: UiMarket[], title: string) =>
  markets.find(
    (m) =>
      m.outcomes.length >= 2 &&
      !isYesNo(m) &&
      (/match winner|moneyline|1x2|full time result/i.test(m.title) ||
        m.title.trim().toLowerCase() === title.trim().toLowerCase()),
  )

/** One result of a match as its own Yes/No market (Polymarket): "Will A win
 *  on …?", "Will A vs. B end in a draw?". */
export const isResultMarket = (m: { title: string }) =>
  /^will .+ win\b/i.test(m.title) || /\bend in a draw\b/i.test(m.title)

export const moneyline = (
  markets: UiMarket[],
  title: string,
): MatchPick[] | undefined => {
  const winner = matchWinnerMarket(markets, title)
  if (winner)
    return winner.outcomes.map((outcome) => ({
      market: winner,
      outcome,
      label: outcome.label,
    }))
  // Polymarket: "Will A win?", "draw?", "Will B win?" as Yes/No markets.
  const binaries = markets.filter(isResultMarket)
  return groupedChoices(binaries) ?? undefined
}

export const isSpread = (m: UiMarket) =>
  /^spread\b/i.test(m.title) && m.outcomes.length === 2

/** "Spread: Newcastle United Jets (-1.5)" → -1.5, which the first outcome takes. */
export const spreadValue = (m: UiMarket) =>
  Number(m.title.match(/\(([-+]?\d+(?:\.\d+)?)\)/)?.[1])

/** A spread's two sides with their lines, home team first when it's known
 *  (the feed lists whichever team gives the goals first). */
export const spreadPicks = (line: UiMarket): MatchPick[] => {
  const n = spreadValue(line)
  // Outcomes can use a shorter name than the team record ("Cowboys", not
  // "Dallas Cowboys"); then the title's first team leads.
  const labels = line.outcomes.map((o) => o.label.toLowerCase())
  const home = [
    line.teams?.find((t) => t.side === 'home')?.name,
    teamsFromTitle(line.eventTitle ?? '')[0],
  ].find((name) => !!name && labels.includes(name.toLowerCase()))
  const isHome = (p: MatchPick) =>
    p.outcome.label.toLowerCase() === home?.toLowerCase()
  return line.outcomes
    .map((outcome, i) => ({
      market: line,
      outcome,
      label: Number.isFinite(n)
        ? `${outcome.label} ${formatLine(i === 0 ? n : -n)}`
        : outcome.label,
    }))
    .sort((a, b) => Number(isHome(b)) - Number(isHome(a)))
}

/** Shortens team names on a match's buttons to codes. Uses the feed's team
 *  records when the outcomes go by those names, else the title's. */
export const matchShortener = (
  title: string,
  teamInfo: EventTeam[],
  labels: string[],
) => {
  const known =
    teamInfo.length >= 2 &&
    labels.some((l) => teamInfo.some((t) => l.startsWith(t.name)))
  return known
    ? shortOutcomeLabel(
        teamInfo.map((t) => t.name),
        teamInfo.map((t) => t.shortName),
      )
    : shortOutcomeLabel(teamsFromTitle(title))
}

const spread = (markets: UiMarket[]): MatchPick[] | undefined => {
  const line = mainLine(pricedLines(markets.filter(isSpread), markets))
  return line && spreadPicks(line)
}

export const isTotal = (m: UiMarket) =>
  /over\s*\/\s*under|\bO\/U\b|\btotal\b/i.test(m.title) &&
  m.outcomes.some((o) => /^over\b/i.test(o.label))

/** "Over/Under 2.5 Goals", "A vs. B: O/U 2.5" → 2.5. */
export const totalValue = (m: UiMarket) =>
  Number(
    m.title.match(/(?:over\s*\/\s*under|\bO\/U)\s*(\d+(?:\.\d+)?)/i)?.[1] ??
      m.outcomes[0]?.label.match(/\d+(?:\.\d+)?/)?.[0],
  )

/** "O 2.5" / "U 2.5". Some feeds leave the number off the outcome ("Over"). */
export const totalPicks = (line: UiMarket): MatchPick[] => {
  const n = totalValue(line)
  return line.outcomes.map((outcome) => {
    const label = outcome.label
      .replace(/^over\b/i, 'O')
      .replace(/^under\b/i, 'U')
    return {
      market: line,
      outcome,
      label: /\d/.test(label) || !Number.isFinite(n) ? label : `${label} ${n}`,
    }
  })
}

const total = (markets: UiMarket[]): MatchPick[] | undefined => {
  const line = mainLine(pricedLines(markets.filter(isTotal), markets))
  return line && totalPicks(line)
}

export const btts = (markets: UiMarket[]): MatchPick[] | undefined => {
  const m = markets.find((x) => /both teams to score/i.test(x.title))
  if (!m) return undefined
  // Yes first, then No.
  return [...m.outcomes]
    .sort(
      (a, b) =>
        Number(YES_LABELS.includes(b.label.toLowerCase())) -
        Number(YES_LABELS.includes(a.label.toLowerCase())),
    )
    .map((outcome) => ({ market: m, outcome, label: outcome.label }))
}

/**
 * Sports markets → one row per match. Markets join their match by event
 * title, so a "<match> - More Markets" event (spreads, totals) lands on the
 * same row as the match itself.
 */
export const buildSportsMatches = (markets: UiMarket[]): SportsMatch[] => {
  const groups = new Map<string, UiMarket[]>()
  for (const m of markets) {
    const key = baseTitle(m).toLowerCase()
    groups.set(key, [...(groups.get(key) ?? []), m])
  }
  return [...groups.entries()].map(([key, ms]) => {
    const main = ms.find((m) => !MORE_MARKETS.test(m.eventTitle ?? '')) ?? ms[0]
    const title = baseTitle(main)
    const cells: SportsMatch['cells'] = {
      moneyline: moneyline(ms, title),
      spread: spread(ms),
      total: total(ms),
      btts: btts(ms),
    }
    // Nothing recognisable (e.g. a one-off prop): the card still offers the
    // main market's outcomes.
    const picked = new Set(
      Object.values(cells).flatMap((p) => p?.map((x) => x.market.id) ?? []),
    )
    // Prefer one still open: a live match's earlier props ("Goal between
    // 15'–30'?") close as the game goes on.
    const spare = ms.filter((m) => !picked.has(m.id) && m.outcomes.length >= 2)
    const lead = spare.find((m) => m.status === 'open') ?? spare[0]
    const fallback: MatchPick[] | undefined =
      !cells.moneyline && lead
        ? lead.outcomes.slice(0, 3).map((outcome) => ({
            market: lead,
            outcome,
            label: outcome.label,
          }))
        : undefined
    // Prefer the feed's teams (home first) over parsing "A vs B" from the title.
    const teamInfo = [...(ms.find((m) => m.teams?.length)?.teams ?? [])].sort(
      (a, b) => Number(b.side === 'home') - Number(a.side === 'home'),
    )
    const teams =
      teamInfo.length >= 2 ? teamInfo.map((t) => t.name) : teamsFromTitle(title)
    // Team names on the buttons become codes ("GAL", "GAL -1.5").
    const shorten = matchShortener(
      title,
      teamInfo,
      [...Object.values(cells), fallback].flatMap((p) => p?.map((x) => x.label) ?? []),
    )
    for (const picks of [...Object.values(cells), fallback]) {
      picks?.forEach((pick) => {
        pick.fullLabel = pick.label
        pick.label = shorten(pick.label)
      })
    }
    return {
      key,
      eventId: main.eventId || main.id,
      title,
      teams,
      teamInfo,
      league: leagueName(main),
      kickoff: kickoffOf(ms),
      live: ms.some((m) => m.live),
      volume: volumeText(ms),
      opponents: ms.some(hidesOpponents) ? [] : opponentKinds(ms),
      cells,
      fallback,
      lead: ms.find((m) => cells.moneyline?.[0]?.market.id === m.id) ?? lead ?? main,
    }
  })
}

/** Columns to show: the market types the most matches have (a column only
 *  one prop-heavy match fills shouldn't push out a common one). */
export const matchColumns = (matches: SportsMatch[], max = 3): MatchColumn[] => {
  const order = ['moneyline', 'spread', 'total', 'btts'] as const
  const count = (c: MatchColumn) =>
    matches.filter((m) => m.cells[c]?.length).length
  return order
    .filter((c) => count(c) > 0)
    .sort((a, b) => count(b) - count(a) || order.indexOf(a) - order.indexOf(b))
    .slice(0, max)
    .sort((a, b) => order.indexOf(a) - order.indexOf(b))
}

const dayKey = (ms: number) => new Date(ms).toDateString()

/** Top leagues first, in their listed order; the rest after. */
const leagueRank = (m: SportsMatch) => {
  const i = TOP_LEAGUES.findIndex((l) => l.name === m.league)
  return i < 0 ? TOP_LEAGUES.length : i
}

/** This week's Champions League games, which lead the Football list. */
export const championsLeagueWeek = (matches: SportsMatch[]) =>
  matches
    .filter((m) => isChampionsLeagueWeek(m.lead))
    .sort((a, b) => Number(b.live) - Number(a.live) || a.kickoff - b.kickoff)

/** Matches grouped under a date heading, live games first. Within a day the
 *  top leagues lead, then by kickoff;
 *  anything without a kickoff time goes last under "Date to be confirmed". */
export const groupMatchesByDay = (matches: SportsMatch[]) => {
  const rank = (m: SportsMatch) => (m.live ? 0 : hasKickoff(m) ? 1 : 2)
  const sorted = [...matches].sort(
    (a, b) =>
      rank(a) - rank(b) ||
      (a.live || !hasKickoff(a) || !hasKickoff(b) || dayKey(a.kickoff) === dayKey(b.kickoff)
        ? leagueRank(a) - leagueRank(b)
        : 0) ||
      (hasKickoff(a) && hasKickoff(b) ? a.kickoff - b.kickoff : 0),
  )
  const days = new Map<string, { label: string; matches: SportsMatch[] }>()
  for (const m of sorted) {
    const dated = hasKickoff(m)
    const key = m.live ? 'live' : dated ? dayKey(m.kickoff) : 'tbc'
    const label = m.live
      ? 'Live now'
      : !dated
        ? 'Date to be confirmed'
        : new Intl.DateTimeFormat('en-US', {
          weekday: 'short',
          month: 'long',
          day: 'numeric',
        }).format(m.kickoff)
    if (!days.has(key)) days.set(key, { label, matches: [] })
    days.get(key)!.matches.push(m)
  }
  return [...days.values()]
}
