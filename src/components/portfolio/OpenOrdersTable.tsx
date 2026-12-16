import { useState } from 'react'
import { isAxiosError } from 'axios'
import ConfirmationModal from '../globals/ConfirmationModal'
import MarketTitleLink from '../markets/MarketTitleLink'
import { MarketThumb, OutcomeChip } from './PortfolioBits'
import { useCancelBet } from '../../data_layer/bets'
import {
  betPriceLabel,
  formatCurrency,
  timeAgo,
  toMajorUnits,
} from '../../utils/functions'
import { showSuccessToast, showWarningToast } from '../../utils/toastUtils'
import BetKindBadge from '../bets/BetKindBadge'
import BonusBetBadge from '../bonus/BonusBetBadge'
import {
  useCancelExchangeOrder,
  type ExchangeNames,
} from '../../data_layer/exchange'
import type { MyExchangeOrder } from '../../data_layer/exchangeOrders'
import {
  exchangeError,
  formatMinor,
  formatShareMinor,
} from '../../utils/exchange'
import { formatOdds } from '../../utils/odds'
import type { Bet } from '../../types/bet.types'

// Market | Filled | Amount | Placed | Cancel
const GRID =
  'md:grid-cols-[minmax(0,2.6fr)_minmax(0,0.8fr)_minmax(0,1fr)_minmax(0,0.8fr)_6rem]'

// The API cancels resting bets only: OPEN and PENDING.
const isCancelable = (bet: Bet) =>
  bet.status === 'OPEN' || bet.status === 'PENDING'

/** The unmatched rest of an Exchange order. What matched is on the Open tab. */
const ExchangeOrderRow = ({
  item: { order, sports },
  names,
  onCancel,
}: {
  item: MyExchangeOrder
  names: ExchangeNames
  onCancel: () => void
}) => {
  const title = names.market(order.marketId) ?? 'Market'
  const buy = order.side === 'BUY'
  return (
    <div
      className={`grid grid-cols-3 items-center gap-x-3 gap-y-3 rounded-xl bg-card p-3 md:gap-y-0 ${GRID}`}
    >
      <div className='col-span-3 flex min-w-0 items-center gap-3 md:col-span-1'>
        <MarketThumb title={title} />
        <div className='flex min-w-0 flex-col gap-1'>
          {/* Placed at odds, it trades on a hidden contract with no page. */}
          <MarketTitleLink
            marketId={order.marketId}
            settled={!!sports}
            className='truncate text-left text-sm font-semibold text-black'
          >
            {title}
          </MarketTitleLink>
          <div className='flex flex-wrap items-center gap-2'>
            <OutcomeChip
              label={
                sports
                  ? `${sports.side === 'LAY' ? 'Lay ' : ''}${sports.outcome}`
                  : (names.outcome(order.outcomeId) ?? 'Outcome')
              }
              price={
                sports
                  ? formatOdds(sports.limitOdds)
                  : formatShareMinor(order.limitPriceMinor)
              }
            />
            {!sports && (
              <span className='text-xs text-neutral-10'>
                {buy ? 'Buy' : 'Sell'} {order.remainingQuantity.toLocaleString()}{' '}
                shares
              </span>
            )}
            <span className='rounded-full bg-warning/20 px-2 py-0.5 text-xs font-medium text-warning'>
              Waiting to match
            </span>
            <BetKindBadge kind='EXCHANGE' />
            {order.funding === 'BONUS' && <BonusBetBadge />}
          </div>
        </div>
      </div>
      <span className='text-sm text-neutral-10'>
        {order.quantity > 0
          ? `${Math.round((order.filledQuantity / order.quantity) * 100)}%`
          : '-'}
      </span>
      {/* What's still held for the unmatched part; a sell holds shares. */}
      <span className='text-sm font-semibold text-black'>
        {buy ? formatMinor(order.holds.stillHeldMinor) : '-'}
      </span>
      <span className='text-sm text-neutral-10'>{timeAgo(order.createdAt)}</span>
      <div className='col-span-3 flex justify-end md:col-span-1'>
        <button
          type='button'
          onClick={onCancel}
          className='rounded-full border border-error px-3 py-1.5 text-xs font-semibold text-error hover:bg-market-error'
        >
          Cancel
        </button>
      </div>
    </div>
  )
}

