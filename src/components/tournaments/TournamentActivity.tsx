import { useState } from 'react'
import { Tabs } from '../globals/Tabs'
import QuestionCard from './QuestionCard'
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
} from '../../types/tournament.types'
import { formatDate } from '../../utils/functions'

type Section = 'questions' | 'picks' | 'credits'

const QUESTION_TABS: { id: QuestionTab; label: string; empty: string }[] = [
  { id: 'open', label: 'Open', empty: 'No open questions right now. New ones drop soon.' },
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
  const { data, isLoading, isError, refetch } = useTournamentQuestions(t.slug, tab)
  const current = QUESTION_TABS.find((x) => x.id === tab)!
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
      ) : !data?.length ? (
        <Empty text={current.empty} />
      ) : (
        <div className='grid grid-cols-1 gap-3 xl:grid-cols-2'>
          {data.map((q) => (
            <QuestionCard
              key={q.id}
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

/** Questions · My picks · Credits. Picks and credits need a joined player. */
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
    ...(t.me.joined
      ? [
          { id: 'picks', label: 'My picks' },
          { id: 'credits', label: 'Credits' },
        ]
      : []),
  ]
  const active = t.me.joined ? section : 'questions'
  return (
    <section className='flex min-w-0 flex-col gap-4'>
      <div className='flex gap-5 border-b border-border'>
        {sections.map((s) => (
          <button
            key={s.id}
            type='button'
            onClick={() => setSection(s.id as Section)}
            className={`-mb-px cursor-pointer border-b-2 pb-2.5 text-sm font-bold transition-colors ${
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
      {active === 'picks' && <MyPicks slug={t.slug} />}
      {active === 'credits' && <Credits slug={t.slug} />}
    </section>
  )
}

export default TournamentActivity
