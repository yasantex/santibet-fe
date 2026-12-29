import { useMemo, useState, type ReactNode } from 'react'
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { HugeiconsIcon } from '@hugeicons/react'
import { Bookmark02Icon } from '@hugeicons/core-free-icons'
import type {
  ChartMode,
  UiEvent,
  UiMarket,
  UiOutcome,
} from '../../types/market.types'
import { chartTimeLabel, useMarketCharts } from '../../data_layer/markets'
import { LINE_COLORS, mergeSeries } from '../../utils/eventChart'
import { useCountdown } from '../../hooks/useCountdown'
import { isSportsMarket } from '../../hooks/useComboSlip'
import { useOddsFormat } from '../../hooks/useOddsFormat'
import { formatSharePrice } from '../../utils/functions'
import VolumeFigures from './VolumeFigures'
import {
  categoryIcon,
  marketDisplayTitle,
  siblingShortLabels,
} from '../../utils/marketDisplay'
import {
  chartDomain,
  formatChartTick,
  formatChartValue,
} from '../../utils/chartFormat'
import { matchWinnerMarket } from '../../utils/sportsMatches'
import ChartTooltip from './ChartTooltip'
import ChartRangeTabs from './ChartRangeTabs'
import ShareMarketButton from './ShareMarketButton'
import { LiveBadge } from './LiveBits'
import { OpponentBadges } from '../bets/BetKindBadge'
import { hidesOpponents, opponentKinds } from '../../utils/betKind'
import { chanceEndLabels, chanceXAxis } from './chartEndLabels'
import { chanceScale, LINE_DASH } from '../../utils/chanceChart'

const MAX_LINES = 4

interface FeaturedMarketCardProps {
  event: UiEvent
  isSaved?: (marketId: string) => boolean
  onSave?: (market: UiMarket) => void
  onSelect?: (market: UiMarket) => void
  onSelectEvent?: (event: UiEvent) => void
  onSelectOutcome?: (market: UiMarket, outcome: UiOutcome) => void
  /** Carousel controls, rendered in the footer. */
  controls?: ReactNode
}

/** One line on the card: a market's Yes, or one outcome of a match winner. */
type Row = { key: string; market: UiMarket; outcome: UiOutcome; label: string }

/** Countdown in its own component so its 1s tick doesn't re-render the chart. */
const EndsIn = ({ market }: { market: UiMarket }) => {
  const { label, display } = useCountdown(market.openTime, market.closeTime)
  if (label === 'Closed') return <span>Closed</span>
  return (
    <span className='flex flex-col items-end leading-tight'>
      <span className='text-xs text-neutral-10'>
        {label === 'Starts' ? 'Starts in' : 'Ends in'}
      </span>
      <span className='text-xl font-bold text-error tabular-nums'>{display}</span>
    </span>
  )
}

/**
 * Lobby hero card for one event, in the style of Polymarket's featured
 * carousel. Three layouts, picked from the data:
 *  - multi-outcome events: top outcomes with their chance + one line each;
 *  - price markets ("Bitcoin Up or Down"): price to beat vs current price;
 *  - plain yes/no markets: headline chance + Yes/No buttons.
 */
