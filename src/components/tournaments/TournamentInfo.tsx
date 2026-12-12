import { formatCredits } from '../../data_layer/tournaments'
import type {
  PrizePeriod,
  TournamentDetail,
  TournamentPrize,
} from '../../types/tournament.types'
import { formatCurrency, toMajorUnits } from '../../utils/functions'

const place = (p: TournamentPrize) =>
  p.rankFrom === p.rankTo ? `#${p.rankFrom}` : `#${p.rankFrom}–${p.rankTo}`

const amount = (p: TournamentPrize) =>
  `${formatCurrency(toMajorUnits(p.amountKobo))}${p.kind === 'BONUS_CREDIT' ? ' bonus' : ''}${
    p.rankTo > p.rankFrom ? ' each' : ''
  }`

const PERIODS: { id: PrizePeriod; title: string }[] = [
  { id: 'WEEKLY', title: 'Every week' },
  { id: 'FINAL', title: 'At the end' },
]

/** Prize bands for each period, with what it takes to qualify. */
export const PrizesCard = ({ t }: { t: TournamentDetail }) => {
  const groups = PERIODS.map((g) => ({
    ...g,
    prizes: t.prizes
      .filter((p) => p.period === g.id)
      .sort((a, b) => a.rankFrom - b.rankFrom),
    qualify: g.id === 'WEEKLY' ? t.rules.weeklyQualifyPicks : t.rules.finalQualifyPicks,
  })).filter((g) => g.prizes.length)
  if (!groups.length) return null

  return (
    <section className='flex flex-col gap-4 rounded-2xl border border-border bg-white p-4'>
      <h2 className='text-base font-bold text-black'>Prizes</h2>
      {groups.map((g) => (
        <div key={g.id} className='flex flex-col gap-2'>
          <div className='flex items-baseline justify-between gap-2'>
            <span className='text-sm font-bold text-black'>{g.title}</span>
            <span className='text-[11px] text-neutral-10'>
              {g.qualify} settled picks to qualify
            </span>
          </div>
          <div className='flex flex-col gap-1.5'>
            {g.prizes.map((p) => (
              <div
                key={`${p.rankFrom}-${p.rankTo}`}
                className='flex items-center justify-between gap-3 rounded-lg bg-hover px-3 py-2 text-sm'
              >
                <span className='font-semibold text-neutral-10'>{place(p)}</span>
                <span className='font-bold text-black'>{amount(p)}</span>
              </div>
            ))}
          </div>
        </div>
      ))}
      <p className='text-[11px] leading-relaxed text-neutral-10'>
        Places count qualified players only. Cash prizes go to your winnings
        balance and bonus credit to your trading balance, once your ID is
        verified.
      </p>
    </section>
  )
}

/** How the game works, from the tournament's own rules. */
export const RulesCard = ({ t }: { t: TournamentDetail }) => {
  const r = t.rules
  const items = [
    `Join and get ${formatCredits(r.startingCredits)} free.`,
    `Stake 1 to ${r.maxStake.toLocaleString('en-NG')} credits on a question at the market’s current odds. One pick per question, and it can’t be changed.`,
    `A right pick returns your stake ÷ the chance, up to ${r.maxPayoutMultiple}× your stake.`,
    `Running low? Below ${formatCredits(r.topUpBelow)}, you get a free top-up to ${formatCredits(r.topUpTo)}, once a ${r.topUpEvery === 'DAILY' ? 'day' : 'week'}.`,
    'The leaderboard ranks net winnings: credits won minus credits staked. Ties go to whoever won more picks.',
    'Cancelled questions refund every stake.',
  ]
  return (
    <section className='flex flex-col gap-3 rounded-2xl border border-border bg-white p-4'>
      <h2 className='text-base font-bold text-black'>How it works</h2>
      <ol className='flex flex-col gap-2.5'>
        {items.map((text, i) => (
          <li key={i} className='flex gap-3 text-sm leading-relaxed text-neutral-10'>
            <span className='flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand-green text-[11px] font-bold text-[#000000]'>
              {i + 1}
            </span>
            <span>{text}</span>
          </li>
        ))}
      </ol>
      <p className='rounded-lg bg-hover px-3 py-2 text-xs font-semibold text-black'>
        Free to play. Credits have no cash value and can’t be bought.
      </p>
    </section>
  )
}
