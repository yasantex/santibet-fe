import {
  betPriceLabel,
  formatSharePrice,
  isPoolBet,
  isPoolPosition,
  toMajorUnits,
} from '../../utils/functions'
import type {
  Bet,
  BetKind,
  BetPosition,
  ComboTicket,
} from '../../types/bet.types'
import { betKindOf } from '../../utils/betKind'
import { formatOdds } from '../../utils/odds'
import { marketLabel, refundLine, refundReason } from './betDisplay'
import {
  formatMinor,
  formatShareMinor,
  minorToNaira,
  nothingMatched,
  positionCostMinor,
  positionReturnedMinor,
} from '../../utils/exchange'
import type { ExchangeNames } from '../../data_layer/exchange'
import type { MyExchangeOrder } from '../../data_layer/exchangeOrders'
import type { ExchangePosition } from '../../types/exchange.types'

export type ActivityKind =
  | 'buy'
  | 'won'
  | 'lost'
  | 'cashout'
  | 'refund'
  | 'order'
  | 'canceled'
  | 'rejected'

export type ActivityFilter = 'all' | 'won' | 'lost' | 'cashout' | 'refund' | 'other'

export const ACTIVITY_FILTERS: { value: ActivityFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'won', label: 'Wins' },
  { value: 'lost', label: 'Losses' },
  { value: 'cashout', label: 'Cash outs' },
  { value: 'refund', label: 'Refunds' },
  { value: 'other', label: 'Cancelled / rejected' },
]

export type HistorySort = 'newest' | 'oldest'
export const HISTORY_SORTS: { value: HistorySort; label: string }[] = [
  { value: 'newest', label: 'Newest' },
  { value: 'oldest', label: 'Oldest' },
]

export type Activity = {
  id: string
  kind: ActivityKind
  at: number
  iso: string
  title: string
  imageUrl?: string | null
  marketId?: string
  marketStatus?: string
  settled: boolean
  outcomeLabel: string
  /** vs SantiBet, Pool, Fixed odds, Combo… */
  betKind: BetKind
  price?: string
  /** Probability (0–1) the pick was bought at, shown as odds and chance. */
  probability?: number
  /** Set on combo rows, which expand to list every leg. */
  combo?: ComboTicket
  /** A line under the pick: "Refunded ₦X · why", from what the API says. */
  refundLine?: string | null
  /** Signed naira; null shows a dash (a loss, or an order that never filled). */
  value: number | null
}

const FILTER_KINDS: Record<Exclude<ActivityFilter, 'all'>, ActivityKind[]> = {
  won: ['won'],
  lost: ['lost'],
  cashout: ['cashout'],
  refund: ['refund'],
  other: ['canceled', 'rejected'],
}

const time = (iso?: string | null) => new Date(iso ?? '').getTime() || 0

/**
 * A bet's row in the settled feed: only bets that never went in (cancelled,
 * rejected, expired). A filled bet shows once, as its position's result row;
 * open bets live on the Open tab and unmatched orders on Pending Orders.
 */
const betActivity = (bet: Bet): Activity | null => {
  const kind: ActivityKind =
    bet.status === 'FILLED' || bet.status === 'PARTIALLY_FILLED'
      ? 'buy'
      : bet.status === 'OPEN' || bet.status === 'PENDING'
        ? 'order'
        : bet.status === 'CANCELED' || bet.status === 'EXPIRED'
          ? 'canceled'
          : 'rejected'
  if (kind === 'order' || kind === 'buy') return null
  return {
    id: `bet-${bet.id}`,
    kind,
    at: time(bet.createdAt),
    iso: bet.createdAt,
    title: marketLabel(bet.market),
    imageUrl: bet.market?.imageUrl,
    marketId: bet.marketId,
    marketStatus: bet.market?.status,
    settled: bet.result != null,
    outcomeLabel: bet.outcomeLabel ?? 'Outcome',
    betKind: betKindOf(bet),
    price: betPriceLabel(bet),
    // Pool bets' price label is already their odds.
    probability: isPoolBet(bet) ? undefined : Number(bet.price) || undefined,
    value: null,
  }
}

