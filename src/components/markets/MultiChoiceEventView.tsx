import { useMemo, useState } from 'react'
import { HugeiconsIcon } from '@hugeicons/react'
import { Calendar03Icon, ChartLineData02Icon } from '@hugeicons/core-free-icons'
import { useOddsFormat } from '../../hooks/useOddsFormat'
import TradePanel from './TradePanel'
import MarketInfoAccordion from './MarketInfoAccordion'
import { useMarketChart } from '../../data_layer/markets'
import GameLines from './GameLines'
import EventOutcomesChart from './EventOutcomesChart'
import MatchHeader from './MatchHeader'
import BookModeCards, { type BookMode } from '../exchange/BookModeCards'
import ExchangeTable, { type ExchangeTableRow } from '../exchange/ExchangeTable'
import HowItWorksCard from '../exchange/HowItWorksCard'
import useMarketBooks from '../../hooks/useMarketBooks'
import { OpponentBadges } from '../bets/BetKindBadge'
import { hidesOpponents } from '../../utils/betKind'
import {
  EXCHANGE_BOOK_POLL_MS,
  hasExchange,
  useExchangeMarkets,
} from '../../data_layer/exchange'
import ModalComponent from '../globals/ModalComponent'
import ComboMarketPanel from '../combo/ComboMarketPanel'
import { isSportsMarket } from '../../hooks/useComboSlip'
import {
  categoryIcon,
  eventMarketLabels,
  findTeam,
  MARKET_STATUS_LABELS,
  matchResultChoices,
} from '../../utils/marketDisplay'
import VolumeFigures from './VolumeFigures'
import type { UiEvent, UiMarket, UiOutcome } from '../../types/market.types'

const formatEndDate = (iso?: string) => {
  if (!iso) return ''
  const d = new Date(iso)
  return Number.isNaN(d.getTime())
    ? ''
    : d.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' })
}

const isDesktop = () => window.matchMedia('(min-width: 1024px)').matches

/** One choice: name + volume, chance, Buy Yes / Buy No. */
const ChoiceRow = ({
  market,
  label,
  selected,
  selectedOutcomeId,
  onSelect,
}: {
  market: UiMarket
  label: string
  selected: boolean
  selectedOutcomeId?: string
  onSelect: (market: UiMarket, outcome?: UiOutcome) => void
}) => {
  const { priceLabel, chanceLabel } = useOddsFormat()
  const open = market.status === 'open'
  const winner = market.resolvedOutcomeId
    ? market.outcomes.find((o) => o.id === market.resolvedOutcomeId)
    : undefined
  // Long shots read faded, as on Polymarket.
  const longShot = (market.yes?.price ?? 0) < 0.01
  const sides = [
    {
      outcome: market.yes,
      solid: 'bg-success text-white',
      soft: 'bg-market-success text-success hover:bg-success hover:text-white',
    },
    {
      outcome: market.no,
      solid: 'bg-error text-white',
      soft: 'bg-market-error text-error hover:bg-error hover:text-white',
    },
  ]

  return (
    <div
      role='button'
      tabIndex={0}
      aria-pressed={selected}
      onClick={() => onSelect(market)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') onSelect(market)
      }}
      className={`grid cursor-pointer grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-3 rounded-lg border-b border-border/60 px-3 py-4 transition-colors md:grid-cols-[minmax(0,1fr)_120px_minmax(0,320px)] ${
        selected ? 'bg-hover' : 'hover:bg-hover/50'
      } ${open ? '' : 'opacity-70'}`}
    >
      <div className='flex min-w-0 flex-col gap-0.5'>
        <span className='truncate text-base font-semibold text-black'>{label}</span>
        <span className='flex flex-wrap gap-x-2 text-xs text-neutral-10'>
          <VolumeFigures markets={[market]} />
        </span>
      </div>

      <span
        className={`text-right text-2xl font-bold tabular-nums md:text-center md:text-3xl ${
          longShot ? 'text-neutral-10/70' : 'text-black'
        }`}
      >
        {chanceLabel(market.yes)}
      </span>

      <div className='col-span-2 grid grid-cols-2 gap-2 md:col-span-1'>
        {open ? (
          sides.map(({ outcome, solid, soft }) =>
            outcome ? (
              <button
                key={outcome.id}
                type='button'
                onClick={(e) => {
                  e.stopPropagation()
                  onSelect(market, outcome)
                }}
                className={`cursor-pointer truncate rounded-lg px-2 py-3 text-sm font-semibold transition-colors ${
                  selected && selectedOutcomeId === outcome.id ? solid : soft
                }`}
              >
                Buy {outcome.label} {priceLabel(market, outcome)}
              </button>
            ) : null,
          )
        ) : (
          <span className='col-span-2 rounded-lg bg-hover/60 py-3 text-center text-sm font-semibold text-neutral-10'>
            {winner
              ? `Resolved · ${winner.label}`
              : (MARKET_STATUS_LABELS[market.status] ?? market.status)}
          </span>
        )}
      </div>
    </div>
  )
}

