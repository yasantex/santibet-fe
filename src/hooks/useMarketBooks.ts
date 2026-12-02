import { exchangeBook, houseBook, useHouseMarket } from '../data_layer/house'
import { hasExchange, useExchangeMarket } from '../data_layer/exchange'
import type { BookMode } from '../components/exchange/BookModeCards'

/**
 * The ways a market can be bet on, from its books:
 * - a HOUSE book → "Against the House" (the legacy slip refuses these markets);
 * - no House book → the existing Prediction slip (pool, hedged, Kalshi);
 * - an EXCHANGE book (sports back/lay) or the two-outcome Polymarket exchange
 *   → "Exchange".
 * The first mode is the default.
 */
const useMarketBooks = (
  marketId: string | undefined,
  { refetchMs = false }: { refetchMs?: number | false } = {},
) => {
  const { data: view, isLoading } = useHouseMarket(marketId, { refetchMs })
  const { data: legacyView } = useExchangeMarket(marketId, { refetchMs: refetchMs || 30_000 })
  const house = houseBook(view)
  const sportsExchange = exchangeBook(view)
  const legacyExchange = !sportsExchange && hasExchange(legacyView) ? legacyView! : null
  const modes: BookMode[] = [house ? 'house' : 'prediction']
  if (sportsExchange || legacyExchange) modes.push('exchange')
  return { view, house, sportsExchange, legacyExchange, modes, isLoading }
}

export default useMarketBooks
