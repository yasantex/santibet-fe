import { isAxiosError } from 'axios'
import { accountRefusalText } from './accountRefusal'
import { NAIRA, formatCurrency, formatNairaCompact, toMajorUnits } from './functions'
import { formatOdds, roundOdds } from './odds'
import type { OddsFormat } from './marketDisplay'
import type {
  ExchangeCashOutReason,
  ExchangeMarket,
  ExchangeOrder,
  ExchangeOrderStatus,
} from '../types/exchange.types'

/** ₦ from kobo, e.g. "3900" → 39. */
export const minorToNaira = (minor?: string | number | null) =>
  toMajorUnits(minor ?? 0)

/** "₦1,234.50" from kobo. */
export const formatMinor = (minor?: string | number | null) =>
  formatCurrency(minorToNaira(minor))

/** "₦1.3M" from kobo, for tight table cells. */
export const formatCompactMinor = (minor?: string | number | null) =>
  formatNairaCompact(minorToNaira(minor))

/** Decimal odds of a share: what it pays per ₦1 spent (payout ÷ price). */
export const shareOdds = (priceMinor: string | number, payoutUnitMinor: string | number) => {
  const p = Number(priceMinor)
  const u = Number(payoutUnitMinor)
  return p > 0 && u > 0 ? roundOdds(u / p) : 0
}

/** Share price as a chance, 0–100. */
export const sharePercent = (priceMinor: string | number, payoutUnitMinor: string | number) => {
  const u = Number(payoutUnitMinor)
  return u > 0 ? (Number(priceMinor) / u) * 100 : 0
}

/** A share price in naira: "₦39", or "₦39.50" off a whole naira. */
export const formatShareMinor = (priceMinor: string | number) => {
  const n = minorToNaira(priceMinor)
  return `${NAIRA}${Number.isInteger(n) ? n : n.toFixed(2)}`
}

/** Main and secondary readings of a share price for the chosen odds format. */
export const sharePriceLabels = (
  priceMinor: string | number | null | undefined,
  payoutUnitMinor: string | number,
  format: OddsFormat,
): { main: string; sub: string } => {
  if (priceMinor == null || !(Number(priceMinor) > 0)) return { main: '-', sub: '' }
  const pct = sharePercent(priceMinor, payoutUnitMinor)
  const pctText = pct > 0 && pct < 1 ? '<1%' : `${Math.round(pct)}%`
  const odds = formatOdds(shareOdds(priceMinor, payoutUnitMinor))
  return format === 'odds'
    ? { main: odds, sub: `${formatShareMinor(priceMinor)} · ${pctText}` }
    : { main: formatShareMinor(priceMinor), sub: `${pctText} · ${odds}` }
}

/** The price a buy matches at now, else the last trade/reference price. */
export const outcomeDisplayPrice = (market: ExchangeMarket, outcomeId: string) => {
  const book = market.book?.outcomes.find((o) => o.outcomeId === outcomeId)
  if (book?.bestAvailablePriceMinor) {
    return { priceMinor: book.bestAvailablePriceMinor, tradeable: true as const }
  }
  const mp = market.marketPrices?.find((p) => p.outcomeId === outcomeId)
  const ind = market.indicative?.find((p) => p.outcomeId === outcomeId)
  return {
    priceMinor: mp?.priceMinor ?? ind?.priceMinor ?? null,
    tradeable: false as const,
    source: mp?.source ?? (ind ? 'REFERENCE' : null),
  }
}

export const ORDER_STATUS_BADGE: Record<
  ExchangeOrderStatus,
  { label: string; className: string }
> = {
  OPEN_UNMATCHED: { label: 'Unmatched', className: 'bg-warning/20 text-warning' },
  PARTIALLY_FILLED: { label: 'Part matched', className: 'bg-warning/20 text-warning' },
  FILLED: { label: 'Matched', className: 'bg-success-bg text-success' },
  CANCELLED: { label: 'Cancelled', className: 'bg-hover/60 text-neutral-10' },
  EXPIRED_AT_CLOSE: { label: 'Expired at close', className: 'bg-hover/60 text-neutral-10' },
}

export const isOrderLive = (o: ExchangeOrder) =>
  o.status === 'OPEN_UNMATCHED' || o.status === 'PARTIALLY_FILLED'

export const CASH_OUT_REASON_TEXT: Record<ExchangeCashOutReason, string> = {
  NO_BUYERS: 'Cash Out unavailable: no buyers right now.',
  BONUS_FUNDED: 'Shares bought with bonus credit can’t be cashed out.',
  POSITION_CLOSED: 'This position is closed.',
  MARKET_CLOSED: 'Trading on this market has closed.',
  CASH_OUT_DISABLED: 'Cash Out is switched off for now.',
}

const ERROR_TEXT: Record<string, string> = {
  EXCHANGE_DISABLED: 'The Exchange is switched off for now.',
  CASH_OUT_DISABLED: 'Cash Out is switched off for now.',
  NOT_EXCHANGE_MARKET: 'This market isn’t on the Exchange.',
  MARKET_NOT_OPEN: 'Trading on this market has closed.',
  ORDER_QUANTITY_INVALID: 'Enter a whole number of shares.',
  ORDER_PRICE_INVALID: 'That price isn’t allowed.',
  ORDER_PRICE_NOT_ON_TICK: 'That price isn’t on an allowed step. Try a whole naira.',
  ORDER_TOO_SMALL: 'This order is below the minimum.',
  ORDER_TOO_LARGE: 'This order is above the maximum.',
  ORDER_NOT_FILLABLE: 'There aren’t enough shares at your price to fill this now.',
  CASH_OUT_UNAVAILABLE: 'The buyers moved. Get a new Cash Out quote.',
  INSUFFICIENT_FUNDS: 'Not enough funds for this order and its fee.',
  SHARES_UNAVAILABLE: 'You don’t have that many shares free to sell.',
  CASH_OUT_BONUS_FUNDED: 'Shares bought with bonus credit can’t be cashed out.',
  ORDER_NOT_CANCELLABLE: 'Nothing is left to cancel on this order.',
}

/** The server's code and a readable message for an Exchange error. */
export const exchangeError = (error: unknown, fallback: string) => {
  if (!isAxiosError(error)) return { code: null, message: fallback }
  const data = error.response?.data as { code?: string; message?: string } | undefined
  const code = data?.code ?? null
  return {
    code,
    message: accountRefusalText(data) ?? (code && ERROR_TEXT[code]) ?? data?.message ?? fallback,
  }
}
