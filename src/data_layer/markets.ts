import { useEffect, useMemo, useRef } from 'react'
import { eventsForBetTab } from '../utils/betKind'
import {
  keepPreviousData,
  useInfiniteQuery,
  useQueries,
  useQuery,
  useQueryClient,
  type InfiniteData,
} from '@tanstack/react-query'
import { isAxiosError } from 'axios'
import { useDebounce } from 'use-debounce'
import { apiClient, type QueryParams } from './utils'
import { toCents, toMajorUnits, toPercent } from '../utils/functions'
import {
  categoryIcon,
  marketDisplayTitle,
  withoutMoreMarketsDuplicates,
} from '../utils/marketDisplay'
import { TOP_LEAGUES, type TopLeague } from '../utils/footballLeagues'
import type { SearchResult, SearchSection } from '../utils/constants'
import type {
  ApiEvent,
  ApiEventListResponse,
  ApiMarket,
  ApiMarketListResponse,
  ChartInterval,
  ChartMode,
  ChartPoint,
  EventHistoryResponse,
  HistoryBook,
  LobbyCategory,
  LobbyEvent,
  LobbyEventListResponse,
  LobbyHome,
  LobbyMarket,
  LobbySearchEvent,
  LobbySearchMarket,
  LobbySearchResponse,
  LobbyStatus,
  MarketChart,
  MarketHistoryResponse,
  MarketStatus,
  MarketTrade,
  OrderBook,
  Quote,
  UiEvent,
  UiMarket,
  UiOutcome,
} from '../types/market.types'

/**
 * Market data lives behind two possible feeds:
 *  - MARKET_BASE (`/market`): raw provider catalogue — live today.
 *  - LOBBY_BASE (`/lobby`): curated player feed — richer schema, currently
 *    empty until markets are published on the backend.
 * Swapping feeds later is a matter of pointing these consts (and the
 * normalizers) at the lobby responses.
 */
export const MARKET_BASE = '/market'
export const LOBBY_BASE = '/lobby'

const YES_LABELS = ['yes', 'up', 'over', 'win', 'true']

// ── Normalizers ───────────────────────────────────────────────────────

export const normalizeOutcome = (o: ApiMarket['outcomes'][number]): UiOutcome => ({
  id: o.id,
  label: o.label,
  price: o.price,
  cents: toCents(o.price),
  percent: toPercent(o.price),
})

/** Coerce a raw min-stake (kobo, possibly a string) to a positive number or null. */
const toMinStakeMinor = (raw: number | string | null | undefined): number | null => {
  if (raw == null) return null
  const n = Number(raw)
  return Number.isFinite(n) && n > 0 ? n : null
}

export const normalizeMarket = (
  m: ApiMarket,
  category = 'General',
  eventTitle?: string,
): UiMarket => {
  const outcomes = (m.outcomes ?? []).map(normalizeOutcome)
  const yes =
    outcomes.find((o) => YES_LABELS.includes(o.label.toLowerCase())) ??
    outcomes[0]
  const no =
    outcomes.find((o) => o.id !== yes?.id) ??
    outcomes[1] ??
    (outcomes.length === 1
      ? {
          id: `${yes?.id}-no`,
          label: 'No',
          price: 1 - (yes?.price ?? 0),
          cents: 100 - (yes?.cents ?? 0),
          percent: 100 - (yes?.percent ?? 0),
        }
      : undefined)

  return {
    id: m.id,
    eventId: m.eventId,
    provider: m.provider,
    title: m.title,
    eventTitle,
    subtitle: m.subtitle ?? '',
    category,
    status: m.status,
    openTime: m.openTime,
    closeTime: m.closeTime,
    volume: m.volume,
    liquidity: m.liquidity,
    resolvedOutcomeId: m.resolvedOutcomeId,
    rules: m.rules,
    minStakeMinor: toMinStakeMinor(m.minStakeMinor),
    outcomes,
    yes,
    no,
  }
}

export const normalizeEvent = (e: ApiEvent): UiEvent => ({
  id: e.id,
  provider: e.provider,
  title: e.title,
  category: e.category,
  closeTime: e.closeTime,
  // Event-nested markets carry a null eventId and live in a different id space
  // than the flat /market/markets feed. Stamp the parent event id so the detail
  // page can resolve the market back through /market/events/{id}.
  markets: (e.markets ?? []).map((m) =>
    normalizeMarket({ ...m, eventId: m.eventId || e.id }, e.category, e.title),
  ),
})

// ── Lobby normalizers ─────────────────────────────────────────────────

/** A bid/ask strictly inside (0, 1), else null (0 means "no quote"). */
const toQuotePrice = (raw: number | null | undefined): number | null =>
  typeof raw === 'number' && raw > 0 && raw < 1 ? raw : null

/** Decimal odds above 1, else null (the feed sends 0 when unpriced). */
const toDecimalOdds = (raw: number | null | undefined): number | null =>
  typeof raw === 'number' && raw > 1 ? raw : null

const LOBBY_STATUS: Record<LobbyStatus, MarketStatus> = {
  OPEN: 'open',
  CLOSED: 'closed',
  PAUSED: 'paused',
  SETTLED: 'settled',
  VOIDED: 'voided',
  DISPUTED: 'disputed',
  UNKNOWN: 'unknown',
}

/** Statuses where a market is still in play. Paused counts: in-play
 *  markets pause briefly (a goal, a VAR check) without the game ending. */
const IN_PLAY_STATUSES: MarketStatus[] = ['open', 'paused']

/**
 * The feed can leave `live` set after a game ends, so a settled market (or
 * the bet on it) would still show LIVE. Only a market still trading is live.
 */
const isInPlay = (live: boolean | null | undefined, status: MarketStatus) =>
  !!live && IN_PLAY_STATUSES.includes(status)

const numberOrNull = (v: string | number | null | undefined) => {
  if (v == null || v === '') return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}
const koboToNaira = (v: string | number | null | undefined) => {
  const n = numberOrNull(v)
  return n == null ? null : n / 100
}

