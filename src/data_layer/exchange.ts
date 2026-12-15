import { useMemo } from 'react'
import {
  keepPreviousData,
  useQueries,
  useQuery,
  useQueryClient,
  useMutation,
} from '@tanstack/react-query'
import { useCookies } from 'react-cookie'
import {
  apiClient,
  useSantiBetInfiniteQuery,
  useSantiBetMutation,
  useSantiBetQuery,
} from './utils'
import {
  BET_PORTFOLIO_KEY,
  BONUS_KEY,
  EXCHANGE_ORDERS_KEY,
  EXCHANGE_POSITIONS_KEY,
  SPORTS_EXCHANGE_ORDERS_KEY,
  WALLET_BALANCE_KEY,
  WALLET_TRANSACTIONS_KEY,
} from './queryKeys'
import type {
  ExchangeCashOutPayload,
  ExchangeCashOutQuote,
  ExchangeMarket,
  ExchangeMarketListResponse,
  ExchangeOrder,
  ExchangeOrderListResponse,
  ExchangeOrderQuote,
  ExchangeOrderQuotePayload,
  ExchangePosition,
  ExchangePositionListResponse,
  PlaceExchangeOrderPayload,
} from '../types/exchange.types'

/**
 * The Exchange (`/exchange/*`): customers buy and sell outcome shares with
 * each other at prices they choose. Market views are public; orders,
 * positions and Cash Out need a signed-in session.
 */

export const EXCHANGE_MARKET_KEY = ['exchange-market']
const EXCHANGE_CASH_OUT_KEY = ['exchange-cash-out']

// The book moves as other customers trade; keep the ladder close to live.
export const EXCHANGE_BOOK_POLL_MS = 5000

const invalidateAfterExchangeTrade = (qc: ReturnType<typeof useQueryClient>) => {
  qc.invalidateQueries({ queryKey: EXCHANGE_MARKET_KEY })
  qc.invalidateQueries({ queryKey: EXCHANGE_ORDERS_KEY })
  qc.invalidateQueries({ queryKey: SPORTS_EXCHANGE_ORDERS_KEY })
  qc.invalidateQueries({ queryKey: EXCHANGE_POSITIONS_KEY })
  qc.invalidateQueries({ queryKey: EXCHANGE_CASH_OUT_KEY })
  qc.invalidateQueries({ queryKey: BET_PORTFOLIO_KEY })
  qc.invalidateQueries({ queryKey: WALLET_BALANCE_KEY })
  qc.invalidateQueries({ queryKey: WALLET_TRANSACTIONS_KEY })
  qc.invalidateQueries({ queryKey: BONUS_KEY })
}

/**
 * One market's Exchange view: reference prices, indicative prices and the
 * order book. Public. A market without an Exchange still answers 200, with
 * `unavailableReason: NOT_EXCHANGE_MARKET` and no book.
 */
export const useExchangeMarket = (
  marketId: string | undefined,
  { refetchMs = EXCHANGE_BOOK_POLL_MS }: { refetchMs?: number | false } = {},
) =>
  useQuery<ExchangeMarket>({
    queryKey: [...EXCHANGE_MARKET_KEY, marketId],
    enabled: !!marketId,
    queryFn: async () => {
      const res = await apiClient.get<ExchangeMarket>(
        `/exchange/markets/${marketId}`,
      )
      return res.data
    },
    refetchInterval: refetchMs,
    staleTime: 2000,
    retry: 1,
  })

/** True when a market has an Exchange book (open or not). */
export const hasExchange = (m?: ExchangeMarket | null) =>
  !!m && m.unavailableReason !== 'NOT_EXCHANGE_MARKET' && m.book != null

