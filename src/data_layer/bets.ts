import { useMemo } from 'react'
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query'
import { useCookies } from 'react-cookie'
import {
  apiClient,
  useSantiBetInfiniteQuery,
  useSantiBetMutation,
  useSantiBetQuery,
} from './utils'
import { BET_PORTFOLIO_KEY, BONUS_KEY } from './queryKeys'
import type {
  Bet,
  BetKindFilter,
  BetListResponse,
  BetPosition,
  BetPositionListResponse,
  BetQuote,
  CashOutQuote,
  PlaceBetPayload,
  PortfolioSummary,
} from '../types/bet.types'
import type {
  ComboBetPayload,
  ComboBetResponse,
  ComboQuote,
  ComboTicket,
} from '../types/combo.types'

/**
 * Trading runs on the simple `/bets` model: place a stake on an outcome and
 * receive odds + potential return; positions track open exposure and can be
 * cashed out. All endpoints require an authenticated session.
 */

const invalidateAfterTrade = (qc: ReturnType<typeof useQueryClient>) => {
  qc.invalidateQueries({ queryKey: ['bets'] })
  qc.invalidateQueries({ queryKey: ['bet-positions'] })
  qc.invalidateQueries({ queryKey: BET_PORTFOLIO_KEY })
  qc.invalidateQueries({ queryKey: ['/wallet', {}] })
  qc.invalidateQueries({ queryKey: ['wallet-transactions'] })
  // Bonus bets move the bonus balance, progress and eligibility.
  qc.invalidateQueries({ queryKey: BONUS_KEY })
}

export const usePlaceBet = () => {
  const qc = useQueryClient()
  return useSantiBetMutation<Bet, PlaceBetPayload>({
    path: '/bets',
    mutationOptions: {
      onSuccess: () => invalidateAfterTrade(qc),
    },
  })
}

/**
 * Place a combo (parlay): one stake across several sports selections that must
 * all win. The backend re-prices the legs and returns the accepted combined
 * odds; invalidates the same caches as a single bet on success.
 */
export const useComboBet = () => {
  const qc = useQueryClient()
  return useSantiBetMutation<ComboBetResponse, ComboBetPayload>({
    path: '/bets/combo',
    mutationOptions: {
      onSuccess: () => invalidateAfterTrade(qc),
    },
  })
}

// How often an on-screen quote re-prices while the player decides.
const QUOTE_REFRESH_MS = 5000

/**
 * A read-only quote fetched over POST and kept fresh like a query. Keyed by the
 * request body, so a new stake/outcome re-quotes; the previous quote stays on
 * screen while the next one loads. Signed-in only (the /bets routes need auth).
 */
const useQuoteQuery = <TData, TBody>(
  path: string,
  body: TBody | null,
  name: string,
) => {
  const [cookies] = useCookies(['token'])
  const token = cookies?.token as string | undefined
  return useQuery<TData>({
    queryKey: [name, body],
    enabled: !!token && body != null,
    queryFn: async () => {
      const res = await apiClient.post<TData>(path, body, {
        headers: { Authorization: `Bearer ${token}` },
      })
      return res.data
    },
    placeholderData: keepPreviousData,
    refetchInterval: QUOTE_REFRESH_MS,
    staleTime: 0,
    retry: false,
  })
}

/**
 * Server pricing for a stake (`POST /bets/quote`): the fill price, decimal
 * odds, fee, net payout and profit — plus, with `useBonus: true`, the `bonus`
 * block (eligibility and what a win credits). The one quote hook for the
 * order form and the bonus slip. Pass null until there's something to price.
 */
export const useBetQuote = (body: Omit<PlaceBetPayload, 'clientOrderId'> | null) =>
  useQuoteQuery<BetQuote, typeof body>('/bets/quote', body, 'bet-quote')

/** Server pricing for a combo: combined odds, payout and per-leg availability. */
export const useComboQuote = (
  body: Omit<ComboBetPayload, 'expectedCombinedOdds'> | null,
) => useQuoteQuery<ComboQuote, typeof body>('/bets/combo/quote', body, 'combo-quote')

/** Where a bet stands (`state` on /bets and /bets/positions). */
export type BetState =
  | 'open'
  | 'won'
  | 'lost'
  | 'refunded'
  | 'cancelled'
  | 'cashed_out'

/**
 * Bets and combos page separately: the page param carries both cursors as
 * "betsCursor|combosCursor". Once one list runs out only the other cursor is
 * sent (bets alone leave combos out; combos alone may repeat bets page one,
 * so callers de-duplicate by id).
 */
const nextPage = (last: {
  nextCursor: string | null
  combosNextCursor?: string | null
}) =>
  last.nextCursor || last.combosNextCursor
    ? `${last.nextCursor ?? ''}|${last.combosNextCursor ?? ''}`
    : undefined

