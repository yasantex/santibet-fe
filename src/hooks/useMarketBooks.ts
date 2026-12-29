import { exchangeBook, houseBook, useHouseMarket } from '../data_layer/house'
import { hasExchange, useExchangeMarket } from '../data_layer/exchange'
import type { BookMode } from '../components/exchange/BookModeCards'
import type { BetKind } from '../types/bet.types'

const MODE_KINDS: Record<BookMode, BetKind[]> = {
  house: ['HOUSE'],
  exchange: ['EXCHANGE'],
  prediction: ['POOL', 'FIXED_ODDS'],
}

/**
 * The ways a market can be bet on, from its books:
 * - a HOUSE book → "vs SantiBet" (the legacy slip refuses these markets);
 * - no books at all → the existing Prediction slip (pool, hedged, Kalshi). AI
 *   markets that already had pool bets stay pools (`pricingPolicy: null`,
 *   PARIMUTUEL) until they settle; ones with books never offer it (PR #421);
 * - an EXCHANGE book (sports back/lay) or the two-outcome Polymarket exchange
 *   → "Exchange".
 * The first mode is the default.
 *
 * `betTypes` (the market's, from the lobby) has the last word: modes it
 * doesn't list are dropped (e.g. EXCHANGE while the Exchange is off), and an
 * empty list means the market takes no new bets (`closed`). Older APIs omit
 * it; the books alone decide then.
 */
const useMarketBooks = (
  marketId: string | undefined,
  {
    refetchMs = false,
    betTypes,
  }: { refetchMs?: number | false; betTypes?: BetKind[] } = {},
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
  if (betTypes?.length) {
    const allowed = modes.filter((m) =>
      MODE_KINDS[m].some((k) => betTypes.includes(k)),
    )
    // Books and betTypes disagree entirely (a stale feed): trust the books.
    if (allowed.length) modes.splice(0, modes.length, ...allowed)
  }
  /** The market takes no new bets: hide the bet button. */
  const closed = betTypes?.length === 0
  /** What the Prediction slip really is: a pool or a fixed-odds bet. */
  const predictionKind: BetKind | null = betTypes?.includes('POOL')
    ? 'POOL'
    : betTypes?.includes('FIXED_ODDS')
      ? 'FIXED_ODDS'
      : null
  /** Who it's bet against (see `opponentKinds`), from the books themselves. */
  const opponents: BetKind[] = closed
    ? []
    : modes.flatMap((m) => (m === 'prediction' ? [] : MODE_KINDS[m]))
  /** SantiBet's AI-priced markets (House and/or Exchange books). */
  const ai = view?.pricingPolicy === 'AI_DYNAMIC'
  return {
    view,
    house,
    sportsExchange,
    legacyExchange,
    modes,
    ai,
    closed,
    predictionKind,
    opponents,
    isLoading,
  }
}

export default useMarketBooks
