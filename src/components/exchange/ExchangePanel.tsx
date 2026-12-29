import { useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { useCookies } from 'react-cookie'
import { useQueryClient } from '@tanstack/react-query'
import { HugeiconsIcon } from '@hugeicons/react'
import { ArrowDown01Icon } from '@hugeicons/core-free-icons'
import { Button } from '../globals/Button'
import ConfirmationModal from '../globals/ConfirmationModal'
import SuspendedHint from '../globals/SuspendedHint'
import TeamLogo from '../markets/TeamLogo'
import { SlipOpponent } from '../bets/BetKindBadge'
import ExchangeOrderBook from './ExchangeOrderBook'
import ExchangeBonusPicker from '../bonus/ExchangeBonusPicker'
import InfoTip from '../globals/InfoTip'
import { Line } from '../house/SlipParts'
import { TERM_TIPS, sharesTip } from '../../utils/glossary'
import { useDebounce } from 'use-debounce'
import { useBonusAwards, useBonusEligibility } from '../../data_layer/bonuses'
import { BONUS_KEY } from '../../data_layer/queryKeys'
import {
  BONUS_NOT_ACTIVE_CODE,
  bonusReasonText,
  formatKobo,
  isBonusErrorCode,
} from '../../utils/bonus'
import { ExchangeOrderRow, ExchangePositionRow, FillBar } from './ExchangeRows'
import { useSantiBetQuery } from '../../data_layer/utils'
import {
  EXCHANGE_BOOK_POLL_MS,
  useCancelExchangeOrder,
  useExchangeOrderQuote,
  useExchangeOrders,
  useExchangePositions,
  usePlaceExchangeOrder,
} from '../../data_layer/exchange'
import useAuthNavigate from '../../hooks/useAuthNavigate'
import useAccountSuspended from '../../hooks/useAccountSuspended'
import { useOddsFormat } from '../../hooks/useOddsFormat'
import {
  NAIRA,
  formatCurrency,
  sanitizeAmount,
  spendableBalance,
  toMinorUnits,
} from '../../utils/functions'
import {
  exchangeError,
  formatMinor,
  formatShareMinor,
  outcomeDisplayPrice,
  sharePriceLabels,
} from '../../utils/exchange'
import { findTeam, outcomeTone, TONE_STYLES } from '../../utils/marketDisplay'
import { randomId } from '../../utils/deviceFingerprint'
import { KYC_PATH } from '../../utils/authRedirect'
import { showSuccessToast, showWarningToast } from '../../utils/toastUtils'
import type { UiMarket } from '../../types/market.types'
import type { WalletBalance } from '../../types/wallet.types'
import type {
  ExchangeMarket,
  ExchangeOrder,
  ExchangeTimeInForce,
} from '../../types/exchange.types'

// Quick stakes, as on the design's slip.
const QUICK_STAKES = [100, 200, 500, 1000]
// Prices move in whole naira (1% of a ₦100 share).
const PRICE_STEP_MINOR = 100

interface ExchangePanelProps {
  /** A sports game: the slip shows the vs SantiBet / Peer badge. */
  sports?: boolean
  market: UiMarket
  exchange: ExchangeMarket
  selectedOutcomeId?: string
  onSelectOutcome: (outcomeId: string) => void
  /** The result a Yes/No market stands for, e.g. "Gamba Osaka". */
  pickLabel?: string
  /** Bonus credit can be bet here: only two-way share markets with no
   *  `bookId` (no House or sports Exchange book). Everything else is cash. */
  bonusAllowed?: boolean
}

/**
 * The Exchange bet slip (laid out as on the design): the selection with its
 * price, the most to pay per share, the stake with quick amounts, potential
 * payout and profit, and Place Bet. "My bets" holds this market's Exchange
 * positions (with Cash Out) and orders still waiting to match.
 */
const ExchangePanel = ({
  sports,
  market,
  exchange,
  selectedOutcomeId,
  onSelectOutcome,
  pickLabel,
  bonusAllowed = true,
}: ExchangePanelProps) => {
  const navigate = useNavigate()
  const authNavigate = useAuthNavigate()
  const { format } = useOddsFormat()
  const [cookies] = useCookies(['token'])
  const isSignedIn = !!cookies?.token
  const suspended = useAccountSuspended()

  const payoutUnit = Number(exchange.payoutUnitMinor) || 10000
  const outcomes = exchange.book?.outcomes ?? []
  const outcome =
    outcomes.find((o) => o.outcomeId === selectedOutcomeId) ?? outcomes[0]
  const isOpen = exchange.state === 'TRADING_OPEN'

  // Limit price per share, in kobo. Starts at the best price on offer, else
  // the reference price; reset when the outcome changes.
  const startPrice = (outcomeId?: string) => {
    if (!outcomeId) return payoutUnit / 2
    const p = Number(outcomeDisplayPrice(exchange, outcomeId).priceMinor) || payoutUnit / 2
    return clampPrice(Math.round(p / PRICE_STEP_MINOR) * PRICE_STEP_MINOR)
  }
  const clampPrice = (p: number) =>
    Math.min(payoutUnit - PRICE_STEP_MINOR, Math.max(PRICE_STEP_MINOR, p))
  const [priceFor, setPriceFor] = useState<{ outcomeId?: string; price: number }>(
    () => ({ outcomeId: outcome?.outcomeId, price: startPrice(outcome?.outcomeId) }),
  )
  if (priceFor.outcomeId !== outcome?.outcomeId) {
    setPriceFor({ outcomeId: outcome?.outcomeId, price: startPrice(outcome?.outcomeId) })
  }
  const limitMinor = priceFor.price
  const setLimit = (p: number) =>
    setPriceFor({ outcomeId: outcome?.outcomeId, price: clampPrice(p) })

  const [amount, setAmount] = useState('')
  const [timeInForce, setTimeInForce] = useState<ExchangeTimeInForce>('GTC')
  const [error, setError] = useState<string | null>(null)
  // 403 KYC_REQUIRED while `betting-requires-kyc` is on: offer to verify.
  const [needsKyc, setNeedsKyc] = useState(false)
  const [lastOrder, setLastOrder] = useState<ExchangeOrder | null>(null)
  const pendingKey = useRef<string | null>(null)

  const { data: wallet } = useSantiBetQuery<WalletBalance>({
    path: '/wallet',
    queryKey: ['/wallet', {}],
    enabled: isSignedIn,
  })
  const cash = spendableBalance(wallet)

  // Bonus credit: a share BUY on a market with no book can be paid with one
  // bonus. The picker lists ACTIVE bonuses in the order bets use them; the
  // first is the backend's default. One bonus pays the whole stake plus fee
  // (no mixing). /bonuses/eligibility greys the outcomes it can't back.
  const queryClient = useQueryClient()
  const { active: activeBonuses } = useBonusAwards(isSignedIn && bonusAllowed)
  const knownBonuses = bonusAllowed
    ? activeBonuses.filter((b) => b.canBet && !b.kycRequired)
    : []
  const [bonusChoice, setBonusChoice] = useState<boolean | null>(null)
  const [pickedBonusId, setPickedBonusId] = useState<string | null>(null)
  // Which outcomes the bonus can back here (for the picked bonus, else the one
  // that would pay). No live bonus by the server's count: hide the option
  // rather than grey every outcome.
  const { data: eligibility } = useBonusEligibility(
    market.id,
    isSignedIn && bonusAllowed && knownBonuses.length > 0,
    knownBonuses.some((b) => b.id === pickedBonusId) ? (pickedBonusId ?? undefined) : undefined,
  )
  const bettableBonuses = eligibility && eligibility.bonus == null ? [] : knownBonuses
  const chosenBonus = bettableBonuses.find((b) => b.id === pickedBonusId) ?? null
  const bonusOn =
    bettableBonuses.length > 0 &&
    (bonusChoice ?? bettableBonuses[0]?.rules.defaultUseBonus ?? false)
  // Only the player's own pick is sent. Without one the server pays with the
  // first bonus allowed on this market, which the quote names.
  const bonusFields = bonusOn
    ? { useBonus: true, ...(chosenBonus ? { userBonusId: chosenBonus.id } : {}) }
    : { useBonus: false }

  // While "Use bonus" is on: why the bonus can't back this outcome, if it
  // can't. Eligibility covers backing only, at the current price, so the
  // quote can still refuse (that shows too).
  const bonusOutcomeReason = (outcomeId: string) => {
    // Share buys are always backing.
    if (!bonusOn || !eligibility?.bonus) return null
    const o = eligibility.outcomes.find((x) => x.outcomeId === outcomeId)
    return o && !o.eligible
      ? (bonusReasonText(o.code, o.reason) ?? 'This bonus can’t back this outcome.')
      : null
  }
  const { mutateAsync: placeOrder, isPending } = usePlaceExchangeOrder()
  const { positions } = useExchangePositions(market.id, {
    enabled: isSignedIn,
    refetchMs: EXCHANGE_BOOK_POLL_MS * 2,
  })
  const openPositions = positions.filter((p) => p.status === 'OPEN')
  const { orders: liveOrders } = useExchangeOrders({
    marketId: market.id,
    status: 'live',
    limit: 50,
    enabled: isSignedIn,
    refetchMs: EXCHANGE_BOOK_POLL_MS,
  })
  const [toCancel, setToCancel] = useState<ExchangeOrder | null>(null)
  const { mutateAsync: cancelOrder, isPending: cancelling } = useCancelExchangeOrder()

  const amountNum = Number(amount) || 0
  const shares = limitMinor > 0 ? Math.floor(toMinorUnits(amountNum) / limitMinor) : 0
  const holdMinor = shares * limitMinor

  // What matches now against shares on offer at or below the limit (each at
  // its own price), and what's left to wait.
  const preview = useMemo(() => {
    let left = shares
    let costMinor = 0
    const levels = [...(outcome?.available ?? [])]
      .filter((l) => Number(l.priceMinor) <= limitMinor)
      .sort((a, b) => Number(a.priceMinor) - Number(b.priceMinor))
    for (const l of levels) {
      if (left <= 0) break
      const take = Math.min(left, l.quantity)
      costMinor += take * Number(l.priceMinor)
      left -= take
    }
    return { matchNow: shares - left, costMinor, waits: left }
  }, [outcome, limitMinor, shares])

  const labelOf = (outcomeId: string) =>
    outcomes.find((o) => o.outcomeId === outcomeId)?.label ??
    market.outcomes.find((o) => o.id === outcomeId)?.label

  const tooSmall = amountNum > 0 && shares < 1
  const short =
    !bonusOn && isSignedIn && wallet != null && holdMinor > toMinorUnits(cash)

  // The server's price for this order (backend follow-up PR): fee, charges
  // and net payout, or for a bonus bet the withdrawable profit. Until it's
  // live it errors and the slip shows no figure rather than working one out.
  const quoteBody =
    isSignedIn && isOpen && outcome && shares > 0
      ? {
          marketId: market.id,
          outcomeId: outcome.outcomeId,
          quantity: shares,
          limitPriceMinor: String(limitMinor),
          ...bonusFields,
        }
      : null
  const [debouncedQuoteBody] = useDebounce(quoteBody, 400)
  const { data: quoteData, isPlaceholderData } = useExchangeOrderQuote(debouncedQuoteBody)
  const quote =
    quoteData &&
    !isPlaceholderData &&
    JSON.stringify(quoteBody) === JSON.stringify(debouncedQuoteBody)
      ? quoteData
      : null

  // The bonus that pays: the player's pick, else the one the quote named,
  // else (before a quote) the first in the list.
  const pickedBonus =
    chosenBonus ??
    bettableBonuses.find((b) => b.id === quote?.bonus?.userBonusId) ??
    bettableBonuses[0] ??
    null
  // Bonus bets on shares have no placement fee (the quote's `feeMinor` is "0").
  const quotedFee = quote ? Number(quote.feeMinor) : 0

  // Why the picked bonus can't pay for this bet, if it can't. Limits apply to
  // the stake (shares × price); the balance has to cover stake plus any fee.
  const bonusRuleMin = Number(pickedBonus?.rules.minStakeKobo ?? 0)
  const bonusRuleMax = Number(pickedBonus?.rules.maxStakeKobo ?? 0)
  const bonusNeedMinor = quote ? Number(quote.totalMinor) : holdMinor
  const bonusBlocked = !bonusOn
    ? null
    : quote?.bonus && !quote.bonus.eligible
      ? (bonusReasonText(quote.bonus.code, quote.bonus.reason) ??
        'This bet can’t use bonus credit.')
      : outcome && bonusOutcomeReason(outcome.outcomeId)
        ? bonusOutcomeReason(outcome.outcomeId)
        : bonusNeedMinor > Number(pickedBonus?.balanceKobo ?? 0)
        ? `Not enough bonus credit for this stake${quotedFee > 0 ? ' and its fee' : ''}. Bonus and cash can’t be mixed in one bet.`
        : shares > 0 && bonusRuleMin > 0 && holdMinor < bonusRuleMin
          ? `The smallest bonus bet is ${formatKobo(bonusRuleMin)}.`
          : bonusRuleMax > 0 && holdMinor > bonusRuleMax
            ? `The largest bonus bet is ${formatKobo(bonusRuleMax)}.`
            : null

  const blocked = !isOpen
    ? 'Trading closed'
    : !outcome
      ? 'No outcome'
      : amountNum <= 0
        ? 'Enter an amount'
        : tooSmall
          ? `Min ${formatShareMinor(limitMinor)} for 1 share`
          : bonusBlocked
            ? 'Can’t use bonus here'
            : null

  const submit = async () => {
    if (!isSignedIn) {
      authNavigate('/signin')
      return
    }
    if (short) {
      navigate('/account-wallet')
      return
    }
    if (!outcome || blocked) return
    setError(null)
    pendingKey.current ??= randomId()
    try {
      const order = await placeOrder({
        marketId: market.id,
        outcomeId: outcome.outcomeId,
        side: 'BUY',
        quantity: shares,
        limitPriceMinor: String(limitMinor),
        timeInForce,
        clientOrderId: pendingKey.current,
        // Always explicit, so the server never falls back to a bonus default
        // the slip didn't show.
        ...bonusFields,
      })
      pendingKey.current = null
      setLastOrder(order)
      setAmount('')
      showSuccessToast(
        order.filledQuantity === order.quantity
          ? `Matched ${order.filledQuantity} ${outcome.label} shares`
          : order.filledQuantity > 0
            ? `Matched ${order.filledQuantity} of ${order.quantity} shares · ${order.remainingQuantity} waiting`
            : order.status === 'OPEN_UNMATCHED'
              ? `Order placed · waiting for a match`
              : `Nothing matched at your price`,
      )
    } catch (err) {
      const { code, message, reason } = exchangeError(err, 'Unable to place order')
      // A refusal is final for this key; a network failure keeps it so a
      // retry can't fill twice.
      if (code) pendingKey.current = null
      setNeedsKyc(code === 'KYC_REQUIRED')
      if (code === BONUS_NOT_ACTIVE_CODE) {
        // The picked bonus ended (or isn't the player's): reload the list
        // and fall back to the default.
        setPickedBonusId(null)
        void queryClient.invalidateQueries({ queryKey: BONUS_KEY })
      }
      setError(isBonusErrorCode(code) ? (bonusReasonText(code, reason ?? message) ?? message) : message)
    }
  }

  const handleCancel = async () => {
    if (!toCancel) return
    try {
      await cancelOrder(toCancel.id)
      showSuccessToast('Unmatched part cancelled; held funds returned')
      setToCancel(null)
    } catch (err) {
      showWarningToast(exchangeError(err, 'Unable to cancel order').message)
    }
  }

  const [tab, setTab] = useState<'slip' | 'mine'>('slip')
  const [showBook, setShowBook] = useState(false)
  const priceLabels = sharePriceLabels(limitMinor, payoutUnit, format)
  const stale =
    exchange.reference.stale || exchange.unavailableReason === 'STALE_REFERENCE'
  // Matched shares fill at their own (lower or equal) price; the rest at the limit.
  const costMinor = preview.costMinor + preview.waits * limitMinor
  const payoutMinor = shares * payoutUnit
  const mineCount = openPositions.length + liveOrders.length
  const selectedIndex = outcomes.findIndex((o) => o.outcomeId === outcome?.outcomeId)

  return (
    <div className='flex flex-col gap-3'>
      {/* Bet slip / My bets */}
      <div className='grid grid-cols-2 gap-1 rounded-xl bg-hover p-1'>
        {(
          [
            ['slip', shares > 0 ? 'Bet slip (1)' : 'Bet slip'],
            ['mine', mineCount > 0 ? `My bets (${mineCount})` : 'My bets'],
          ] as const
        ).map(([value, text]) => (
          <button
            key={value}
            type='button'
            onClick={() => setTab(value)}
            className={`rounded-lg py-2 text-sm font-semibold transition-colors ${
              tab === value ? 'bg-white text-black shadow-sm' : 'text-neutral-10 hover:text-black'
            }`}
          >
            {text}
          </button>
        ))}
      </div>

      {tab === 'mine' ? (
        <div className='flex flex-col gap-3 rounded-2xl border border-border bg-card p-4'>
          {!isSignedIn ? (
            <p className='py-6 text-center text-sm text-neutral-10'>
              Sign in to see your Peer bets.
            </p>
          ) : mineCount === 0 ? (
            <p className='py-6 text-center text-sm text-neutral-10'>
              No Peer bets on this market yet.
            </p>
          ) : (
            <>
              {openPositions.length > 0 && (
                <section className='flex flex-col gap-2'>
                  <span className='text-xs font-semibold text-neutral-10 uppercase'>
                    Matched shares
                  </span>
                  {openPositions.map((p) => (
                    <ExchangePositionRow key={p.id} position={p} compact />
                  ))}
                </section>
              )}
              {liveOrders.length > 0 && (
                <section className='flex flex-col gap-2'>
                  <span className='text-xs font-semibold text-neutral-10 uppercase'>
                    Waiting to match · {liveOrders.length}
                  </span>
                  {liveOrders.map((o) => (
                    <ExchangeOrderRow
                      key={o.id}
                      order={o}
                      outcomeLabel={labelOf(o.outcomeId)}
                      onCancel={setToCancel}
                      compact
                    />
                  ))}
                </section>
              )}
            </>
          )}
        </div>
      ) : (
        <div className='flex flex-col gap-4 rounded-2xl border border-border bg-card p-4'>
          {/* Selection */}
          <div className='flex flex-col gap-2'>
            <div>
              <p className='text-sm font-bold text-black'>
                {pickLabel ? `${pickLabel} – ` : ''}
                {market.title}
              </p>
              <SlipOpponent kind='EXCHANGE' sports={sports} />
            </div>
            <div className='flex items-center gap-2 rounded-xl bg-white p-2'>
              <TeamLogo team={findTeam(market.teams, pickLabel ?? outcome?.label ?? '')} size={24} />
              <div className='flex min-w-0 flex-1 gap-1'>
                {outcomes.map((o, i) => {
                  const active = o.outcomeId === outcome?.outcomeId
                  const tone = outcomeTone(market, o.outcomeId, i)
                  const noBonus = bonusOutcomeReason(o.outcomeId)
                  return (
                    <button
                      key={o.outcomeId}
                      type='button'
                      title={noBonus ?? undefined}
                      onClick={() => {
                        setError(null)
                        setLastOrder(null)
                        onSelectOutcome(o.outcomeId)
                      }}
                      className={`min-w-0 flex-1 truncate rounded-lg border px-2 py-1.5 text-xs font-bold uppercase transition-colors ${noBonus ? 'opacity-50' : ''} ${
                        active
                          ? TONE_STYLES[tone].active
                          : 'border-transparent text-neutral-10 hover:text-black'
                      }`}
                    >
                      {o.label}
                    </button>
                  )
                })}
              </div>
              <span
                className={`shrink-0 rounded-lg px-3 py-1.5 text-base font-bold ${
                  selectedIndex >= 0
                    ? TONE_STYLES[outcomeTone(market, outcome!.outcomeId, selectedIndex)].active
                    : ''
                }`}
              >
                {priceLabels.main}
              </span>
            </div>
          </div>

          {stale && (
            <p className='rounded-lg bg-warning/10 px-3 py-2 text-xs font-medium text-black'>
              The reference price is out of date. Shares on offer can still be matched.
            </p>
          )}

          {/* Price */}
          <div className='flex items-center justify-between gap-3'>
            <span className='text-sm font-medium text-black'>
              Your price <InfoTip text={TERM_TIPS.yourPrice} label='What Your price means' />
              <span className='block text-[11px] font-normal text-neutral-10'>
                Most you’ll pay per share
              </span>
            </span>
            <div className='flex items-center gap-1.5'>
              <button
                type='button'
                aria-label='Lower price'
                onClick={() => setLimit(limitMinor - PRICE_STEP_MINOR)}
                className='h-9 w-9 rounded-lg bg-white text-lg font-bold text-black hover:bg-hover'
              >
                −
              </button>
              <div className='flex w-24 flex-col items-center rounded-lg bg-white py-1'>
                <span className='text-sm font-bold text-black'>{formatShareMinor(limitMinor)}</span>
                <span className='text-[10px] text-neutral-10'>{priceLabels.sub}</span>
              </div>
              <button
                type='button'
                aria-label='Raise price'
                onClick={() => setLimit(limitMinor + PRICE_STEP_MINOR)}
                className='h-9 w-9 rounded-lg bg-white text-lg font-bold text-black hover:bg-hover'
              >
                +
              </button>
            </div>
          </div>

          {/* Stake */}
          <div className='flex flex-col gap-2'>
            <div className='flex items-center justify-between gap-3'>
              <span className='text-sm font-medium text-black'>
                Stake
                {isSignedIn && (
                  <span className='block text-[11px] font-normal text-neutral-10'>
                    {bonusOn && pickedBonus
                      ? `Bonus ${formatKobo(pickedBonus.balanceKobo)}`
                      : `Available ${formatCurrency(cash)}`}
                  </span>
                )}
              </span>
              <div
                className={`flex w-40 items-center rounded-lg border-2 bg-white px-3 py-2 ${
                  tooSmall ? 'border-error' : 'border-transparent focus-within:border-black'
                }`}
              >
                <span className='text-sm font-bold text-black'>{NAIRA}</span>
                <input
                  type='text'
                  inputMode='decimal'
                  value={amount}
                  onChange={(e) => {
                    setError(null)
                    setAmount(sanitizeAmount(e.target.value))
                  }}
                  placeholder='0'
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
                  onClick={() => {
                    setError(null)
                    setAmount(String(amountNum + v))
                  }}
                  className='rounded-lg bg-white py-1.5 text-xs font-semibold text-neutral-10 transition-colors hover:text-black'
                >
                  +{NAIRA}
                  {v.toLocaleString()}
                </button>
              ))}
            </div>
          </div>

          {isSignedIn && (
            <ExchangeBonusPicker
              bonuses={bettableBonuses}
              on={bonusOn}
              onToggle={(on) => {
                setError(null)
                setBonusChoice(on)
              }}
              pickedId={pickedBonus?.id ?? null}
              onPick={(id) => {
                setError(null)
                setPickedBonusId(id)
              }}
              disabledReason={bonusBlocked}
              payingTitle={chosenBonus ? null : quote?.bonus?.title}
            />
          )}

          {/* If it doesn't all match */}
          <div className='grid grid-cols-2 gap-1 rounded-lg bg-white p-1'>
            {(
              [
                ['GTC', 'Keep unmatched waiting', TERM_TIPS.keepWaiting],
                ['IOC', 'Cancel unmatched', TERM_TIPS.cancelUnmatched],
              ] as const
            ).map(([tif, text, tip]) => (
              <button
                key={tif}
                type='button'
                onClick={() => setTimeInForce(tif)}
                className={`flex items-center justify-center gap-1 rounded-md py-1.5 text-[11px] font-semibold transition-colors ${
                  timeInForce === tif
                    ? 'bg-hover text-black'
                    : 'text-neutral-10 hover:text-black'
                }`}
              >
                {text}
                <InfoTip text={tip} label={`What ${text} means`} size={12} />
              </button>
            ))}
          </div>

          {/* Breakdown */}
          <div className='flex flex-col gap-1.5 text-sm'>
            <Line
              label='Shares'
              tip={sharesTip(formatMinor(payoutUnit))}
              value={shares > 0 ? shares.toLocaleString() : '-'}
            />
            {shares > 0 && (
              <Line
                label='Matched now'
                tip={TERM_TIPS.matchedNow}
                value={`${preview.matchNow.toLocaleString()} of ${shares.toLocaleString()}`}
                hint={
                  preview.waits > 0
                    ? timeInForce === 'GTC'
                      ? `${preview.waits.toLocaleString()} wait for a match`
                      : `${preview.waits.toLocaleString()} cancelled if not matched`
                    : undefined
                }
              />
            )}
            {quote ? (
              <>
                <Line
                  label='Purchase fee'
                  tip={TERM_TIPS.purchaseFee}
                  value={bonusOn && quotedFee === 0 ? 'None' : formatMinor(quote.feeMinor)}
                  hint={bonusOn && quotedFee === 0 ? 'No fee on bonus bets.' : undefined}
                />
                {quote.charges.map((c) => (
                  <Line
                    key={c.code}
                    label={c.label}
                    tip={TERM_TIPS.commission}
                    value={`− ${formatMinor(c.amountMinor)}`}
                    hint={`${c.rateBps / 100}% of profit, if it wins`}
                  />
                ))}
              </>
            ) : (
              <Line
                label='Purchase fee'
                tip={TERM_TIPS.purchaseFee}
                value='Added on top'
                hint='The exact fee shows on your order.'
              />
            )}
            <div className='mt-1 flex flex-col gap-1 border-t border-border/60 pt-2'>
              {bonusOn && pickedBonus ? (
                // A bonus win pays the profit only, as withdrawable cash; the
                // bonus stake is used up either way. The figure comes from
                // the server only: never worked out here.
                <>
                  <Line
                    label='Paid with'
                    value={
                      (!chosenBonus && quote?.bonus?.title) ||
                      pickedBonus.display?.title ||
                      pickedBonus.title
                    }
                  />
                  <Line
                    label='Withdrawable profit if it wins'
                    value={quote ? formatMinor(quote.netPayoutMinor) : '-'}
                    hint={
                      quote
                        ? 'After charges. Paid as cash you can withdraw.'
                        : 'Shown here once your bet is priced.'
                    }
                    tone='text-success'
                    big
                  />
                </>
              ) : (
                <>
                  <Line
                    label='Potential payout'
                    value={
                      quote
                        ? formatMinor(quote.netPayoutMinor)
                        : shares > 0
                          ? formatMinor(payoutMinor)
                          : '-'
                    }
                    hint={
                      quote
                        ? 'If it wins, after charges.'
                        : 'If it wins, before commission on profit.'
                    }
                    big
                  />
                  <Line
                    label='Potential profit'
                    value={
                      quote
                        ? formatMinor(Number(quote.netPayoutMinor) - Number(quote.totalMinor))
                        : shares > 0
                          ? formatMinor(payoutMinor - costMinor)
                          : '-'
                    }
                    tone='text-success'
                    big
                  />
                </>
              )}
            </div>
          </div>

          {short && (
            <p className='rounded-lg bg-warning/10 px-3 py-2 text-xs font-medium text-black'>
              Not enough funds for this stake.
            </p>
          )}
          {error && (
            <p className='rounded-lg bg-error-bg px-3 py-2 text-xs font-medium text-error'>
              {error}
              {needsKyc && (
                <button
                  type='button'
                  className='ml-1 font-semibold underline'
                  onClick={() => navigate(KYC_PATH)}
                >
                  Verify now
                </button>
              )}
            </p>
          )}

          <Button
            type='button'
            text={
              !isOpen
                ? 'Trading closed'
                : !isSignedIn
                  ? 'Sign in to bet'
                  : short
                    ? 'Add funds'
                    : (blocked ?? (bonusOn ? 'Place Bet with bonus' : 'Place Bet (Peer)'))
            }
            variation='primary'
            size='large'
            className='w-full shrink-0'
            loading={isPending}
            disabled={!isOpen || (isSignedIn && suspended) || (isSignedIn && !short && blocked != null)}
            onClick={submit}
          />
          {isSignedIn && suspended && <SuspendedHint className='-mt-2 text-center' />}

          {lastOrder && (
            <div className='flex flex-col gap-2 rounded-lg bg-white p-3'>
              <span className='text-xs font-semibold text-black'>Your last order</span>
              <FillBar order={lastOrder} />
              {Number(lastOrder.holds.feeHeldMinor) > 0 && (
                <span className='text-xs text-neutral-10'>
                  Fee {formatMinor(lastOrder.holds.feeHeldMinor)} ·{' '}
                  {(lastOrder.feeBps / 100).toFixed(2)}%
                </span>
              )}
            </div>
          )}

          {/* Depth for the selected outcome */}
          <section className='rounded-lg bg-white'>
            <button
              type='button'
              onClick={() => setShowBook((v) => !v)}
              aria-expanded={showBook}
              className='flex w-full items-center justify-between px-3 py-2 text-left text-xs font-semibold text-black'
            >
              All prices for {outcome?.label ?? 'this outcome'}
              <HugeiconsIcon
                icon={ArrowDown01Icon}
                size={16}
                className={`text-neutral-10 transition-transform ${showBook ? 'rotate-180' : ''}`}
              />
            </button>
            {showBook && (
              <div className='px-2 pb-2'>
                <ExchangeOrderBook
                  outcome={outcome}
                  payoutUnitMinor={exchange.payoutUnitMinor}
                  onPickPrice={(p) => setLimit(Number(p))}
                />
              </div>
            )}
          </section>
        </div>
      )}

      <ConfirmationModal
        open={Boolean(toCancel)}
        title='Cancel unmatched shares?'
        description='Matched shares stay yours. The money held for the unmatched part, and its unused fee, comes back now.'
        confirmText='Cancel unmatched'
        isConfirming={cancelling}
        onClose={() => setToCancel(null)}
        onConfirm={handleCancel}
      />
    </div>
  )
}

export default ExchangePanel
