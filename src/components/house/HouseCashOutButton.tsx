import { useState } from 'react'
import { useDebounce } from 'use-debounce'
import ModalComponent from '../globals/ModalComponent'
import { Button } from '../globals/Button'
import { Line, Notice } from './SlipParts'
import { useHouseCashOut, useHouseCashOutQuote } from '../../data_layer/house'
import { formatMinor } from '../../utils/exchange'
import { betError } from '../../utils/house'
import { showSuccessToast } from '../../utils/toastUtils'
import useAccountSuspended from '../../hooks/useAccountSuspended'
import type { BetPosition } from '../../types/bet.types'

const PRESETS = [25, 50, 75, 100]

const REASON_TEXT: Record<string, string> = {
  NOT_VALIDATED: 'Cash Out isn’t available on this market yet.',
  SELL_DISABLED: 'Cash Out is paused on this market.',
  BET_NOT_OPEN: 'This bet is no longer open.',
  NOT_A_HOUSE_BET: 'Cash Out isn’t available on this bet.',
  FEED_STALE: 'Odds are being updated. Try again in a moment.',
  NO_JOINT_PRICING: 'Cash Out isn’t available on combos yet.',
}

/**
 * Cash Out a House bet: SantiBet buys it back at the quoted value (fair
 * chance less a margin), with charges on any profit shown before confirming.
 * Sent with the quoted net as a floor, so the customer never gets less.
 */
const HouseCashOutButton = ({
  position,
  title,
  className = 'w-fit!',
}: {
  position: BetPosition
  title: string
  className?: string
}) => {
  const [open, setOpen] = useState(false)
  const [percent, setPercent] = useState(100)
  const [error, setError] = useState<string | null>(null)
  const suspended = useAccountSuspended()
  const { mutateAsync: cashOut, isPending } = useHouseCashOut(position.id)

  // The whole-position quote says whether Cash Out is offered at all, and how big the position is.
  const { data: full } = useHouseCashOutQuote(position.id, undefined, open)
  const total = Number(full?.positionQuantity ?? 0)
  const wanted = percent === 100 || !total ? undefined : String(Math.max(1, Math.floor((total * percent) / 100)))
  const [quantity] = useDebounce(wanted, 250)
  const { data: part, refetch } = useHouseCashOutQuote(
    position.id,
    quantity,
    open && quantity != null,
  )
  const quote = quantity == null ? full : part
  const unavailable = quote && !quote.available

  const confirm = async () => {
    if (!quote?.available || !quote.netProceedsMinor) return
    setError(null)
    try {
      await cashOut({
        minValueMinor: quote.netProceedsMinor,
        quantity: quantity != null ? Number(quantity) : undefined,
      })
      showSuccessToast(`Cashed out · ${formatMinor(quote.netProceedsMinor)} to your wallet`)
      setOpen(false)
    } catch (err) {
      const e = betError(err, 'Unable to cash out')
      if (e.code === 'PARTIAL_AVAILABLE' && e.details.maxQuantity && total) {
        const max = Number(e.details.maxQuantity)
        setPercent(Math.max(1, Math.floor((max / total) * 100)))
      }
      if (e.code === 'CASH_OUT_VALUE_MOVED') void refetch()
      setError(e.message)
    }
  }

  return (
    <>
      <Button
        type='button'
        text='Cash Out'
        variation='primary'
        size='small'
        className={`px-3 ${className}`}
        disabled={suspended}
        onClick={() => {
          setError(null)
          setPercent(100)
          setOpen(true)
        }}
      />
      <ModalComponent
        open={open}
        handleClose={() => setOpen(false)}
        title={
          <div className='flex flex-col gap-0.5'>
            <span>Cash Out</span>
            <span className='text-xs font-normal text-neutral-10'>{title}</span>
          </div>
        }
        className='max-w-md'
      >
        <div className='flex flex-col gap-4 py-2'>
          {!quote ? (
            <div className='h-28 animate-pulse rounded-lg bg-hover' />
          ) : unavailable ? (
            <Notice>
              {(quote.reason && REASON_TEXT[quote.reason]) ?? 'Cash Out isn’t available right now.'}
            </Notice>
          ) : (
            <>
              <div className='flex gap-2'>
                {PRESETS.map((p) => (
                  <button
                    key={p}
                    type='button'
                    onClick={() => setPercent(p)}
                    className={`flex-1 rounded-full px-3 py-1 text-xs font-semibold ${
                      percent === p
                        ? 'bg-brand-green text-black dark:text-text-black!'
                        : 'bg-hover text-neutral-10 hover:text-black'
                    }`}
                  >
                    {p === 100 ? 'All' : `${p}%`}
                  </button>
                ))}
              </div>
              <div className='flex flex-col gap-1.5 rounded-lg border border-border p-3 text-sm'>
                <Line label='Cash Out value' value={formatMinor(quote.valueMinor)} />
                {(quote.charges ?? []).map((c) => (
                  <Line
                    key={c.code}
                    label={c.label}
                    value={`− ${formatMinor(c.amountMinor)}`}
                    hint={`${c.rateBps / 100}% of profit`}
                  />
                ))}
                <div className='mt-1 border-t border-border/60 pt-2'>
                  <Line
                    label='You receive'
                    value={formatMinor(quote.netProceedsMinor)}
                    tone='text-success'
                    big
                  />
                </div>
                {percent < 100 && quote.remainingGrossPayoutMinor && (
                  <p className='text-xs text-neutral-10'>
                    The rest of your bet stays open.
                  </p>
                )}
              </div>
            </>
          )}

          {error && <Notice tone='error'>{error}</Notice>}

          <Button
            type='button'
            text={
              quote?.available
                ? `Cash Out ${formatMinor(quote.netProceedsMinor)}`
                : 'Cash Out unavailable'
            }
            variation='primary'
            size='large'
            className='w-full'
            loading={isPending}
            disabled={!quote?.available || suspended || (quantity !== wanted)}
            onClick={confirm}
          />
        </div>
      </ModalComponent>
    </>
  )
}

export default HouseCashOutButton
