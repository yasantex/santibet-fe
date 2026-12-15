import { useOddsFormat } from '../../hooks/useOddsFormat'
import { formatShareMinor, shareOdds, sharePercent } from '../../utils/exchange'
import { formatOdds } from '../../utils/odds'
import type { ExchangeBookOutcome, ExchangeLevel } from '../../types/exchange.types'

const DEPTH = 5

const priceText = (
  priceMinor: string,
  payoutUnitMinor: string,
  format: 'odds' | 'percent',
) =>
  format === 'odds'
    ? formatOdds(shareOdds(priceMinor, payoutUnitMinor))
    : `${formatShareMinor(priceMinor)} · ${Math.round(sharePercent(priceMinor, payoutUnitMinor))}%`

const Side = ({
  title,
  hint,
  levels,
  payoutUnitMinor,
  tone,
  onPick,
}: {
  title: string
  hint: string
  levels: ExchangeLevel[]
  payoutUnitMinor: string
  tone: 'buy' | 'wait'
  onPick?: (priceMinor: string) => void
}) => {
  const { format } = useOddsFormat()
  const max = Math.max(1, ...levels.map((l) => l.quantity))
  return (
    <div className='flex min-w-0 flex-1 flex-col gap-1'>
      <div className='flex items-baseline justify-between gap-2 px-1'>
        <span className='text-xs font-semibold text-black'>{title}</span>
        <span className='text-[10px] text-neutral-10'>Shares</span>
      </div>
      {levels.length === 0 ? (
        <p className='rounded-md bg-hover/60 px-2 py-3 text-center text-xs text-neutral-10'>
          {hint}
        </p>
      ) : (
        levels.slice(0, DEPTH).map((l) => (
          <button
            key={l.priceMinor}
            type='button'
            disabled={!onPick}
            onClick={() => onPick?.(l.priceMinor)}
            className={`relative flex items-center justify-between overflow-hidden rounded-md px-2 py-1.5 text-xs ${
              onPick ? 'cursor-pointer hover:bg-hover' : 'cursor-default'
            }`}
          >
            <span
              aria-hidden
              className={`absolute inset-y-0 left-0 ${
                tone === 'buy' ? 'bg-market-success' : 'bg-market-error'
              }`}
              style={{ width: `${(l.quantity / max) * 100}%` }}
            />
            <span
              className={`relative font-semibold ${
                tone === 'buy' ? 'text-success' : 'text-error'
              }`}
            >
              {priceText(l.priceMinor, payoutUnitMinor, format)}
            </span>
            <span className='relative font-medium text-black'>
              {l.quantity.toLocaleString()}
            </span>
          </button>
        ))
      )}
    </div>
  )
}

/**
 * The book for one outcome: shares on offer now (cheapest first — tap one to
 * buy at that price) beside customers waiting to buy (highest first).
 */
const ExchangeOrderBook = ({
  outcome,
  payoutUnitMinor,
  onPickPrice,
}: {
  outcome?: ExchangeBookOutcome
  payoutUnitMinor: string
  onPickPrice?: (priceMinor: string) => void
}) => {
  const available = [...(outcome?.available ?? [])].sort(
    (a, b) => Number(a.priceMinor) - Number(b.priceMinor),
  )
  const resting = [...(outcome?.resting ?? [])].sort(
    (a, b) => Number(b.priceMinor) - Number(a.priceMinor),
  )
  return (
    <div className='flex gap-3'>
      <Side
        title='Buy now'
        hint='No shares on offer yet'
        levels={available}
        payoutUnitMinor={payoutUnitMinor}
        tone='buy'
        onPick={onPickPrice}
      />
      <Side
        title='Waiting to buy'
        hint='No one waiting yet'
        levels={resting}
        payoutUnitMinor={payoutUnitMinor}
        tone='wait'
      />
    </div>
  )
}

export default ExchangeOrderBook
