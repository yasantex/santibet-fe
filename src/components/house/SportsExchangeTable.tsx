import { HugeiconsIcon } from '@hugeicons/react'
import { InformationCircleIcon } from '@hugeicons/core-free-icons'
import TeamLogo from '../markets/TeamLogo'
import { useOddsFormat } from '../../hooks/useOddsFormat'
import { formatCompactMinor } from '../../utils/exchange'
import { oddsLabel, suspensionText } from '../../utils/house'
import { findTeam } from '../../utils/marketDisplay'
import type { UiMarket } from '../../types/market.types'
import type { BackLay, BookExchangeSide, MarketBookView } from '../../types/house.types'

const Cell = ({
  side,
  price,
  active,
  disabled,
  onClick,
}: {
  side: BackLay
  price?: BookExchangeSide
  active: boolean
  disabled: boolean
  onClick: () => void
}) => {
  const { format } = useOddsFormat()
  const back = side === 'BACK'
  const tone = active
    ? back
      ? 'bg-success text-white'
      : 'bg-error text-white'
    : back
      ? 'bg-market-success text-success hover:bg-success hover:text-white'
      : 'bg-market-error text-error hover:bg-error hover:text-white'
  const amount = Number(price?.amountMinor ?? 0)
  return (
    <button
      type='button'
      onClick={onClick}
      disabled={disabled}
      className={`flex min-h-14 w-full flex-col items-center justify-center rounded-lg px-1 py-1.5 transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${tone}`}
    >
      <span className='text-base font-bold leading-tight'>
        {price?.odds ? oddsLabel(price.odds, format) : '—'}
      </span>
      <span className='text-[11px] font-medium opacity-80'>
        {amount > 0 ? formatCompactMinor(amount) : price?.odds ? '' : 'Set odds'}
      </span>
    </button>
  )
}

/**
 * The sports Exchange as on the design: each outcome with the best odds to
 * Back (and the stake there), the best odds to Lay, and what's available.
 * Tapping a cell puts that side in the slip; an empty cell still opens the
 * slip so the customer can ask their own odds.
 */
const SportsExchangeTable = ({
  title,
  market,
  book,
  selected,
  onPick,
  ai = false,
}: {
  title: string
  market: UiMarket
  book: MarketBookView
  /** An AI market: the guide price is the market's current chance, and
   *  SantiBet never matches orders (no Hybrid), so they wait for a player. */
  ai?: boolean
  selected?: { outcomeId: string; side: BackLay }
  onPick: (outcomeId: string, side: BackLay) => void
}) => {
  const open = book.status === 'OPEN'
  return (
    <section className='flex flex-col gap-3 rounded-2xl border border-border bg-card p-4'>
      <div className='flex items-center gap-2'>
        <h2 className='text-base font-bold text-black'>{title} – Exchange</h2>
        <span
          title='Odds other customers are offering. SantiBet doesn’t take the other side.'
          className='text-neutral-10'
        >
          <HugeiconsIcon icon={InformationCircleIcon} size={16} />
        </span>
      </div>
      {!open && (
        <p className='rounded-lg bg-warning/10 px-3 py-2 text-xs font-medium text-black'>
          {suspensionText(book.suspensionReason)}.
        </p>
      )}
      <div className='-mx-1.5'>
        <table className='w-full table-fixed border-separate border-spacing-1.5 text-sm'>
          <thead>
            <tr className='text-xs'>
              <th className='text-left font-semibold text-neutral-10'>Outcome</th>
              <th className='w-[27%] rounded-lg bg-success py-1.5 font-semibold text-white sm:w-[24%]'>
                Back (Buy)
              </th>
              <th className='w-[27%] rounded-lg bg-error py-1.5 font-semibold text-white sm:w-[24%]'>
                Lay (Sell)
              </th>
              <th className='w-[16%] text-right font-semibold text-neutral-10'>
                <span className='sm:hidden'>Avail.</span>
                <span className='hidden sm:inline'>Available</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {book.outcomes.map((o) => {
              const ex = o.exchange
              const available =
                Number(ex?.backAvailableMinor ?? 0) + Number(ex?.layAvailableMinor ?? 0)
              const sel = selected?.outcomeId === o.outcomeId ? selected.side : null
              return (
                <tr key={o.outcomeId}>
                  <td className='pr-1'>
                    <span className='flex min-w-0 items-center gap-2 font-bold text-black'>
                      <TeamLogo team={findTeam(market.teams, o.label)} size={20} />
                      <span className='min-w-0'>
                        <span className='block truncate' title={o.label}>
                          {o.label}
                        </span>
                        {ex?.referenceProbability != null && (
                          <span className='block text-[11px] font-medium text-neutral-10'>
                            {ai ? 'Guide' : 'Ref'} {Math.round(ex.referenceProbability * 100)}%
                          </span>
                        )}
                      </span>
                    </span>
                  </td>
                  <td>
                    <Cell
                      side='BACK'
                      price={ex?.bestBack}
                      active={sel === 'BACK'}
                      disabled={!open}
                      onClick={() => onPick(o.outcomeId, 'BACK')}
                    />
                  </td>
                  <td>
                    <Cell
                      side='LAY'
                      price={ex?.bestLay}
                      active={sel === 'LAY'}
                      disabled={!open}
                      onClick={() => onPick(o.outcomeId, 'LAY')}
                    />
                  </td>
                  <td className='text-right font-semibold text-black'>
                    {available > 0 ? formatCompactMinor(available) : '—'}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <p className='text-xs text-neutral-10'>
        Back: you win if it happens. Lay: you win if it doesn’t.{' '}
        {ai
          ? '“Guide” is the market’s current chance. Your order waits until another customer matches it.'
          : '“Ref” is the bookmaker chance with their margin removed.'}
      </p>
    </section>
  )
}

export default SportsExchangeTable
