import { useRef, useState } from 'react'
import { useDebounce } from 'use-debounce'
import { useNavigate } from 'react-router'
import { useCookies } from 'react-cookie'
import { useQueryClient } from '@tanstack/react-query'
import { Button } from '../globals/Button'
import ConfirmationModal from '../globals/ConfirmationModal'
import SuspendedHint from '../globals/SuspendedHint'
import TeamLogo from '../markets/TeamLogo'
import { SlipOpponent } from '../bets/BetKindBadge'
import ExchangeBonusPicker from '../bonus/ExchangeBonusPicker'
import InfoTip from '../globals/InfoTip'
import { TERM_TIPS } from '../../utils/glossary'
import SportsOrderRow, { SportsFillSplit } from './SportsOrderRow'
import { Line, Notice, SlipTabs, StakeField } from './SlipParts'
import { useSantiBetQuery } from '../../data_layer/utils'
import { useBonusAwards, useBonusEligibility } from '../../data_layer/bonuses'
import { BONUS_KEY } from '../../data_layer/queryKeys'
import {
  BONUS_INSUFFICIENT_BALANCE_CODE,
  BONUS_NOT_ACTIVE_CODE,
  bonusReasonText,
  isBonusErrorCode,
} from '../../utils/bonus'
import {
  BOOK_POLL_MS,
  useCancelSportsExchangeOrder,
  usePlaceSportsExchangeOrder,
  useSportsExchangeOrders,
  useSportsExchangeQuote,
} from '../../data_layer/house'
import useAuthNavigate from '../../hooks/useAuthNavigate'
import useAccountSuspended from '../../hooks/useAccountSuspended'
import { useOddsFormat } from '../../hooks/useOddsFormat'
import {
  formatCurrency,
  spendableBalance,
  toMajorUnits,
  toMinorUnits,
} from '../../utils/functions'
import { formatMinor } from '../../utils/exchange'
import { betError, oddsSubLabel, snapOdds, stepOdds, suspensionText } from '../../utils/house'
import { findTeam } from '../../utils/marketDisplay'
import { randomId } from '../../utils/deviceFingerprint'
import { showSuccessToast, showWarningToast } from '../../utils/toastUtils'
import { KYC_PATH } from '../../utils/authRedirect'
import type { UiMarket } from '../../types/market.types'
import type { WalletBalance } from '../../types/wallet.types'
import type {
  BackLay,
  MarketBookView,
  SportsExchangeOrder,
} from '../../types/house.types'

interface SportsExchangeSlipProps {
  /** A sports game: the slip shows the vs SantiBet / Peer badge. */
  sports?: boolean
  market: UiMarket
  book: MarketBookView
  selectedOutcomeId?: string
  side: BackLay
  onSelect: (outcomeId: string, side: BackLay) => void
}

/** Quote refusals worth showing under the stake (the slip checks the rest). */
const QUOTE_CODES = new Set(['ODDS_INVALID', 'ODDS_OUT_OF_RANGE', 'STAKE_TOO_SMALL', 'STAKE_INVALID'])

/** A bonus refusal in the player's words: the server's `reason` (it names
 *  the rule), else ours. A lay pays its liability, not its stake. */
const bonusText = (
  code: string | null,
  details: Record<string, unknown>,
  message: string,
  back: boolean,
) => {
  const reason = typeof details.reason === 'string' ? details.reason : null
  if (!reason && code === BONUS_INSUFFICIENT_BALANCE_CODE) {
    return `Not enough bonus credit for this ${back ? 'stake' : 'liability'}.`
  }
  return bonusReasonText(code, reason ?? message) ?? message
}

/** Odds to start from: the best on offer for that side, else the reference. */
const startOdds = (book: MarketBookView, outcomeId: string | undefined, side: BackLay) => {
  const ex = book.outcomes.find((o) => o.outcomeId === outcomeId)?.exchange
  const best = side === 'BACK' ? ex?.bestBack.odds : ex?.bestLay.odds
  if (best && Number(best) > 1) return Number(best)
  const ref = ex?.referenceProbability
  return ref && ref > 0 ? snapOdds(1 / ref) : 2
}

