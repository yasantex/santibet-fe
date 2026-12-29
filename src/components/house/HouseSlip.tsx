import { useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { useCookies } from 'react-cookie'
import { useDebounce } from 'use-debounce'
import { Button } from '../globals/Button'
import SuspendedHint from '../globals/SuspendedHint'
import TeamLogo from '../markets/TeamLogo'
import { SlipOpponent } from '../bets/BetKindBadge'
import { LiveBadge } from '../markets/LiveBits'
import HousePositionRow from './HousePositionRow'
import { Line, Notice, SlipTabs, StakeField } from './SlipParts'
import useSecondsLeft from '../../hooks/useSecondsLeft'
import { useSantiBetQuery } from '../../data_layer/utils'
import { useMarketPositions } from '../../data_layer/bets'
import { useHouseQuote, usePlaceHouseBet } from '../../data_layer/house'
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
import {
  betError,
  bookOutcomeLabel,
  oddsLabel,
  oddsSubLabel,
  suspensionText,
} from '../../utils/house'
import { findTeam, outcomeTone, TONE_STYLES } from '../../utils/marketDisplay'
import { randomId } from '../../utils/deviceFingerprint'
import { showSuccessToast } from '../../utils/toastUtils'
import { KYC_PATH } from '../../utils/authRedirect'
import type { UiMarket } from '../../types/market.types'
import type { WalletBalance } from '../../types/wallet.types'
import type { HouseQuote, MarketBookView } from '../../types/house.types'

interface HouseSlipProps {
  /** A sports game: the slip shows the vs SantiBet / Peer badge. */
  sports?: boolean
  market: UiMarket
  book: MarketBookView
  selectedOutcomeId?: string
  onSelectOutcome: (outcomeId: string) => void
  /** The result a Yes/No market stands for, e.g. "Arsenal". */
  pickLabel?: string
  /** Inside the combo slip: no tabs, no "My bets". */
  compact?: boolean
  onPlaced?: () => void
}

/**
 * Against the House: SantiBet takes the other side at the book's odds. The
 * stake is quoted (odds, charges on profit, exact net payout) and the quote
 * is accepted by id before it expires. Live bets wait out a short delay and
 * are checked again before they're accepted.
 */
const HouseSlip = ({
  sports,
  market,
  book,
  selectedOutcomeId,
  onSelectOutcome,
  pickLabel,
  compact,
  onPlaced,
}: HouseSlipProps) => {
  const navigate = useNavigate()
  const authNavigate = useAuthNavigate()
  const { format } = useOddsFormat()
  const [cookies] = useCookies(['token'])
  const isSignedIn = !!cookies?.token
  const suspended = useAccountSuspended()

  const [tab, setTab] = useState<'slip' | 'mine'>('slip')
  const [amount, setAmount] = useState('')
  const [error, setError] = useState<{ code: string | null; message: string } | null>(null)
  const [partialStake, setPartialStake] = useState<number | null>(null)
  // Odds the customer last saw, to say when a re-quote moved them.
  const [seenOdds, setSeenOdds] = useState<string | null>(null)
  const [placingUntil, setPlacingUntil] = useState<number | null>(null)
  const idemKey = useRef<string | null>(null)

  const outcomes = book.outcomes
  const outcome = outcomes.find((o) => o.outcomeId === selectedOutcomeId) ?? outcomes[0]
  const open = book.status === 'OPEN' && book.buyEnabled
  const stakeNum = Number(amount) || 0

  const { data: wallet } = useSantiBetQuery<WalletBalance>({
    path: '/wallet',
    queryKey: ['/wallet', {}],
    enabled: isSignedIn,
  })
  const cash = spendableBalance(wallet)
  const { positions } = useMarketPositions(market.id)
  const housePositions = positions.filter((p) => p.mode === 'HOUSE')

  const [quotedStake] = useDebounce(stakeNum, 300)
  const quoteBody = useMemo(
    () =>
      open && outcome && quotedStake > 0
        ? {
            bookId: book.bookId,
            outcomeId: outcome.outcomeId,
            stake: String(toMinorUnits(quotedStake)),
          }
        : null,
    [open, outcome, quotedStake, book.bookId],
  )
  const {
    data: quoteData,
    error: quoteError,
    refetch,
    isFetching,
  } = useHouseQuote(isSignedIn ? quoteBody : null)
  const quote: HouseQuote | undefined =
    quoteData &&
    quoteBody &&
    quoteData.outcomeId === quoteBody.outcomeId &&
    quoteData.stakeMinor === quoteBody.stake
      ? quoteData
      : undefined
  const quoteRefusal = quoteError && quoteBody ? betError(quoteError, 'Unable to price this bet') : null
  const secondsLeft = useSecondsLeft(quote?.expiresAt)
  const placingSecs = useSecondsLeft(placingUntil)

  const moved = quote && seenOdds && quote.odds !== seenOdds ? seenOdds : null
  // A new selection or stake starts fresh: nothing to compare against.
  const pickKey = `${outcome?.outcomeId}:${quotedStake}`
  const [seenKey, setSeenKey] = useState(pickKey)
  if (seenKey !== pickKey) {
    setSeenKey(pickKey)
    setSeenOdds(null)
    setPartialStake(null)
  }

  const maxStake = quote ? toMajorUnits(quote.maxStakeMinor) : null
  const partialFromQuote =
    quote?.reasonCodes.includes('PARTIAL_AVAILABLE') && maxStake ? maxStake : null
  const offerStake = partialStake ?? partialFromQuote
  const short = isSignedIn && wallet != null && stakeNum > cash

  const { mutateAsync: placeBet, isPending } = usePlaceHouseBet()

  const submit = async () => {
    if (!isSignedIn) return authNavigate('/signin')
    if (short) return navigate('/account-wallet')
    if (!quote) return
    // Odds changed since they were last shown: this click accepts them.
    if (moved || seenOdds == null) {
      setSeenOdds(quote.odds)
      if (moved) return
    }
    setError(null)
    // One key per quote: a retry of the same quote can't place twice.
    if (idemKey.current?.split(':')[0] !== quote.quoteId) {
      idemKey.current = `${quote.quoteId}:${randomId()}`
    }
    if (quote.isLive && quote.placementDelaySeconds) {
      setPlacingUntil(Date.now() + quote.placementDelaySeconds * 1000)
    }
    try {
      const res = await placeBet({ quoteId: quote.quoteId, idempotencyKey: idemKey.current })
      idemKey.current = null
      showSuccessToast(
        `Bet placed on ${outcome?.label} · pays ${formatMinor(res.receipt.netPayoutMinor)} if it wins`,
      )
      setAmount('')
      onPlaced?.()
    } catch (err) {
      const e = betError(err, 'Unable to place this bet')
      if (e.code) idemKey.current = null
      if (e.code === 'PARTIAL_AVAILABLE' && e.details.partialStakeMinor) {
        setPartialStake(toMajorUnits(String(e.details.partialStakeMinor)))
      }
      if (e.code === 'QUOTE_EXPIRED' || e.code === 'PRICE_MOVED') {
        // The fresh quote comes back with the error; re-quote and confirm again.
        void refetch()
      }
      setError({ code: e.code, message: e.message })
    } finally {
      setPlacingUntil(null)
    }
  }
  const blocked = !open
    ? suspensionText(book.suspensionReason)
    : stakeNum <= 0
      ? 'Enter a stake'
      : quoteRefusal
        ? 'Unavailable'
        : !quote
          ? 'Getting odds…'
          : null

  const dynamic = quote?.shares != null

  const slip = (
    <div className='flex flex-col gap-4 rounded-2xl border border-border bg-card p-4'>
      {/* Selection */}
      <div className='flex flex-col gap-2'>
        <div className='flex items-start justify-between gap-2'>
          <div className='min-w-0'>
            <p className='text-sm font-bold text-black'>
              {pickLabel ? `${pickLabel} – ` : ''}
              {market.title}
            </p>
            <SlipOpponent kind='HOUSE' sports={sports} />
          </div>
          {book.isLive && <LiveBadge />}
        </div>
        <div className='flex flex-col gap-1.5 rounded-xl bg-white p-2'>
          {outcomes.map((o, i) => {
            const active = o.outcomeId === outcome?.outcomeId
            const t = TONE_STYLES[outcomeTone(market, o.outcomeId, i)]
            return (
              <button
                key={o.outcomeId}
                type='button'
                onClick={() => {
                  setError(null)
                  onSelectOutcome(o.outcomeId)
                }}
                className={`flex items-center gap-2 rounded-lg border px-2 py-1.5 text-left transition-colors ${
                  active ? t.active : 'border-transparent hover:bg-hover/50'
                }`}
              >
                <TeamLogo team={findTeam(market.teams, o.label)} size={22} />
                <span className='min-w-0 flex-1 truncate text-sm font-semibold text-black'>
                  {o.label}
                </span>
                <span className='shrink-0 rounded-md bg-hover/60 px-2 py-0.5 text-sm font-bold text-black'>
                  {bookOutcomeLabel(o, format)}
                </span>
              </button>
            )
          })}
        </div>
      </div>

      {!open && <Notice>{suspensionText(book.suspensionReason)}.</Notice>}

      <StakeField
        value={amount}
        onChange={(v) => {
          setError(null)
          setAmount(v)
        }}
        available={isSignedIn ? cash : null}
        invalid={short}
      />

      {/* Breakdown */}
      <div
        className={`flex flex-col gap-1.5 text-sm transition-opacity ${
          isFetching && !quote ? 'opacity-60' : ''
        }`}
      >
        <Line
          label='Odds'
          value={
            quote
              ? `${oddsLabel(quote.odds, format)} (${oddsSubLabel(quote.odds, format)})`
              : outcome?.odds
                ? oddsLabel(outcome.odds, format)
                : '-'
          }
          hint={
            moved
              ? `Changed from ${oddsLabel(moved, format)}`
              : quote && secondsLeft != null
                ? `Held for ${secondsLeft}s, then refreshed`
                : undefined
          }
        />
        {dynamic && quote && (
          <>
            <Line
              label='Shares'
              value={Number(quote.shares).toLocaleString()}
              hint={`Each pays ${formatMinor(quote.shareValueMinor)} if it wins`}
            />
            {quote.chargeMinor && <Line label='You pay' value={formatMinor(quote.chargeMinor)} />}
            {quote.remainderMinor && Number(quote.remainderMinor) > 0 && (
              <Line
                label='Stays in your wallet'
                value={formatMinor(quote.remainderMinor)}
              />
            )}
          </>
        )}
        <Line
          label='Payout before charges'
          value={quote ? formatMinor(quote.grossPayoutMinor) : '-'}
        />
        {quote?.charges.map((c) => (
          <Line
            key={c.code}
            label={c.label}
            value={`− ${formatMinor(c.amountMinor)}`}
            hint={`${c.rateBps / 100}% of profit`}
          />
        ))}
        <div className='mt-1 flex flex-col gap-1 border-t border-border/60 pt-2'>
          <Line
            label='Potential payout'
            value={quote ? formatMinor(quote.netPayoutMinor) : '-'}
            hint={quote ? `Net odds ${Number(quote.netOdds).toFixed(2)}` : undefined}
            big
          />
          <Line
            label='Potential profit'
            value={quote ? formatMinor(quote.netProfitMinor) : '-'}
            tone='text-success'
            big
          />
        </div>
      </div>

      {quote?.isLive && (
        <Notice tone='info'>
          Live bet: after you confirm we wait {quote.placementDelaySeconds ?? 0}s and
          check the match again before accepting it.
        </Notice>
      )}
      {offerStake != null && offerStake > 0 && offerStake < stakeNum && (
        <Notice>
          We can accept up to {formatCurrency(offerStake)} on this right now.{' '}
          <button
            type='button'
            className='font-semibold underline'
            onClick={() => {
              setAmount(String(offerStake))
              setError(null)
            }}
          >
            Use {formatCurrency(offerStake)}
          </button>
        </Notice>
      )}
      {short && <Notice>Not enough funds for this stake.</Notice>}
      {(error ?? quoteRefusal) && (
        <Notice tone='error'>
          {(error ?? quoteRefusal)!.message}
          {(error ?? quoteRefusal)!.code === 'KYC_REQUIRED' && (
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
          placingSecs != null && isPending
            ? `Confirming… ${placingSecs}s`
            : !isSignedIn
              ? 'Sign in to bet'
              : short
                ? 'Add funds'
                : moved
                  ? 'Accept new odds'
                  : (blocked ?? 'Place Bet (Against the House)')
        }
        variation='primary'
        size='large'
        className='w-full shrink-0'
        loading={isPending && placingSecs == null}
        disabled={
          isPending ||
          (isSignedIn && suspended) ||
          (isSignedIn && !short && blocked != null)
        }
        onClick={submit}
      />
      {isSignedIn && suspended && <SuspendedHint className='-mt-2 text-center' />}
    </div>
  )

  if (compact) return slip

  return (
    <div className='flex flex-col gap-3'>
      <SlipTabs
        value={tab}
        onChange={setTab}
        slipCount={stakeNum > 0 ? 1 : 0}
        mineCount={housePositions.length}
      />
      {tab === 'slip' ? (
        slip
      ) : (
        <div className='flex flex-col gap-2 rounded-2xl border border-border bg-card p-4'>
          {!isSignedIn ? (
            <p className='py-6 text-center text-sm text-neutral-10'>
              Sign in to see your bets.
            </p>
          ) : housePositions.length === 0 ? (
            <p className='py-6 text-center text-sm text-neutral-10'>
              No open bets on this market.
            </p>
          ) : (
            housePositions.map((p) => (
              <HousePositionRow key={p.id} position={p} market={market} />
            ))
          )}
        </div>
      )}
    </div>
  )
}

export default HouseSlip
