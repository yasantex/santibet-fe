import { useState } from 'react'
import { Button } from '../components/globals/Button'
import ConfirmationModal from '../components/globals/ConfirmationModal'
import OwnLimits from '../components/saferGambling/OwnLimits'
import { useResponsibleGambling, useSelfExclude } from '../data_layer/house'
import { formatMinor } from '../utils/exchange'
import { betError } from '../utils/house'
import { formatDate } from '../utils/functions'
import { showSuccessToast, showWarningToast } from '../utils/toastUtils'
import type { SelfExclusionPeriod } from '../types/house.types'

const PERIOD_LABELS: Record<SelfExclusionPeriod, string> = {
  '24h': '24 hours',
  '7d': '7 days',
  '30d': '30 days',
  '6m': '6 months',
  '1y': '1 year',
  permanent: 'Permanently',
}
const DEFAULT_PERIODS = Object.keys(PERIOD_LABELS) as SelfExclusionPeriod[]

const LIMIT_LABELS: Record<string, string> = {
  stakePerBet: 'Stake per bet',
  purchasesPerMarket: 'Per market',
  purchasesPerEvent: 'Per match or event',
  payoutPerOutcome: 'Payout per selection',
  outstandingExposure: 'Open bets in total',
  dailyStake: 'Daily stakes',
  weeklyStake: 'Weekly stakes',
  monthlyStake: 'Monthly stakes',
}

/** "stakePerBetMinor" / "STAKE_PER_BET" → a readable label. */
const limitLabel = (key: string) => {
  const base = key.replace(/Minor$|Kobo$/i, '')
  const camel = base.toLowerCase().replace(/_([a-z])/g, (_, c: string) => c.toUpperCase())
  return (
    LIMIT_LABELS[base] ??
    LIMIT_LABELS[camel] ??
    base.replace(/[_-]/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase()
  )
}

/**
 * Safer gambling: the player's own limits, the limits SantiBet sets on the
 * account, and self-exclusion.
 * A self-exclusion starts at once and can't be lifted or shortened; balances
 * stay withdrawable throughout.
 */
const ResponsibleGambling = () => {
  const { data, isLoading } = useResponsibleGambling()
  const { mutateAsync: exclude, isPending } = useSelfExclude()
  const [period, setPeriod] = useState<SelfExclusionPeriod | null>(null)
  const [reason, setReason] = useState('')
  const [confirming, setConfirming] = useState(false)

  const periods = data?.periods?.length ? data.periods : DEFAULT_PERIODS
  const limits = Object.entries(data?.limits ?? {})
  const exclusion = data?.selfExclusion
  const excluded = !!exclusion && (exclusion.active ?? !!(exclusion.until || exclusion.permanent))

  const confirm = async () => {
    if (!period) return
    try {
      await exclude({ period, reason: reason.trim() || undefined })
      showSuccessToast('Self-exclusion started')
      setConfirming(false)
      setPeriod(null)
      setReason('')
    } catch (err) {
      showWarningToast(betError(err, 'Unable to start self-exclusion').message)
      setConfirming(false)
    }
  }

  return (
    <main className='flex w-full flex-col gap-6'>
      <h1 className='text-[18px] font-bold text-black md:text-[28px]'>Safer Gambling</h1>

      <OwnLimits />

      <section className='flex flex-col gap-3 rounded-2xl bg-card p-5'>
        <h2 className='text-base font-bold text-black'>Betting limits on your account</h2>
        {isLoading ? (
          <div className='h-24 animate-pulse rounded-lg bg-hover' />
        ) : limits.length === 0 ? (
          <p className='text-sm text-neutral-10'>No betting limits are set on your account.</p>
        ) : (
          <dl className='grid grid-cols-1 gap-x-6 gap-y-2 sm:grid-cols-2'>
            {limits.map(([key, value]) => (
              <div key={key} className='flex justify-between gap-3 text-sm'>
                <dt className='capitalize text-neutral-10'>{limitLabel(key)}</dt>
                <dd className='font-semibold text-black'>
                  {value == null ? 'No limit' : formatMinor(value)}
                </dd>
              </div>
            ))}
          </dl>
        )}
        <p className='text-xs text-neutral-10'>
          These are set by SantiBet. To change one, contact support.
        </p>
      </section>

      <section className='flex flex-col gap-4 rounded-2xl bg-card p-5'>
        <h2 className='text-base font-bold text-black'>Take a break (self-exclusion)</h2>
        {excluded ? (
          <p className='rounded-lg bg-warning/10 px-3 py-2 text-sm font-medium text-black'>
            {exclusion?.permanent
              ? 'You’re self-excluded permanently. Contact support to review this.'
              : `You’re self-excluded until ${exclusion?.until ? formatDate(exclusion.until) : 'the end of your chosen period'}.`}{' '}
            You can still withdraw your balance.
          </p>
        ) : (
          <p className='text-sm text-neutral-10'>
            Stop yourself from betting for a while. It starts straight away and
            can’t be cancelled or shortened. You can still withdraw your balance.
          </p>
        )}
        <div className='grid grid-cols-2 gap-2 sm:grid-cols-3'>
          {periods.map((p) => (
            <button
              key={p}
              type='button'
              onClick={() => setPeriod(p)}
              className={`rounded-xl border-2 px-3 py-2.5 text-sm font-semibold transition-colors ${
                period === p
                  ? 'border-brand-green bg-brand-green text-black dark:text-text-black!'
                  : 'border-transparent bg-white text-black hover:border-border'
              }`}
            >
              {PERIOD_LABELS[p] ?? p}
            </button>
          ))}
        </div>
        <textarea
          value={reason}
          onChange={(e) => setReason(e.target.value.slice(0, 500))}
          placeholder='Reason (optional)'
          rows={2}
          className='w-full rounded-lg bg-white px-3 py-2 text-sm text-black outline-none'
        />
        <Button
          type='button'
          text={period ? `Exclude me for ${PERIOD_LABELS[period].toLowerCase()}` : 'Choose a period'}
          variation='primary'
          size='large'
          className='w-full sm:w-fit sm:px-8'
          disabled={!period}
          onClick={() => setConfirming(true)}
        />
      </section>

      <ConfirmationModal
        open={confirming}
        title='Start self-exclusion?'
        description={`You won’t be able to bet ${
          period === 'permanent' ? 'until support reviews your account' : `for ${period ? PERIOD_LABELS[period].toLowerCase() : ''}`
        }. This starts now and can’t be undone or shortened.`}
        confirmText='Start self-exclusion'
        isConfirming={isPending}
        confirmingText='Starting…'
        onClose={() => setConfirming(false)}
        onConfirm={confirm}
      />
    </main>
  )
}

export default ResponsibleGambling
