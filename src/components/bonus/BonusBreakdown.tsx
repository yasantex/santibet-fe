import { Link } from 'react-router'
import { HugeiconsIcon } from '@hugeicons/react'
import { ArrowRight01Icon, Clock01Icon } from '@hugeicons/core-free-icons'
import type { CurrentBonus } from '../../types/bonus.types'
import { bonusStatusMeta, formatKobo, koboToNumber } from '../../utils/bonus'
import { formatDate } from '../../utils/functions'

const expiryText = (bonus: CurrentBonus) => {
  if (bonus.daysLeft != null) {
    return bonus.daysLeft <= 0
      ? 'Ends today'
      : `${bonus.daysLeft} day${bonus.daysLeft === 1 ? '' : 's'} left`
  }
  return bonus.expiresAt ? `Ends ${formatDate(bonus.expiresAt)}` : null
}

/** One bonus: name, status, available credit, credit in open bets, expiry, terms. */
const BonusRow = ({ bonus }: { bonus: CurrentBonus }) => {
  const status = bonusStatusMeta[bonus.status]
  const reserved = koboToNumber(bonus.amounts?.reservedKobo ?? bonus.openBets?.stakeKobo)
  const expiry = expiryText(bonus)
  const termsUrl = bonus.display?.termsUrl
  return (
    <li className='flex flex-col gap-1.5 py-3 first:pt-0 last:pb-0'>
      <div className='flex items-start justify-between gap-3'>
        <span className='min-w-0 truncate text-sm font-semibold text-black'>
          {bonus.display?.title || bonus.title}
        </span>
        <span
          className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold ${status?.className ?? ''}`}
        >
          {status?.label ?? bonus.status}
        </span>
      </div>
      <div className='flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-neutral-10'>
        <span>
          Available{' '}
          <span className='font-semibold text-black'>{formatKobo(bonus.balanceKobo)}</span>
        </span>
        {reserved > 0 && (
          <span>
            In open bets{' '}
            <span className='font-semibold text-black'>{formatKobo(reserved)}</span>
          </span>
        )}
        {expiry && (
          <span className='flex items-center gap-1'>
            <HugeiconsIcon icon={Clock01Icon} size={12} />
            {expiry}
          </span>
        )}
        {termsUrl && (
          <Link
            to={termsUrl}
            className='font-semibold underline underline-offset-2 hover:text-black'
          >
            Terms
          </Link>
        )}
      </div>
    </li>
  )
}

/**
 * The wallet's bonus breakdown: every live bonus with its own balance,
 * reserved credit, expiry and terms, under the total bonus credit. Bonus
 * credit is never cash and never withdrawable.
 */
const BonusBreakdown = ({
  awards,
  totalKobo,
}: {
  awards: CurrentBonus[]
  /** "Total bonus credit" (kobo): `totals.balanceKobo`, = wallet `bonus`. */
  totalKobo: string | number
}) => (
  <section className='flex flex-col gap-3'>
    <div className='flex items-center justify-between gap-3'>
      <div className='flex flex-col'>
        <span className='text-sm text-placeholder'>Total bonus credit</span>
        <span className='text-base font-bold text-black'>{formatKobo(totalKobo)}</span>
        <span className='text-xs text-neutral-10'>
          Kept apart from your cash. Can’t be withdrawn.
        </span>
      </div>
      <Link
        to='/bonuses'
        className='flex shrink-0 items-center gap-0.5 text-xs font-semibold text-black hover:underline'
      >
        Bonus details
        <HugeiconsIcon icon={ArrowRight01Icon} size={14} />
      </Link>
    </div>
    {awards.length > 0 && (
      <ul className='flex flex-col divide-y divide-border/40 rounded-lg border border-border/60 px-3 py-3'>
        {awards.map((b) => (
          <BonusRow key={b.id} bonus={b} />
        ))}
      </ul>
    )}
  </section>
)

export default BonusBreakdown
