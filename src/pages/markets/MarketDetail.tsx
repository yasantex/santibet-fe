import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router'
import {
  AreaChart,
  Area,
  ReferenceLine,
  ResponsiveContainer,
  XAxis,
  YAxis,
  Tooltip,
} from 'recharts'
import { HugeiconsIcon } from '@hugeicons/react'
import { Bookmark02Icon, Flag01Icon } from '@hugeicons/core-free-icons'
import { useFavorites } from '../../hooks/useFavorites'
import { isSportsMarket } from '../../hooks/useComboSlip'
import TradePanel from '../../components/markets/TradePanel'
import GameLines from '../../components/markets/GameLines'
import MarketInfoAccordion from '../../components/markets/MarketInfoAccordion'
import MultiChoiceEventView from '../../components/markets/MultiChoiceEventView'
import RoundClosed from '../../components/markets/RoundClosed'
import ComboMarketPanel from '../../components/combo/ComboMarketPanel'
import { LiveBadge, ScoreBoard } from '../../components/markets/LiveBits'
import MatchCentre from '../../components/match-centre/MatchCentre'
import ChartTooltip from '../../components/markets/ChartTooltip'
import ChartRangeTabs from '../../components/markets/ChartRangeTabs'
import { chartDomain, formatChartTick } from '../../utils/chartFormat'
import useFullEvent from '../../hooks/useFullEvent'
import { useCountdown } from '../../hooks/useCountdown'
import {
  categoryIcon,
  findTeam,
  isMultiChoiceEvent,
  matchResultChoices,
  MARKET_STATUS_LABELS,
  outcomeTone,
  sportsLeagueCrumb,
  TONE_STYLES,
} from '../../utils/marketDisplay'
import TeamLogo from '../../components/markets/TeamLogo'
import {
  chartTimeLabel,
  useMarket,
  useMarketChart,
  useLobbyStream,
} from '../../data_layer/markets'
import {
  formatCloseTimer,
  formatNairaCompact,
} from '../../utils/functions'
import ShareMarketButton from '../../components/markets/ShareMarketButton'
import { useSupport } from '../../support/supportContext'
import type { ChartMode, ChartPoint, UiMarket, UiOutcome } from '../../types/market.types'
import { useCategoryCrumbs } from '../../hooks/useCategoryCrumbs'
import useMarketBooks from '../../hooks/useMarketBooks'
import HouseOutcomesCard from '../../components/house/HouseOutcomesCard'
import SportsExchangeTable from '../../components/house/SportsExchangeTable'
import type { BackLay } from '../../types/house.types'
import BookModeCards, { type BookMode } from '../../components/exchange/BookModeCards'
import ExchangeTable from '../../components/exchange/ExchangeTable'
import HowItWorksCard from '../../components/exchange/HowItWorksCard'
import PageNav from '../../components/globals/PageNav'
import { useOddsFormat } from '../../hooks/useOddsFormat'
import OddsFormatMenu from '../../components/markets/OddsFormatMenu'
import Seo from '../../seo/Seo'
import { toDescription } from '../../seo/seoUtils'

// A multi-choice event's prices, shown in its view, refresh on this timer.
const EVENT_POLL_MS = 30_000
// How often the Live view extends its tail / pulls a fresh quote.
const LIVE_TICK_MS = 3000
// Price refresh for a market the live stream reports as polling-only.
const MARKET_POLL_MS = 10_000

