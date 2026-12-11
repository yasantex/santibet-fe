import { HugeiconsIcon } from '@hugeicons/react'
import {
  ChampionIcon,
  Clock01Icon,
  Target02Icon,
  UserGroupIcon,
} from '@hugeicons/core-free-icons'
import PageNav from '../components/globals/PageNav'
import PreviewNotice from '../components/globals/PreviewNotice'
import TodayCard from '../components/tournaments/TodayCard'
import TournamentLeaderboard from '../components/tournaments/TournamentLeaderboard'
import PastDays from '../components/tournaments/PastDays'
import useCountdown from '../components/tournaments/useCountdown'
import {
  useTournamentBoard,
  useTournamentToday,
} from '../data_layer/tournaments'
import { formatCurrency, toMajorUnits } from '../utils/functions'

const HeroStat = ({
  icon,
  label,
  value,
}: {
  icon: typeof Clock01Icon
  label: string
  value: string
}) => (
  <div className='flex items-center gap-3 rounded-2xl bg-[#ffffff]/8 px-4 py-3'>
    <HugeiconsIcon icon={icon} size={20} className='shrink-0 text-[#c6f135]' />
    <div className='flex flex-col'>
      <span className='text-[11px] font-medium text-[#ffffff]/60'>{label}</span>
      <span className='text-base font-bold tabular-nums'>{value}</span>
    </div>
  </div>
)

const STEPS = [
  {
    icon: Target02Icon,
    title: 'Pick today’s market',
    text: 'One market a day for everyone. Choose an outcome and place your stake before entries close.',
  },
  {
    icon: ChampionIcon,
    title: 'Earn points for right calls',
    text: 'A right call earns points equal to its odds × 100, so 2.10 earns 210 points. Longer shots earn more.',
  },
  {
    icon: UserGroupIcon,
    title: 'Climb the leaderboard',
    text: 'Points add up over the week. The top players when the board resets on Monday share the prizes.',
  },
]

const Tournaments = () => {
  const { data: today, isLoading } = useTournamentToday()
  const { data: weekly } = useTournamentBoard('weekly')
  const countdown = useCountdown(today?.closesAt)
  const prizePool = (weekly?.prizes ?? []).reduce(
    (sum, p) => sum + toMajorUnits(p.amount) * (p.toRank - p.fromRank + 1),
    0,
  )

  return (
    <div className='mx-auto flex w-full max-w-6xl flex-col gap-6 px-3 pt-4 pb-10 md:gap-8 md:px-8'>
      <PageNav crumbs={[{ label: 'Tournaments' }]} />

      <PreviewNotice>
        Preview: tournaments run on sample data until the tournament service is
        live. Entries here aren’t real bets.
      </PreviewNotice>

      {/* Hero: fixed colours so it reads the same in light and dark mode. */}
      <section className='relative overflow-hidden rounded-3xl bg-[#0b1410] px-5 py-7 text-[#ffffff] md:px-10 md:py-10'>
        <HugeiconsIcon
          icon={ChampionIcon}
          size={240}
          className='pointer-events-none absolute -right-10 -bottom-12 text-[#c6f135] opacity-10 md:right-6'
        />
        <div className='relative flex flex-col gap-6'>
          <div className='flex max-w-xl flex-col gap-3'>
            <span className='w-fit rounded-full bg-[#c6f135] px-3 py-1 text-xs font-semibold text-[#000000]'>
              Daily Tournament
            </span>
            <h1 className='text-2xl font-bold md:text-4xl'>
              One market. Every day. Call it right.
            </h1>
            <p className='text-sm text-[#ffffff]/70 md:text-base'>
              Everyone bets on the same market. Right calls earn points, and
              the top of the weekly leaderboard wins cash prizes.
            </p>
          </div>
          <div className='grid grid-cols-1 gap-2.5 sm:grid-cols-3'>
            <HeroStat
              icon={Clock01Icon}
              label='Entries close in'
              value={today ? (countdown.ended ? 'Closed' : countdown.label) : '—'}
            />
            <HeroStat
              icon={UserGroupIcon}
              label='Players today'
              value={today ? today.players.toLocaleString('en-NG') : '—'}
            />
            <HeroStat
              icon={ChampionIcon}
              label='Prizes this week'
              value={prizePool ? formatCurrency(prizePool) : '—'}
            />
          </div>
        </div>
      </section>

      <div className='grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_380px]'>
        <div className='flex min-w-0 flex-col gap-6'>
          {isLoading || !today ? (
            <div className='h-96 animate-pulse rounded-2xl bg-hover' />
          ) : (
            <TodayCard day={today} />
          )}
          <PastDays />
        </div>
        <div className='flex flex-col gap-6 lg:sticky lg:top-28 lg:self-start'>
          <TournamentLeaderboard />
        </div>
      </div>

      <section className='flex flex-col gap-4'>
        <h2 className='text-base font-bold text-black md:text-lg'>How it works</h2>
        <div className='grid grid-cols-1 gap-4 md:grid-cols-3'>
          {STEPS.map((s, i) => (
            <article
              key={s.title}
              className='flex flex-col gap-3 rounded-2xl border border-border bg-white p-5'
            >
              <div className='flex items-center justify-between'>
                <span className='flex h-10 w-10 items-center justify-center rounded-xl bg-brand-green text-[#000000]'>
                  <HugeiconsIcon icon={s.icon} size={20} />
                </span>
                <span className='text-xs font-bold text-neutral-10'>
                  {String(i + 1).padStart(2, '0')}
                </span>
              </div>
              <h3 className='text-sm font-bold text-black'>{s.title}</h3>
              <p className='text-sm leading-relaxed text-neutral-10'>{s.text}</p>
            </article>
          ))}
        </div>
        <ul className='flex list-disc flex-col gap-1 pl-5 text-xs leading-relaxed text-neutral-10'>
          <li>One entry per player per day. Entries can’t be changed or cancelled.</li>
          <li>Your stake is a normal bet: a right call pays out at the odds you entered at.</li>
          <li>Ties on points go to the player with more right calls, then the earlier entry.</li>
          <li>Leaderboards show handles only. Prizes are paid as cash after the weekly reset.</li>
        </ul>
      </section>
    </div>
  )
}

export default Tournaments