export const normalizeLobbyMarket = (
  m: LobbyMarket,
  category = 'General',
  eventId = '',
  imageUrl: string | null = null,
  eventTitle?: string,
): UiMarket => {
  const outcomes = (m.outcomes ?? []).map((o) => ({
    id: o.id,
    label: o.label,
    price: o.price,
    cents: toCents(o.price),
    percent:
      typeof o.impliedPercent === 'number'
        ? Math.round(o.impliedPercent)
        : toPercent(o.price),
    ask: toQuotePrice(o.ask),
    bid: toQuotePrice(o.bid),
    stale: o.stale ?? false,
    decimalOdds: toDecimalOdds(o.decimalOdds),
  }))
  const yes =
    outcomes.find((o) => YES_LABELS.includes(o.label.toLowerCase())) ??
    outcomes[0]
  const no = outcomes.find((o) => o.id !== yes?.id) ?? outcomes[1]

  const status = LOBBY_STATUS[m.status] ?? 'unknown'

  return {
    id: m.id,
    eventId,
    provider: 'polymarket',
    title: m.title,
    eventTitle,
    subtitle: m.subtitle ?? '',
    category,
    status,
    openTime: m.openTime,
    closeTime: m.closeTime,
    volume: Number(m.volume) || 0,
    // Kept apart (graph requirements): SantiBet's own matched volume, kobo
    // → naira, and the partner market's volume in its own currency.
    ...(m.matchedVolume !== undefined
      ? {
          matchedVolume: koboToNaira(m.matchedVolume),
          matchedVolume24h: koboToNaira(m.matchedVolume24h),
          externalVolume: numberOrNull(m.externalVolume),
          externalVolumeCurrency: m.externalVolumeCurrency ?? null,
          externalVolumeSource: m.externalVolumeSource ?? null,
        }
      : {}),
    liquidity: Number(m.liquidity) || 0,
    slug: m.slug,
    imageUrl: m.imageUrl ?? imageUrl,
    live: isInPlay(m.live, status),
    seriesKey: m.seriesKey ?? null,
    durationSeconds: m.durationSeconds ?? null,
    resolvedOutcomeId: m.resolvedOutcomeId,
    rules: m.rules,
    minStakeMinor: toMinStakeMinor(m.minStakeMinor),
    executionModel: m.executionModel ?? null,
    betTypes: Array.isArray(m.betTypes) ? m.betTypes : undefined,
    pricingPolicy: m.pricingPolicy ?? null,
    tradeCount: typeof m.tradeCount === 'number' ? m.tradeCount : null,
    outcomes,
    yes,
    no,
  }
}

export const normalizeLobbyEvent = (e: LobbyEvent): UiEvent => {
  const category = e.category?.name ?? 'General'
  const categorySlug = (e.category?.slug ?? category).toLowerCase()
  return {
    id: e.id,
    provider: e.provider === 'KALSHI' ? 'kalshi' : 'polymarket',
    title: e.title,
    category,
    categorySlug,
    closeTime: e.closeTime,
    slug: e.slug,
    parentEventId: e.parentEventId ?? null,
    imageUrl: e.imageUrl,
    // A finished event isn't live, even if the feed still says so: it needs
    // at least one market still in play (when its markets are included).
    live:
      !!e.live &&
      (!e.markets?.length ||
        e.markets.some((m) =>
          IN_PLAY_STATUSES.includes(LOBBY_STATUS[m.status] ?? 'unknown'),
        )),
    liveState: e.liveState ?? null,
    matchCentre: e.matchCentre ?? false,
    featured: e.featured ?? false,
    pinned: e.pinned ?? false,
    source: e.source,
    teams: e.teams ?? null,
    recentBetCount: e.recentBetCount ?? null,
    marketCount: e.marketCount ?? e.markets?.length ?? 0,
    markets: (e.markets ?? []).map((m) => ({
      ...normalizeLobbyMarket(m, category, e.id, e.imageUrl, e.title),
      categorySlug,
      // Markets render on their own (cards, match rows), so they carry the
      // event's teams for logos, and its recent bet count for Trending.
      teams: e.teams ?? null,
      league: e.league ?? null,
      parentEventId: e.parentEventId ?? null,
      recentBetCount: e.recentBetCount ?? null,
      pinned: e.pinned ?? false,
    })),
  }
}

// ── Feed resolution ───────────────────────────────────────────────────
// Prefer the curated lobby feed; fall back to the raw provider catalogue
// while the lobby has no published markets. Resolved once per session.

type Feed = 'lobby' | 'market'
let feedPromise: Promise<Feed> | undefined

const resolveFeed = (): Promise<Feed> => {
  if (!feedPromise) {
    feedPromise = apiClient
      .get<LobbyCategory[]>(`${LOBBY_BASE}/categories`)
      .then((res) =>
        Array.isArray(res.data) && res.data.length > 0 ? 'lobby' : 'market',
      )
      .catch(() => 'market' as Feed)
  }
  return feedPromise
}

// ── Fetchers (public — no auth gating) ────────────────────────────────

const buildQuery = (params?: QueryParams) => {
  const entries = Object.entries(params ?? {}).filter(
    ([, v]) => v !== undefined && v !== null && v !== '',
  )
  if (!entries.length) return ''
  return `?${new URLSearchParams(
    entries.map(([k, v]) => [k, String(v)]),
  ).toString()}`
}

const get = async <T>(path: string, params?: QueryParams): Promise<T> => {
  const res = await apiClient.get<T>(`${path}${buildQuery(params)}`)
  return res.data
}

// ── Hooks ─────────────────────────────────────────────────────────────

export interface MarketQueryParams extends QueryParams {
  provider?: string
  status?: string
  eventId?: string
  limit?: number
}

export const useMarkets = (params: MarketQueryParams = {}) =>
  useQuery({
    queryKey: ['markets', params],
    queryFn: async () => {
      const res = await get<ApiMarketListResponse>(
        `${MARKET_BASE}/markets`,
        params,
      )
      return {
        markets: (res.data ?? []).map((m) => normalizeMarket(m)),
        cursor: res.cursor,
      }
    },
  })

export const useMarketsInfinite = (params: MarketQueryParams = {}) =>
  useInfiniteQuery<
    { markets: UiMarket[]; cursor: string | null },
    Error,
    InfiniteData<{ markets: UiMarket[]; cursor: string | null }, string | undefined>,
    (string | MarketQueryParams)[],
    string | undefined
  >({
    queryKey: ['markets-infinite', params],
    initialPageParam: undefined,
    queryFn: async ({ pageParam }) => {
      const res = await get<ApiMarketListResponse>(`${MARKET_BASE}/markets`, {
        ...params,
        cursor: pageParam,
      })
      return {
        markets: (res.data ?? []).map((m) => normalizeMarket(m)),
        cursor: res.cursor,
      }
    },
    getNextPageParam: (last) => last.cursor ?? undefined,
  })

