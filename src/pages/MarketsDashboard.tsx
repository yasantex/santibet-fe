import { useCallback, useMemo, useState } from 'react'
import { useNavigate } from 'react-router'
import { HugeiconsIcon } from '@hugeicons/react'
import { ArrowRight01Icon, FireIcon } from '@hugeicons/core-free-icons'
import { Link } from 'react-router'
import FeaturedCarousel from '../components/markets/FeaturedCarousel'
import MarketCard from '../components/markets/MarketCard'
import LiveEventCard from '../components/markets/LiveEventCard'
import UpcomingSports from '../components/markets/UpcomingSports'
import { LiveBadge } from '../components/markets/LiveBits'
import { MarketCardSkeleton } from '../components/globals/ReusedText'
import FilterComponent, {
  type FilterCategory,
} from '../components/globals/FilterComponent'
import {
  useEvents,
  useEventsInfinite,
  useLiveBets,
  useLobbyCategories,
  useLobbyHome,
  HOME_EVENTS_LIMIT,
  LOBBY_HOME_LIMIT,
  type EventQueryParams,
} from '../data_layer/markets'
import { Button } from '../components/globals/Button'
import { useFavorites } from '../hooks/useFavorites'
import { marketHref, marketSport } from '../utils/marketDisplay'
import { orderedTopLeagues, topLeagueOf } from '../utils/footballLeagues'
import type { UiEvent, UiMarket, UiOutcome } from '../types/market.types'
import { pickHotTopics } from '../utils/topicRelevance'
import { volumeText } from '../utils/volume'
import BetTypeTabs from '../components/bets/BetTypeTabs'
import useLobbyBetTab from '../hooks/useLobbyBetTab'
import { eventsForBetTab } from '../utils/betKind'

type MarketFilters = Record<'status' | 'sort', string[]>

const FEATURED_COUNT = 5
const HOT_PICKS_COUNT = 5
/** Cards in each Live now row. */
const LIVE_NOW_COUNT = 12

/** Live now has a row per kind, in this order: sports, crypto, then the rest. */
const LIVE_ROWS = [
  { key: 'sports', label: 'Sports' },
  { key: 'crypto', label: 'Crypto' },
  { key: 'other', label: 'More live markets' },
] as const
type LiveRowKey = (typeof LIVE_ROWS)[number]['key']

const slugOf = (e: UiEvent) => (e.categorySlug ?? e.category).toLowerCase()

/** Sports subcategory slug → its name, from the admin category tree. */
type SportSubs = Map<string, string>

const liveRowOf = (e: UiEvent, sportSubs: SportSubs): LiveRowKey => {
  const slug = slugOf(e)
  if (
    slug === 'sports' ||
    sportSubs.has(slug) ||
    e.markets.some((m) => marketSport(m)) ||
    (e.teams?.length ?? 0) >= 2
  )
    return 'sports'
  return slug === 'crypto' ? 'crypto' : 'other'
}

// As on the Sports page, Soccer (Polymarket) and Football (API-Sports) are one.
const SPORT_ALIASES: Record<string, string> = { soccer: 'Football' }

/** A live sports event's sport, named as on the Sports page. */
const sportOf = (e: UiEvent, sportSubs: SportSubs): string => {
  const name =
    e.markets.map((m) => marketSport(m)).find(Boolean) ??
    sportSubs.get(slugOf(e)) ??
    'Other'
  return SPORT_ALIASES[name.toLowerCase()] ?? name
}

const eventVolume = (e: UiEvent) =>
  e.markets.reduce((sum, m) => sum + (m.volume || 0), 0)

/**
 * Live sports, most important first: the top leagues in the Sports page's
 * order (Champions League first in a week it's played), then the sports with
 * the most money on their live games, then the busiest games.
 */
const rankLiveSports = (events: UiEvent[], sportSubs: SportSubs) => {
  const markets = events.flatMap((e) => e.markets)
  const leagues = orderedTopLeagues(markets)
  const leagueRank = (e: UiEvent) => {
    const top = e.markets.map((m) => topLeagueOf(m)).find(Boolean)
    const i = top ? leagues.indexOf(top) : -1
    return i < 0 ? leagues.length : i
  }
  const sportVolume = new Map<string, number>()
  for (const e of events) {
    const sport = sportOf(e, sportSubs)
    sportVolume.set(sport, (sportVolume.get(sport) ?? 0) + eventVolume(e))
  }
  const sportScore = (e: UiEvent) => sportVolume.get(sportOf(e, sportSubs)) ?? 0
  return [...events].sort(
    (a, b) =>
      leagueRank(a) - leagueRank(b) ||
      sportScore(b) - sportScore(a) ||
      eventVolume(b) - eventVolume(a),
  )
}

