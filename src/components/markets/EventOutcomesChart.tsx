import { useMemo, useState } from 'react'
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { chartTimeLabel, useMarketCharts } from '../../data_layer/markets'
import { LINE_COLORS, mergeSeries } from '../../utils/eventChart'
import { formatChartTick } from '../../utils/chartFormat'
import { chanceLabel } from '../../utils/marketDisplay'
import ChartTooltip from './ChartTooltip'
import ChartRangeTabs from './ChartRangeTabs'
import { CHANCE_TICKS, chanceEndLabels, chanceXAxis } from './chartEndLabels'
import type { ChartMode, UiMarket } from '../../types/market.types'

const MAX_LINES = 4

interface EventOutcomesChartProps {
  markets: UiMarket[]
  labels: Map<string, string>
}

/**
 * One Yes-chance line per leading market of a multi-choice event: stepped
 * lines on a fixed 0–100% scale, each ending in a dot with its name and
 * current chance (no separate legend). Opens on ALL, like Polymarket.
 */
const EventOutcomesChart = ({ markets, labels }: EventOutcomesChartProps) => {
  const [range, setRange] = useState<ChartMode>('all')
  // The most likely choices, highest first.
  const rows = useMemo(
    () =>
      [...markets]
        .filter((m) => m.status === 'open' && m.yes)
        .sort((a, b) => (b.yes?.price ?? 0) - (a.yes?.price ?? 0))
        .slice(0, MAX_LINES),
    [markets],
  )
  const charts = useMarketCharts(
    rows.map((m) => ({ marketId: m.id, outcomeId: m.yes?.id })),
    range,
  )
  const data = mergeSeries(
    charts.map((c) => c.data?.points ?? []),
    rows,
    range,
    true,
  )

  if (!rows.length || !data.length) return null

  const x = chanceXAxis(data)

  return (
    <div className='flex flex-col gap-3'>
      <div className='h-56 w-full md:h-72'>
        <ResponsiveContainer width='100%' height='100%'>
          <LineChart data={data} margin={{ top: 12, right: 0, left: 0, bottom: 0 }}>
            <CartesianGrid
              vertical={false}
              strokeDasharray='2 4'
              stroke='var(--color-border)'
            />
            <XAxis
              dataKey='t'
              type='number'
              scale='time'
              domain={x.domain}
              ticks={x.ticks}
              tickFormatter={(t) => chartTimeLabel(Number(t), range)}
              tick={{ fontSize: 11, fill: 'var(--color-neutral-10)' }}
              tickLine={false}
              axisLine={false}
            />
            <YAxis
              orientation='right'
              domain={[0, 100]}
              ticks={CHANCE_TICKS}
              width={40}
              tickFormatter={(v) => formatChartTick(Number(v), 'percent')}
              tick={{ fontSize: 11, fill: 'var(--color-neutral-10)' }}
              tickLine={false}
              axisLine={false}
            />
            <Tooltip
              content={(props) => (
                <ChartTooltip
                  {...props}
                  unit='percent'
                  withSeconds={range === 'live'}
                />
              )}
              cursor={{ stroke: 'var(--color-border)', strokeWidth: 1 }}
            />
            {rows.map((m, i) => (
              <Line
                key={m.id}
                type='stepAfter'
                dataKey={`s${i}`}
                name={labels.get(m.id)}
                stroke={LINE_COLORS[i]}
                strokeWidth={2}
                dot={false}
                activeDot={{ r: 4, strokeWidth: 0 }}
                connectNulls
                isAnimationActive={false}
              />
            ))}
            {chanceEndLabels({
              data,
              // h-56 / md:h-72, less the time axis and top margin.
              plotHeight: 180,
              lines: rows.map((m, i) => ({
                key: m.id,
                name: labels.get(m.id) ?? m.title,
                value: chanceLabel(m.yes),
                color: LINE_COLORS[i],
              })),
            })}
          </LineChart>
        </ResponsiveContainer>
      </div>
      <div className='flex justify-end'>
        <ChartRangeTabs value={range} onChange={setRange} />
      </div>
    </div>
  )
}

export default EventOutcomesChart
