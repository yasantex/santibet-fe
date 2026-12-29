import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { HugeiconsIcon } from '@hugeicons/react'
import { ArrowRight01Icon } from '@hugeicons/core-free-icons'
import MatchLinesModal from './MatchLinesModal'
import { LiveBadge } from './LiveBits'
import { useOddsFormat } from '../../hooks/useOddsFormat'
import { useComboSlip } from '../../hooks/useComboSlip'
import {
  CARD_HOVER,
  findTeam,
  outcomeTone,
  TONE_STYLES,
} from '../../utils/marketDisplay'
import TeamLogo from './TeamLogo'
import { OpponentBadges } from '../bets/BetKindBadge'
import {
  buildSportsMatches,
  championsLeagueWeek,
  groupMatchesByDay,
  hasKickoff,
  MATCH_COLUMN_LABELS,
  matchColumns,
  type MatchColumn,
  type MatchPick,
  type SportsMatch,
} from '../../utils/sportsMatches'
import type { UiMarket, UiOutcome } from '../../types/market.types'

type Handler = (market: UiMarket, outcome: UiOutcome) => void

// Teams | one fixed-width column per market type.
const gridFor = (cols: number) =>
  ({
    1: 'md:grid-cols-[minmax(0,1fr)_9.5rem]',
    2: 'md:grid-cols-[minmax(0,1fr)_9.5rem_9.5rem]',
    3: 'md:grid-cols-[minmax(0,1fr)_9.5rem_9.5rem_9.5rem]',
  })[cols] ?? 'md:grid-cols-[minmax(0,1fr)_9.5rem]'

const PickButton = ({
  pick,
  tone,
  onPick,
}: {
  pick: MatchPick
  /** Moneyline picks are tinted by side; lines stay neutral. */
  tone?: keyof typeof TONE_STYLES
  onPick: Handler
}) => {
  const { priceLabel } = useOddsFormat()
  const combo = useComboSlip()
  const active = combo.selectedOutcomeIdForMarket(pick.market.id) === pick.outcome.id
  return (
    <button
      type='button'
      onClick={() => onPick(pick.market, pick.outcome)}
      title={pick.fullLabel}
      className={`flex min-h-9 min-w-0 flex-1 cursor-pointer items-center gap-1.5 rounded-lg px-2.5 text-xs font-bold ${
        tone
          ? `justify-center ${TONE_STYLES[tone].button}`
          : 'justify-between border border-border bg-white text-black hover:bg-hover'
      } ${active ? 'ring-2 ring-black ring-offset-1' : ''}`}
    >
      <span className='min-w-0 truncate uppercase'>{pick.label}</span>
      <span className='shrink-0'>{priceLabel(pick.market, pick.outcome)}</span>
    </button>
  )
}

const Cell = ({
  column,
  picks,
  onPick,
}: {
  column: MatchColumn
  picks?: MatchPick[]
  onPick: Handler
}) => {
  if (!picks?.length)
    return (
      // Phones show one market at a time, so say it isn't offered; the
      // desktop board just leaves the column blank.
      <div className='flex min-h-9 items-center rounded-lg bg-hover px-3 text-xs text-neutral-10 md:justify-center md:bg-transparent md:px-0'>
        <span className='md:hidden'>No {MATCH_COLUMN_LABELS[column]} for this match</span>
        <span className='hidden md:inline'>-</span>
      </div>
    )
  const outcomes = picks.map((p) => p.outcome)
  return (
    // Two picks stretch to the height of the winner's three.
    <div className='flex gap-1.5 md:h-full md:flex-col'>
      {picks.map((pick, i) => (
        <PickButton
          key={pick.outcome.id}
          pick={pick}
          tone={
            column === 'moneyline'
              ? outcomeTone({ outcomes }, pick.outcome.id, i)
              : undefined
          }
          onPick={onPick}
        />
      ))}
    </div>
  )
}

/** Opens every line of the match (other handicaps, Over 1.5/3.5…): the list
 *  only has room for, and only receives, each match's main lines. */
