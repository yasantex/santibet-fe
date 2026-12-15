import { useMemo } from 'react'
import { useExchangeOrders, type ExchangeOrderFilter } from './exchange'
import { useSportsExchangeOrders } from './house'
import type { ExchangeOrder } from '../types/exchange.types'
import type { SportsExchangeOrder } from '../types/house.types'

/** One Exchange order. `sports` is set when it was placed at odds and a stake
 *  (sports, AI, own markets, BTC), and is then what to show. */
export type MyExchangeOrder = {
  id: string
  order: ExchangeOrder
  sports?: SportsExchangeOrder
}

const SPORTS_STATUS = { all: 'all', live: 'open', ended: 'closed' } as const

/**
 * Every Exchange order once, newest first. `/exchange/orders` has them all;
 * `/bets/exchange/orders` repeats the ones placed at odds, with their odds and
 * stake. Both lists page newest first at the same size and are loaded together,
 * so the second always reaches at least as far back as the first.
 */
export const useMyExchangeOrders = ({
  status = 'all',
  limit = 20,
  refetchMs,
  enabled = true,
}: {
  status?: ExchangeOrderFilter
  limit?: number
  refetchMs?: number | false
  enabled?: boolean
} = {}) => {
  const all = useExchangeOrders({ status, limit, refetchMs, enabled })
  const sports = useSportsExchangeOrders({
    status: SPORTS_STATUS[status],
    limit,
    refetchMs,
    enabled,
  })

  const orders = useMemo<MyExchangeOrder[]>(() => {
    const sportsById = new Map(
      (sports.data?.pages ?? [])
        .flatMap((p) => p.data)
        .map((o) => [o.orderId, o] as const),
    )
    const byId = new Map<string, MyExchangeOrder>()
    ;(all.data?.pages ?? [])
      .flatMap((p) => p.data)
      .forEach((order) =>
        byId.set(order.id, {
          id: order.id,
          order,
          sports: sportsById.get(order.id),
        }),
      )
    return [...byId.values()]
  }, [all.data, sports.data])

  return {
    orders,
    // If only the odds list fails, orders still show, as shares.
    isLoading: all.isLoading || sports.isLoading,
    isLoadingError: all.isLoadingError,
    hasNextPage: all.hasNextPage,
    isFetchingNextPage: all.isFetchingNextPage || sports.isFetchingNextPage,
    fetchNextPage: () => {
      if (all.hasNextPage) all.fetchNextPage()
      if (sports.hasNextPage) sports.fetchNextPage()
    },
  }
}
