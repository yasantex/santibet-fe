import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useCookies } from 'react-cookie'
import { isAxiosError } from 'axios'
import { apiClient } from './utils'
import { accountRefusalText } from '../utils/accountRefusal'
import type {
  BoardPeriod,
  CreditLine,
  ListResponse,
  PickPayload,
  PickResponse,
  QuestionTab,
  TournamentBoard,
  TournamentDetail,
  TournamentPickRow,
  TournamentQuestion,
  TournamentSummary,
} from '../types/tournament.types'

/*
 * Tournaments API (`/api/tournaments`, signed-in only). Every list comes
 * back as `{ data: [...] }`; the leaderboard adds `me` and paging fields.
 */

const BASE = '/tournaments'
export const TOURNAMENTS_KEY = ['tournaments']

type Raw = Record<string, unknown>

const num = (v: unknown, fallback = 0) => {
  const n = typeof v === 'string' ? Number(v) : (v as number)
  return Number.isFinite(n) ? n : fallback
}

// ---------------------------------------------------------------- requests

const useToken = () => {
  const [cookies] = useCookies(['token'])
  return cookies?.token as string | undefined
}

const authed = (token?: string) => ({
  headers: token ? { Authorization: `Bearer ${token}` } : {},
})

const get = async <T,>(path: string, token?: string, params?: Raw) =>
  (await apiClient.get<T>(path, { ...authed(token), params })).data

// ------------------------------------------------------------------- hooks

export const useTournaments = () => {
  const token = useToken()
  return useQuery({
    queryKey: [...TOURNAMENTS_KEY, 'list'],
    enabled: !!token,
    queryFn: async () =>
      (await get<ListResponse<TournamentSummary>>(BASE, token)).data ?? [],
  })
}

export const useTournament = (slug?: string) => {
  const token = useToken()
  return useQuery({
    queryKey: [...TOURNAMENTS_KEY, slug],
    enabled: !!token && !!slug,
    // The balance and top-up time move as picks settle.
    refetchInterval: 60_000,
    queryFn: () => get<TournamentDetail>(`${BASE}/${slug}`, token),
  })
}

export const useTournamentQuestions = (slug: string | undefined, status: QuestionTab) => {
  const token = useToken()
  return useQuery({
    queryKey: [...TOURNAMENTS_KEY, slug, 'questions', status],
    enabled: !!token && !!slug,
    // Open questions carry live odds.
    refetchInterval: status === 'open' ? 30_000 : false,
    queryFn: async () =>
      (
        await get<ListResponse<TournamentQuestion>>(`${BASE}/${slug}/questions`, token, {
          status,
        })
      ).data ?? [],
  })
}

export const useTournamentPicks = (slug?: string, enabled = true) => {
  const token = useToken()
  return useQuery({
    queryKey: [...TOURNAMENTS_KEY, slug, 'picks'],
    enabled: !!token && !!slug && enabled,
    queryFn: async () =>
      (await get<ListResponse<TournamentPickRow>>(`${BASE}/${slug}/picks`, token)).data ?? [],
  })
}

export const useTournamentCredits = (slug?: string, enabled = true) => {
  const token = useToken()
  return useQuery({
    queryKey: [...TOURNAMENTS_KEY, slug, 'credits'],
    enabled: !!token && !!slug && enabled,
    queryFn: async () =>
      (await get<ListResponse<CreditLine>>(`${BASE}/${slug}/credits`, token)).data ?? [],
  })
}

export const useTournamentBoard = (
  slug: string | undefined,
  period: BoardPeriod,
  limit = 50,
  offset = 0,
) => {
  const token = useToken()
  return useQuery({
    queryKey: [...TOURNAMENTS_KEY, slug, 'leaderboard', { period, limit, offset }],
    enabled: !!token && !!slug,
    placeholderData: (prev) => prev,
    queryFn: async () => {
      const board = await get<TournamentBoard>(`${BASE}/${slug}/leaderboard`, token, {
        period,
        limit,
        offset,
      })
      return { ...board, period: board.period ?? period, data: board.data ?? [] }
    },
  })
}