// Rolling "<Coin> <interval> — Up or Down" series that always get a hero slide.
// pickHotTopics skips short-interval series, so they're picked separately.
const FEATURED_CRYPTO = ['Bitcoin', 'Ethereum', 'Litecoin']

const marketFilterCategories: FilterCategory[] = [
  {
    key: 'status',
    label: 'Status',
    multiple: false,
    options: [
      { label: 'Open', value: 'open' },
      { label: 'Closed', value: 'closed' },
      { label: 'Settled', value: 'settled' },
    ],
  },
  {
    key: 'sort',
    label: 'Sort by',
    multiple: false,
    options: [
      { label: 'Trending', value: 'trending' },
      { label: 'Newest', value: 'newest' },
      { label: 'Closing soon', value: 'closing_soon' },
    ],
  },
]

const SORT_PARAMS: NonNullable<EventQueryParams['sort']>[] = [
  'trending',
  'newest',
  'closing_soon',
]
const toSortParam = (value?: string) =>
  SORT_PARAMS.find((s) => s === value)

const MarketsDashboard = () => {
  const navigate = useNavigate()
  const [activeCategory, setActiveCategory] = useState('All')
  const [filters, setFilters] = useState<MarketFilters>({
    status: [],
    sort: [],
  })

  const { isFavorite, toggle: toggleFavorite } = useFavorites()
  // vs SantiBet / Exchange / Pool: filters the grid below (not the rails).
  const { tab: betTab, setTab: setBetTab, betType } = useLobbyBetTab()

  const {
    data,
    isLoading,
    isError,
    refetch,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
  } = useEventsInfinite(
    // Sorted server-side: the API puts AI markets first, then applies `sort`
    // within each group, so the grid must not re-sort what it gets back.
    { limit: HOME_EVENTS_LIMIT, sort: toSortParam(filters.sort[0]), betType },
    { keepPrevious: true },
  )
  // Every page loaded so far (grid + category chips); "Load more" appends a
  // page. Filtered here too until the API applies `betType` itself.
  const events = useMemo(
    () =>
      eventsForBetTab(
        (data?.pages ?? []).flatMap((p) => p.events),
        betTab,
      ),
    [data, betTab],
  )
  // The hero carousel only looks at the first page, so it stays put as more load.
  const firstPageEvents = useMemo(() => data?.pages[0]?.events ?? [], [data])
  const {
    data: home,
    isLoading: isHomeLoading,
    isError: isHomeError,
  } = useLobbyHome()
  // /lobby/home already carries the admin-featured events. Ask for the full
  // list only when its rail came back full (there may be more) or it failed.
  const { data: featuredData } = useEvents(
    { featured: true, limit: 50 },
    isHomeError || (home?.featured.length ?? 0) >= LOBBY_HOME_LIMIT,
  )
  // In-play sports + rolling crypto rounds — the same set as the /live page.
  const { events: allLiveEvents } = useLiveBets({ limit: 40 })
  const { data: lobbyCategories } = useLobbyCategories()
  const sportSubs = useMemo<SportSubs>(
    () =>
      new Map(
        (lobbyCategories ?? [])
          .filter((c) => c.parentSlug?.toLowerCase() === 'sports')
          .map((c) => [c.slug.toLowerCase(), c.name]),
      ),
    [lobbyCategories],
  )
  // Chips over the Sports row: each sport with live games, most bet first.
  const liveSports = useMemo(() => {
    const ranked = rankLiveSports(
      allLiveEvents.filter((e) => liveRowOf(e, sportSubs) === 'sports'),
      sportSubs,
    )
    const counts = new Map<string, number>()
    for (const e of ranked) {
      const sport = sportOf(e, sportSubs)
      counts.set(sport, (counts.get(sport) ?? 0) + 1)
    }
    // Map order follows the ranking; "Other" goes last.
    return [...counts.entries()]
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => Number(a.name === 'Other') - Number(b.name === 'Other'))
  }, [allLiveEvents, sportSubs])
  const [liveSport, setLiveSport] = useState<string | null>(null)
  // A picked sport with no live games left falls back to all.
  const pickedSport = liveSports.some((s) => s.name === liveSport)
    ? liveSport
    : null
  // One row per kind; empty rows are left out. Sports lead with the top
  // leagues and best-bet games, the others keep the feed's order.
  const liveRows = useMemo(
    () =>
      LIVE_ROWS.map((row) => {
        const events = allLiveEvents.filter(
          (e) =>
            liveRowOf(e, sportSubs) === row.key &&
            (row.key !== 'sports' ||
              !pickedSport ||
              sportOf(e, sportSubs) === pickedSport),
        )
        const ordered =
          row.key === 'sports' ? rankLiveSports(events, sportSubs) : events
        return { ...row, events: ordered.slice(0, LIVE_NOW_COUNT) }
      }).filter((row) => row.events.length > 0),
    [allLiveEvents, sportSubs, pickedSport],
  )
  const liveEventIds = useMemo(
    () => new Set(allLiveEvents.map((e) => e.id)),
    [allLiveEvents],
  )
  const upcomingSportOf = useCallback(
    (e: UiEvent) => sportOf(e, sportSubs),
    [sportSubs],
  )

  const closingSoon = useMemo<UiMarket[]>(() => {
    // "Closing soon" is about the deadline, not in-play — anything live
    // belongs in the Live rail above, so leave it out here.
    return (home?.closingSoon ?? [])
      .filter((e) => !e.live && !liveEventIds.has(e.id))
      .flatMap((e) => e.markets)
      .filter((m) => m.yes && m.status !== 'closed' && !m.live)
      .sort(
        (a, b) =>
          new Date(a.closeTime).getTime() - new Date(b.closeTime).getTime(),
      )
      .slice(0, 8)
  }, [home, liveEventIds])

  const allMarkets = useMemo<UiMarket[]>(() => {
    const markets = events.flatMap((e) => e.markets)
    // Prefer tradeable markets, in the order the API returned them.
    const open = markets.filter((m) => m.status !== 'closed' && m.yes)
    return open.length ? open : markets.filter((m) => m.yes)
  }, [events])

  const categories = useMemo(() => {
    const set = new Set<string>()
    events.forEach((e) => e.category && set.add(e.category))
    return ['All', ...Array.from(set)]
  }, [events])

  // Hero carousel: every admin-featured event first, then the most
  // audience-relevant events that actually trade (so each slide has a real
  // chart).
  const featuredEvents = useMemo<UiEvent[]>(() => {
    const tradeable = (e: UiEvent) =>
      e.markets.some((m) => m.yes && m.status === 'open')
    // Featured is an operator decision, so keep paused markets too — only
    // drop events with nothing left to trade or chart.
    const showable = (e: UiEvent) =>
      e.markets.some(
        (m) => m.yes && m.status !== 'closed' && m.status !== 'settled',
      )
    const contested = (e?: UiEvent) =>
      !!e?.markets.some(
        (m) => (m.yes?.price ?? 0) >= 0.02 && (m.yes?.price ?? 0) <= 0.98,
      )
    const picked = new Map<string, UiEvent>()
    const pageEvents = firstPageEvents
    // The flag check guards the raw fallback feed, which ignores ?featured.
    for (const e of [
      ...(home?.featured ?? []),
      ...(featuredData?.events ?? []).filter((e) => e.featured),
      ...pageEvents.filter((e) => e.featured),
    ]) {
      if (!picked.has(e.id) && showable(e)) picked.set(e.id, e)
    }
    // One slide per coin: its longest open interval, so the slide doesn't
    // settle out from under the viewer mid-rotation.
    for (const coin of FEATURED_CRYPTO) {
      const series = pageEvents
        .filter(
          (e) =>
            e.title.startsWith(`${coin} `) &&
            tradeable(e) &&
            e.markets.some((m) => m.durationSeconds),
        )
        .sort(
          (a, b) =>
            Math.max(...b.markets.map((m) => m.durationSeconds ?? 0)) -
            Math.max(...a.markets.map((m) => m.durationSeconds ?? 0)),
        )[0]
      if (series && !picked.has(series.id)) picked.set(series.id, series)
    }
    const featuredLimit = picked.size + FEATURED_COUNT
    const eventOf = new Map(
      pageEvents.flatMap((e) => e.markets.map((m) => [m.id, e] as const)),
    )
    const ranked = pickHotTopics(
      pageEvents.flatMap((e) => e.markets),
      FEATURED_COUNT * 3,
    )
      // A hero slide needs a live question: real trading and an outcome that
      // isn't already a near-certainty either way.
      .filter((m) => m.volume > 0 && contested(eventOf.get(m.id)))
    for (const m of ranked) {
      if (picked.size >= featuredLimit) break
      const e = eventOf.get(m.id)
      if (e && !picked.has(e.id)) picked.set(e.id, e)
    }
    return Array.from(picked.values())
  }, [home, featuredData, firstPageEvents])

  // Operator-curated in admin (Events → Hot pick), served by /lobby/home in
  // the order the API returns them.
  const hotPicks = useMemo(
    () =>
      (home?.hotPicks ?? [])
        .filter((e) => e.markets.length > 0)
        .slice(0, HOT_PICKS_COUNT)
        .map((e) => ({
          event: e,
          volume: volumeText(e.markets),
        })),
    [home],
  )

  const gridMarkets = useMemo(() => {
    let list =
      activeCategory === 'All'
        ? allMarkets
        : allMarkets.filter((m) => m.category === activeCategory)

    const status = filters.status[0]
    if (status) {
      list = list.filter((m) => m.status === status)
    }

    return list
  }, [allMarkets, activeCategory, filters])

  const goToMarket = (m: UiMarket) => navigate(marketHref(m))
  const goToTrade = (m: UiMarket, o: UiOutcome) => navigate(marketHref(m, o.id))
  // A single-market event goes straight to its market; otherwise the event page.
  const goToEvent = (e: UiEvent) =>
    e.markets.length === 1
      ? goToMarket(e.markets[0])
      : navigate(`/events/${e.id}`)

  return (
    <main className='mx-auto flex w-full flex-col gap-6 px-3 pt-4 pb-20 md:px-8'>
      {/* The page's topic for search engines and screen readers. */}
      <h1 className='sr-only'>
        SantiBet: predict sports, politics, crypto and entertainment in Nigeria
      </h1>
      <div className='grid grid-cols-1 gap-4 lg:grid-cols-[1fr_320px]'>
        {!featuredEvents.length ? (
          <div className='h-85 animate-pulse rounded-lg bg-card' />
        ) : (
          <FeaturedCarousel
            events={featuredEvents}
            isSaved={isFavorite}
            onSave={toggleFavorite}
            onSelect={goToMarket}
            onSelectEvent={(e) => navigate(`/events/${e.id}`)}
            onSelectOutcome={goToTrade}
          />
        )}

        {isHomeLoading ? (
          <div className='h-85 animate-pulse rounded-lg bg-card' />
        ) : (
          <div className='flex flex-col gap-2 rounded-lg bg-card p-4'>
            <h2 className='text-lg font-bold text-black'>Hot picks</h2>
            <ol className='flex flex-col'>
              {hotPicks.map(({ event, volume }, i) => (
                <li key={event.id}>
                  <button
                    type='button'
                    onClick={() => goToEvent(event)}
                    className='flex w-full cursor-pointer items-center gap-3 rounded-md px-1 py-2.5 text-left hover:bg-hover'
                  >
                    <span className='w-4 shrink-0 text-sm text-neutral-10 tabular-nums'>
                      {i + 1}
                    </span>
                    <span className='min-w-0 flex-1 truncate text-sm font-medium text-black'>
                      {event.title}
                    </span>
                    {volume && (
                      <span className='shrink-0 text-sm text-neutral-10 tabular-nums'>
                        {volume}
                      </span>
                    )}
                    <HugeiconsIcon
                      icon={FireIcon}
                      size={16}
                      className='shrink-0 text-error'
                    />
                    <HugeiconsIcon
                      icon={ArrowRight01Icon}
                      size={16}
                      className='shrink-0 text-neutral-10'
                    />
                  </button>
                </li>
              ))}
            </ol>
            {!hotPicks.length && (
              <p className='py-3 text-sm text-neutral-10'>
                No hot picks right now.
              </p>
            )}
          </div>
        )}
      </div>

      {liveRows.length > 0 && (
        <section className='flex flex-col gap-3'>
          <div className='flex items-center justify-between'>
            <div className='flex items-center gap-2'>
              <LiveBadge />
              <h2 className='text-sm font-semibold text-black uppercase'>
                Live now
              </h2>
            </div>
            <Link
              to='/live'
              className='text-xs font-semibold text-neutral-10 hover:text-black'
            >
              See all
            </Link>
          </div>
          {liveRows.map((row) => (
            <div key={row.key} className='flex flex-col gap-2'>
              <div className='hide-scroll-bar flex items-center gap-2 overflow-x-auto'>
                <h3 className='shrink-0 text-xs font-semibold text-neutral-10 uppercase'>
                  {row.label}
                </h3>
                {row.key === 'sports' &&
                  liveSports.length > 1 &&
                  [
                    { name: null, label: 'All' },
                    ...liveSports.map((sp) => ({
                      name: sp.name,
                      label: `${sp.name} ${sp.count}`,
                    })),
                  ].map((chip) => (
                    <button
                      key={chip.name ?? 'all'}
                      type='button'
                      onClick={() => setLiveSport(chip.name)}
                      className={`shrink-0 cursor-pointer rounded-full px-3 py-1 text-xs font-semibold ${
                        pickedSport === chip.name
                          ? 'bg-black text-white'
                          : 'bg-card text-neutral-10 hover:text-black'
                      }`}
                    >
                      {chip.label}
                    </button>
                  ))}
              </div>
              <div className='hide-scroll-bar flex gap-4 overflow-x-auto pb-1'>
                {row.events.map((event) => (
                  <div key={event.id} className='w-[280px] shrink-0'>
                    <LiveEventCard
                      event={event}
                      onSelectMarket={goToMarket}
                      onSelectOutcome={goToTrade}
                    />
                  </div>
                ))}
              </div>
            </div>
          ))}
        </section>
      )}

      <UpcomingSports
        liveEventIds={liveEventIds}
        sportOf={upcomingSportOf}
        onSelectMarket={goToMarket}
        onSelectOutcome={goToTrade}
      />

      {closingSoon.length > 0 && (
        <section className='flex flex-col gap-3'>
          <h2 className='text-sm font-semibold text-black uppercase'>
            Closing soon
          </h2>
          <div className='hide-scroll-bar flex gap-4 overflow-x-auto pb-1'>
            {closingSoon.map((market) => (
              <div key={market.id} className='w-[260px] shrink-0'>
                <MarketCard
                  market={market}
                  countdown
                  onSelect={goToMarket}
                  onSelectOutcome={goToTrade}
                  onSave={toggleFavorite}
                  isSaved={isFavorite(market.id)}
                />
              </div>
            ))}
          </div>
        </section>
      )}

      <BetTypeTabs
        value={betTab}
        onChange={(tab) => {
          // The category may have nothing of the new kind.
          setActiveCategory('All')
          setBetTab(tab)
        }}
        markets={(data?.pages ?? []).flatMap((p) => p.events).flatMap((e) => e.markets)}
      />

      {categories.length > 1 && (
        <div className='flex items-center gap-2'>
          <div className='hide-scroll-bar flex items-center gap-2 overflow-x-auto'>
            {categories.map((category) => (
              <button
                key={category}
                type='button'
                onClick={() => setActiveCategory(category)}
                className={`shrink-0 rounded-full cursor-pointer px-4 py-1.5 text-sm font-semibold transition-colors ${
                  activeCategory === category
                    ? 'bg-brand-green text-black dark:text-text-black!'
                    : 'bg-card text-black hover:text-black/60'
                }`}
              >
                {category}
              </button>
            ))}
          </div>
          <div className='shrink-0'>
            <FilterComponent
              categories={marketFilterCategories}
              initialFilters={filters}
              onApply={(next) =>
                setFilters({ status: next.status ?? [], sort: next.sort ?? [] })
              }
              onReset={() => setFilters({ status: [], sort: [] })}
            />
          </div>
        </div>
      )}

      {isError ? (
        <div className='flex flex-col items-center gap-3 rounded-lg bg-card py-16 text-center'>
          <p className='text-sm text-neutral-10'>
            We couldn’t load markets right now.
          </p>
          <button
            type='button'
            onClick={() => refetch()}
            className='rounded-full bg-brand-green px-5 py-2 text-sm font-semibold text-black'
          >
            Try again
          </button>
        </div>
      ) : (
        <div className='grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4'>
          {isLoading
            ? Array.from({ length: 8 }).map((_, i) => (
                <MarketCardSkeleton key={i} />
              ))
            : gridMarkets.map((market) => (
                <MarketCard
                  key={market.id}
                  market={market}
                  onSelect={goToMarket}
                  onSelectOutcome={goToTrade}
                  onSave={toggleFavorite}
                  isSaved={isFavorite(market.id)}
                />
              ))}
          {!isLoading && !gridMarkets.length && (
            <p className='col-span-full py-16 text-center text-sm text-neutral-10'>
              {betTab === 'all'
                ? 'No markets in this category yet.'
                : hasNextPage
                  ? 'None of these yet. Load more to look further.'
                  : 'No markets of this type here yet.'}
            </p>
          )}
        </div>
      )}

      {!isError && hasNextPage && (
        <div className='flex justify-center'>
          <Button
            type='button'
            text={isFetchingNextPage ? 'Loading…' : 'Load more'}
            variation='plain'
            size='medium'
            className='w-fit!'
            loading={isFetchingNextPage}
            onClick={() => fetchNextPage()}
          />
        </div>
      )}
    </main>
  )
}

export default MarketsDashboard