export const fetchMarketById = async (
  id: string,
  eventId?: string,
): Promise<UiMarket> => {
  const feed = await resolveFeed()
  // Lobby detail accepts a stable DB id or slug and never 404s across id
  // spaces; only fall through to the raw catalogue if it genuinely 404s
  // (e.g. an old bookmark pointing at a raw provider id).
  if (feed === 'lobby') {
    try {
      return normalizeLobbyMarket(
        await get<LobbyMarket>(`${LOBBY_BASE}/markets/${id}`),
        'General',
        eventId ?? '',
      )
    } catch (err) {
      if (!(isAxiosError(err) && err.response?.status === 404)) throw err
      // Recurring series (e.g. BTC hourly) roll over: the round id is
      // ephemeral. Resolve the *current* round via the stable event.
      if (eventId) {
        const ev = normalizeLobbyEvent(
          await get<LobbyEvent>(`${LOBBY_BASE}/events/${eventId}`),
        )
        const current =
          ev.markets.find((m) => m.id === id) ??
          ev.markets.find((m) => m.live) ??
          ev.markets[0]
        if (current) return current
      }
      // else fall through to the raw catalogue below
    }
  }

  try {
    const m = await get<ApiMarket>(`${MARKET_BASE}/markets/${id}`)
    return normalizeMarket(m)
  } catch (err) {
    // Ids sourced from the events feed 404 on the single-market endpoint;
    // fall back to locating the market inside its event.
    if (isAxiosError(err) && err.response?.status === 404) {
      // 1. Known event (in-app navigation carries ?event=): resolve directly.
      if (eventId) {
        const ev = await get<ApiEvent>(`${MARKET_BASE}/events/${eventId}`)
        const found = (ev.markets ?? []).find((mm) => mm.id === id)
        if (found) {
          return normalizeMarket({ ...found, eventId: ev.id }, ev.category)
        }
      }
      // 2. Bare deep link: scan the events feed for the market id.
      const list = await get<ApiEventListResponse>(`${MARKET_BASE}/events`, {
        limit: 100,
      })
      for (const ev of list.data ?? []) {
        const found = (ev.markets ?? []).find((mm) => mm.id === id)
        if (found) {
          return normalizeMarket({ ...found, eventId: ev.id }, ev.category)
        }
      }
    }
    throw err
  }
}

export const useMarket = (
  id?: string,
  eventId?: string,
  // Poll when the live stream can't push this market's prices.
  refetchInterval: number | false = false,
) =>
  useQuery({
    queryKey: ['market', id, eventId],
    enabled: !!id,
    retry: false,
    refetchInterval,
    queryFn: () => fetchMarketById(id as string, eventId),
  })

export interface EventQueryParams extends QueryParams {
  provider?: string
  status?: string
  source?: string
  category?: string
  /** League slug, or up to 20 separated by commas ("ucl,la-liga"). */
  league?: string
  q?: string
  featured?: boolean
  live?: boolean
  /** `trending`: partner-volume score ("Breaking"). `most_bets`: open events
   *  ranked by SantiBet bets in the last 24h (the Trending tab). */
  sort?: 'trending' | 'closing_soon' | 'newest' | 'most_bets'
  /** Only events with a market taking this kind of bet now (lobby feed). */
  betType?: 'house' | 'exchange' | 'pool' | 'fixed_odds'
  limit?: number
}

const fetchEvents = async (
  params: EventQueryParams,
  cursor?: string,
): Promise<{ events: UiEvent[]; cursor: string | null }> => {
  const feed = await resolveFeed()
  if (feed === 'lobby') {
    const res = await get<LobbyEventListResponse>(`${LOBBY_BASE}/events`, {
      ...params,
      cursor,
    })
    return { events: (res.data ?? []).map(normalizeLobbyEvent), cursor: res.cursor }
  }
  const res = await get<ApiEventListResponse>(`${MARKET_BASE}/events`, {
    ...params,
    cursor,
  })
  return { events: (res.data ?? []).map(normalizeEvent), cursor: res.cursor }
}

// List pages aren't on the live stream, so their prices refresh on a timer
// (paused while the tab is in the background).
const LIST_REFRESH_MS = 30_000

export const useEvents = (params: EventQueryParams = {}, enabled = true) =>
  useQuery({
    queryKey: ['events', params],
    enabled,
    refetchInterval: LIST_REFRESH_MS,
    queryFn: () => fetchEvents(params),
  })

// Several pages of matches, so only the open league refreshes like a list.
const TOP_LEAGUES_REFRESH_MS = 5 * 60_000
const TOP_LEAGUES_PARAMS: EventQueryParams = {
  category: 'sports',
  league: TOP_LEAGUES.map((l) => l.slug).join(','),
  limit: 100,
  sort: 'closing_soon',
}

/**
 * Every open match in football's top leagues, soonest first. The Sports feed
 * only reaches them many pages in, so they're asked for by league; the pages
 * load one after another. `open` is the league being viewed.
 */
export const useTopLeagueEvents = (enabled: boolean, open?: TopLeague) => {
  const all = useInfiniteQuery({
    queryKey: ['events', 'top-leagues'],
    enabled,
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) => fetchEvents(TOP_LEAGUES_PARAMS, pageParam),
    getNextPageParam: (last) => last.cursor ?? undefined,
    staleTime: TOP_LEAGUES_REFRESH_MS,
    refetchInterval: TOP_LEAGUES_REFRESH_MS,
  })
  const { hasNextPage, isFetching, isError, fetchNextPage } = all
  useEffect(() => {
    if (enabled && hasNextPage && !isFetching && !isError) void fetchNextPage()
  }, [enabled, hasNextPage, isFetching, isError, fetchNextPage])

  const own = useEvents({ ...TOP_LEAGUES_PARAMS, league: open?.slug }, enabled && !!open)

  const events = useMemo(() => {
    const listed = (all.data?.pages ?? []).flatMap((p) => p.events)
    if (!open || !own.data) return listed
    return [
      ...own.data.events,
      ...listed.filter((e) => e.markets[0]?.league?.slug !== open.slug),
    ]
  }, [all.data, own.data, open])
  return { events, isLoading: open ? own.isLoading : all.isLoading }
}

// Categories pinned to the front of the nav, in this order. The API has no
// sort field, so anything not listed keeps the order the API returns it in.
const PINNED_CATEGORY_SLUGS = ['sports']

const pinnedRank = (c: LobbyCategory) => {
  const i = PINNED_CATEGORY_SLUGS.indexOf(c.slug.toLowerCase())
  return i === -1 ? PINNED_CATEGORY_SLUGS.length : i
}

/**
 * Live category tree from the lobby (GET /api/lobby/categories) — flat list,
 * subcategories carry `parentSlug`. Admins create categories at runtime, so
 * this refetches on focus and every few minutes rather than being cached for
 * the session. Only categories with events are returned. Lobby-only; empty on
 * the raw fallback feed.
 */
export const useLobbyCategories = () =>
  useQuery({
    queryKey: ['lobby-categories-nav'],
    queryFn: () =>
      get<LobbyCategory[]>(`${LOBBY_BASE}/categories`).catch(() => []),
    // Array sort is stable, so unpinned categories keep their API order.
    select: (cats) => [...cats].sort((a, b) => pinnedRank(a) - pinnedRank(b)),
    staleTime: 60_000,
    refetchInterval: 5 * 60_000,
    refetchOnWindowFocus: true,
  })

/**
 * Slug of an event's top-level category: "sports-basketball" → "sports". The
 * API files a game under its subcategory. Pass the category list when you have
 * it: without it, a parent with a dash of its own ("climate-science") is cut
 * short.
 */
export const topCategoryOf = (
  e: Pick<UiEvent, 'category' | 'categorySlug'>,
  categories: LobbyCategory[] = [],
): string => {
  const slug = (e.categorySlug ?? e.category).toLowerCase()
  const known = categories.find((c) => c.slug.toLowerCase() === slug)
  return known
    ? (known.parentSlug?.toLowerCase() ?? slug)
    : slug.split('-')[0]
}

/** Events per page on the home grid; search suggestions read the same list. */
export const HOME_EVENTS_LIMIT = 60