/** Several markets' Exchange views (up to 50 ids), e.g. to badge a list. */
export const useExchangeMarkets = (
  ids: string[],
  { refetchMs = false }: { refetchMs?: number | false } = {},
) => {
  const key = ids.slice(0, 50).join(',')
  return useQuery<ExchangeMarket[]>({
    queryKey: [...EXCHANGE_MARKET_KEY, 'list', key],
    enabled: key.length > 0,
    queryFn: async () => {
      const res = await apiClient.get<ExchangeMarketListResponse>(
        '/exchange/markets',
        { params: { ids: key } },
      )
      return res.data.data
    },
    staleTime: refetchMs ? 2000 : 30_000,
    refetchInterval: refetchMs,
  })
}

const MARKETS_PER_REQUEST = 50

export type ExchangeNames = {
  market: (marketId: string) => string | undefined
  outcome: (outcomeId: string) => string | undefined
  /** The market is settled or voided, so its page is gone. */
  finished: (marketId: string) => boolean
}

/**
 * Names for orders, which carry ids only: from the player's positions, else
 * from the markets' own views.
 */
export const useExchangeNames = (
  orders: ExchangeOrder[],
  positions: ExchangePosition[],
): ExchangeNames => {
  const requests = useMemo(() => {
    const known = new Set(positions.map((p) => p.marketId))
    const ids = [...new Set(orders.map((o) => o.marketId))].filter(
      (id) => !known.has(id),
    )
    return Array.from(
      { length: Math.ceil(ids.length / MARKETS_PER_REQUEST) },
      (_, i) =>
        ids.slice(i * MARKETS_PER_REQUEST, (i + 1) * MARKETS_PER_REQUEST).join(','),
    )
  }, [orders, positions])
  const views = useQueries({
    queries: requests.map((ids) => ({
      queryKey: [...EXCHANGE_MARKET_KEY, 'list', ids],
      queryFn: async () =>
        (
          await apiClient.get<ExchangeMarketListResponse>('/exchange/markets', {
            params: { ids },
          })
        ).data.data,
      staleTime: 30_000,
      // Keeps the names on screen while a longer list of ids loads.
      placeholderData: keepPreviousData,
    })),
    combine: combineViews,
  })
  return useMemo(() => {
    const markets = new Map<string, string>()
    const outcomes = new Map<string, string>()
    const finished = new Set<string>()
    views.forEach((v) => {
      markets.set(v.marketId, v.title)
      if (v.state === 'RESOLVED' || v.state === 'VOIDED') finished.add(v.marketId)
      // A closed market has no indicative prices; its reference still has labels.
      ;[
        ...(v.reference?.original?.probabilities ?? []),
        ...(v.indicative ?? []),
        ...(v.book?.outcomes ?? []),
      ].forEach((o) => outcomes.set(o.outcomeId, o.label))
    })
    positions.forEach((p) => {
      markets.set(p.marketId, p.marketTitle)
      outcomes.set(p.outcomeId, p.outcomeLabel)
      if (p.status === 'SETTLED' || p.status === 'VOIDED') finished.add(p.marketId)
    })
    return {
      market: (id) => markets.get(id),
      outcome: (id) => outcomes.get(id),
      finished: (id) => finished.has(id),
    }
  }, [views, positions])
}

const combineViews = (results: { data?: ExchangeMarket[] }[]) =>
  results.flatMap((r) => r.data ?? [])

export type ExchangeOrderFilter = 'live' | 'ended' | 'all'

/** Your Exchange orders, newest first. `live` = still waiting to match. */
export const useExchangeOrders = ({
  marketId,
  status = 'all',
  limit = 20,
  enabled = true,
  refetchMs,
}: {
  marketId?: string
  status?: ExchangeOrderFilter
  limit?: number
  enabled?: boolean
  refetchMs?: number | false
} = {}) => {
  const query = useSantiBetInfiniteQuery<ExchangeOrderListResponse>({
    path: '/exchange/orders',
    queryKey: [...EXCHANGE_ORDERS_KEY, { marketId, status, limit }],
    params: { marketId, status, limit },
    enabled,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    // A waiting order fills when someone else trades.
    refetchInterval: refetchMs ?? false,
  })
  const orders: ExchangeOrder[] = (query.data?.pages ?? []).flatMap((p) => p.data)
  return { ...query, orders }
}

