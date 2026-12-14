import { HugeiconsIcon } from '@hugeicons/react'
import { Cancel01Icon } from '@hugeicons/core-free-icons'
import MarketTitleLink from '../markets/MarketTitleLink'
import ExchangeCashOutButton from './ExchangeCashOutButton'
import { formatDate } from '../../utils/functions'
import { outcomeLabelClass } from '../../utils/marketDisplay'
import {
  ORDER_STATUS_BADGE,
  formatMinor,
  formatShareMinor,
  isOrderLive,
} from '../../utils/exchange'
import type {
  ExchangeOrder,
  ExchangePosition,
} from '../../types/exchange.types'

/** "Matched 40 · Unmatched 60" — the fill state of an order, in shares. */
export const FillBar = ({ order }: { order: ExchangeOrder }) => {
  const pct = order.quantity > 0 ? (order.filledQuantity / order.quantity) * 100 : 0
  const live = isOrderLive(order)
  return (
    <div className='flex flex-col gap-1'>
      <div className='h-1.5 w-full overflow-hidden rounded-full bg-hover'>
        <div className='h-full rounded-full bg-success' style={{ width: `${pct}%` }} />
      </div>
      <p className='text-xs text-neutral-10'>
        <span className='font-semibold text-success'>
          Matched {order.filledQuantity}
        </span>
        {live && order.remainingQuantity > 0 && (
          <>
            {' · '}
            <span className='font-semibold text-warning'>
              Unmatched {order.remainingQuantity}
            </span>
          </>
        )}
        {!live && order.filledQuantity < order.quantity && (
          <> · {order.quantity - order.filledQuantity} not matched</>
        )}{' '}
        of {order.quantity} shares
      </p>
    </div>
  )
}

/**
 * One Exchange order: side, outcome, fill state, price and money. A buy shows
 * what's still held for its unmatched part; a sell what it brought in.
 */
