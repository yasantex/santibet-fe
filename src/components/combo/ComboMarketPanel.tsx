import { HugeiconsIcon } from '@hugeicons/react'
import {
  TicketStarIcon,
  CheckmarkCircle02Icon,
} from '@hugeicons/core-free-icons'
import { useComboSlip, useQuotedComboOdds } from '../../hooks/useComboSlip'
import useMarketOpen from '../../hooks/useMarketOpen'
import {
  findTeam,
  outcomeTone,
  TONE_STYLES,
} from '../../utils/marketDisplay'
import TeamLogo from '../markets/TeamLogo'
import type { UiMarket } from '../../types/market.types'
import { useOddsFormat } from '../../hooks/useOddsFormat'
import { formatOdds } from '../../utils/odds'

/**
 * Right-rail panel on a SPORTS market detail page. Instead of the TradePanel
 * this adds one of this market's outcomes to the bet slip (tap again to remove).
 * The slip itself (opened from the bet slip button) handles stake and placement:
 * one pick places a single bet, picks from several games make a combo, and it
 * enforces one market per event.
 */
const ComboMarketPanel = ({ market }: { market: UiMarket }) => {
  const { priceLabel } = useOddsFormat()
  const combo = useComboSlip()
  const comboOdds = useQuotedComboOdds()
  const selectedOutcomeId = combo.selectedOutcomeIdForMarket(market.id)
  const isOpen = useMarketOpen(market)

  return (
    <div className='flex flex-col gap-4 rounded-2xl border border-border bg-card p-4'>
      <div className='flex items-center gap-2'>
        <span className='flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-green text-black'>
          <HugeiconsIcon icon={TicketStarIcon} size={18} />
        </span>
        <div className='min-w-0'>
          <p className='text-sm font-bold text-black'>Add to bet slip</p>
          <p className='text-xs text-neutral-10'>
            Bet on one outcome, or combine picks across games.
          </p>
        </div>
      </div>

      <div className='flex flex-col gap-2'>
        {market.outcomes.map((o, i) => {
          const tone = outcomeTone(market, o.id, i)
          const active = o.id === selectedOutcomeId
          return (
            <button
              key={o.id}
              type='button'
              // A pick already on the ticket stays tappable so it can be removed.
              disabled={!isOpen && !active}
              onClick={() => combo.toggle(market, o)}
              className={`flex items-center justify-between gap-2 rounded-lg px-4 py-3 text-sm font-bold cursor-pointer transition-all disabled:cursor-not-allowed disabled:opacity-50 ${
                active ? TONE_STYLES[tone].solid : TONE_STYLES[tone].button
              }`}
            >
              <span className='flex min-w-0 items-center gap-1.5'>
                {active && (
                  <HugeiconsIcon
                    icon={CheckmarkCircle02Icon}
                    size={16}
                    className='shrink-0'
                  />
                )}
                <TeamLogo team={findTeam(market.teams, o.label)} size={18} />
                <span className='min-w-0 truncate uppercase'>{o.label}</span>
              </span>
              <span className='shrink-0'>{priceLabel(market, o)}</span>
            </button>
          )
        })}
      </div>

      {!isOpen ? (
        <p className='text-center text-xs font-semibold text-error'>
          Market closed
        </p>
      ) : combo.legCount > 0 ? (
        <p className='text-center text-xs font-semibold text-neutral-10'>
          {combo.legCount} selection{combo.legCount > 1 ? 's' : ''} in your bet
          slip
          {comboOdds > 0
            ? ` · ${formatOdds(comboOdds)}`
            : ''}
        </p>
      ) : (
        <p className='text-center text-xs text-neutral-10'>
          Tap an outcome to add it to your bet slip.
        </p>
      )}

      <p className='text-center text-[11px] text-neutral-10'>
        Combos: one market per event, and every pick must win.
      </p>
    </div>
  )
}

export default ComboMarketPanel
