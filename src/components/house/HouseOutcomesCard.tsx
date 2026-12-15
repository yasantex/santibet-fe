import { HugeiconsIcon } from '@hugeicons/react'
import { InformationCircleIcon } from '@hugeicons/core-free-icons'
import TeamLogo from '../markets/TeamLogo'
import { LiveBadge } from '../markets/LiveBits'
import { useOddsFormat } from '../../hooks/useOddsFormat'
import { bookOutcomeLabel, suspensionText } from '../../utils/house'
import { findTeam, outcomeTone, TONE_STYLES } from '../../utils/marketDisplay'
import type { UiMarket } from '../../types/market.types'
import type { MarketBookView } from '../../types/house.types'

/**
 * A market's House prices as tiles (as on the design): each outcome with its
 * odds, or chance in percentage mode. Tapping one puts it in the slip.
 */
const HouseOutcomesCard = ({
  title,
  market,
  book,
  selectedOutcomeId,
  onSelect,
}: {
  title: string
  market: UiMarket
  book: MarketBookView
  selectedOutcomeId?: string
  onSelect: (outcomeId: string) => void
}) => {
  const { format } = useOddsFormat()
  const open = book.status === 'OPEN'
  return (
    <section className='flex flex-col gap-3 rounded-2xl border border-border bg-card p-4'>
      <div className='flex items-center justify-between gap-2'>
        <div className='flex items-center gap-2'>
          <h2 className='text-base font-bold text-black'>{title}</h2>
          <span
            title='Bet directly with SantiBet at these odds. Your payout is fixed when the bet is accepted.'
            className='text-neutral-10'
          >
            <HugeiconsIcon icon={InformationCircleIcon} size={16} />
          </span>
        </div>
        <span className='flex items-center gap-2'>
          {book.isLive && <LiveBadge />}
          <span className='rounded-full bg-brand-green px-3 py-1 text-xs font-semibold text-black dark:text-text-black!'>
            Against the House
          </span>
        </span>
      </div>
      {!open && (
        <p className='rounded-lg bg-warning/10 px-3 py-2 text-xs font-medium text-black'>
          {suspensionText(book.suspensionReason)}.
        </p>
      )}
      <div
        className={`grid gap-2 ${book.outcomes.length === 3 ? 'grid-cols-3' : 'grid-cols-2'}`}
      >
        {book.outcomes.map((o, i) => {
          const active = o.outcomeId === selectedOutcomeId
          const tone = TONE_STYLES[outcomeTone(market, o.outcomeId, i)]
          const team = findTeam(market.teams, o.label)
          return (
            <button
              key={o.outcomeId}
              type='button'
              disabled={!open || (!o.odds && !o.displayProbability)}
              onClick={() => onSelect(o.outcomeId)}
              className={`flex items-center justify-center gap-2 rounded-xl border-2 px-2 py-3 transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                active ? tone.active : 'border-transparent bg-white hover:border-border'
              }`}
            >
              {team && <TeamLogo team={team} size={28} />}
              <span className='flex min-w-0 flex-col items-center'>
                <span className='max-w-full truncate text-sm font-medium text-black'>
                  {o.label}
                </span>
                <span className='text-xl font-bold text-black'>
                  {bookOutcomeLabel(o, format)}
                </span>
              </span>
            </button>
          )
        })}
      </div>
    </section>
  )
}

export default HouseOutcomesCard