export const useEventsInfinite = (
  params: EventQueryParams = {},
  // Keep the previous results on screen while new params load (e.g. typing a search).
  {
    keepPrevious = false,
    enabled = true,
  }: { keepPrevious?: boolean; enabled?: boolean } = {},
) =>
  useInfiniteQuery<
    { events: UiEvent[]; cursor: string | null },
    Error,
    InfiniteData<{ events: UiEvent[]; cursor: string | null }, string | undefined>,
    (string | EventQueryParams)[],
    string | undefined
  >({
    queryKey: ['events-infinite', params],
    enabled,
    initialPageParam: undefined,
    queryFn: ({ pageParam }) => fetchEvents(params, pageParam),
    getNextPageParam: (last) => last.cursor ?? undefined,
    placeholderData: keepPrevious ? keepPreviousData : undefined,
    refetchInterval: LIST_REFRESH_MS,
  })

const LIVE_REFRESH_MS = 15_000

/**
 * In-play events (GET /api/lobby/live). Lobby feed only — the raw catalogue has
 * no live concept, so it resolves to an empty list there.
 */
export const useLiveEvents = (
  params: EventQueryParams = {},
  enabled = true,
  refreshMs = LIVE_REFRESH_MS,
) =>
  useQuery({
    queryKey: ['lobby-live', params],
    enabled,
    refetchInterval: refreshMs,
    queryFn: async (): Promise<{ events: UiEvent[]; cursor: string | null }> => {
      const feed = await resolveFeed()
      if (feed !== 'lobby') return { events: [], cursor: null }
      const res = await get<LobbyEventListResponse>(`${LOBBY_BASE}/live`, params)
      return {
        events: (res.data ?? []).map(normalizeLobbyEvent),
        cursor: res.cursor,
      }
    },
  })

/** Round length of a rolling series event (e.g. "Bitcoin 5 minutes"), if any. */
export const eventIntervalSeconds = (e: UiEvent): number | null =>
  e.markets.find((m) => m.durationSeconds)?.durationSeconds ?? null

/** Time filters for live bets, keyed by round length. */
export const LIVE_INTERVALS = [
  { label: '5 mins', seconds: 300 },
  { label: '15 mins', seconds: 900 },
  { label: '1 hour', seconds: 3600 },
] as const

// The API lists the rolling rounds ahead of every other crypto event, so a
// short page holds them all (8 series in Dec 2026).
const CRYPTO_SERIES_LIMIT = 30

/**
 * Everything bettable in-play: the /lobby/live feed plus the rolling crypto
 * "Up or Down" rounds. The backend only flags some rounds as `live` (today
 * just the 1-hour ones), so the 5- and 15-minute rounds are pulled from the
 * Crypto category and merged in. Pass `category` to scope the result.
 */
export const useLiveBets = (
  opts: {
    limit?: number
    category?: string
    enabled?: boolean
    betType?: EventQueryParams['betType']
    refreshMs?: number
  } = {},
) => {
  const {
    limit = 40,
    category,
    enabled = true,
    betType,
    refreshMs = LIVE_REFRESH_MS,
  } = opts
  const wantsCrypto =
    enabled && (!category || category.toLowerCase() === 'crypto')
  const live = useLiveEvents({ limit, betType }, enabled, refreshMs)
  const crypto = useQuery({
    queryKey: ['live-crypto-series', betType],
    enabled: wantsCrypto,
    refetchInterval: refreshMs,
    queryFn: () =>
      fetchEvents({ category: 'crypto', limit: CRYPTO_SERIES_LIMIT, betType }),
  })

  const events = useMemo<UiEvent[]>(() => {
    const merged = new Map<string, UiEvent>()
    for (const e of live.data?.events ?? []) merged.set(e.id, e)
    if (wantsCrypto) {
      for (const e of crypto.data?.events ?? []) {
        const rolling =
          eventIntervalSeconds(e) &&
          e.markets.some((m) => m.status === 'open' && m.yes)
        if (rolling && !merged.has(e.id)) merged.set(e.id, { ...e, live: true })
      }
    }
    // One card per game: a "<match> - More Markets" event folds into its
    // match, whose page lists those markets too.
    // Also filtered here until the API applies `betType` itself.
    const all = eventsForBetTab(
      withoutMoreMarketsDuplicates([...merged.values()]),
      betType ?? 'all',
    )
    return category
      ? all.filter((e) => topCategoryOf(e) === category.toLowerCase())
      : all
  }, [live.data, crypto.data, wantsCrypto, category, betType])

  return {
    events,
    isLoading: enabled && (live.isLoading || (wantsCrypto && crypto.isLoading)),
    isError: live.isError && (!wantsCrypto || crypto.isError),
  }
}

/**
 * The nav's "Live" badge. On every page, so it refreshes once a minute; it
 * reads the same lists as the home and /live pages, so it costs nothing extra
 * there and always matches them. Approximate: one page of the live feed, not
 * a dedicated count endpoint.
 */
export const useLiveCount = () =>
  useLiveBets({ refreshMs: 60_000 }).events.length

/**
 * Live odds via SSE (GET /api/lobby/stream?markets=&event=). The backend pushes
 * on every odds change; we use each message as a throttled "refresh" signal and
 * re-fetch the affected market/chart/event queries so prices stay live.
 * NOTE: confirm the SSE event name/payload with backend to move to targeted
 * cache updates instead of refetch-on-tick.
 */
interface OddsTick {
  marketId: string
  outcomeId: string
  label?: string
  price: number | null
  impliedPercent?: number | null
  decimalOdds?: number | null
  bid?: number | null
  ask?: number | null
  source?: 'live' | 'stored' | 'none'
  stale?: boolean
  at?: string | null
}

/**
 * Live odds via SSE (`GET /api/lobby/stream?markets=&event=`). The backend
 * pushes an `odds` event per outcome; we write the new price straight into the
 * cached market so outcome prices, the trade panel and the "% chance" header
 * update live with no refetch. Price chart movement is separate (candle poll).
 */
export interface StreamSubscription {
  markets: string[]
  /** Markets with no live feed: they only send the opening snapshot, so the
   *  client has to keep polling them. */
  pollingOnly: string[]
}

