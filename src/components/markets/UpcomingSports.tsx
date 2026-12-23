import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import LiveEventCard from './LiveEventCard'
import { useEvents, type EventQueryParams } from '../../data_layer/markets'
import {
  leagueName,
  orderedTopLeagues,
  TOP_LEAGUES,
  topLeagueOf,
} from '../../utils/footballLeagues'
import { withoutMoreMarketsDuplicates } from '../../utils/marketDisplay'
import type { UiEvent, UiMarket, UiOutcome } from '../../types/market.types'

/** Cards in the row. */
const UPCOMING_COUNT = 12
/** How far ahead the row looks. */
const HORIZON_DAYS = 7
const DAY = 86_400_000
const FOOTBALL = 'Football'
/** The sports most players follow lead the chips, in this order, when they have games. */
const LEAD_SPORTS = [FOOTBALL, 'Basketball', 'Tennis']
const OTHER = 'Other'

// The Sports feed, soonest first. Top-league football is asked for by league
// too, as the Sports page does: the plain feed only reaches it pages in.
const SPORTS_FEED: EventQueryParams = {
  category: 'sports',
  sort: 'closing_soon',
  limit: 100,
}
const TOP_LEAGUES_FEED: EventQueryParams = {
  ...SPORTS_FEED,
  league: TOP_LEAGUES.map((l) => l.slug).join(','),
}

/** Sports markets close at kickoff, so closeTime is the start time. */
const kickoffOf = (e: UiEvent) =>
  new Date(e.closeTime || e.markets[0]?.closeTime || '').getTime()

