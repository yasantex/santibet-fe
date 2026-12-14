import { useState } from 'react'
import { useDebounce } from 'use-debounce'
import ModalComponent from '../globals/ModalComponent'
import { Button } from '../globals/Button'
import {
  useExchangeCashOut,
  useExchangeCashOutQuote,
} from '../../data_layer/exchange'
import {
  CASH_OUT_REASON_TEXT,
  exchangeError,
  formatMinor,
  formatShareMinor,
} from '../../utils/exchange'
import { randomId } from '../../utils/deviceFingerprint'
import { showSuccessToast } from '../../utils/toastUtils'
import useAccountSuspended from '../../hooks/useAccountSuspended'
import { SUSPENDED_CTA_HINT } from '../../utils/constants'
import type { ExchangePosition } from '../../types/exchange.types'

const Row = ({
  label,
  value,
  strong,
}: {
  label: string
  value: string
  strong?: boolean
}) => (
  <div className='flex justify-between gap-3 text-sm'>
    <span className='text-neutral-10'>{label}</span>
    <span className={strong ? 'font-bold text-black' : 'font-semibold text-black'}>
      {value}
    </span>
  </div>
)

const PRESETS = [25, 50, 75, 100]

/**
 * Cash Out an Exchange position: sell shares now to customers waiting to buy.
 * The dialog holds a live quote (gross, sell fee, commission on profit, tax,
 * net) re-priced every few seconds; the sale is sent all-or-none at the
 * quote's minimum price, so the customer never gets less than they saw.
 * "Cash Out unavailable" when nobody is buying.
 */
const ExchangeCashOutButton = ({
  position,
  className = '',
}: {
  position: ExchangePosition
  className?: string
}) => {
  const [open, setOpen] = useState(false)
  const [percent, setPercent] = useState(100)
  const [error, setError] = useState<string | null>(null)
  const suspended = useAccountSuspended()
  const { mutateAsync: cashOut, isPending } = useExchangeCashOut(position.id)

  const free = Math.max(0, position.quantity - position.lockedQuantity)
  const wanted = Math.max(1, Math.floor((free * percent) / 100))
  const [quantity] = useDebounce(wanted, 250)

  // Priced only while the dialog is open: a list of positions shouldn't poll.
  const { data: quote, isFetching, refetch } = useExchangeCashOutQuote(
    position.id,
    quantity,
    open && position.status === 'OPEN',
  )

  if (position.status !== 'OPEN' || free <= 0) return null

  const unavailable =
    quote && (!quote.eligible || !quote.instant || quote.quantityExecutable <= 0)
  const reasonText = quote?.reason
    ? CASH_OUT_REASON_TEXT[quote.reason]
    : 'Cash Out unavailable right now.'
  const quoteMatches = quote && quote.quantityRequested === wanted
  const partial =
    quote && quote.quantityExecutable > 0 && quote.quantityExecutable < quote.quantityRequested

  const confirm = async () => {
    if (!quote?.minPriceMinor || !quote.quantityExecutable) return
    setError(null)
    try {
      const order = await cashOut({
        quantity: quote.quantityExecutable,
        minPriceMinor: quote.minPriceMinor,
        clientOrderId: randomId(),
      })
      showSuccessToast(
        `Cashed out ${order.filledQuantity} shares · ${formatMinor(order.proceeds?.netMinor ?? quote.netMinor)} to your wallet`,
      )
      setOpen(false)
    } catch (err) {
      const { code, message } = exchangeError(err, 'Unable to cash out')
      setError(message)
      if (code === 'CASH_OUT_UNAVAILABLE') refetch()
    }
  }

  return (
    <>
      <Button
        type='button'
        text={position.cashOutEligible ? 'Cash Out' : 'Cash Out unavailable'}
        variation='primary'
        size='small'
        className={`w-fit! px-3 ${className}`}
        disabled={!position.cashOutEligible || suspended}
        title={suspended ? SUSPENDED_CTA_HINT : undefined}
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
            <span className='text-xs font-normal text-neutral-10'>
              {position.marketTitle} · {position.outcomeLabel}
            </span>
          </div>
        }
        className='max-w-md'
      >
        <div className='flex flex-col gap-4 py-2'>
          <div className='flex flex-col gap-2'>
            <p className='text-xs text-neutral-10'>
              Sell {wanted} of {free} shares
            </p>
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
          </div>

          {!quote ? (
            <div className='h-28 animate-pulse rounded-lg bg-hover' />
          ) : unavailable ? (
            <p className='rounded-lg bg-warning/10 px-3 py-2 text-sm font-medium text-black'>
              {reasonText}
            </p>
          ) : (
            <div
              className={`flex flex-col gap-1.5 rounded-lg border border-border p-3 transition-opacity ${
                quoteMatches && !isFetching ? '' : 'opacity-70'
              }`}
            >
              <Row label='Shares sold now' value={String(quote.quantityExecutable)} />
              {quote.averagePriceMinor && (
                <Row
                  label='Average price'
                  value={formatShareMinor(quote.averagePriceMinor)}
                />
              )}
              <Row label='Gross' value={formatMinor(quote.grossMinor)} />
              <Row label='Sell fee' value={`− ${formatMinor(quote.sellFeeMinor)}`} />
              <Row
                label='Commission on profit'
                value={`− ${formatMinor(quote.commissionMinor)}`}
              />
              {Number(quote.exchangeCommissionMinor ?? 0) > 0 && (
                <Row
                  label='Exchange commission'
                  value={`− ${formatMinor(quote.exchangeCommissionMinor)}`}
                />
              )}
              {Number(quote.taxMinor) > 0 && (
                <Row label='Tax' value={`− ${formatMinor(quote.taxMinor)}`} />
              )}
              <div className='mt-1 border-t border-border/60 pt-2'>
                <Row label='You receive' value={formatMinor(quote.netMinor)} strong />
              </div>
              {partial && (
                <p className='mt-1 text-xs text-warning'>
                  Only {quote.quantityExecutable} of {quote.quantityRequested} shares
                  have buyers right now.
                </p>
              )}
              <p className='mt-1 text-xs text-neutral-10'>
                A quote, not a promise: it updates as buyers come and go. If it
                moves before you confirm, nothing is sold.
              </p>
            </div>
          )}

          {error && (
            <p className='rounded-lg bg-error-bg px-3 py-2 text-xs font-medium text-error'>
              {error}
            </p>
          )}

          <Button
            type='button'
            text={
              quote && !unavailable
                ? `Cash Out ${formatMinor(quote.netMinor)}`
                : 'Cash Out unavailable'
            }
            variation='primary'
            size='large'
            className='w-full'
            loading={isPending}
            disabled={!quote || !!unavailable || !quoteMatches || suspended}
            onClick={confirm}
          />
        </div>
      </ModalComponent>
    </>
  )
}

export default ExchangeCashOutButton
