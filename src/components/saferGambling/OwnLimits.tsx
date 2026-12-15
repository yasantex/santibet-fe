import { useState } from 'react'
import { Button } from '../globals/Button'
import { useOwnLimits, useSetOwnLimit } from '../../data_layer/house'
import { betError } from '../../utils/house'
import { formatMinor } from '../../utils/exchange'
import { formatDate, toMinorUnits } from '../../utils/functions'
import { showSuccessToast, showWarningToast } from '../../utils/toastUtils'
import type { OwnLimit, OwnLimitKind } from '../../types/house.types'

const ALL_KINDS: OwnLimitKind[] = [
  'DEPOSIT_DAY',
  'DEPOSIT_WEEK',
  'DEPOSIT_MONTH',
  'LOSS_DAY',
  'LOSS_WEEK',
  'LOSS_MONTH',
  'TIME_DAY',
]

const GROUPS: { title: string; note: string; kinds: OwnLimitKind[] }[] = [
  {
    title: 'Deposit limits',
    note: 'The most you can deposit in a day, week or month.',
    kinds: ['DEPOSIT_DAY', 'DEPOSIT_WEEK', 'DEPOSIT_MONTH'],
  },
  {
    title: 'Loss limits',
    note: 'Your stakes (and fees) minus what came back to you: winnings, cash-outs and refunds.',
    kinds: ['LOSS_DAY', 'LOSS_WEEK', 'LOSS_MONTH'],
  },
  {
    title: 'Daily betting time',
    note: 'Starts at your first bet of the day. When it runs out, new bets stop until midnight. You stay signed in.',
    kinds: ['TIME_DAY'],
  },
]

const KIND_LABEL: Record<OwnLimitKind, string> = {
  DEPOSIT_DAY: 'Daily',
  DEPOSIT_WEEK: 'Weekly',
  DEPOSIT_MONTH: 'Monthly',
  LOSS_DAY: 'Daily',
  LOSS_WEEK: 'Weekly',
  LOSS_MONTH: 'Monthly',
  TIME_DAY: 'Each day',
}

const isTime = (kind: OwnLimitKind) => kind === 'TIME_DAY'

/** "2 h 30 min", "45 min". */
const minutesText = (raw: string) => {
  const m = Number(raw)
  const h = Math.floor(m / 60)
  const rest = m % 60
  return [h && `${h} h`, rest && `${rest} min`].filter(Boolean).join(' ') || '0 min'
}

const valueText = (kind: OwnLimitKind, value: string | null) =>
  value == null ? 'No limit' : isTime(kind) ? minutesText(value) : formatMinor(value)

/** What the player typed, as the API wants it, or an error. */
const parseInput = (kind: OwnLimitKind, raw: string): { value: string } | { error: string } => {
  const n = Number(raw)
  if (!raw.trim() || !Number.isFinite(n) || n <= 0) return { error: 'Enter an amount above 0' }
  if (isTime(kind)) {
    if (!Number.isInteger(n) || n > 1440) return { error: 'Enter whole minutes, 1 to 1440 (24 hours)' }
    return { value: String(n) }
  }
  return { value: String(toMinorUnits(n)) }
}

