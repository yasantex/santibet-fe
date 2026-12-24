import { useMemo, useState } from 'react'
import { HugeiconsIcon } from '@hugeicons/react'
import { ArrowLeft01Icon, ArrowRight01Icon } from '@hugeicons/core-free-icons'
import { useOddsFormat } from '../../hooks/useOddsFormat'
import {
  MARKET_STATUS_LABELS,
  outcomeTone,
  TONE_STYLES,
} from '../../utils/marketDisplay'
import {
  buildGameLines,
  type GameLine,
  type GameLineGroup,
} from '../../utils/gameLines'
import type { MatchPick } from '../../utils/sportsMatches'
import type { UiEvent, UiMarket, UiOutcome } from '../../types/market.types'

type PickHandler = (
  market: UiMarket,
  outcome: UiOutcome,
  /** The pick only followed a move along the line strip. */
  moved?: boolean
) => void

// Lines either side of the current one; phones show fewer.
const STRIP_SIDE = 4
const STRIP_SIDE_PHONE = 2

const PickButton = ({
  pick,
  picks,
  index,
  toned,
  selected,
  onPick,
}: {
  pick: MatchPick
  picks: MatchPick[]
  index: number
  toned: boolean
  selected: boolean
  onPick: PickHandler
}) => {
  const { priceLabel } = useOddsFormat()
  const { market, outcome } = pick
  const tone = TONE_STYLES[
    // Picks that are one market's outcomes keep that market's own tones.
    picks.every((p) => p.market.id === market.id)
      ? outcomeTone(market, outcome.id, index)
      : outcomeTone({ outcomes: picks.map((p) => p.outcome) }, outcome.id, index)
  ]
  const resolved = market.resolvedOutcomeId
  const won = resolved === outcome.id
  const color = toned
    ? selected
      ? tone.solid
      : tone.button
    : selected
      ? 'border border-brand-green bg-brand-green text-text-black'
      : 'border border-border bg-white text-black hover:bg-hover'
  return (
    <button
      type='button'
      title={pick.fullLabel ?? pick.label}
      aria-pressed={selected}
      onClick={() => onPick(market, outcome)}
      className={`flex min-h-11 min-w-0 cursor-pointer items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-bold transition-colors ${
        toned ? 'justify-center' : 'justify-between'
      } ${color} ${resolved ? (won ? '' : 'opacity-50') : market.status === 'open' ? '' : 'opacity-60'}`}
    >
      <span className='min-w-0 truncate uppercase'>{pick.label}</span>
      <span className='shrink-0 tabular-nums'>
        {resolved ? (won ? 'Won' : 'Lost') : priceLabel(market, outcome)}
      </span>
    </button>
  )
}

/** "‹ 3.5 2.5 [1.5] 1.5 2.5 ›": the current line stays in the middle. */
const LineStrip = ({
  label,
  lines,
  index,
  onChange,
}: {
  label: string
  lines: GameLine[]
  index: number
  onChange: (line: GameLine) => void
}) => {
  const step = (by: -1 | 1) => {
    const next = lines[index + by]
    return (
      <button
        type='button'
        aria-label={by < 0 ? `Previous ${label} line` : `Next ${label} line`}
        disabled={!next}
        onClick={() => next && onChange(next)}
        className='cursor-pointer rounded-full p-1.5 text-neutral-10 hover:text-black disabled:cursor-default disabled:opacity-30'
      >
        <HugeiconsIcon icon={by < 0 ? ArrowLeft01Icon : ArrowRight01Icon} size={18} />
      </button>
    )
  }
  return (
    <div className='relative flex items-center gap-2 border-t border-border px-3 py-2'>
      <span
        aria-hidden
        className='absolute top-0 left-1/2 -translate-x-1/2 border-x-[5px] border-t-[6px] border-x-transparent border-t-brand-green'
      />
      {step(-1)}
      <div className='grid flex-1 grid-cols-5 items-center md:grid-cols-9'>
        {Array.from({ length: STRIP_SIDE * 2 + 1 }, (_, i) => {
          const offset = i - STRIP_SIDE
          const line = lines[index + offset]
          const phoneHidden =
            Math.abs(offset) > STRIP_SIDE_PHONE ? 'hidden md:block' : ''
          return line ? (
            <button
              key={line.id}
              type='button'
              aria-pressed={offset === 0}
              title={line.picks.map((p) => p.fullLabel ?? p.label).join(' / ')}
              onClick={() => onChange(line)}
              className={`cursor-pointer py-1 text-center tabular-nums ${phoneHidden} ${
                offset === 0
                  ? 'text-base font-bold text-black'
                  : 'text-sm font-medium text-neutral-10 hover:text-black'
              }`}
            >
              {line.value}
            </button>
          ) : (
            <span key={`empty-${offset}`} className={phoneHidden} />
          )
        })}
      </div>
      {step(1)}
    </div>
  )
}

