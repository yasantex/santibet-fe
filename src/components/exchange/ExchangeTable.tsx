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
        ? 'border-2 border-brand-green bg-brand-green text-black dark:text-text-black!'
        : muted
          ? 'border-2 border-transparent bg-white text-black hover:border-brand-green'
          : 'border-2 border-transparent bg-brand-green/25 text-black hover:bg-brand-green'
      : 'bg-hover text-neutral-10'
  return (
    <button
      type='button'
      onClick={onClick}
      disabled={!onClick}
      title={title}
      className={`flex min-h-14 w-full flex-col items-center justify-center rounded-lg px-1 py-1.5 transition-colors outline-none focus-visible:ring-2 focus-visible:ring-black ${toneClass} ${
        onClick ? 'cursor-pointer' : 'cursor-default'
      }`}
    >
      {priceMinor ? (
        <>
          <span className='text-base font-bold leading-tight'>{main}</span>
          <span className='text-[11px] font-medium text-neutral-10'>
            {amountMinor > 0 ? formatCompactMinor(amountMinor) : 'Reference price'}
          </span>
        </>
      ) : (
        <span className='text-xs font-medium opacity-70'>{tone === 'sell' ? 'No buyers yet' : '—'}</span>
      )}
    </button>
  )
}

/** Best offer, best bid and total on offer for one row. */
const rowDepth = (row: ExchangeTableRow) => {
  const ex = row.exchange
  const book = ex?.book?.outcomes.find((o) => o.outcomeId === row.outcomeId)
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
  return {
    ex,
    unit: ex?.payoutUnitMinor ?? '10000',
    shown: ex ? outcomeDisplayPrice(ex, row.outcomeId) : null,
    best,
    bid,
    onOffer,
    open: ex?.state === 'TRADING_OPEN',
  }
}

const Header = ({ title }: { title: string }) => (
  <div className='flex items-center gap-2'>
    <h2 className='text-base font-bold text-black'>{title} – Exchange</h2>
    <span
      title='Prices other customers are offering. SantiBet never takes the other side.'
      className='text-neutral-10'
    >
      <HugeiconsIcon icon={InformationCircleIcon} size={16} />
    </span>
  </div>
)

/**
 * The Exchange as a table (as on the design): each outcome with the best
 * price to Buy now and the amount on offer, the best price someone is
 * waiting to buy at (what a seller gets), and the total on offer. Tapping a
 * Buy price puts that outcome in the slip.
 *
 * While nobody has offered or bid anything, the Sell and Available columns
 * would be all dashes, so a simpler list is shown instead: each outcome with
 * its reference price to start from.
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
}) => {
  const depth = rows.map((row) => ({ row, ...rowDepth(row) }))
  const empty = depth.every((d) => !d.best && !d.bid)

  if (empty) {
    return (
      <section className='flex flex-col gap-3 rounded-2xl border border-border bg-card p-4'>
        <Header title={title} />
        <div className='rounded-lg bg-white px-3 py-2.5 text-xs text-neutral-10'>
          <span className='font-semibold text-black'>No offers yet.</span> Prices
          below are reference prices. Pick an outcome to place the first order
          and other customers can match it.
        </div>
        <ul className='flex flex-col gap-1.5'>
          {depth.map(({ row, shown, unit, open }) => (
            <li key={row.key} className='flex items-center gap-3'>
              <span className='flex min-w-0 flex-1 items-center gap-2 text-sm font-bold text-black'>
                <TeamLogo team={row.team} size={20} />
                <span className='min-w-0 truncate' title={row.label}>
                  {row.label}
                </span>
              </span>
              <div className='w-32 shrink-0 sm:w-40'>
                <Cell
                  priceMinor={shown?.priceMinor ?? null}
                  amountMinor={0}
                  payoutUnitMinor={unit}
                  tone='buy'
                  muted
                  active={row.key === selectedKey}
                  onClick={open ? () => onPick(row) : undefined}
                />
              </div>
            </li>
          ))}
        </ul>
      </section>
    )
  }

  return (
    <section className='flex flex-col gap-3 rounded-2xl border border-border bg-card p-4'>
      <Header title={title} />
      <div className='-mx-1.5'>
        <table className='w-full table-fixed border-separate border-spacing-1.5 text-sm'>
          <thead>
            <tr className='text-xs'>
              <th className='text-left font-semibold text-neutral-10'>Outcome</th>
              <th className='w-[27%] rounded-lg bg-brand-green py-1.5 font-semibold text-black sm:w-[24%] dark:text-text-black!'>
                Buy
              </th>
              <th className='w-[27%] rounded-lg bg-black py-1.5 font-semibold text-white sm:w-[24%]'>
                Sell
              </th>
              <th className='w-[16%] text-right font-semibold text-neutral-10 sm:w-[16%]'>
                <span className='sm:hidden'>Avail.</span>
                <span className='hidden sm:inline'>Available</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {depth.map(({ row, shown, unit, best, bid, onOffer, open }) => (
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
            ))}
          </tbody>
        </table>
      </div>
      <p className='text-xs text-neutral-10'>
        White prices are reference prices: nobody is offering that outcome yet.
        Tap a Buy price to add it to your slip.
      </p>
    </section>
  )
}

export default ExchangeTable
