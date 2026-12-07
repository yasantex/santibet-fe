import { exchangeBook, houseBook, useHouseMarket } from '../data_layer/house'
import { hasExchange, useExchangeMarket } from '../data_layer/exchange'
import type { BookMode } from '../components/exchange/BookModeCards'

/**
 * The ways a market can be bet on, from its books:
 * - a HOUSE book → "Against the House" (the legacy slip refuses these markets);
 * - no books at all → the existing Prediction slip (pool, hedged, Kalshi). AI
 *   markets that already had pool bets stay pools (`pricingPolicy: null`,
 *   PARIMUTUEL) until they settle; ones with books never offer it (PR #421);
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
  const hasBooks = !!view?.books?.length
  const modes: BookMode[] = house ? ['house'] : hasBooks ? [] : ['prediction']
  if (sportsExchange || legacyExchange) modes.push('exchange')
  // Books with neither a House nor an Exchange book (shouldn't happen).
  if (!modes.length) modes.push('prediction')
  /** SantiBet's AI-priced markets (House and/or Exchange books). */
  const ai = view?.pricingPolicy === 'AI_DYNAMIC'
  return { view, house, sportsExchange, legacyExchange, modes, ai, isLoading }
}

export default useMarketBooks
