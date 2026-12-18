import { type QueryClient } from '@tanstack/react-query'
import {
  useSantiBetInfiniteQuery,
  useSantiBetQuery,
} from './utils'
import {
  BONUS_KEY,
  BONUS_AWARDS_KEY,
  BONUS_OFFER_KEY,
  CURRENT_BONUS_KEY,
  WALLET_BALANCE_KEY,
} from './queryKeys'
import type {
  BonusAwardsResponse,
  BonusEligibilityResponse,
  BonusHistoryResponse,
  BonusListResponse,
  BonusOffer,
  CurrentBonus,
  CurrentBonusResponse,
} from '../types/bonus.types'
import { isLiveBonus } from '../utils/bonus'

/**
 * Bonus engine — `/api/bonuses/*`. A player can hold several live bonuses
 * (ACTIVE or PENDING_KYC), each with its own balance, expiry and terms. Bonus
 * credit is shown apart from cash, never added to it. Every key starts with
 * `bonuses`, so `invalidateBonuses` refreshes the lot.
 */

export const invalidateBonuses = (qc: QueryClient) => {
  qc.invalidateQueries({ queryKey: BONUS_KEY })
  qc.invalidateQueries({ queryKey: WALLET_BALANCE_KEY })
}

/** The bonus a bet would use by default (earliest expiry, then oldest), or
 *  null. For a single "your bonus" card; the wallet uses `useBonusAwards`. */
export const useCurrentBonus = (enabled = true) => {
  const query = useSantiBetQuery<CurrentBonusResponse>({
    path: '/bonuses/current',
    queryKey: CURRENT_BONUS_KEY,
    enabled,
    queryOptions: { staleTime: 30 * 1000 },
  })
  const raw = query.data?.bonus ?? null
  const bonus: CurrentBonus | null = raw && isLiveBonus(raw.status) ? raw : null
  return { ...query, bonus }
}

/**
 * Every live bonus, in the order bets use them, and their totals
 * (`totals.balanceKobo` is the "Total bonus credit"). `awards` is the live
 * ones only; `active` those a bet can pick (status ACTIVE).
 */
export const useBonusAwards = (enabled = true) => {
  const query = useSantiBetQuery<BonusAwardsResponse>({
    path: '/bonuses/awards',
    queryKey: BONUS_AWARDS_KEY,
    enabled,
    queryOptions: { staleTime: 30 * 1000 },
  })
  const awards: CurrentBonus[] = (query.data?.data ?? []).filter((b) =>
    isLiveBonus(b.status),
  )
  const active = awards.filter((b) => b.status === 'ACTIVE')
  return { ...query, awards, active, totals: query.data?.totals ?? null }
}

/** Every bonus the player has had, newest first. */
export const useBonuses = (enabled = true) =>
  useSantiBetQuery<BonusListResponse>({
    path: '/bonuses',
    queryKey: [...BONUS_KEY, 'list'],
    enabled,
  })

/** The deposit-screen tickbox. Always fresh: one deposit can change it. */
export const useBonusOffer = (enabled = true) =>
  useSantiBetQuery<BonusOffer>({
    path: '/bonuses/offer',
    queryKey: BONUS_OFFER_KEY,
    enabled,
    queryOptions: { staleTime: 0, retry: false },
  })

// Bonus endpoints validate ids as UUIDs; raw provider ids would only 400.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * Which outcomes of a market a bonus could back, for one bonus
 * (`userBonusId`) or the one that would pay. Without a stake, balance and
 * stake limits aren't checked. `bonus` null: no live bonus (every outcome
 * comes back ineligible), so hide the bonus option. Backing only, at the
 * market's current price: the quote can still refuse.
 */
export const useBonusEligibility = (
  marketId?: string,
  enabled = true,
  userBonusId?: string,
) =>
  useSantiBetQuery<BonusEligibilityResponse>({
    path: '/bonuses/eligibility',
    params: { marketId, userBonusId },
    queryKey: [...BONUS_KEY, 'eligibility', marketId, userBonusId ?? null],
    enabled: enabled && !!marketId && UUID.test(marketId),
    queryOptions: { staleTime: 15 * 1000, retry: false },
  })

/** Bonus activity — grants, bonus bets, wins, releases and end states. */
export const useBonusHistory = (userBonusId?: string, limit = 30) =>
  useSantiBetInfiniteQuery<BonusHistoryResponse>({
    path: '/bonuses/history',
    queryKey: [...BONUS_KEY, 'history', { userBonusId, limit }],
    params: { userBonusId, limit },
    enabled: true,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  })
