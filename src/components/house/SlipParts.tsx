import type { ReactNode } from 'react'
import { NAIRA, formatCurrency, sanitizeAmount } from '../../utils/functions'
import InfoTip from '../globals/InfoTip'

/** Quick stakes, as on the design's slip. */
const QUICK_STAKES = [100, 200, 500, 1000]

/** "Bet slip | My bets" at the top of a slip. */
export const SlipTabs = ({
  value,
  onChange,
  slipCount,
  mineCount,
}: {
  value: 'slip' | 'mine'
  onChange: (v: 'slip' | 'mine') => void
  slipCount: number
  mineCount: number
}) => (
  <div className='grid grid-cols-2 gap-1 rounded-xl bg-hover p-1'>
    {(
      [
        ['slip', slipCount > 0 ? `Bet slip (${slipCount})` : 'Bet slip'],
        ['mine', mineCount > 0 ? `My bets (${mineCount})` : 'My bets'],
      ] as const
    ).map(([v, text]) => (
      <button
        key={v}
        type='button'
        onClick={() => onChange(v)}
        className={`rounded-lg py-2 text-sm font-semibold transition-colors ${
          value === v ? 'bg-white text-black shadow-sm' : 'text-neutral-10 hover:text-black'
        }`}
      >
        {text}
      </button>
    ))}
  </div>
)

/** Label + right-aligned value, with an optional hint under the label and an
 *  optional info icon (`tip`) saying what the term means. */
export const Line = ({
  label,
  value,
  hint,
  tip,
  tone = 'text-black',
  big,
}: {
  label: ReactNode
  value: string
  hint?: string
  tip?: string
  tone?: string
  big?: boolean
}) => (
  <div className='flex justify-between gap-3'>
    <span className={big ? `font-medium ${tone}` : 'text-neutral-10'}>
      {label}
      {tip && (
        <>
          {' '}
          <InfoTip text={tip} label={typeof label === 'string' ? `What ${label} means` : undefined} />
        </>
      )}
      {hint && (
        <span className='block text-[11px] font-normal text-placeholder'>{hint}</span>
      )}
    </span>
    <span className={`shrink-0 text-right font-bold ${big ? 'text-lg' : ''} ${tone}`}>
      {value}
    </span>
  </div>
)

/** Stake box with the quick stakes under it. */
export const StakeField = ({
  label = 'Stake',
  value,
  onChange,
  available,
  invalid,
  tip,
}: {
  label?: string
  value: string
  onChange: (v: string) => void
  /** Naira; shown under the label when signed in. */
  available?: number | null
  invalid?: boolean
  /** What the label means, behind an info icon. */
  tip?: string
}) => {
  const n = Number(value) || 0
  return (
    <div className='flex flex-col gap-2'>
      <div className='flex items-center justify-between gap-3'>
        <span className='text-sm font-medium text-black'>
          {label}
          {tip && (
            <>
              {' '}
              <InfoTip text={tip} label={`What ${label} means`} />
            </>
          )}
          {available != null && (
            <span className='block text-[11px] font-normal text-neutral-10'>
              Available {formatCurrency(available)}
            </span>
          )}
        </span>
        <div
          className={`flex w-40 items-center rounded-lg border-2 bg-white px-3 py-2 ${
            invalid ? 'border-error' : 'border-transparent focus-within:border-black'
          }`}
        >
          <span className='text-sm font-bold text-black'>{NAIRA}</span>
          <input
            type='text'
            inputMode='decimal'
            value={value}
            onChange={(e) => onChange(sanitizeAmount(e.target.value))}
            placeholder='0'
            aria-label={label}
            className='w-full bg-transparent px-1 text-right text-sm font-bold text-black outline-none'
          />
        </div>
      </div>
      <div className='grid grid-cols-4 gap-1.5'>
        {QUICK_STAKES.map((v) => (
          <button
            key={v}
            type='button'
            // Adds to the stake, as on the other slips.
            onClick={() => onChange(String(n + v))}
            className='rounded-lg bg-white py-1.5 text-xs font-semibold text-neutral-10 transition-colors hover:text-black'
          >
            +{NAIRA}
            {v.toLocaleString()}
          </button>
        ))}
      </div>
    </div>
  )
}

/** Small banner (warning / error / info). */
export const Notice = ({
  tone = 'warning',
  children,
}: {
  tone?: 'warning' | 'error' | 'info'
  children: ReactNode
}) => (
  <div
    className={`rounded-lg px-3 py-2 text-xs font-medium ${
      tone === 'error'
        ? 'bg-error-bg text-error'
        : tone === 'info'
          ? 'bg-white text-black'
          : 'bg-warning/10 text-black'
    }`}
  >
    {children}
  </div>
)