const pageParams = (pageParam: string | undefined) => {
  const [cursor, combosCursor] = (pageParam ?? '').split('|')
  return { cursor: cursor || undefined, combosCursor: combosCursor || undefined }
}

/**
 * `betType` narrows to one kind: house, pool or fixed_odds (singles only, no
 * `combos`), or combo (`data` empty, combos only). Exchange bets have their
 * own lists.
 */
export const useBets = (
  status?: string,
  limit = 20,
  state?: BetState,
  betType?: BetKindFilter,
  enabled = true,
) =>
  useSantiBetInfiniteQuery<BetListResponse>({
    path: '/bets',
    queryKey: ['bets', { status, limit, state, betType }],
    params: { status, limit, state, betType },
    enabled,
    getNextPageParam: nextPage,
    pageParamToParams: pageParams,
  })

export const useBetPositions = (
  status?: string,
  limit = 20,
  enabled = true,
  state?: BetState,
  betType?: BetKindFilter,
) =>
  useSantiBetInfiniteQuery<BetPositionListResponse>({
    path: '/bets/positions',
    queryKey: ['bet-positions', { status, limit, state, betType }],
    params: { status, limit, state, betType },
    enabled,
    getNextPageParam: nextPage,
    pageParamToParams: pageParams,
  })

/** Every page's items, once each (a combos-only page can repeat bets). */
export const uniqueById = <T extends { id: string }>(
  pages: ({ data?: T[] } | undefined)[] | undefined,
): T[] => {
  const seen = new Set<string>()
  return (pages ?? [])
    .flatMap((p) => p?.data ?? [])
    .filter((x) => !seen.has(x.id) && (seen.add(x.id), true))
}

/** Every page's combos, once each. */
export const allCombos = (
  pages: ({ combos?: ComboTicket[] } | undefined)[] | undefined,
): ComboTicket[] => {
  const seen = new Set<string>()
  return (pages ?? [])
    .flatMap((p) => p?.combos ?? [])
    .filter((c) => !seen.has(c.id) && (seen.add(c.id), true))
}

/**
 * Headline value and P&L across every position (and the header's portfolio
 * figure). Server-side, so it's right however many positions there are.
 */
export const usePortfolioSummary = () =>
  useSantiBetQuery<PortfolioSummary>({
    path: '/bets/portfolio',
    queryKey: BET_PORTFOLIO_KEY,
    enabled: true,
    queryOptions: { refetchInterval: 30_000 },
  })

/** The player's open positions in one market, from the first page of open positions. */
export const useMarketPositions = (marketId?: string) => {
  const query = useBetPositions('open')
  const positions = useMemo<BetPosition[]>(
    () =>
      (query.data?.pages ?? [])
        .flatMap((p) => p.data)
        .filter((p) => p.marketId === marketId && p.status === 'OPEN'),
    [query.data, marketId],
  )
  return { ...query, positions }
}

/**
 * Read-only cash-out estimate for a position — same formula as the executed
 * cash-out, bar a live price move. Fetch it while the confirm UI is open so
 * the user sees "Cash out ₦X" before committing; re-quoted every few seconds
 * since it moves with the market. No retries: an error usually means the
 * position can't be cashed out, and the dialog should say so straight away.
 *
 * `quantity` (shares, as a string) prices a part sale; leave it out for the
 * whole position. Either way the quote carries the allowed range for a part
 * sale. The last quote stays on screen while a new quantity is priced.
 */
export const useCashOutQuote = (
  positionId?: string,
  enabled = true,
  quantity?: string,
) =>
  useSantiBetQuery<CashOutQuote>({
    path: `/bets/positions/${positionId}/cash-out-quote`,
    queryKey: ['cash-out-quote', positionId, quantity ?? 'all'],
    params: { quantity },
    enabled: enabled && !!positionId,
    queryOptions: {
      staleTime: 0,
      gcTime: 0,
      retry: false,
      refetchInterval: 5000,
      placeholderData: keepPreviousData,
    },
  })

/**
 * Cash out a position: all of it, or `quantity` shares of it.
 * `minValueMinor` (kobo) = the quoted amount the player agreed to; below it
 * the API answers 409 `CASH_OUT_VALUE_MOVED`.
 */
export const useCashOut = (positionId: string) => {
  const qc = useQueryClient()
  return useSantiBetMutation<
    BetPosition,
    { minValueMinor?: string; quantity?: string }
  >({
    path: `/bets/positions/${positionId}/cash-out`,
    mutationOptions: {
      onSuccess: () => invalidateAfterTrade(qc),
    },
  })
}

export const useCancelBet = (betId: string) => {
  const qc = useQueryClient()
  return useSantiBetMutation<{ message: string }, void>({
    path: `/bets/${betId}`,
    method: 'DELETE',
    mutationOptions: {
      onSuccess: () => invalidateAfterTrade(qc),
    },
  })
}
