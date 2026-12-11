import { useState } from 'react'
import { HugeiconsIcon } from '@hugeicons/react'
import { CrownIcon, FireIcon } from '@hugeicons/core-free-icons'
import { Tabs } from '../globals/Tabs'
import { useTournamentBoard } from '../../data_layer/tournaments'
import type {
  TournamentBoardPeriod,
  TournamentBoardRow,
  TournamentPrize,
} from '../../types/tournament.types'
import { formatCurrency, toMajorUnits } from '../../utils/functions'
import { useAppSelector } from '../../utils/hooks'

// Rows shown under the podium.
const LIST_SIZE = 10

const prizeFor = (rank: number, prizes: TournamentPrize[]) =>
  prizes.find((p) => rank >= p.fromRank && rank <= p.toRank)

const resetLabel = (iso: string | null) => {
  if (!iso) return null
  const ms = new Date(iso).getTime() - Date.now()
  if (ms <= 0) return null
  const days = Math.floor(ms / 86_400_000)
  const hours = Math.floor((ms % 86_400_000) / 3_600_000)
  return `Resets in ${days > 0 ? `${days}d ` : ''}${hours}h`
}

const pts = (n: number) => `${n.toLocaleString('en-NG')} pts`

const rankBadge = (rank: number) => {
  if (rank === 1) return 'bg-brand-green text-[#000000]'
  if (rank === 2) return 'bg-neutral-10/30 text-black'
  if (rank === 3) return 'bg-warning/30 text-warning'
  return 'bg-hover text-neutral-10'
}

const Streak = ({ n }: { n: number }) =>
  n >= 2 ? (
    <span
      className='flex shrink-0 items-center gap-0.5 text-xs font-bold text-warning'
      title={`${n} right calls in a row`}
    >
      <HugeiconsIcon icon={FireIcon} size={13} />
      {n}
    </span>
  ) : null

/** Ranks 1–3, tallest in the middle. */
const Podium = ({
  rows,
  prizes,
}: {
  rows: TournamentBoardRow[]
  prizes: TournamentPrize[]
}) => {
  const [first, second, third] = rows
  const step = (row: TournamentBoardRow | undefined, height: string) =>
    row && (
      <div key={row.rank} className='flex min-w-0 flex-1 flex-col items-center gap-1.5'>
        {row.rank === 1 && (
          <HugeiconsIcon icon={CrownIcon} size={20} className='text-warning' />
        )}
        <span
          className={`flex h-11 w-11 items-center justify-center rounded-full text-sm font-bold ${rankBadge(row.rank)}`}
        >
          {row.handle.slice(0, 2).toUpperCase()}
        </span>
        <span className='w-full truncate text-center text-xs font-semibold text-black'>
          @{row.handle}
        </span>
        <span className='text-xs font-bold text-black'>{pts(row.points)}</span>
        <div
          className={`flex w-full flex-col items-center justify-start rounded-t-xl bg-hover pt-2 ${height}`}
        >
          <span className='text-lg font-bold text-black'>{row.rank}</span>
          {prizeFor(row.rank, prizes) && (
            <span className='text-[11px] font-semibold text-success'>
              {formatCurrency(toMajorUnits(prizeFor(row.rank, prizes)!.amount))}
            </span>
          )}
        </div>
      </div>
    )
  return (
    <div className='flex items-end gap-2 px-1'>
      {step(second, 'h-16')}
      {step(first, 'h-22')}
      {step(third, 'h-12')}
    </div>
  )
}

