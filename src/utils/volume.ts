import type { UiMarket } from '../types/market.types'
import { formatNairaCompact } from './functions'

type VolumeMarket = Pick<
  UiMarket,
  | 'volume'
  | 'matchedVolume'
  | 'matchedVolume24h'
  | 'externalVolume'
  | 'externalVolumeCurrency'
>

const sumOrNull = (values: (number | null | undefined)[]) => {
  const known = values.filter((v): v is number => typeof v === 'number')
  return known.length ? known.reduce((a, b) => a + b, 0) : null
}

/** True when the API sends the SantiBet / external volume split. */
const hasSplit = (markets: VolumeMarket[]) =>
  markets.some((m) => m.matchedVolume !== undefined)

/**
 * SantiBet's own volume for one or more markets, in naira: what matched on
 * SantiBet Exchange. Null when none of them has an Exchange (unavailable:
 * show nothing, never a stand-in). The old combined `volume` (legacy stakes
 * plus partner volume) is used only against an older API that doesn't send
 * the split.
 */
export const santibetVolume = (markets: VolumeMarket[]): number | null =>
  hasSplit(markets)
    ? sumOrNull(markets.map((m) => m.matchedVolume))
    : markets.reduce((sum, m) => sum + (m.volume || 0), 0)

/** SantiBet's matched volume in the last 24 hours, or null when unavailable. */
export const santibetVolume24h = (markets: VolumeMarket[]): number | null =>
  sumOrNull(markets.map((m) => m.matchedVolume24h))

/**
 * The partner markets' own volume, per currency (e.g. USD), never converted
 * or added to SantiBet's. Empty when none is known.
 */
export const globalVolume = (
  markets: VolumeMarket[],
): { amount: number; currency: string }[] => {
  const byCurrency = new Map<string, number>()
  for (const m of markets) {
    if (typeof m.externalVolume !== 'number' || !m.externalVolumeCurrency) continue
    const c = m.externalVolumeCurrency.toUpperCase()
    byCurrency.set(c, (byCurrency.get(c) ?? 0) + m.externalVolume)
  }
  return [...byCurrency].map(([currency, amount]) => ({ amount, currency }))
}

const formatMoneyCompact = (amount: number, currency: string) => {
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency,
      notation: 'compact',
      maximumFractionDigits: 1,
    }).format(amount)
  } catch {
    return `${currency} ${amount}`
  }
}

export type VolumeLabel = { text: string; title: string }

/**
 * The volume figures to show, in order: SantiBet's matched volume ("₦12K
 * Vol."), its last 24 hours on detail views, then the reference (partner)
 * volume, labelled apart ("$1.2M reference vol."), per the graph requirements.
 *
 * ₦0 is left out of compact views (cards, lists) so they don't read "₦0";
 * detail views always show SantiBet's figure when it exists.
 */
export const volumeLabels = (
  markets: VolumeMarket[],
  { detailed = false }: { detailed?: boolean } = {},
): VolumeLabel[] => {
  if (!hasSplit(markets)) {
    const total = santibetVolume(markets) ?? 0
    return total > 0 || detailed
      ? [{ text: `${formatNairaCompact(total)} Vol.`, title: 'Volume' }]
      : []
  }

  const labels: VolumeLabel[] = []
  const matched = santibetVolume(markets)
  if (matched != null && (matched > 0 || detailed)) {
    labels.push({
      text: `${formatNairaCompact(matched)} Vol.`,
      title: 'Matched on SantiBet Exchange',
    })
    const matched24h = santibetVolume24h(markets)
    // "₦0 in 24h" beside "₦0 Vol." says nothing new.
    if (detailed && matched > 0 && matched24h != null) {
      labels.push({
        text: `${formatNairaCompact(matched24h)} in 24h`,
        title: 'Matched on SantiBet Exchange in the last 24 hours',
      })
    }
  }
  for (const { amount, currency } of globalVolume(markets)) {
    if (amount <= 0) continue
    labels.push({
      text: `${formatMoneyCompact(amount, currency)} reference vol.`,
      title: 'Traded on the reference market, not on SantiBet',
    })
  }
  return labels
}

/** The same figures as one line of text, or null when there are none. */
export const volumeText = (
  markets: VolumeMarket[],
  options?: { detailed?: boolean },
): string | null => {
  const labels = volumeLabels(markets, options)
  return labels.length ? labels.map((l) => l.text).join(' · ') : null
}
