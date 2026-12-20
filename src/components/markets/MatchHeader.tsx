import type { EventTeam, LiveState, UiMarket } from '../../types/market.types'
import { findTeam } from '../../utils/marketDisplay'
import { kickoffOf } from '../../utils/sportsMatches'
import TeamLogo from './TeamLogo'
import { LiveBadge } from './LiveBits'

const Team = ({ team }: { team: EventTeam }) => (
  <div className='flex min-w-0 flex-1 flex-col items-center gap-2 text-center'>
    <TeamLogo team={team} size={56} />
    <span className='line-clamp-2 text-base font-semibold text-black md:text-lg'>
      {team.shortName || team.name}
    </span>
  </div>
)

/** Home side first, whatever order the feed sends. */
const inOrder = (teams: EventTeam[]) => {
  const home = teams.find((t) => t.side === 'home')
  const away = teams.find((t) => t.side === 'away')
  return home && away ? [home, away] : teams.slice(0, 2)
}

/**
 * Head of a sports match page: both crests and names either side of the
 * kickoff time and date, or of the live score and clock once it starts.
 * Renders nothing unless the event has two teams.
 */
const MatchHeader = ({
  teams,
  markets,
  live,
  liveState,
}: {
  teams?: EventTeam[] | null
  markets: UiMarket[]
  live?: boolean
  liveState?: LiveState | null
}) => {
  if (!teams || teams.length < 2) return null
  const [home, away] = inOrder(teams)

  const kickoff = kickoffOf(markets)
  const scoreOf = (team: EventTeam) =>
    liveState?.scores.find((s) => findTeam([team], s.competitor))?.score
  const homeScore = scoreOf(home)
  const awayScore = scoreOf(away)
  const showScore = live && homeScore != null && awayScore != null
  const clock = [liveState?.period, liveState?.clock].filter(Boolean).join(' · ')

  return (
    <div className='flex items-start justify-between gap-3 border-y border-border/60 py-5'>
      <Team team={home} />
      <div className='flex shrink-0 flex-col items-center gap-1 pt-3 text-center'>
        {showScore ? (
          <>
            <span className='text-2xl font-bold text-black tabular-nums md:text-3xl'>
              {homeScore} – {awayScore}
            </span>
            {clock && (
              <span className='text-xs font-semibold text-error uppercase'>{clock}</span>
            )}
            <LiveBadge />
          </>
        ) : live ? (
          <LiveBadge />
        ) : kickoff ? (
          <>
            <span className='text-base font-semibold text-black md:text-lg'>
              {new Date(kickoff).toLocaleTimeString([], {
                hour: 'numeric',
                minute: '2-digit',
              })}
            </span>
            <span className='text-sm text-neutral-10'>
              {new Date(kickoff).toLocaleDateString([], {
                month: 'long',
                day: 'numeric',
              })}
            </span>
          </>
        ) : (
          <span className='text-sm font-semibold text-neutral-10'>vs</span>
        )}
      </div>
      <Team team={away} />
    </div>
  )
}

export default MatchHeader
