import { HugeiconsIcon } from '@hugeicons/react'
import { Cancel01Icon } from '@hugeicons/core-free-icons'
import { formatDate } from '../../utils/functions'
import { formatMinor, ORDER_STATUS_BADGE } from '../../utils/exchange'
import { formatOdds } from '../../utils/odds'
import BetKindBadge from '../bets/BetKindBadge'
import { isSportsOrderLive } from '../../utils/house'
import type { SportsExchangeOrder } from '../../types/house.types'

/**
 * The matched / unmatched split of an Exchange order. Under Hybrid Matching
 * the matched part is split again: with customers, and by SantiBet.
 */
export const SportsFillSplit = ({ order }: { order: SportsExchangeOrder }) => {
  const stake = Number(order.stakeMinor) || 0
  const byCustomers = Number(order.matchedByCustomersStakeMinor) || 0
  const bySantiBet = Number(order.matchedBySantiBetStakeMinor) || 0
  const unmatched = Number(order.unmatchedStakeMinor) || 0
  const pct = (n: number) => (stake > 0 ? `${(n / stake) * 100}%` : '0%')
  return (
    <div className='flex flex-col gap-1'>
      <div className='flex h-1.5 w-full overflow-hidden rounded-full bg-hover'>
        <div className='h-full bg-success' style={{ width: pct(byCustomers) }} />
        <div className='h-full bg-brand-green' style={{ width: pct(bySantiBet) }} />
      </div>
      <p className='flex flex-wrap gap-x-3 text-xs text-neutral-10'>
        <span>
          Matched with customers{' '}
          <span className='font-semibold text-success'>{formatMinor(byCustomers)}</span>
        </span>
        {bySantiBet > 0 && (
          <span>
            Matched by SantiBet{' '}
            <span className='font-semibold text-black'>{formatMinor(bySantiBet)}</span>
          </span>
        )}
        {unmatched > 0 && (
          <span>
            Unmatched{' '}
            <span className='font-semibold text-warning'>{formatMinor(unmatched)}</span>
          </span>
        )}
      </p>
    </div>
  )
}

/** One back/lay order: side, outcome, odds, stake, fill split, net payout. */
const SportsOrderRow = ({
  order,
  marketTitle,
  onCancel,
  compact,
  showKind,
}: {
  order: SportsExchangeOrder
  marketTitle?: string
  onCancel?: (o: SportsExchangeOrder) => void
  compact?: boolean
  /** In a list with other kinds of bet: say it's an Exchange one. */
  showKind?: boolean
}) => {
  const badge = ORDER_STATUS_BADGE[order.status]
  const back = order.side === 'BACK'
  const matched = Number(order.matchedStakeMinor) > 0
  return (
    <article
      className={`flex flex-col gap-2 ${compact ? 'rounded-lg border border-border bg-white p-3' : 'p-4'}`}
    >
      <div className='flex items-start justify-between gap-3'>
        <div className='min-w-0'>
          <div className='flex flex-wrap items-center gap-2'>
            <span
              className={`rounded px-1.5 py-0.5 text-[11px] font-bold uppercase ${
                back ? 'bg-market-success text-success' : 'bg-market-error text-error'
              }`}
            >
              {back ? 'Back' : 'Lay'}
            </span>
            <span className='text-sm font-semibold text-black'>{order.outcome}</span>
            <span className='text-sm font-semibold text-neutral-10'>
              @ {formatOdds(order.limitOdds)}
            </span>
            <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${badge.className}`}>
              {badge.label}
            </span>
            {showKind && <BetKindBadge kind='EXCHANGE' />}
            {order.funding === 'BONUS' && (
              <span className='rounded-full bg-success-bg px-2 py-0.5 text-xs font-medium text-success'>
                Bonus
              </span>
            )}
          </div>
          {!compact && marketTitle && (
            <p className='mt-1 max-w-md truncate text-xs text-neutral-10'>{marketTitle}</p>
          )}
        </div>
        {onCancel && isSportsOrderLive(order) && (
          <button
            type='button'
            onClick={() => onCancel(order)}
            className='flex shrink-0 items-center gap-1 rounded-full border border-error px-3 py-1 text-xs font-semibold text-error hover:bg-market-error'
          >
            <HugeiconsIcon icon={Cancel01Icon} size={14} />
            Cancel unmatched
          </button>
        )}
      </div>

      <SportsFillSplit order={order} />

      <div className='flex flex-wrap justify-between gap-x-4 gap-y-1 text-xs text-neutral-10'>
        <span>
          {back ? 'Stake' : 'Backer’s stake'}{' '}
          <span className='font-semibold text-black'>{formatMinor(order.stakeMinor)}</span>
          {!back && order.liabilityMinor && (
            <>
              {' · '}liability{' '}
              <span className='font-semibold text-black'>
                {formatMinor(order.liabilityMinor)}
              </span>
            </>
          )}
        </span>
        {matched && (
          <span>
            {/* A bonus bet pays the profit only: the bonus is used up. */}
            {order.funding === 'BONUS' ? 'Profit' : 'Pays'}{' '}
            <span className='font-semibold text-black'>{formatMinor(order.netPayoutMinor)}</span>{' '}
            if it {back ? 'wins' : 'loses'}
          </span>
        )}
      </div>
      {order.conditional && (
        <p className='text-[11px] text-neutral-10'>
          The unmatched part isn’t a bet until someone matches it.
        </p>
      )}
      <p className='text-xs text-placeholder'>{formatDate(order.createdAt)}</p>
    </article>
  )
}

export default SportsOrderRow
