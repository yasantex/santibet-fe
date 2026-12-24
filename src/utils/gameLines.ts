import { eventMarketLabels } from './marketDisplay'
import {
  btts,
  isSpread,
  isTotal,
  isYesNo,
  mainLine,
  matchShortener,
  MATCH_COLUMN_LABELS,
  moneyline,
  pricedLines,
  spreadPicks,
  spreadValue,
  totalPicks,
  totalValue,
  type MatchPick,
} from './sportsMatches'
import type { UiEvent, UiMarket } from '../types/market.types'
import { volumeText } from './volume'

/** One spread or total ("1.5"), or a group's only set of picks. */
export type GameLine = {
  id: string
  /** The number on the line strip. */
  value: string
  picks: MatchPick[]
}

/** One row of the match page: Match Winner, Spread, Over/Under… */
export type GameLineGroup = {
  key: string
  label: string
  /** SantiBet and reference volume, e.g. "₦12K Vol. · $1.2M reference vol."; null when none. */
  volume: string | null
  lines: GameLine[]
  /** The line shown until the player moves along the strip. */
  mainId: string
  /** Winner and Yes/No picks are tinted by side; lines stay neutral. */
  toned: boolean
}

const volumeOf = (markets: UiMarket[]) => volumeText(markets)

const lineGroup = (
  key: string,
  label: string,
  markets: UiMarket[],
  toPicks: (m: UiMarket) => MatchPick[],
  valueOf: (m: UiMarket) => number,
  main: UiMarket | undefined,
  /** The strip's text for a line; totals show the plain number. */
  format: (n: number) => string = (n) => `${Math.abs(n)}`,
): GameLineGroup => ({
  key,
  label,
  volume: volumeOf(markets),
  lines: markets.map((m) => ({
    id: m.id,
    value: Number.isFinite(valueOf(m)) ? format(valueOf(m)) : '-',
    picks: toPicks(m),
  })),
  mainId: main?.id ?? markets[0].id,
  toned: false,
})

/** What a total counts, when it isn't the match itself: "Games Total: O/U 2.5"
 *  → "Games Total". Plain goals/points totals read "Over/Under". */
const totalLabel = (m: UiMarket, eventTitle: string) => {
  const rest = m.title
    .replace(eventTitle, '')
    .replace(/(over\s*\/\s*under|\bO\/U)\s*(\d+(\.\d+)?)?/i, '')
    .replace(/^[\s:–-]+|[\s:–-]+$/g, '')
  return !rest || /^(goals|points)$/i.test(rest) ? MATCH_COLUMN_LABELS.total : rest
}

/**
 * An event's markets as Polymarket lists a game: one row per question, with
 * every spread (and every total) folded into one row with a line strip.
 * Anything else keeps its own row.
 */
export const buildGameLines = (
  event: Pick<UiEvent, 'title' | 'teams'>,
  markets: UiMarket[],
): GameLineGroup[] => {
  const groups: GameLineGroup[] = []
  const used = new Set<string>()
  const add = (group: GameLineGroup) => {
    groups.push(group)
    group.lines.forEach((l) => l.picks.forEach((p) => used.add(p.market.id)))
  }
  const single = (key: string, label: string, picks: MatchPick[], toned = true) =>
    add({
      key,
      label,
      volume: volumeOf([...new Set(picks.map((p) => p.market))]),
      lines: [{ id: key, value: '', picks }],
      mainId: key,
      toned,
    })

  const isMatch =
    (event.teams?.length ?? 0) >= 2 || /\bvs?\.?\s/i.test(event.title)
  if (isMatch) {
    const winner = moneyline(markets, event.title)
    if (winner?.length) single('winner', MATCH_COLUMN_LABELS.moneyline, winner)

    const spreads = markets.filter(isSpread)
    if (spreads.length) {
      // Strip order: from the home team giving the most to it getting the most.
      const homeLine = (m: UiMarket) => {
        const n = spreadValue(m)
        return spreadPicks(m)[0].outcome.id === m.outcomes[0].id ? n : -n
      }
      add(
        lineGroup(
          'spread',
          MATCH_COLUMN_LABELS.spread,
          [...spreads].sort((a, b) => homeLine(a) - homeLine(b)),
          spreadPicks,
          // Signed from the home team's side ("−1.5", "+1.5"): unsigned, a
          // team giving 1.5 and getting 1.5 would both read "1.5".
          homeLine,
          mainLine(pricedLines(spreads, markets)) ?? mainLine(spreads),
          (n) => (n > 0 ? `+${n}` : n < 0 ? `−${Math.abs(n)}` : '0'),
        ),
      )
    }

    const totals = new Map<string, UiMarket[]>()
    markets.filter(isTotal).forEach((m) => {
      const label = totalLabel(m, event.title)
      totals.set(label, [...(totals.get(label) ?? []), m])
    })
    totals.forEach((ms, label) =>
      add(
        lineGroup(
          `total:${label}`,
          label,
          [...ms].sort((a, b) => totalValue(a) - totalValue(b)),
          totalPicks,
          totalValue,
          mainLine(pricedLines(ms, markets)) ?? mainLine(ms),
        ),
      ),
    )

    const both = btts(markets.filter((m) => !used.has(m.id)))
    if (both) single('btts', MATCH_COLUMN_LABELS.btts, both)
  }

  // The rest, open ones first. A list of Yes/No markets ("Will Arsenal win
  // the league?", …) goes by its short names.
  const rest = markets.filter((m) => !used.has(m.id) && m.outcomes.length)
  const labels =
    rest.length > 1 && rest.every(isYesNo) ? eventMarketLabels(rest) : null
  ;[
    ...rest.filter((m) => m.status === 'open'),
    ...rest.filter((m) => m.status !== 'open'),
  ].forEach((m) =>
    single(
      m.id,
      labels?.get(m.id) || m.title,
      m.outcomes.map((outcome) => ({ market: m, outcome, label: outcome.label })),
    ),
  )

  // Team names on the buttons become codes ("GAL", "GAL -1.5").
  if (isMatch) {
    const shorten = matchShortener(
      event.title,
      event.teams ?? [],
      groups.flatMap((g) => g.lines.flatMap((l) => l.picks.map((p) => p.label))),
    )
    groups.forEach((g) =>
      g.lines.forEach((l) =>
        l.picks.forEach((p) => {
          p.fullLabel = p.label
          p.label = shorten(p.label)
        }),
      ),
    )
  }
  return groups
}

/** The market an event's page opens on: its first row's, still open if any is. */
export const leadMarket = (
  event: Pick<UiEvent, 'title' | 'teams'>,
  markets: UiMarket[],
): UiMarket | undefined => {
  const mains = buildGameLines(event, markets).flatMap(
    (g) => g.lines.find((l) => l.id === g.mainId)?.picks.map((p) => p.market) ?? [],
  )
  return mains.find((m) => m.status === 'open') ?? mains[0] ?? markets[0]
}
