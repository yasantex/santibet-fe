import { useState } from 'react'
import { HugeiconsIcon } from '@hugeicons/react'
import {
  CheckmarkCircle02Icon,
  Clock01Icon,
  UserGroupIcon,
} from '@hugeicons/core-free-icons'
import { Button } from '../globals/Button'
import { pointsForOdds, useEnterTournament } from '../../data_layer/tournaments'
import type { TournamentDay } from '../../types/tournament.types'
import {
  formatCurrency,
  sanitizeAmount,
  toMajorUnits,
  toMinorUnits,
} from '../../utils/functions'
import { useAppSelector } from '../../utils/hooks'
import useAuthNavigate from '../../hooks/useAuthNavigate'
import { showSuccessToast, showWarningToast } from '../../utils/toastUtils'
import useCountdown from './useCountdown'

const QUICK_STAKES = [100, 500, 1000, 2000]

const Stat = ({ label, value }: { label: string; value: string }) => (
  <div className='flex flex-col gap-0.5'>
    <span className='text-xs text-neutral-10'>{label}</span>
    <span className='text-sm font-bold text-black'>{value}</span>
  </div>
)

/** The player's entry for today, once placed. */
const EntryPlaced = ({ day }: { day: TournamentDay }) => {
  const entry = day.myEntry!
  const pick = day.outcomes.find((o) => o.id === entry.outcomeId)
  const stake = toMajorUnits(entry.stake)
  return (
    <div className='flex flex-col gap-4 rounded-2xl border border-success/40 bg-success-bg p-4'>
      <div className='flex items-center gap-2 text-success'>
        <HugeiconsIcon icon={CheckmarkCircle02Icon} size={20} />
        <span className='text-sm font-bold'>You’re in today’s tournament</span>
      </div>
      <div className='grid grid-cols-2 gap-4 sm:grid-cols-4'>
        <Stat label='Your pick' value={pick?.label ?? '—'} />
        <Stat label='Stake' value={formatCurrency(stake)} />
        <Stat label='Payout if right' value={formatCurrency(stake * entry.odds)} />
        <Stat label='Points if right' value={`+${entry.pointsIfRight} pts`} />
      </div>
      <p className='text-xs text-neutral-10'>
        Results go up when the market settles. A new market opens tomorrow.
      </p>
    </div>
  )
}