export const useLobbyStream = (opts: {
  marketIds?: string[]
  eventId?: string
  enabled?: boolean
  /** Called with the stream's `subscribed` message (sent once per connect). */
  onSubscribed?: (subscription: StreamSubscription) => void
}) => {
  const qc = useQueryClient()
  const { marketIds, eventId, enabled = true, onSubscribed } = opts
  const key = (marketIds ?? []).join(',')
  // Latest callback without reconnecting the stream when it changes.
  const onSubscribedRef = useRef(onSubscribed)
  useEffect(() => {
    onSubscribedRef.current = onSubscribed
  })

  useEffect(() => {
    if (!enabled || (!key && !eventId)) return
    if (typeof window === 'undefined' || !('EventSource' in window)) return

    const base = import.meta.env.VITE_APP_API_BASE_URL || ''
    const params = new URLSearchParams()
    if (key) params.set('markets', key)
    if (eventId) params.set('event', eventId)

    let es: EventSource | null = null
    try {
      es = new EventSource(`${base}/lobby/stream?${params.toString()}`, {
        withCredentials: true,
      })
    } catch {
      return
    }

    const applyOutcome = (o: UiOutcome, tick: OddsTick, price: number) =>
      o.id === tick.outcomeId
        ? {
            ...o,
            price,
            cents: toCents(price),
            percent: toPercent(price),
            ...(tick.ask !== undefined ? { ask: toQuotePrice(tick.ask) } : {}),
            ...(tick.bid !== undefined ? { bid: toQuotePrice(tick.bid) } : {}),
            ...(tick.stale !== undefined ? { stale: tick.stale } : {}),
            ...(tick.decimalOdds !== undefined
              ? { decimalOdds: toDecimalOdds(tick.decimalOdds) }
              : {}),
          }
        : o

    const applyOdds = (raw: string) => {
      let tick: OddsTick
      try {
        tick = JSON.parse(raw)
      } catch {
        return
      }
      if (!tick?.marketId || !tick?.outcomeId) return
      const price =
        typeof tick.price === 'number'
          ? tick.price
          : typeof tick.impliedPercent === 'number'
            ? tick.impliedPercent / 100
            : null
      if (price == null) return

      // Update any cached market that holds this outcome (covers the
      // ['market', id, eventId] key regardless of which id resolved it).
      qc.setQueriesData<UiMarket>(
        {
          predicate: (q) =>
            q.queryKey[0] === 'market' &&
            (q.state.data as UiMarket | undefined)?.outcomes?.some(
              (o) => o.id === tick.outcomeId,
            ) === true,
        },
        (old) =>
          old
            ? {
                ...old,
                outcomes: old.outcomes.map((o) => applyOutcome(o, tick, price)),
                yes: old.yes ? applyOutcome(old.yes, tick, price) : old.yes,
                no: old.no ? applyOutcome(old.no, tick, price) : old.no,
              }
            : old,
      )
    }

    es.addEventListener('odds', (e) => applyOdds((e as MessageEvent).data))
    // Live reference prices for the charts (graph contract, 23 Dec 2026).
    es.addEventListener('price', (e) => {
      try {
        appendLivePrice(qc, JSON.parse((e as MessageEvent).data))
      } catch {
        /* malformed message — the chart's refetch catches up */
      }
    })
    es.addEventListener('subscribed', (e) => {
      try {
        const data = JSON.parse((e as MessageEvent).data)
        onSubscribedRef.current?.({
          markets: Array.isArray(data?.markets) ? data.markets : [],
          pollingOnly: Array.isArray(data?.pollingOnly) ? data.pollingOnly : [],
        })
      } catch {
        /* malformed message — keep relying on pushed odds */
      }
    })
    es.onmessage = (e) => applyOdds(e.data) // fallback if unnamed channel is used
    es.onerror = () => {
      /* EventSource auto-reconnects; ignore transient errors */
    }

    return () => es?.close()
  }, [qc, enabled, key, eventId])
}

export interface LobbyHomeNormalized {
  featured: UiEvent[]
  hotPicks: UiEvent[]
  trending: UiEvent[]
  closingSoon: UiEvent[]
  categories: LobbyCategory[]
}

/** Events per rail asked of /lobby/home. */
export const LOBBY_HOME_LIMIT = 12

/** The lobby home rails (featured / hot picks / trending / closing-soon). Lobby feed only. */
export const useLobbyHome = (limit = LOBBY_HOME_LIMIT) =>
  useQuery({
    queryKey: ['lobby-home', limit],
    refetchInterval: LIST_REFRESH_MS,
    queryFn: async (): Promise<LobbyHomeNormalized> => {
      const feed = await resolveFeed()
      if (feed !== 'lobby') {
        return {
          featured: [],
          hotPicks: [],
          trending: [],
          closingSoon: [],
          categories: [],
        }
      }
      const h = await get<LobbyHome>(`${LOBBY_BASE}/home`, { limit })
      return {
        featured: (h.featured ?? []).map(normalizeLobbyEvent),
        hotPicks: (h.hotPicks ?? []).map(normalizeLobbyEvent),
        trending: (h.trending ?? []).map(normalizeLobbyEvent),
        closingSoon: (h.closingSoon ?? []).map(normalizeLobbyEvent),
        categories: h.categories ?? [],
      }
    },
  })

/** `id` may also be a lobby slug. `optional`: a 404 is expected (e.g. a
 *  match with no "More Markets" sibling), so don't retry it. `refetchMs`:
 *  re-poll prices on that interval. */
/** The event isn't there (any more): a daily question between rounds, say. */
export const isEventNotFound = (err: unknown) =>
  isAxiosError(err) &&
  err.response?.status === 404 &&
  (err.response?.data?.code ?? 'EVENT_NOT_FOUND') === 'EVENT_NOT_FOUND'

export const useEvent = (
  id?: string,
  {
    optional = false,
    refetchMs,
  }: { optional?: boolean; refetchMs?: number } = {},
) =>
  useQuery({
    queryKey: ['event', id],
    enabled: !!id,
    retry: optional ? false : undefined,
    // An optional event that isn't there (404) isn't asked for again.
    refetchInterval: (query) =>
      optional && query.state.status === 'error' ? false : (refetchMs ?? false),
    queryFn: async () => {
      const feed = await resolveFeed()
      if (feed === 'lobby') {
        return normalizeLobbyEvent(
          await get<LobbyEvent>(`${LOBBY_BASE}/events/${id}`),
        )
      }
      return normalizeEvent(await get<ApiEvent>(`${MARKET_BASE}/events/${id}`))
    },
  })

export const useMarketQuote = (
  id?: string,
  outcomeId?: string,
  provider?: string,
) =>
  useQuery({
    queryKey: ['market-quote', id, outcomeId, provider],
    enabled: !!id && !!outcomeId,
    retry: false,
    refetchInterval: 15000,
    queryFn: () =>
      get<Quote>(`${MARKET_BASE}/markets/${id}/quote`, { outcomeId, provider }),
  })

export const useMarketOrderBook = (
  id?: string,
  outcomeId?: string,
  provider?: string,
) =>
  useQuery({
    queryKey: ['market-orderbook', id, outcomeId, provider],
    enabled: !!id && !!outcomeId,
    retry: false,
    refetchInterval: 15000,
    queryFn: () =>
      get<OrderBook>(`${MARKET_BASE}/markets/${id}/orderbook`, {
        outcomeId,
        provider,
      }),
  })

export const useMarketTrades = (id?: string, limit = 30, provider?: string) =>
  useQuery({
    queryKey: ['market-trades', id, limit, provider],
    enabled: !!id,
    retry: false,
    refetchInterval: 20000,
    queryFn: () =>
      get<MarketTrade[]>(`${MARKET_BASE}/markets/${id}/trades`, {
        limit,
        provider,
      }),
  })