const AllLinesButton = ({ match }: { match: SportsMatch }) => {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button
        type='button'
        onClick={() => setOpen(true)}
        className='ml-auto flex shrink-0 cursor-pointer items-center gap-0.5 rounded-md px-1.5 py-0.5 font-semibold whitespace-nowrap text-black hover:bg-hover'
      >
        All lines
        <HugeiconsIcon icon={ArrowRight01Icon} size={14} />
      </button>
      {open && (
        <MatchLinesModal
          eventId={match.eventId}
          title={match.teams.length >= 2 ? match.teams.join(' vs ') : match.title}
          open={open}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  )
}

const MatchRow = ({
  match,
  columns,
  phoneColumn,
  onPick,
  showDate = false,
}: {
  match: SportsMatch
  columns: MatchColumn[]
  /** The one market type shown on phones (picked above the list). */
  phoneColumn: MatchColumn
  onPick: Handler
  /** For rows that aren't under a date heading. */
  showDate?: boolean
}) => (
  <div className='flex flex-col gap-2 rounded-xl border border-border px-4 py-3 transition-[border-color,box-shadow] duration-200 hover:border-brand-green/60 hover:shadow-[0_4px_16px_-8px_rgba(0,0,0,0.16)]'>
    {/* Meta line: league · kickoff · volume, then "All lines". */}
    <div className='flex min-w-0 items-center gap-2 text-xs text-neutral-10'>
      {match.live && <LiveBadge className='shrink-0' />}
      {/* "Serie A · 1:00 PM": only the league gives way on a narrow screen. */}
      {(match.league || (!match.live && hasKickoff(match))) && (
        <span className='flex min-w-0 items-center gap-1 rounded-md bg-card px-2 py-0.5 font-semibold text-black'>
          {match.league && <span className='min-w-0 truncate'>{match.league}</span>}
          {!match.live && hasKickoff(match) && (
            <span className='shrink-0 whitespace-nowrap'>
              {match.league ? '· ' : ''}
              {showDate ? kickoffDateLabel(match) : kickoffLabel(match)}
            </span>
          )}
        </span>
      )}
      {match.volume && (
        <span className='shrink-0 whitespace-nowrap'>
          {match.volume}
        </span>
      )}
      <AllLinesButton match={match} />
    </div>

    <div className={`grid grid-cols-1 gap-2 md:gap-3 ${gridFor(columns.length)}`}>
      <div className='flex min-w-0 flex-col justify-center gap-2'>
        <Link
          to={`/events/${match.eventId}`}
          className='flex min-w-0 flex-col gap-1.5'
        >
          {(match.teams.length >= 2 ? match.teams : [match.title]).map((team) => (
            <span key={team} className='flex min-w-0 items-center gap-2'>
              <TeamLogo team={findTeam(match.teamInfo, team)} size={20} />
              <span className='truncate text-sm font-semibold text-black hover:underline'>
                {team}
              </span>
            </span>
          ))}
        </Link>
        <OpponentBadges kinds={match.opponents} />
      </div>
      {columns.map((column) => (
        // Phones have room for one column: the market picked above the list.
        <div
          key={column}
          className={column === phoneColumn ? 'contents' : 'hidden md:contents'}
        >
          <Cell column={column} picks={match.cells[column]} onPick={onPick} />
        </div>
      ))}
      {/* A market the desktop board has no column for (it shows three). */}
      {!columns.includes(phoneColumn) && (
        <div className='md:hidden'>
          <Cell column={phoneColumn} picks={match.cells[phoneColumn]} onPick={onPick} />
        </div>
      )}
    </div>
  </div>
)

const kickoffLabel = (match: SportsMatch) =>
  new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' }).format(
    match.kickoff,
  )

/** "Today · 3:00 PM", "Tomorrow · 8:30 PM", "Sat, Nov 7 · 5:00 PM". */
const kickoffDateLabel = (match: SportsMatch) => {
  const d = new Date(match.kickoff)
  const today = new Date()
  const tomorrow = new Date(today)
  tomorrow.setDate(today.getDate() + 1)
  const day =
    d.toDateString() === today.toDateString()
      ? 'Today'
      : d.toDateString() === tomorrow.toDateString()
        ? 'Tomorrow'
        : new Intl.DateTimeFormat('en-US', {
            weekday: 'short',
            month: 'short',
            day: 'numeric',
          }).format(d)
  return `${day} · ${kickoffLabel(match)}`
}

