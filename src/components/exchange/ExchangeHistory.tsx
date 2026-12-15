import { useEffect, useMemo, useRef, useState } from 'react'
import ConfirmationModal from '../globals/ConfirmationModal'
import { ExchangeOrderRow, ExchangePositionRow } from './ExchangeRows'
import {
  EXCHANGE_BOOK_POLL_MS,
  useCancelExchangeOrder,
  useExchangeMarkets,
  useExchangeOrders,
  useExchangePositions,
  type ExchangeOrderFilter,
} from '../../data_layer/exchange'
import { exchangeError } from '../../utils/exchange'
import SportsOrderRow from '../house/SportsOrderRow'
import {
  useCancelSportsExchangeOrder,
  useSportsExchangeOrders,
} from '../../data_layer/house'
import { betError } from '../../utils/house'
import type { SportsExchangeOrder } from '../../types/house.types'
import { showSuccessToast, showWarningToast } from '../../utils/toastUtils'
import type { ExchangeOrder } from '../../types/exchange.types'

const ORDER_FILTERS: { value: ExchangeOrderFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'live', label: 'Waiting to match' },
  { value: 'ended', label: 'Ended' },
]

const Skeleton = () => (
  <div className='flex flex-col gap-3 p-4'>
    {Array.from({ length: 3 }).map((_, i) => (
      <div key={i} className='h-16 animate-pulse rounded-lg bg-hover' />
    ))}
  </div>
)

/**
 * My Bets → Exchange: positions (shares held, with Cash Out) and orders (how
 * much matched, what's still waiting, cancel the unmatched part).
 */
