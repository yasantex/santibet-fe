import { useState } from 'react'
import { Tabs } from '../globals/Tabs'
import { signedCredits, useTournamentBoard } from '../../data_layer/tournaments'
import type { BoardPeriod, BoardRow } from '../../types/tournament.types'

const LIMIT = 50

const rankBadge = (rank: number) => {
  if (rank === 1) return 'bg-brand-green text-[#000000]'
  if (rank === 2) return 'bg-neutral-10/30 text-black'
  if (rank === 3) return 'bg-warning/30 text-warning'
  return 'bg-hover text-neutral-10'
}

const Row = ({ row, isMe = false }: { row: BoardRow; isMe?: boolean }) => (
  <div
    className={`grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 px-4 py-3 ${
      isMe ? 'bg-success-bg' : ''
    }`}
  >
    <span
      className={`flex h-7 min-w-7 items-center justify-center rounded-full px-1.5 text-xs font-bold ${rankBadge(row.rank)}`}
    >
      {row.rank}
    </span>
    <div className='flex min-w-0 flex-col gap-0.5'>
      <span className='flex min-w-0 items-center gap-1.5 text-sm font-semibold text-black'>
        <span className='truncate'>@{row.handle}</span>
        {isMe && <span className='shrink-0 text-xs font-medium text-neutral-10'>You</span>}
      </span>
      <span className='flex flex-wrap items-center gap-x-1.5 text-xs text-neutral-10'>
        <span>
          {row.picksWon} won · {Math.round(row.winRate * 100)}%
        </span>
        {!row.qualified && (
          <span className='rounded-full bg-hover px-1.5 py-px text-[10px] font-semibold text-neutral-10'>
            Not yet qualified
          </span>
        )}
      </span>
    </div>
    <span
      className={`text-right text-sm font-bold tabular-nums ${
        row.netWinnings > 0 ? 'text-success' : row.netWinnings < 0 ? 'text-error' : 'text-black'
      }`}
    >
      {signedCredits(row.netWinnings)}
    </span>
  </div>
)

/** Ranked by net winnings (credits won − staked); ties go to more picks won. */
const TournamentLeaderboard = ({ slug }: { slug: string }) => {
  const [period, setPeriod] = useState<BoardPeriod>('week')
  const [page, setPage] = useState(0)
  const { data, isLoading, isError, isFetching, refetch } = useTournamentBoard(
    slug,
    period,
    LIMIT,
    page * LIMIT,
  )
  const board = data?.period === period ? data : undefined
  const me = board?.me
  const meListed = !!me && board!.data.some((r) => r.rank === me.rank && r.handle === me.handle)
  const pages = board ? Math.max(1, Math.ceil(board.total / LIMIT)) : 1

  return (
    <section className='flex flex-col gap-3 rounded-2xl border border-border bg-white p-4'>
      <div className='flex flex-wrap items-center justify-between gap-3'>
        <h2 className='text-base font-bold text-black'>Leaderboard</h2>
        <Tabs
          tabs={[
            { id: 'week', label: 'This week' },
            { id: 'overall', label: 'Overall' },
          ]}
          activeTab={period}
          onChange={(id) => {
            setPeriod(id as BoardPeriod)
            setPage(0)
          }}
        />
      </div>
      <p className='text-xs text-neutral-10'>
        Ranked by net winnings: credits won minus credits staked.
        {period === 'week' && ' Resets Monday 00:00 (Lagos).'}
        {board?.qualifyPicks
          ? ` ${board.qualifyPicks} settled picks to qualify for a prize.`
          : ''}
      </p>

      {isLoading || !board ? (
        isError ? (
          <button
            type='button'
            onClick={() => void refetch()}
            className='py-8 text-sm font-semibold text-neutral-10 underline'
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
      ) : board.data.length === 0 ? (
        <p className='py-8 text-center text-sm text-neutral-10'>
          No one on the board yet. Picks count once they settle.
        </p>
      ) : (
        <>
          <div
            className={`-mx-4 flex flex-col divide-y divide-border border-y border-border transition-opacity ${
              isFetching ? 'opacity-60' : ''
            }`}
          >
            {board.data.map((row) => (
              <Row
                key={`${row.rank}-${row.handle}`}
                row={row}
                isMe={!!me && row.handle === me.handle}
              />
            ))}
            {me && !meListed && (
              <>
                <div className='py-1 text-center text-xs text-neutral-10'>···</div>
                <Row row={me} isMe />
              </>
            )}
          </div>
          {pages > 1 && (
            <div className='flex items-center justify-between text-xs font-semibold'>
              <button
                type='button'
                disabled={page === 0}
                onClick={() => setPage((p) => p - 1)}
                className='cursor-pointer text-black disabled:cursor-default disabled:text-neutral-10'
              >
                ‹ Previous
              </button>
              <span className='text-neutral-10'>
                Page {page + 1} of {pages}
              </span>
              <button
                type='button'
                disabled={page + 1 >= pages}
                onClick={() => setPage((p) => p + 1)}
                className='cursor-pointer text-black disabled:cursor-default disabled:text-neutral-10'
              >
                Next ›
              </button>
            </div>
          )}
        </>
      )}
    </section>
  )
}

export default TournamentLeaderboard
