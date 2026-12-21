import { useMemo, useState } from 'react'
import { useDebounce } from 'use-debounce'
import { useNavigate, useParams, useSearchParams } from 'react-router'
import { HugeiconsIcon } from '@hugeicons/react'
import {
  ArrowDown01Icon,
  FilterIcon,
  MultiplicationSignIcon,
  Search01Icon,
} from '@hugeicons/core-free-icons'
import MarketCard from '../../components/markets/MarketCard'
import LiveEventCard from '../../components/markets/LiveEventCard'
import {
  LiveBadge,
  LiveIntervalFilter,
} from '../../components/markets/LiveBits'
import { MarketCardSkeleton } from '../../components/globals/ReusedText'
import { Button } from '../../components/globals/Button'
import Dropdown from '../../components/globals/Dropdown'
import SearchInput from '../../components/globals/SearchInput'
import {
  eventIntervalSeconds,
  LIVE_INTERVALS,
  useEventsInfinite,
  useLiveBets,
  useLobbyCategories,
  useTopLeagueEvents,
  SEARCH_DEBOUNCE_MS,
  type EventQueryParams,
} from '../../data_layer/markets'
import { useFavorites } from '../../hooks/useFavorites'
import { useComboSlip, isSportsMarket } from '../../hooks/useComboSlip'
import {
  marketHref,
  marketSport,
  withoutMoreMarketsDuplicates,
} from '../../utils/marketDisplay'
import {
  leagueName,
  orderedTopLeagues,
  topLeagueByName,
  topLeagueOf,
} from '../../utils/footballLeagues'
import { formatCompact } from '../../utils/functions'
import { categoryTopics, type CategoryTopic } from '../../utils/constants'
import type { UiEvent, UiMarket, UiOutcome } from '../../types/market.types'
import OddsFormatMenu from '../../components/markets/OddsFormatMenu'
import SportsMatchList from '../../components/markets/SportsMatchList'
import BetTypeTabs from '../../components/bets/BetTypeTabs'
import useLobbyBetTab from '../../hooks/useLobbyBetTab'
import { marketTakesBetTab } from '../../utils/betKind'
import {
  timeBucketOf,
  timeBucketOptions,
  type TimeBucket,
} from '../../utils/timeBuckets'
import PageNav from '../../components/globals/PageNav'
import { useCategoryCrumbs } from '../../hooks/useCategoryCrumbs'
import Seo from '../../seo/Seo'

type SortOption = NonNullable<EventQueryParams['sort']>

// "Trending" is what SantiBet players are betting on; "Breaking" is the
// partner-volume score, as in the header.
const SORT_OPTIONS: { label: string; value: SortOption }[] = [
  { label: 'Trending', value: 'most_bets' },
  { label: 'Breaking', value: 'trending' },
  { label: 'Newest', value: 'newest' },
  { label: 'Closing soon', value: 'closing_soon' },
]

const isSortOption = (value: string | null): value is SortOption =>
  SORT_OPTIONS.some((opt) => opt.value === value)

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

// Whole-word match on any of the topic's keywords (or its name), so "eth"
// doesn't catch "MegaETH" and "base" doesn't catch "database".
const topicPattern = (topic: CategoryTopic) =>
  new RegExp(
    `\\b(${(topic.keywords ?? [topic.name]).map(escapeRegExp).join('|')})\\b`,
    'i',
  )

const matchesTopic = (market: UiMarket, pattern: RegExp) =>
  pattern.test(market.title) ||
  pattern.test(market.subtitle ?? '') ||
  pattern.test(market.eventTitle ?? '')

const OTHER = 'Other'
// The API-Sports feed calls it Football; the Polymarket subcategory, Soccer.
// One sport, shown as Football.
const SPORT_ALIASES: Record<string, string> = { soccer: 'football' }
// The feed's name for football (`?sport=`).
const FOOTBALL = 'Football'
const SPORT_LABELS: Record<string, string> = { football: FOOTBALL }
const sportKey = (name: string) => {
  const key = name.trim().toLowerCase()
  return SPORT_ALIASES[key] ?? key
}

type SportGroup = {
  sport: string
  count: number
  leagues: { name: string; count: number }[]
}

/** Markets → sport → league, with match counts, busiest first. */
const groupSports = (markets: UiMarket[]): SportGroup[] => {
  const sports = new Map<string, Map<string, Set<string>>>()
  for (const m of markets) {
    const sport = marketSport(m) ?? OTHER
    const league = marketLeague(m)
    if (!sports.has(sport)) sports.set(sport, new Map())
    const leagues = sports.get(sport)!
    leagues.set(league, (leagues.get(league) ?? new Set()).add(m.eventId || m.id))
  }
  return [...sports.entries()]
    .map(([sport, leagues]) => ({
      sport,
      count: [...leagues.values()].reduce((sum, ids) => sum + ids.size, 0),
      leagues: [...leagues.entries()]
        .map(([name, ids]) => ({ name, count: ids.size }))
        .sort((a, b) => b.count - a.count),
    }))
    .sort((a, b) => b.count - a.count)
}

