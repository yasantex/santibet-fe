import { useMemo } from 'react'
import { useNavigate } from 'react-router'
import { useComboQuote } from '../data_layer/bets'
import { useAppDispatch, useAppSelector } from '../utils/hooks'
import {
  addOrReplaceMarketLeg,
  clearSlip,
  removeLeg,
  updateLegPrices,
  MAX_COMBO_LEGS,
} from '../redux/comboSlipSlice'
import { isMarketOpen, marketHref, marketSport } from '../utils/marketDisplay'
import { isPeerOnly } from '../utils/betKind'
import { isResultMarket } from '../utils/sportsMatches'
import { toMajorUnits } from '../utils/functions'
import { showWarningToast } from '../utils/toastUtils'
import type { UiMarket, UiOutcome } from '../types/market.types'
import type { ComboLeg } from '../types/combo.types'

/** Shown when a second market from an already-selected event is attempted. */
export const ONE_PER_EVENT_MESSAGE =
  'You can only select one market per event in a combo bet.'

/** Sports, Esports, or a subcategory of either (e.g. `sports-soccer`). */
const COMBO_CATEGORY = /^e?sports(-|$)/

/** Combos are sports-only: anything filed under Sports or Esports or below
 *  them (Polymarket's soccer is `sports-soccer`; BE, 2026-12-07), plus the
 *  API-Sports match markets, whose series key resolves to a sport. */
export const isSportsMarket = (market: {
  seriesKey?: string | null
  category?: string
  categorySlug?: string
}): boolean =>
  COMBO_CATEGORY.test((market.categorySlug ?? '').toLowerCase()) ||
  COMBO_CATEGORY.test((market.category ?? '').toLowerCase()) ||
  marketSport(market) !== null

/** A combo needs two or more picks; a slip with just one places a single bet. */
export const MIN_COMBO_LEGS = 2

/** The match a market belongs to: its spreads and totals can come under a
 *  separate "More Markets" event, but it's still the one game. */
const matchIdOf = (market: UiMarket) =>
  market.parentEventId || market.eventId || market.id

const toLeg = (market: UiMarket, outcome: UiOutcome): ComboLeg => ({
  marketId: market.id,
  eventId: matchIdOf(market),
  outcomeId: outcome.id,
  outcomeLabel: outcome.label,
  marketTitle: market.title,
  eventTitle: market.eventTitle || market.title,
  league: market.subtitle || undefined,
  imageUrl: market.imageUrl ?? null,
  price: outcome.price,
  minStakeMinor: market.minStakeMinor ?? null,
  closeTime: market.closeTime || null,
  teams: market.teams ?? null,
  addedAt: Date.now(),
})

/**
 * Sports bet slip. One selection places a single bet; two or more make a combo
 * (parlay) — a set of sports selections that all have to win.
 * Combined decimal odds are the product of each leg's (1 / implied-probability),
 * so the payout is `stake × combinedOdds`. Backed by a persisted Redux slice,
 * so the slip survives navigation and refresh.
 */
