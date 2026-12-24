import { useEffect, useMemo, useRef, useState } from 'react'
import classNames from 'classnames'
import {
  CartesianGrid,
  Line,
  LineChart,
  Tooltip,
  XAxis,
  YAxis,
  type TooltipContentProps,
} from 'recharts'
import { HugeiconsIcon } from '@hugeicons/react'
import { Alert02Icon, ArrowExpand01Icon } from '@hugeicons/core-free-icons'
import {
  CHART_RANGES,
  chartTimeLabel,
  chartTooltipLabel,
  useEventCharts,
  useLobbyStream,
} from '../../data_layer/markets'
import { LINE_COLORS, mergeSeries } from '../../utils/eventChart'
import {
  chanceScale,
  chartOutcomeName,
  formatChance,
  formatPts,
  historySourceLabel,
  LINE_DASH,
  localZoneName,
  outcomeStats,
  spreadLabels,
} from '../../utils/chanceChart'
import { useOddsFormat } from '../../hooks/useOddsFormat'
import ModalComponent from '../globals/ModalComponent'
import type { BookMode } from '../exchange/BookModeCards'
import type { ChartMode, EventTeam, HistoryBook, UiMarket } from '../../types/market.types'

const MAX_LINES = 4
const TOP = 14
const X_AXIS_H = 24
const AXIS_W = 38
const X_TICKS = 4
/** Height of a full end label (14px name + 24px chance) and the space between labels. */
const LABEL_FULL_H = 38
const LABEL_GAP = 4

const RANGES: { label: string; mode: ChartMode }[] = [
  { label: 'Live', mode: 'live' },
  { label: '1H', mode: '1h' },
  { label: '6H', mode: '6h' },
  { label: '1D', mode: '1d' },
  { label: '1W', mode: '1w' },
  { label: '1M', mode: '1m' },
  { label: 'ALL', mode: 'all' },
]

interface Row {
  market: UiMarket
  name: string
  fullName: string
  color: string
  dash?: string
  /** Current chance, unrounded (0–100). */
  current: number | null
}

interface EventOutcomesChartProps {
  markets: UiMarket[]
  labels: Map<string, string>
  /** A match's Home / Draw / Away, in the event's order: all three are drawn. */
  choices?: { market: UiMarket; label: string }[] | null
  teams?: EventTeam[] | null
  /** In play: offers the Live range. */
  live?: boolean
  /** The book being shown, so reference prices are labelled against it. */
  book?: BookMode
  /** Inside the expand view: taller, no expand button. */
  expanded?: boolean
}

const useElementSize = () => {
  const ref = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ width: 0, height: 0 })
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect
      setSize((s) => (s.width === width && s.height === height ? s : { width, height }))
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  return { ref, ...size }
}

/** Mini line sample for the legend: colour and dash, so lines are told apart without colour too. */
const LineSwatch = ({ color, dash }: { color: string; dash?: string }) => (
  <svg width='18' height='8' aria-hidden className='shrink-0'>
    <line x1='1' y1='4' x2='17' y2='4' stroke={color} strokeWidth='2.5' strokeDasharray={dash} strokeLinecap='round' />
  </svg>
)

/**
 * Chances of a match's outcomes (or a multi-choice event's leading choices)
 * over time, Polymarket-style, built to the Dec 2026 graph requirements:
 * real timestamped observations only (no history → says so, never a made-up
 * line), a vertical scale zoomed to the visible data, large end labels that
 * never overlap, distinct colours and line styles, a crosshair listing every
 * outcome, show/hide per outcome, 1H–ALL ranges, a %/odds toggle, an expand
 * view, and the source of the prices.
 */
