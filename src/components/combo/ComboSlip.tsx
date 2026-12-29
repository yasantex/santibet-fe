import { useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { useCookies } from 'react-cookie'
import { isAxiosError } from 'axios'
import { useDebounce } from 'use-debounce'
import { HugeiconsIcon } from '@hugeicons/react'
import {
  ArrowLeft02Icon,
  Cancel01Icon,
  MultiplicationSignIcon,
  TicketStarIcon,
} from '@hugeicons/core-free-icons'
import { Button } from '../globals/Button'
import { MIN_COMBO_LEGS, useComboSlip } from '../../hooks/useComboSlip'
import { useComboBet, useComboQuote } from '../../data_layer/bets'
import { houseBook, useHouseMarket, useHouseBookIds } from '../../data_layer/house'
import HouseSlip from '../house/HouseSlip'
import HouseComboPanel from '../house/HouseComboPanel'
import { useMarket } from '../../data_layer/markets'
import OrderForm from '../markets/OrderForm'
import { isPeerOnly } from '../../utils/betKind'
import { marketHref } from '../../utils/marketDisplay'
import useAuthNavigate from '../../hooks/useAuthNavigate'
import { useSantiBetQuery } from '../../data_layer/utils'
import { showSuccessToast } from '../../utils/toastUtils'
import { betError } from '../../utils/house'
import {
  NAIRA,
  formatCurrency,
  sanitizeAmount,
  spendableBalance,
  toMajorUnits,
  toMinorUnits,
} from '../../utils/functions'
import type { WalletBalance } from '../../types/wallet.types'
import type { ComboLeg } from '../../types/combo.types'
import { useCurrentBonus } from '../../data_layer/bonuses'
import { shortOutcomeLabel, teamsFromTitle } from '../../utils/teamNames'
import { formatOdds } from '../../utils/odds'
import { randomId } from '../../utils/deviceFingerprint'
import { accountRefusalText } from '../../utils/accountRefusal'
import { KYC_PATH } from '../../utils/authRedirect'

const QUICK_ADDS = [100, 500, 1000, 2000]

const legOdds = (price: number) => (price > 0 ? 1 / price : 0)

// A re-quoted leg at least this far (0.5 points of probability) from the price
// on the slip is an odds change the player has to accept.
const PRICE_MOVE_THRESHOLD = 0.005

/** "Manchester City" → "MAN", same codes as the match cards. */
const legPickLabel = (leg: ComboLeg) => {
  const teams = leg.teams && leg.teams.length >= 2 ? leg.teams : null
  return shortOutcomeLabel(
    teams ? teams.map((t) => t.name) : teamsFromTitle(leg.eventTitle),
    teams ? teams.map((t) => t.shortName) : [],
  )(leg.outcomeLabel)
}

const LegRow = ({
  leg,
  shownPrice,
  movedFrom,
  unavailable,
  onRemove,
}: {
  leg: ComboLeg
  /** The price this leg would be accepted at now (combo margin included). */
  shownPrice: number
  /** The price shown before the market moved, when it moved; else undefined. */
  movedFrom?: number
  /** Why the leg can't be placed, when it can't. */
  unavailable?: 'UNAVAILABLE' | 'NO_ODDS'
  onRemove: () => void
}) => (
  <div className='flex items-start gap-3 rounded-xl border border-border bg-card p-3'>
    <div className='min-w-0 flex-1'>
      <p className='truncate text-xs text-neutral-10'>
        {leg.eventTitle}
        {leg.league ? ` · ${leg.league}` : ''}
      </p>
      <p className='truncate text-sm font-semibold text-black'>
        {leg.marketTitle}
      </p>
      <div className='mt-1 flex items-center gap-2'>
        <span
          title={leg.outcomeLabel}
          className='rounded-full bg-brand-green/15 px-2 py-0.5 text-xs font-bold text-black uppercase'
        >
          {legPickLabel(leg)}
        </span>
        {unavailable ? (
          <span className='text-xs font-semibold text-error'>
            {unavailable === 'NO_ODDS'
              ? 'No bookmaker odds yet · bet it on its own'
              : 'No longer available'}
          </span>
        ) : movedFrom != null ? (
          <span className='flex items-center gap-1 text-xs font-semibold'>
            <span className='text-neutral-10 line-through'>
              {formatOdds(legOdds(movedFrom))}
            </span>
            {/* Higher odds = lower price. */}
            <span className={shownPrice < movedFrom ? 'text-success' : 'text-error'}>
              {shownPrice < movedFrom ? '↑' : '↓'} {formatOdds(legOdds(shownPrice))}
            </span>
          </span>
        ) : (
          <span className='text-xs font-semibold text-neutral-10'>
            {formatOdds(legOdds(shownPrice))}
          </span>
        )}
      </div>
    </div>
    <button
      type='button'
      aria-label='Remove selection'
      onClick={onRemove}
      className='shrink-0 rounded-md p-1 text-neutral-10 hover:bg-hover hover:text-error'
    >
      <HugeiconsIcon icon={MultiplicationSignIcon} size={16} />
    </button>
  </div>
)

/**
 * One pick is a plain single bet: the market's own order form (quote, price
 * protection, bonus), so a player never has to build a combo to bet.
 */
const SingleBet = ({
  leg,
  onPlaced,
  onRemove,
  onClose,
}: {
  leg: ComboLeg
  onPlaced: () => void
  onRemove: () => void
  onClose: () => void
}) => {
  const navigate = useNavigate()
  const { toggle } = useComboSlip()
  const { data: fetched, isLoading, isError } = useMarket(leg.marketId, leg.eventId)
  // The single-market endpoint omits teams; reuse the ones the leg captured so
  // the order form can show crests.
  const market = useMemo(
    () =>
      fetched && !fetched.teams && leg.teams
        ? { ...fetched, teams: leg.teams }
        : fetched,
    [fetched, leg.teams],
  )
  const outcome = market?.outcomes.find((o) => o.id === leg.outcomeId)
  // A House market takes quoted House bets; the legacy form would be refused.
  const { data: books } = useHouseMarket(leg.marketId)
  const house = houseBook(books)

  return (
    <div className='flex flex-1 flex-col gap-4 overflow-y-auto px-5 py-4'>
      <div className='flex items-start gap-3'>
        <div className='min-w-0 flex-1'>
          <p className='truncate text-xs text-neutral-10'>
            {leg.eventTitle}
            {leg.league ? ` · ${leg.league}` : ''}
          </p>
          <p className='truncate text-sm font-semibold text-black'>
            {leg.marketTitle}
          </p>
        </div>
        <button
          type='button'
          aria-label='Remove selection'
          onClick={onRemove}
          className='shrink-0 rounded-md p-1 text-neutral-10 hover:bg-hover hover:text-error'
        >
          <HugeiconsIcon icon={MultiplicationSignIcon} size={16} />
        </button>
      </div>

      {isLoading ? (
        <div className='h-64 animate-pulse rounded-xl bg-card' />
      ) : isError || !market ? (
        <p className='text-sm text-neutral-10'>
          We couldn’t load this market. Remove it and try again.
        </p>
      ) : isPeerOnly(market) ? (
        // Added before Peer-only games opened their page, or Peer-only since.
        <div className='flex flex-col gap-3'>
          <p className='text-sm text-neutral-10'>
            This game only takes Peer bets, which are placed on its own page.
          </p>
          <Button
            type='button'
            text='Go to Peer bet'
            variation='primary'
            size='large'
            className='w-full'
            onClick={() => {
              onRemove()
              onClose()
              navigate(marketHref(market, leg.outcomeId))
            }}
          />
        </div>
      ) : house ? (
        <HouseSlip
          sports
          market={market}
          book={house}
          selectedOutcomeId={leg.outcomeId}
          onSelectOutcome={(id) => {
            const o = market.outcomes.find((x) => x.id === id)
            if (o) toggle(market, o)
          }}
          compact
          onPlaced={onPlaced}
        />
      ) : (
        <OrderForm
          market={market}
          outcome={outcome}
          // Switching the pick keeps the slip in step with the cards.
          onSelectOutcome={(o) => toggle(market, o)}
          submitText='Place bet'
          onPlaced={(order) => {
            showSuccessToast(
              `Bet placed on ${order.outcomeLabel} · pays ${formatCurrency(order.payout)} if it wins`,
            )
            onPlaced()
          }}
        />
      )}

      <p className='rounded-lg bg-hover/50 px-3 py-2 text-xs text-neutral-10'>
        Add a pick from another game to turn this into a combo.
      </p>
    </div>
  )
}

const ComboSlip = ({
  open,
  onClose,
}: {
  open: boolean
  onClose: () => void
}) => {
  const navigate = useNavigate()
  const authNavigate = useAuthNavigate()
  const [cookies] = useCookies(['token'])
  const isSignedIn = !!cookies?.token
  const { bonus } = useCurrentBonus(isSignedIn)

  const {
    legs,
    legCount,
    minLegs,
    combinedOdds,
    hasInvalidLeg,
    minStakeNaira,
    remove,
    clear,
    acceptPrices,
  } = useComboSlip()

  const [stake, setStake] = useState('')
  const [error, setError] = useState<string | null>(null)

  const { data: wallet } = useSantiBetQuery<WalletBalance>({
    path: '/wallet',
    queryKey: ['/wallet', {}],
    enabled: isSignedIn,
  })
  const cash = spendableBalance(wallet)

  const { mutateAsync: placeCombo, isPending } = useComboBet()
  // One id per combo submitted: a retry of the same combo (double tap,
  // timeout) sends the same id so the server places it once.
  const pendingCombo = useRef<{ key: string; id: string } | null>(null)
  const [errorCode, setErrorCode] = useState<string | null>(null)

  const stakeNum = Number(stake) || 0
  const enoughLegs = legCount >= minLegs

  // v3.5: combos are House-only on House markets. All House legs → the House
  // combo; a mix of House and older markets can't be combined.
  const { ids: houseBookIds } = useHouseBookIds(legs.map((l) => l.marketId))
  const houseLegs = legs.filter((l) => houseBookIds.get(l.marketId))
  const allHouse = legs.length >= MIN_COMBO_LEGS && houseLegs.length === legs.length
  const mixedBooks = houseLegs.length > 0 && houseLegs.length < legs.length

  // Server re-pricing of the slip: live leg prices, availability, combined
  // odds and payout. Legs are priced when added, so this is what catches odds
  // that moved (or games that closed) since.
  const [quotedStake] = useDebounce(stakeNum, 300)
  const quoteBody = useMemo(
    () =>
      legs.length >= MIN_COMBO_LEGS
        ? {
            stake: String(toMinorUnits(quotedStake)),
            legs: legs.map((l) => ({
              marketId: l.marketId,
              outcomeId: l.outcomeId,
            })),
          }
        : null,
    [legs, quotedStake],
  )
  const { data: quote, refetch: refetchQuote } = useComboQuote(
    isSignedIn ? quoteBody : null,
  )
  const quoteLegs = new Map(
    (quote?.legs ?? []).map((l) => [l.outcomeId, l] as const),
  )
  // outcomeId → why the leg can't be placed.
  const unavailable = new Map<string, 'UNAVAILABLE' | 'NO_ODDS'>()
  legs.forEach((l) => {
    const q = quoteLegs.get(l.outcomeId)
    if (q?.available === false) unavailable.set(l.outcomeId, q.reason ?? 'UNAVAILABLE')
  })
  // outcomeId → the market's new (fair) price, for legs whose market moved. A
  // leg's slip price is the market's own price, so it is compared with the
  // quote's pre-margin price: the house margin alone is not an odds move.
  const movedPrices: Record<string, number> = {}
  // outcomeId → what the leg is shown at: the quoted price, margin included.
  const shown: Record<string, { price: number; movedFrom?: number }> = {}
  legs.forEach((l) => {
    const q = quoteLegs.get(l.outcomeId)
    const quoted = Number(q?.price)
    const fair = Number(q?.fairPrice ?? q?.price)
    // Margin as a ratio, to show the old price the way the new one is shown.
    const margin = quoted > 0 && fair > 0 ? quoted / fair : 1
    shown[l.outcomeId] = { price: quoted > 0 ? quoted : l.price }
    if (fair > 0 && Math.abs(fair - l.price) >= PRICE_MOVE_THRESHOLD) {
      movedPrices[l.outcomeId] = fair
      shown[l.outcomeId].movedFrom = l.price * margin
    }
  })
  const oddsMoved = Object.keys(movedPrices).length > 0

  // The quote is only authoritative once its legs match the slip.
  const quoteMatches =
    !!quote &&
    quote.legs.length === legs.length &&
    legs.every((l) => quoteLegs.has(l.outcomeId))
  const quotedOdds = quoteMatches ? Number(quote.combinedOdds) || 0 : 0
  const totalOdds = quotedOdds > 0 ? quotedOdds : combinedOdds
  // Combo payout is stake × combined odds, so it tracks the stake as typed
  // without waiting on the debounced re-quote.
  const toWin = stakeNum * totalOdds
  const quotedMin = quoteMatches ? toMajorUnits(quote.minStakeMinor) : 0
  const minStake = quotedMin > 0 ? quotedMin : minStakeNaira
  // Short of cash: worded like the single-bet form so both say the same thing
  // (UAT 06-04). The full available balance can be staked (MAX).
  const shortfall = isSignedIn && wallet ? Math.max(stakeNum - cash, 0) : 0
  const shortfallNotice =
    shortfall > 0
      ? `You need ${formatCurrency(shortfall)} more to place this combo. Available: ${formatCurrency(cash)}.`
      : null
  const blocked = hasInvalidLeg || unavailable.size > 0
  const noOddsLeg = legs.find((l) => unavailable.get(l.outcomeId) === 'NO_ODDS')

  const handleStake = (value: string) => {
    setError(null)
    setStake(sanitizeAmount(value))
  }
  const addStake = (delta: number) => {
    setError(null)
    setStake(String((Number(stake) || 0) + delta))
  }

  const handlePlace = async () => {
    if (!isSignedIn) {
      onClose()
      // Back to this page after signing in; the slip itself is persisted.
      authNavigate('/signin')
      return
    }
    if (!enoughLegs) {
      setError(`Add at least ${minLegs} selections to place a combo.`)
      return
    }
    if (mixedBooks) {
      setError('Against the House selections can’t be combined with older markets.')
      return
    }
    const closedLeg = legs.find(
      (l) => l.closeTime && new Date(l.closeTime).getTime() <= Date.now(),
    )
    if (closedLeg) {
      setError(`${closedLeg.eventTitle} has closed. Remove it to continue.`)
      return
    }
    if (noOddsLeg) {
      setError(
        `${noOddsLeg.eventTitle} has no bookmaker odds yet, so it can't go in a combo. Remove it, or bet it on its own.`,
      )
      return
    }
    if (blocked) {
      setError('One of your selections is no longer available. Remove it to continue.')
      return
    }
    // Place only at odds the server has priced (they carry the house margin, so
    // the slip's own sum would overstate them and be refused as an odds move).
    if (!quoteMatches || quotedOdds <= 0) {
      void refetchQuote()
      setError('Checking the latest odds. Try again in a moment.')
      return
    }
    // Odds moved since the legs were added — this click accepts them.
    if (oddsMoved) {
      acceptPrices(movedPrices)
      setError(null)
      return
    }
    if (stakeNum <= 0) {
      setError('Enter a stake.')
      return
    }
    if (shortfallNotice) {
      setError(shortfallNotice)
      return
    }
    if (minStake != null && stakeNum < minStake) {
      setError(`Minimum combo stake is ${NAIRA}${minStake.toLocaleString()}.`)
      return
    }

    const payload = {
      stake: String(toMinorUnits(stakeNum)),
      legs: legs.map((l) => ({
        marketId: l.marketId,
        outcomeId: l.outcomeId,
      })),
      // The odds on screen; the API rejects the combo if they've drifted.
      expectedCombinedOdds: quotedOdds.toFixed(4),
    }
    const key = JSON.stringify(payload)
    if (pendingCombo.current?.key !== key) pendingCombo.current = { key, id: randomId() }
    setErrorCode(null)
    try {
      await placeCombo({ ...payload, clientOrderId: pendingCombo.current.id })
      pendingCombo.current = null
      showSuccessToast(
        `Combo placed · pays ${formatCurrency(toWin)} if all win`,
      )
      clear()
      setStake('')
      onClose()
      navigate('/account-portfolio')
    } catch (err) {
      // The server answered, so a fixed-up retry is a new combo. With no
      // answer (timeout, network) it may have gone through: keep the id.
      if (isAxiosError(err) && err.response) pendingCombo.current = null
      if (
        isAxiosError(err) &&
        err.response?.data?.code === 'COMBO_ODDS_MOVED'
      ) {
        void refetchQuote()
        setError('Odds moved before your combo was placed. Check the new odds and try again.')
        return
      }
      if (isAxiosError(err)) setErrorCode(err.response?.data?.code ?? null)
      setError(
        isAxiosError(err)
          ? (accountRefusalText(err.response?.data) ??
            betError(
              err,
              'Could not place your combo. Odds may have moved. Try again.',
            ).message)
          : 'Could not place your combo.',
      )
    }
  }

  return (
    <>
      {/* Backdrop */}
      <div
        aria-hidden={!open}
        onClick={onClose}
        className={`fixed inset-0 z-50 bg-black/40 transition-opacity duration-200 ${
          open ? 'opacity-100' : 'pointer-events-none opacity-0'
        }`}
      />

      {/* Slide-over */}
      <aside
        aria-hidden={!open}
        className={`fixed inset-y-0 right-0 z-50 flex w-full max-w-100 flex-col bg-white shadow-2xl transition-transform duration-300 ease-out ${
          open ? 'translate-x-0' : 'translate-x-full'
        }`}
      >
        {/* Header */}
        <div className='flex items-center justify-between border-b border-border px-5 py-4'>
          <div className='flex items-center gap-2'>
            <button
              type='button'
              aria-label='Back'
              onClick={onClose}
              className='-ml-1.5 rounded-md p-1.5 text-black hover:bg-hover'
            >
              <HugeiconsIcon icon={ArrowLeft02Icon} size={20} />
            </button>
            <HugeiconsIcon
              icon={TicketStarIcon}
              size={20}
              className='text-black'
            />
            <h2 className='text-base font-bold text-black'>Bet slip</h2>
            {legCount > 0 && (
              <span className='rounded-full bg-brand-green px-2 py-0.5 text-xs font-bold text-black'>
                {legCount}
              </span>
            )}
          </div>
          <button
            type='button'
            aria-label='Close bet slip'
            onClick={onClose}
            className='rounded-md p-1.5 text-neutral-10 hover:bg-hover hover:text-black'
          >
            <HugeiconsIcon icon={Cancel01Icon} size={18} />
          </button>
        </div>

        {legCount === 0 ? (
          <div className='flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center'>
            <HugeiconsIcon
              icon={TicketStarIcon}
              size={40}
              className='text-neutral-10/50'
            />
            <p className='text-sm font-semibold text-black'>
              Your slip is empty
            </p>
            <p className='text-xs text-neutral-10'>
              Tap a sports outcome to bet on it. Add picks from more games to
              make a combo. Every pick has to win for a combo to pay out.
            </p>
            <div className='flex gap-2'>
              <Button
                type='button'
                text='Browse sports'
                variation='plain'
                size='medium'
                className='w-fit!'
                onClick={() => {
                  onClose()
                  navigate('/category/Sports')
                }}
              />
              <Button
                type='button'
                text='Close'
                variation='plain'
                size='medium'
                className='w-fit!'
                onClick={onClose}
              />
            </div>
          </div>
        ) : legCount === 1 ? (
          <SingleBet
            leg={legs[0]}
            onRemove={() => remove(legs[0].outcomeId)}
            onClose={onClose}
            onPlaced={() => {
              clear()
              onClose()
            }}
          />
        ) : allHouse ? (
          <HouseComboPanel
            legs={legs}
            bookIds={houseBookIds}
            onRemove={remove}
            onClear={clear}
            onPlaced={() => {
              clear()
              onClose()
              navigate('/account-portfolio')
            }}
          />
        ) : (
          <>
            {/* Legs */}
            <div className='flex flex-1 flex-col gap-2.5 overflow-y-auto px-5 py-4'>
              <div className='flex items-center justify-between'>
                <p className='text-xs font-semibold text-neutral-10 uppercase'>
                  {legCount} selection{legCount > 1 ? 's' : ''}
                </p>
                <button
                  type='button'
                  onClick={clear}
                  className='text-xs font-semibold text-neutral-10 hover:text-error'
                >
                  Clear all
                </button>
              </div>
              {legs.map((leg) => (
                <LegRow
                  key={leg.outcomeId}
                  leg={leg}
                  shownPrice={shown[leg.outcomeId]?.price ?? leg.price}
                  movedFrom={shown[leg.outcomeId]?.movedFrom}
                  unavailable={unavailable.get(leg.outcomeId)}
                  onRemove={() => remove(leg.outcomeId)}
                />
              ))}
              {mixedBooks && (
                <p className='rounded-lg bg-warning/10 px-3 py-2 text-xs font-medium text-black'>
                  Against the House selections can’t be combined with selections
                  from older markets. Remove one kind to continue.
                </p>
              )}
              {!enoughLegs && (
                <p className='rounded-lg bg-hover/50 px-3 py-2 text-xs text-neutral-10'>
                  Add at least {minLegs} selections from different games to place
                  a combo.
                </p>
              )}
            </div>

            {/* Footer / stake */}
            <div className='flex flex-col gap-3 border-t border-border px-5 py-4'>
              <div className='flex items-center justify-between rounded-lg bg-brand-green/10 px-3 py-2.5'>
                <span className='text-sm font-semibold text-black'>
                  Total odds
                </span>
                <span className='text-lg font-bold text-black'>
                  {formatOdds(totalOdds)}
                </span>
              </div>

              {oddsMoved && (
                <p className='rounded-lg bg-warning/10 px-3 py-2 text-xs font-medium text-warning'>
                  Odds have changed on{' '}
                  {Object.keys(movedPrices).length === 1
                    ? 'a selection'
                    : `${Object.keys(movedPrices).length} selections`}
                  . Accept the new odds to continue.
                </p>
              )}

              <div className='flex items-center justify-between text-xs'>
                <span className='text-neutral-10'>Stake</span>
                {isSignedIn && (
                  <span className='text-neutral-10'>
                    Available: {formatCurrency(cash)}
                  </span>
                )}
              </div>
              {bonus && (
                <p className='-mt-1 text-xs text-neutral-10'>
                  Combo bets use cash only. Bonus credit can’t be used here.
                </p>
              )}
              <div className='flex items-center rounded-lg border-2 border-black px-3 py-2.5'>
                <span className='text-sm font-bold text-neutral-10'>
                  {NAIRA}
                </span>
                <input
                  type='text'
                  inputMode='decimal'
                  value={stake}
                  onChange={(e) => handleStake(e.target.value)}
                  placeholder='0.00'
                  className='w-full bg-transparent px-1 text-sm font-bold text-black outline-none'
                />
              </div>
              <div className='flex flex-wrap items-center gap-2'>
                {QUICK_ADDS.map((v) => (
                  <button
                    key={v}
                    type='button'
                    onClick={() => addStake(v)}
                    className='rounded-full bg-hover px-3 py-1 text-xs font-semibold text-neutral-10 hover:text-black'
                  >
                    +{NAIRA}
                    {v.toLocaleString()}
                  </button>
                ))}
                {isSignedIn && cash > 0 && (
                  <button
                    type='button'
                    onClick={() => handleStake(String(Math.floor(cash * 100) / 100))}
                    className='rounded-full bg-hover px-3 py-1 text-xs font-semibold text-neutral-10 hover:text-black'
                  >
                    MAX
                  </button>
                )}
              </div>

              <div className='flex items-center justify-between border-t border-border/60 pt-3'>
                <span className='text-sm text-neutral-10'>Payout if all win</span>
                <span className='text-lg font-bold text-black'>
                  {formatCurrency(toWin)}
                </span>
              </div>
              {stakeNum > 0 && (
                <div className='-mt-2 flex items-center justify-between'>
                  <span className='text-sm text-neutral-10'>Profit</span>
                  <span className='text-sm font-semibold text-success'>
                    +{formatCurrency(Math.max(toWin - stakeNum, 0))}
                  </span>
                </div>
              )}

              {shortfallNotice && !error && (
                <p className='rounded-lg bg-warning/10 px-3 py-2 text-xs font-medium text-black'>
                  {shortfallNotice}
                </p>
              )}
              {error && (
                <div className='flex flex-col gap-2 rounded-lg bg-error-bg px-3 py-2 text-xs font-medium text-error'>
                  <p>{error}</p>
                  {errorCode === 'KYC_REQUIRED' && (
                    <button
                      type='button'
                      onClick={() => {
                        onClose()
                        navigate(KYC_PATH)
                      }}
                      className='self-start rounded-full bg-error/15 px-3 py-1 font-semibold hover:bg-error/25'
                    >
                      Verify identity
                    </button>
                  )}
                </div>
              )}

              <Button
                type='button'
                text={
                  !isSignedIn
                    ? 'Sign in to place combo'
                    : oddsMoved
                      ? 'Accept new odds'
                      : `Place combo · ${NAIRA}${(stakeNum || 0).toLocaleString()}`
                }
                variation='primary'
                size='large'
                className='w-full'
                loading={isPending}
                disabled={isSignedIn && (!enoughLegs || blocked)}
                onClick={handlePlace}
              />
              <Button
                type='button'
                text='Close'
                variation='plain'
                size='large'
                className='w-full'
                onClick={onClose}
              />
              <p className='text-center text-[11px] text-neutral-10'>
                Odds are checked again when you place. Every leg must win.
              </p>
            </div>
          </>
        )}
      </aside>
    </>
  )
}

export default ComboSlip
