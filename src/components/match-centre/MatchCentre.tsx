import { useEffect, useRef, useState } from 'react'
import { useMatchCentre } from '../../data_layer/matchCentre'
import { showSuccessToast } from '../../utils/toastUtils'
import type { MatchCentre as MatchData } from '../../types/matchCentre.types'
import CommentaryFeed from './CommentaryFeed'
import TrackerPitch from './TrackerPitch'
import LineupsPanel from './LineupsPanel'
import MatchHeader from './MatchHeader'
import MatchTimeline from './MatchTimeline'
import MomentumChart from './MomentumChart'
import MyBetsOnMatch from './MyBetsOnMatch'
import PreMatchPanel from './PreMatchPanel'
import StatsPanel from './StatsPanel'
import { eventText, isGoal, minuteLabel, shortTeam } from './matchText'
import { useMatchClock } from './useMatchClock'

type Tab = 'tracker' | 'stats' | 'lineups' | 'feed' | 'facts'

// Whether the customer has hidden the tracker (tabs and pitch), remembered on
// this device for every match, separately per kind of page: event pages show
// it by default, market pages (where people bet) hide it by default.
type TrackerPlace = 'event' | 'market'
const hiddenKey = (place: TrackerPlace) => `santibet.matchTrackerHidden.${place}`
const readHidden = (place: TrackerPlace, fallback: boolean) => {
  try {
    const v = localStorage.getItem(hiddenKey(place))
    return v == null ? fallback : v === '1'
  } catch {
    return fallback
  }
}
const writeHidden = (place: TrackerPlace, hidden: boolean) => {
  try {
    localStorage.setItem(hiddenKey(place), hidden ? '1' : '0')
  } catch {
    /* storage blocked: the choice lasts until the page reloads */
  }
}

const TABS: { id: Tab; label: string }[] = [
  { id: 'tracker', label: 'Tracker' },
  { id: 'stats', label: 'Stats' },
  { id: 'lineups', label: 'Lineups' },
  { id: 'feed', label: 'Commentary' },
  { id: 'facts', label: 'Facts' },
]

/**
 * Toasts each new goal (not the ones already in when the page opened) and
 * flashes the score for a few seconds.
 */
function useGoalAlerts(match: MatchData | undefined, enabled: boolean): boolean {
  const seen = useRef<Set<string> | null>(null)
  const [flash, setFlash] = useState(false)
  useEffect(() => {
    if (!match) return
    const goals = match.events.filter(isGoal)
    if (seen.current === null) {
      seen.current = new Set(goals.map((g) => g.id))
      return
    }
    const fresh = goals.filter((g) => !seen.current!.has(g.id))
    fresh.forEach((g) => seen.current!.add(g.id))
    if (!fresh.length) return
    setFlash(true)
    if (enabled) {
      const g = fresh[fresh.length - 1]!
      showSuccessToast(
        `⚽ ${eventText(match, g).title} ${minuteLabel(g)} — ${shortTeam(match.home.name)} ${match.home.goals ?? 0}–${match.away.goals ?? 0} ${shortTeam(match.away.name)}`,
      )
    }
  }, [match, enabled])
  useEffect(() => {
    if (!flash) return
    const timer = setTimeout(() => setFlash(false), 4_000)
    return () => clearTimeout(timer)
  }, [flash])
  return flash
}

/**
 * The live match tracker for a football event: scoreboard with a running
 * clock, the 0–90′ event strip, then tabs for the pitch card and momentum,
 * statistics, lineups, commentary and pre-match facts. `compact` is the slim
 * version that opens inside a bet card. Renders nothing when the event has no
 * live data behind it. With `collapsible`, a Hide / Show switch folds away the
 * tabs and pitch and keeps just the scoreboard; `place` picks the default
 * (event: shown, market: hidden) and where the choice is remembered.
 */
const MatchCentre = ({
  eventId,
  compact = false,
  showMyBets = !compact,
  goalAlerts = !compact,
  collapsible = true,
  place = 'event',
}: {
  eventId: string
  compact?: boolean
  showMyBets?: boolean
  goalAlerts?: boolean
  collapsible?: boolean
  place?: TrackerPlace
}) => {
  const { data: match, isLoading, dataUpdatedAt } = useMatchCentre(eventId)
  const clock = useMatchClock(match, dataUpdatedAt)
  const flash = useGoalAlerts(match, goalAlerts)
  const [tab, setTab] = useState<Tab>('tracker')
  const [hiddenPref, setHiddenPref] = useState(() => readHidden(place, place === 'market'))
  const hidden = collapsible && hiddenPref
  const toggleHidden = () => {
    writeHidden(place, !hiddenPref)
    setHiddenPref(!hiddenPref)
  }

  if (isLoading) {
    return (
      <div
        className={`flex w-full flex-col overflow-hidden rounded-xl border border-border ${compact ? 'h-40' : 'h-72'}`}
        aria-busy='true'
      >
        <div className='flex h-20 animate-pulse items-center justify-center bg-[#14181b] text-xs text-[#9ba19e]'>
          Loading match tracker…
        </div>
        <div className='flex-1 animate-pulse bg-[#2f8f3a]/40' />
      </div>
    )
  }
  if (!match) return null

  const tabs = compact ? TABS.filter((t) => t.id !== 'facts') : TABS
  return (
    <section className='flex w-full flex-col gap-3' aria-label='Live match tracker'>
      <div className='overflow-hidden rounded-xl border border-border'>
        <MatchHeader match={match} clock={clock} compact={compact} goalFlash={flash} />
        {match.status !== 'scheduled' && <MatchTimeline match={match} />}
        {hidden ? (
          <div className='flex items-center justify-between gap-3 bg-card px-3 py-2 text-xs'>
            <span className='text-neutral-10'>Match tracker hidden</span>
            <button
              type='button'
              onClick={toggleHidden}
              className='font-semibold text-black hover:underline'
            >
              Show tracker
            </button>
          </div>
        ) : (
          <>
            <nav className='flex items-stretch overflow-x-auto border-b border-border bg-card'>
              {tabs.map((t) => (
                <button
                  key={t.id}
                  type='button'
                  onClick={() => setTab(t.id)}
                  className={`shrink-0 grow px-3 py-2 text-xs font-semibold transition-colors ${
                    tab === t.id ? 'border-b-2 border-[#2fbf71] text-black' : 'text-neutral-10 hover:text-black'
                  }`}
                >
                  {t.label}
                </button>
              ))}
              {collapsible && (
                <button
                  type='button'
                  onClick={toggleHidden}
                  className='shrink-0 px-3 py-2 text-xs font-semibold text-neutral-10 hover:text-black'
                >
                  Hide
                </button>
              )}
            </nav>
            <div className={`bg-background ${tab === 'tracker' ? '' : 'p-3'} ${compact ? 'max-h-[420px] overflow-y-auto' : ''}`}>
              {tab === 'tracker' && (
                <div className='flex flex-col'>
                  <TrackerPitch match={match} />
                  <div className='p-3'>
                    <MomentumChart match={match} />
                  </div>
                </div>
              )}
              {tab === 'stats' && <StatsPanel match={match} />}
              {tab === 'lineups' && <LineupsPanel match={match} />}
              {tab === 'feed' && <CommentaryFeed match={match} />}
              {tab === 'facts' && <PreMatchPanel match={match} />}
            </div>
          </>
        )}
      </div>
      {showMyBets && <MyBetsOnMatch eventId={eventId} live={match.status === 'live'} />}
    </section>
  )
}

export default MatchCentre
