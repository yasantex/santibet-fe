import { CHART_RANGES } from '../data_layer/markets'
import type { ChartMode, ChartPoint, UiMarket } from '../types/market.types'

/**
 * Line colours for multi-outcome charts, lead outcome first. Strong enough to
 * read on white and in dark mode, and far apart so close lines stay distinct.
 */
export const LINE_COLORS = ['#2563eb', '#f97316', '#14b8a6', '#a855f7']

export type ChartRow = Record<string, number>

/**
 * Put each outcome's series on one timeline, keyed s0..sN for the chart lines
 * (a series holds its last value until its next point). With no history yet,
 * falls back to a flat line at each outcome's current chance, unless
 * `flatFallback` is off: then there is nothing to draw (the match chart says
 * so rather than invent a past).
 */
export const mergeSeries = (
  series: ChartPoint[][],
  rows: Pick<UiMarket, 'yes'>[],
  range: ChartMode,
  /** Chance charts only: finish each line at the outcome's current chance. */
  endAtCurrent = false,
  flatFallback = true,
): ChartRow[] => {
  const times = [...new Set(series.flatMap((s) => s.map((p) => p.t)))].sort(
    (a, b) => a - b,
  )
  const cursor = series.map(() => 0)
  const last: (number | undefined)[] = series.map(() => undefined)
  const merged = times.map((t) => {
    const row: ChartRow = { t }
    series.forEach((s, i) => {
      while (cursor[i] < s.length && s[cursor[i]].t <= t) {
        last[i] = s[cursor[i]].value
        cursor[i]++
      }
      if (last[i] != null) row[`s${i}`] = last[i]
    })
    return row
  })
  const now = Date.now()
  if (merged.length > 1 || (!flatFallback && merged.length > 0)) {
    if (!endAtCurrent) return merged
    // End every line at the price shown now, so the chart is never behind the
    // legend between history refreshes.
    const end: ChartRow = { t: Math.max(now, merged[merged.length - 1].t) }
    rows.forEach((m, i) => {
      // Only lines that have history get extended to now.
      if (merged[merged.length - 1][`s${i}`] == null) return
      const v = m.yes ? m.yes.price * 100 : merged[merged.length - 1][`s${i}`]
      end[`s${i}`] = v
    })
    return [...merged, end]
  }
  if (!flatFallback) return []

  const fallbackMs =
    CHART_RANGES[range].windowMs ??
    (range === 'all' ? 7 * 24 * 60 * 60 * 1000 : 60 * 60 * 1000)
  const start = now - fallbackMs
  return [start, now].map((t) => {
    const row: ChartRow = { t }
    rows.forEach((m, i) => (row[`s${i}`] = m.yes?.percent ?? 0))
    return row
  })
}