const EventOutcomesChart = ({
  markets,
  labels,
  choices,
  teams,
  live = false,
  book,
  expanded = false,
}: EventOutcomesChartProps) => {
  const { format } = useOddsFormat()
  const [odds, setOdds] = useState(format === 'odds')
  const [range, setRange] = useState<ChartMode>('all')
  const [hidden, setHidden] = useState<Set<string>>(new Set())
  const [focus, setFocus] = useState<string | null>(null)
  const [expandOpen, setExpandOpen] = useState(false)
  const { ref, width, height } = useElementSize()
  // A Live range only while the match is in play.
  const activeRange: ChartMode = !live && range === 'live' ? 'all' : range

  // Which outcomes, in a fixed order so colours don't swap when chances cross:
  // a match's three results as listed; otherwise the likeliest choices, kept
  // in the event's order.
  const rows = useMemo<Row[]>(() => {
    const picked = choices?.length
      ? choices.filter((c) => c.market.yes)
      : (() => {
          const top = new Set(
            [...markets]
              .filter((m) => m.status === 'open' && m.yes)
              .sort((a, b) => (b.yes?.price ?? 0) - (a.yes?.price ?? 0))
              .slice(0, MAX_LINES)
              .map((m) => m.id),
          )
          return markets
            .filter((m) => top.has(m.id))
            .map((m) => ({ market: m, label: labels.get(m.id) ?? m.title }))
        })()
    return picked.slice(0, MAX_LINES).map((c, i) => ({
      market: c.market,
      name: chartOutcomeName(c.label, teams),
      fullName: c.label,
      color: LINE_COLORS[i],
      dash: LINE_DASH[i],
      current: c.market.yes ? c.market.yes.price * 100 : null,
    }))
  }, [choices, markets, labels, teams])

  const targets = rows.map((r) => ({ marketId: r.market.id, outcomeId: r.market.yes?.id }))
  // Which pricing source to show: the server's default (reference prices on
  // imported markets) until the player picks another of the market's books.
  const [historyBook, setHistoryBook] = useState<HistoryBook | undefined>(undefined)
  const eventId = rows[0]?.market.eventId || undefined
  // Every outcome on one grid, in one call.
  const rangeQuery = useEventCharts(eventId, targets, activeRange, historyBook)
  // Opening, high/low and 24h movement read the whole history.
  const allQuery = useEventCharts(eventId, targets, 'all', historyBook)
  // Live reference prices extend the lines between refetches.
  useLobbyStream({ marketIds: targets.map((t) => t.marketId), enabled: targets.length > 0 })

  const charts = rangeQuery.data ?? []
  const allCharts = allQuery.data ?? []
  const series = rows.map((_, i) => charts[i]?.points ?? [])
  const data = mergeSeries(series, rows.map((r) => r.market), activeRange, true, false)
  const loading = rangeQuery.isLoading
  const failed = rangeQuery.isError
  const stale = charts.some((c) => c?.stale)
  const lead = charts.find((c) => c?.source)
  const source = historySourceLabel(lead?.source)
  const isReference = !!source && /reference/i.test(source)
  const shownBook = lead?.book ?? historyBook
  const books = charts.find((c) => c?.books.length)?.books ?? []
  const bookLabel = (b: HistoryBook) =>
    b === 'exchange' ? 'Exchange' : b === 'house' ? 'House' : 'Reference'

  const visible = rows.map((r, i) => ({ r, i })).filter(({ r }) => !hidden.has(r.market.id))
  const scale = chanceScale(data.flatMap((row) => visible.map(({ i }) => row[`s${i}`])))

  const now = rangeQuery.dataUpdatedAt
  // The server's figures when it sends them (whole life); otherwise worked
  // out here from the same history. Never made up: null means unavailable.
  const stats = rows.map((r, i) => {
    const chart = allCharts[i]
    const local = outcomeStats(chart?.points ?? [], r.current, now)
    const server = chart?.stats
    if (server?.open == null || server.high == null || server.low == null) return local
    return {
      open: server.open,
      openAt: chart?.historyStartsAt ? Date.parse(chart.historyStartsAt) : (local?.openAt ?? NaN),
      high: server.high,
      low: server.low,
      change24h: server.change24h,
    }
  })

  // Where history starts, when it doesn't reach back the whole range: the
  // server's first observation, else the first point we have.
  const starts = charts
    .map((c) => (c?.historyStartsAt ? Date.parse(c.historyStartsAt) : NaN))
    .filter(Number.isFinite)
  const firstT = starts.length
    ? Math.min(...starts)
    : Math.min(...series.filter((s) => s.length).map((s) => s[0].t))
  const windowMs = CHART_RANGES[activeRange].windowMs
  const shortHistory =
    Number.isFinite(firstT) && windowMs != null && firstT > now - windowMs * 0.95
  const historyFrom = Number.isFinite(firstT)
    ? new Date(firstT).toLocaleDateString([], { month: 'short', day: 'numeric' })
    : null

  if (!rows.length) return null

  // Layout, in pixels: plot | end labels | y ticks.
  const gutter = width < 480 ? 92 : 112
  const plotW = Math.max(width - gutter - AXIS_W, 0)
  const plotH = Math.max(height - TOP - X_AXIS_H, 0)
  const yPx = (v: number) => TOP + (1 - (v - scale.lo) / (scale.hi - scale.lo)) * plotH
  const tMin = data[0]?.t ?? 0
  const tMax = data[data.length - 1]?.t ?? 0
  const xTicks = Array.from({ length: X_TICKS }, (_, k) => tMin + ((tMax - tMin) * k) / (X_TICKS - 1))

  // End labels: at each line's last value, spread so none overlap.
  const last = data[data.length - 1]
  const ends = visible
    .map(({ r, i }) => ({ r, i, v: last?.[`s${i}`] }))
    .filter((e): e is { r: Row; i: number; v: number } => e.v != null)
  // Full labels stack the name (14px line) over the chance (24px line); when
  // they can't all fit, each goes on one 20px line.
  const compact = ends.length * (LABEL_FULL_H + LABEL_GAP) > plotH + 16
  const labelH = compact ? 20 : LABEL_FULL_H
  const labelYs = spreadLabels(
    ends.map((e) => yPx(e.v)),
    labelH + LABEL_GAP,
    labelH / 2,
    height - X_AXIS_H + 6 - labelH / 2,
  )

  const toggle = (id: string) =>
    setHidden((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      // Keep at least one line on.
      else if (rows.length - next.size > 1) next.add(id)
      return next
    })

  const ranges = RANGES.filter((r) => live || r.mode !== 'live')

  return (
    <div className='flex flex-col gap-3'>
      {/* Legend: each outcome's line, name and chance; tap to show or hide it. */}
      <div className='flex flex-wrap items-center gap-2' role='group' aria-label='Show or hide outcomes'>
        {rows.map((r) => {
          const off = hidden.has(r.market.id)
          return (
            <button
              key={r.market.id}
              type='button'
              aria-pressed={!off}
              title={`${off ? 'Show' : 'Hide'} ${r.fullName}`}
              onClick={() => toggle(r.market.id)}
              onMouseEnter={() => setFocus(r.market.id)}
              onMouseLeave={() => setFocus(null)}
              onFocus={() => setFocus(r.market.id)}
              onBlur={() => setFocus(null)}
              className={classNames(
                'flex cursor-pointer items-center gap-2 rounded-full border px-3 py-1 text-xs transition-opacity',
                off ? 'border-border text-neutral-10 opacity-50' : 'border-border bg-card text-black',
              )}
            >
              <LineSwatch color={r.color} dash={r.dash} />
              <span className='font-medium'>{r.name}</span>
              {r.current != null && (
                <span className='font-bold' style={{ color: off ? undefined : r.color }}>
                  {formatChance(r.current, odds)}
                </span>
              )}
            </button>
          )
        })}
      </div>

      <div
        ref={ref}
        className={classNames('relative w-full', expanded ? 'h-[60vh]' : 'h-60 md:h-80')}
      >
        {loading ? (
          <div className='h-full w-full animate-pulse rounded-lg bg-card' aria-label='Loading price history' />
        ) : failed ? (
          <div className='flex h-full flex-col items-center justify-center gap-2 rounded-lg bg-card text-center text-sm text-neutral-10'>
            <p>We couldn’t load the price history.</p>
            <button
              type='button'
              onClick={() => void rangeQuery.refetch()}
              className='cursor-pointer font-semibold text-black underline'
            >
              Try again
            </button>
          </div>
        ) : data.length < 2 ? (
          // No observations in this period: say so, with today's chances, and draw nothing.
          <div className='flex h-full flex-col items-center justify-center gap-2 rounded-lg bg-card px-6 text-center'>
            <p className='text-sm font-semibold text-black'>
              {shownBook === 'exchange'
                ? 'No matched trades on SantiBet Exchange yet'
                : activeRange === 'all'
                  ? 'No price history yet'
                  : 'No price changes recorded in this period'}
            </p>
            <p className='text-xs text-neutral-10'>
              Now: {rows.map((r) => `${r.name} ${r.current != null ? formatChance(r.current, odds) : '—'}`).join(' · ')}
            </p>
            {activeRange !== 'all' && (
              <button
                type='button'
                onClick={() => setRange('all')}
                className='cursor-pointer text-xs font-semibold text-black underline'
              >
                See all history
              </button>
            )}
          </div>
        ) : width > 0 && height > 0 ? (
          <>
            <LineChart
              width={width}
              height={height}
              data={data}
              margin={{ top: TOP, right: gutter + AXIS_W, left: 0, bottom: 0 }}
            >
              <CartesianGrid
                vertical={false}
                horizontalPoints={scale.ticks.map(yPx)}
                strokeDasharray='2 4'
                stroke='var(--color-border)'
              />
              <XAxis
                dataKey='t'
                type='number'
                scale='time'
                domain={[tMin, tMax]}
                ticks={xTicks}
                height={X_AXIS_H}
                tickFormatter={(t) => chartTimeLabel(Number(t), activeRange)}
                tick={{ fontSize: 11, fill: 'var(--color-neutral-10)' }}
                tickLine={false}
                axisLine={false}
                interval='preserveStartEnd'
              />
              <YAxis hide domain={[scale.lo, scale.hi]} allowDataOverflow />
              <Tooltip
                content={(props) => (
                  <OutcomesTooltip {...props} rows={rows} odds={odds} withSeconds={activeRange === 'live'} />
                )}
                cursor={{ stroke: 'var(--color-neutral-10)', strokeWidth: 1, strokeDasharray: '3 3' }}
              />
              {visible.map(({ r, i }) => (
                <Line
                  key={r.market.id}
                  type='stepAfter'
                  dataKey={`s${i}`}
                  name={r.name}
                  stroke={r.color}
                  strokeDasharray={r.dash}
                  strokeWidth={focus === r.market.id ? 3 : 2}
                  strokeOpacity={focus && focus !== r.market.id ? 0.25 : 1}
                  dot={false}
                  activeDot={{ r: 4, strokeWidth: 2, stroke: 'var(--color-white)' }}
                  connectNulls={false}
                  isAnimationActive={false}
                />
              ))}
            </LineChart>

            {/* End dots and leader lines to the spread labels. */}
            <svg className='pointer-events-none absolute inset-0' width={width} height={height} aria-hidden>
              {ends.map((e, k) => (
                <g key={e.r.market.id} opacity={focus && focus !== e.r.market.id ? 0.3 : 1}>
                  <polyline
                    points={`${plotW},${yPx(e.v)} ${plotW + 6},${labelYs[k]} ${plotW + 10},${labelYs[k]}`}
                    fill='none'
                    stroke={e.r.color}
                    strokeWidth='1'
                  />
                  <circle cx={plotW} cy={yPx(e.v)} r='4.5' fill={e.r.color} stroke='var(--color-white)' strokeWidth='2' />
                </g>
              ))}
            </svg>

            {/* End labels: name and chance, large, in the line's colour. Tap to focus that line. */}
            {ends.map((e, k) => (
              <button
                key={e.r.market.id}
                type='button'
                title={e.r.fullName}
                onClick={() => setFocus((f) => (f === e.r.market.id ? null : e.r.market.id))}
                className={classNames(
                  'absolute flex cursor-pointer text-left transition-opacity',
                  compact ? 'items-baseline gap-1.5' : 'flex-col',
                  focus && focus !== e.r.market.id && 'opacity-30',
                )}
                style={{ left: plotW + 12, top: labelYs[k] - labelH / 2, width: gutter - 14, height: labelH, color: e.r.color }}
              >
                {/* Real line heights: `truncate` clips anything outside the line box. */}
                <span className='min-w-0 truncate text-[11px] leading-[14px] font-medium'>{e.r.name}</span>
                <span
                  className={classNames(
                    'shrink-0 font-bold tabular-nums',
                    compact ? 'text-sm leading-5' : 'text-xl leading-6',
                  )}
                >
                  {formatChance(e.v, odds)}
                </span>
              </button>
            ))}

            {/* Y ticks, far right. */}
            {scale.ticks
              .filter((t) => !odds || t > 0)
              .map((t) => (
                <span
                  key={t}
                  className='pointer-events-none absolute right-0 w-[38px] text-right text-[11px] text-neutral-10 tabular-nums'
                  style={{ top: yPx(t) - 7 }}
                >
                  {odds ? (100 / t).toFixed(2) : `${Math.round(t)}%`}
                </span>
              ))}
          </>
        ) : null}
      </div>

      {/* Status: stale feed, short history, where prices come from. */}
      <div className='flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-neutral-10'>
        {stale && (
          <span className='flex items-center gap-1 font-semibold text-warning'>
            <HugeiconsIcon icon={Alert02Icon} size={12} />
            Prices may be out of date
          </span>
        )}
        {source && (
          <span>
            {source}
            {isReference && book && book !== 'prediction' && ' · not the odds you bet at'}
          </span>
        )}
        {shortHistory && historyFrom && <span>History from {historyFrom}</span>}
        <span>Times in {localZoneName()}</span>
      </div>

      {/* Controls: % / odds, expand, ranges. */}
      <div className='flex flex-wrap items-center justify-between gap-2'>
        <div className='flex flex-wrap items-center gap-2'>
          {/* Pricing source: one series at a time, never mixed. */}
          {books.length > 1 && (
            <div className='flex rounded-full bg-card p-0.5 text-xs font-semibold' role='group' aria-label='Prices from'>
              {books.map((b) => (
                <button
                  key={b}
                  type='button'
                  aria-pressed={shownBook === b}
                  onClick={() => setHistoryBook(b)}
                  className={classNames(
                    'cursor-pointer rounded-full px-3 py-1 whitespace-nowrap',
                    shownBook === b ? 'bg-black text-white' : 'text-neutral-10 hover:text-black',
                  )}
                >
                  {bookLabel(b)}
                </button>
              ))}
            </div>
          )}
          <div className='flex rounded-full bg-card p-0.5 text-xs font-semibold' role='group' aria-label='Show as'>
            {[
              { v: false, label: '%' },
              { v: true, label: 'Odds' },
            ].map((o) => (
              <button
                key={o.label}
                type='button'
                aria-pressed={odds === o.v}
                onClick={() => setOdds(o.v)}
                className={classNames(
                  'cursor-pointer rounded-full px-3 py-1',
                  odds === o.v ? 'bg-black text-white' : 'text-neutral-10 hover:text-black',
                )}
              >
                {o.label}
              </button>
            ))}
          </div>
          {!expanded && (
            <button
              type='button'
              aria-label='Expand chart'
              title='Expand chart'
              onClick={() => setExpandOpen(true)}
              className='flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-neutral-10 hover:bg-hover hover:text-black'
            >
              <HugeiconsIcon icon={ArrowExpand01Icon} size={16} />
            </button>
          )}
        </div>
        <div className='hide-scroll-bar flex items-center gap-1 overflow-x-auto'>
          {ranges.map((r) => (
            <button
              key={r.mode}
              type='button'
              aria-pressed={activeRange === r.mode}
              onClick={() => setRange(r.mode)}
              className={classNames(
                'flex shrink-0 cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold transition-colors',
                activeRange === r.mode
                  ? 'bg-brand-green text-black dark:text-text-black!'
                  : 'text-neutral-10 hover:text-black',
              )}
            >
              {r.mode === 'live' && <span className='h-1.5 w-1.5 animate-pulse rounded-full bg-error' />}
              {r.label}
            </button>
          ))}
        </div>
      </div>
      {odds && (
        <p className='text-[11px] text-neutral-10'>
          Implied odds (100 ÷ chance) are indicative only. Your bet slip shows the odds and payout you actually get.
        </p>
      )}

      {/* Opening, high/low and 24h movement, from stored history only. */}
      {stats.some(Boolean) && (
        <div className='overflow-x-auto'>
          <table className='w-full text-xs'>
            <thead>
              <tr className='text-left text-neutral-10'>
                <th className='py-1 pr-3 font-medium'>Outcome</th>
                <th className='py-1 pr-3 text-right font-medium'>Opening</th>
                <th className='py-1 pr-3 text-right font-medium'>High</th>
                <th className='py-1 pr-3 text-right font-medium'>Low</th>
                <th className='py-1 text-right font-medium'>24h</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => {
                const s = stats[i]
                return (
                  <tr key={r.market.id} className='border-t border-border/60'>
                    <td className='py-1.5 pr-3'>
                      <span className='flex items-center gap-1.5 font-medium text-black'>
                        <LineSwatch color={r.color} dash={r.dash} />
                        {r.name}
                      </span>
                    </td>
                    {s ? (
                      <>
                        <td
                          className='py-1.5 pr-3 text-right tabular-nums'
                          title={`First recorded ${chartTooltipLabel(s.openAt)}`}
                        >
                          {formatChance(s.open, false)}
                        </td>
                        <td className='py-1.5 pr-3 text-right tabular-nums'>{formatChance(s.high, false)}</td>
                        <td className='py-1.5 pr-3 text-right tabular-nums'>{formatChance(s.low, false)}</td>
                        <td
                          className={classNames(
                            'py-1.5 text-right font-semibold tabular-nums',
                            s.change24h == null
                              ? 'text-neutral-10'
                              : s.change24h > 0.05
                                ? 'text-success'
                                : s.change24h < -0.05
                                  ? 'text-error'
                                  : 'text-neutral-10',
                          )}
                        >
                          {s.change24h == null ? 'Unavailable' : formatPts(s.change24h)}
                        </td>
                      </>
                    ) : (
                      <td colSpan={4} className='py-1.5 text-right text-neutral-10'>
                        No history yet
                      </td>
                    )}
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {!expanded && (
        <ModalComponent
          open={expandOpen}
          handleClose={() => setExpandOpen(false)}
          title='Chance over time'
          className='max-w-5xl'
        >
          {expandOpen && (
            <EventOutcomesChart
              markets={markets}
              labels={labels}
              choices={choices}
              teams={teams}
              live={live}
              book={book}
              expanded
            />
          )}
        </ModalComponent>
      )}
    </div>
  )
}

/** Crosshair readout: the time, then every visible outcome at that moment, highest first. */
const OutcomesTooltip = ({
  active,
  payload,
  rows,
  odds,
  withSeconds,
}: TooltipContentProps & { rows: Row[]; odds: boolean; withSeconds: boolean }) => {
  if (!active || !payload?.length) return null
  const t = (payload[0]?.payload as { t?: number } | undefined)?.t
  const items = payload
    .filter((p) => p.value != null)
    .map((p) => {
      const i = Number(String(p.dataKey).slice(1))
      return { row: rows[i], value: Number(p.value) }
    })
    .filter((x) => x.row)
    .sort((a, b) => b.value - a.value)
  return (
    <div className='flex min-w-44 flex-col gap-1 rounded-lg border border-border bg-card px-3 py-2 text-xs shadow-sm'>
      {t != null && <p className='font-medium text-neutral-10'>{chartTooltipLabel(t, withSeconds)}</p>}
      {items.map(({ row, value }) => (
        <div key={row.market.id} className='flex items-center justify-between gap-4'>
          <span className='flex min-w-0 items-center gap-1.5 text-neutral-10'>
            <LineSwatch color={row.color} dash={row.dash} />
            <span className='truncate'>{row.name}</span>
          </span>
          <span className='font-bold text-black tabular-nums'>{formatChance(value, odds, odds ? 0 : 1)}</span>
        </div>
      ))}
    </div>
  )
}

export default EventOutcomesChart
