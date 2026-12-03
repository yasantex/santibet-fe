import { HugeiconsIcon } from '@hugeicons/react'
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
  { title: string; subtitle: string; icon: typeof Target02Icon }
> = {
  house: {
    title: 'Against the House',
    subtitle: 'Bet directly with SantiBet • Instant bet',
    icon: Home01Icon,
  },
  prediction: {
    title: 'Prediction',
    subtitle: 'Bet on the result • Instant',
    icon: Target02Icon,
  },
  exchange: {
    title: 'Exchange',
    subtitle: 'Bet with other customers • Better prices',
    icon: ArrowDataTransferHorizontalIcon,
  },
}

/**
 * The ways to bet on a market, as large cards above its outcomes. Shown only
 * when there's more than one.
 */
const BookModeCards = ({
  modes,
  value,
  onChange,
}: {
  modes: BookMode[]
  value: BookMode
  onChange: (mode: BookMode) => void
}) =>
  modes.length < 2 ? null : (
    <div className='grid grid-cols-2 gap-3'>
      {modes.map((mode) => {
        const m = BOOK_MODES[mode]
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
              <span className='block text-base font-bold md:text-lg'>{m.title}</span>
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
