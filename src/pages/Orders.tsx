import { useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router'
import { isAxiosError } from 'axios'
import { ArrowDown01Icon, Cancel01Icon } from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import ConfirmationModal from '../components/globals/ConfirmationModal'
import MarketTitleLink from '../components/markets/MarketTitleLink'
import FilterComponent, {
  type FilterCategory,
} from '../components/globals/FilterComponent'
import {
  allCombos,
  uniqueById,
  useBets,
  useCancelBet,
  type BetState,
} from '../data_layer/bets'
import {
  betPriceLabel,
  formatCurrency,
  formatDate,
  isPoolBet,
  toMajorUnits,
} from '../utils/functions'
import ComboLegs from '../components/portfolio/ComboLegs'
import ExchangeHistory from '../components/exchange/ExchangeHistory'
import {
  ExchangeOrderRow,
  ExchangePositionRow,
} from '../components/exchange/ExchangeRows'
import SportsOrderRow from '../components/house/SportsOrderRow'
import {
  EXCHANGE_BOOK_POLL_MS,
  useCancelExchangeOrder,
  useExchangeNames,
  useExchangePositions,
  type ExchangeNames,
} from '../data_layer/exchange'
import {
  useMyExchangeOrders,
  type MyExchangeOrder,
} from '../data_layer/exchangeOrders'
import { exchangeError, nothingMatched, positionDates } from '../utils/exchange'
import type { ExchangePosition } from '../types/exchange.types'
import {
  marketLabel,
  refundLine,
  refundReason,
} from '../components/portfolio/betDisplay'
import { outcomeLabelClass } from '../utils/marketDisplay'
import { showSuccessToast, showWarningToast } from '../utils/toastUtils'
import type { Bet } from '../types/bet.types'
import type { ComboStatus, ComboTicket } from '../types/combo.types'
import { formatOdds, oddsFromPrice, priceAndOdds } from '../utils/odds'
import BetKindBadge from '../components/bets/BetKindBadge'
import InfoTip from '../components/globals/InfoTip'
import {
  BET_KIND_TABS,
  betKindOf,
  isBetKindTab,
  type BetKindTab,
} from '../utils/betKind'

/** Every kind of bet, merged into one newest-first list. */
type OrderListItem =
  | { kind: 'bet'; at: string; bet: Bet }
  | { kind: 'combo'; at: string; combo: ComboTicket }
  | { kind: 'position'; at: string | null; position: ExchangePosition }
  | { kind: 'order'; at: string; order: MyExchangeOrder }

const timeOf = (iso?: string | null) => Date.parse(iso ?? '') || 0

/** Where an Exchange position stands, in the status filter's terms. */
const positionState = (p: ExchangePosition): BetState => {
  if (p.status === 'OPEN') return 'open'
  if (p.status === 'CLOSED') return 'cashed_out'
  return p.result === 'WON' ? 'won' : p.result === 'LOST' ? 'lost' : 'refunded'
}

const COMBO_BADGE: Record<ComboStatus, { label: string; className: string }> = {
  OPEN: { label: 'Open', className: 'bg-warning/20 text-warning' },
  WON: { label: 'Won', className: 'bg-success-bg text-success' },
  LOST: { label: 'Lost', className: 'bg-error-bg text-error' },
  // The API reports a combo that only paid back its stake as VOID.
  VOID: { label: 'Refunded', className: 'bg-hover/60 text-neutral-10' },
}

type OrderFilters = Record<'status', string[]>

/**
 * Filtered by the API's `state`: where the bet stands, not how the order
 * filled. "Open" is every bet still waiting on a result, combos included.
 */
const orderFilterCategories: FilterCategory[] = [
  {
    key: 'status',
    label: 'Status',
    multiple: false,
    options: [
      { label: 'Open', value: 'open' },
      { label: 'Won', value: 'won' },
      { label: 'Lost', value: 'lost' },
      { label: 'Refunded', value: 'refunded' },
      { label: 'Cashed out', value: 'cashed_out' },
      { label: 'Cancelled / rejected', value: 'cancelled' },
    ],
  },
]

// The API cancels resting bets only: OPEN and PENDING.
const isCancelable = (bet: Bet) =>
  bet.status === 'OPEN' || bet.status === 'PENDING'

// Once a bet has a result, that's what the badge shows.
const RESULT_BADGE: Record<
  NonNullable<Bet['result']>,
  { label: string; className: string }
> = {
  WON: { label: 'Won', className: 'bg-success-bg text-success' },
  LOST: { label: 'Lost', className: 'bg-error-bg text-error' },
  // Only the stake came back (a voided market, or a pool nobody bet against).
  VOID: { label: 'Refunded', className: 'bg-hover/60 text-neutral-10' },
  CASHED_OUT: { label: 'Cashed out', className: 'bg-hover/60 text-neutral-10' },
}

/**
 * The badge says where the bet stands, not the order's fill status: a filled
 * bet still waiting on its result is "Open" (as on combos).
 */
const betBadge = (bet: Bet): { label: string; className: string } => {
  if (bet.result) return RESULT_BADGE[bet.result]
  if (bet.status === 'REJECTED')
    return { label: 'Rejected', className: 'bg-error-bg text-error' }
  if (bet.status === 'EXPIRED')
    return { label: 'Expired', className: 'bg-error-bg text-error' }
  if (bet.status === 'CANCELED')
    return { label: 'Cancelled', className: 'bg-hover/60 text-neutral-10' }
  // A resting limit order nobody has matched yet.
  if (bet.status === 'OPEN' || bet.status === 'PENDING')
    return { label: 'Waiting to match', className: 'bg-warning/20 text-warning' }
  return { label: 'Open', className: 'bg-warning/20 text-warning' }
}

const OrderRow = ({
  bet,
  onCancel,
}: {
  bet: Bet
  onCancel: (bet: Bet) => void
}) => {
  const label = bet.outcomeLabel ?? 'Outcome'
  // The pick alone ("Yes") doesn't say what it answers: show the market's
  // question with it, "Will Crystal Palace FC win? · Yes".
  const question = bet.market?.title
  const badge = betBadge(bet)
  const refund =
    bet.result === 'VOID'
      ? refundLine(bet.refundAmount, refundReason(bet.refundReason, bet.market))
      : null
  const shares = Number(bet.shares) || 0
  const filledPct =
    bet.status === 'PARTIALLY_FILLED' && shares > 0
      ? Math.round(((Number(bet.filledShares) || 0) / shares) * 100)
      : null

  return (
    <article className='flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between'>
      <div className='min-w-0'>
        <div className='flex flex-wrap items-center gap-2'>
          <span className='min-w-0 text-sm font-semibold'>
            {question && <span className='text-black'>{question} · </span>}
            <span className={`capitalize ${outcomeLabelClass(label)}`}>{label}</span>
            {bet.type === 'limit' && (
              <span className='text-black'> · Limit order</span>
            )}
          </span>
          <BetKindBadge kind={betKindOf(bet)} />
          <span
            className={`rounded-full px-2 py-0.5 text-xs font-medium ${badge.className}`}
          >
            {badge.label}
            {filledPct != null && ` · ${filledPct}% filled`}
          </span>
        </div>
        {/* A settled or voided market is gone — no link to a dead page. */}
        <MarketTitleLink
          marketId={bet.marketId}
          marketStatus={bet.market?.status}
          settled={bet.result != null}
          className='mt-1 block max-w-md truncate text-left text-xs text-neutral-10'
        >
          {bet.market?.eventTitle ?? marketLabel(bet.market, bet.marketId)}
        </MarketTitleLink>
        {bet.status === 'REJECTED' && bet.rejectReason && (
          <p className='mt-1 text-xs text-error'>{bet.rejectReason}</p>
        )}
        {refund && <p className='mt-1 text-xs text-neutral-10'>{refund}</p>}
        <p className='mt-1 text-xs text-placeholder'>{formatDate(bet.createdAt)}</p>
      </div>

      <div className='flex items-center justify-between gap-5 sm:justify-end'>
        <div className='text-sm sm:text-right'>
          <p className='font-semibold text-black'>
            {formatCurrency(toMajorUnits(bet.stake.amount), bet.stake.currency)}
          </p>
          <p className='text-xs text-neutral-10'>
            {isPoolBet(bet)
              ? betPriceLabel(bet)
              : priceAndOdds(betPriceLabel(bet), oddsFromPrice(bet.price))}{' '}
            ·{' '}
            {bet.payout
              ? // Settled: what it actually returned.
                `${formatCurrency(toMajorUnits(bet.payout.amount), bet.payout.currency)} returned`
              : `${formatCurrency(
                  toMajorUnits((bet.netReturn ?? bet.potentialReturn).amount),
                  bet.potentialReturn.currency,
                )} ${bet.estimated ? 'est. payout' : 'payout'}`}
          </p>
        </div>
        {isCancelable(bet) && (
          <button
            type='button'
            onClick={() => onCancel(bet)}
            className='flex items-center gap-1 rounded-full border border-error px-3 py-1.5 text-xs font-semibold text-error hover:bg-market-error'
          >
            <HugeiconsIcon icon={Cancel01Icon} size={14} />
            Cancel
          </button>
        )}
      </div>
    </article>
  )
}

/** An Exchange order nobody has matched; once matched, its position shows. */
const UnmatchedOrderRow = ({
  item: { order, sports },
  names,
  onCancel,
}: {
  item: MyExchangeOrder
  names: ExchangeNames
  onCancel: () => void
}) =>
  sports ? (
    <SportsOrderRow
      order={sports}
      marketTitle={names.market(order.marketId)}
      onCancel={onCancel}
      showKind
    />
  ) : (
    <ExchangeOrderRow
      order={order}
      marketTitle={names.market(order.marketId)}
      outcomeLabel={names.outcome(order.outcomeId)}
      onCancel={onCancel}
      showKind
    />
  )

// Tap to list every pick with its market and odds.
const ComboOrderRow = ({ combo }: { combo: ComboTicket }) => {
  const [expanded, setExpanded] = useState(false)
  const badge = COMBO_BADGE[combo.status]
  const settled = combo.status !== 'OPEN'
  const refund =
    combo.status === 'VOID'
      ? refundLine(combo.refundAmount, refundReason(combo.refundReason))
      : null
  const toggle = () => setExpanded((e) => !e)
  return (
    <article
      role='button'
      tabIndex={0}
      aria-expanded={expanded}
      onClick={toggle}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          toggle()
        }
      }}
      className='flex cursor-pointer flex-col gap-3 p-4 transition-colors hover:bg-hover/40'
    >
      <div className='flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between'>
        <div className='min-w-0'>
          <div className='flex flex-wrap items-center gap-2'>
            <span className='text-sm font-semibold text-black'>
              {combo.legs.length} picks
            </span>
            <BetKindBadge kind='COMBO' />
            <span
              className={`rounded-full px-2 py-0.5 text-xs font-medium ${badge.className}`}
            >
              {badge.label}
            </span>
            <HugeiconsIcon
              icon={ArrowDown01Icon}
              size={16}
              className={`shrink-0 text-neutral-10 transition-transform ${expanded ? 'rotate-180' : ''}`}
            />
          </div>
          {!expanded && (
            <p className='mt-1 max-w-md truncate text-xs text-neutral-10'>
              {combo.legs
                .map(
                  (leg) =>
                    leg.market?.eventTitle ?? leg.market?.title ?? leg.marketId,
                )
                .join(' · ')}
            </p>
          )}
          {refund && <p className='mt-1 text-xs text-neutral-10'>{refund}</p>}
          <p className='mt-1 text-xs text-placeholder'>
            {formatDate(combo.createdAt)}
          </p>
        </div>
        <div className='text-sm sm:text-right'>
          <p className='font-semibold text-black'>
            {formatCurrency(toMajorUnits(combo.stake.amount), combo.stake.currency)}
          </p>
          <p className='text-xs text-neutral-10'>
            {formatOdds(combo.combinedOdds)} ·{' '}
            {settled
              ? `${formatCurrency(toMajorUnits(combo.payout?.amount ?? 0), combo.stake.currency)} returned`
              : `${formatCurrency(
                  toMajorUnits(combo.potentialReturn.amount),
                  combo.potentialReturn.currency,
                )} to win`}
          </p>
        </div>
      </div>
      {expanded && <ComboLegs combo={combo} />}
    </article>
  )
}

