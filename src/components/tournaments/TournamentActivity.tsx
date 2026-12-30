import { useState } from 'react'
import { Tabs } from '../globals/Tabs'
import { Button } from '../globals/Button'
import QuestionCard from './QuestionCard'
import TournamentLeaderboard from './TournamentLeaderboard'
import { PrizesCard, RulesCard } from './TournamentInfo'
import {
  CREDIT_REASON_LABELS,
  formatCredits,
  signedCredits,
  useTournamentCredits,
  useTournamentPicks,
  useTournamentQuestions,
} from '../../data_layer/tournaments'
import type {
  PickStatus,
  QuestionTab,
  TournamentDetail,
  TournamentQuestion,
} from '../../types/tournament.types'
import { formatDate } from '../../utils/functions'

type Section = 'questions' | 'leaderboard' | 'prizes' | 'picks' | 'credits'

const QUESTION_TABS: { id: QuestionTab; label: string; empty: string }[] = [
  { id: 'open', label: 'Open', empty: 'No questions right now, check back soon.' },
  { id: 'locked', label: 'Waiting for result', empty: 'Nothing waiting for a result.' },
  { id: 'settled', label: 'Results', empty: 'No results yet.' },
]

const Skeleton = ({ rows = 3, h = 'h-40' }: { rows?: number; h?: string }) => (
  <div className='flex flex-col gap-3'>
    {Array.from({ length: rows }).map((_, i) => (
      <div key={i} className={`${h} animate-pulse rounded-2xl bg-hover`} />
    ))}
  </div>
)

const Empty = ({ text }: { text: string }) => (
  <p className='rounded-2xl border border-dashed border-border px-4 py-10 text-center text-sm text-neutral-10'>
    {text}
  </p>
)