/**
 * Back or lay a sports outcome against other customers, at odds the customer
 * chooses. What matches now is a bet with fixed terms; the rest waits (or is
 * cancelled) and isn't a bet until it matches. A lay holds its liability.
 */
const SportsExchangeSlip = ({
  sports,
  market,
  book,
  selectedOutcomeId,
  side,
  onSelect,
}: SportsExchangeSlipProps) => {
  const navigate = useNavigate()
  const authNavigate = useAuthNavigate()
  const { format } = useOddsFormat()
  const [cookies] = useCookies(['token'])
  const isSignedIn = !!cookies?.token
  const suspended = useAccountSuspended()

  const outcome =
    book.outcomes.find((o) => o.outcomeId === selectedOutcomeId) ?? book.outcomes[0]
  // A 422 MARKET_SUSPENDED on an order (e.g. ADMIN_STOP while `exchange-ai`
  // is off on AI markets) closes this book here even if the view says open.
  const [refused, setRefused] = useState<{ bookId: string; reason: string | null } | null>(null)
  const refusedReason = refused?.bookId === book.bookId ? refused.reason : undefined
  const open = book.status === 'OPEN' && book.buyEnabled && refusedReason === undefined

  const [tab, setTab] = useState<'slip' | 'mine'>('slip')
  const [amount, setAmount] = useState('')
  const [tif, setTif] = useState<'GTC' | 'IOC'>('GTC')
  const [error, setError] = useState<{ code: string | null; message: string } | null>(null)
  const [lastOrder, setLastOrder] = useState<SportsExchangeOrder | null>(null)
  const [toCancel, setToCancel] = useState<SportsExchangeOrder | null>(null)
  const idemKey = useRef<string | null>(null)

  // Odds per selection + side; reset to the book's best when either changes.
  const key = `${outcome?.outcomeId}:${side}`
  const [oddsFor, setOddsFor] = useState(() => ({
    key,
    text: startOdds(book, outcome?.outcomeId, side).toFixed(2),
  }))
  if (oddsFor.key !== key) {
    setOddsFor({ key, text: startOdds(book, outcome?.outcomeId, side).toFixed(2) })
  }
  const odds = Number(oddsFor.text) || 0
  const setOdds = (n: number) => setOddsFor({ key, text: n.toFixed(2) })

  const { data: wallet } = useSantiBetQuery<WalletBalance>({
    path: '/wallet',
    queryKey: ['/wallet', {}],
    enabled: isSignedIn,
  })
  const cash = spendableBalance(wallet)

  // Bonus credit: one bonus pays the stake on a back, or the liability on a
  // lay (no mixing with cash or another bonus). The list is ACTIVE bonuses in
  // the order bets use them, so the first is the backend's default.
  const queryClient = useQueryClient()
  const { active: activeBonuses } = useBonusAwards(isSignedIn)
  const knownBonuses = activeBonuses.filter((b) => b.canBet && !b.kycRequired)
  const [bonusChoice, setBonusChoice] = useState<boolean | null>(null)
  const [pickedBonusId, setPickedBonusId] = useState<string | null>(null)
  // Which outcomes the bonus can back here (for the picked bonus, else the one
  // that would pay). No live bonus by the server's count: hide the option
  // rather than grey every outcome.
  const { data: eligibility } = useBonusEligibility(
    market.id,
    isSignedIn && knownBonuses.length > 0,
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
    if (!bonusOn || side !== 'BACK' || !eligibility?.bonus) return null
    const o = eligibility.outcomes.find((x) => x.outcomeId === outcomeId)
    return o && !o.eligible
      ? (bonusReasonText(o.code, o.reason) ?? 'This bonus can’t back this outcome.')
      : null
  }

  const { mutateAsync: place, isPending } = usePlaceSportsExchangeOrder()
  const { mutateAsync: cancel, isPending: cancelling } = useCancelSportsExchangeOrder()
  const { orders } = useSportsExchangeOrders({
    status: 'all',
    limit: 50,
    enabled: isSignedIn,
    refetchMs: BOOK_POLL_MS * 2,
  })
  const mine = orders.filter((o) => o.bookId === book.bookId)

  const stake = Number(amount) || 0
  const back = side === 'BACK'
  const liability = back ? stake : stake * (odds - 1)
  const winAmount = back ? stake * (odds - 1) : stake
  // A bonus bet takes no cash, so it can't be short of cash.
  const short = !bonusOn && isSignedIn && wallet != null && liability > cash
  const oddsValid = odds > 1 && odds <= 100

  // The server's price for what's on the slip: charges (an Exchange
  // commission line too, when its rate is above 0) and the net payout, shown
  // before the player confirms. Debounced so typing doesn't quote per key.
  const quoteBody =
    isSignedIn && open && outcome && oddsValid && stake > 0
      ? {
          bookId: book.bookId,
          outcomeId: outcome.outcomeId,
          side,
          odds: odds.toFixed(2),
          stake: String(toMinorUnits(stake)),
          ...bonusFields,
        }
      : null
  const [debouncedBody] = useDebounce(quoteBody, 400)
  const {
    data: quoteData,
    error: quoteError,
    isPlaceholderData,
  } = useSportsExchangeQuote(debouncedBody)
  // Only trust a quote priced for exactly what's on screen.
  const current = JSON.stringify(quoteBody) === JSON.stringify(debouncedBody)
  const quote =
    current &&
    !isPlaceholderData &&
    quoteData &&
    quoteBody &&
    quoteData.side === side &&
    quoteData.stakeMinor === quoteBody.stake &&
    Number(quoteData.odds) === Number(quoteBody.odds)
      ? quoteData
      : null
  // The quote's own refusal (odds or stake), for the stake on screen.
  const quoteRefusal = (() => {
    if (!current || !quoteError) return null
    const e = betError(quoteError, '')
    if (isBonusErrorCode(e.code)) return bonusText(e.code, e.details, e.message, back)
    return e.code && QUOTE_CODES.has(e.code) ? e.message : null
  })()
  const quotedLiability = quote?.liabilityMinor != null ? Number(quote.liabilityMinor) : null
  // Cash only: with bonus, `netPayoutMinor` is already the profit.
  const quotedProfitMinor =
    quote && !bonusOn
      ? Number(quote.netPayoutMinor) -
        (back ? Number(quote.stakeMinor) : (quotedLiability ?? toMinorUnits(liability)))
      : null

  // The bonus that pays: the player's pick, else the one the quote named,
  // else (before a quote) the first in the list.
  const pickedBonus =
    chosenBonus ??
    bettableBonuses.find((b) => b.id === quote?.bonus?.userBonusId) ??
    bettableBonuses[0] ??
    null

  // Why the picked bonus can't pay for this bet, if it can't. It pays the
  // stake on a back and the liability on a lay; the server's quote says the
  // rest (odds range, live markets, one side per market, stake limits).
  const bonusNeedMinor = back
    ? toMinorUnits(stake)
    : (quotedLiability ?? toMinorUnits(liability))
  const bonusBlocked = !bonusOn
    ? null
    : quote?.bonus && !quote.bonus.eligible
      ? (bonusReasonText(quote.bonus.code, quote.bonus.reason) ??
        'This bet can’t use bonus credit.')
      : outcome && bonusOutcomeReason(outcome.outcomeId)
        ? bonusOutcomeReason(outcome.outcomeId)
        : stake > 0 && oddsValid && bonusNeedMinor > Number(pickedBonus?.balanceKobo ?? 0)
        ? `Not enough bonus credit for this ${back ? 'stake' : 'liability'}. Bonus and cash can’t be mixed in one bet.`
        : null

  const blocked = !open
    ? suspensionText(refusedReason !== undefined ? refusedReason : book.suspensionReason)
    : !oddsValid
      ? 'Enter odds above 1.00'
      : stake <= 0
        ? 'Enter a stake'
        : bonusBlocked
          ? 'Can’t use bonus here'
          : null

  const submit = async () => {
    if (!isSignedIn) return authNavigate('/signin')
    if (short) return navigate('/account-wallet')
    if (!outcome || blocked) return
    setError(null)
    idemKey.current ??= `slip-${randomId()}`
    try {
      const order = await place({
        bookId: book.bookId,
        outcomeId: outcome.outcomeId,
        side,
        odds: odds.toFixed(2),
        stake: String(toMinorUnits(stake)),
        idempotencyKey: idemKey.current,
        timeInForce: tif,
        ...bonusFields,
      })
      idemKey.current = null
      setLastOrder(order)
      setAmount('')
      const matched = Number(order.matchedStakeMinor)
      showSuccessToast(
        order.status === 'FILLED'
          ? `${back ? 'Backed' : 'Laid'} ${order.outcome} at ${Number(order.limitOdds).toFixed(2)} · fully matched`
          : matched > 0
            ? `Part matched (${formatMinor(matched)}) · the rest ${tif === 'GTC' ? 'waits for a match' : 'was cancelled'}`
            : tif === 'GTC'
              ? 'Order placed · waiting for a match'
              : 'Nothing matched at your odds',
      )
    } catch (err) {
      const e = betError(err, 'Unable to place this bet')
      if (e.code) idemKey.current = null
      if (e.code === 'MARKET_SUSPENDED') {
        const reason = typeof e.details.reason === 'string' ? e.details.reason : null
        setRefused({ bookId: book.bookId, reason })
        return
      }
      if (e.code === BONUS_NOT_ACTIVE_CODE) {
        // The picked bonus ended: reload the list and fall back to the default.
        setPickedBonusId(null)
        void queryClient.invalidateQueries({ queryKey: BONUS_KEY })
      }
      setError({
        code: e.code,
        message: isBonusErrorCode(e.code) ? bonusText(e.code, e.details, e.message, back) : e.message,
      })
    }
  }

  const handleCancel = async () => {
    if (!toCancel) return
    try {
      await cancel(toCancel.orderId)
      showSuccessToast('Unmatched part cancelled; your money is back')
      setToCancel(null)
    } catch (err) {
      showWarningToast(betError(err, 'Unable to cancel').message)
    }
  }

  const bestHere = side === 'BACK' ? outcome?.exchange?.bestBack : outcome?.exchange?.bestLay

  return (
    <div className='flex flex-col gap-3'>
      <SlipTabs
        value={tab}
        onChange={setTab}
        slipCount={stake > 0 ? 1 : 0}
        mineCount={mine.length}
      />

      {tab === 'mine' ? (
        <div className='flex flex-col gap-2 rounded-2xl border border-border bg-card p-4'>
          {!isSignedIn ? (
            <p className='py-6 text-center text-sm text-neutral-10'>
              Sign in to see your Peer bets.
            </p>
          ) : mine.length === 0 ? (
            <p className='py-6 text-center text-sm text-neutral-10'>
              No Peer bets on this market yet.
            </p>
          ) : (
            mine.map((o) => (
              <SportsOrderRow key={o.orderId} order={o} onCancel={setToCancel} compact />
            ))
          )}
        </div>
      ) : (
        <div className='flex flex-col gap-4 rounded-2xl border border-border bg-card p-4'>
          {/* Selection */}
          <div className='flex flex-col gap-2'>
            <div>
              <p className='text-sm font-bold text-black'>{market.title}</p>
              <SlipOpponent kind='EXCHANGE' sports={sports} />
            </div>
            <div className='grid grid-cols-2 gap-1 rounded-lg bg-white p-1'>
              {(['BACK', 'LAY'] as const).map((s) => (
                <button
                  key={s}
                  type='button'
                  onClick={() => outcome && onSelect(outcome.outcomeId, s)}
                  className={`flex items-center justify-center gap-1 rounded-md py-1.5 text-xs font-bold transition-colors ${
                    side === s
                      ? s === 'BACK'
                        ? 'bg-success text-white'
                        : 'bg-error text-white'
                      : 'text-neutral-10 hover:text-black'
                  }`}
                >
                  {s === 'BACK' ? 'Back (it happens)' : 'Lay (it doesn’t)'}
                  <InfoTip
                    text={s === 'BACK' ? TERM_TIPS.back : TERM_TIPS.lay}
                    label={s === 'BACK' ? 'What Back means' : 'What Lay means'}
                    size={13}
                  />
                </button>
              ))}
            </div>
            <div className='flex flex-col gap-1 rounded-xl bg-white p-2'>
              {book.outcomes.map((o) => {
                const active = o.outcomeId === outcome?.outcomeId
                const noBonus = bonusOutcomeReason(o.outcomeId)
                return (
                  <button
                    key={o.outcomeId}
                    type='button'
                    onClick={() => onSelect(o.outcomeId, side)}
                    title={noBonus ?? undefined}
                    className={`flex items-center gap-2 rounded-lg border px-2 py-1.5 text-left text-sm font-semibold transition-colors ${noBonus ? 'opacity-50' : ''} ${
                      active
                        ? back
                          ? 'border-success bg-market-success text-success'
                          : 'border-error bg-market-error text-error'
                        : 'border-transparent text-black hover:bg-hover/50'
                    }`}
                  >
                    <TeamLogo team={findTeam(market.teams, o.label)} size={20} />
                    <span className='min-w-0 flex-1'>
                      <span className='block truncate'>{o.label}</span>
                      {noBonus && (
                        <span className='block text-[11px] font-normal text-neutral-10'>
                          {noBonus}
                        </span>
                      )}
                    </span>
                  </button>
                )
              })}
            </div>
          </div>

          {!open && (
            <Notice>
              {suspensionText(refusedReason !== undefined ? refusedReason : book.suspensionReason)}.
            </Notice>
          )}

          {/* Odds */}
          <div className='flex items-center justify-between gap-3'>
            <span className='text-sm font-medium text-black'>
              Your odds <InfoTip text={TERM_TIPS.yourOdds} label='What Your odds means' />
              <span className='block text-[11px] font-normal text-neutral-10'>
                {bestHere?.odds
                  ? `Best now ${Number(bestHere.odds).toFixed(2)}`
                  : 'Nothing on offer yet'}
              </span>
            </span>
            <div className='flex items-center gap-1.5'>
              <button
                type='button'
                aria-label='Lower odds'
                onClick={() => setOdds(stepOdds(odds, -1))}
                className='h-9 w-9 rounded-lg bg-white text-lg font-bold text-black hover:bg-hover'
              >
                −
              </button>
              <div className='flex w-24 flex-col items-center rounded-lg bg-white py-1'>
                <input
                  type='text'
                  inputMode='decimal'
                  value={oddsFor.text}
                  onChange={(e) =>
                    setOddsFor({ key, text: e.target.value.replace(/[^\d.]/g, '') })
                  }
                  onBlur={() => oddsValid && setOdds(snapOdds(odds))}
                  aria-label='Odds'
                  className='w-full bg-transparent text-center text-sm font-bold text-black outline-none'
                />
                <span className='text-[10px] text-neutral-10'>{oddsSubLabel(odds, format)}</span>
              </div>
              <button
                type='button'
                aria-label='Raise odds'
                onClick={() => setOdds(stepOdds(odds, 1))}
                className='h-9 w-9 rounded-lg bg-white text-lg font-bold text-black hover:bg-hover'
              >
                +
              </button>
            </div>
          </div>

          <StakeField
            label={back ? 'Stake' : 'Backer’s stake'}
            tip={back ? undefined : TERM_TIPS.backersStake}
            value={amount}
            onChange={(v) => {
              setError(null)
              setAmount(v)
            }}
            available={
              !isSignedIn ? null : bonusOn && pickedBonus ? toMajorUnits(pickedBonus.balanceKobo) : cash
            }
            invalid={short}
          />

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

          <div className='grid grid-cols-2 gap-1 rounded-lg bg-white p-1'>
            {(
              [
                ['GTC', 'Keep unmatched waiting', TERM_TIPS.keepWaiting],
                ['IOC', 'Cancel unmatched', TERM_TIPS.cancelUnmatched],
              ] as const
            ).map(([v, text, tip]) => (
              <button
                key={v}
                type='button'
                onClick={() => setTif(v)}
                className={`flex items-center justify-center gap-1 rounded-md py-1.5 text-[11px] font-semibold transition-colors ${
                  tif === v ? 'bg-hover text-black' : 'text-neutral-10 hover:text-black'
                }`}
              >
                {text}
                <InfoTip text={tip} label={`What ${text} means`} size={12} />
              </button>
            ))}
          </div>

          {/* Breakdown */}
          <div className='flex flex-col gap-1.5 text-sm'>
            {!back && (
              <Line
                label='Your liability'
                tip={TERM_TIPS.liability}
                value={
                  quotedLiability != null
                    ? formatMinor(quotedLiability)
                    : stake > 0 && oddsValid
                      ? formatCurrency(liability)
                      : '-'
                }
                hint='Held now. You lose this if it happens.'
              />
            )}
            {quote ? (
              <>
                <Line label='Payout before charges' value={formatMinor(quote.grossPayoutMinor)} />
                {quote.charges.map((c) => (
                  <Line
                    key={c.code}
                    label={c.label}
                    tip={TERM_TIPS.commission}
                    value={`− ${formatMinor(c.amountMinor)}`}
                    hint={`${c.rateBps / 100}% of profit`}
                  />
                ))}
              </>
            ) : (
              <Line
                label='Charges'
                value='On profit only'
                hint='Shown here once your bet is priced.'
              />
            )}
            <div className='mt-1 flex flex-col gap-1 border-t border-border/60 pt-2'>
              {bonusOn && pickedBonus ? (
                // A bonus win pays the profit only, as withdrawable cash; the
                // bonus stake (or liability) is used up either way. The figure
                // comes from the server only: never worked out here.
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
                    label={`Withdrawable profit if it ${back ? 'happens' : 'doesn’t happen'}`}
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
                        : stake > 0 && oddsValid
                          ? formatCurrency(liability + winAmount)
                          : '-'
                    }
                    hint={
                      quote
                        ? `If it ${back ? 'happens' : 'doesn’t happen'}, after charges · net odds ${Number(quote.netOdds).toFixed(2)}`
                        : `If it ${back ? 'happens' : 'doesn’t happen'}, before charges.`
                    }
                    big
                  />
                  <Line
                    label='Potential profit'
                    value={
                      quotedProfitMinor != null
                        ? formatMinor(quotedProfitMinor)
                        : stake > 0 && oddsValid
                          ? formatCurrency(winAmount)
                          : '-'
                    }
                    tone='text-success'
                    big
                  />
                </>
              )}
            </div>
          </div>

          {short &&<Notice>Not enough funds for this {back ? 'stake' : 'liability'}.</Notice>}
          {quoteRefusal && !error && <Notice tone='error'>{quoteRefusal}</Notice>}
          {error && (
            <Notice tone='error'>
              {error.message}
              {error.code === 'KYC_REQUIRED' && (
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
                  : (blocked ??
                    `Place Bet${bonusOn ? ' with bonus' : ''} (${back ? 'Back' : 'Lay'} ${outcome?.label ?? ''})`)
            }
            variation='primary'
            size='large'
            className='w-full shrink-0'
            loading={isPending}
            disabled={(isSignedIn && suspended) || (isSignedIn && !short && blocked != null)}
            onClick={submit}
          />
          {isSignedIn && suspended && <SuspendedHint className='-mt-2 text-center' />}

          {lastOrder && (
            <div className='flex flex-col gap-2 rounded-lg bg-white p-3'>
              <span className='text-xs font-semibold text-black'>Your last bet</span>
              <SportsFillSplit order={lastOrder} />
              {lastOrder.funding === 'BONUS' ? (
                <span className='text-xs text-neutral-10'>
                  Paid with bonus · profit {formatMinor(lastOrder.netPayoutMinor)} if it{' '}
                  {lastOrder.side === 'BACK' ? 'wins' : 'loses'}. Bonus bets can’t be cashed out.
                </span>
              ) : (
                lastOrder.fills.flatMap((f) => f.charges).length > 0 && (
                  <span className='text-xs text-neutral-10'>
                    Pays {formatMinor(lastOrder.netPayoutMinor)} after charges if it{' '}
                    {lastOrder.side === 'BACK' ? 'wins' : 'loses'}.
                  </span>
                )
              )}
            </div>
          )}
        </div>
      )}

      <ConfirmationModal
        open={Boolean(toCancel)}
        title='Cancel the unmatched part?'
        description='Matched bets stand. The money held for the unmatched part comes back now.'
        confirmText='Cancel unmatched'
        isConfirming={cancelling}
        onClose={() => setToCancel(null)}
        onConfirm={handleCancel}
      />
    </div>
  )
}

export default SportsExchangeSlip