/** How many most-recent points the Live view keeps (tight window = visible movement). */
const LIVE_WINDOW_POINTS = 40

const HOUR_MS = 60 * 60 * 1000

/**
 * Each chart tab is a look-back window, fetched at the finest candle interval
 * whose history covers it (the history endpoint returns ~200 candles per
 * interval, and has no 6h/1d candles at all): 1m ≈ 3h, 5m ≈ 16h, 15m ≈ 2d,
 * 1h ≈ 8d.
 */
export const CHART_RANGES: Record<
  ChartMode,
  { interval: ChartInterval; windowMs: number | null }
> = {
  live: { interval: '1m', windowMs: null },
  '1h': { interval: '1m', windowMs: HOUR_MS },
  '6h': { interval: '5m', windowMs: 6 * HOUR_MS },
  '1d': { interval: '15m', windowMs: 24 * HOUR_MS },
  '1w': { interval: '1h', windowMs: 7 * 24 * HOUR_MS },
  // Needs coarser candles (or a from/to range) from the API to reach a full
  // month; until then the chart says where its history starts.
  '1m': { interval: '1h', windowMs: 30 * 24 * HOUR_MS },
  // Everything the history endpoint returns (no clipping). At 1h candles that
  // is about the last 8 days, until the backend serves coarser candles.
  all: { interval: '1h', windowMs: null },
}

/** Short x-axis tick label: time of day, or the date on the week and all views. */
export const chartTimeLabel = (t: number, mode: ChartMode): string => {
  const d = new Date(t)
  if (Number.isNaN(d.getTime())) return ''
  return mode === '1w' || mode === '1m' || mode === 'all'
    ? d.toLocaleDateString([], { month: 'short', day: 'numeric' })
    : d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
}

/** Full date + time for chart tooltips, e.g. "Sep 23, 2026, 09:44". */
export const chartTooltipLabel = (t: number, withSeconds = false): string => {
  const d = new Date(t)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleString([], {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    ...(withSeconds ? { second: '2-digit' } : {}),
    // Say which clock: the API is UTC, players read their own time.
    timeZoneName: 'short',
  })
}

const toPoint = (t: number, value: number, mode: ChartMode): ChartPoint => ({
  t,
  time: chartTimeLabel(t, mode),
  value,
})

/** Probability (0..1) → percent, unrounded: odds are worked out from it, and
 *  labels round when they print. */
const toPercentValue = (p: number) => (Number(p) || 0) * 100

const tradesToPoints = (
  trades: MarketTrade[],
  outcomeId: string | undefined,
  mode: ChartMode,
): ChartPoint[] =>
  // Pool trades have no price (null), so they can't be charted.
  trades
    .filter(
      (t): t is MarketTrade & { price: number } =>
        t.price != null && (!outcomeId || t.outcomeId === outcomeId),
    )
    .sort((a, b) => new Date(a.ts).getTime() - new Date(b.ts).getTime())
    .map((t) => toPoint(new Date(t.ts).getTime(), toPercentValue(t.price), mode))

/**
 * Keep only the points inside the look-back window. The value carried into the
 * window (last point before it) is re-stamped at the window start, so the line
 * spans the whole range — and a quiet market still shows a flat line at its
 * real price instead of an empty chart.
 */
const clipToWindow = (
  points: ChartPoint[],
  mode: ChartMode,
): ChartPoint[] => {
  const { windowMs } = CHART_RANGES[mode]
  if (!windowMs || !points.length) return points
  const now = Date.now()
  const start = now - windowMs
  const first = points.findIndex((p) => p.t >= start)
  if (first === 0) return points
  const carried = points[first === -1 ? points.length - 1 : first - 1]
  const inside = first === -1 ? [] : points.slice(first)
  const clipped = [toPoint(start, carried.value, mode), ...inside]
  return inside.length
    ? clipped
    : [...clipped, toPoint(now, carried.value, mode)]
}

/** Candle width when an older API doesn't echo `intervalSeconds`. */
const INTERVAL_SECONDS: Record<ChartInterval, number> = {
  '1m': 60,
  '5m': 300,
  '15m': 900,
  '1h': 3600,
  '6h': 21600,
  '1d': 86400,
}

/**
 * The series to plot from one history response (graph contract, 23 Dec
 * 2026), in percent for probabilities:
 * - each candle's close at the end of its candle (when it was last true),
 *   after the first candle's open at its start;
 * - then `current`, the latest observed price, so the line reaches now;
 * - with no candles in the window but history from before it, the price
 *   held all window (nothing traded): a line at `current` from the window's
 *   start. Never anything before the first observation.
 */
const historyToPoints = (
  h: Pick<
    MarketHistoryResponse,
    'candles' | 'current' | 'intervalSeconds' | 'from' | 'historyStartsAt'
  >,
  percent: boolean,
  mode: ChartMode,
): ChartPoint[] => {
  const toValue = (v: number) => (percent ? toPercentValue(v) : v)
  const width = (h.intervalSeconds ?? INTERVAL_SECONDS[CHART_RANGES[mode].interval]) * 1000
  const candles = [...(h.candles ?? [])].sort(
    (a, b) => new Date(a.at).getTime() - new Date(b.at).getTime(),
  )
  const currentAt = h.current ? new Date(h.current.at).getTime() : null
  const cap = Math.max(Date.now(), currentAt ?? 0)
  const points: ChartPoint[] = []
  candles.forEach((c, i) => {
    const start = new Date(c.at).getTime()
    if (i === 0) points.push(toPoint(start, toValue(c.open), mode))
    points.push(toPoint(Math.min(start + width, cap), toValue(c.close), mode))
  })
  if (h.current && currentAt != null) {
    const value = toValue(h.current.price)
    const last = points[points.length - 1]
    if (!last) {
      const from = h.from ? new Date(h.from).getTime() : null
      const startedAt = h.historyStartsAt ? new Date(h.historyStartsAt).getTime() : null
      if (from != null && startedAt != null && startedAt <= from && from < currentAt) {
        points.push(toPoint(from, value, mode))
      }
      points.push(toPoint(currentAt, value, mode))
    } else if (currentAt > last.t) {
      points.push(toPoint(currentAt, value, mode))
    }
  }
  return points
}

const percentStats = (stats: MarketHistoryResponse['stats']): MarketChart['stats'] =>
  stats
    ? {
        open: stats.open == null ? null : toPercentValue(stats.open),
        high: stats.high == null ? null : toPercentValue(stats.high),
        low: stats.low == null ? null : toPercentValue(stats.low),
        change24h: stats.change24h == null ? null : toPercentValue(stats.change24h),
      }
    : null

/**
 * Price/odds history for one outcome. On the lobby feed it uses the history
 * endpoint (Polymarket's own history for imported markets, Exchange fills,
 * House odds readings, or the coin price, one book per series); on the raw
 * fallback feed it derives points from recent trades. Probability series are
 * returned as percent (0..100); price series (e.g. "Bitcoin Up or Down") as
 * the asset price, with the strike when there is one.
 */
