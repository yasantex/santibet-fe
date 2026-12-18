import { HugeiconsIcon } from '@hugeicons/react'
import type { BetKind } from '../../types/bet.types'
import { BET_KIND_HINT, BET_KIND_LABEL } from '../../utils/betKind'
import { TERM_TIPS } from '../../utils/glossary'
import InfoTip from '../globals/InfoTip'
import {
  ArrowDataTransferHorizontalIcon,
  CheckmarkCircle02Icon,
  Home01Icon,
  Target02Icon,
} from '@hugeicons/core-free-icons'

/** House = SantiBet takes the other side; Prediction = the legacy slip (pool,
 *  hedged, Kalshi markets); Exchange = customers bet against each other. */
export type BookMode = 'house' | 'prediction' | 'exchange'

const BOOK_MODES: Record<
  BookMode,
  { title: string; subtitle: string; tip: string; icon: typeof Target02Icon }
> = {
  house: {
    title: 'Against the House',
    subtitle: 'Bet directly with SantiBet • Instant bet',
    tip: TERM_TIPS.house,
    icon: Home01Icon,
  },
  prediction: {
    title: 'Prediction',
    subtitle: 'Bet on the result • Instant',
    tip: TERM_TIPS.prediction,
    icon: Target02Icon,
  },
  exchange: {
    title: 'Peer',
    subtitle: 'Bet with other customers • Better prices',
    tip: TERM_TIPS.peer,
    icon: ArrowDataTransferHorizontalIcon,
  },
}

/** The Prediction card named for what it really is, when the market says. */
const PREDICTION_AS: Partial<
  Record<BetKind, { title: string; subtitle: string; tip: string }>
> = {
  POOL: {
    title: BET_KIND_LABEL.POOL,
    subtitle: 'Share of the pool • Odds change until close',
    tip: BET_KIND_HINT.POOL,
  },
  FIXED_ODDS: {
    title: BET_KIND_LABEL.FIXED_ODDS,
    subtitle: 'Payout set when you bet • Instant',
    tip: BET_KIND_HINT.FIXED_ODDS,
  },
}

/**
 * The ways to bet on a market, as large cards above its outcomes. Shown only
 * when there's more than one. `predictionKind` (from the market's `betTypes`)
 * names the Prediction card "Pool" or "Fixed odds".
 */
const BookModeCards = ({
  modes,
  value,
  onChange,
  predictionKind,
}: {
  modes: BookMode[]
  value: BookMode
  onChange: (mode: BookMode) => void
  predictionKind?: BetKind | null
}) =>
  modes.length < 2 ? null : (
    <div className='grid grid-cols-2 gap-3'>
      {modes.map((mode) => {
        const m =
          mode === 'prediction' && predictionKind && PREDICTION_AS[predictionKind]
            ? { ...BOOK_MODES[mode], ...PREDICTION_AS[predictionKind] }
            : BOOK_MODES[mode]
        const active = value === mode
        return (
          <button
            key={mode}
            type='button'
            aria-pressed={active}
            onClick={() => onChange(mode)}
            className={`relative flex items-center gap-3 rounded-2xl border-2 px-4 py-3 text-left transition-colors ${
              active
                ? 'border-brand-green bg-brand-green text-black dark:text-text-black!'
                : 'border-border bg-card text-black hover:border-neutral-10/40'
            }`}
          >
            <HugeiconsIcon icon={m.icon} size={26} className='hidden shrink-0 sm:block' />
            <span className='min-w-0 flex-1'>
              <span className='flex items-center gap-1.5 text-base font-bold md:text-lg'>
                {m.title}
                <InfoTip text={m.tip} label={`What ${m.title} means`} size={15} />
              </span>
              <span
                className={`block text-xs ${
                  active ? 'text-black/70 dark:text-text-black/70!' : 'text-neutral-10'
                }`}
              >
                {m.subtitle}
              </span>
            </span>
            {active && (
              <HugeiconsIcon
                icon={CheckmarkCircle02Icon}
                size={22}
                className='hidden shrink-0 sm:block'
              />
            )}
          </button>
        )
      })}
    </div>
  )

export default BookModeCards
