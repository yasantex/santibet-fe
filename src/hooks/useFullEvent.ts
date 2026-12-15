import { useMemo } from 'react'
import { useEvent } from '../data_layer/markets'
import { marketSport, moreMarketsSlug } from '../utils/marketDisplay'
import type { UiMarket } from '../types/market.types'

/**
 * An event with every market of its match. The feed imports a match's spreads
 * and totals as a separate "<match> - More Markets" event; opening either one
 * gives the match itself, with both sets of markets.
 */
const useFullEvent = (
  id?: string,
  { refetchMs }: { refetchMs?: number } = {},
) => {
  const own = useEvent(id, { refetchMs })
  const parentId = own.data?.parentEventId ?? undefined
  const parent = useEvent(parentId, { optional: true, refetchMs })
  const event = parent.data ?? own.data

  // API-Sports matches carry all their markets themselves.
  const hasSibling =
    !!own.data && !parentId && !own.data.markets.some((m) => marketSport(m))
  const sibling = useEvent(
    hasSibling ? moreMarketsSlug(own.data?.slug) : undefined,
    { optional: true, refetchMs },
  )
  const more = parent.data ? own.data : sibling.data

  const markets = useMemo<UiMarket[]>(
    () => [...(event?.markets ?? []), ...(more?.markets ?? [])],
    [event, more],
  )
  return {
    event,
    markets,
    isLoading: own.isLoading || parent.isLoading,
    isError: own.isError,
  }
}

export default useFullEvent