const Orders = () => {
  // One tab per kind of bet (`?type=`); `?view=exchange` is the old link to
  // the Exchange tab.
  const [searchParams, setSearchParams] = useSearchParams()
  const typeParam = searchParams.get('type')
  const tab: BetKindTab = isBetKindTab(typeParam)
    ? typeParam
    : searchParams.get('view') === 'exchange'
      ? 'exchange'
      : 'all'
  const setTab = (next: BetKindTab) =>
    setSearchParams(next === 'all' ? {} : { type: next }, { replace: true })
  const betType = tab === 'all' || tab === 'exchange' ? undefined : tab
  const [filters, setFilters] = useState<OrderFilters>({ status: [] })
  const [betToCancel, setBetToCancel] = useState<Bet | null>(null)
  const sentinelRef = useRef<HTMLDivElement>(null)
  const filter = filters.status[0] as BetState | undefined

  // Resting orders get their own section on the unfiltered view so they're
  // never buried under history.
  const openQuery = useBets('OPEN', 50, undefined, undefined, tab === 'all')
  // Filtered on the server by `state` and `betType`; combos come with it,
  // paged alongside.
  const betsQuery = useBets(undefined, 20, filter, betType, tab !== 'exchange')
  const { data } = betsQuery

  // Exchange bets aren't in /bets. Matched ones are positions; orders are
  // listed only while nothing has matched, so no bet shows twice.
  const withExchange = tab === 'all'
  const positionsQuery = useExchangePositions(undefined, {
    enabled: withExchange,
    refetchMs: EXCHANGE_BOOK_POLL_MS * 3,
  })
  const exchangeData = positionsQuery.data
  const liveQuery = useMyExchangeOrders({
    status: 'live',
    limit: 50,
    enabled: withExchange,
    refetchMs: EXCHANGE_BOOK_POLL_MS * 2,
  })
  const endedQuery = useMyExchangeOrders({
    status: 'ended',
    limit: 50,
    enabled: withExchange,
  })
  // The order list this filter pages through; a bet with a result is a position.
  const ordersQuery = !withExchange
    ? null
    : !filter || filter === 'cancelled'
      ? endedQuery
      : filter === 'open'
        ? liveQuery
        : null
  const liveUnmatched = useMemo(
    () => liveQuery.orders.filter((o) => nothingMatched(o.order)),
    [liveQuery.orders],
  )
  const endedUnmatched = useMemo(
    () => endedQuery.orders.filter((o) => nothingMatched(o.order)),
    [endedQuery.orders],
  )
  const names = useExchangeNames(
    useMemo(
      () => [...liveUnmatched, ...endedUnmatched].map((o) => o.order),
      [liveUnmatched, endedUnmatched],
    ),
    positionsQuery.positions,
  )
  const [exchangeToCancel, setExchangeToCancel] = useState<MyExchangeOrder | null>(null)
  const { mutateAsync: cancelExchange, isPending: cancellingExchange } =
    useCancelExchangeOrder()

  const hasNextPage = betsQuery.hasNextPage || !!ordersQuery?.hasNextPage
  const isFetchingNextPage =
    betsQuery.isFetchingNextPage || !!ordersQuery?.isFetchingNextPage
  const fetchNextPage = () => {
    if (betsQuery.hasNextPage) betsQuery.fetchNextPage()
    if (ordersQuery?.hasNextPage) ordersQuery.fetchNextPage()
  }
  const exchangeFailed =
    withExchange &&
    (positionsQuery.isLoadingError || !!ordersQuery?.isLoadingError)

  const { mutateAsync: cancelBet, isPending: isCancelling } = useCancelBet(
    betToCancel?.id ?? '',
  )

  const openOrders = useMemo<Bet[]>(
    () => (openQuery.data?.pages ?? []).flatMap((page) => page.data),
    [openQuery.data],
  )
  const openCount = openOrders.length + liveUnmatched.length
  const showOpenSection = tab === 'all' && !filter && openCount > 0
  const openIds = useMemo(() => new Set(openOrders.map((b) => b.id)), [openOrders])
  const bets = useMemo<Bet[]>(
    () =>
      uniqueById(data?.pages)
        // Already listed above.
        .filter((b) => !(showOpenSection && openIds.has(b.id))),
    [data, showOpenSection, openIds],
  )
  // Combos page separately and are merged in by date.
  const betRows = useMemo<OrderListItem[]>(
    () => [
      ...bets.map((bet): OrderListItem => ({ kind: 'bet', at: bet.createdAt, bet })),
      ...allCombos(data?.pages).map(
        (combo): OrderListItem => ({ kind: 'combo', at: combo.createdAt, combo }),
      ),
    ],
    [bets, data],
  )
  const exchangeRows = useMemo<OrderListItem[]>(() => {
    if (!withExchange) return []
    const { openedAt } = positionDates(
      [...liveQuery.orders, ...endedQuery.orders].map((o) => o.order),
    )
    // Live orders are in the section above on the unfiltered view.
    const orders =
      filter === 'open'
        ? liveUnmatched
        : !filter || filter === 'cancelled'
          ? endedUnmatched
          : []
    return [
      ...(exchangeData?.data ?? [])
        .filter((p) => !filter || positionState(p) === filter)
        .map(
          (position): OrderListItem => ({
            kind: 'position',
            at: openedAt(position),
            position,
          }),
        ),
      ...orders.map(
        (order): OrderListItem => ({ kind: 'order', at: order.order.createdAt, order }),
      ),
    ]
  }, [
    withExchange,
    filter,
    exchangeData,
    liveQuery.orders,
    endedQuery.orders,
    liveUnmatched,
    endedUnmatched,
  ])
  // The lists page separately. A row older than what another list has loaded
  // waits, so nothing lands above what the player has already scrolled past.
  // One with no date can't be placed: it shows last rather than going missing.
  const betsHaveMore = betsQuery.hasNextPage
  const pagedOrders = ordersQuery?.hasNextPage ? ordersQuery.orders : null
  const rows = useMemo<OrderListItem[]>(() => {
    const oldest = (times: number[]) => (times.length ? Math.min(...times) : -Infinity)
    const cutoff = Math.max(
      withExchange && betsHaveMore
        ? oldest((data?.pages ?? []).flatMap((p) => p.data).map((b) => timeOf(b.createdAt)))
        : -Infinity,
      pagedOrders ? oldest(pagedOrders.map((o) => timeOf(o.order.createdAt))) : -Infinity,
    )
    return [...betRows, ...exchangeRows]
      .filter((r) => !timeOf(r.at) || timeOf(r.at) >= cutoff)
      .sort((a, b) => timeOf(b.at) - timeOf(a.at))
  }, [withExchange, betsHaveMore, data, pagedOrders, betRows, exchangeRows])
  // Don't hold back other bets for the Exchange, but don't say "none" early.
  const isLoading =
    betsQuery.isLoading ||
    (withExchange &&
      rows.length === 0 &&
      (positionsQuery.isLoading || !!ordersQuery?.isLoading))

  // The observer outlives a render, so it calls the latest one.
  const fetchNextRef = useRef(fetchNextPage)
  useEffect(() => {
    fetchNextRef.current = fetchNextPage
  })

  useEffect(() => {
    const sentinel = sentinelRef.current
    if (!sentinel || !hasNextPage) return

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting && !isFetchingNextPage) fetchNextRef.current()
      },
      { threshold: 0.1 },
    )
    observer.observe(sentinel)
    return () => observer.disconnect()
  }, [hasNextPage, isFetchingNextPage])

  const handleExchangeCancel = async () => {
    if (!exchangeToCancel) return
    try {
      await cancelExchange(exchangeToCancel.id)
      showSuccessToast('Order cancelled')
      setExchangeToCancel(null)
    } catch (error) {
      showWarningToast(exchangeError(error, 'Unable to cancel order').message)
    }
  }

  const handleCancel = async () => {
    try {
      await cancelBet()
      showSuccessToast('Order cancelled')
      setBetToCancel(null)
    } catch (error) {
      showWarningToast(
        isAxiosError(error)
          ? (error.response?.data?.message ?? 'Unable to cancel order')
          : 'Unable to cancel order',
      )
    }
  }

  return (
    <main className='mx-auto flex w-full flex-col gap-6'>
      <div className='flex items-center justify-between gap-4'>
        <h1 className='text-[18px] font-bold text-black md:text-[28px]'>
          Bet History
        </h1>
        {tab !== 'exchange' && (
          <FilterComponent
            categories={orderFilterCategories}
            initialFilters={filters}
            onApply={(next) => setFilters({ status: next.status ?? [] })}
            onReset={() => setFilters({ status: [] })}
          />
        )}
      </div>

      <div
        role='tablist'
        aria-label='Bet type'
        className='flex w-fit max-w-full items-center gap-1 overflow-x-auto rounded-full bg-hover p-1'
      >
        {BET_KIND_TABS.map((t) => (
          <button
            key={t.value}
            type='button'
            role='tab'
            aria-selected={tab === t.value}
            onClick={() => setTab(t.value)}
            className={`flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-semibold whitespace-nowrap transition-colors sm:px-4 ${
              tab === t.value
                ? 'bg-white text-black shadow-sm'
                : 'text-neutral-10 hover:text-black'
            }`}
          >
            {t.label}
            {t.tip && <InfoTip text={t.tip} label={`What ${t.label} means`} />}
          </button>
        ))}
      </div>

      {tab === 'exchange' ? (
        <ExchangeHistory />
      ) : (
        <>
          {exchangeFailed && (
            <p className='rounded-lg bg-warning/10 px-3 py-2 text-sm text-black'>
              We couldn’t load your Peer bets right now, so they may be
              missing here.
            </p>
          )}

          {showOpenSection && (
            <section className='flex flex-col gap-2'>
              <h2 className='text-xs font-semibold text-neutral-10 uppercase'>
                Open orders · {openCount}
              </h2>
              <div className='divide-y divide-border/40 overflow-hidden rounded-lg bg-card'>
                {liveUnmatched.map((item) => (
                  <UnmatchedOrderRow
                    key={item.id}
                    item={item}
                    names={names}
                    onCancel={() => setExchangeToCancel(item)}
                  />
                ))}
                {openOrders.map((bet) => (
                  <OrderRow key={bet.id} bet={bet} onCancel={setBetToCancel} />
                ))}
              </div>
            </section>
          )}

          <section className='flex flex-col gap-2'>
            {showOpenSection && (
              <h2 className='text-xs font-semibold text-neutral-10 uppercase'>
                All orders
              </h2>
            )}
            <div className='overflow-hidden rounded-lg bg-card'>
              {isLoading ? (
                <div className='flex flex-col gap-3 p-4'>
                  {Array.from({ length: 5 }).map((_, index) => (
                    <div key={index} className='h-16 animate-pulse rounded-lg bg-hover' />
                  ))}
                </div>
              ) : rows.length === 0 && !hasNextPage ? (
                <p className='py-12 text-center text-sm text-neutral-10'>
                  {filter || tab !== 'all'
                    ? 'No bets match this filter yet.'
                    : 'No bets yet.'}
                </p>
              ) : (
                <div className='divide-y divide-border/40'>
                  {rows.map((row) =>
                    row.kind === 'combo' ? (
                      <ComboOrderRow key={`combo:${row.combo.id}`} combo={row.combo} />
                    ) : row.kind === 'position' ? (
                      <ExchangePositionRow
                        key={`position:${row.position.id}`}
                        position={row.position}
                        date={row.at}
                        showKind
                      />
                    ) : row.kind === 'order' ? (
                      <UnmatchedOrderRow
                        key={`order:${row.order.id}`}
                        item={row.order}
                        names={names}
                        onCancel={() => setExchangeToCancel(row.order)}
                      />
                    ) : (
                      <OrderRow
                        key={row.bet.id}
                        bet={row.bet}
                        onCancel={setBetToCancel}
                      />
                    ),
                  )}
                  {hasNextPage && (
                    <div ref={sentinelRef} className='flex justify-center py-3'>
                      {(isFetchingNextPage || rows.length === 0) && (
                        <span className='text-xs text-neutral-10'>Loading more…</span>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          </section>

        </>
      )}

      <ConfirmationModal
        open={Boolean(exchangeToCancel)}
        title='Cancel order?'
        description={
          exchangeToCancel?.order.side === 'SELL'
            ? 'Shares already sold stay sold. The unsold shares stay yours.'
            : 'Anything already matched stands. The money held for the unmatched part comes back now.'
        }
        confirmText='Cancel order'
        isConfirming={cancellingExchange}
        onClose={() => setExchangeToCancel(null)}
        onConfirm={handleExchangeCancel}
      />
      <ConfirmationModal
        open={Boolean(betToCancel)}
        title='Cancel order?'
        description='This cancels your unmatched order and returns your stake.'
        confirmText='Cancel order'
        isConfirming={isCancelling}
        onClose={() => setBetToCancel(null)}
        onConfirm={handleCancel}
      />
    </main>
  )
}

export default Orders