const startOfDay = (ms: number) => {
  const d = new Date(ms)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

const leagueOf = (e: UiEvent) => (e.markets[0] ? leagueName(e.markets[0]) : '') || OTHER

const Chip = ({
  label,
  active,
  onClick,
}: {
  label: string
  active: boolean
  onClick: () => void
}) => (
  <button
    type='button'
    onClick={onClick}
    aria-pressed={active}
    className={`shrink-0 cursor-pointer rounded-full px-3 py-1 text-xs font-semibold ${
      active ? 'bg-black text-white' : 'bg-card text-neutral-10 hover:text-black'
    }`}
  >
    {label}
  </button>
)

/**
 * Home page "Upcoming": sports games kicking off in the next week that aren't
 * live yet. Chips filter by sport (football, basketball and tennis first);
 * football then splits by league, the top leagues first in the Sports page's
 * order. Each day's games lead with the top leagues, then by kickoff.
 */
const UpcomingSports = ({
  liveEventIds,
  sportOf,
  onSelectMarket,
  onSelectOutcome,
}: {
  /** Live now's games, left out here. */
  liveEventIds: Set<string>
  /** An event's sport, named as on the Sports page. */
  sportOf: (e: UiEvent) => string
  onSelectMarket: (market: UiMarket) => void
  onSelectOutcome: (market: UiMarket, outcome: UiOutcome) => void
}) => {
  const sportsFeed = useEvents(SPORTS_FEED)
  const topLeaguesFeed = useEvents(TOP_LEAGUES_FEED)
  const [sport, setSport] = useState<string | null>(null)
  const [league, setLeague] = useState<string | null>(null)

  // "Now" is when the feeds last refreshed (every 30s), so games that kick
  // off drop out on the next refresh, and render stays pure.
  const now = Math.max(sportsFeed.dataUpdatedAt, topLeaguesFeed.dataUpdatedAt)

  // Every upcoming game, deduped across the two feeds.
  const upcoming = useMemo(() => {
    const until = startOfDay(now) + HORIZON_DAYS * DAY
    const byId = new Map<string, UiEvent>()
    for (const e of [
      ...(topLeaguesFeed.data?.events ?? []),
      ...(sportsFeed.data?.events ?? []),
    ]) {
      const kickoff = kickoffOf(e)
      if (
        byId.has(e.id) ||
        e.live ||
        liveEventIds.has(e.id) ||
        !(kickoff > now && kickoff < until) ||
        !e.markets.some((m) => m.status === 'open' && m.yes && !m.live)
      )
        continue
      byId.set(e.id, e)
    }
    // A match's "More Markets" event isn't another match.
    return withoutMoreMarketsDuplicates([...byId.values()])
  }, [sportsFeed.data, topLeaguesFeed.data, liveEventIds, now])

  const topLeagues = useMemo(
    () => orderedTopLeagues(upcoming.flatMap((e) => e.markets)),
    [upcoming],
  )

  // Sport chips: the lead sports first, then the rest by games; Other last.
  const sports = useMemo(() => {
    const counts = new Map<string, number>()
    for (const e of upcoming) {
      const s = sportOf(e)
      counts.set(s, (counts.get(s) ?? 0) + 1)
    }
    const rank = (name: string) => {
      const i = LEAD_SPORTS.indexOf(name)
      return i < 0 ? LEAD_SPORTS.length : i
    }
    return [...counts.entries()]
      .map(([name, count]) => ({ name, count }))
      .sort(
        (a, b) =>
          Number(a.name === OTHER) - Number(b.name === OTHER) ||
          rank(a.name) - rank(b.name) ||
          b.count - a.count,
      )
  }, [upcoming, sportOf])

  // A picked sport or league with no games left falls back to all.
  const pickedSport = sports.some((s) => s.name === sport) ? sport : null

  // League chips under Football: top leagues in order, then the rest by games.
  const leagues = useMemo(() => {
    if (pickedSport !== FOOTBALL) return []
    const counts = new Map<string, number>()
    for (const e of upcoming) {
      if (sportOf(e) !== FOOTBALL) continue
      const name = leagueOf(e)
      counts.set(name, (counts.get(name) ?? 0) + 1)
    }
    const top = topLeagues
      .filter((l) => counts.has(l.name))
      .map((l) => ({ name: l.name, count: counts.get(l.name)! }))
    const rest = [...counts.entries()]
      .filter(([name]) => name !== OTHER && !top.some((t) => t.name === name))
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count)
    return [...top, ...rest]
  }, [pickedSport, upcoming, sportOf, topLeagues])
  const pickedLeague = leagues.some((l) => l.name === league) ? league : null

  const shown = useMemo(() => {
    const leagueRank = (e: UiEvent) => {
      const top = e.markets.map((m) => topLeagueOf(m)).find(Boolean)
      const i = top ? topLeagues.indexOf(top) : -1
      return i < 0 ? topLeagues.length : i
    }
    return upcoming
      .filter(
        (e) =>
          (!pickedSport || sportOf(e) === pickedSport) &&
          (!pickedLeague || leagueOf(e) === pickedLeague),
      )
      .sort(
        (a, b) =>
          startOfDay(kickoffOf(a)) - startOfDay(kickoffOf(b)) ||
          leagueRank(a) - leagueRank(b) ||
          kickoffOf(a) - kickoffOf(b),
      )
      .slice(0, UPCOMING_COUNT)
  }, [upcoming, pickedSport, pickedLeague, sportOf, topLeagues])

  const loading = sportsFeed.isLoading && topLeaguesFeed.isLoading
  if (!loading && upcoming.length === 0) return null

  const seeAll = pickedLeague
    ? `/category/sports?sport=${encodeURIComponent(FOOTBALL)}&league=${encodeURIComponent(pickedLeague)}`
    : '/category/sports'

  return (
    <section className='flex flex-col gap-3' aria-labelledby='upcoming-heading'>
      <div className='flex items-center justify-between'>
        <h2 id='upcoming-heading' className='text-sm font-semibold text-black uppercase'>
          Upcoming
        </h2>
        <Link to={seeAll} className='text-xs font-semibold text-neutral-10 hover:text-black'>
          See all
        </Link>
      </div>

      {sports.length > 1 && (
        <div className='hide-scroll-bar flex items-center gap-2 overflow-x-auto'>
          <Chip
            label='All'
            active={!pickedSport}
            onClick={() => {
              setSport(null)
              setLeague(null)
            }}
          />
          {sports.map((s) => (
            <Chip
              key={s.name}
              label={`${s.name} ${s.count}`}
              active={pickedSport === s.name}
              onClick={() => {
                setSport(s.name)
                setLeague(null)
              }}
            />
          ))}
        </div>
      )}

      {leagues.length > 1 && (
        <div className='hide-scroll-bar flex items-center gap-2 overflow-x-auto'>
          <Chip label='All leagues' active={!pickedLeague} onClick={() => setLeague(null)} />
          {leagues.map((l) => (
            <Chip
              key={l.name}
              label={`${l.name} ${l.count}`}
              active={pickedLeague === l.name}
              onClick={() => setLeague(l.name)}
            />
          ))}
        </div>
      )}

      <div className='hide-scroll-bar flex gap-4 overflow-x-auto pb-1'>
        {loading
          ? Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className='h-48 w-[280px] shrink-0 animate-pulse rounded-lg bg-card' />
            ))
          : shown.map((event) => (
              <div key={event.id} className='w-[280px] shrink-0'>
                <LiveEventCard
                  event={event}
                  live={false}
                  onSelectMarket={onSelectMarket}
                  onSelectOutcome={onSelectOutcome}
                />
              </div>
            ))}
      </div>
    </section>
  )
}

export default UpcomingSports
