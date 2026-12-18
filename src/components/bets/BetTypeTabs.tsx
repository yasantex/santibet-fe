import { useState } from 'react'
import type { BetKind } from '../../types/bet.types'
import InfoTip from '../globals/InfoTip'
import {
  LOBBY_BET_KIND,
  LOBBY_BET_TABS,
  type LobbyBetTab,
} from '../../utils/betKind'

/**
 * All · vs SantiBet · Exchange · Pool · Fixed odds, above a market list.
 *
 * A tab shows once a loaded market offers that kind of bet (so Exchange hides
 * while it's switched off, and Pool after the cutover). Kinds seen stay
 * listed while the player switches tabs, since a filtered list only holds its
 * own kind. Nothing shows until markets carry `betTypes`, or when there's
 * only one kind to choose.
 */
const BetTypeTabs = ({
  value,
  onChange,
  markets,
  className = '',
}: {
  value: LobbyBetTab
  onChange: (tab: LobbyBetTab) => void
  /** The markets on screen, to learn which kinds are on offer. */
  markets: { betTypes?: BetKind[] }[]
  className?: string
}) => {
  const [seen, setSeen] = useState<ReadonlySet<BetKind>>(() => new Set())
  const fresh = markets.flatMap((m) => m.betTypes ?? []).filter((k) => !seen.has(k))
  if (fresh.length) setSeen(new Set([...seen, ...fresh]))

  const tabs = LOBBY_BET_TABS.filter(
    (t) => t.value === 'all' || t.value === value || seen.has(LOBBY_BET_KIND[t.value]),
  )
  if (tabs.length < 3 && value === 'all') return null

  return (
    <div
      role='tablist'
      aria-label='Bet type'
      className={`hide-scroll-bar flex w-fit max-w-full items-center gap-1 overflow-x-auto rounded-full bg-card p-1 ${className}`}
    >
      {tabs.map((t) => (
        <button
          key={t.value}
          type='button'
          role='tab'
          aria-selected={value === t.value}
          onClick={() => onChange(t.value)}
          className={`flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-semibold whitespace-nowrap transition-colors sm:px-4 ${
            value === t.value
              ? 'bg-brand-green text-black dark:text-text-black!'
              : 'text-neutral-10 hover:text-black'
          }`}
        >
          {t.label}
          {t.tip && <InfoTip text={t.tip} label={`What ${t.label} means`} />}
        </button>
      ))}
    </div>
  )
}

export default BetTypeTabs