export const fetchMarketChart = async (
  id: string,
  outcomeId: string | undefined,
  mode: ChartMode,
  book?: HistoryBook,
): Promise<MarketChart> => {
  const { interval } = CHART_RANGES[mode]
  const feed = await resolveFeed()
  if (feed === 'lobby') {
    const h = await get<MarketHistoryResponse>(
      `${LOBBY_BASE}/markets/${id}/history`,
      {
        outcomeId,
        // `range` picks the window and candle width on the server; `interval`
        // keeps an older API working. Live reads the latest 1-minute ticks.
        interval,
        range: mode === 'live' ? undefined : mode,
        book,
      },
    )
    const unit = (h.unit ?? 'PROBABILITY').toUpperCase() === 'PROBABILITY'
      ? 'percent'
      : 'usd'
    const trades: MarketTrade[] = (h.trades ?? []).map((t, i) => ({
      id: `${t.at}-${i}`,
      marketId: h.marketId,
      outcomeId: t.outcomeId,
      price: t.price,
      size: t.size,
      side: t.side ?? 'buy',
      amount: t.amount != null ? toMajorUnits(t.amount) : null,
      combo: t.combo ?? false,
      ts: t.at,
    }))
    const meta = {
      trades,
      unit,
      strike: h.strike ?? null,
      source: h.source,
      book: h.book,
      books: h.books ?? [],
      available: h.available ?? true,
      stale: h.stale ?? false,
      lastUpdatedAt: h.lastUpdatedAt ?? null,
      historyStartsAt: h.historyStartsAt ?? null,
      stats: unit === 'percent' ? percentStats(h.stats) : null,
    } as const
    if (h.available === false) return { ...meta, points: [] }

    // The server chose the window (graph contract): plot it as returned.
    if (h.range) return { ...meta, points: historyToPoints(h, unit === 'percent', mode) }

    // Older API: candles by interval, clipped here.
    const candlePoints = (h.candles ?? []).map((c) =>
      toPoint(
        new Date(c.at).getTime(),
        unit === 'percent' ? toPercentValue(c.close) : c.close,
        mode,
      ),
    )
    // Trade ticks are outcome prices (probability) — only comparable with
    // candles on probability series.
    const tradePoints =
      unit === 'percent' ? tradesToPoints(trades, outcomeId, mode) : []
    // Live: tight recent window (auto Y-axis zooms in). The detail page
    // extends a live tail on a ticker so the timeline advances between polls.
    const points =
      mode === 'live'
        ? (tradePoints.length ? tradePoints : candlePoints).slice(
            -LIVE_WINDOW_POINTS,
          )
        : clipToWindow(candlePoints.length ? candlePoints : tradePoints, mode)
    return { ...meta, points }
  }

  // Raw fallback feed: both live and interval views derive from trades.
  const raw = await get<MarketTrade[]>(`${MARKET_BASE}/markets/${id}/trades`, {
    limit: 60,
  })
  const points = tradesToPoints(raw, outcomeId, mode)
  return {
    points: mode === 'live' ? points : clipToWindow(points, mode),
    trades: raw,
    unit: 'percent',
    strike: null,
    books: [],
    available: true,
  }
}

// Look-back ranges refresh on this timer; the stream appends live reference
// prices in between (see `useLobbyStream`). The server caches partner
// history for 30 s.
const CHART_REFRESH_MS = 30_000

const chartQuery = (
  id: string | undefined,
  outcomeId: string | undefined,
  mode: ChartMode,
  book?: HistoryBook,
) => ({
  queryKey: ['market-chart', id, outcomeId, mode, book ?? null],
  enabled: !!id,
  retry: false,
  // Live refresh is driven by a component ticker (a plain timer that runs even
  // when the tab is unfocused); look-back ranges refresh on their own timer.
  refetchInterval: mode === 'live' ? (false as const) : CHART_REFRESH_MS,
  queryFn: () => fetchMarketChart(id as string, outcomeId, mode, book),
})

export const useMarketChart = (
  id?: string,
  outcomeId?: string,
  mode: ChartMode = 'live',
  book?: HistoryBook,
) => useQuery<MarketChart>(chartQuery(id, outcomeId, mode, book))

/** Several outcome histories at once (multi-line charts). Shares the cache
 *  with `useMarketChart`. */
export const useMarketCharts = (
  targets: { marketId: string; outcomeId?: string }[],
  mode: ChartMode,
  book?: HistoryBook,
) =>
  useQueries({
    queries: targets.map((t) => chartQuery(t.marketId, t.outcomeId, mode, book)),
  })

/**
 * Every outcome's history for an event in one call, on one grid
 * (`GET /lobby/events/:id/history`), in `targets` order. Falls back to one
 * call per outcome for Live, and when the API doesn't have the event call.
 */
export const fetchEventCharts = async (
  eventId: string,
  targets: { marketId: string; outcomeId?: string }[],
  mode: ChartMode,
  book?: HistoryBook,
): Promise<MarketChart[]> => {
  const perOutcome = () =>
    Promise.all(targets.map((t) => fetchMarketChart(t.marketId, t.outcomeId, mode, book)))
  if (mode === 'live' || (await resolveFeed()) !== 'lobby') return perOutcome()
  let res: EventHistoryResponse
  try {
    res = await get<EventHistoryResponse>(
      `${LOBBY_BASE}/events/${encodeURIComponent(eventId)}/history`,
      { range: mode, book, outcomes: 'all' },
    )
  } catch (error) {
    if (isAxiosError(error) && error.response?.status === 404) return perOutcome()
    throw error
  }
  const percent = (res.unit ?? 'PROBABILITY').toUpperCase() === 'PROBABILITY'
  return targets.map((t) => {
    const s = res.series.find(
      (x) => x.marketId === t.marketId && (!t.outcomeId || x.outcomeId === t.outcomeId),
    )
    const base = {
      trades: [],
      unit: percent ? ('percent' as const) : ('usd' as const),
      strike: null,
      source: s?.source ?? res.source,
      book: res.book,
      books: s?.books ?? [],
    }
    if (!s || s.available === false) return { ...base, points: [], available: false }
    return {
      ...base,
      available: true,
      stale: s.stale ?? false,
      lastUpdatedAt: s.lastUpdatedAt ?? null,
      historyStartsAt: s.historyStartsAt ?? null,
      stats: percent ? percentStats(s.stats) : null,
      points: historyToPoints(
        { ...s, intervalSeconds: s.intervalSeconds ?? res.intervalSeconds, from: s.from ?? res.from },
        percent,
        mode,
      ),
    }
  })
}

export const eventChartKey = (
  eventId: string | undefined,
  targets: { marketId: string; outcomeId?: string }[],
  mode: ChartMode,
  book?: HistoryBook,
) => [
  'event-chart',
  eventId,
  targets.map((t) => `${t.marketId}:${t.outcomeId ?? ''}`).join(','),
  mode,
  book ?? null,
]