/**
 * One match as a card, for a match with nothing to put in the board's columns
 * (only props). Teams with crests, then the main market's picks.
 */
const MatchCard = ({ match, onPick }: { match: SportsMatch; onPick: Handler }) => {
  const { priceLabel } = useOddsFormat()
  const combo = useComboSlip()
  const picks = match.cells.moneyline ?? match.fallback ?? []
  const pickMarket = picks[0]?.market
  // A prop's question ("Will … score 30+?") isn't the match title; say it.
  const question =
    pickMarket && pickMarket.title.trim().toLowerCase() !== match.title.toLowerCase()
      ? pickMarket.title
      : null
  const href = `/events/${match.eventId}`

  return (
    <div className={`flex h-full flex-col gap-3 rounded-lg border border-border bg-card p-4 ${CARD_HOVER}`}>
      <div className='flex items-center justify-between gap-3 text-xs text-neutral-10'>
        <div className='flex min-w-0 items-center gap-2'>
          {match.live ? (
            <LiveBadge className='shrink-0' />
          ) : hasKickoff(match) ? (
            <span className='shrink-0 whitespace-nowrap rounded-md bg-hover px-2 py-0.5 font-semibold text-black'>
              {kickoffDateLabel(match)}
            </span>
          ) : null}
          {match.league && (
            <span className='min-w-0 truncate'>{match.league}</span>
          )}
        </div>
        {match.volume && (
          <span className='shrink-0 whitespace-nowrap'>
            {match.volume}
          </span>
        )}
      </div>

      <Link to={href} className='group flex min-w-0 flex-col gap-2'>
        {(match.teams.length >= 2 ? match.teams : [match.title]).map((team) => (
          <span key={team} className='flex min-w-0 items-center gap-2'>
            <TeamLogo team={findTeam(match.teamInfo, team)} size={22} />
            <span className='truncate text-base font-bold text-black group-hover:underline'>
              {team}
            </span>
          </span>
        ))}
      </Link>
      <OpponentBadges kinds={match.opponents} />

      <div className='mt-auto flex flex-col gap-1.5'>
        {question && (
          <span className='line-clamp-1 text-xs font-semibold text-neutral-10'>
            {question}
          </span>
        )}
        {picks.length > 0 && (
          <div className='flex items-stretch gap-1.5'>
            {picks.map((pick, i) => {
              const tone = outcomeTone(
                { outcomes: picks.map((p) => p.outcome) },
                pick.outcome.id,
                i,
              )
              const active =
                combo.selectedOutcomeIdForMarket(pick.market.id) === pick.outcome.id
              return (
                <button
                  key={pick.outcome.id}
                  type='button'
                  title={pick.fullLabel}
                  onClick={() => onPick(pick.market, pick.outcome)}
                  className={`flex min-w-0 flex-1 cursor-pointer items-center justify-center gap-1 rounded-lg px-1 py-2 text-xs font-bold ${TONE_STYLES[tone].button} ${
                    active ? 'ring-2 ring-black ring-offset-1' : ''
                  }`}
                >
                  <TeamLogo
                    team={findTeam(pick.market.teams, pick.fullLabel ?? pick.label)}
                    size={14}
                  />
                  <span className='min-w-0 truncate uppercase'>{pick.label}</span>
                  <span className='shrink-0'>{priceLabel(pick.market, pick.outcome)}</span>
                </button>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}

/** Polymarket-style sports board: matches by day, one row each with a column
 *  per market type. Matches made only of props show as cards. */
const SportsMatchList = ({
  markets,
  onPick,
  leadChampionsLeague = false,
}: {
  markets: UiMarket[]
  onPick: Handler
  /** Put this week's Champions League games first, in their own section. */
  leadChampionsLeague?: boolean
}) => {
  const matches = useMemo(() => buildSportsMatches(markets), [markets])
  const columns = useMemo(() => matchColumns(matches), [matches])
  // Phones show one market type at a time, chosen from every type on offer.
  const phoneColumns = useMemo(() => matchColumns(matches, 4), [matches])
  const [picked, setPicked] = useState<MatchColumn>('moneyline')
  const phoneColumn = phoneColumns.includes(picked)
    ? picked
    : (phoneColumns[0] ?? 'moneyline')
  const days = useMemo(() => {
    const lead = leadChampionsLeague ? championsLeagueWeek(matches) : []
    const rest = groupMatchesByDay(matches.filter((m) => !lead.includes(m)))
    return lead.length
      ? [{ label: lead[0].league, matches: lead, dated: true }, ...rest]
      : rest
  }, [matches, leadChampionsLeague])

  if (!columns.length) {
    // Cards: one dense grid (dates go on each card), live games first.
    const ordered = days.flatMap((d) => d.matches)
    const live = ordered.filter((m) => m.live)
    const rest = ordered.filter((m) => !m.live)
    const sections = [
      { label: 'Live now', matches: live },
      { label: live.length ? 'Upcoming' : '', matches: rest },
    ].filter((s) => s.matches.length)
    return (
      <div className='flex w-full flex-col gap-5'>
        {sections.map((section) => (
          <section key={section.label || 'all'} className='flex flex-col gap-3'>
            {section.label && (
              <h2 className='text-base font-bold text-black md:text-lg'>
                {section.label}
              </h2>
            )}
            <div className='grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3'>
              {section.matches.map((match) => (
                <MatchCard key={match.key} match={match} onPick={onPick} />
              ))}
            </div>
          </section>
        ))}
      </div>
    )
  }

  // A match goes on the board only if it has a pick in a shown column; one
  // made only of props ("Goal between 15'–30'?") would be a row of "—", so
  // it shows as a card under that day's rows instead.
  const onBoard = (m: SportsMatch) => columns.some((c) => m.cells[c]?.length)
  const split = days.map((day) => ({
    label: day.label,
    dated: 'dated' in day,
    rows: day.matches.filter(onBoard),
    cards: day.matches.filter((m) => !onBoard(m)),
  }))
  // Column headings once, above the first day that has rows.
  const headingDay = split.findIndex((day) => day.rows.length > 0)

  return (
    <div className='flex w-full flex-col gap-5'>
      {phoneColumns.length > 1 && (
        <div className='-mb-1 flex gap-2 overflow-x-auto pb-1 md:hidden'>
          {phoneColumns.map((c) => (
            <button
              key={c}
              type='button'
              onClick={() => setPicked(c)}
              className={`shrink-0 cursor-pointer rounded-full border px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                c === phoneColumn
                  ? 'border-black bg-text-black text-white dark:text-neutral-10'
                  : 'border-border text-black'
              }`}
            >
              {MATCH_COLUMN_LABELS[c]}
            </button>
          ))}
        </div>
      )}
      {split.map((day, d) => (
        <section key={day.label} className='flex flex-col gap-2'>
          <div className={`grid grid-cols-1 items-end gap-3 px-4 ${gridFor(columns.length)}`}>
            <h2 className='text-base font-bold text-black md:text-lg'>
              {day.label}
            </h2>
            {d === headingDay &&
              columns.map((c) => (
                <span
                  key={c}
                  className='hidden text-center text-xs font-semibold tracking-wide text-neutral-10 uppercase md:block'
                >
                  {MATCH_COLUMN_LABELS[c]}
                </span>
              ))}
          </div>
          {day.rows.map((match) => (
            <MatchRow
              key={match.key}
              match={match}
              columns={columns}
              phoneColumn={phoneColumn}
              onPick={onPick}
              showDate={day.dated}
            />
          ))}
          {day.cards.length > 0 && (
            <div
              className={`grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3 ${
                day.rows.length ? 'pt-2' : ''
              }`}
            >
              {day.cards.map((match) => (
                <MatchCard key={match.key} match={match} onPick={onPick} />
              ))}
            </div>
          )}
        </section>
      ))}
    </div>
  )
}

export default SportsMatchList
