import { findTeam } from './marketDisplay'
import type { ChartPoint, EventTeam } from '../types/market.types'

/**
 * Helpers for the multi-outcome chance chart (match Home / Draw / Away and
 * other multi-choice events). Pure functions, so they're easy to reason
 * about and test.
 */

/** Line styles, by series: solid, dashed, dotted, dash-dot. Tells lines apart without colour. */
export const LINE_DASH: (string | undefined)[] = [undefined, '7 4', '2 4', '10 4 2 4']

const NICE_STEPS = [1, 2, 2.5, 5, 10, 20, 25]

/**
 * Y scale zoomed to the visible values, with room above and below, on round
 * steps, never outside 0–100%. Every visible point (high and low included)
 * stays on the chart.
 */
export const chanceScale = (values: number[]) => {
  const finite = values.filter(Number.isFinite)
  if (!finite.length) return { lo: 0, hi: 100, ticks: [0, 25, 50, 75, 100] }
  const min = Math.min(...finite)
  const max = Math.max(...finite)
  // At least 6 points of range, so a flat market doesn't fill the chart with noise.
  const pad = Math.max((max - min) * 0.15, 3)
  const rawLo = Math.max(0, min - pad)
  const rawHi = Math.min(100, max + pad)
  const step = NICE_STEPS.find((s) => (rawHi - rawLo) / s <= 5) ?? 25
  const lo = Math.max(0, Math.floor(rawLo / step) * step)
  const hi = Math.min(100, Math.ceil(rawHi / step) * step)
  const ticks: number[] = []
  for (let t = lo; t <= hi + 1e-9; t += step) ticks.push(Math.round(t * 100) / 100)
  return { lo, hi: hi > lo ? hi : lo + step, ticks }
}

/**
 * Spread label centres (pixels, top = 0) so none overlap: in value order,
 * each at least `gap` below the one above, then pushed back up from the
 * bottom edge. Returns positions in the input order.
 */
export const spreadLabels = (ys: number[], gap: number, top: number, bottom: number) => {
  const order = ys.map((y, i) => ({ y, i })).sort((a, b) => a.y - b.y)
  const placed: number[] = []
  order.forEach(({ y }, k) => {
    placed[k] = k === 0 ? Math.max(y, top) : Math.max(y, placed[k - 1] + gap)
  })
  for (let k = placed.length - 1; k >= 0; k--) {
    const max = k === placed.length - 1 ? bottom : placed[k + 1] - gap
    if (placed[k] > max) placed[k] = max
  }
  const out: number[] = []
  order.forEach(({ i }, k) => (out[i] = placed[k]))
  return out
}

export interface OutcomeStats {
  /** First stored observation. */
  open: number
  openAt: number
  high: number
  low: number
  /** Percentage points since 24 hours ago; null when history doesn't reach back that far. */
  change24h: number | null
}

const DAY_MS = 24 * 60 * 60 * 1000

/**
 * Opening, high/low and 24-hour movement from real observations, with the
 * current chance as the latest value. Null when there is no history at all:
 * the figures are then "unavailable", never made up.
 */
export const outcomeStats = (points: ChartPoint[], current: number | null, now: number): OutcomeStats | null => {
  if (!points.length) return null
  const values = points.map((p) => p.value)
  if (current != null) values.push(current)
  const latest = current ?? points[points.length - 1].value
  const dayAgo = now - DAY_MS
  let atDayAgo: number | null = null
  for (const p of points) {
    if (p.t <= dayAgo) atDayAgo = p.value
    else break
  }
  return {
    open: points[0].value,
    openAt: points[0].t,
    high: Math.max(...values),
    low: Math.min(...values),
    change24h: atDayAgo == null ? null : latest - atDayAgo,
  }
}

/** "1.6" percentage points → "+1.6 pts"; flat → "0.0 pts". */
export const formatPts = (v: number) => `${v > 0.05 ? '+' : v < -0.05 ? '−' : ''}${Math.abs(v).toFixed(1)} pts`

/** A chance in the chart's format: "43%", "<1%", or implied decimal odds "2.33". */
export const formatChance = (v: number, odds: boolean, decimals = 0) => {
  if (!Number.isFinite(v)) return '—'
  if (odds) return v > 0 ? (100 / v).toFixed(2) : '—'
  if (v > 0 && v < 1) return '<1%'
  // Through one decimal first: 28.4999… (0.285 × 100) reads 29%, as on Polymarket.
  const r = Math.round(v * 10) / 10
  return `${decimals ? r.toFixed(decimals) : Math.round(r)}%`
}

const CLUB_AFFIXES = /\b(FC|AFC|CF|SC|FK|SK|AC|CD|SV|SSC|AS)\b\.?/g

/**
 * Readable outcome name for the chart: "Draw", the team's short name when
 * the feed has a real one, otherwise the name without "FC"-style affixes
 * ("Aston Villa FC" → "Aston Villa").
 */
export const chartOutcomeName = (label: string, teams?: EventTeam[] | null) => {
  if (/^draw\b/i.test(label)) return 'Draw'
  const team = findTeam(teams, label)
  // A real short name ("Villa"), not a code: the API puts the code in both
  // fields when it has no alias; older APIs send a 3-letter code.
  const short = team?.shortName?.trim()
  if (short && short !== team?.abbreviation?.trim() && short.length > 3) return short
  const name = label.replace(/\s*\(.*\)\s*$/, '') || label
  return name.replace(CLUB_AFFIXES, '').replace(/\s+/g, ' ').trim() || name
}

/** What the series is, in words, so reference prices are never taken for SantiBet's own. */
export const historySourceLabel = (source?: string) => {
  const s = (source ?? '').toLowerCase()
  if (!s) return null
  if (s === 'spot') return 'Coin spot price'
  // External feeds are labelled as reference prices, without naming the platform.
  if (s.includes('polymarket') || s.includes('kalshi')) return 'Reference prices'
  if (s.includes('exchange')) return 'SantiBet Exchange prices'
  if (s.includes('house')) return 'SantiBet House odds'
  if (s.includes('internal') || s.includes('santibet') || s.includes('trade')) return 'SantiBet trades'
  return source ?? null
}

/** The player's time zone, e.g. "WAT", for "Times in WAT". */
export const localZoneName = () => {
  try {
    const part = new Intl.DateTimeFormat([], { timeZoneName: 'short' })
      .formatToParts(new Date())
      .find((p) => p.type === 'timeZoneName')
    return part?.value ?? Intl.DateTimeFormat().resolvedOptions().timeZone
  } catch {
    return 'local time'
  }
}