export const useJoinTournament = (slug?: string) => {
  const token = useToken()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async () =>
      (await apiClient.post<TournamentDetail>(`${BASE}/${slug}/join`, {}, authed(token))).data,
    onSuccess: (detail) => {
      qc.setQueryData([...TOURNAMENTS_KEY, slug], detail)
      void qc.invalidateQueries({ queryKey: TOURNAMENTS_KEY })
    },
  })
}

export const usePlacePick = (slug?: string) => {
  const token = useToken()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ questionId, ...body }: PickPayload & { questionId: string }) =>
      (
        await apiClient.post<PickResponse>(
          `${BASE}/${slug}/questions/${questionId}/pick`,
          body,
          authed(token),
        )
      ).data,
    onSuccess: (res) => {
      // The response carries the new balance: show it straight away.
      if (typeof res?.balance === 'number') {
        qc.setQueryData<TournamentDetail>([...TOURNAMENTS_KEY, slug], (t) =>
          t ? { ...t, me: { ...t.me, balance: res.balance } } : t,
        )
      }
      // The question's pick, my picks and credit history change too.
      void qc.invalidateQueries({
        queryKey: [...TOURNAMENTS_KEY, slug],
        predicate: (q) => q.queryKey.length > 2,
      })
      void qc.invalidateQueries({ queryKey: [...TOURNAMENTS_KEY, 'list'] })
    },
  })
}

// ---------------------------------------------------------------- helpers

/** "1,250 credits" / "1 credit". */
export const formatCredits = (n: number) =>
  `${n.toLocaleString('en-NG')} credit${Math.abs(n) === 1 ? '' : 's'}`

/** "+320" / "−45" / "0". */
export const signedCredits = (n: number) =>
  n > 0 ? `+${n.toLocaleString('en-NG')}` : n < 0 ? `−${Math.abs(n).toLocaleString('en-NG')}` : '0'

/** What a pick returns if right: floor(stake ÷ price), capped at stake × multiple. */
export const pickReturn = (stake: number, price: number | null, maxMultiple: number) => {
  if (!(stake > 0) || !price || price <= 0) return 0
  return Math.min(Math.floor(stake / price), stake * maxMultiple)
}

/** The error code from a tournaments request, with its details. */
export const tournamentError = (err: unknown) => {
  const data = isAxiosError(err) ? (err.response?.data as Raw | undefined) : undefined
  return {
    code: typeof data?.code === 'string' ? data.code : null,
    details: (data?.details ?? {}) as Raw,
    data,
  }
}

/** Player-facing wording for pick refusals. */
export const pickErrorText = (err: unknown): string => {
  const { code, details, data } = tournamentError(err)
  switch (code) {
    case 'STAKE_OUT_OF_RANGE':
      return `Stake 1 to ${num(details.max).toLocaleString('en-NG')} credits.`
    case 'INSUFFICIENT_CREDITS':
      return 'Not enough credits.'
    case 'QUESTION_LOCKED':
      return 'This question has closed.'
    case 'ALREADY_PICKED':
      return 'You’ve already picked on this question.'
    case 'PRICE_UNAVAILABLE':
      return 'Odds are moving. Try again shortly.'
    case 'TOURNAMENT_NOT_JOINED':
      return 'Join the tournament to make picks.'
    default:
      return accountRefusalText(data) ?? (data?.message as string) ?? 'We couldn’t place that pick.'
  }
}

export const CREDIT_REASON_LABELS: Record<string, string> = {
  START: 'Starting credits',
  TOP_UP: 'Free top-up',
  STAKE: 'Pick',
  PAYOUT: 'Won',
  VOID_REFUND: 'Refunded (question cancelled)',
  ADMIN_ADJUST: 'Adjustment',
}