export const ExchangeOrderRow = ({
  order,
  outcomeLabel,
  marketTitle,
  onCancel,
  compact,
}: {
  order: ExchangeOrder
  outcomeLabel?: string
  marketTitle?: string
  onCancel?: (order: ExchangeOrder) => void
  /** In the market panel: no market title, tighter layout. */
  compact?: boolean
}) => {
  const badge = ORDER_STATUS_BADGE[order.status]
  const label = outcomeLabel ?? 'Outcome'
  const buy = order.side === 'BUY'
  const held = Number(order.holds.stillHeldMinor)
  return (
    <article
      className={`flex flex-col gap-2 ${compact ? 'rounded-lg border border-border p-3' : 'p-4'}`}
    >
      <div className='flex items-start justify-between gap-3'>
        <div className='min-w-0'>
          <div className='flex flex-wrap items-center gap-2'>
            <span className='text-sm font-semibold'>
              <span className='text-black'>{buy ? 'Buy' : 'Sell'} </span>
              <span className={`uppercase ${outcomeLabelClass(label)}`}>{label}</span>
            </span>
            <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${badge.className}`}>
              {badge.label}
            </span>
            {order.funding === 'BONUS' && (
              <span className='rounded-full bg-success-bg px-2 py-0.5 text-xs font-medium text-success'>
                Bonus
              </span>
            )}
          </div>
          {!compact && (
            <MarketTitleLink
              marketId={order.marketId}
              settled={false}
              className='mt-1 block max-w-md truncate text-left text-xs text-neutral-10'
            >
              {marketTitle ?? 'Market'}
            </MarketTitleLink>
          )}
        </div>
        {onCancel && isOrderLive(order) && (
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

      <FillBar order={order} />

      <div className='flex flex-wrap justify-between gap-x-4 gap-y-1 text-xs text-neutral-10'>
        <span>
          {buy ? 'Up to' : 'At least'}{' '}
          <span className='font-semibold text-black'>
            {formatShareMinor(order.limitPriceMinor)}
          </span>{' '}
          a share
          {order.averageFillPriceMinor && (
            <>
              {' · '}avg fill{' '}
              <span className='font-semibold text-black'>
                {formatShareMinor(order.averageFillPriceMinor)}
              </span>
            </>
          )}
        </span>
        <span>
          {buy ? (
            held > 0 ? (
              <>
                Held{' '}
                <span className='font-semibold text-black'>{formatMinor(held)}</span>
              </>
            ) : (
              <>
                Paid{' '}
                <span className='font-semibold text-black'>
                  {formatMinor(
                    Number(order.holds.principalUsedMinor) +
                      Number(order.holds.feeUsedMinor),
                  )}
                </span>
              </>
            )
          ) : (
            order.proceeds && (
              <>
                Received{' '}
                <span className='font-semibold text-black'>
                  {formatMinor(order.proceeds.netMinor)}
                </span>
              </>
            )
          )}
        </span>
      </div>
      <p className='text-xs text-placeholder'>{formatDate(order.createdAt)}</p>
    </article>
  )
}

const POSITION_BADGE: Record<string, { label: string; className: string }> = {
  OPEN: { label: 'Open', className: 'bg-warning/20 text-warning' },
  WON: { label: 'Won', className: 'bg-success-bg text-success' },
  LOST: { label: 'Lost', className: 'bg-error-bg text-error' },
  VOID: { label: 'Refunded', className: 'bg-hover/60 text-neutral-10' },
  CLOSED: { label: 'Cashed out', className: 'bg-hover/60 text-neutral-10' },
}

/** One Exchange position: shares held, cost, what they pay, Cash Out. */
export const ExchangePositionRow = ({
  position,
  compact,
}: {
  position: ExchangePosition
  compact?: boolean
}) => {
  const badge =
    POSITION_BADGE[position.result ?? position.status] ?? POSITION_BADGE.OPEN
  const settled = position.result != null
  const bonusFunded = position.funding === 'BONUS'
  // `netIfWonMinor` is exactly what settlement pays. On bonus positions the
  // backend still wrongly includes the stake: TEMPORARY, subtract costMinor
  // until Timi confirms the fix (follow-up PR), then use it as is.
  const toWinMinor =
    position.netIfWonMinor != null
      ? bonusFunded
        ? Math.max(Number(position.netIfWonMinor) - Number(position.costMinor), 0)
        : position.netIfWonMinor
      : position.grossEntitlementMinor
  return (
    <article
      className={`flex flex-col gap-2 ${compact ? 'rounded-lg border border-border p-3' : 'p-4'}`}
    >
      <div className='flex items-start justify-between gap-3'>
        <div className='min-w-0'>
          <div className='flex flex-wrap items-center gap-2'>
            <span
              className={`text-sm font-semibold uppercase ${outcomeLabelClass(position.outcomeLabel)}`}
            >
              {position.outcomeLabel}
            </span>
            <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${badge.className}`}>
              {badge.label}
            </span>
          </div>
          {!compact && (
            <MarketTitleLink
              marketId={position.marketId}
              settled={settled}
              className='mt-1 block max-w-md truncate text-left text-xs text-neutral-10'
            >
              {position.marketTitle}
            </MarketTitleLink>
          )}
        </div>
        {position.status === 'OPEN' && (
          <ExchangeCashOutButton position={position} className='shrink-0' />
        )}
      </div>

      <div className='grid grid-cols-2 gap-x-4 gap-y-1 text-xs sm:grid-cols-4'>
        <span className='text-neutral-10'>
          Shares{' '}
          <span className='font-semibold text-black'>{position.quantity}</span>
          {position.lockedQuantity > 0 && ` (${position.lockedQuantity} for sale)`}
        </span>
        <span className='text-neutral-10'>
          Avg{' '}
          <span className='font-semibold text-black'>
            {formatShareMinor(position.averagePriceMinor)}
          </span>
        </span>
        <span className='text-neutral-10'>
          Cost{' '}
          <span className='font-semibold text-black'>
            {formatMinor(Number(position.costMinor) + Number(position.feesMinor))}
          </span>
        </span>
        <span className='text-neutral-10'>
          {settled ? 'Returned' : bonusFunded ? 'Profit if it wins' : 'To win'}{' '}
          <span className='font-semibold text-black'>
            {formatMinor(settled ? (position.payoutMinor ?? 0) : toWinMinor)}
          </span>
        </span>
      </div>
      {!settled && (
        <p className='text-xs text-neutral-10'>
          {/* `netIfWonMinor` is exactly what settlement pays; older servers
              only send the gross figure. */}
          {position.netIfWonMinor != null
            ? Number(position.exchangeCommissionIfWonMinor ?? 0) > 0
              ? `After charges, including ${formatMinor(position.exchangeCommissionIfWonMinor)} Exchange commission.`
              : 'After charges.'
            : 'Before commission on profit.'}
          {position.soldQuantity > 0 &&
            ` Sold ${position.soldQuantity} shares for ${formatMinor(position.soldNetMinor)}.`}
        </p>
      )}
      {settled && (Number(position.winningsCommissionMinor) > 0 || Number(position.exchangeCommissionMinor) > 0) && (
        <p className='text-xs text-neutral-10'>
          After{' '}
          {[
            Number(position.winningsCommissionMinor) > 0 &&
              `${formatMinor(position.winningsCommissionMinor)} commission on profit`,
            Number(position.exchangeCommissionMinor) > 0 &&
              `${formatMinor(position.exchangeCommissionMinor)} Exchange commission`,
          ]
            .filter(Boolean)
            .join(' and ')}
          .
        </p>
      )}
    </article>
  )
}