export const useEventCharts = (
  eventId: string | undefined,
  targets: { marketId: string; outcomeId?: string }[],
  mode: ChartMode,
  book?: HistoryBook,
) =>
  useQuery<MarketChart[]>({
    queryKey: eventChartKey(eventId, targets, mode, book),
    enabled: !!eventId && targets.length > 0,
    retry: false,
    refetchInterval: mode === 'live' ? LIVE_EVENT_REFRESH_MS : CHART_REFRESH_MS,
    queryFn: () => fetchEventCharts(eventId as string, targets, mode, book),
  })

// The multi-line chart has no live-tail ticker: Live refetches on a short timer.
const LIVE_EVENT_REFRESH_MS = 10_000

/**
 * A live reference price from the stream (`price` event), appended to every
 * cached chart of that outcome in the reference book. Dedupes on time, so a
 * reconnect's snapshot (same `at`) adds nothing and order is kept.
 */
export const appendLivePrice = (
  qc: ReturnType<typeof useQueryClient>,
  tick: { marketId: string; outcomeId: string; book?: string; price: number; at: string },
) => {
  if (tick.book && tick.book !== 'reference') return
  const t = new Date(tick.at).getTime()
  if (!Number.isFinite(t) || typeof tick.price !== 'number') return
  const append = (chart: MarketChart | undefined): MarketChart | undefined => {
    if (!chart || chart.unit !== 'percent' || !chart.available) return chart
    if (chart.book && chart.book !== 'reference') return chart
    const last = chart.points[chart.points.length - 1]
    // Only extend a line that exists: never start history from a tick.
    if (!last || t <= last.t) return chart
    return { ...chart, points: [...chart.points, { t, time: last.time, value: toPercentValue(tick.price) }] }
  }
  qc.setQueriesData<MarketChart>(
    {
      predicate: (q) =>
        q.queryKey[0] === 'market-chart' &&
        q.queryKey[1] === tick.marketId &&
        q.queryKey[2] === tick.outcomeId &&
        q.queryKey[3] !== 'live',
    },
    append,
  )
  // Event charts hold one series per target, in the key's order.
  const target = `${tick.marketId}:${tick.outcomeId}`
  for (const q of qc.getQueryCache().findAll({ queryKey: ['event-chart'] })) {
    if (q.queryKey[3] === 'live') continue
    const index = String(q.queryKey[2]).split(',').indexOf(target)
    if (index < 0) continue
    qc.setQueryData<MarketChart[]>(q.queryKey, (charts) => {
      if (!charts?.[index]) return charts
      const next = append(charts[index])
      return next === charts[index] ? charts : charts.map((c, i) => (i === index ? next! : c))
    })
  }
}


// ── Search ────────────────────────────────────────────────────────────
// Global search hits GET /api/lobby/search (events + markets, no prices).
// With no query the dropdown shows top-volume markets as suggestions.

/** Lower-case + strip diacritics so "koln" matches "Köln", "munchen" ↔ "München". */
export const normalizeText = (s: string): string =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')

const marketToSearchResult = (m: UiMarket): SearchResult => {
  const where = m.subtitle || m.category
  const isYesNo =
    m.outcomes.length === 2 &&
    m.outcomes.some((o) => YES_LABELS.includes(o.label.trim().toLowerCase()))
  // A "Match Winner" (Home / Draw / Away) market's own title says nothing on
  // its own, so lead with the match and show the favourite's chance.
  const favourite = isYesNo
    ? undefined
    : [...m.outcomes].sort((a, b) => b.percent - a.percent)[0]
  return {
    id: m.id,
    title: favourite && m.eventTitle ? m.eventTitle : marketDisplayTitle(m),
    subtitle: favourite
      ? `${m.title} · ${favourite.label} · ${where}`
      : where,
    href: m.eventId ? `/markets/${m.id}?event=${m.eventId}` : `/markets/${m.id}`,
    iconLabel: categoryIcon(m.category),
    iconBg: '#183123',
    iconTextColor: '#c6f135',
    percentage: favourite?.percent ?? m.yes?.percent ?? 0,
    change: null,
    direction: 'neutral',
  }
}

const SEARCH_ICON_BG = '#183123'
const SEARCH_ICON_TEXT = '#c6f135'

const searchEventToResult = (e: LobbySearchEvent): SearchResult => ({
  id: `event-${e.id}`,
  title: e.title,
  subtitle: e.subtitle || e.category?.name || '',
  href: `/events/${e.id}`,
  imageUrl: e.imageUrl,
  iconLabel: categoryIcon(e.category?.name ?? ''),
  iconBg: SEARCH_ICON_BG,
  iconTextColor: SEARCH_ICON_TEXT,
})

const searchMarketToResult = (m: LobbySearchMarket): SearchResult => ({
  id: `market-${m.id}`,
  title: m.title,
  subtitle: m.eventTitle || m.category?.name || '',
  href: m.eventId ? `/markets/${m.id}?event=${m.eventId}` : `/markets/${m.id}`,
  imageUrl: m.imageUrl,
  iconLabel: categoryIcon(m.category?.name ?? ''),
  iconBg: SEARCH_ICON_BG,
  iconTextColor: SEARCH_ICON_TEXT,
})

/** Wait this long after typing stops before searching. */
export const SEARCH_DEBOUNCE_MS = 1000

/**
 * Global search for the header and the mobile overlay. `limit` (1–25) is
 * passed straight through to the API. `enabled`: false while search is closed,
 * so nothing loads until it's opened.
 */
export const useGlobalSearch = (term: string, enabled = true, limit = 10) => {
  const [q] = useDebounce(term.trim(), SEARCH_DEBOUNCE_MS)

  const search = useQuery({
    queryKey: ['lobby-search', q, limit],
    enabled: enabled && !!q,
    queryFn: () =>
      get<LobbySearchResponse>(`${LOBBY_BASE}/search`, { q, limit }),
    // Keep the last hits on screen while the next query loads.
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  })

  // Suggestions for the empty state: top-volume markets from the home page's
  // own list, so opening search there loads nothing new.
  const { data: events, isLoading: isLoadingSuggestions } = useEventsInfinite(
    { limit: HOME_EVENTS_LIMIT },
    { enabled: enabled && !q },
  )

  const sections = useMemo<SearchSection[]>(() => {
    if (!q) {
      const trending = (events?.pages ?? [])
        .flatMap((p) => p.events)
        .flatMap((e) => e.markets)
        .filter((m) => m.yes)
        .sort((a, b) => b.volume - a.volume)
        .slice(0, limit)
        .map(marketToSearchResult)
      return [{ title: 'Trending', results: trending }]
    }
    const data = search.data
    return [
      {
        title: 'Events',
        results: (data?.events ?? []).map(searchEventToResult),
      },
      {
        title: 'Markets',
        results: (data?.markets ?? []).map(searchMarketToResult),
      },
    ].filter((section) => section.results.length > 0)
  }, [q, events, search.data, limit])

  return {
    sections,
    query: q,
    // True only before the first hits (or suggestions) arrive, not while refining.
    isSearching: q ? search.isLoading : isLoadingSuggestions,
    isError: !!q && search.isError,
  }
}