const MarketDetail = () => {
  const { openReport } = useSupport()
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const [selectedId, setSelectedId] = useState<string | undefined>(
    searchParams.get('outcome') ?? undefined,
  )
  const [chartMode, setChartMode] = useState<ChartMode>('live')
  const [userPickedMode, setUserPickedMode] = useState(false)
  // Sports markets take a single bet or a combo leg; null = not picked yet.
  const [sportsMode, setSportsMode] = useState<'single' | 'combo' | null>(null)
  // Prediction (the usual slip) or the Exchange, where the market has one.
  const [bookMode, setBookMode] = useState<BookMode | null>(null)
  const [exchangeSide, setExchangeSide] = useState<BackLay>('BACK')
  const { priceLabel, chanceLabel, format: oddsFormat } = useOddsFormat()

  const eventId = searchParams.get('event') ?? undefined
  // Another of the event's markets, picked from its lines: shown in place.
  const [pickedMarketId, setPickedMarketId] = useState<string | null>(null)
  const activeId = pickedMarketId ?? id
  const slipRef = useRef<HTMLDivElement>(null)
  // Markets the stream can't push live prices for; poll those instead.
  const [pollingOnly, setPollingOnly] = useState<string[]>([])
  const {
    data: loadedMarket,
    isLoading: marketLoading,
    isError: marketFailed,
  } = useMarket(
    activeId,
    eventId,
    pollingOnly.length > 0 ? MARKET_POLL_MS : false,
  )
  const { isFavorite, toggle: toggleFavorite } = useFavorites()
  // The event carries the real category (the single-market endpoint has none,
  // so the market falls back to "General"), the teams with their crests, and,
  // when live, the score/period/clock.
  const {
    event,
    markets: eventMarkets,
    isLoading: eventLoading,
    roundClosed,
  } = useFullEvent(eventId, { refetchMs: EVENT_POLL_MS })
  // The event's copy shows while a newly picked market loads.
  const market =
    loadedMarket ?? eventMarkets.find((m) => m.id === activeId)
  const isLoading = marketLoading && !market
  const isError = marketFailed && !market
  const teams = event?.teams ?? market?.teams ?? null
  // The single-market endpoint omits teams; borrow the event's so the panels
  // can show crests beside team-named outcomes.
  const marketWithTeams = useMemo(
    () => (market && teams && !market.teams ? { ...market, teams } : market),
    [market, teams],
  )
  const category = event?.category ?? market?.category ?? ''
  const inMultiEvent = !!event && eventMarkets.length > 1
  // The open market's prices are streamed; the others refresh with the event.
  const lineMarkets = useMemo(
    () =>
      eventMarkets.map((m) =>
        loadedMarket && m.id === loadedMarket.id
          ? {
              ...m,
              status: loadedMarket.status,
              outcomes: loadedMarket.outcomes,
              yes: loadedMarket.yes,
              no: loadedMarket.no,
              resolvedOutcomeId: loadedMarket.resolvedOutcomeId,
            }
          : m,
      ),
    [eventMarkets, loadedMarket],
  )
  const baseCrumbs = useCategoryCrumbs(
    event?.categorySlug ?? market?.categorySlug,
    category,
  )
  // Sports › UEFA Champions League › …: the league links back to its filtered
  // list, so Back on a page opened directly (no history) lands there too.
  const leagueCrumb = market
    ? sportsLeagueCrumb({ ...market, league: event?.markets[0]?.league })
    : null
  const categoryCrumbs = leagueCrumb ? [...baseCrumbs, leagueCrumb] : baseCrumbs

  const selectedOutcome: UiOutcome | undefined = useMemo(() => {
    if (!market) return undefined
    return (
      market.outcomes.find((o) => o.id === selectedId) ??
      market.yes ??
      market.outcomes[0]
    )
  }, [market, selectedId])

  // Drive chart/stream off the *resolved* market id only (a recurring round may
  // differ from the ephemeral id in the URL after a rollover) — waiting for it
  // avoids a throwaway 404 against the stale URL id.
  const marketId = market?.id
  const { data: chart, refetch: refetchChart } = useMarketChart(
    marketId,
    selectedOutcome?.id,
    chartMode,
  )
  const basePoints = useMemo(() => chart?.points ?? [], [chart])
  const trades = chart?.trades
  const chartUnit = chart?.unit ?? 'percent'

  // Live tail: a rolling set of "now" points appended on a timer so the Live
  // chart's timeline advances between candle updates. The timer (a plain
  // interval) also pulls a fresh quote, so the value moves when there's activity
  // — this runs even when react-query's focus-based polling would pause.
  const [liveTail, setLiveTail] = useState<ChartPoint[]>([])
  // Keep refs so the interval (set up once) always sees the latest values —
  // react-query recreates `refetch` each render, so it must not be an effect dep.
  const lastBaseRef = useRef<ChartPoint | undefined>(undefined)
  const refetchRef = useRef(refetchChart)
  useEffect(() => {
    lastBaseRef.current = basePoints[basePoints.length - 1]
    refetchRef.current = refetchChart
  })

  // Reset the tail whenever the series identity changes (render-time reset).
  const seriesKey = `${marketId}:${selectedOutcome?.id}:${chartMode}`
  const [tailKey, setTailKey] = useState(seriesKey)
  if (tailKey !== seriesKey) {
    setTailKey(seriesKey)
    setLiveTail([])
  }

  useEffect(() => {
    if (chartMode !== 'live') return
    const id = window.setInterval(() => {
      void refetchRef.current()
      setLiveTail((prev) => {
        const base = lastBaseRef.current
        if (!base) return prev
        const now = Date.now()
        const kept = prev.filter((p) => p.t > base.t)
        // Unique HH:MM:SS label so each tail sample is its own category and the
        // line visibly extends; the axis formatter trims it back to HH:MM.
        const time = new Date(now).toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        })
        const next = [...kept, { t: now, time, value: base.value }]
        return next.length > 80 ? next.slice(-80) : next
      })
    }, LIVE_TICK_MS)
    return () => window.clearInterval(id)
  }, [chartMode])

  const chartData = useMemo(() => {
    if (chartMode !== 'live') return basePoints
    const cutoff = basePoints[basePoints.length - 1]?.t ?? 0
    return [...basePoints, ...liveTail.filter((p) => p.t > cutoff)]
  }, [basePoints, liveTail, chartMode])

  // Live odds via SSE (pushes each outcome's price as it moves); ticking
  // countdown for the close time.
  useLobbyStream({
    marketIds: marketId ? [marketId] : [],
    enabled: !!marketId,
    onSubscribed: (sub) => setPollingOnly(sub.pollingOnly),
  })
  const countdown = useCountdown(market?.openTime, market?.closeTime)

  // Live shows tick trades; when a market has none yet, fall back to the 1H
  // candle view automatically (unless the user has picked a period themselves).
  // Adjust-state-during-render pattern (react.dev/learn/you-might-not-need-an-effect).
  const [seenChart, setSeenChart] = useState(chart)
  if (chart !== seenChart) {
    setSeenChart(chart)
    if (
      !userPickedMode &&
      chartMode === 'live' &&
      chart &&
      chart.points.length === 0
    ) {
      setChartMode('1h')
    }
  }

  const pickChartMode = (mode: ChartMode) => {
    setUserPickedMode(true)
    setChartMode(mode)
  }

  // Picked from the event's lines: swap the page's market without leaving it.
  const pickLine = (m: UiMarket, o: UiOutcome, moved?: boolean) => {
    setPickedMarketId(m.id)
    setSelectedId(o.id)
    // Phones have the slip below the lines: bring it into view.
    if (!moved && !window.matchMedia('(min-width: 1024px)').matches) {
      // Once the new market has rendered, and in one step: a smooth scroll
      // overshoots when the page above changes height on the way.
      window.setTimeout(
        () => slipRef.current?.scrollIntoView({ block: 'start' }),
        50,
      )
    }
  }

  // A single bet unless the player chooses to add this pick to a combo.
  const activeSportsMode = sportsMode ?? 'single'
  // A market fetched on its own comes back as "General", so a match's lines
  // (Over/Under, spread, BTTS) also count by the match's own category.
  const comboable =
    (!!market && isSportsMarket(market)) || (!!event && isSportsMarket(event))
  // House / Prediction / Exchange, from the market's books (first = default).
  const { house, sportsExchange, legacyExchange, modes, ai, predictionKind } =
    useMarketBooks(market?.id, { betTypes: market?.betTypes })
  const activeBook: BookMode =
    bookMode && modes.includes(bookMode) ? bookMode : modes[0]
  const showBookCards = modes.length > 1 || modes[0] !== 'prediction'

  const winner = market?.resolvedOutcomeId
    ? market.outcomes.find((o) => o.id === market.resolvedOutcomeId)
    : undefined

  const seoTitle = !market
    ? 'Market'
    : inMultiEvent && event
      ? `${event.title}: ${market.subtitle?.trim() || market.title}`
      : market.eventTitle && market.eventTitle !== market.title
        ? `${market.eventTitle}: ${market.title}`
        : market.title
  const seo = (
    <Seo
      title={seoTitle}
      description={
        market
          ? toDescription(
              `${seoTitle}. ${category ? `${category} prediction market` : 'Prediction market'} ` +
                `on SantiBet: back your call and get paid automatically when it resolves. ` +
                (market.rules ?? ''),
            )
          : undefined
      }
      path={`/markets/${id}`}
      image={market?.imageUrl ?? event?.imageUrl}
      noindex={!isLoading && (isError || !market)}
    />
  )

  // Wait for the event too: a multi-choice event's market opens in the
  // event's own view, so rendering the single-market layout first would flash.
  if (isLoading || (!!eventId && eventLoading)) {
    return (
      <main className='mx-auto flex w-full max-w-6xl flex-col gap-4 px-3 pt-4 pb-20 md:px-8'>
        {seo}
        <div className='h-6 w-40 animate-pulse rounded bg-card' />
        <div className='grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_340px]'>
          <div className='h-96 animate-pulse rounded-2xl bg-card' />
          <div className='h-96 animate-pulse rounded-2xl bg-card' />
        </div>
      </main>
    )
  }

  // A daily question's round closed while the player was here.
  if (roundClosed) {
    return (
      <main className='mx-auto flex w-full max-w-6xl flex-col px-3 md:px-8'>
        {seo}
        <RoundClosed title={event?.title} categorySlug={event?.categorySlug} />
      </main>
    )
  }

  if (isError || !market) {
    return (
      <main className='mx-auto flex w-full max-w-6xl flex-col items-center gap-4 px-3 py-20 text-center'>
        {seo}
        <p className='text-sm text-neutral-10'>We couldn’t load this market.</p>
        <button
          type='button'
          onClick={() => navigate('/')}
          className='rounded-full bg-brand-green px-5 py-2 text-sm font-semibold text-black'
        >
          Back to markets
        </button>
      </main>
    )
  }

  // One choice of a multi-choice event ("1 (25 bps)" of "How many Fed rate
  // cuts…"): show it the Polymarket way — the whole event, this choice picked.
  if (event && isMultiChoiceEvent(event.markets)) {
    return (
      <main className='mx-auto flex w-full max-w-6xl flex-col gap-5 px-3 pt-4 pb-20 md:px-8'>
        {seo}
        <PageNav
          crumbs={
            // A match result is picked on the page itself, so the trail ends
            // at the match rather than naming one result.
            matchResultChoices(event)
              ? [...categoryCrumbs, { label: event.title }]
              : [
                  ...categoryCrumbs,
                  { label: event.title, href: `/events/${event.id}` },
                  { label: market.subtitle?.trim() || market.title },
                ]
          }
        />
        <MultiChoiceEventView
          event={event}
          allMarkets={eventMarkets}
          initialMarketId={
            eventMarkets.some((m) => m.id === market.id) ? market.id : undefined
          }
          initialOutcomeId={selectedId}
        />
      </main>
    )
  }

  return (
    <main className='mx-auto flex w-full max-w-6xl flex-col gap-5 px-3 pt-4 pb-20 md:px-8'>
      {seo}
      <PageNav
        crumbs={[
          ...categoryCrumbs,
          // The event's markets are all on this page, so the trail ends at it.
          { label: inMultiEvent && event ? event.title : market.title },
        ]}
        actions={
          <>
          <ShareMarketButton
            market={market}
            className='rounded-full bg-card p-2 text-neutral-10 hover:text-black'
          />
          <button
            type='button'
            aria-label={
              isFavorite(market.id) ? 'Remove from favorites' : 'Save market'
            }
            onClick={() => toggleFavorite(market)}
            className={`rounded-full p-2 hover:text-black ${
              isFavorite(market.id)
                ? 'bg-hover text-black'
                : 'bg-card text-neutral-10'
            }`}
          >
            <HugeiconsIcon icon={Bookmark02Icon} size={18} />
          </button>
          <button
            type='button'
            aria-label='Report a problem with this market'
            title='Report a problem with this market'
            onClick={() =>
              openReport({
                category: 'MARKET',
                marketId: market.id,
                marketTitle: market.title,
              })
            }
            className='rounded-full bg-card p-2 text-neutral-10 hover:text-black'
          >
            <HugeiconsIcon icon={Flag01Icon} size={18} />
          </button>
          </>
        }
      />

      <div className='grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_340px]'>
        {/* Main column */}
        <div className='flex min-w-0 flex-col gap-4'>
          {/* Header */}
          <div className='flex flex-col gap-3 rounded-2xl border border-border bg-card p-5'>
            <div className='flex items-start gap-3'>
              <div className='flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-border/30 text-xl'>
                {categoryIcon(category)}
              </div>
              <div className='flex flex-col gap-1'>
                <h1 className='text-lg font-bold text-black md:text-2xl'>
                  {inMultiEvent && event ? event.title : market.title}
                </h1>
                {inMultiEvent && event ? (
                  market.title !== event.title && (
                    <p className='text-sm text-neutral-10'>{market.title}</p>
                  )
                ) : market.subtitle ? (
                  <p className='text-sm text-neutral-10'>{market.subtitle}</p>
                ) : null}
              </div>
            </div>
            {event?.matchCentre ? (
              <MatchCentre eventId={event.id} compact showMyBets goalAlerts place='market' />
            ) : event?.liveState ? (
              <ScoreBoard state={event.liveState} teams={teams} />
            ) : null}
            {winner ? (
              <p className='rounded-lg bg-success-bg px-3 py-2 text-sm font-semibold text-success'>
                Resolved · {winner.label} won
              </p>
            ) : market.status === 'voided' ? (
              <p className='rounded-lg bg-hover/60 px-3 py-2 text-sm font-semibold text-black'>
                This market was voided.
              </p>
            ) : market.status === 'disputed' ? (
              <p className='rounded-lg bg-warning/10 px-3 py-2 text-sm font-semibold text-warning'>
                This market’s result is under dispute.
              </p>
            ) : null}
            <div className='flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-neutral-10'>
              {market.live ? (
                <LiveBadge />
              ) : (
                <span
                  className={`rounded-full px-2 py-0.5 font-semibold capitalize ${
                    market.status === 'open'
                      ? 'bg-success-bg text-success'
                      : 'bg-hover/60 text-neutral-10'
                  }`}
                >
                  {MARKET_STATUS_LABELS[market.status] ?? market.status}
                </span>
              )}
              <span>Volume: {formatNairaCompact(market.volume)}</span>
              <span>Liquidity: {formatNairaCompact(market.liquidity)}</span>
              {market.live && countdown.display ? (
                <span className='font-semibold text-error'>
                  {countdown.label} in {countdown.display}
                </span>
              ) : (
                market.closeTime && (
                  <span>{formatCloseTimer(market.closeTime)}</span>
                )
              )}
            </div>
          </div>

          <BookModeCards
            modes={modes}
            value={activeBook}
            onChange={setBookMode}
            predictionKind={predictionKind}
          />
          {/* With the event's lines below, they are the House tiles. */}
          {activeBook === 'house' && house && !inMultiEvent && (
            <HouseOutcomesCard
              title={market.title}
              market={market}
              book={house}
              selectedOutcomeId={selectedOutcome?.id}
              onSelect={setSelectedId}
            />
          )}
          {activeBook === 'exchange' && sportsExchange && (
            <SportsExchangeTable
              title={market.title}
              market={market}
              book={sportsExchange}
              ai={ai}
              selected={
                selectedOutcome
                  ? { outcomeId: selectedOutcome.id, side: exchangeSide }
                  : undefined
              }
              onPick={(id, side) => {
                setSelectedId(id)
                setExchangeSide(side)
              }}
            />
          )}
          {activeBook === 'exchange' && legacyExchange && (
            <ExchangeTable
              title={market.title}
              rows={[...market.outcomes]
                // Most likely first, the same order as the chances above.
                .sort((a, b) => b.price - a.price)
                .map((o) => ({
                  key: o.id,
                  label: o.label,
                  team: findTeam(teams, o.label),
                  marketId: market.id,
                  outcomeId: o.id,
                  exchange: legacyExchange,
                }))}
              selectedKey={selectedOutcome?.id}
              onPick={(row) => setSelectedId(row.outcomeId)}
            />
          )}

          {/* Chart */}
          <div className='flex flex-col gap-3 rounded-2xl border border-border bg-card p-5'>
            <div className='flex flex-wrap items-center justify-between gap-2'>
              <div className='flex items-baseline gap-2'>
                <span className='text-2xl font-bold text-black'>
                  {chanceLabel(selectedOutcome)}
                </span>
                <span className='text-sm text-neutral-10'>
                  {selectedOutcome?.label}
                  {oddsFormat === 'odds' ? ' · odds' : ' · chance'}
                </span>
              </div>
              <div className='flex items-center gap-2'>
                <ChartRangeTabs value={chartMode} onChange={pickChartMode} />
                <OddsFormatMenu />
              </div>
            </div>
            <div className='h-56 w-full'>
              {chartData.length > 1 ? (
                <ResponsiveContainer width='100%' height='100%'>
                  <AreaChart data={chartData}>
                    <defs>
                      <linearGradient id='fill' x1='0' y1='0' x2='0' y2='1'>
                        <stop
                          offset='0%'
                          stopColor='var(--color-brand-green)'
                          stopOpacity={0.35}
                        />
                        <stop
                          offset='100%'
                          stopColor='var(--color-brand-green)'
                          stopOpacity={0}
                        />
                      </linearGradient>
                    </defs>
                    <XAxis
                      dataKey='t'
                      type='number'
                      scale='time'
                      domain={['dataMin', 'dataMax']}
                      tickFormatter={(t) => chartTimeLabel(Number(t), chartMode)}
                      tick={{ fontSize: 11, fill: 'var(--color-neutral-10)' }}
                      tickLine={false}
                      axisLine={false}
                      minTickGap={44}
                    />
                    <YAxis
                      domain={chartDomain(chartUnit)}
                      width={chartUnit === 'usd' ? 64 : 44}
                      tickFormatter={(v) => formatChartTick(Number(v), chartUnit)}
                      tick={{ fontSize: 11, fill: 'var(--color-neutral-10)' }}
                      tickLine={false}
                      axisLine={false}
                    />
                    <Tooltip
                      content={(props) => (
                        <ChartTooltip
                          {...props}
                          seriesLabel={selectedOutcome?.label ?? ''}
                          baseValue={chartData[0]?.value}
                          unit={chartUnit}
                          withSeconds={chartMode === 'live'}
                        />
                      )}
                    />
                    {chart?.strike != null && (
                      <ReferenceLine
                        y={chart.strike}
                        stroke='var(--color-neutral-10)'
                        strokeDasharray='4 4'
                        label={{
                          value: 'Target',
                          position: 'insideTopRight',
                          fontSize: 11,
                          fill: 'var(--color-neutral-10)',
                        }}
                      />
                    )}
                    <Area
                      type='monotone'
                      dataKey='value'
                      stroke='var(--color-brand-green)'
                      strokeWidth={2}
                      fill='url(#fill)'
                      isAnimationActive={false}
                      dot={false}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              ) : (
                <div className='flex h-full items-center justify-center text-sm text-neutral-10'>
                  Not enough trade history to chart yet.
                </div>
              )}
            </div>

            {/* Outcome quick buttons: one row for up to three, wrapping
                rows beyond that so long labels stay readable. An event's
                lines (below) have these buttons already. */}
            {!inMultiEvent && (
            <div
              className={
                market.outcomes.length > 3
                  ? 'grid grid-cols-2 gap-3 md:grid-cols-3'
                  : 'flex items-stretch gap-3'
              }
            >
              {market.outcomes.map((o, i) => {
                const tone = outcomeTone(market, o.id, i)
                // Once resolved, the winner is the highlighted outcome.
                const active = winner
                  ? o.id === winner.id
                  : o.id === selectedOutcome?.id
                const colorClasses = active
                  ? TONE_STYLES[tone].solid
                  : TONE_STYLES[tone].button
                return (
                  <button
                    key={o.id}
                    type='button'
                    onClick={() => setSelectedId(o.id)}
                    className={`flex min-w-0 flex-1 items-center justify-between gap-1.5 cursor-pointer rounded-lg px-4 py-3 text-sm font-medium transition-all ${colorClasses} ${
                      winner && !active ? 'opacity-50' : ''
                    }`}
                  >
                    <span className='flex min-w-0 items-center gap-2'>
                      <TeamLogo team={findTeam(teams, o.label)} size={18} />
                      <span className='min-w-0 truncate uppercase'>{o.label}</span>
                    </span>
                    <span className='shrink-0'>
                      {winner ? (active ? 'Won' : 'Lost') : priceLabel(market, o)}
                    </span>
                  </button>
                )
              })}
            </div>
            )}
          </div>

          {inMultiEvent && event && (
            <GameLines
              event={event}
              markets={lineMarkets}
              selectedMarketId={market.id}
              selectedOutcomeId={selectedOutcome?.id}
              onPick={pickLine}
            />
          )}

          {/* Rules / Recent trades: here beside the slip on desktop; on
              phones it moves below the slip (see the end of the grid). */}
          <div className='hidden lg:block'>
            <MarketInfoAccordion key={market.id} rules={market.rules} trades={trades} />
          </div>
        </div>

        {/* Trade panel — sports offer a single bet or a combo leg; everything
            else gets the single-bet panel. */}
        <div
          ref={slipRef}
          className='flex scroll-mt-28 flex-col gap-3 lg:sticky lg:top-24 lg:self-start'
        >
          {comboable && activeBook !== 'exchange' && (
            <div className='flex items-center gap-1 rounded-full bg-hover p-1'>
              {(['single', 'combo'] as const).map((mode) => (
                <button
                  key={mode}
                  type='button'
                  onClick={() => setSportsMode(mode)}
                  className={`flex-1 rounded-full py-1.5 text-sm font-semibold transition-colors ${
                    activeSportsMode === mode
                      ? 'bg-white text-black shadow-sm'
                      : 'text-neutral-10 hover:text-black'
                  }`}
                >
                  {mode === 'single' ? 'Single bet' : 'Add to combo'}
                </button>
              ))}
            </div>
          )}
          {comboable &&
          activeBook !== 'exchange' &&
          activeSportsMode === 'combo' ? (
            <ComboMarketPanel market={marketWithTeams ?? market} />
          ) : (
            <TradePanel
              key={market.id}
              market={marketWithTeams ?? market}
              selectedOutcome={selectedOutcome}
              onSelectOutcome={(o) => setSelectedId(o.id)}
              book={activeBook}
              exchangeSide={exchangeSide}
              onExchangeSide={setExchangeSide}
            />
          )}
          {showBookCards && (
            <HowItWorksCard
              key={activeBook}
              modes={modes}
              initial={activeBook}
              backLay={!!sportsExchange}
            />
          )}
        </div>

        {/* Phones: Rules / Recent trades after the bet slip. */}
        <div className='lg:hidden'>
          <MarketInfoAccordion key={market.id} rules={market.rules} trades={trades} />
        </div>
      </div>
    </main>
  )
}

/**
 * Moving between markets (e.g. from search) reuses this route,
 * so remount per market + picked outcome: otherwise the previous market's
 * selection, chart range and live tail would carry over.
 */
const MarketDetailRoute = () => {
  const { id } = useParams<{ id: string }>()
  const [searchParams] = useSearchParams()
  return <MarketDetail key={`${id}:${searchParams.get('outcome') ?? ''}`} />
}

export default MarketDetailRoute
