import { useState } from 'react'
import OrderForm, { type PlacedOrder } from './OrderForm'
import PredictionSuccessModal from './PredictionSuccessModal'
import TradeModal, { type TradeSide } from './TradeModal'
import { MarketPositionRow } from './SellPanel'
import ExchangePanel from '../exchange/ExchangePanel'
import HouseSlip from '../house/HouseSlip'
import SportsExchangeSlip from '../house/SportsExchangeSlip'
import type { BookMode } from '../exchange/BookModeCards'
import { useMarketPositions } from '../../data_layer/bets'
import { BOOK_POLL_MS } from '../../data_layer/house'
import useMarketBooks from '../../hooks/useMarketBooks'
import type { UiMarket, UiOutcome } from '../../types/market.types'
import type { BackLay } from '../../types/house.types'
import BetKindBadge from '../bets/BetKindBadge'
import { BET_KIND_HINT } from '../../utils/betKind'

interface TradePanelProps {
  market: UiMarket
  selectedOutcome?: UiOutcome
  onSelectOutcome: (outcome: UiOutcome) => void
  /** Names the question and the result this market stands for, e.g.
   *  "Match Winner" / "Al Ain FC", in place of the market's own question
   *  (see OrderForm's `pickLabel`). Yes/No still picks the side. */
  pick?: { heading: string; label: string }
  /** Badge the slip vs SantiBet / Peer: sports that aren't live or esports.
   *  Known from the event: a market fetched alone says "General". */
  sports?: boolean
  /** Which book to bet on, picked with the page's mode cards. Falls back to
   *  the market's first mode when it doesn't have that book. */
  book?: BookMode
  /** Sports Exchange: back or lay, when the page's table picks it. */
  exchangeSide?: BackLay
  onExchangeSide?: (side: BackLay) => void
}

/**
 * The prediction panel on a market. Positions already held here sit at the
 * top with their live value and a cash-out; the buy/sell screen (TradeModal)
 * is offered after a prediction is placed.
 */
const TradePanel = ({
  market,
  selectedOutcome,
  onSelectOutcome,
  pick,
  sports,
  book,
  exchangeSide,
  onExchangeSide,
}: TradePanelProps) => {
  const { house, sportsExchange, legacyExchange, modes, closed, predictionKind } =
    useMarketBooks(market.id, {
      refetchMs: BOOK_POLL_MS,
      betTypes: market.betTypes,
    })
  const activeBook: BookMode = book && modes.includes(book) ? book : modes[0]
  const [ownSide, setOwnSide] = useState<BackLay>('BACK')
  const side = exchangeSide ?? ownSide
  const [placed, setPlaced] = useState<PlacedOrder | null>(null)
  const [trade, setTrade] = useState<{
    side: TradeSide
    outcome?: UiOutcome
  } | null>(null)
  const { positions } = useMarketPositions(market.id)

  const outcome = selectedOutcome ?? market.yes ?? market.outcomes[0]

  const openTradeFromSuccess = () => {
    const tradedOutcome = market.outcomes.find(
      (o) => o.id === placed?.bet.outcomeId,
    )
    setPlaced(null)
    setTrade({ side: 'buy', outcome: tradedOutcome })
  }

  const selectById = (id: string) => {
    const o = market.outcomes.find((x) => x.id === id)
    if (o) onSelectOutcome(o)
  }

  // `betTypes` is empty: the market takes no new bets.
  if (closed) {
    return (
      <div className='flex flex-col gap-1 rounded-2xl border border-border bg-card p-4'>
        <p className='text-sm font-bold text-black'>{pick?.heading ?? market.title}</p>
        <p className='text-sm text-neutral-10'>This market isn’t taking new bets.</p>
      </div>
    )
  }

  // vs SantiBet: quoted fixed-odds bets (the legacy slip refuses these).
  if (activeBook === 'house' && house) {
    return (
      <HouseSlip
        sports={sports}
        market={market}
        book={house}
        pickLabel={pick?.label}
        selectedOutcomeId={outcome?.id}
        onSelectOutcome={selectById}
      />
    )
  }

  // The Exchange slips are their own cards (Bet slip / My bets).
  if (activeBook === 'exchange' && sportsExchange) {
    return (
      <SportsExchangeSlip
        sports={sports}
        market={market}
        book={sportsExchange}
        selectedOutcomeId={outcome?.id}
        side={side}
        onSelect={(id, s) => {
          selectById(id)
          setOwnSide(s)
          onExchangeSide?.(s)
        }}
      />
    )
  }
  if (activeBook === 'exchange' && legacyExchange) {
    return (
      <ExchangePanel
        sports={sports}
        market={market}
        exchange={legacyExchange}
        pickLabel={pick?.label}
        // Bonus only on share markets with no bookId.
        bonusAllowed={!house && !sportsExchange}
        selectedOutcomeId={outcome?.id}
        onSelectOutcome={selectById}
      />
    )
  }

  return (
    <div className='flex flex-col gap-4 rounded-2xl border border-border bg-card p-4'>
      <div>
        <p className='text-sm font-bold text-black'>
          {pick?.heading ?? market.title}
        </p>
        <p className='text-sm font-semibold text-black'>
          {pick?.label ?? outcome?.label ?? '-'}
        </p>
        {/* Pool or fixed odds, from the market's betTypes. */}
        {predictionKind && (
          <div className='mt-2 flex flex-wrap items-center gap-2'>
            <BetKindBadge kind={predictionKind} />
            <span className='text-xs text-neutral-10'>
              {predictionKind === 'POOL'
                ? 'Odds change until the market closes.'
                : BET_KIND_HINT[predictionKind]}
            </span>
          </div>
        )}
      </div>

      {positions.length > 0 && (
        <section className='flex flex-col gap-2'>
          <span className='text-xs font-semibold text-neutral-10 uppercase'>
            Your {positions.length === 1 ? 'position' : 'positions'}
          </span>
          {positions.map((position) => (
            <MarketPositionRow
              key={position.id}
              position={position}
              market={market}
            />
          ))}
        </section>
      )}

      <OrderForm
        market={market}
        outcome={outcome}
        onSelectOutcome={onSelectOutcome}
        onPlaced={setPlaced}
        pickLabel={pick?.label}
      />

      <PredictionSuccessModal
        order={placed}
        market={market}
        onClose={() => setPlaced(null)}
        onTrade={openTradeFromSuccess}
      />
      {trade && (
        <TradeModal
          open
          onClose={() => setTrade(null)}
          market={market}
          initialOutcome={trade.outcome}
          initialSide={trade.side}
        />
      )}
    </div>
  )
}

export default TradePanel