/** Resting (unmatched) orders, Polymarket's "Open" tab. */
const OpenOrdersTable = ({
  orders,
  exchangeOrders,
  names,
}: {
  orders: Bet[]
  exchangeOrders: MyExchangeOrder[]
  names: ExchangeNames
}) => {
  const [exchangeToCancel, setExchangeToCancel] = useState<MyExchangeOrder | null>(null)
  const { mutateAsync: cancelExchange, isPending: cancellingExchange } =
    useCancelExchangeOrder()
  const handleExchangeCancel = async () => {
    if (!exchangeToCancel) return
    try {
      await cancelExchange(exchangeToCancel.id)
      showSuccessToast('Unmatched part cancelled')
      setExchangeToCancel(null)
    } catch (error) {
      showWarningToast(exchangeError(error, 'Unable to cancel order').message)
    }
  }
  const [toCancel, setToCancel] = useState<Bet | null>(null)
  const { mutateAsync: cancelBet, isPending } = useCancelBet(toCancel?.id ?? '')

  const handleCancel = async () => {
    try {
      await cancelBet()
      showSuccessToast('Order cancelled')
      setToCancel(null)
    } catch (error) {
      showWarningToast(
        isAxiosError(error)
          ? (error.response?.data?.message ?? 'Unable to cancel order')
          : 'Unable to cancel order',
      )
    }
  }

  return (
    <div className='flex flex-col gap-2'>
      <div
        className={`hidden gap-x-3 px-3 pb-1 text-xs font-medium text-neutral-10 md:grid ${GRID}`}
      >
        <span>Event / Your Pick</span>
        <span>Filled</span>
        <span>Amount</span>
        <span>Placed</span>
        <span />
      </div>
      {exchangeOrders.map((item) => (
        <ExchangeOrderRow
          key={item.id}
          item={item}
          names={names}
          onCancel={() => setExchangeToCancel(item)}
        />
      ))}
      {orders.map((bet) => {
        const title = bet.market?.title ?? 'Market'
        const shares = Number(bet.shares) || 0
        const filled = Number(bet.filledShares) || 0
        return (
          <div
            key={bet.id}
            className={`grid grid-cols-3 items-center gap-x-3 gap-y-3 rounded-xl bg-card p-3 md:gap-y-0 ${GRID}`}
          >
            <div className='col-span-3 flex min-w-0 items-center gap-3 md:col-span-1'>
              <MarketThumb imageUrl={bet.market?.imageUrl} title={title} />
              <div className='flex min-w-0 flex-col gap-1'>
                <MarketTitleLink
                  marketId={bet.marketId}
                  marketStatus={bet.market?.status}
                  settled={false}
                  className='truncate text-left text-sm font-semibold text-black'
                >
                  {title}
                </MarketTitleLink>
                <div className='flex items-center gap-2'>
                  <OutcomeChip
                    label={bet.outcomeLabel ?? 'Outcome'}
                    price={betPriceLabel(bet)}
                  />
                  <span className='text-xs text-neutral-10 capitalize'>
                    {bet.type}
                  </span>
                </div>
              </div>
            </div>
            <span className='text-sm text-neutral-10'>
              {shares > 0 ? `${Math.round((filled / shares) * 100)}%` : '-'}
            </span>
            <span className='text-sm font-semibold text-black'>
              {formatCurrency(toMajorUnits(bet.stake.amount))}
            </span>
            <span className='text-sm text-neutral-10'>{timeAgo(bet.createdAt)}</span>
            <div className='col-span-3 flex justify-end md:col-span-1'>
              {isCancelable(bet) && (
                <button
                  type='button'
                  onClick={() => setToCancel(bet)}
                  className='rounded-full border border-error px-3 py-1.5 text-xs font-semibold text-error hover:bg-market-error'
                >
                  Cancel
                </button>
              )}
            </div>
          </div>
        )
      })}

      <ConfirmationModal
        open={Boolean(exchangeToCancel)}
        title='Cancel the unmatched part?'
        description={
          exchangeToCancel?.order.side === 'SELL'
            ? 'Shares already sold stay sold. The unsold shares stay yours.'
            : 'Anything already matched stands. The money held for the unmatched part comes back now.'
        }
        confirmText='Cancel unmatched'
        isConfirming={cancellingExchange}
        onClose={() => setExchangeToCancel(null)}
        onConfirm={handleExchangeCancel}
      />
      <ConfirmationModal
        open={Boolean(toCancel)}
        title='Cancel order?'
        description='This cancels your unmatched order and returns your stake.'
        confirmText='Cancel order'
        isConfirming={isPending}
        onClose={() => setToCancel(null)}
        onConfirm={handleCancel}
      />
    </div>
  )
}

export default OpenOrdersTable