/** Your Exchange positions (executed shares), optionally for one market. */
export const useExchangePositions = (
  marketId?: string,
  { enabled = true, refetchMs }: { enabled?: boolean; refetchMs?: number | false } = {},
) => {
  const query = useSantiBetQuery<ExchangePositionListResponse>({
    path: '/exchange/positions',
    queryKey: [...EXCHANGE_POSITIONS_KEY, { marketId }],
    params: { marketId },
    enabled,
    queryOptions: { refetchInterval: refetchMs ?? false },
  })
  return { ...query, positions: query.data?.data ?? [] }
}

/**
 * Price a share BUY before it's placed (`POST /exchange/orders/quote`):
 * charges, purchase fee, and the net payout (for a bonus bet, the
 * withdrawable profit). Backend follow-up PR: until it's live this errors,
 * and callers show no figure rather than working one out. Pass null until
 * there's something to price; the last quote stays on screen while the next
 * loads (check `isPlaceholderData`).
 */
export const useExchangeOrderQuote = (body: ExchangeOrderQuotePayload | null) => {
  const [cookies] = useCookies(['token'])
  const token = cookies?.token as string | undefined
  return useQuery<ExchangeOrderQuote>({
    queryKey: ['exchange-order-quote', body],
    enabled: !!token && body != null,
    queryFn: async () =>
      (
        await apiClient.post<ExchangeOrderQuote>('/exchange/orders/quote', body, {
          headers: { Authorization: `Bearer ${token}` },
        })
      ).data,
    placeholderData: keepPreviousData,
    staleTime: 10_000,
    retry: false,
  })
}

/** Place a BUY (or a SELL at a chosen price). */
export const usePlaceExchangeOrder = () => {
  const qc = useQueryClient()
  return useSantiBetMutation<ExchangeOrder, PlaceExchangeOrderPayload>({
    path: '/exchange/orders',
    mutationOptions: { onSuccess: () => invalidateAfterExchangeTrade(qc) },
  })
}

/** Cancel what hasn't matched on an order; fills stand. */
export const useCancelExchangeOrder = () => {
  const qc = useQueryClient()
  const [cookies] = useCookies(['token'])
  return useMutation<{ order: ExchangeOrder }, Error, string>({
    mutationFn: async (orderId) => {
      const res = await apiClient.post<{ order: ExchangeOrder }>(
        `/exchange/orders/${orderId}/cancel`,
        {},
        { headers: { Authorization: `Bearer ${cookies?.token}` } },
      )
      return res.data
    },
    onSuccess: () => invalidateAfterExchangeTrade(qc),
  })
}

// A Cash Out quote is only good while the book holds; re-quote often.
const CASH_OUT_QUOTE_MS = 5000

/** What selling `quantity` shares of a position would pay right now. */
export const useExchangeCashOutQuote = (
  positionId: string | undefined,
  quantity: number | undefined,
  enabled = true,
) =>
  useSantiBetQuery<ExchangeCashOutQuote>({
    path: `/exchange/positions/${positionId}/cash-out`,
    queryKey: [...EXCHANGE_CASH_OUT_KEY, positionId, quantity],
    params: { quantity: quantity && quantity > 0 ? quantity : undefined },
    enabled: enabled && !!positionId,
    queryOptions: {
      refetchInterval: CASH_OUT_QUOTE_MS,
      staleTime: 0,
      retry: false,
    },
  })

/** Sell shares now at the quoted minimum price or better (all or none). */
export const useExchangeCashOut = (positionId: string) => {
  const qc = useQueryClient()
  return useSantiBetMutation<ExchangeOrder, ExchangeCashOutPayload>({
    path: `/exchange/positions/${positionId}/cash-out`,
    mutationOptions: { onSuccess: () => invalidateAfterExchangeTrade(qc) },
  })
}
