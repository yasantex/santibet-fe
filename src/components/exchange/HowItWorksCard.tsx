import { useState } from 'react'
import { HugeiconsIcon } from '@hugeicons/react'
import {
  ArrowDataTransferHorizontalIcon,
  Home01Icon,
  InformationCircleIcon,
  Target02Icon,
  Tick02Icon,
} from '@hugeicons/core-free-icons'
import type { BookMode } from './BookModeCards'

const POINTS: Record<BookMode, string[]> = {
  house: [
    'Bet directly with SantiBet',
    'Instant confirmation',
    'Fixed payout, shown before you bet (subject to limits)',
    'Charges are taken from profit only, and itemised',
  ],
  prediction: [
    'Bet on the result straight from your slip',
    'Instant confirmation',
    'See your estimated payout before you bet',
    'Cash out where the market allows it',
  ],
  exchange: [
    'Bet with other customers',
    'Buy shares, or sell the ones you hold',
    'Often better prices',
    'Bet matched when a counterparty is found',
    'Commission only on profit',
  ],
}

/** The side card that explains both ways to bet, one tab each. */
const TABS: Record<BookMode, [string, typeof Target02Icon]> = {
  house: ['Against the House', Home01Icon],
  prediction: ['Prediction', Target02Icon],
  exchange: ['Exchange', ArrowDataTransferHorizontalIcon],
}

const HowItWorksCard = ({
  modes,
  initial,
  backLay,
}: {
  modes: BookMode[]
  initial?: BookMode
  /** Sports Exchange (back and lay) rather than the share Exchange. */
  backLay?: boolean
}) => {
  const [tab, setTab] = useState<BookMode>(initial ?? modes[0])
  const points =
    tab === 'exchange' && backLay
      ? POINTS.exchange.map((p) =>
          p === 'Buy shares, or sell the ones you hold' ? 'Back (buy) or Lay (sell) odds' : p,
        )
      : POINTS[tab]
  return (
    <section className='flex flex-col gap-3 rounded-2xl border border-border bg-card p-4'>
      <h3 className='flex items-center gap-2 text-sm font-bold text-black'>
        <HugeiconsIcon icon={InformationCircleIcon} size={18} />
        How it works
      </h3>
      <div className='grid grid-cols-2 gap-2'>
        {modes.map((value) => {
          const [label, icon] = TABS[value]
          return (
            <button
              key={value}
              type='button'
              onClick={() => setTab(value)}
              className={`flex flex-col items-center gap-1 rounded-xl border-2 py-2 text-xs font-semibold transition-colors ${
                tab === value
                  ? 'border-brand-green bg-white text-black'
                  : 'border-transparent bg-white/60 text-neutral-10 hover:text-black'
              }`}
            >
              <HugeiconsIcon icon={icon} size={20} />
              {label}
            </button>
          )
        })}
      </div>
      <ul className='flex flex-col gap-2'>
        {points.map((p) => (
          <li key={p} className='flex gap-2 text-xs text-black'>
            <HugeiconsIcon icon={Tick02Icon} size={16} className='shrink-0 text-success' />
            {p}
          </li>
        ))}
      </ul>
    </section>
  )
}

export default HowItWorksCard
