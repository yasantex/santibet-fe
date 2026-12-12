import { Link } from 'react-router'
import { HugeiconsIcon } from '@hugeicons/react'
import { ArrowRight01Icon, Clock01Icon } from '@hugeicons/core-free-icons'
import PageNav from '../components/globals/PageNav'
import { Button } from '../components/globals/Button'
import { TournamentHero } from '../components/tournaments/TournamentHero'
import useCountdown from '../components/tournaments/useCountdown'
import { formatCredits, useTournaments } from '../data_layer/tournaments'
import type { TournamentSummary } from '../types/tournament.types'
import { useAppSelector } from '../utils/hooks'
import useAuthNavigate from '../hooks/useAuthNavigate'

const FREE_COPY = 'Free to play. Credits have no cash value and can’t be bought.'

const TournamentCard = ({ t }: { t: TournamentSummary }) => {
  const drop = useCountdown(t.nextDropAt)
  const running = t.status === 'RUNNING'
  return (
    <Link
      to={`/tournaments/${t.slug}`}
      className='group flex flex-col gap-4 rounded-2xl border border-border bg-white p-5 transition-[border-color,box-shadow] hover:border-brand-green/60 hover:shadow-[0_4px_16px_-8px_rgba(0,0,0,0.16)]'
    >
      <div className='flex items-center justify-between gap-3'>
        <span
          className={`rounded-full px-2.5 py-1 text-xs font-bold ${
            running ? 'bg-success-bg text-success' : 'bg-hover text-neutral-10'
          }`}
        >
          {running ? 'Live' : 'Ended'}
        </span>
        {t.joined && (
          <span className='text-xs font-semibold text-neutral-10'>Joined</span>
        )}
      </div>
      <div className='flex flex-col gap-1'>
        <h2 className='text-lg font-bold text-black group-hover:underline'>{t.name}</h2>
        {t.description && (
          <p className='line-clamp-2 text-sm text-neutral-10'>{t.description}</p>
        )}
      </div>
      <div className='flex flex-wrap gap-x-5 gap-y-1 text-sm'>
        {t.joined && t.balance != null && (
          <span className='text-neutral-10'>
            Balance <span className='font-bold text-black'>{formatCredits(t.balance)}</span>
          </span>
        )}
        <span className='text-neutral-10'>
          <span className='font-bold text-black'>{t.players.toLocaleString('en-NG')}</span> players
        </span>
        {running && t.nextDropAt && !drop.ended && (
          <span className='flex items-center gap-1 text-neutral-10'>
            <HugeiconsIcon icon={Clock01Icon} size={14} />
            New questions in <span className='font-bold text-black tabular-nums'>{drop.label}</span>
          </span>
        )}
      </div>
      <span className='mt-auto flex items-center gap-1 text-sm font-bold text-black'>
        {!running ? 'See results' : t.joined ? 'Make picks' : 'Join for free'}
        <HugeiconsIcon icon={ArrowRight01Icon} size={16} />
      </span>
    </Link>
  )
}

/** Signed-out players see what tournaments are and a way in. */
export const TournamentsSignedOut = () => {
  const authNavigate = useAuthNavigate()
  return (
    <div className='flex flex-col items-center gap-3 rounded-2xl border border-border bg-white p-8 text-center'>
      <span className='text-base font-bold text-black'>Sign in to play</span>
      <span className='max-w-sm text-sm text-neutral-10'>
        Tournaments are open to signed-in players. {FREE_COPY}
      </span>
      <div className='flex gap-2'>
        <Button type='button' text='Sign in' variation='primary' className='w-fit!' onClick={() => authNavigate('/signin')} />
        <Button type='button' text='Sign up' variation='plain' className='w-fit!' onClick={() => authNavigate('/signup')} />
      </div>
    </div>
  )
}

const Tournaments = () => {
  const { user } = useAppSelector((state) => state.user)
  const { data, isLoading, isError, refetch } = useTournaments()
  const list = [...(data ?? [])].sort(
    (a, b) => Number(b.status === 'RUNNING') - Number(a.status === 'RUNNING'),
  )

  return (
    <div className='mx-auto flex w-full max-w-6xl flex-col gap-6 px-3 pt-4 pb-10 md:gap-8 md:px-8'>
      <PageNav crumbs={[{ label: 'Tournaments' }]} />
      <TournamentHero
        eyebrow='Tournaments'
        title='Call real markets. Climb the board. Win prizes.'
        text={`Stake free credits on questions from real SantiBet markets. The best net winnings each week win cash. ${FREE_COPY}`}
      />

      {!user ? (
        <TournamentsSignedOut />
      ) : isLoading ? (
        <div className='grid grid-cols-1 gap-4 md:grid-cols-2'>
          {Array.from({ length: 2 }).map((_, i) => (
            <div key={i} className='h-44 animate-pulse rounded-2xl bg-hover' />
          ))}
        </div>
      ) : isError ? (
        <button
          type='button'
          onClick={() => void refetch()}
          className='py-10 text-sm font-semibold text-neutral-10 underline'
        >
          Couldn’t load tournaments. Try again
        </button>
      ) : !list.length ? (
        <p className='rounded-2xl border border-dashed border-border px-4 py-12 text-center text-sm text-neutral-10'>
          No tournaments right now. Check back soon.
        </p>
      ) : (
        <div className='grid grid-cols-1 gap-4 md:grid-cols-2'>
          {list.map((t) => (
            <TournamentCard key={t.slug} t={t} />
          ))}
        </div>
      )}
    </div>
  )
}

export default Tournaments