type SportNavItem = {
  key: string
  label: string
  count: number
  /** Admin subcategory to load (server-side), if the sport has one. */
  subSlug: string | null
  /** Sport name in the parent feed (API-Sports), filtered client-side. */
  dataSport: string | null
  leagues: { name: string; count: number }[]
}
const marketLeague = (market: UiMarket): string =>
  leagueName(market) || OTHER

const CategoryPage = () => {
  const { category: routeCategory } = useParams<{ category?: string }>()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const active = routeCategory ?? 'All'

  const isSports = active.toLowerCase() === 'sports'
  const isCrypto = active.toLowerCase() === 'crypto'

  // Nav links (e.g. Header's Trending / Breaking / Upcoming) deep-link into a sort
  // mode via `?sort=`. Derive it from the URL on every render (not just the
  // first) so switching between those links while already on /browse works.
  const sortParam = searchParams.get('sort')
  const sort: SortOption = isSortOption(sortParam) ? sortParam : 'trending'
  // vs SantiBet / Exchange / Pool (`?bet=`): sent to the API as `betType`, and
  // applied to the loaded markets too until the API filters by it.
  const { tab: betTab, setTab: setBetTab, betType } = useLobbyBetTab()
  const changeSort = (value: SortOption) => {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        next.set('sort', value)
        return next
      },
      { replace: true },
    )
  }
  // Admin-created subcategories (API `parentSlug`) — picked via `?sub=` so
  // the header's More menu can deep-link straight into one.
  const activeSlug = active.toLowerCase()
  const { data: apiCategories } = useLobbyCategories()
  const subcategories = useMemo(
    () =>
      (apiCategories ?? []).filter(
        (c) => c.parentSlug?.toLowerCase() === activeSlug && c.eventCount > 0,
      ),
    [apiCategories, activeSlug],
  )
  const subParam = searchParams.get('sub')?.toLowerCase() ?? null
  const activeSub =
    subcategories.find((c) => c.slug.toLowerCase() === subParam) ?? null
  const changeSub = (slug: string | null) =>
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        if (slug) next.set('sub', slug)
        else next.delete('sub')
        return next
      },
      { replace: true },
    )
  // Admin-given name from the API, falling back to the raw slug.
  const categoryName =
    (apiCategories ?? []).find((c) => c.slug.toLowerCase() === activeSlug)
      ?.name ?? active
  const activeLabel = activeSub
    ? isSports
      ? (SPORT_LABELS[sportKey(activeSub.name)] ?? activeSub.name)
      : activeSub.name
    : categoryName

  // Home › Economy › Fed & Rates; the current level isn't a link.
  const categoryCrumbs = useCategoryCrumbs(
    activeSub?.slug ?? (active === 'All' ? undefined : activeSlug),
    activeSub?.name ?? categoryName,
  )
  const pageCrumbs =
    active === 'All'
      ? [{ label: 'Browse markets' }]
      : [
          ...categoryCrumbs.slice(0, -1),
          { label: activeLabel },
        ]

  const [searchOpen, setSearchOpen] = useState(false)
  const [searchTerm, setSearchTerm] = useState('')
  const [activeTopic, setActiveTopic] = useState<string | null>(null)
  // Sports sub-navigation: pick a sport type, then a league within it. Kept
  // in the URL (?sport=&league=) so leaving for a match and pressing Back
  // returns to the same league instead of the Sports landing view (UAT-05-01).
  const activeSport = isSports ? searchParams.get('sport') : null
  const leagueParam = activeSport ? searchParams.get('league') : null
  // A top football league is loaded by itself (see useTopLeagueEvents).
  const activeTopLeague =
    activeSport === FOOTBALL ? topLeagueByName(leagueParam) : undefined
  const activeLeague = activeTopLeague?.name ?? leagueParam
  // Each pick is its own history entry (no `replace`), so Back steps
  // match → league → sport → all sports, one level at a time.
  const changeSportsNav = (nav: {
    sub: string | null
    sport: string | null
    league: string | null
  }) =>
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev)
      for (const [key, value] of Object.entries(nav)) {
        if (value) next.set(key, value)
        else next.delete(key)
      }
      return next
    })
  // Crypto: round-length filter for the live section (seconds; null = all).
  const [liveInterval, setLiveInterval] = useState<number | null>(null)
  // When markets kick off / end (Today, This week…); null = any time.
  const [activeTime, setActiveTime] = useState<TimeBucket | null>(null)

  // Sub-filters are scoped to whichever category is active — reset them
  // whenever the category itself changes (render-time reset, per
  // react.dev/learn/you-might-not-need-an-effect).
  const [topicResetKey, setTopicResetKey] = useState(active)
  if (topicResetKey !== active) {
    setTopicResetKey(active)
    setActiveTopic(null)
    setLiveInterval(null)
    setActiveTime(null)
  }

  // Searched server-side via /lobby/events?q=, within the active category.
  const [searchQuery] = useDebounce(searchTerm.trim(), SEARCH_DEBOUNCE_MS)

  const {
    data,
    isLoading: feedLoading,
    isError: feedFailed,
    fetchNextPage,
    hasNextPage: feedHasNextPage,
    isFetchingNextPage,
  } = useEventsInfinite(
    {
      limit: 100,
      sort,
      betType,
      q: searchQuery || undefined,
      // Filter server-side by category slug (lower-case) so a busy category like
      // Sports paginates within itself instead of over the whole catalogue.
      ...(active !== 'All'
        ? { category: activeSub ? activeSub.slug.toLowerCase() : activeSlug }
        : {}),
    },
    { keepPrevious: !!searchQuery },
  )
  const { isFavorite, toggle: toggleFavorite } = useFavorites()

  // Football's top leagues, every open match.
  const { events: topLeagueEvents, isLoading: topLeaguesLoading } =
    useTopLeagueEvents(isSports, activeTopLeague)
  const topLeagueMarkets = useMemo(
    () =>
      topLeagueEvents
        .flatMap((e) => e.markets)
        .filter(
          (m) => m.status !== 'closed' && m.yes && marketTakesBetTab(m, betTab),
        ),
    [topLeagueEvents, betTab],
  )
  // A top league's page needs only its own matches, all loaded already.
  const ownLeagueFeed = !!activeTopLeague && !searchQuery
  const isLoading = ownLeagueFeed ? topLeaguesLoading : feedLoading
  const isError = !ownLeagueFeed && feedFailed
  const hasNextPage = !ownLeagueFeed && feedHasNextPage

  // Crypto's live bets (rolling "Up or Down" rounds + anything in-play) get
  // their own section, so they're left out of the regular grid below.
  const { events: liveCrypto, isLoading: isLiveLoading } = useLiveBets({
    category: 'crypto',
    limit: 100,
    enabled: isCrypto,
    betType,
  })
  const liveCryptoIds = useMemo(
    () => new Set(isCrypto ? liveCrypto.map((e) => e.id) : []),
    [isCrypto, liveCrypto],
  )
  const liveMarkets = useMemo(
    () => (isCrypto ? liveCrypto.flatMap((e) => e.markets) : []),
    [isCrypto, liveCrypto],
  )

  // Everything loaded, before the bet-type tab: tells the tabs what's on offer.
  const feedMarkets = useMemo<UiMarket[]>(
    () => (data?.pages ?? []).flatMap((p) => p.events).flatMap((e) => e.markets),
    [data],
  )
  const allMarkets = useMemo<UiMarket[]>(() => {
    const markets = feedMarkets.filter(
      (m) => !liveCryptoIds.has(m.eventId) && marketTakesBetTab(m, betTab),
    )
    const open = markets.filter((m) => m.status !== 'closed' && m.yes)
    // Keep the API's order: it puts AI markets first, then applies `sort`.
    return open.length ? open : markets.filter((m) => m.yes)
  }, [feedMarkets, liveCryptoIds, betTab])

  // Match on slug (falls back to the name for the raw feed) so admin-created
  // categories whose name differs from their slug ("Real Estate" vs
  // "real-estate") still match. A parent also keeps its subcategories' markets.
  const byCategory = useMemo(() => {
    if (active === 'All') return allMarkets
    const allowed = new Set(
      activeSub
        ? [activeSub.slug.toLowerCase()]
        : [activeSlug, ...subcategories.map((c) => c.slug.toLowerCase())],
    )
    return allMarkets.filter(
      (m) =>
        allowed.has(m.categorySlug ?? '') ||
        allowed.has(m.category.toLowerCase()),
    )
  }, [allMarkets, active, activeSlug, activeSub, subcategories])

  const topics = useMemo(
    () =>
      active === 'All'
        ? []
        : (Object.entries(categoryTopics).find(
            ([key]) => key.toLowerCase() === activeSlug,
          )?.[1] ?? []),
    [active, activeSlug],
  )
  const topicPatterns = useMemo(
    () => new Map(topics.map((t) => [t.name, topicPattern(t)])),
    [topics],
  )
  const activePattern = activeTopic ? topicPatterns.get(activeTopic) : undefined

  // Counts include Crypto's live rounds, which sit in their own section.
  const topicCounts = useMemo(() => {
    const map = new Map<string, number>()
    topics.forEach((topic) => {
      const pattern = topicPatterns.get(topic.name)!
      map.set(
        topic.name,
        [...byCategory, ...liveMarkets].filter((m) => matchesTopic(m, pattern))
          .length,
      )
    })
    return map
  }, [topics, topicPatterns, byCategory, liveMarkets])

  const liveFiltered = useMemo(
    () =>
      liveCrypto.filter(
        (e) =>
          (liveInterval == null || eventIntervalSeconds(e) === liveInterval) &&
          (!activePattern ||
            e.markets.some((m) => matchesTopic(m, activePattern))),
      ),
    [liveCrypto, liveInterval, activePattern],
  )
  const liveInTopic = useMemo(
    () =>
      activePattern
        ? liveCrypto.filter((e) =>
            e.markets.some((m) => matchesTopic(m, activePattern)),
          )
        : liveCrypto,
    [liveCrypto, activePattern],
  )
  const showLive =
    isCrypto &&
    !searchTerm &&
    (isLiveLoading || !activeTopic || liveInTopic.length > 0)

  // Only show sub-topics that actually match loaded markets — the topic list
  // is a curated superset, so hiding the empties keeps the sidebar honest
  // (e.g. Business shows only the topics with markets, not all six).
  const visibleTopics = useMemo(
    () => topics.filter((topic) => (topicCounts.get(topic.name) ?? 0) > 0),
    [topics, topicCounts],
  )

  // Sports: group loaded markets into sport → league with live counts.
  const sportsGroups = useMemo(
    () => (isSports ? groupSports(byCategory) : []),
    [isSports, byCategory],
  )

  // The parent Sports feed holds the API-Sports matches; each subcategory is
  // its own feed. Keep the parent's sport → league tree while a subcategory
  // is open so its leagues stay listed.
  const [feedSports, setFeedSports] = useState(sportsGroups)
  if (!activeSub && feedSports !== sportsGroups) setFeedSports(sportsGroups)

  // Opened straight on a subcategory (reload, shared link, header link): the
  // parent feed was never loaded, so there's no tree and the sport rows lose
  // their league accordion. Load the parent feed for it — same query as the
  // "All sports" view, so it shares that cache.
  const needParentTree = isSports && !!activeSub && feedSports.length === 0
  const parentFeed = useEventsInfinite(
    { limit: 100, sort, category: activeSlug },
    { enabled: needParentTree },
  )
  const parentTree = useMemo(() => {
    if (!needParentTree) return []
    const allowed = new Set([
      activeSlug,
      ...subcategories.map((c) => c.slug.toLowerCase()),
    ])
    const markets = (parentFeed.data?.pages ?? [])
      .flatMap((p) => p.events)
      .flatMap((e) => e.markets)
      .filter(
        (m) =>
          m.status !== 'closed' &&
          (allowed.has(m.categorySlug ?? '') ||
            allowed.has(m.category.toLowerCase())),
      )
    return groupSports(markets)
  }, [needParentTree, parentFeed.data, activeSlug, subcategories])
  const treeSports = feedSports.length ? feedSports : parentTree

  // One list of sports for the sidebar: the admin subcategories plus any
  // sport only the parent feed has, merged by name (Football = Soccer).
  const sportsNav = useMemo<SportNavItem[]>(() => {
    if (!isSports) return []
    const items = new Map<string, SportNavItem>()
    for (const c of subcategories) {
      items.set(sportKey(c.name), {
        key: sportKey(c.name),
        label: SPORT_LABELS[sportKey(c.name)] ?? c.name,
        count: c.eventCount,
        subSlug: c.slug.toLowerCase(),
        dataSport: null,
        leagues: [],
      })
    }
    for (const g of treeSports) {
      if (g.sport === OTHER) continue
      const leagues = g.leagues.filter((l) => l.name !== OTHER)
      const existing = items.get(sportKey(g.sport))
      if (existing) {
        existing.dataSport = g.sport
        existing.leagues = leagues
      } else {
        items.set(sportKey(g.sport), {
          key: sportKey(g.sport),
          label: SPORT_LABELS[sportKey(g.sport)] ?? g.sport,
          count: g.count,
          subSlug: null,
          dataSport: g.sport,
          leagues,
        })
      }
    }
    // Football: the top leagues that have matches, then the rest by count.
    const football = items.get('football')
    if (football) {
      const top = orderedTopLeagues(topLeagueMarkets)
        .map((l) => ({
          name: l.name,
          // A match's "More Markets" event isn't another match.
          count: withoutMoreMarketsDuplicates(
            topLeagueEvents.filter((e) => e.markets[0] && topLeagueOf(e.markets[0]) === l),
          ).length,
        }))
        .filter((l) => l.count > 0)
      football.dataSport = FOOTBALL
      football.leagues = [
        ...top,
        ...football.leagues.filter((l) => !top.some((t) => t.name === l.name)),
      ]
    }
    return [...items.values()].sort((a, b) => b.count - a.count)
  }, [isSports, subcategories, treeSports, topLeagueEvents, topLeagueMarkets])

  // Which sports are expanded to show their leagues (collapsed by default so
  // one sport's long league list doesn't push the others off screen).
  const [openSports, setOpenSports] = useState<Set<string>>(new Set())
  const toggleSportOpen = (key: string) =>
    setOpenSports((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  const isSportActive = (item: SportNavItem) =>
    activeSub
      ? item.subSlug === activeSub.slug.toLowerCase()
      : !!activeSport && item.dataSport === activeSport && !activeLeague
  const selectAllSports = () =>
    changeSportsNav({ sub: null, sport: null, league: null })
  // The whole row is the accordion: a sport already picked opens/closes;
  // another one is picked and opened.
  const selectSport = (item: SportNavItem) => {
    if (isSportActive(item)) {
      toggleSportOpen(item.key)
      return
    }
    changeSportsNav({
      sub: item.subSlug,
      sport: item.subSlug ? null : item.dataSport,
      league: null,
    })
    setOpenSports((prev) => new Set(prev).add(item.key))
  }
  // Leagues live in the parent feed, so picking one leaves the subcategory.
  const selectLeague = (item: SportNavItem, league: string) =>
    changeSportsNav({ sub: null, sport: item.dataSport, league })

  // All sports and Football include every top-league match, however far down
  // the feed it is.
  const isFootballView =
    isSports &&
    !activeLeague &&
    (activeSub
      ? sportKey(activeSub.name) === 'football'
      : !activeSport || activeSport === FOOTBALL)

  const byTopic = useMemo(() => {
    if (isSports) {
      if (ownLeagueFeed)
        return topLeagueMarkets.filter((m) => topLeagueOf(m) === activeTopLeague)
      if (activeTopLeague)
        return byCategory.filter((m) => topLeagueOf(m) === activeTopLeague)
      const added = isFootballView && !searchQuery ? topLeagueMarkets : []
      const addedIds = new Set(added.map((m) => m.id))
      const feed = byCategory.filter((m) => {
        if (addedIds.has(m.id)) return false
        if (activeSport && (marketSport(m) ?? OTHER) !== activeSport)
          return false
        if (activeLeague && marketLeague(m) !== activeLeague) return false
        return true
      })
      return [...added, ...feed]
    }
    return activePattern
      ? byCategory.filter((m) => matchesTopic(m, activePattern))
      : byCategory
  }, [
    isSports,
    byCategory,
    activeSport,
    activeLeague,
    activeTopLeague,
    activePattern,
    ownLeagueFeed,
    topLeagueMarkets,
    isFootballView,
    searchQuery,
  ])

  // The search itself runs server-side (see `q` above).
  // Time filters come from the loaded markets, so each category only offers
  // the ones it has (sports by kickoff, the rest by when they end).
  const timeOptions = useMemo(
    () => timeBucketOptions(byTopic, isSports),
    [byTopic, isSports],
  )
  const filtered = useMemo(
    () =>
      activeTime
        ? byTopic.filter((m) => timeBucketOf(m, isSports) === activeTime)
        : byTopic,
    [byTopic, activeTime, isSports],
  )

  // One card per game: markets sharing an event (Match Winner, Over/Under,
  // BTTS…) collapse into a match card that opens the match page. Cards keep
  // the volume order of each event's top market.
  const gridItems = useMemo(() => {
    const groups = new Map<string, UiMarket[]>()
    for (const m of filtered) {
      const key = m.eventId || m.id
      groups.set(key, [...(groups.get(key) ?? []), m])
    }
    const items = [...groups.entries()].map(([eventId, markets]) =>
      markets.length > 1 && markets[0].eventTitle
        ? {
            kind: 'event' as const,
            title: markets[0].eventTitle,
            event: {
              id: eventId,
              provider: markets[0].provider,
              title: markets[0].eventTitle,
              category: markets[0].category,
              closeTime: markets[0].closeTime,
              imageUrl: markets[0].imageUrl,
              markets,
            } satisfies UiEvent,
          }
        : markets.map((market) => ({
            kind: 'market' as const,
            title: market.eventTitle ?? market.title,
            market,
          })),
    )
    return withoutMoreMarketsDuplicates(items.flat())
  }, [filtered])

  const goToMarket = (m: UiMarket) => navigate(marketHref(m))
  const goToTrade = (m: UiMarket, o: UiOutcome) => navigate(marketHref(m, o.id))
  // On sports surfaces, tapping an outcome adds it to the combo slip (parlay);
  // elsewhere it opens the market to trade singly.
  const combo = useComboSlip()
  const handleOutcome = (m: UiMarket, o: UiOutcome) => {
    if (isSportsMarket(m)) combo.toggle(m, o)
    else goToTrade(m, o)
  }

  return (
    <main className='mx-auto flex w-full max-w-8xl flex-col gap-5 px-5 pt-10 pb-20 md:flex-row md:px-8'>
      {/* /browse is covered by the layout's RouteSeo. Subcategories (?sub=)
          canonicalise to their parent category. */}
      {routeCategory && (
        <Seo
          title={`${categoryName} Prediction Markets`}
          description={`Predict ${categoryName.toLowerCase()} outcomes on SantiBet. Browse open ${categoryName} markets, see live odds and back YES or NO with Naira, USDT or USDC.`}
          path={`/category/${encodeURIComponent(activeSlug)}`}
        />
      )}
      {/* Sports sub-navigation — pick a sport type, then a league within it.
          Data-driven from the loaded feed (seriesKey → sport, subtitle →
          league) rather than a curated topic list. */}
      {isSports && sportsNav.length > 0 && (
        <aside className='hidden w-56 shrink-0 md:block'>
          <nav className='sticky top-36 flex max-h-[calc(100vh-10rem)] flex-col gap-0.5 overflow-y-auto pr-1'>
            <button
              type='button'
              onClick={selectAllSports}
              className={`flex cursor-pointer items-center justify-between rounded-md px-3 py-2 text-left text-sm font-semibold text-black/70 hover:bg-hover ${
                !activeSub && !activeSport ? 'bg-hover text-black' : ''
              }`}
            >
              All sports
            </button>
            {sportsNav.map((item) => {
              // Also open when one of its leagues is picked, so coming Back
              // from a match shows the league highlighted in its list.
              const open =
                openSports.has(item.key) ||
                (!!activeLeague && item.dataSport === activeSport)
              return (
                <div key={item.key} className='flex flex-col gap-0.5'>
                  <button
                    type='button'
                    onClick={() => selectSport(item)}
                    aria-expanded={item.leagues.length ? open : undefined}
                    className={`flex w-full cursor-pointer items-center gap-2 rounded-md py-2 pr-2 pl-3 text-left text-sm hover:bg-hover ${
                      isSportActive(item)
                        ? 'bg-hover font-semibold text-black'
                        : 'text-black/70'
                    }`}
                  >
                    <span className='min-w-0 flex-1 truncate'>{item.label}</span>
                    <span className='shrink-0 text-xs font-normal text-neutral-10'>
                      {formatCompact(item.count)}
                    </span>
                    {item.leagues.length > 0 ? (
                      <HugeiconsIcon
                        icon={ArrowDown01Icon}
                        size={14}
                        className={`shrink-0 text-neutral-10 transition-transform ${open ? 'rotate-180' : ''}`}
                      />
                    ) : (
                      <span className='w-3.5 shrink-0' />
                    )}
                  </button>
                  {open &&
                    item.leagues.map((league) => (
                      <button
                        key={league.name}
                        type='button'
                        onClick={() => selectLeague(item, league.name)}
                        className={`flex cursor-pointer items-center justify-between gap-2 rounded-md py-1.5 pr-7.5 pl-6 text-left text-sm hover:bg-hover ${
                          activeLeague === league.name &&
                          activeSport === item.dataSport
                            ? 'bg-hover font-semibold text-black'
                            : 'text-black/60'
                        }`}
                      >
                        <span className='truncate'>{league.name}</span>
                        <span className='shrink-0 text-xs font-normal text-neutral-10'>
                          {formatCompact(league.count)}
                        </span>
                      </button>
                    ))}
                </div>
              )
            })}
          </nav>
        </aside>
      )}

      {/* Topic sidebar — the markets *within* the active category (e.g. Trump,
          Midterms under Politics). Hidden on mobile and on the "All" view,
          since topics only make sense scoped to one category. */}
      {!isSports && active !== 'All' && visibleTopics.length > 0 && (
        <aside className='hidden w-46 shrink-0 md:block'>
          <nav className='flex flex-col gap-0.5'>
            <button
              type='button'
              onClick={() => setActiveTopic(null)}
              className={`flex items-center justify-between text-black/60 hover:bg-hover cursor-pointer rounded-md px-3 py-2 text-left text-sm ${
                activeTopic === null ? 'bg-hover' : ''
              }`}
            >
              All
              <span className='text-xs text-neutral-10'>
                {formatCompact(byCategory.length + liveMarkets.length)}
              </span>
            </button>
            {visibleTopics.map((topic) => (
              <button
                key={topic.name}
                type='button'
                onClick={() => setActiveTopic(topic.name)}
                className={`flex items-center text-black/60 cursor-pointer hover:bg-hover justify-between rounded-md px-3 py-2 text-left text-sm ${
                  activeTopic === topic.name ? 'bg-hover' : ''
                }`}
              >
                {topic.name}
                <span className='text-xs text-neutral-10'>
                  {formatCompact(topicCounts.get(topic.name) ?? 0)}
                </span>
              </button>
            ))}
          </nav>
        </aside>
      )}

      {/* Sports is capped so team names sit near their prices and the
          toolbar stays beside the list on wide screens. */}
      <div
        className={`flex min-w-0 flex-1 flex-col gap-5 ${isSports ? 'max-w-5xl' : ''}`}
      >
        <PageNav crumbs={pageCrumbs} />
        {/* On mobile the open search drops to its own row, so the title
            keeps the full width instead of wrapping beside it. */}
        <div className='flex flex-wrap items-center justify-between gap-3'>
          <h1 className='min-w-0 flex-1 text-lg font-bold text-black md:text-2xl'>
            {active === 'All'
              ? 'Browse markets'
              : (activeLeague ??
                (isSports
                  ? (activeSport ?? activeLabel)
                  : activeLabel))}
          </h1>

          {searchOpen && (
            <div className='order-last w-full md:order-none md:w-80'>
              <SearchInput
                searchTerm={searchTerm}
                handleChange={(e) => setSearchTerm(e.target.value)}
                placeholder='Search markets'
                autoFocus
              />
            </div>
          )}

          <div className='flex shrink-0 items-center gap-2'>
            <button
              type='button'
              aria-label={searchOpen ? 'Close search' : 'Search markets'}
              onClick={() => {
                setSearchOpen((v) => !v)
                if (searchOpen) setSearchTerm('')
              }}
              className={`rounded-full p-2 hover:text-black bg-card text-neutral-10`}
            >
              <HugeiconsIcon
                icon={searchOpen ? MultiplicationSignIcon : Search01Icon}
                size={18}
              />
            </button>

            <Dropdown
              align='end'
              menuClassName='w-44 rounded-lg py-1'
              menu={({ close }) => (
                <div className='flex flex-col'>
                  {SORT_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type='button'
                      onClick={() => {
                        changeSort(opt.value)
                        close()
                      }}
                      className={`px-3 py-2 text-left text-sm hover:bg-hover ${
                        sort === opt.value
                          ? 'font-semibold text-black'
                          : 'text-neutral-10'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              )}
            >
              <div className='rounded-full bg-card p-2 text-neutral-10 hover:text-black'>
                <HugeiconsIcon icon={FilterIcon} size={18} />
              </div>
            </Dropdown>
            <OddsFormatMenu />
          </div>
        </div>

        {/* Keyed by category: the tabs remember which kinds of bet they've
            seen, and one category's kinds mustn't carry into the next. */}
        <BetTypeTabs
          key={active}
          className='-mt-2'
          value={betTab}
          onChange={setBetTab}
          markets={[...feedMarkets, ...topLeagueEvents.flatMap((e) => e.markets)]}
        />

        {timeOptions.length > 1 && (
          <div className='hide-scroll-bar -mt-2 flex gap-2 overflow-x-auto'>
            {[null, ...timeOptions].map((opt) => (
              <button
                key={opt?.value ?? 'any'}
                type='button'
                onClick={() => setActiveTime(opt?.value ?? null)}
                className={`flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-4 py-1.5 text-sm font-medium ${
                  activeTime === (opt?.value ?? null)
                    ? 'border-black bg-black text-white'
                    : 'border-border text-neutral-10 hover:text-black'
                }`}
              >
                {opt ? opt.label : 'Any time'}
                {opt && <span className='text-xs opacity-70'>{opt.count}</span>}
              </button>
            ))}
          </div>
        )}

        {/* Admin-created subcategories — on every screen size, since the
            set changes at runtime and isn't part of the curated sidebar. */}
        {!isSports && active !== 'All' && subcategories.length > 0 && (
          <div className='hide-scroll-bar -mt-2 flex gap-2 overflow-x-auto'>
            {[null, ...subcategories].map((sub) => (
              <button
                key={sub?.slug ?? 'all'}
                type='button'
                onClick={() => changeSub(sub ? sub.slug.toLowerCase() : null)}
                className={`shrink-0 cursor-pointer rounded-full px-4 py-1.5 text-sm font-medium ${
                  (activeSub?.slug ?? null) === (sub?.slug ?? null)
                    ? 'bg-black text-white'
                    : 'bg-card text-neutral-10'
                }`}
              >
                {sub ? sub.name : `All ${categoryName}`}
              </button>
            ))}
          </div>
        )}

        {/* Sub-topic chips — the mobile stand-in for the topic sidebar. */}
        {!isSports && active !== 'All' && visibleTopics.length > 0 && (
          <div className='hide-scroll-bar -mt-2 flex gap-2 overflow-x-auto md:hidden'>
            {[null, ...visibleTopics.map((t) => t.name)].map((name) => (
              <button
                key={name ?? 'all'}
                type='button'
                onClick={() => setActiveTopic(name)}
                className={`shrink-0 cursor-pointer rounded-full px-4 py-1.5 text-sm font-medium ${
                  activeTopic === name
                    ? 'bg-black text-white'
                    : 'bg-card text-neutral-10'
                }`}
              >
                {name ?? 'All'}
              </button>
            ))}
          </div>
        )}

        {/* Sports chips — the mobile stand-in for the sidebar: the same list
            of sports, then the picked sport's leagues beneath it. */}
        {isSports && sportsNav.length > 0 && (
          <div className='-mt-2 flex flex-col gap-2 md:hidden'>
            <div className='hide-scroll-bar flex gap-2 overflow-x-auto'>
              <button
                type='button'
                onClick={selectAllSports}
                className={`shrink-0 cursor-pointer rounded-full px-4 py-1.5 text-sm font-medium ${
                  !activeSub && !activeSport
                    ? 'bg-black text-white'
                    : 'bg-card text-neutral-10'
                }`}
              >
                All sports
              </button>
              {sportsNav.map((item) => {
                const selected =
                  isSportActive(item) ||
                  (!!activeLeague && item.dataSport === activeSport)
                return (
                  <button
                    key={item.key}
                    type='button'
                    onClick={() => selectSport(item)}
                    className={`shrink-0 cursor-pointer rounded-full px-4 py-1.5 text-sm font-medium ${
                      selected ? 'bg-black text-white' : 'bg-card text-neutral-10'
                    }`}
                  >
                    {item.label}
                  </button>
                )
              })}
            </div>
            {(() => {
              const current = sportsNav.find(
                (item) =>
                  isSportActive(item) ||
                  (!!activeLeague && item.dataSport === activeSport),
              )
              if (!current?.leagues.length) return null
              return (
                <div className='hide-scroll-bar flex gap-2 overflow-x-auto'>
                  {current.leagues.map((league) => (
                    <button
                      key={league.name}
                      type='button'
                      onClick={() => selectLeague(current, league.name)}
                      className={`shrink-0 cursor-pointer rounded-full px-3 py-1 text-xs font-medium ${
                        activeLeague === league.name
                          ? 'bg-black text-white'
                          : 'bg-card text-neutral-10'
                      }`}
                    >
                      {league.name}
                    </button>
                  ))}
                </div>
              )
            })()}
          </div>
        )}

        {/* Live rounds, narrowed by the active sub-topic; hidden when the
            topic has none (e.g. Stablecoins). */}
        {showLive && (
          <section className='flex flex-col gap-3'>
            <div className='flex flex-wrap items-center justify-between gap-3'>
              <div className='flex items-center gap-2'>
                <h2 className='text-sm font-semibold text-black uppercase'>
                  Live bets
                </h2>
                <LiveBadge />
              </div>
              <LiveIntervalFilter
                intervals={LIVE_INTERVALS}
                value={liveInterval}
                onChange={setLiveInterval}
              />
            </div>
            <div className='grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3'>
              {isLiveLoading
                ? Array.from({ length: 3 }).map((_, i) => (
                    <MarketCardSkeleton key={i} />
                  ))
                : liveFiltered.map((event) => (
                    <LiveEventCard
                      key={event.id}
                      event={event}
                      onSelectMarket={goToMarket}
                      onSelectOutcome={goToTrade}
                    />
                  ))}
            </div>
            {!isLiveLoading && !liveFiltered.length && (
              <p className='py-6 text-center text-sm text-neutral-10'>
                No live crypto bets for this timeframe right now.
              </p>
            )}
          </section>
        )}

        {isError ? (
          <p className='py-16 text-center text-sm text-neutral-10'>
            We couldn’t load markets right now.
          </p>
        ) : (
          <>
            {isSports && !isLoading ? (
              <SportsMatchList
                markets={filtered}
                onPick={handleOutcome}
                leadChampionsLeague={isFootballView && !activeTime}
              />
            ) : (
            <div className='grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3'>
              {isLoading
                ? Array.from({ length: 9 }).map((_, i) => (
                    <MarketCardSkeleton key={i} />
                  ))
                : gridItems.map((item) =>
                    item.kind === 'event' ? (
                      <LiveEventCard
                        key={item.event.id}
                        event={item.event}
                        live={false}
                        onSelectMarket={goToMarket}
                        onSelectOutcome={handleOutcome}
                      />
                    ) : (
                    <MarketCard
                      key={item.market.id}
                      market={item.market}
                      daily={active !== 'All' && !!item.market.pinned}
                      onSelect={goToMarket}
                      onSelectOutcome={handleOutcome}
                      onSave={toggleFavorite}
                      isSaved={isFavorite(item.market.id)}
                      activeOutcomeId={combo.selectedOutcomeIdForMarket(
                        item.market.id,
                      )}
                    />
                    ),
                  )}
            </div>
            )}

            {!isLoading &&
              !filtered.length &&
              !(showLive && liveInTopic.length) && (
                <EmptyMarkets
                  searchTerm={searchTerm}
                  scope={(() => {
                    const name =
                      activeLeague ??
                      (isSports ? (activeSport ?? activeLabel) : activeLabel)
                    // "All" isn't a place: say nothing rather than "in All".
                    const base = name && name !== 'All' ? name : null
                    const topic = !isSports && activeTopic ? activeTopic : null
                    return [base, topic].filter(Boolean).join(' · ') || null
                  })()}
                  canLoadMore={!!hasNextPage}
                />
              )}

            {hasNextPage && (
              <div className='flex justify-center pt-2'>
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
          </>
        )}
      </div>
    </main>
  )
}

export default CategoryPage

/** Shown when the list is empty: what's missing, and what the player can do. */
const EmptyMarkets = ({
  searchTerm,
  scope,
  canLoadMore,
}: {
  searchTerm?: string
  /** e.g. "Football" or "Business · Oil"; null for all markets. */
  scope: string | null
  canLoadMore: boolean
}) => {
  const title = searchTerm
    ? `No markets match "${searchTerm}"`
    : scope
      ? `No open markets in ${scope} right now`
      : 'No open markets right now'
  const hint = searchTerm
    ? 'Check the spelling or try a shorter search.'
    : canLoadMore
      ? 'Tap Load more to see more markets.'
      : scope
        ? 'New markets are added throughout the day. Check back soon or try another category.'
        : 'New markets are added throughout the day. Check back soon.'
  return (
    <div className='flex flex-col items-center gap-1.5 px-4 py-12 text-center'>
      <p className='text-sm font-semibold text-black'>{title}</p>
      <p className='text-sm text-neutral-10'>{hint}</p>
    </div>
  )
}