const LimitRow = ({ kind, limit }: { kind: OwnLimitKind; limit?: OwnLimit }) => {
  const { mutateAsync: save, isPending } = useSetOwnLimit()
  const [editing, setEditing] = useState(false)
  const [input, setInput] = useState('')
  const [error, setError] = useState('')
  const value = limit?.value ?? null
  const pending = limit?.pending ?? null

  const submit = async (next: string | null) => {
    setError('')
    try {
      const res = await save({ kind, value: next })
      setEditing(false)
      setInput('')
      if (res.waited && res.appliesAt) {
        showSuccessToast(
          next == null
            ? `To protect you, this limit is removed on ${formatDate(res.appliesAt)}.`
            : `To protect you, a higher limit starts on ${formatDate(res.appliesAt)}.`,
        )
      } else {
        showSuccessToast(next == null ? 'Limit removed' : 'Limit set. It applies now.')
      }
    } catch (err) {
      const e = betError(err, 'Unable to save this limit')
      if (editing) setError(e.message)
      else showWarningToast(e.message)
    }
  }

  const onSave = () => {
    const parsed = parseInput(kind, input)
    if ('error' in parsed) return setError(parsed.error)
    void submit(parsed.value)
  }

  return (
    <div className='flex flex-col gap-2 rounded-xl bg-white px-3 py-2.5'>
      <div className='flex items-center justify-between gap-3'>
        <div className='min-w-0'>
          <p className='text-xs text-neutral-10'>{KIND_LABEL[kind]}</p>
          <p className='text-sm font-semibold text-black'>{valueText(kind, value)}</p>
          {pending && (
            <p className='text-xs text-warning'>
              {pending.value == null
                ? `Removed on ${formatDate(pending.from)}`
                : `Changes to ${valueText(kind, pending.value)} on ${formatDate(pending.from)}`}
            </p>
          )}
        </div>
        {!editing && (
          <div className='flex shrink-0 gap-2'>
            {value != null && (
              <button
                type='button'
                disabled={isPending || pending?.value === null}
                onClick={() => void submit(null)}
                className='rounded-full px-3 py-1 text-xs font-semibold text-neutral-10 hover:bg-hover disabled:opacity-50'
              >
                Remove
              </button>
            )}
            <button
              type='button'
              onClick={() => {
                setEditing(true)
                setError('')
              }}
              className='rounded-full bg-brand-green/15 px-3 py-1 text-xs font-semibold text-black hover:bg-brand-green/25'
            >
              {value == null ? 'Set' : 'Change'}
            </button>
          </div>
        )}
      </div>

      {editing && (
        <div className='flex flex-col gap-2'>
          <div className='flex items-center gap-1 rounded-lg border border-border px-3'>
            {!isTime(kind) && <span className='text-sm text-neutral-10'>₦</span>}
            <input
              autoFocus
              inputMode={isTime(kind) ? 'numeric' : 'decimal'}
              value={input}
              onChange={(e) => {
                setInput(e.target.value.replace(isTime(kind) ? /[^\d]/g : /[^\d.]/g, ''))
                if (error) setError('')
              }}
              onKeyDown={(e) => e.key === 'Enter' && onSave()}
              placeholder={isTime(kind) ? 'Minutes, e.g. 120' : 'Amount'}
              className='w-full min-w-0 bg-transparent py-2 text-sm text-black outline-none'
            />
            {isTime(kind) && <span className='text-sm text-neutral-10'>min</span>}
          </div>
          <div className='flex items-center gap-2'>
            <Button
              type='button'
              text='Save'
              variation='primary'
              size='medium'
              className='flex-1'
              loading={isPending}
              onClick={onSave}
            />
            <button
              type='button'
              onClick={() => {
                setEditing(false)
                setInput('')
                setError('')
              }}
              className='px-2 text-xs font-semibold text-neutral-10 hover:text-black'
            >
              Cancel
            </button>
          </div>
          {error && <p className='text-xs font-medium text-error'>{error}</p>}
        </div>
      )}
    </div>
  )
}

/**
 * "My limits": deposit, loss and daily-time limits the player sets on
 * themselves (PR #419). Lowering or adding a limit applies at once; raising
 * or removing one waits (24 hours by default) and the old limit holds.
 */
const OwnLimits = () => {
  const { data, isLoading, isError } = useOwnLimits()
  const offered = new Set(data?.kinds?.length ? data.kinds : ALL_KINDS)
  const byKind = new Map((data?.data ?? []).map((l) => [l.kind, l]))

  return (
    <section className='flex flex-col gap-4 rounded-2xl bg-card p-5'>
      <div className='flex flex-col gap-1'>
        <h2 className='text-base font-bold text-black'>My limits</h2>
        <p className='text-sm text-neutral-10'>
          Lowering a limit, or setting a new one, applies straight away. To protect you,
          raising or removing a limit is delayed, usually by 24 hours, and your current
          limit holds until then. Days start at midnight, weeks on Monday and months on the 1st (Lagos time).
        </p>
      </div>

      {isLoading ? (
        <div className='h-40 animate-pulse rounded-lg bg-hover' />
      ) : isError ? (
        <p className='text-sm text-neutral-10'>Your limits couldn’t be loaded. Try again later.</p>
      ) : (
        GROUPS.map((g) => {
          const kinds = g.kinds.filter((k) => offered.has(k))
          if (!kinds.length) return null
          return (
            <div key={g.title} className='flex flex-col gap-2'>
              <div>
                <h3 className='text-sm font-semibold text-black'>{g.title}</h3>
                <p className='text-xs text-neutral-10'>{g.note}</p>
              </div>
              <div className='grid grid-cols-1 gap-2 sm:grid-cols-3'>
                {kinds.map((k) => (
                  <LimitRow key={k} kind={k} limit={byKind.get(k)} />
                ))}
              </div>
            </div>
          )
        })
      )}

      <p className='text-xs text-neutral-10'>
        Limits never stop you cashing out, cancelling an order or withdrawing.
      </p>
    </section>
  )
}

export default OwnLimits