const Questions = ({
  t,
  onJoinNeeded,
}: {
  t: TournamentDetail
  onJoinNeeded: () => void
}) => {
  const [tab, setTab] = useState<QuestionTab>('open')
  // Category filter: Open tab only.
  const [categoryId, setCategoryId] = useState<string | null>(null)
  const ended = t.status === 'STOPPED'
  const filter = tab === 'open' && !ended ? categoryId : null
  const {
    questions,
    total,
    categories,
    isLoading,
    isError,
    refetch,
    hasNextPage,
    isFetchingNextPage,
    fetchNextPage,
  } = useTournamentQuestions(t.slug, tab, filter)
  const current = QUESTION_TABS.find((x) => x.id === tab)!
  // "Other" (id null) can't be filtered, so it isn't a chip.
  const chips = tab === 'open' && !ended ? categories.filter((c) => c.id != null) : []

  // Matches being played, which the API lists first, get their own section.
  const live = tab === 'open' ? questions.filter((q) => q.inPlay) : []
  const rest = live.length ? questions.filter((q) => !q.inPlay) : questions
  const grid = (list: TournamentQuestion[]) => (
    <div className='grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3'>
      {list.map((q) => (
        <QuestionCard
          // A question's id changes after the first pick on its market; marketId doesn't.
          key={q.marketId || q.id}
          q={q}
          slug={t.slug}
          joined={t.me.joined}
          balance={t.me.balance ?? 0}
          maxStake={t.rules.maxStake}
          maxPayoutMultiple={t.rules.maxPayoutMultiple}
          onJoinNeeded={onJoinNeeded}
        />
      ))}
    </div>
  )

  const emptyText =
    tab === 'open' && ended
      ? 'This tournament has ended.'
      : tab === 'open' && filter
        ? 'No questions in this category right now.'
        : current.empty

  return (
    <div className='flex flex-col gap-4'>
      <div className='-mx-1 overflow-x-auto px-1'>
        <Tabs
          tabs={QUESTION_TABS}
          activeTab={tab}
          onChange={(id) => setTab(id as QuestionTab)}
          className='whitespace-nowrap'
        />
      </div>
      {/* Kept while a filter is on, even if its category has gone, so "All" is always there to go back. */}
      {(chips.length > 0 || (tab === 'open' && !!filter)) && (
        <div className='-mx-1 flex gap-2 overflow-x-auto px-1 pb-1'>
          {[{ id: null, name: 'All' }, ...chips].map((c) => (
            <button
              key={c.id ?? 'all'}
              type='button'
              aria-pressed={filter === c.id}
              onClick={() => setCategoryId(c.id)}
              className={`shrink-0 cursor-pointer rounded-full border px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                filter === c.id
                  ? 'border-black bg-text-black text-white dark:text-neutral-10'
                  : 'border-border text-black'
              }`}
            >
              {c.name}
              {'count' in c && <span className='ml-1 opacity-60 tabular-nums'>{c.count}</span>}
            </button>
          ))}
        </div>
      )}
      {isLoading ? (
        <Skeleton />
      ) : isError ? (
        <button
          type='button'
          onClick={() => void refetch()}
          className='py-10 text-sm font-semibold text-neutral-10 underline'
        >
          Couldn’t load questions. Try again
        </button>
      ) : !questions.length ? (
        <Empty text={emptyText} />
      ) : (
        <>
          {live.length > 0 && (
            <section className='flex flex-col gap-3' aria-labelledby='live-questions'>
              <h2 id='live-questions' className='text-sm font-semibold text-black uppercase'>
                Live
              </h2>
              {grid(live)}
            </section>
          )}
          {live.length > 0 && rest.length > 0 && (
            <h2 className='text-sm font-semibold text-black uppercase'>More questions</h2>
          )}
          {rest.length > 0 && grid(rest)}
        </>
      )}
      {/* More on a tap, not on scroll: a long tournament would otherwise be
          an endless list, with the footer always out of reach. */}
      {hasNextPage && !isLoading && !isError && (
        <div className='flex flex-col items-center gap-2'>
          <span className='text-xs text-neutral-10 tabular-nums'>
            Showing {questions.length.toLocaleString('en-NG')} of{' '}
            {Math.max(total, questions.length).toLocaleString('en-NG')}
          </span>
          <Button
            type='button'
            variation='plain'
            size='medium'
            className='w-fit!'
            text={isFetchingNextPage ? 'Loading…' : 'Show more questions'}
            loading={isFetchingNextPage}
            disabled={isFetchingNextPage}
            onClick={() => void fetchNextPage()}
          />
        </div>
      )}
    </div>
  )
}

const PICK_STATUS: Record<PickStatus, { label: string; className: string }> = {
  OPEN: { label: 'Open', className: 'bg-hover text-black' },
  WON: { label: 'Won', className: 'bg-success-bg text-success' },
  LOST: { label: 'Lost', className: 'bg-error-bg text-error' },
  VOID: { label: 'Refunded', className: 'bg-hover text-neutral-10' },
}

