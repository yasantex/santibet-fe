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
  BET_POSITIONS_KEY,
  BETS_KEY,
  BONUS_KEY,
  EXCHANGE_ORDERS_KEY,
  EXCHANGE_POSITIONS_KEY,
  SPORTS_EXCHANGE_ORDERS_KEY,
  WALLET_BALANCE_KEY,
  WALLET_TRANSACTIONS_KEY,
} from './queryKeys'
import type {
  HouseBetPayload,
  HouseBetResponse,
  HouseCashOutQuote,
  HouseComboQuote,
  HouseComboQuotePayload,
  HouseConfig,
  HouseMarketView,
  HouseQuote,
  HouseQuotePayload,
  MarketBookView,
  OwnLimitsResponse,
  ResponsibleGambling,
  SetOwnLimitPayload,
  SetOwnLimitResponse,
  SelfExclusionPeriod,
  SportsExchangeOrder,
  SportsExchangeOrderList,
  SportsExchangeOrderPayload,
  SportsExchangeQuote,
  SportsExchangeQuotePayload,
} from '../types/house.types'

/**
 * v3.5 books. A market's House and Exchange books (`/house/markets/:id`, public),
 * House bets by quote (`/bets/house/*`), sports Exchange back/lay orders
 * (`/bets/exchange/orders`) and responsible-gambling settings.
 */

export const HOUSE_MARKET_KEY = ['house-market']
const HOUSE_CASH_OUT_KEY = ['house-cash-out']
const RG_KEY = ['responsible-gambling']

// No stream for book prices: poll while a slip is open.
export const BOOK_POLL_MS = 5000

const invalidateAfterBet = (qc: ReturnType<typeof useQueryClient>) => {
  qc.invalidateQueries({ queryKey: HOUSE_MARKET_KEY })
  qc.invalidateQueries({ queryKey: SPORTS_EXCHANGE_ORDERS_KEY })
  qc.invalidateQueries({ queryKey: EXCHANGE_ORDERS_KEY })
  qc.invalidateQueries({ queryKey: EXCHANGE_POSITIONS_KEY })
  qc.invalidateQueries({ queryKey: HOUSE_CASH_OUT_KEY })
  qc.invalidateQueries({ queryKey: BETS_KEY })
  qc.invalidateQueries({ queryKey: BET_POSITIONS_KEY })
  qc.invalidateQueries({ queryKey: BET_PORTFOLIO_KEY })
  qc.invalidateQueries({ queryKey: WALLET_BALANCE_KEY })
  qc.invalidateQueries({ queryKey: WALLET_TRANSACTIONS_KEY })
  qc.invalidateQueries({ queryKey: BONUS_KEY })
}

const fetchHouseMarket = async (marketId: string) =>
  (await apiClient.get<HouseMarketView>(`/house/markets/${marketId}`)).data

/** Bet slip settings: default odds format, quote expiry, tolerance. Public. */
export const useHouseConfig = () =>
  useQuery<HouseConfig>({
    queryKey: ['house-config'],
    queryFn: async () => (await apiClient.get<HouseConfig>('/house/config')).data,
    staleTime: 5 * 60_000,
  })

/** A market's books. Public. Legacy markets answer with no books. */
export const useHouseMarket = (
  marketId: string | undefined,
  { refetchMs = false }: { refetchMs?: number | false } = {},
) =>
  useQuery<HouseMarketView>({
    queryKey: [...HOUSE_MARKET_KEY, marketId],
    enabled: !!marketId,
    queryFn: () => fetchHouseMarket(marketId!),
    refetchInterval: refetchMs,
    staleTime: 2000,
    retry: 1,
  })

export const houseBook = (view?: HouseMarketView | null): MarketBookView | null =>
  view?.books.find((b) => b.mode === 'HOUSE') ?? null

export const exchangeBook = (view?: HouseMarketView | null): MarketBookView | null =>
  view?.books.find((b) => b.mode === 'EXCHANGE') ?? null

/** marketId → its HOUSE book id (or null), for several markets at once. */
export const useHouseBookIds = (marketIds: string[]) => {
  const results = useQueries({
    queries: marketIds.map((id) => ({
      queryKey: [...HOUSE_MARKET_KEY, id],
      queryFn: () => fetchHouseMarket(id),
      staleTime: 30_000,
    })),
  })
  const loading = results.some((r) => r.isLoading)
  const ids = new Map<string, string | null>()
  marketIds.forEach((id, i) => {
    ids.set(id, houseBook(results[i].data)?.bookId ?? null)
  })
  return { ids, loading }
}

/**
 * A live House quote for the stake on the slip, refreshed before it expires.
 * POST, kept fresh like a query. Pass null until there's something to price.
 */
export const useHouseQuote = (body: HouseQuotePayload | null, refreshMs = 4000) => {
  const [cookies] = useCookies(['token'])
  const token = cookies?.token as string | undefined
  return useQuery<HouseQuote>({
    queryKey: ['house-quote', body],
    enabled: !!token && body != null,
    queryFn: async () =>
      (
        await apiClient.post<HouseQuote>('/bets/house/quote', body, {
          headers: { Authorization: `Bearer ${token}` },
        })
      ).data,
    refetchInterval: refreshMs,
    staleTime: 0,
    retry: false,
  })
}

/** Accept a House quote. A retry with the same key returns the same bet. */
export const usePlaceHouseBet = () => {
  const qc = useQueryClient()
  return useSantiBetMutation<HouseBetResponse, HouseBetPayload>({
    path: '/bets/house',
    mutationOptions: { onSuccess: () => invalidateAfterBet(qc) },
  })
}