const ExchangeHistory = () => {
  const [filter, setFilter] = useState<ExchangeOrderFilter>('all')
  const [toCancel, setToCancel] = useState<ExchangeOrder | null>(null)
  const sentinelRef = useRef<HTMLDivElement>(null)

  const { positions, isLoading: positionsLoading } = useExchangePositions(undefined, {
    refetchMs: EXCHANGE_BOOK_POLL_MS * 3,
  })
  const {
    orders,
    isLoading: ordersLoading,
    hasNextPage,
    isFetchingNextPage,
    fetchNextPage,
  } = useExchangeOrders({
    status: filter,
    limit: 20,
    refetchMs: filter === 'ended' ? false : EXCHANGE_BOOK_POLL_MS * 2,
  })
  const { mutateAsync: cancelOrder, isPending: cancelling } = useCancelExchangeOrder()

  // Sports back/lay bets (v3.5) list separately.
  const sports = useSportsExchangeOrders({
    status: filter === 'live' ? 'open' : filter === 'ended' ? 'closed' : 'all',
    limit: 20,
    refetchMs: filter === 'ended' ? false : EXCHANGE_BOOK_POLL_MS * 2,
  })
  const [sportsToCancel, setSportsToCancel] = useState<SportsExchangeOrder | null>(null)
  const { mutateAsync: cancelSports, isPending: cancellingSports } =
    useCancelSportsExchangeOrder()
  const handleSportsCancel = async () => {
    if (!sportsToCancel) return
    try {
      await cancelSports(sportsToCancel.orderId)
      showSuccessToast('Unmatched part cancelled; your money is back')
      setSportsToCancel(null)
    } catch (err) {
      showWarningToast(betError(err, 'Unable to cancel').message)
    }
  }

  // Orders carry ids only; name them from positions, else the markets' views.
  const unnamedIds = useMemo(() => {
    const known = new Set(positions.map((p) => p.marketId))
    return [...new Set(orders.map((o) => o.marketId))].filter((id) => !known.has(id))
  }, [orders, positions])
  const { data: views } = useExchangeMarkets(unnamedIds)
  const names = useMemo(() => {
    const markets = new Map<string, string>()
    const outcomes = new Map<string, string>()
    positions.forEach((p) => {
      markets.set(p.marketId, p.marketTitle)
      outcomes.set(p.outcomeId, p.outcomeLabel)
    })
    views?.forEach((v) => {
      markets.set(v.marketId, v.title)
      v.book?.outcomes.forEach((o) => outcomes.set(o.outcomeId, o.label))
      v.indicative?.forEach((o) => outcomes.set(o.outcomeId, o.label))
    })
    return { markets, outcomes }
  }, [positions, views])

  const open = positions.filter((p) => p.status === 'OPEN')
  const closed = positions.filter((p) => p.status !== 'OPEN')

  useEffect(() => {
    const sentinel = sentinelRef.current
    if (!sentinel || !hasNextPage) return
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting && !isFetchingNextPage) fetchNextPage()
      },
      { threshold: 0.1 },
    )
    observer.observe(sentinel)
    return () => observer.disconnect()
  }, [fetchNextPage, hasNextPage, isFetchingNextPage])

  const handleCancel = async () => {
    if (!toCancel) return
    try {
      await cancelOrder(toCancel.id)
      showSuccessToast('Unmatched part cancelled; held funds returned')
      setToCancel(null)
    } catch (err) {
      showWarningToast(exchangeError(err, 'Unable to cancel order').message)
    }
  }

  return (
    <div className='flex flex-col gap-6'>
      {sports.orders.length > 0 && (
        <section className='flex flex-col gap-2'>
          <h2 className='text-xs font-semibold text-neutral-10 uppercase'>
            Back and lay bets
          </h2>
          <div className='divide-y divide-border/40 overflow-hidden rounded-lg bg-card'>
            {sports.orders.map((o) => (
              <SportsOrderRow key={o.orderId} order={o} onCancel={setSportsToCancel} />
            ))}
            {sports.hasNextPage && (
              <button
                type='button'
                onClick={() => sports.fetchNextPage()}
                className='w-full py-3 text-xs font-semibold text-neutral-10 hover:text-black'
              >
                {sports.isFetchingNextPage ? 'Loading…' : 'Show more'}
              </button>
            )}
          </div>
        </section>
      )}

      <section className='flex flex-col gap-2'>
        <h2 className='text-xs font-semibold text-neutral-10 uppercase'>
          Open positions{open.length > 0 && ` · ${open.length}`}
        </h2>
        <div className='overflow-hidden rounded-lg bg-card'>
          {positionsLoading ? (
            <Skeleton />
          ) : open.length === 0 ? (
            <p className='py-8 text-center text-sm text-neutral-10'>
              No open Exchange positions.
            </p>
          ) : (
            <div className='divide-y divide-border/40'>
              {open.map((p) => (
                <ExchangePositionRow key={p.id} position={p} />
              ))}
            </div>
          )}
        </div>
      </section>

      <section className='flex flex-col gap-2'>
        <div className='flex flex-wrap items-center justify-between gap-2'>
          <h2 className='text-xs font-semibold text-neutral-10 uppercase'>Orders</h2>
          <div className='flex items-center gap-1 rounded-full bg-hover p-1'>
            {ORDER_FILTERS.map((f) => (
              <button
                key={f.value}
                type='button'
                onClick={() => setFilter(f.value)}
                className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                  filter === f.value
                    ? 'bg-white text-black shadow-sm'
                    : 'text-neutral-10 hover:text-black'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>
        <div className='overflow-hidden rounded-lg bg-card'>
          {ordersLoading ? (
            <Skeleton />
          ) : orders.length === 0 ? (
            <p className='py-8 text-center text-sm text-neutral-10'>
              {filter === 'live' ? 'Nothing waiting to match.' : 'No Exchange orders yet.'}
            </p>
          ) : (
            <div className='divide-y divide-border/40'>
              {orders.map((o) => (
                <ExchangeOrderRow
                  key={o.id}
                  order={o}
                  marketTitle={names.markets.get(o.marketId)}
                  outcomeLabel={names.outcomes.get(o.outcomeId)}
                  onCancel={setToCancel}
                />
              ))}
              {hasNextPage && (
                <div ref={sentinelRef} className='flex justify-center py-3'>
                  {isFetchingNextPage && (
                    <span className='text-xs text-neutral-10'>Loading more…</span>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </section>

      {closed.length > 0 && (
        <section className='flex flex-col gap-2'>
          <h2 className='text-xs font-semibold text-neutral-10 uppercase'>
            Settled and closed positions
          </h2>
          <div className='divide-y divide-border/40 overflow-hidden rounded-lg bg-card'>
            {closed.map((p) => (
              <ExchangePositionRow key={p.id} position={p} />
            ))}
          </div>
        </section>
      )}

      <ConfirmationModal
        open={Boolean(sportsToCancel)}
        title='Cancel the unmatched part?'
        description='Matched bets stand. The money held for the unmatched part comes back now.'
        confirmText='Cancel unmatched'
        isConfirming={cancellingSports}
        onClose={() => setSportsToCancel(null)}
        onConfirm={handleSportsCancel}
      />
      <ConfirmationModal
        open={Boolean(toCancel)}
        title='Cancel unmatched shares?'
        description='Matched shares stay yours. The money held for the unmatched part, and its unused fee, comes back now.'
        confirmText='Cancel unmatched'
        isConfirming={cancelling}
        onClose={() => setToCancel(null)}
        onConfirm={handleCancel}
      />
    </div>
  )
}

export default ExchangeHistory