export const useComboSlip = () => {
  const dispatch = useAppDispatch()
  const navigate = useNavigate()
  const legs = useAppSelector((s) => s.comboSlip.legs)

  const derived = useMemo(() => {
    const prices = legs.map((l) => l.price)
    const hasInvalidLeg = prices.some((p) => !(p > 0))
    // Combined implied probability = product of each leg's probability.
    const comboProb = prices.reduce((acc, p) => acc * (p > 0 ? p : 0), 1)
    const combinedOdds =
      legs.length && !hasInvalidLeg && comboProb > 0 ? 1 / comboProb : 0
    const minStakeNaira = legs.reduce<number | null>((max, l) => {
      if (l.minStakeMinor == null) return max
      const naira = toMajorUnits(l.minStakeMinor)
      return max == null ? naira : Math.max(max, naira)
    }, null)
    return { hasInvalidLeg, combinedOdds, minStakeNaira }
  }, [legs])

  const isInSlip = (outcomeId: string) =>
    legs.some((l) => l.outcomeId === outcomeId)

  /** The outcome selected for a given market (for highlighting on cards). */
  const selectedOutcomeIdForMarket = (marketId?: string) =>
    marketId ? (legs.find((l) => l.marketId === marketId)?.outcomeId ?? null) : null

  /**
   * Toggle a selection on the ticket, enforcing one market per event:
   * - tapping the same outcome again removes it,
   * - tapping a different outcome of a market already on the ticket switches
   *   the pick within that market (allowed),
   * - the same goes for a match's results when each is its own Yes/No market
   *   (home, draw, away),
   * - tapping a market from an event that already has a *different* market is
   *   blocked with a clear message,
   * - a Peer-only market opens its page on that outcome instead,
   * - otherwise it's added (up to the leg cap).
   */
  const toggle = (market: UiMarket, outcome: UiOutcome) => {
    const eventId = matchIdOf(market)
    // Same outcome already selected → deselect.
    if (legs.some((l) => l.outcomeId === outcome.id)) {
      dispatch(removeLeg(outcome.id))
      return
    }
    if (!isMarketOpen(market)) {
      showWarningToast('This market is closed')
      return
    }
    if (isPeerOnly(market)) {
      navigate(marketHref(market, outcome.id))
      return
    }
    const sameMarketOnTicket = legs.some((l) => l.marketId === market.id)
    const otherResult = isResultMarket(market)
      ? legs.find(
          (l) =>
            l.eventId === eventId &&
            l.marketId !== market.id &&
            isResultMarket({ title: l.marketTitle }),
        )
      : undefined
    if (otherResult) {
      dispatch(removeLeg(otherResult.outcomeId))
    } else if (!sameMarketOnTicket) {
      // A different market from the same event is not allowed on a combo.
      if (legs.some((l) => l.eventId === eventId)) {
        showWarningToast(ONE_PER_EVENT_MESSAGE)
        return
      }
      if (legs.length >= MAX_COMBO_LEGS) {
        showWarningToast(`A combo can have at most ${MAX_COMBO_LEGS} selections.`)
        return
      }
    }
    dispatch(addOrReplaceMarketLeg(toLeg(market, outcome)))
  }

  /**
   * Pick a market of a match, replacing whatever pick that match already has
   * (e.g. moving from Over 2.5 to Over 1.5). Tapping the pick already on the
   * ticket removes it, and a Peer-only market opens its page, as with
   * `toggle`. Returns whether a pick was replaced.
   */
  const pickForMatch = (market: UiMarket, outcome: UiOutcome): boolean => {
    if (legs.some((l) => l.outcomeId === outcome.id)) {
      dispatch(removeLeg(outcome.id))
      return false
    }
    if (!isMarketOpen(market)) {
      showWarningToast('This market is closed')
      return false
    }
    if (isPeerOnly(market)) {
      navigate(marketHref(market, outcome.id))
      return false
    }
    const current = legs.find((l) => l.eventId === matchIdOf(market))
    if (!current && legs.length >= MAX_COMBO_LEGS) {
      showWarningToast(`A combo can have at most ${MAX_COMBO_LEGS} selections.`)
      return false
    }
    if (current && current.marketId !== market.id) dispatch(removeLeg(current.outcomeId))
    dispatch(addOrReplaceMarketLeg(toLeg(market, outcome)))
    return !!current && current.marketId !== market.id
  }

  const remove = (outcomeId: string) => dispatch(removeLeg(outcomeId))
  const clear = () => dispatch(clearSlip())
  /** Lock in re-quoted leg prices (outcomeId → price) the player accepted. */
  const acceptPrices = (prices: Record<string, number>) =>
    dispatch(updateLegPrices(prices))

  /** Potential payout for a naira stake at the current combined odds. */
  const payout = (stakeNaira: number) =>
    derived.combinedOdds > 0 ? stakeNaira * derived.combinedOdds : 0

  return {
    legs,
    legCount: legs.length,
    maxLegs: MAX_COMBO_LEGS,
    minLegs: MIN_COMBO_LEGS,
    /** One pick: the slip places it as a single (pool) bet, not a combo. */
    isSingle: legs.length === 1,
    combinedOdds: derived.combinedOdds,
    hasInvalidLeg: derived.hasInvalidLeg,
    minStakeNaira: derived.minStakeNaira,
    isInSlip,
    selectedOutcomeIdForMarket,
    toggle,
    pickForMatch,
    remove,
    clear,
    acceptPrices,
    payout,
  }
}

/** Any stake will do: combined odds don't depend on it, and a fixed one lets
 *  every badge share one cached quote. */
const BADGE_QUOTE_STAKE = '100000'

/**
 * The slip's combined odds as the server prices them — the house's combo
 * margin included — for the badges outside the slip (bet-slip button, market
 * panel). Falls back to the slip's own sum while signed out or until the quote
 * for the current legs arrives.
 */
export const useQuotedComboOdds = () => {
  const { legs, combinedOdds } = useComboSlip()
  const body =
    legs.length >= MIN_COMBO_LEGS
      ? {
          stake: BADGE_QUOTE_STAKE,
          legs: legs.map((l) => ({ marketId: l.marketId, outcomeId: l.outcomeId })),
        }
      : null
  const { data } = useComboQuote(body)
  const matches =
    !!data &&
    data.legs.length === legs.length &&
    legs.every((l) => data.legs.some((q) => q.outcomeId === l.outcomeId))
  const quoted = matches ? Number(data.combinedOdds) : 0
  return quoted > 0 ? quoted : combinedOdds
}
