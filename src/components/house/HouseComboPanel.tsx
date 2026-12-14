import { useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { useCookies } from 'react-cookie'
import { useDebounce } from 'use-debounce'
import { HugeiconsIcon } from '@hugeicons/react'
import { MultiplicationSignIcon } from '@hugeicons/core-free-icons'
import { Button } from '../globals/Button'
import { Line, Notice, StakeField } from './SlipParts'
import useSecondsLeft from '../../hooks/useSecondsLeft'
import { useSantiBetQuery } from '../../data_layer/utils'
import { useHouseComboQuote, usePlaceHouseCombo } from '../../data_layer/house'
import useAuthNavigate from '../../hooks/useAuthNavigate'
import { useOddsFormat } from '../../hooks/useOddsFormat'
import {
  formatCurrency,
  spendableBalance,
  toMajorUnits,
  toMinorUnits,
} from '../../utils/functions'
import { formatMinor } from '../../utils/exchange'
import { betError, oddsLabel } from '../../utils/house'
import { formatOdds } from '../../utils/odds'
import { randomId } from '../../utils/deviceFingerprint'
import { showSuccessToast } from '../../utils/toastUtils'
import { KYC_PATH } from '../../utils/authRedirect'
import type { ComboLeg } from '../../types/combo.types'
import type { WalletBalance } from '../../types/wallet.types'

/**
 * A House combo (v3.5): the legs' odds multiply exactly, charges are taken
 * once on the combined profit, and the quote is accepted by id like a single
 * House bet. Every leg must win; a void leg counts as 1.00.
 */
const HouseComboPanel = ({
  legs,
  bookIds,
  onRemove,
  onClear,
  onPlaced,
}: {
  legs: ComboLeg[]
  /** marketId → HOUSE book id. */
  bookIds: Map<string, string | null>
  onRemove: (outcomeId: string) => void
  onClear: () => void
  onPlaced: () => void
}) => {
  const navigate = useNavigate()
  const authNavigate = useAuthNavigate()
  const { format } = useOddsFormat()
  const [cookies] = useCookies(['token'])
  const isSignedIn = !!cookies?.token
  const [amount, setAmount] = useState('')
  const [error, setError] = useState<{ code: string | null; message: string } | null>(null)
  const [seenOdds, setSeenOdds] = useState<string | null>(null)
  const idemKey = useRef<string | null>(null)

  const { data: wallet } = useSantiBetQuery<WalletBalance>({
    path: '/wallet',
    queryKey: ['/wallet', {}],
    enabled: isSignedIn,
  })
  const cash = spendableBalance(wallet)
  const stakeNum = Number(amount) || 0
  const [quotedStake] = useDebounce(stakeNum, 300)
  const body = useMemo(
    () =>
      quotedStake > 0
        ? {
            stake: String(toMinorUnits(quotedStake)),
            legs: legs.map((l) => ({ bookId: bookIds.get(l.marketId)!, outcomeId: l.outcomeId })),
          }
        : null,
    [legs, bookIds, quotedStake],
  )
  const { data: quoteData, error: quoteError, refetch } = useHouseComboQuote(
    isSignedIn ? body : null,
  )
  const quote =
    quoteData && body && quoteData.stakeMinor === body.stake && quoteData.legs.length === legs.length
      ? quoteData
      : undefined
  const refusal = quoteError && body ? betError(quoteError, 'Unable to price this combo') : null
  const secondsLeft = useSecondsLeft(quote?.expiresAt)
  const legOdds = new Map((quote?.legs ?? []).map((l) => [l.outcomeId, l.odds]))
  const moved = quote && seenOdds && quote.combinedOdds !== seenOdds ? seenOdds : null
  const maxStake = quote ? toMajorUnits(quote.maxStakeMinor) : null
  const partial = quote?.reasonCodes.includes('PARTIAL_AVAILABLE') ? maxStake : null
  const short = isSignedIn && wallet != null && stakeNum > cash

  const { mutateAsync: place, isPending } = usePlaceHouseCombo()
  const submit = async () => {
    if (!isSignedIn) return authNavigate('/signin')
    if (short) return navigate('/account-wallet')
    if (!quote) return
    if (moved || seenOdds == null) {
      setSeenOdds(quote.combinedOdds)
      if (moved) return
    }
    setError(null)
    idemKey.current ??= `combo-${randomId()}`
    try {
      await place({ quoteId: quote.quoteId, idempotencyKey: idemKey.current })
      idemKey.current = null
      showSuccessToast(`Combo placed · pays ${formatMinor(quote.netPayoutMinor)} if all win`)
      setAmount('')
      onPlaced()
    } catch (err) {
      const e = betError(err, 'Could not place your combo')
      if (e.code) idemKey.current = null
      if (e.code === 'QUOTE_EXPIRED' || e.code === 'PRICE_MOVED') void refetch()
      setError({ code: e.code, message: e.message })
    }
  }

  const blocked =
    stakeNum <= 0 ? 'Enter a stake' : refusal ? 'Unavailable' : !quote ? 'Getting odds…' : null
  const shownError = error ?? refusal

  return (
    <>
      <div className='flex flex-1 flex-col gap-2.5 overflow-y-auto px-5 py-4'>
        <div className='flex items-center justify-between'>
          <p className='text-xs font-semibold text-neutral-10 uppercase'>
            Combo · {legs.length} selections · Against the House
          </p>
          <button
            type='button'
            onClick={onClear}
            className='text-xs font-semibold text-neutral-10 hover:text-error'
          >
            Clear all
          </button>
        </div>
        {legs.map((leg) => (
          <div
            key={leg.outcomeId}
            className='flex items-start gap-3 rounded-xl border border-border p-3'
          >
            <div className='min-w-0 flex-1'>
              <p className='truncate text-xs text-neutral-10'>{leg.eventTitle}</p>
              <p className='truncate text-sm font-semibold text-black'>{leg.outcomeLabel}</p>
              <p className='truncate text-xs text-neutral-10'>{leg.marketTitle}</p>
            </div>
            <span className='shrink-0 text-sm font-bold text-black'>
              {legOdds.get(leg.outcomeId)
                ? oddsLabel(legOdds.get(leg.outcomeId), format)
                : leg.price > 0
                  ? oddsLabel(1 / leg.price, format)
                  : '-'}
            </span>
            <button
              type='button'
              aria-label='Remove selection'
              onClick={() => onRemove(leg.outcomeId)}
              className='shrink-0 rounded-md p-1 text-neutral-10 hover:bg-hover hover:text-error'
            >
              <HugeiconsIcon icon={MultiplicationSignIcon} size={16} />
            </button>
          </div>
        ))}
      </div>

      <div className='flex flex-col gap-3 border-t border-border bg-card px-5 py-4'>
        <div className='flex items-center justify-between rounded-lg bg-brand-green/10 px-3 py-2.5'>
          <span className='text-sm font-semibold text-black'>
            Total odds
            {moved && (
              <span className='block text-[11px] font-normal text-warning'>
                Changed from {formatOdds(moved)}
              </span>
            )}
            {!moved && secondsLeft != null && (
              <span className='block text-[11px] font-normal text-neutral-10'>
                Held for {secondsLeft}s, then refreshed
              </span>
            )}
          </span>
          <span className='text-lg font-bold text-black'>
            {quote ? formatOdds(quote.combinedOdds) : '-'}
          </span>
        </div>

        <StakeField
          value={amount}
          onChange={(v) => {
            setError(null)
            setAmount(v)
          }}
          available={isSignedIn ? cash : null}
          invalid={short}
        />

        <div className='flex flex-col gap-1.5 text-sm'>
          <Line label='Payout before charges' value={quote ? formatMinor(quote.grossPayoutMinor) : '-'} />
          {quote?.charges.map((c) => (
            <Line
              key={c.code}
              label={c.label}
              value={`− ${formatMinor(c.amountMinor)}`}
              hint={`${c.rateBps / 100}% of profit`}
            />
          ))}
          <Line
            label='Potential payout'
            value={quote ? formatMinor(quote.netPayoutMinor) : '-'}
            big
          />
          <Line
            label='Potential profit'
            value={quote ? formatMinor(quote.netProfitMinor) : '-'}
            tone='text-success'
            big
          />
        </div>

        {partial != null && partial > 0 && partial < stakeNum && (
          <Notice>
            We can accept up to {formatCurrency(partial)} on this combo right now.{' '}
            <button
              type='button'
              className='font-semibold underline'
              onClick={() => setAmount(String(partial))}
            >
              Use {formatCurrency(partial)}
            </button>
          </Notice>
        )}
        {short && <Notice>Not enough funds for this stake.</Notice>}
        {shownError && (
          <Notice tone='error'>
            {shownError.message}
            {shownError.code === 'KYC_REQUIRED' && (
              <button
                type='button'
                className='ml-1 font-semibold underline'
                onClick={() => navigate(KYC_PATH)}
              >
                Verify now
              </button>
            )}
          </Notice>
        )}

        <Button
          type='button'
          text={
            !isSignedIn
              ? 'Sign in to bet'
              : short
                ? 'Add funds'
                : moved
                  ? 'Accept new odds'
                  : (blocked ?? 'Place Combo (Against the House)')
          }
          variation='primary'
          size='large'
          className='w-full'
          loading={isPending}
          disabled={isSignedIn && !short && blocked != null}
          onClick={submit}
        />
        <p className='text-center text-[11px] text-neutral-10'>
          Every selection must win. A void selection counts as 1.00.
        </p>
      </div>
    </>
  )
}

export default HouseComboPanel