const Row = ({
  row,
  isMe,
  prize,
}: {
  row: TournamentBoardRow
  isMe?: boolean
  prize?: TournamentPrize
}) => (
  <div
    className={`grid grid-cols-[auto_1fr_auto] items-center gap-3 px-4 py-3 ${
      isMe ? 'bg-success-bg' : ''
    }`}
  >
    <span
      className={`flex h-7 min-w-7 items-center justify-center rounded-full px-1.5 text-xs font-bold ${rankBadge(row.rank)}`}
    >
      {row.rank}
    </span>
    <div className='flex min-w-0 flex-col'>
      <span className='flex min-w-0 items-center gap-2 text-sm font-semibold text-black'>
        <span className='truncate'>{isMe ? 'You' : `@${row.handle}`}</span>
        <Streak n={row.streak} />
      </span>
      <span className='text-xs text-neutral-10'>
        {row.correct}/{row.played} right
        {prize && (
          <span className='ml-1.5 font-semibold text-success'>
            · {formatCurrency(toMajorUnits(prize.amount))}
          </span>
        )}
      </span>
    </div>
    <span className='text-right text-sm font-bold text-black'>{pts(row.points)}</span>
  </div>
)

const TournamentLeaderboard = () => {
  const { user } = useAppSelector((state) => state.user)
  const [period, setPeriod] = useState<TournamentBoardPeriod>('weekly')
  const { data, isLoading, isError, refetch } = useTournamentBoard(period)
  const board = data?.period === period ? data : undefined
  const me = user ? board?.me : null
  const prizes = board?.prizes ?? []
  const listed = board?.rows.slice(3, LIST_SIZE) ?? []
  // Pin the player's row under the list when they're further down.
  const pinMe = me && me.rank > LIST_SIZE

  return (
    <section className='flex flex-col gap-4 rounded-2xl border border-border bg-white p-4 md:p-5'>
      <div className='flex flex-wrap items-center justify-between gap-3'>
        <h2 className='text-base font-bold text-black'>Leaderboard</h2>
        <Tabs
          tabs={[
            { id: 'weekly', label: 'This week' },
            { id: 'all_time', label: 'All time' },
          ]}
          activeTab={period}
          onChange={(id) => setPeriod(id as TournamentBoardPeriod)}
        />
      </div>

      {isLoading || !board ? (
        isError ? (
          <button
            type='button'
            onClick={() => void refetch()}
            className='py-10 text-sm font-semibold text-neutral-10 underline'
          >
            Couldn’t load the board. Try again
          </button>
        ) : (
          <div className='flex flex-col gap-2'>
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className='h-12 animate-pulse rounded-lg bg-hover' />
            ))}
          </div>
        )
      ) : (
        <>
          <div className='flex justify-between text-xs text-neutral-10'>
            <span>{board.total.toLocaleString('en-NG')} players</span>
            {resetLabel(board.resetsAt) && <span>{resetLabel(board.resetsAt)}</span>}
          </div>

          <Podium rows={board.rows.slice(0, 3)} prizes={prizes} />

          <div className='-mx-4 flex flex-col divide-y divide-border border-y border-border md:-mx-5'>
            {listed.map((row) => (
              <Row key={row.rank} row={row} prize={prizeFor(row.rank, prizes)} />
            ))}
            {pinMe && (
              <>
                <div className='py-1 text-center text-xs text-neutral-10'>···</div>
                <Row row={me} isMe prize={prizeFor(me.rank, prizes)} />
              </>
            )}
          </div>

          {user && !me && (
            <p className='text-xs text-neutral-10'>
              Enter today’s market to get on the board.
            </p>
          )}

          {prizes.length > 0 && (
            <div className='flex flex-col gap-2 rounded-xl bg-hover p-3'>
              <span className='text-xs font-bold text-black'>This week’s prizes</span>
              <div className='grid grid-cols-2 gap-x-4 gap-y-1 text-xs'>
                {prizes.map((p) => (
                  <div key={p.fromRank} className='flex justify-between gap-2'>
                    <span className='text-neutral-10'>
                      {p.fromRank === p.toRank
                        ? `#${p.fromRank}`
                        : `#${p.fromRank}–${p.toRank}`}
                    </span>
                    <span className='font-semibold text-black'>
                      {formatCurrency(toMajorUnits(p.amount))}
                      {p.toRank > p.fromRank && ' each'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </section>
  )
}

export default TournamentLeaderboard