const TodayCard = ({ day }: { day: TournamentDay }) => {
  const { user } = useAppSelector((state) => state.user)
  const authNavigate = useAuthNavigate()
  const countdown = useCountdown(day.closesAt)
  const { mutateAsync: enter, isPending } = useEnterTournament()

  const [pickId, setPickId] = useState<string | null>(null)
  const [amount, setAmount] = useState('')
  const [error, setError] = useState('')

  const closed = day.status !== 'OPEN' || countdown.ended
  const pick = day.outcomes.find((o) => o.id === pickId)
  const stake = Number(amount) || 0
  const min = toMajorUnits(day.minStake)
  const max = toMajorUnits(day.maxStake)

  const submit = async () => {
    if (!user) {
      authNavigate('/signin', '/tournaments')
      return
    }
    if (!pick) return setError('Pick an outcome.')
    if (stake < min) return setError(`The minimum stake is ${formatCurrency(min)}.`)
    if (stake > max) return setError(`The maximum stake is ${formatCurrency(max)}.`)
    setError('')
    try {
      await enter({
        dayId: day.id,
        outcomeId: pick.id,
        stake: String(toMinorUnits(stake)),
      })
      showSuccessToast('You’re in! Good luck.')
    } catch (err) {
      showWarningToast(err instanceof Error ? err.message : 'Could not enter.')
    }
  }

  return (
    <section className='flex flex-col gap-5 rounded-2xl border border-border bg-white p-4 md:p-6'>
      <div className='flex flex-wrap items-center justify-between gap-2'>
        <span className='rounded-full bg-brand-green px-3 py-1 text-xs font-semibold text-[#000000]'>
          Today’s market
        </span>
        <div className='flex items-center gap-4 text-xs font-semibold text-neutral-10'>
          <span className='flex items-center gap-1'>
            <HugeiconsIcon icon={UserGroupIcon} size={14} />
            {day.players.toLocaleString('en-NG')} in
          </span>
          <span className={`flex items-center gap-1 ${closed ? 'text-error' : ''}`}>
            <HugeiconsIcon icon={Clock01Icon} size={14} />
            {closed ? 'Closed' : `Closes in ${countdown.label}`}
          </span>
        </div>
      </div>

      <div className='flex flex-col gap-1'>
        <span className='text-xs font-semibold uppercase tracking-wide text-neutral-10'>
          {day.category}
        </span>
        <h2 className='text-xl font-bold text-black md:text-2xl'>{day.question}</h2>
        <p className='text-sm text-neutral-10'>{day.subtitle}</p>
      </div>

      {day.myEntry ? (
        <EntryPlaced day={day} />
      ) : (
        <>
          <div
            className={`grid gap-2.5 ${
              day.outcomes.length === 3 ? 'grid-cols-3' : 'grid-cols-2'
            }`}
          >
            {day.outcomes.map((o) => {
              const active = o.id === pickId
              return (
                <button
                  key={o.id}
                  type='button'
                  disabled={closed}
                  onClick={() => {
                    setPickId(o.id)
                    setError('')
                  }}
                  className={`flex cursor-pointer flex-col items-center gap-1 rounded-xl border-2 px-2 py-3 transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                    active
                      ? 'border-success bg-success-bg'
                      : 'border-border hover:border-neutral-10/50'
                  }`}
                >
                  <span className='line-clamp-1 text-sm font-bold text-black'>
                    {o.label}
                  </span>
                  <span className='text-lg font-bold text-black'>
                    {o.odds.toFixed(2)}
                  </span>
                  <span className='text-xs font-semibold text-success'>
                    +{pointsForOdds(o.odds)} pts
                  </span>
                </button>
              )
            })}
          </div>

          <div className='flex flex-col gap-2'>
            <label
              htmlFor='tournament-stake'
              className='text-xs font-medium text-neutral-10'
            >
              Stake ({formatCurrency(min)} – {formatCurrency(max)})
            </label>
            <input
              id='tournament-stake'
              inputMode='decimal'
              placeholder='Enter stake'
              value={amount}
              disabled={closed}
              onChange={(e) => {
                setAmount(sanitizeAmount(e.target.value))
                setError('')
              }}
              className='h-11 w-full rounded-lg border border-border bg-white px-3 text-sm font-semibold text-black outline-none focus:border-success disabled:opacity-50'
            />
            <div className='flex flex-wrap gap-2'>
              {QUICK_STAKES.map((s) => (
                <button
                  key={s}
                  type='button'
                  disabled={closed}
                  onClick={() => {
                    setAmount(String(s))
                    setError('')
                  }}
                  className='cursor-pointer rounded-full border border-border px-3 py-1 text-xs font-semibold text-black hover:border-success disabled:opacity-50'
                >
                  {formatCurrency(s)}
                </button>
              ))}
            </div>
          </div>

          {pick && stake > 0 && (
            <div className='flex items-center justify-between gap-4 rounded-xl bg-hover px-4 py-3 text-sm'>
              <span className='text-neutral-10'>
                If <span className='font-semibold text-black'>{pick.label}</span>{' '}
                is right
              </span>
              <span className='text-right font-bold text-black'>
                {formatCurrency(stake * pick.odds)}
                <span className='ml-2 text-success'>
                  +{pointsForOdds(pick.odds)} pts
                </span>
              </span>
            </div>
          )}

          {error && <p className='-mt-2 text-xs font-medium text-error'>{error}</p>}

          <Button
            type='button'
            variation='primary'
            size='large'
            text={
              closed
                ? 'Entries closed'
                : user
                  ? 'Enter tournament'
                  : 'Sign in to enter'
            }
            loading={isPending}
            disabled={closed || isPending}
            onClick={submit}
          />
          <p className='-mt-2 text-center text-xs text-neutral-10'>
            One entry a day. It can’t be changed once placed.
          </p>
        </>
      )}
    </section>
  )
}

export default TodayCard