const GroupRow = ({
  group,
  selectedMarketId,
  selectedOutcomeId,
  onPick,
}: {
  group: GameLineGroup
  selectedMarketId?: string
  selectedOutcomeId?: string
  onPick: PickHandler
}) => {
  const [lineId, setLineId] = useState<string | null>(null)
  const holds = (line: GameLine) =>
    line.picks.some((p) => p.market.id === selectedMarketId)
  // The selected market's line, else where the player left the strip.
  const held = group.lines.findIndex(holds)
  const left = group.lines.findIndex((l) => l.id === (lineId ?? group.mainId))
  const index = held >= 0 ? held : Math.max(left, 0)
  const line = group.lines[index]
  const status = line.picks[0].market.status

  const moveTo = (next: GameLine) => {
    setLineId(next.id)
    // Moving the line of the bet being made keeps its side.
    if (held < 0) return
    const side = line.picks.findIndex((p) => p.outcome.id === selectedOutcomeId)
    const pick = next.picks[Math.max(side, 0)]
    if (pick) onPick(pick.market, pick.outcome, true)
  }

  const cols = line.picks.length
  return (
    <section className='rounded-xl border border-border'>
      <div className='flex flex-col gap-3 p-4 md:flex-row md:items-center md:justify-between'>
        <div className='flex min-w-0 flex-col gap-0.5'>
          <h3 className='text-base font-semibold text-black'>{group.label}</h3>
          <span className='text-xs text-neutral-10'>
            {[
              group.volume,
              status !== 'open' ? (MARKET_STATUS_LABELS[status] ?? status) : null,
            ]
              .filter(Boolean)
              .join(' · ')}
          </span>
        </div>
        <div
          className={`grid shrink-0 gap-2 ${
            cols === 2
              ? 'grid-cols-2 md:w-72'
              : cols === 3
                ? 'grid-cols-3 md:w-96'
                : 'grid-cols-2 md:w-96'
          }`}
        >
          {line.picks.map((pick, i) => (
            <PickButton
              key={pick.outcome.id}
              pick={pick}
              picks={line.picks}
              index={i}
              toned={group.toned}
              selected={
                pick.market.id === selectedMarketId &&
                // A result's button stands for its Yes; backing No on it
                // leaves the button unlit.
                pick.outcome.id === selectedOutcomeId
              }
              onPick={onPick}
            />
          ))}
        </div>
      </div>
      {group.lines.length > 1 && (
        <LineStrip
          label={group.label}
          lines={group.lines}
          index={index}
          onChange={moveTo}
        />
      )}
    </section>
  )
}

/**
 * Every market of an event, laid out as Polymarket lists a game: a row per
 * question with its buttons, spreads and totals on a line strip. Picking one
 * selects it in the page's bet slip.
 */
const GameLines = ({
  event,
  markets,
  selectedMarketId,
  selectedOutcomeId,
  onPick,
}: {
  event: UiEvent
  markets: UiMarket[]
  selectedMarketId?: string
  selectedOutcomeId?: string
  onPick: PickHandler
}) => {
  const groups = useMemo(() => buildGameLines(event, markets), [event, markets])
  return (
    <div className='flex flex-col gap-3'>
      {groups.map((group) => (
        <GroupRow
          key={group.key}
          group={group}
          selectedMarketId={selectedMarketId}
          selectedOutcomeId={selectedOutcomeId}
          onPick={onPick}
        />
      ))}
    </div>
  )
}

export default GameLines
