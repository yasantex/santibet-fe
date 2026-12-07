import { timeBucketOf } from './timeBuckets'

export type MarketLeague = { slug: string; name: string }

export type TopLeague = {
  name: string
  slug: string
  /** Other names the feed uses for it. */
  aliases?: string[]
}

const CHAMPIONS_LEAGUE: TopLeague = {
  name: 'Champions League',
  slug: 'ucl',
  aliases: ['UEFA Champions League'],
}

/** Football's most followed competitions, in the order they're listed. */
export const TOP_LEAGUES: TopLeague[] = [
  { name: 'Premier League', slug: 'premier-league' },
  { name: 'La Liga', slug: 'la-liga' },
  { name: 'Serie A', slug: 'serie-a' },
  { name: 'Bundesliga', slug: 'bundesliga' },
  { name: 'Ligue 1', slug: 'ligue-1' },
  CHAMPIONS_LEAGUE,
  { name: 'Europa League', slug: 'uel', aliases: ['UEFA Europa League'] },
  {
    name: 'Conference League',
    slug: 'europa-conference-league',
    aliases: ['UEFA Europa Conference League', 'UEFA Conference League'],
  },
]

export const topLeagueOf = (market: { league?: MarketLeague | null }) =>
  TOP_LEAGUES.find((l) => l.slug === market.league?.slug)

export const topLeagueByName = (name?: string | null) =>
  TOP_LEAGUES.find((l) => !!name && [l.name, ...(l.aliases ?? [])].includes(name))

type Kickoff = { league?: MarketLeague | null; closeTime?: string | null; live?: boolean }

/** A Champions League game that is live or kicks off in the next seven days. */
export const isChampionsLeagueWeek = (market: Kickoff) =>
  topLeagueOf(market) === CHAMPIONS_LEAGUE && timeBucketOf(market, true) !== 'later'

/** Top leagues in order; the Champions League leads in a week it's played. */
export const orderedTopLeagues = (markets: Kickoff[]) =>
  markets.some(isChampionsLeagueWeek)
    ? [CHAMPIONS_LEAGUE, ...TOP_LEAGUES.filter((l) => l !== CHAMPIONS_LEAGUE)]
    : TOP_LEAGUES

/** "egypt premier league" / "israel-premier-league" → "Egypt Premier League". */
const titleCase = (s: string) =>
  s.replace(/-/g, ' ').replace(/(^|\s)\p{Ll}/gu, (c) => c.toUpperCase())

/**
 * The league a market is listed under. Top leagues have one name however the
 * feed spells them, and another country's "Premier League" keeps its country.
 */
export const leagueName = (market: {
  league?: MarketLeague | null
  seriesKey?: string | null
  subtitle?: string | null
}): string => {
  const top = topLeagueOf(market)
  if (top) return top.name
  // API-Sports carries the league as the subtitle; Polymarket doesn't.
  const name =
    (market.seriesKey?.startsWith('apisports:') ? market.subtitle?.trim() : '') ||
    market.league?.name ||
    ''
  return market.league && topLeagueByName(name)
    ? titleCase(market.league.slug)
    : /\p{Lu}/u.test(name)
      ? name
      : titleCase(name)
}
