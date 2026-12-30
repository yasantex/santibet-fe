import { useState } from 'react'
import { Link } from 'react-router'
import { HugeiconsIcon } from '@hugeicons/react'
import {
  ArrowRight01Icon,
  Cancel01Icon,
  CheckmarkCircle02Icon,
  Clock01Icon,
} from '@hugeicons/core-free-icons'
import { Button } from '../globals/Button'
import { useQueryClient } from '@tanstack/react-query'
import {
  LIVE_PICK_ERRORS,
  LIVE_PICK_WAIT_MS,
  REFRESH_ON_PICK_ERROR,
  TOURNAMENTS_KEY,
  formatCredits,
  pickErrorText,
  pickReturn,
  questionsKey,
  tournamentError,
  usePlacePick,
} from '../../data_layer/tournaments'
import type {
  QuestionOutcome,
  TournamentQuestion,
} from '../../types/tournament.types'
import { showSuccessToast, showWarningToast } from '../../utils/toastUtils'
import { LiveBadge } from '../markets/LiveBits'
import useSecondsLeft from '../../hooks/useSecondsLeft'
import useCountdown from './useCountdown'

const QUICK = [10, 25, 50, 100]

const chance = (o: QuestionOutcome) =>
  o.price != null ? `${Math.round(o.price * 100)}%` : null

/** When a live pick sent now should be placed. */
const liveWaitEnd = () => Date.now() + LIVE_PICK_WAIT_MS

/** The player's pick on a question, in any state. */
const MyPick = ({ q }: { q: TournamentQuestion }) => {
  const pick = q.myPick!
  const label = q.outcomes.find((o) => o.id === pick.outcomeId)?.label ?? '—'
  const tone =
    pick.status === 'WON'
      ? 'border-success/40 bg-success-bg'
      : pick.status === 'LOST'
        ? 'border-error/30 bg-error-bg'
        : 'border-border bg-hover'
  return (
    <div className={`flex flex-col gap-1 rounded-xl border px-4 py-3 text-sm ${tone}`}>
      <div className='flex items-center justify-between gap-3'>
        <span className='text-neutral-10'>
          Your pick: <span className='font-bold text-black'>{label}</span>
        </span>
        <span className='font-semibold text-black'>{formatCredits(pick.stake)}</span>
      </div>
      <span className='text-xs font-semibold'>
        {pick.status === 'OPEN' && (
          <span className='text-neutral-10'>
            Returns {formatCredits(pick.potentialPayout)} if right
          </span>
        )}
        {pick.status === 'WON' && (
          <span className='text-success'>Won {formatCredits(pick.payout ?? 0)}</span>
        )}
        {pick.status === 'LOST' && <span className='text-error'>Lost</span>}
        {pick.status === 'VOID' && (
          <span className='text-neutral-10'>Question cancelled · stake refunded</span>
        )}
      </span>
    </div>
  )
}