const MyPicks = ({ slug }: { slug: string }) => {
  const { data, isLoading } = useTournamentPicks(slug)
  if (isLoading) return <Skeleton rows={4} h='h-16' />
  if (!data?.length) return <Empty text='No picks yet. Make your first one on an open question.' />
  return (
    <div className='flex flex-col divide-y divide-border rounded-2xl border border-border bg-white'>
      {data.map((p) => {
        const s = PICK_STATUS[p.status] ?? PICK_STATUS.OPEN
        return (
          <div key={p.id} className='flex items-center justify-between gap-3 px-4 py-3'>
            <div className='flex min-w-0 flex-col gap-0.5'>
              <span className='truncate text-sm font-semibold text-black'>{p.questionTitle}</span>
              <span className='text-xs text-neutral-10'>
                {p.outcomeLabel} · {formatCredits(p.stake)}
                {p.status === 'OPEN' && ` · returns ${formatCredits(p.potentialPayout)}`}
              </span>
            </div>
            <div className='flex shrink-0 flex-col items-end gap-1'>
              <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${s.className}`}>
                {s.label}
              </span>
              {p.status === 'WON' && (
                <span className='text-xs font-bold text-success'>
                  +{(p.payout ?? 0).toLocaleString('en-NG')}
                </span>
              )}
            </div>
          </div>
        )
      })}
    </div>
  )
}

const Credits = ({ slug }: { slug: string }) => {
  const { data, isLoading } = useTournamentCredits(slug)
  if (isLoading) return <Skeleton rows={4} h='h-14' />
  if (!data?.length) return <Empty text='No credit activity yet.' />
  return (
    <div className='flex flex-col divide-y divide-border rounded-2xl border border-border bg-white'>
      {data.map((c) => (
        <div key={c.id} className='flex items-center justify-between gap-3 px-4 py-3'>
          <div className='flex min-w-0 flex-col gap-0.5'>
            <span className='text-sm font-semibold text-black'>
              {CREDIT_REASON_LABELS[c.reason] ?? c.reason}
            </span>
            <span className='truncate text-xs text-neutral-10'>
              {formatDate(c.createdAt)}
              {c.reason === 'ADMIN_ADJUST' && c.note ? ` · ${c.note}` : ''}
            </span>
          </div>
          <div className='flex shrink-0 flex-col items-end'>
            <span
              className={`text-sm font-bold tabular-nums ${
                c.delta > 0 ? 'text-success' : c.delta < 0 ? 'text-black' : 'text-neutral-10'
              }`}
            >
              {signedCredits(c.delta)}
            </span>
            {c.balanceAfter != null && (
              <span className='text-[11px] text-neutral-10'>
                Balance {c.balanceAfter.toLocaleString('en-NG')}
              </span>
            )}
          </div>
        </div>
      ))}
    </div>
  )
}

/** Questions · Leaderboard · Prizes & rules · My picks · Credits. Picks and
 *  credits need a joined player. */
const TournamentActivity = ({
  t,
  onJoinNeeded,
}: {
  t: TournamentDetail
  onJoinNeeded: () => void
}) => {
  const [section, setSection] = useState<Section>('questions')
  const sections = [
    { id: 'questions', label: 'Questions' },
    { id: 'leaderboard', label: 'Leaderboard' },
    { id: 'prizes', label: t.prizes.length ? 'Prizes & rules' : 'How it works' },
    ...(t.me.joined
      ? [
          { id: 'picks', label: 'My picks' },
          { id: 'credits', label: 'Credits' },
        ]
      : []),
  ]
  // My picks and Credits need a joined player; the other tabs don't.
  const active = t.me.joined || !['picks', 'credits'].includes(section) ? section : 'questions'
  return (
    <section className='flex min-w-0 flex-col gap-4'>
      <div className='hide-scroll-bar flex gap-5 overflow-x-auto border-b border-border'>
        {sections.map((s) => (
          <button
            key={s.id}
            type='button'
            onClick={() => setSection(s.id as Section)}
            className={`-mb-px shrink-0 cursor-pointer border-b-2 pb-2.5 text-sm font-bold whitespace-nowrap transition-colors focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 ${
              active === s.id
                ? 'border-black text-black'
                : 'border-transparent text-neutral-10 hover:text-black'
            }`}
          >
            {s.label}
          </button>
        ))}
      </div>
      {active === 'questions' && <Questions t={t} onJoinNeeded={onJoinNeeded} />}
      {active === 'leaderboard' && <TournamentLeaderboard slug={t.slug} />}
      {active === 'prizes' && (
        // Side by side, sharing the full width; with no prizes (PrizesCard
        // renders nothing) the rules take the whole row.
        <div className='flex flex-col gap-6 md:flex-row md:items-start *:min-w-0 *:flex-1'>
          <PrizesCard t={t} />
          <RulesCard t={t} />
        </div>
      )}
      {active === 'picks' && <MyPicks slug={t.slug} />}
      {active === 'credits' && <Credits slug={t.slug} />}
    </section>
  )
}

export default TournamentActivity