export const useHouseComboQuote = (body: HouseComboQuotePayload | null) => {
  const [cookies] = useCookies(['token'])
  const token = cookies?.token as string | undefined
  return useQuery<HouseComboQuote>({
    queryKey: ['house-combo-quote', body],
    enabled: !!token && body != null,
    queryFn: async () =>
      (
        await apiClient.post<HouseComboQuote>('/bets/house/combo/quote', body, {
          headers: { Authorization: `Bearer ${token}` },
        })
      ).data,
    refetchInterval: 4000,
    staleTime: 0,
    retry: false,
  })
}

export const usePlaceHouseCombo = () => {
  const qc = useQueryClient()
  return useSantiBetMutation<{ id?: string; orderId?: string }, HouseBetPayload>({
    path: '/bets/house/combo',
    mutationOptions: { onSuccess: () => invalidateAfterBet(qc) },
  })
}

/** What cashing out a House position (or part of it) pays right now. */
export const useHouseCashOutQuote = (
  positionId: string | undefined,
  quantity?: string,
  enabled = true,
) =>
  useSantiBetQuery<HouseCashOutQuote>({
    path: `/bets/house/positions/${positionId}/cash-out-quote`,
    queryKey: [...HOUSE_CASH_OUT_KEY, positionId, quantity ?? 'all'],
    params: { quantity },
    enabled: enabled && !!positionId,
    queryOptions: { refetchInterval: 5000, staleTime: 0, retry: false },
  })

export const useHouseCashOut = (positionId: string) => {
  const qc = useQueryClient()
  return useSantiBetMutation<unknown, { minValueMinor?: string; quantity?: number }>({
    path: `/bets/house/positions/${positionId}/cash-out`,
    mutationOptions: { onSuccess: () => invalidateAfterBet(qc) },
  })
}

// ── Sports Exchange ────────────────────────────────────────────────────────

/**
 * The net payout and charges of a back/lay order before it's placed (`POST
 * /bets/exchange/quote`). Places nothing. Pass null until there's something
 * to price. The last quote stays on screen while the next loads.
 */
export const useSportsExchangeQuote = (body: SportsExchangeQuotePayload | null) => {
  const [cookies] = useCookies(['token'])
  const token = cookies?.token as string | undefined
  return useQuery<SportsExchangeQuote>({
    queryKey: ['sports-exchange-quote', body],
    enabled: !!token && body != null,
    queryFn: async () =>
      (
        await apiClient.post<SportsExchangeQuote>('/bets/exchange/quote', body, {
          headers: { Authorization: `Bearer ${token}` },
        })
      ).data,
    placeholderData: keepPreviousData,
    staleTime: 10_000,
    retry: false,
  })
}

export const usePlaceSportsExchangeOrder = () => {
  const qc = useQueryClient()
  return useSantiBetMutation<SportsExchangeOrder, SportsExchangeOrderPayload>({
    path: '/bets/exchange/orders',
    mutationOptions: { onSuccess: () => invalidateAfterBet(qc) },
  })
}

/** Your sports Exchange orders, newest first. `open` = still unmatched in part. */
export const useSportsExchangeOrders = ({
  status = 'all',
  limit = 20,
  enabled = true,
  refetchMs,
}: {
  status?: 'open' | 'closed' | 'all'
  limit?: number
  enabled?: boolean
  refetchMs?: number | false
} = {}) => {
  const query = useSantiBetInfiniteQuery<SportsExchangeOrderList>({
    path: '/bets/exchange/orders',
    queryKey: [...SPORTS_EXCHANGE_ORDERS_KEY, { status, limit }],
    params: { status, limit },
    enabled,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    refetchInterval: refetchMs ?? false,
  })
  const orders: SportsExchangeOrder[] = (query.data?.pages ?? []).flatMap((p) => p.data)
  return { ...query, orders }
}

export const useCancelSportsExchangeOrder = () => {
  const qc = useQueryClient()
  const [cookies] = useCookies(['token'])
  return useMutation<SportsExchangeOrder, Error, string>({
    mutationFn: async (orderId) =>
      (
        await apiClient.post<SportsExchangeOrder>(
          `/bets/exchange/orders/${orderId}/cancel`,
          {},
          { headers: { Authorization: `Bearer ${cookies?.token}` } },
        )
      ).data,
    onSuccess: () => invalidateAfterBet(qc),
  })
}

// ── Responsible gambling ───────────────────────────────────────────────────

export const useResponsibleGambling = () =>
  useSantiBetQuery<ResponsibleGambling>({
    path: '/responsible-gambling',
    queryKey: RG_KEY,
    enabled: true,
  })

export const useSelfExclude = () => {
  const qc = useQueryClient()
  return useSantiBetMutation<unknown, { period: SelfExclusionPeriod; reason?: string }>({
    path: '/responsible-gambling/self-exclusion',
    mutationOptions: { onSuccess: () => qc.invalidateQueries({ queryKey: RG_KEY }) },
  })
}

/** The player's own deposit, loss and time limits. */
export const useOwnLimits = () =>
  useSantiBetQuery<OwnLimitsResponse>({
    path: '/responsible-gambling/limits',
    queryKey: [...RG_KEY, 'limits'],
    enabled: true,
  })

/** Set, change or remove one own limit. Lowering applies at once; raising or
 *  removing waits (`waited`, `appliesAt`). */
export const useSetOwnLimit = () => {
  const qc = useQueryClient()
  return useSantiBetMutation<SetOwnLimitResponse, SetOwnLimitPayload>({
    path: '/responsible-gambling/limits',
    method: 'PUT',
    mutationOptions: { onSuccess: () => qc.invalidateQueries({ queryKey: RG_KEY }) },
  })
}