const FeaturedMarketCard = ({
  event,
  isSaved,
  onSave,
  onSelect,
  onSelectEvent,
  onSelectOutcome,
  controls,
}: FeaturedMarketCardProps) => {
  const { format, chanceLabel } = useOddsFormat()
  const markets = useMemo(() => {
    const tradeable = event.markets.filter((m) => m.yes)
    const open = tradeable.filter((m) => m.status === 'open')
    return open.length ? open : tradeable
  }, [event])

  // A match shows only its winner market (Home / Draw / Away), not one line
  // per market type (winner, over/under, both teams to score).
  const winner = useMemo(
    () => matchWinnerMarket(markets, event.title),
    [markets, event.title],
  )
  const multi = !!winner || markets.length > 1
  // Match: the winner's outcomes in their own order. Multi: the most likely
  // markets, highest first. Single: the one market.
  const rows = useMemo<Row[]>(() => {
    if (winner)
      return winner.outcomes.slice(0, MAX_LINES).map((o) => ({
        key: o.id,
        market: winner,
        outcome: o,
        label: o.label,
      }))
    const short = siblingShortLabels(markets.map((m) => m.title))
    const labels = new Map(markets.map((m, i) => [m.id, short[i]]))
    return [...markets]
      .sort((a, b) => (b.yes?.percent ?? 0) - (a.yes?.percent ?? 0))
      .slice(0, MAX_LINES)
      .flatMap((m) =>
        m.yes
          ? [{ key: m.id, market: m, outcome: m.yes, label: labels.get(m.id) ?? m.title }]
          : [],
      )
  }, [winner, markets])
  const hiddenCount = winner
    ? winner.outcomes.length - rows.length
    : markets.length - rows.length
  const lead = rows[0]?.market

  // Rolling price markets are best watched live; everything else over its
  // whole history, as on Polymarket.
  const [range, setRange] = useState<ChartMode>(
    lead?.durationSeconds ? 'live' : 'all',
  )

  const charts = useMarketCharts(
    rows.map((r) => ({ marketId: r.market.id, outcomeId: r.outcome.id })),
    range,
  )
  const leadChart = charts[0]?.data
  const unit = leadChart?.unit ?? 'percent'
  const strike = leadChart?.strike ?? null

  const data = mergeSeries(
    charts.map((c) => c.data?.points ?? []),
    rows.map((r) => ({ yes: r.outcome })),
    range,
    unit === 'percent',
    // No history: say so; never a flat line at today's price.
    false,
  )

  if (!lead) return null

  // Chance charts get the Polymarket look (stepped lines, end labels, a
  // scale zoomed to the data within 0–100%); price charts keep an
  // auto-scaled axis around the price.
  const hasHistory = data.length > 1
  const chance = unit === 'percent' && hasHistory
  const x = chance ? chanceXAxis(data) : null
  const scale = chance
    ? chanceScale(data.flatMap((row) => rows.map((_, i) => row[`s${i}`])))
    : null

  const currentPrice =
    unit === 'usd' ? data[data.length - 1]?.s0 : undefined
  const priceDelta =
    currentPrice != null && strike != null ? currentPrice - strike : null
  const title = multi ? event.title : marketDisplayTitle(lead)
  const imageUrl = event.imageUrl ?? lead.imageUrl
  const open = () => (multi ? onSelectEvent?.(event) : onSelect?.(lead))
  const saved = isSaved?.(lead.id) ?? false

  return (
    <div
      role='button'
      tabIndex={0}
      onClick={open}
      onKeyDown={(e) => {
        if (e.key === 'Enter') open()
      }}
      className='featured-slide flex h-full cursor-pointer flex-col gap-5 rounded-lg border border-transparent bg-card p-5 transition-[border-color,box-shadow] duration-200 hover:border-brand-green/60 hover:shadow-[0_6px_20px_-8px_rgba(0,0,0,0.18)] md:p-6'
    >
      {/* Header */}
      <div className='flex items-start gap-3'>
        {imageUrl ? (
          <img
            src={imageUrl}
            alt=''
            className='h-12 w-12 shrink-0 rounded-lg object-cover'
          />
        ) : (
          <div className='flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-border/30 text-2xl'>
            {categoryIcon(event.category)}
          </div>
        )}
        <div className='flex min-w-0 flex-1 flex-col gap-0.5'>
          <span className='line-clamp-1 text-sm text-placeholder'>
            {event.category}
            {!multi && lead.subtitle && ` · ${lead.subtitle}`}
          </span>
          <h2 className='line-clamp-2 text-lg leading-snug font-bold text-black md:text-2xl'>
            {title}
          </h2>
          {isSportsMarket(event) && !lead.live && !hidesOpponents(event) && (
            <OpponentBadges kinds={opponentKinds(winner ? [winner] : markets)} />
          )}
        </div>
        <div className='flex shrink-0 items-center gap-3 pt-1'>
          <ShareMarketButton market={lead} iconSize={20} />
          <button
            type='button'
            aria-label={saved ? 'Remove from favorites' : 'Save market'}
            aria-pressed={saved}
            onClick={(e) => {
              e.stopPropagation()
              onSave?.(lead)
            }}
            className={`cursor-pointer ${saved ? 'text-black' : 'text-neutral-10 hover:text-black'}`}
          >
            <HugeiconsIcon icon={Bookmark02Icon} size={20} />
          </button>
        </div>
      </div>

      <div className='grid flex-1 grid-cols-1 gap-5 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]'>
        {/* Left: outcomes / price / chance */}
        <div className='flex flex-col justify-between gap-4'>
          {multi ? (
            <div className='flex flex-col divide-y divide-border/40'>
              {rows.map((r, i) => (
                <button
                  key={r.key}
                  type='button'
                  onClick={(e) => {
                    e.stopPropagation()
                    if (winner) onSelectOutcome?.(r.market, r.outcome)
                    else onSelect?.(r.market)
                  }}
                  className='flex cursor-pointer items-center justify-between gap-3 rounded-md px-1 py-2.5 text-left hover:bg-hover'
                >
                  <span className='flex min-w-0 items-center gap-2'>
                    <span
                      className='h-2 w-2 shrink-0 rounded-full'
                      style={{ backgroundColor: LINE_COLORS[i] }}
                    />
                    <span className='truncate text-sm text-black'>
                      {r.label}
                    </span>
                  </span>
                  <span className='shrink-0 text-lg font-bold text-black tabular-nums'>
                    {chanceLabel(r.outcome)}
                  </span>
                </button>
              ))}
              {hiddenCount > 0 && (
                <span className='px-1 pt-2.5 text-xs font-semibold text-neutral-10'>
                  +{hiddenCount} more outcomes
                </span>
              )}
            </div>
          ) : unit === 'usd' ? (
            <div className='flex items-start justify-between gap-4'>
              <div className='flex gap-4'>
                {strike != null && (
                  <div className='flex flex-col'>
                    <span className='text-xs text-neutral-10'>Price to beat</span>
                    <span className='text-xl font-bold text-black tabular-nums'>
                      {formatChartValue(strike, 'usd')}
                    </span>
                  </div>
                )}
                {currentPrice != null && (
                  <div className='flex flex-col'>
                    <span className='flex items-center gap-1.5 text-xs text-warning'>
                      Current price
                      {priceDelta != null && (
                        <span
                          className={`font-semibold ${priceDelta >= 0 ? 'text-success' : 'text-error'}`}
                        >
                          {priceDelta >= 0 ? '▲' : '▼'}{' '}
                          {formatChartValue(Math.abs(priceDelta), 'usd')}
                        </span>
                      )}
                    </span>
                    <span className='text-xl font-bold text-warning tabular-nums'>
                      {formatChartValue(currentPrice, 'usd')}
                    </span>
                  </div>
                )}
              </div>
              <EndsIn market={lead} />
            </div>
          ) : (
            <div className='flex items-baseline gap-2'>
              <span className='text-4xl font-bold text-black'>
                {chanceLabel(lead.yes)}
              </span>
              <span className='text-sm font-semibold text-placeholder'>
                {format === 'odds' ? 'odds' : 'chance'}
              </span>
            </div>
          )}

          {!multi && (
            <div className='grid grid-cols-2 gap-3'>
              <button
                type='button'
                onClick={(e) => {
                  e.stopPropagation()
                  if (lead.yes) onSelectOutcome?.(lead, lead.yes)
                }}
                className='cursor-pointer rounded-lg bg-market-success py-3 text-sm font-bold text-success hover:bg-success hover:text-white'
              >
                {lead.yes?.label ?? 'Yes'} {formatSharePrice(lead.yes?.cents ?? 0)}
              </button>
              <button
                type='button'
                onClick={(e) => {
                  e.stopPropagation()
                  if (lead.no) onSelectOutcome?.(lead, lead.no)
                }}
                className='cursor-pointer rounded-lg bg-market-error py-3 text-sm font-bold text-error hover:bg-error hover:text-white'
              >
                {lead.no?.label ?? 'No'} {formatSharePrice(lead.no?.cents ?? 0)}
              </button>
            </div>
          )}
        </div>

        {/* Right: chart */}
        <div className='flex min-w-0 flex-col gap-2'>
          <div className='flex flex-wrap items-center justify-between gap-2'>
            {multi ? (
              <div className='flex min-w-0 flex-wrap gap-x-3 gap-y-1 text-xs'>
                {rows.map((r, i) => (
                  <span key={r.key} className='flex items-center gap-1 text-neutral-10'>
                    <span
                      className='h-2 w-2 rounded-full'
                      style={{ backgroundColor: LINE_COLORS[i] }}
                    />
                    <span className='max-w-28 truncate'>{r.label}</span>
                  </span>
                ))}
              </div>
            ) : (
              <span />
            )}
            <ChartRangeTabs value={range} onChange={setRange} showMonth={false} />
          </div>
          <div className='h-44 w-full md:h-52'>
            {!hasHistory ? (
              <div className='flex h-full flex-col items-center justify-center gap-1 rounded-lg bg-border/10 px-4 text-center'>
                <p className='text-sm font-semibold text-black'>
                  {charts.some((c) => c.isLoading)
                    ? 'Loading price history…'
                    : range === 'all'
                      ? 'No price history yet'
                      : 'No price changes in this period'}
                </p>
                {unit === 'percent' && !charts.some((c) => c.isLoading) && (
                  <p className='text-xs text-neutral-10'>
                    Now: {rows.map((r) => `${r.label} ${chanceLabel(r.outcome)}`).join(' · ')}
                  </p>
                )}
              </div>
            ) : (
            <ResponsiveContainer width='100%' height='100%'>
              <LineChart data={data} margin={{ top: 8, right: 0, left: 0, bottom: 0 }}>
                <CartesianGrid
                  vertical={false}
                  strokeDasharray='2 4'
                  stroke='var(--color-border)'
                />
                <XAxis
                  dataKey='t'
                  type='number'
                  scale='time'
                  domain={x ? x.domain : ['dataMin', 'dataMax']}
                  ticks={x?.ticks}
                  tickFormatter={(t) => chartTimeLabel(Number(t), range)}
                  tick={{ fontSize: 11, fill: 'var(--color-neutral-10)' }}
                  tickLine={false}
                  axisLine={false}
                  minTickGap={x ? undefined : 40}
                />
                <YAxis
                  orientation='right'
                  domain={scale ? [scale.lo, scale.hi] : chartDomain(unit)}
                  ticks={scale?.ticks}
                  width={unit === 'usd' ? 64 : 40}
                  tickFormatter={(v) => formatChartTick(Number(v), unit)}
                  tick={{ fontSize: 11, fill: 'var(--color-neutral-10)' }}
                  tickLine={false}
                  axisLine={false}
                />
                <Tooltip
                  content={(props) => (
                    <ChartTooltip
                      {...props}
                      seriesLabel={multi ? undefined : (lead.yes?.label ?? 'Chance')}
                      baseValue={multi ? undefined : data[0]?.s0}
                      unit={unit}
                      withSeconds={range === 'live'}
                    />
                  )}
                  cursor={{ stroke: 'var(--color-border)', strokeWidth: 1 }}
                />
                {strike != null && (
                  <ReferenceLine
                    y={strike}
                    stroke='var(--color-neutral-10)'
                    strokeDasharray='4 4'
                    label={{
                      value: 'Target',
                      position: 'insideTopLeft',
                      fontSize: 11,
                      fill: 'var(--color-neutral-10)',
                    }}
                  />
                )}
                {rows.map((r, i) => (
                  <Line
                    key={r.key}
                    type={chance ? 'stepAfter' : 'monotone'}
                    dataKey={`s${i}`}
                    name={multi ? r.label : (r.outcome.label ?? 'Chance')}
                    stroke={unit === 'usd' ? 'var(--color-warning)' : LINE_COLORS[i]}
                    strokeDasharray={chance && multi ? LINE_DASH[i] : undefined}
                    strokeWidth={2}
                    dot={false}
                    activeDot={{ r: 4, strokeWidth: 0 }}
                    connectNulls
                    isAnimationActive={false}
                  />
                ))}
                {chance &&
                  chanceEndLabels({
                    data,
                    // h-44 / md:h-52, less the time axis and top margin.
                    plotHeight: 140,
                    domain: scale ? [scale.lo, scale.hi] : undefined,
                    lines: rows.map((r, i) => ({
                      key: r.key,
                      name: multi ? r.label : (r.outcome.label ?? 'Chance'),
                      value: chanceLabel(r.outcome),
                      color: LINE_COLORS[i],
                    })),
                  })}
              </LineChart>
            </ResponsiveContainer>
            )}
          </div>
        </div>
      </div>

      {/* Footer */}
      <div className='flex items-center justify-between gap-3 text-xs text-placeholder'>
        <span className='flex shrink-0 items-center gap-2 whitespace-nowrap'>
          <VolumeFigures markets={event.markets} />
          {(event.live || lead.live) && <LiveBadge />}
        </span>
        {controls}
        <span>
          {lead.closeTime &&
            `Closes ${new Date(lead.closeTime).toLocaleDateString([], {
              month: 'short',
              day: 'numeric',
              year: 'numeric',
            })}`}
        </span>
      </div>
    </div>
  )
}

export default FeaturedMarketCard