/** A finished position's outcome: won, lost, cashed out or refunded. */
const positionActivity = (p: BetPosition): Activity | null => {
  if (p.status === 'OPEN' || !p.result) return null
  const staked = p.stake ? toMajorUnits(p.stake.amount) : 0
  const pnl = p.realizedPnl ? toMajorUnits(p.realizedPnl.amount) : 0
  // VOID means only the stake came back (the API reports stake-only "wins"
  // as VOID).
  const kind: ActivityKind =
    p.result === 'CASHED_OUT'
      ? 'cashout'
      : p.result === 'WON'
        ? 'won'
        : p.result === 'LOST'
          ? 'lost'
          : 'refund'
  const iso = p.settledAt ?? p.openedAt
  return {
    id: `pos-${p.id}`,
    kind,
    at: time(iso),
    iso,
    title: marketLabel(p.market),
    imageUrl: p.market?.imageUrl,
    marketId: p.marketId,
    marketStatus: p.market?.status,
    settled: kind !== 'cashout',
    outcomeLabel: p.outcomeLabel ?? 'Outcome',
    betKind: betKindOf(p),
    // Pool positions show their odds ("143.14x"); others their share price.
    price: isPoolPosition(p)
      ? Number(p.odds) > 0
        ? formatOdds(p.odds!)
        : undefined
      : formatSharePrice(Number(p.avgPrice) || 0),
    probability: isPoolPosition(p) ? undefined : Number(p.avgPrice) || undefined,
    refundLine:
      kind === 'refund'
        ? refundLine(p.refundAmount, refundReason(p.refundReason, p.market))
        : null,
    // What it actually returned (a loss: the stake gone); older rows without
    // `payout` fall back to stake plus the realized profit.
    value:
      kind === 'lost'
        ? -staked
        : p.payout
          ? toMajorUnits(p.payout.amount)
          : staked + pnl,
  }
}

/** A finished combo's one row: won, lost or refunded. */
const comboActivity = (c: ComboTicket): Activity[] => {
  // Still waiting on legs: it belongs on the Open tab.
  if (c.status === 'OPEN') return []
  const stake = toMajorUnits(c.stake.amount)
  const iso = c.settledAt ?? c.createdAt
  return [
    {
      id: `combo-${c.id}`,
      kind: c.status === 'WON' ? 'won' : c.status === 'LOST' ? 'lost' : 'refund',
      at: time(iso),
      iso,
      title: `Combo · ${c.legs.length} legs`,
      imageUrl: c.legs[0]?.market?.imageUrl,
      settled: true,
      outcomeLabel: 'Combined',
      betKind: 'COMBO',
      price: formatOdds(c.combinedOdds),
      combo: c,
      refundLine:
        c.status === 'VOID'
          ? refundLine(c.refundAmount, refundReason(c.refundReason))
          : null,
      value:
        c.status === 'LOST'
          ? -stake
          : c.payout
            ? toMajorUnits(c.payout.amount)
            : stake,
    },
  ]
}

/** A finished Exchange position: won, lost, refunded or cashed out. */
const exchangePositionActivity = (
  p: ExchangePosition,
  finishedAt: string | null,
): Activity | null => {
  if (p.status === 'OPEN') return null
  const kind: ActivityKind =
    p.status === 'CLOSED'
      ? 'cashout'
      : p.result === 'WON'
        ? 'won'
        : p.result === 'LOST'
          ? 'lost'
          : 'refund'
  const returned = positionReturnedMinor(p)
  // A position's cost covers only the shares still held, so one that was sold
  // in full has no price left to show.
  const held = p.quantity > 0
  const notes = [
    kind === 'refund' &&
      `Refunded ${formatMinor(p.payoutMinor)} · The market was voided`,
    kind !== 'cashout' &&
      p.soldQuantity > 0 &&
      `Includes ${formatMinor(p.soldNetMinor)} from ${p.soldQuantity} shares cashed out`,
  ].filter(Boolean)
  return {
    id: `exchange-pos-${p.id}`,
    kind,
    at: time(finishedAt),
    iso: finishedAt ?? '',
    title: p.marketTitle,
    marketId: p.betMarketId ?? p.marketId,
    settled: kind !== 'cashout',
    outcomeLabel: p.outcomeLabel,
    betKind: 'EXCHANGE',
    price: held ? formatShareMinor(p.averagePriceMinor) : undefined,
    probability: held
      ? Number(p.costMinor) / Number(p.grossEntitlementMinor) || undefined
      : undefined,
    refundLine: notes.join(' · ') || null,
    value:
      kind === 'lost' && returned === 0
        ? -minorToNaira(positionCostMinor(p))
        : minorToNaira(returned),
  }
}