const QuestionCard = ({
  q,
  slug,
  joined,
  balance,
  maxStake,
  maxPayoutMultiple,
  onJoinNeeded,
}: {
  q: TournamentQuestion
  slug: string
  joined: boolean
  balance: number
  maxStake: number
  maxPayoutMultiple: number
  /** Asked to pick without having joined. */
  onJoinNeeded: () => void
}) => {
  const countdown = useCountdown(q.locksAt)
  const qc = useQueryClient()
  const { mutateAsync: placePick, isPending } = usePlacePick(slug)
  const [pickId, setPickId] = useState<string | null>(null)
  const [stake, setStake] = useState('')
  const [error, setError] = useState('')
  // A pick on a match in play waits before it's placed.
  const [placingUntil, setPlacingUntil] = useState<number | null>(null)
  const placingSecs = useSecondsLeft(placingUntil)

  const inPlay = q.status === 'OPEN' && !!q.inPlay
  const paused = inPlay && !!q.suspended
  // In play, it's open until the list drops it at the final whistle.
  const open = q.status === 'OPEN' && (inPlay || !countdown.ended)
  const canPick = open && !q.myPick && !paused
  // An outcome with no price can't be picked; if the chosen one loses its price, drop it.
  // Not while it's being placed: the list refreshes during a live pick's wait.
  const picked = q.outcomes.find((o) => o.id === pickId && (o.price != null || isPending))
  const showSlip = !!picked && (canPick || isPending)
  const stakeNum = Math.floor(Number(stake) || 0)
  const max = Math.max(0, Math.min(maxStake, balance))
  const returns = picked ? pickReturn(stakeNum, picked.price, maxPayoutMultiple) : 0
  const settled = q.status === 'SETTLED'

  const choose = (o: QuestionOutcome) => {
    if (!canPick || isPending || o.price == null) return
    if (!joined) return onJoinNeeded()
    setPickId(o.id === pickId ? null : o.id)
    setError('')
  }

  const confirm = async () => {
    if (!picked) return
    if (stakeNum < 1 || stakeNum > maxStake) {
      return setError(`Stake 1 to ${maxStake.toLocaleString('en-NG')} credits.`)
    }
    if (stakeNum > balance) return setError('Not enough credits.')
    setError('')
    if (inPlay) setPlacingUntil(liveWaitEnd())
    try {
      const res = await placePick({ questionId: q.id, outcomeId: picked.id, stake: stakeNum })
      // In play, the odds are the ones at the end of the wait, not those on screen.
      const at =
        inPlay && res.priceAtPick != null ? ` at ${Math.round(res.priceAtPick * 100)}%` : ''
      showSuccessToast(
        `Picked ${picked.label}${at} · returns ${formatCredits(res.potentialPayout ?? returns)} if right`,
      )
      setPickId(null)
      setStake('')
    } catch (err) {
      const { code } = tournamentError(err)
      const text = pickErrorText(err, maxStake)
      if (code === 'TOURNAMENT_NOT_JOINED') onJoinNeeded()
      if (code && REFRESH_ON_PICK_ERROR.has(code)) {
        // The question has closed or gone: say so (this card may disappear), then refresh the list.
        showWarningToast(text)
        void qc.invalidateQueries({ queryKey: questionsKey(slug) })
        if (LIVE_PICK_ERRORS.has(code)) return
      } else if (code === 'TOURNAMENT_NOT_RUNNING') {
        showWarningToast(text)
        void qc.invalidateQueries({ queryKey: [...TOURNAMENTS_KEY, slug] })
        void qc.invalidateQueries({ queryKey: [...TOURNAMENTS_KEY, 'list'] })
      }
      setError(text)
    } finally {
      setPlacingUntil(null)
    }
  }

  return (
    // Three rows on the list's grid (subgrid): title, answers, then the rest.
    // Each row is as tall as its tallest card in the row, so the answers
    // line up across cards however many lines a title takes.
    <article className='row-span-3 grid grid-rows-subgrid gap-4 rounded-2xl border border-border bg-white p-4'>
      <div className='flex flex-col gap-2'>
        {/* Category and time share a line, so the title gets the full width. */}
        {(q.category || q.status !== 'SETTLED') && (
          <div className='flex min-h-6 items-center justify-between gap-3'>
            <span className='min-w-0 truncate text-[11px] font-semibold uppercase tracking-wide text-neutral-10'>
              {q.category?.name}
            </span>
            {inPlay && (
              <span className='flex shrink-0 items-center gap-1.5'>
                {paused && (
                  <span className='rounded-full bg-hover px-2.5 py-0.5 text-xs font-semibold text-neutral-10'>
                    Paused
                  </span>
                )}
                <LiveBadge />
              </span>
            )}
            {q.status === 'OPEN' && !inPlay && (
              <span
                className={`flex shrink-0 items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold tabular-nums ${
                  countdown.ended ? 'bg-error-bg text-error' : 'bg-hover text-black'
                }`}
              >
                <HugeiconsIcon icon={Clock01Icon} size={13} />
                {countdown.ended ? 'Closed' : countdown.label}
              </span>
            )}
            {q.status === 'LOCKED' && (
              <span className='shrink-0 rounded-full bg-hover px-2.5 py-0.5 text-xs font-semibold text-neutral-10'>
                Waiting for result
              </span>
            )}
            {q.status === 'VOID' && (
              <span className='shrink-0 rounded-full bg-hover px-2.5 py-0.5 text-xs font-semibold text-neutral-10'>
                Cancelled
              </span>
            )}
          </div>
        )}
        <h3 className='text-base font-bold leading-snug text-black'>{q.title}</h3>
      </div>

      <div className={`grid gap-2 ${q.outcomes.length === 3 ? 'grid-cols-3' : 'grid-cols-2'}`}>
        {q.outcomes.map((o) => {
          const active = o.id === pickId || o.id === q.myPick?.outcomeId
          const won = settled && o.id === q.winningOutcomeId
          // No price right now: that answer is off and shows no odds.
          const unpriced = canPick && o.price == null
          const selectable = canPick && !unpriced && !isPending
          return (
            <button
              key={o.id}
              type='button'
              disabled={!selectable}
              onClick={() => choose(o)}
              className={`flex min-w-0 flex-col items-center gap-0.5 rounded-xl border-2 px-2 py-2.5 transition-colors ${
                won
                  ? 'border-success bg-success-bg'
                  : active
                    ? 'border-black bg-hover'
                    : 'border-border'
              } ${selectable ? 'cursor-pointer hover:border-neutral-10/50' : 'cursor-default'} ${
                (settled && !won) || unpriced || (paused && !active) ? 'opacity-50' : ''
              }`}
            >
              <span className='flex w-full items-center justify-center gap-1 text-sm font-bold text-black'>
                {won && <HugeiconsIcon icon={CheckmarkCircle02Icon} size={14} className='shrink-0 text-success' />}
                <span className='truncate'>{o.label}</span>
              </span>
              {o.odds != null && o.price != null ? (
                <span className='text-xs font-semibold text-neutral-10 tabular-nums'>
                  {chance(o)} · {o.odds.toFixed(2)}
                </span>
              ) : (
                <span className='text-xs text-neutral-10'>{won ? 'Winner' : ' '}</span>
              )}
            </button>
          )
        })}
      </div>

      <div className='flex flex-col gap-4'>
        {showSlip && !isPending && max < 1 && (
          <p className='rounded-xl bg-hover p-3 text-xs text-neutral-10'>
            You’re out of credits. A free top-up is on its way. See when at the top
            of the page.
          </p>
        )}

        {showSlip && (isPending || max >= 1) && (
          <div className='flex flex-col gap-2.5 rounded-xl bg-hover p-3'>
            <div className='flex items-center gap-2'>
              <input
                inputMode='numeric'
                aria-label='Stake in credits'
                placeholder={`Stake 1–${max.toLocaleString('en-NG')}`}
                value={stake}
                disabled={isPending}
                onChange={(e) => {
                  setStake(e.target.value.replace(/\D/g, ''))
                  setError('')
                }}
                className='h-10 min-w-0 flex-1 rounded-lg border border-border bg-white px-3 text-sm font-semibold text-black outline-none focus:border-black'
              />
              <span className='shrink-0 text-xs font-semibold text-neutral-10'>credits</span>
            </div>
            <div className='flex flex-wrap gap-1.5'>
              {[...QUICK.filter((n) => n < max), max].map((n, i) => (
                <button
                  key={`${n}-${i}`}
                  type='button'
                  disabled={isPending}
                  onClick={() => {
                    setStake(String(n))
                    setError('')
                  }}
                  className='cursor-pointer rounded-full border border-border bg-white px-3 py-1 text-xs font-semibold text-black hover:border-black'
                >
                  {n === max ? `Max ${n}` : n}
                </button>
              ))}
            </div>
            <div className='flex items-center justify-between gap-3 text-sm'>
              <span className='text-neutral-10'>
                If <span className='font-semibold text-black'>{picked.label}</span> is right
              </span>
              <span className='font-bold text-success'>
                Returns {formatCredits(returns)}
              </span>
            </div>
            {error && <p className='text-xs font-medium text-error'>{error}</p>}
            <Button
              type='button'
              variation='primary'
              size='medium'
              text={
                inPlay && isPending
                  ? `Placing your pick…${placingSecs ? ` ${placingSecs}s` : ''}`
                  : 'Confirm pick'
              }
              loading={isPending && !placingSecs}
              disabled={isPending || stakeNum < 1}
              onClick={() => void confirm()}
            />
            <p className='text-center text-[11px] text-neutral-10'>
              {inPlay
                ? 'One pick per question. It can’t be changed, and takes the live odds at the end of a short wait.'
                : 'One pick per question. It can’t be changed.'}
            </p>
          </div>
        )}

        {q.myPick && <MyPick q={q} />}

        {/* mt-auto: cards in a row share the tallest one's height, so the footer
            sits at the bottom of each and the row's footers line up. */}
        <div className='mt-auto flex items-center justify-between gap-3 border-t border-border pt-3 text-xs'>
          {settled && !q.myPick ? (
            <span className='flex items-center gap-1 text-neutral-10'>
              <HugeiconsIcon icon={Cancel01Icon} size={13} /> You didn’t pick
            </span>
          ) : paused && !q.myPick ? (
            <span className='text-neutral-10'>Picks paused</span>
          ) : canPick && !picked ? (
            <span className='text-neutral-10'>No pick yet</span>
          ) : (
            <span />
          )}
          <Link
            to={`/markets/${q.marketId}`}
            className='flex items-center gap-0.5 font-semibold text-black hover:underline'
          >
            Back this with real money
            <HugeiconsIcon icon={ArrowRight01Icon} size={14} />
          </Link>
        </div>
      </div>
    </article>
  )
}

export default QuestionCard
