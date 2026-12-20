import { ReferenceDot } from 'recharts'
import type { ChartRow } from '../../utils/eventChart'

/** Fixed 0–100% scale for chance charts, as on Polymarket. */
export const CHANCE_TICKS = [0, 25, 50, 75, 100]
/** Room to the right of the last point for the end labels, as a share of the time span. */
const LABEL_ROOM = 0.3
/** Smallest vertical gap between two end labels, in percentage points. */
const LABEL_GAP = 12
const X_TICK_COUNT = 4

/** "Draw (Arsenal FC vs. Man Utd)" → "Draw", then cut to fit beside the line. */
const shortName = (full = '') => {
  const name = full.replace(/\s*\(.*\)\s*$/, '') || full
  return name.length > 13 ? `${name.slice(0, 12).trimEnd()}…` : name
}

/**
 * Spread the end labels so close chances (9% and 6%) don't print on top of
 * each other: highest first, each at least LABEL_GAP below the one above,
 * then pushed back up if the lowest falls off the bottom.
 */
const spreadLabels = (values: number[]): number[] => {
  const order = values.map((v, i) => ({ v, i })).sort((a, b) => b.v - a.v)
  const placed: number[] = []
  order.forEach(({ v }, k) => {
    placed[k] =
      k === 0
        ? Math.min(v, 100 - LABEL_GAP / 3)
        : Math.min(v, placed[k - 1] - LABEL_GAP)
  })
  for (let k = placed.length - 1; k >= 0; k--) {
    const min = k === placed.length - 1 ? LABEL_GAP / 2 : placed[k + 1] + LABEL_GAP
    if (placed[k] < min) placed[k] = min
  }
  const out: number[] = []
  order.forEach(({ i }, k) => (out[i] = placed[k]))
  return out
}

/** X axis for a chance chart with end labels: the time span plus room on the right. */
export const chanceXAxis = (data: ChartRow[]) => {
  const tMin = data[0]?.t ?? 0
  const tMax = data[data.length - 1]?.t ?? 0
  const span = Math.max(tMax - tMin, 1)
  return {
    tMax,
    domain: [tMin, tMax + span * LABEL_ROOM] as [number, number],
    ticks: Array.from(
      { length: X_TICK_COUNT },
      (_, k) => tMin + (span * k) / (X_TICK_COUNT - 1),
    ),
  }
}

/**
 * The end of each line, Polymarket-style: a dot at the current chance and,
 * beside it, the name and chance in the line's colour. Returns chart children
 * to place inside a `<LineChart>`.
 */
export const chanceEndLabels = ({
  data,
  lines,
}: {
  data: ChartRow[]
  /** One per line, in series order (s0, s1, …). */
  lines: { key: string; name: string; value: string; color: string }[]
}) => {
  const last = data[data.length - 1]
  if (!last) return null
  const ends = lines.map((_, i) => last[`s${i}`] ?? 0)
  const labelAt = spreadLabels(ends)

  return [
    ...lines.map((line, i) => (
      <ReferenceDot
        key={`dot-${line.key}`}
        x={last.t}
        y={ends[i]}
        r={4}
        fill={line.color}
        stroke='var(--color-white)'
        strokeWidth={2}
        ifOverflow='visible'
      />
    )),
    ...lines.map((line, i) => (
      <ReferenceDot
        key={`label-${line.key}`}
        x={last.t}
        y={labelAt[i]}
        r={0}
        ifOverflow='visible'
        shape={({ cx, cy }: { cx?: number; cy?: number }) =>
          cx == null || cy == null ? (
            <g />
          ) : (
            <text x={cx + 10} y={cy} fill={line.color}>
              <tspan x={cx + 10} dy={-3} fontSize={11}>
                {shortName(line.name)}
              </tspan>
              <tspan x={cx + 10} dy={16} fontSize={15} fontWeight={700}>
                {line.value}
              </tspan>
            </text>
          )
        }
      />
    )),
  ]
}
