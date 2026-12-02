import { HugeiconsIcon } from '@hugeicons/react'
import { InformationCircleIcon } from '@hugeicons/core-free-icons'
import TeamLogo from '../markets/TeamLogo'
import { useOddsFormat } from '../../hooks/useOddsFormat'
import {
  formatCompactMinor,
  outcomeDisplayPrice,
  sharePriceLabels,
} from '../../utils/exchange'
import type { EventTeam } from '../../types/market.types'
import type { ExchangeMarket } from '../../types/exchange.types'

/** One row: an outcome of an Exchange market (or a choice's Yes side). */
export interface ExchangeTableRow {
  key: string
  label: string
  team?: EventTeam | null
  marketId: string
  outcomeId: string
  exchange?: ExchangeMarket | null
}

const Cell = ({
  priceMinor,
  amountMinor,
  payoutUnitMinor,
  tone,
  active,
  onClick,
  muted,
  title,
}: {
  priceMinor: string | null
  amountMinor: number
  payoutUnitMinor: string
  tone: 'buy' | 'sell'
  active?: boolean
  onClick?: () => void
  muted?: boolean
  title?: string
}) => {
  const { format } = useOddsFormat()
  const { main } = sharePriceLabels(priceMinor, payoutUnitMinor, format)
  const toneClass =
    tone === 'buy'
      ? active
        ? 'bg-success text-white'
        : 'bg-market-success text-success hover:bg-success hover:text-white'
      : 'bg-market-error text-error'
  return (
    <button
      type='button'
      onClick={onClick}
      disabled={!onClick}
      title={title}
      className={`flex min-h-14 w-full flex-col items-center justify-center rounded-lg px-1 py-1.5 transition-colors ${toneClass} ${
        onClick ? 'cursor-pointer' : 'cursor-default'
      } ${muted ? 'opacity-60' : ''}`}
    >
      {priceMinor ? (
        <>
          <span className='text-base font-bold leading-tight'>{main}</span>
          <span className='text-[11px] font-medium opacity-80'>
            {amountMinor > 0 ? formatCompactMinor(amountMinor) : 'Reference'}
          </span>
        </>
      ) : (
        <span className='text-base font-bold'>—</span>
      )}
    </button>
  )
}

/**
 * The Exchange as a table (as on the design): each outcome with the best
 * price to Buy now and the amount on offer, the best price someone is
 * waiting to buy at (what a seller gets), and the total on offer. Tapping a
 * Buy price puts that outcome in the slip.
 */
const ExchangeTable = ({
  title,
  rows,
  selectedKey,
  onPick,
}: {
  title: string
  rows: ExchangeTableRow[]
  selectedKey?: string
  onPick: (row: ExchangeTableRow) => void
}) => (
  <section className='flex flex-col gap-3 rounded-2xl border border-border bg-card p-4'>
    <div className='flex items-center gap-2'>
      <h2 className='text-base font-bold text-black'>{title} – Exchange</h2>
      <span
        title='Prices other customers are offering. SantiBet never takes the other side.'
        className='text-neutral-10'
      >
        <HugeiconsIcon icon={InformationCircleIcon} size={16} />
      </span>
    </div>
    <div className='-mx-1.5'>
      <table className='w-full table-fixed border-separate border-spacing-1.5 text-sm'>
        <thead>
          <tr className='text-xs'>
            <th className='text-left font-semibold text-neutral-10'>Outcome</th>
            <th className='w-[27%] rounded-lg bg-success py-1.5 font-semibold text-white sm:w-[24%]'>
              Buy
            </th>
            <th className='w-[27%] rounded-lg bg-error py-1.5 font-semibold text-white sm:w-[24%]'>
              Sell
            </th>
            <th className='w-[16%] text-right font-semibold text-neutral-10 sm:w-[16%]'>
              <span className='sm:hidden'>Avail.</span>
              <span className='hidden sm:inline'>Available</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const ex = row.exchange
            const book = ex?.book?.outcomes.find((o) => o.outcomeId === row.outcomeId)
            const unit = ex?.payoutUnitMinor ?? '10000'
            const shown = ex ? outcomeDisplayPrice(ex, row.outcomeId) : null
            const best = [...(book?.available ?? [])].sort(
              (a, b) => Number(a.priceMinor) - Number(b.priceMinor),
            )[0]
            const bid = [...(book?.resting ?? [])].sort(
              (a, b) => Number(b.priceMinor) - Number(a.priceMinor),
            )[0]
            const onOffer = (book?.available ?? []).reduce(
              (sum, l) => sum + l.quantity * Number(l.priceMinor),
              0,
            )
            const open = ex?.state === 'TRADING_OPEN'
            return (
              <tr key={row.key}>
                <td className='pr-1'>
                  <span className='flex min-w-0 items-center gap-2 font-bold text-black'>
                    <TeamLogo team={row.team} size={20} />
                    <span className='min-w-0 truncate' title={row.label}>
                      {row.label}
                    </span>
                  </span>
                </td>
                <td>
                  <Cell
                    priceMinor={best?.priceMinor ?? shown?.priceMinor ?? null}
                    amountMinor={best ? best.quantity * Number(best.priceMinor) : 0}
                    payoutUnitMinor={unit}
                    tone='buy'
                    muted={!best}
                    active={row.key === selectedKey}
                    onClick={open ? () => onPick(row) : undefined}
                  />
                </td>
                <td>
                  <Cell
                    priceMinor={bid?.priceMinor ?? null}
                    amountMinor={bid ? bid.quantity * Number(bid.priceMinor) : 0}
                    payoutUnitMinor={unit}
                    tone='sell'
                    title='What customers are waiting to pay. Sell shares you hold with Cash Out.'
                  />
                </td>
                <td className='text-right font-semibold text-black'>
                  {onOffer > 0 ? formatCompactMinor(onOffer) : '—'}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
    <p className='text-xs text-neutral-10'>
      Faded prices are the reference price until someone offers shares. Tap a
      Buy price to add it to your slip.
    </p>
  </section>
)

export default ExchangeTable
