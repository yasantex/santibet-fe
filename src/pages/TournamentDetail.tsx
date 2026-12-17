import { useRef } from 'react'
import { useParams } from 'react-router'
import { HugeiconsIcon } from '@hugeicons/react'
import { GiftIcon } from '@hugeicons/core-free-icons'
import PageNav from '../components/globals/PageNav'
import { HeroStat, TournamentHero } from '../components/tournaments/TournamentHero'
import JoinTournamentButton from '../components/tournaments/JoinTournamentButton'
import TournamentActivity from '../components/tournaments/TournamentActivity'
import { TournamentsSignedOut } from './Tournaments'
import Seo from '../seo/Seo'
import { formatCredits, useTournament } from '../data_layer/tournaments'
import { formatDate } from '../utils/functions'
import { useAppSelector } from '../utils/hooks'
import { showWarningToast } from '../utils/toastUtils'

const TournamentDetail = () => {
  const { slug } = useParams<{ slug: string }>()
  const { user } = useAppSelector((state) => state.user)
  const { data: t, isLoading, isError, refetch } = useTournament(slug)
  const joinRef = useRef<HTMLDivElement>(null)

  const crumbs = [{ label: 'Tournaments', href: '/tournaments' }, { label: t?.name ?? '' }]
  // Tab title from the tournament's name once it loads. Players-only, so not indexed.
  const seo = (
    <Seo
      title={t?.name || 'Tournament'}
      description={
        t?.description ||
        'A free-to-play SantiBet prediction tournament. Call real markets with free credits and climb the leaderboard.'
      }
      path={slug ? `/tournaments/${slug}` : undefined}
      noindex
    />
  )
  const wrap = 'mx-auto flex w-full max-w-6xl flex-col gap-6 px-3 pt-4 pb-10 md:gap-8 md:px-8'

  if (!user) {
    return (
      <div className={wrap}>
        {seo}
        <PageNav crumbs={crumbs.slice(0, 1)} />
        <TournamentsSignedOut />
      </div>
    )
  }
  if (isLoading) {
    return (
      <div className={wrap}>
        {seo}
        <div className='h-64 animate-pulse rounded-3xl bg-hover' />
        <div className='h-96 animate-pulse rounded-2xl bg-hover' />
      </div>
    )
  }
  if (isError || !t) {
    return (
      <div className={`${wrap} items-center py-20 text-center`}>
        {seo}
        <p className='text-sm text-neutral-10'>We couldn’t load this tournament.</p>
        <button type='button' onClick={() => void refetch()} className='text-sm font-semibold underline'>
          Try again
        </button>
      </div>
    )
  }

  const running = t.status === 'RUNNING'
  const joined = t.me.joined
  // Picking without having joined: bring the join button into view.
  const promptJoin = () => {
    showWarningToast('Join the tournament first. It’s free.')
    joinRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }

  return (
    <div className={wrap}>
      {seo}
      <PageNav crumbs={crumbs} />

      <TournamentHero
        eyebrow={running ? 'Live tournament' : 'Tournament ended'}
        title={t.name}
        text={`${t.description ? `${t.description} ` : ''}Free to play. Credits have no cash value and can’t be bought.`}
      >
        {/* Three stats: the last one spans the row on phones. */}
        <div className='grid grid-cols-2 gap-2.5 md:grid-cols-3 [&>*:last-child]:col-span-2 md:[&>*:last-child]:col-span-1'>
          <HeroStat
            label={joined ? 'Your credits' : 'Free credits to start'}
            value={(joined ? (t.me.balance ?? 0) : t.rules.startingCredits).toLocaleString('en-NG')}
          />
          <HeroStat label='Players' value={t.players.toLocaleString('en-NG')} />
          <HeroStat label='Max stake' value={formatCredits(t.rules.maxStake)} />
        </div>
        <div ref={joinRef}>
          {!running ? (
            <p className='text-sm font-semibold text-[#ffffff]/80'>
              This tournament has ended. Picks already made still settle, then the
              final board is frozen.
            </p>
          ) : !joined ? (
            <JoinTournamentButton slug={t.slug} className='w-full sm:w-fit! sm:px-10!' />
          ) : null}
        </div>
      </TournamentHero>

      {joined && t.me.nextTopUpAt && (
        <div className='flex items-center gap-3 rounded-2xl border border-brand-green/60 bg-brand-green/15 px-4 py-3 text-sm text-black'>
          <HugeiconsIcon icon={GiftIcon} size={20} className='shrink-0' />
          <span>
            Running low? A free top-up to{' '}
            <span className='font-bold'>{formatCredits(t.rules.topUpTo)}</span> lands{' '}
            <span className='font-bold'>{formatDate(t.me.nextTopUpAt)}</span>.
          </span>
        </div>
      )}

      {/* Full width: the leaderboard, prizes and rules are tabs beside the
          questions, not a side column a long list leaves behind. */}
      <TournamentActivity t={t} onJoinNeeded={promptJoin} />
    </div>
  )
}

export default TournamentDetail