type MatchChoice = {
  market: UiMarket
  outcome: UiOutcome
  label: string
}

/** The selected choice's Rules and Recent Trades, below the list. */
const SelectedMarketInfo = ({
  market,
  outcomeId,
}: {
  market: UiMarket
  outcomeId?: string
}) => {
  // Same history the market page reads its trades from ('1w' is the range the
  // event chart loads, so the Yes side is usually already cached).
  const { data: chart } = useMarketChart(market.id, outcomeId, '1w')
  return <MarketInfoAccordion rules={market.rules} trades={chart?.trades} />
}

interface MultiChoiceEventViewProps {
  event: UiEvent
  /** A match's every market, its "More Markets" included (see useFullEvent). */
  allMarkets?: UiMarket[]
  /** Start on this choice (opened from one market's link). */
  initialMarketId?: string
  initialOutcomeId?: string
}

/**
 * Polymarket's event view for an event made of many Yes/No markets
 * ("How many Fed rate cuts in 2026?"): chart of the leaders, one row per
 * choice, the order panel for the selected one, and its rules. Used by the
 * event page and by each of its markets' pages.
 */
const MultiChoiceEventView = ({
  event,
  allMarkets = event.markets,
  initialMarketId,
  initialOutcomeId,
}: MultiChoiceEventViewProps) => {
  // Open choices first, each group in the event's own order.
  const markets = useMemo(
    () => [
      ...event.markets.filter((m) => m.status === 'open'),
      ...event.markets.filter((m) => m.status !== 'open'),
    ],
    [event],
  )
  const labels = useMemo(() => eventMarketLabels(markets), [markets])
  // A match's Home / Draw / Away, in the event's own order.
  const matchChoices = useMemo<MatchChoice[] | null>(
    () => matchResultChoices(event),
    [event],
  )
  const [pick, setPick] = useState<{ marketId?: string; outcomeId?: string }>({
    marketId: initialMarketId,
    outcomeId: initialOutcomeId,
  })
  const [sheetOpen, setSheetOpen] = useState(false)

  const selectedMarket =
    markets.find((m) => m.id === pick.marketId) ??
    (matchChoices
      ? allMarkets.find((m) => m.id === pick.marketId)
      : undefined) ??
    markets[0]
  const selectedOutcome =
    selectedMarket?.outcomes.find((o) => o.id === pick.outcomeId) ??
    selectedMarket?.yes
  // A match's result: the panel names it, and Yes/No backs it or not.
  const selectedChoice = matchChoices?.find(
    (c) => c.market.id === selectedMarket?.id,
  )

  const select = (market: UiMarket, outcome?: UiOutcome) => {
    setPick({ marketId: market.id, outcomeId: outcome?.id ?? market.yes?.id })
    // Phones have no side panel: picking a side opens the ticket.
    if (outcome && !isDesktop()) setSheetOpen(true)
  }

  // Which choices have an Exchange book: one call for all of them.
  const [bookMode, setBookMode] = useState<BookMode | null>(null)
  const { data: views } = useExchangeMarkets(
    markets.map((m) => m.id),
    { refetchMs: bookMode === 'exchange' ? EXCHANGE_BOOK_POLL_MS : false },
  )
  const exchangeRows = useMemo<ExchangeTableRow[]>(() => {
    const byId = new Map(
      (views ?? []).filter(hasExchange).map((v) => [v.marketId, v]),
    )
    const rows = matchChoices
      ? matchChoices.map((c) => ({ market: c.market, label: c.label }))
      : markets.map((m) => ({ market: m, label: labels.get(m.id) ?? m.title }))
    return rows
      .filter((r) => byId.has(r.market.id) && r.market.yes)
      // Most likely first, the same order as the chances above the chart.
      .sort((a, b) => (b.market.yes?.price ?? 0) - (a.market.yes?.price ?? 0))
      .map((r) => ({
        key: r.market.id,
        label: r.label,
        team: findTeam(event.teams, r.label),
        marketId: r.market.id,
        outcomeId: r.market.yes!.id,
        exchange: byId.get(r.market.id),
      }))
  }, [views, matchChoices, markets, labels, event.teams])
  const exchangeOn = exchangeRows.length > 0
  // The selected choice's own books decide House vs Prediction.
  const { modes: selectedModes, predictionKind, opponents } = useMarketBooks(
    selectedMarket?.id,
    { betTypes: selectedMarket?.betTypes },
  )
  const modes: BookMode[] =
    exchangeOn || selectedModes.includes('exchange')
      ? [...new Set<BookMode>([selectedModes[0], 'exchange'])]
      : [selectedModes[0]]
  const activeBook: BookMode =
    bookMode && modes.includes(bookMode) ? bookMode : modes[0]
  const selectedOnExchange = exchangeRows.some(
    (r) => r.marketId === selectedMarket?.id,
  )

  const endDate = formatEndDate(event.closeTime || markets[0]?.closeTime)

  // Sports picks can go on the bet slip as a combo leg instead of a single
  // bet. Markets here can come back as "General", so the event decides too.
  const [sportsMode, setSportsMode] = useState<'single' | 'combo'>('single')
  const sports =
    isSportsMarket(event) || (!!selectedMarket && isSportsMarket(selectedMarket))
  const comboable = activeBook !== 'exchange' && sports
  const showOpponents =
    sports && !hidesOpponents(event) && !(selectedMarket && hidesOpponents(selectedMarket))
  const comboMode = comboable && sportsMode === 'combo'

  const panel = selectedMarket && (
    <div className='flex flex-col gap-3'>
      {comboable && (
        <div className='flex items-center gap-1 rounded-full bg-hover p-1'>
          {(['single', 'combo'] as const).map((mode) => (
            <button
              key={mode}
              type='button'
              onClick={() => setSportsMode(mode)}
              className={`flex-1 cursor-pointer rounded-full py-1.5 text-sm font-semibold transition-colors ${
                sportsMode === mode
                  ? 'bg-white text-black shadow-sm'
                  : 'text-neutral-10 hover:text-black'
              }`}
            >
              {mode === 'single' ? 'Single bet' : 'Add to combo'}
            </button>
          ))}
        </div>
      )}
      {comboMode ? (
        <ComboMarketPanel
          market={
            selectedMarket.teams || !event.teams
              ? selectedMarket
              : { ...selectedMarket, teams: event.teams }
          }
        />
      ) : (
        <TradePanel
          sports={showOpponents}
          key={matchChoices && !selectedChoice ? selectedMarket.id : 'choice'}
          market={selectedMarket}
          selectedOutcome={selectedOutcome}
          onSelectOutcome={(o) =>
            setPick({ marketId: selectedMarket.id, outcomeId: o.id })
          }
          pick={
            selectedChoice
              ? { heading: 'Match Winner', label: selectedChoice.label }
              : undefined
          }
          book={activeBook === 'exchange' && !selectedOnExchange ? modes[0] : activeBook}
        />
      )}
    </div>
  )

  return (
    <div className='grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_340px]'>
      <div className='flex min-w-0 flex-col gap-5'>
        <div className='flex items-start gap-3'>
          {event.imageUrl ? (
            <img
              src={event.imageUrl}
              alt=''
              className='h-14 w-14 shrink-0 rounded-lg object-cover md:h-16 md:w-16'
            />
          ) : (
            <div className='flex h-14 w-14 shrink-0 items-center justify-center rounded-lg bg-border/30 text-2xl'>
              {categoryIcon(event.category)}
            </div>
          )}
          <div className='flex min-w-0 flex-col gap-1'>
            <span className='text-sm text-neutral-10'>{event.category}</span>
            <h1 className='text-xl leading-tight font-bold text-black md:text-3xl'>
              {event.title}
            </h1>
            {/* With both, the cards below name and explain each. */}
            {showOpponents && modes.length < 2 && <OpponentBadges kinds={opponents} />}
          </div>
        </div>

        <MatchHeader
          teams={event.teams}
          markets={markets}
          live={event.live}
          liveState={event.liveState}
        />

        <BookModeCards
          modes={modes}
          value={activeBook}
          onChange={setBookMode}
          predictionKind={predictionKind}
        />

        <EventOutcomesChart
          markets={markets}
          labels={labels}
          choices={matchChoices}
          teams={event.teams}
          live={!!event.live}
          book={activeBook}
        />

        <div className='flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-border/60 pb-3 text-sm text-neutral-10'>
          <span className='flex flex-wrap items-center gap-x-3 gap-y-1 font-semibold text-black'>
            <HugeiconsIcon icon={ChartLineData02Icon} size={16} />
            <VolumeFigures markets={matchChoices ? allMarkets : event.markets} with24h />
          </span>
          {endDate && (
            <span className='flex items-center gap-1.5'>
              <HugeiconsIcon icon={Calendar03Icon} size={16} />
              {endDate}
            </span>
          )}
          {!matchChoices && <span>{markets.length} markets</span>}
        </div>

        {activeBook === 'exchange' && exchangeOn && (
          <ExchangeTable
            title={matchChoices ? 'Match Winner' : event.title}
            rows={exchangeRows}
            selectedKey={selectedMarket?.id}
            onPick={(row) => {
              const m = markets.find((x) => x.id === row.marketId)
              if (m) select(m, m.yes)
            }}
          />
        )}
        {matchChoices ? (
          <GameLines
            event={event}
            markets={allMarkets}
            selectedMarketId={selectedMarket?.id}
            selectedOutcomeId={selectedOutcome?.id}
            onPick={(m, o, moved) =>
              moved ? setPick({ marketId: m.id, outcomeId: o.id }) : select(m, o)
            }
          />
        ) : activeBook === 'exchange' && exchangeOn ? null : (
          <div className='-mt-3 flex flex-col'>
            {markets.map((m) => (
              <ChoiceRow
                key={m.id}
                market={m}
                label={labels.get(m.id) ?? m.title}
                selected={m.id === selectedMarket?.id}
                selectedOutcomeId={selectedOutcome?.id}
                onSelect={select}
              />
            ))}
          </div>
        )}

        {selectedMarket && (
          <SelectedMarketInfo
            key={selectedMarket.id}
            market={selectedMarket}
            outcomeId={selectedOutcome?.id}
          />
        )}
      </div>

      <aside className='hidden lg:sticky lg:top-24 lg:flex lg:flex-col lg:gap-3 lg:self-start'>
        {panel}
        {(modes.length > 1 || modes[0] === 'house') && (
          <HowItWorksCard key={activeBook} modes={modes} initial={activeBook} />
        )}
      </aside>

      <ModalComponent
        open={sheetOpen}
        handleClose={() => setSheetOpen(false)}
        title={
          labels.get(selectedMarket?.id ?? '') ??
          selectedMarket?.title ??
          event.title
        }
        className='max-w-md'
      >
        {panel}
      </ModalComponent>
    </div>
  )
}

export default MultiChoiceEventView
