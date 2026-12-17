import { HugeiconsIcon } from '@hugeicons/react'
import { GiftIcon } from '@hugeicons/core-free-icons'
import type { CurrentBonus } from '../../types/bonus.types'
import {
  EXCHANGE_BONUS_WIN_COPY,
  bonusWhereCopy,
  bonusWinningsCapCopy,
  formatKobo,
} from '../../utils/bonus'

const daysLeftText = (b: CurrentBonus) =>
  b.daysLeft == null
    ? null
    : b.daysLeft <= 0
      ? 'ends today'
      : `${b.daysLeft} day${b.daysLeft === 1 ? '' : 's'} left`

/**
 * "Use bonus" on the Exchange slip, with a picker when the player holds more
 * than one bonus that can bet. The list is `GET /bonuses/awards` with status
 * ACTIVE, earliest expiry first. With no pick, the server pays with the first
 * bonus allowed on this market, which may not be the first in the list: the
 * slip passes the one the quote names. One bonus pays the whole stake: no
 * mixing bonuses, or bonus and cash, in one bet.
 */
const ExchangeBonusPicker = ({
  bonuses,
  on,
  onToggle,
  pickedId,
  onPick,
  disabledReason,
  payingTitle,
}: {
  bonuses: CurrentBonus[]
  on: boolean
  onToggle: (on: boolean) => void
  /** The bonus that pays: the player's pick, else the one the quote named. */
  pickedId: string | null
  onPick: (id: string) => void
  /** Why bonus can't be used on this slip right now (e.g. this outcome). */
  disabledReason?: string | null
  /** The paying bonus's title as the quote gave it. */
  payingTitle?: string | null
}) => {
  if (bonuses.length === 0) return null
  const picked = bonuses.find((b) => b.id === pickedId) ?? bonuses[0]
  const checked = on
  const cap = bonusWinningsCapCopy(picked)

  return (
    <div className='flex flex-col gap-2 rounded-lg border border-brand-green/40 bg-surface-success/40 px-3 py-2.5'>
      <label className='flex cursor-pointer items-center gap-2.5'>
        <HugeiconsIcon icon={GiftIcon} size={18} className='shrink-0 text-success' />
        <span className='flex min-w-0 flex-1 flex-col'>
          <span className='text-sm font-semibold text-black'>Use bonus</span>
          <span className='truncate text-xs text-neutral-10'>
            {bonuses.length === 1
              ? `${formatKobo(picked.balanceKobo)} bonus credit · ${picked.title}`
              : `${bonuses.length} bonuses to choose from`}
          </span>
        </span>
        <span className='relative shrink-0'>
          <input
            type='checkbox'
            className='peer sr-only'
            checked={checked}
            onChange={(e) => onToggle(e.target.checked)}
            aria-label='Use bonus credit for this bet'
          />
          <span
            className={`block h-5 w-11 rounded-full transition-colors ${
              checked ? 'bg-brand-green' : 'bg-plain'
            }`}
          />
          <span
            className={`absolute top-0.5 left-1 h-4 w-4 rounded-full transition-transform ${
              checked ? 'translate-x-5 bg-surface-base' : 'bg-track'
            }`}
          />
        </span>
      </label>

      {checked && bonuses.length > 1 && (
        <div role='radiogroup' aria-label='Bonus to pay with' className='flex flex-col gap-1'>
          {bonuses.map((b) => {
            const active = b.id === picked.id
            const left = daysLeftText(b)
            return (
              <button
                key={b.id}
                type='button'
                role='radio'
                aria-checked={active}
                onClick={() => onPick(b.id)}
                className={`flex items-center justify-between gap-2 rounded-md border px-2.5 py-1.5 text-left text-xs transition-colors ${
                  active
                    ? 'border-success bg-white font-semibold text-black'
                    : 'border-transparent text-neutral-10 hover:text-black'
                }`}
              >
                <span className='min-w-0 truncate'>{b.display?.title || b.title}</span>
                <span className='shrink-0'>
                  {formatKobo(b.balanceKobo)}
                  {left && <span className='font-normal text-neutral-10'> · {left}</span>}
                </span>
              </button>
            )
          })}
        </div>
      )}

      {checked &&
        (disabledReason ? (
          <p className='rounded-md bg-warning/10 px-2.5 py-2 text-xs font-medium text-warning'>
            {disabledReason}
          </p>
        ) : (
          <div className='flex flex-col gap-1 text-xs text-neutral-10'>
            <p>
              Paid with{' '}
              <span className='font-semibold text-black'>
                {payingTitle || picked.display?.title || picked.title}
              </span>
              . {EXCHANGE_BONUS_WIN_COPY}
            </p>
            <p>{bonusWhereCopy(picked.rules.marketKinds)}</p>
            {cap && <p className='font-medium text-black'>{cap}</p>}
          </div>
        ))}
    </div>
  )
}

export default ExchangeBonusPicker