/**
 * An Exchange order that ended with nothing matched. One that matched in part
 * shows as its position instead.
 */
const exchangeOrderActivity = (
  { order, sports }: MyExchangeOrder,
  names: ExchangeNames,
): Activity | null => {
  const ended = order.status === 'CANCELLED' || order.status === 'EXPIRED_AT_CLOSE'
  if (!ended || !nothingMatched(order)) return null
  const notes = [
    order.status === 'EXPIRED_AT_CLOSE' && 'Not matched before the market closed',
    order.side === 'SELL' && 'Sell order: you kept your shares',
    // Bonus credit goes back only while its bonus is live, so don't promise it.
    order.side === 'BUY' &&
      order.funding === 'CASH' &&
      Number(order.holds.releasedMinor) > 0 &&
      `${formatMinor(order.holds.releasedMinor)} returned`,
  ].filter(Boolean)
  return {
    id: `exchange-order-${order.id}`,
    kind: 'canceled',
    // By when it was placed, as the list pages (and as cancelled bets show).
    at: time(order.createdAt),
    iso: order.createdAt,
    title: names.market(order.marketId) ?? 'Market',
    // Placed at odds, it trades on a hidden contract with no page to link to.
    marketId: order.marketId,
    settled: !!sports || names.finished(order.marketId),
    outcomeLabel: sports
      ? `${sports.side === 'LAY' ? 'Lay ' : ''}${sports.outcome}`
      : (names.outcome(order.outcomeId) ?? 'Outcome'),
    betKind: 'EXCHANGE',
    price: sports
      ? formatOdds(sports.limitOdds)
      : formatShareMinor(order.limitPriceMinor),
    probability: sports
      ? undefined
      : Number(order.limitPriceMinor) / Number(order.payoutUnitMinor) || undefined,
    refundLine: notes.join(' · ') || null,
    value: null,
  }
}

/**
 * One activity feed from the bets list (buys), finished positions (results),
 * combos and the Exchange. Items older than the oldest loaded page of a source that still
 * has more are held back so they slot in at the right place once it loads.
 */
export const buildActivity = ({
  bets,
  settledPositions,
  combos,
  exchange,
  betsCutoff,
  positionsCutoff,
}: {
  bets: Bet[]
  settledPositions: BetPosition[]
  combos: ComboTicket[]
  exchange: {
    /** Every position: this list isn't paged. */
    positions: ExchangePosition[]
    finishedAt: (p: ExchangePosition) => string | null
    orders: MyExchangeOrder[]
    names: ExchangeNames
    cutoff: number
  }
  betsCutoff: number
  positionsCutoff: number
}): Activity[] => {
  const cutoff = Math.max(betsCutoff, positionsCutoff, exchange.cutoff)
  return [
    ...bets.map(betActivity).filter((a): a is Activity => !!a),
    ...settledPositions.map(positionActivity).filter((a): a is Activity => !!a),
    ...combos.flatMap(comboActivity),
    ...exchange.positions
      .map((p) => exchangePositionActivity(p, exchange.finishedAt(p)))
      .filter((a): a is Activity => !!a),
    ...exchange.orders
      .map((o) => exchangeOrderActivity(o, exchange.names))
      .filter((a): a is Activity => !!a),
    // An undated row can't be placed, so it shows rather than going missing.
  ].filter((a) => a.at === 0 || a.at >= cutoff)
}

export const filterActivity = (
  items: Activity[],
  filter: ActivityFilter,
  search: string,
  sort: HistorySort,
) => {
  const q = search.trim().toLowerCase()
  return items
    .filter((a) => filter === 'all' || FILTER_KINDS[filter].includes(a.kind))
    .filter(
      (a) =>
        !q ||
        `${a.title} ${a.outcomeLabel} ${(a.combo?.legs ?? [])
          .map((l) => `${l.market?.eventTitle ?? ''} ${l.market?.title ?? ''} ${l.outcomeLabel ?? ''}`)
          .join(' ')}`
          .toLowerCase()
          .includes(q),
    )
    .sort((a, b) => (sort === 'newest' ? b.at - a.at : a.at - b.at))
}
