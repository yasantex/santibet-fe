import { HugeiconsIcon } from '@hugeicons/react'
import { Cancel01Icon, CheckmarkCircle02Icon } from '@hugeicons/core-free-icons'
import { useTournamentHistory } from '../../data_layer/tournaments'
import type { TournamentDay } from '../../types/tournament.types'
import { useAppSelector } from '../../utils/hooks'

const dayLabel = (date: string) => {
  const [y, m, d] = date.split('-').map(Number)
  return new Intl.DateTimeFormat('en-NG', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  }).format(new Date(y, m - 1, d))
}

const MyResult = ({ day }: { day: TournamentDay }) => {
  const entry = day.myEntry
  if (!entry) {
    return <span className='text-xs font-medium text-neutral-10'>Not entered</span>
  }
  const pick = day.outcomes.find((o) => o.id === entry.outcomeId)
  const right = (entry.pointsEarned ?? 0) > 0
  return (
    <span
      className={`flex items-center gap-1 text-xs font-bold ${
        right ? 'text-success' : 'text-error'
      }`}
    >
      <HugeiconsIcon icon={right ? CheckmarkCircle02Icon : Cancel01Icon} size={14} />
      {pick?.label} · {right ? `+${entry.pointsEarned} pts` : '0 pts'}
    </span>
  )
}

const PastDays = () => {
  const { user } = useAppSelector((state) => state.user)
  const { data, isLoading } = useTournamentHistory()

  return (
    <section className='flex flex-col gap-3 rounded-2xl border border-border bg-white p-4 md:p-6'>
      <h2 className='text-base font-bold text-black'>Past days</h2>
      {isLoading ? (
        <div className='flex flex-col gap-2'>
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className='h-16 animate-pulse rounded-lg bg-hover' />
          ))}
        </div>
      ) : (
        <div className='-mx-4 flex flex-col divide-y divide-border md:-mx-6'>
          {(data ?? []).map((day) => {
            const winner = day.outcomes.find((o) => o.id === day.winningOutcomeId)
            return (
              <div
                key={day.id}
                className='flex flex-col gap-1.5 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4 md:px-6'
              >
                <div className='flex min-w-0 flex-col gap-0.5'>
                  <span className='text-xs text-neutral-10'>
                    {dayLabel(day.date)} · {day.players.toLocaleString('en-NG')} players
                  </span>
                  <span className='truncate text-sm font-semibold text-black'>
                    {day.question}
                  </span>
                  <span className='text-xs text-neutral-10'>
                    Result:{' '}
                    <span className='font-semibold text-black'>
                      {winner?.label ?? '—'}
                    </span>
                    {winner && ` @ ${winner.odds.toFixed(2)}`}
                  </span>
                </div>
                {user && <MyResult day={day} />}
              </div>
            )
          })}
        </div>
      )}
    </section>
  )
}

export default PastDays
