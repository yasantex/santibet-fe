import { useEffect, useRef, useState, type ReactNode } from 'react'
import { HugeiconsIcon } from '@hugeicons/react'
import { ArrowDown01Icon } from '@hugeicons/core-free-icons'
import { formatNairaCompact, formatSharePrice } from '../../utils/functions'
import type { MarketTrade } from '../../types/market.types'

// The history endpoint lists trades oldest first; show this many newest.
const RECENT_TRADES = 15
// Trades before "Show more" (rules clamp to the same number of lines).
const PREVIEW_TRADES = 2

/** "14:05" today, "Oct 24, 14:05" before. */
const tradeTimeLabel = (iso: string) => {
  const d = new Date(iso)
  const time = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  return d.toDateString() === new Date().toDateString()
    ? time
    : `${d.toLocaleDateString([], { month: 'short', day: 'numeric' })}, ${time}`
}

const ShowMore = ({
  expanded,
  onToggle,
}: {
  expanded: boolean
  onToggle: () => void
}) => (
  <button
    type='button'
    onClick={onToggle}
    className='w-fit cursor-pointer text-sm font-semibold text-black hover:underline'
  >
    {expanded ? 'Show less' : 'Show more'}
  </button>
)

/** One collapsible section, closed until tapped. */
const Section = ({ title, children }: { title: string; children: ReactNode }) => {
  const [open, setOpen] = useState(false)
  return (
    <section className='rounded-2xl border border-border bg-card'>
      <button
        type='button'
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className='flex w-full cursor-pointer items-center justify-between gap-3 px-5 py-4 text-left text-sm font-semibold text-black'
      >
        {title}
        <HugeiconsIcon
          icon={ArrowDown01Icon}
          size={18}
          className={`shrink-0 text-neutral-10 transition-transform ${open ? 'rotate-180' : ''}`}
        />
      </button>
      {open && <div className='px-5 pb-5'>{children}</div>}
    </section>
  )
}

/** Two lines, then "Show more" when there is more to read. */
const RulesText = ({ rules }: { rules: string }) => {
  const ref = useRef<HTMLParagraphElement>(null)
  const [expanded, setExpanded] = useState(false)
  const [clipped, setClipped] = useState(false)

  // How much fits in two lines depends on the width, so measure it.
  useEffect(() => {
    const el = ref.current
    if (!el || expanded) return
    const observer = new ResizeObserver(() =>
      setClipped(el.scrollHeight > el.clientHeight + 1),
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [expanded, rules])

  return (
    <div className='flex flex-col gap-2'>
      {/* Plain text: paragraphs are blank-line separated, so keep the line
          breaks rather than parsing it as Markdown. */}
      <p
        ref={ref}
        className={`text-sm leading-relaxed whitespace-pre-line text-neutral-10 ${
          expanded ? '' : 'line-clamp-2'
        }`}
      >
        {rules}
      </p>
      {clipped && (
        <ShowMore expanded={expanded} onToggle={() => setExpanded((v) => !v)} />
      )}
    </div>
  )
}

const TradesList = ({ trades }: { trades?: MarketTrade[] }) => {
  const [expanded, setExpanded] = useState(false)
  const recent = [...(trades ?? [])].reverse().slice(0, RECENT_TRADES)
  if (!recent.length)
    return <p className='text-sm text-neutral-10'>No recent trades.</p>
  const shown = expanded ? recent : recent.slice(0, PREVIEW_TRADES)

  return (
    <div className='flex flex-col'>
      <div className='grid grid-cols-4 gap-2 pb-2 text-xs font-semibold text-neutral-10'>
        <span>Side</span>
        <span className='text-right'>Price</span>
        <span className='text-right'>Amount</span>
        <span className='text-right'>Time</span>
      </div>
      {shown.map((t) => (
        <div
          key={t.id}
          className='grid grid-cols-4 gap-2 border-t border-border/40 py-2 text-xs'
        >
          <span
            className={`font-semibold capitalize ${
              t.side === 'buy' ? 'text-success' : 'text-error'
            }`}
          >
            {t.side}
          </span>
          <span className='text-right text-black'>
            {t.price != null ? formatSharePrice(t.price) : 'Pool'}
          </span>
          {/* A combo leg has no stake of its own. */}
          <span className='text-right text-neutral-10'>
            {t.combo
              ? 'Combo'
              : t.amount != null
                ? formatNairaCompact(t.amount)
                : '-'}
          </span>
          <span className='text-right text-neutral-10'>
            {tradeTimeLabel(t.ts)}
          </span>
        </div>
      ))}
      {recent.length > PREVIEW_TRADES && (
        <ShowMore expanded={expanded} onToggle={() => setExpanded((v) => !v)} />
      )}
    </div>
  )
}

/**
 * A market's Rules and Recent Trades, each collapsed until opened. Pool rounds
 * and some admin markets have no rules, so that section only shows when
 * there's something to read. Shared by the market page and the multi-choice
 * event view.
 */
const MarketInfoAccordion = ({
  rules: rawRules,
  trades,
}: {
  rules?: string | null
  trades?: MarketTrade[]
}) => {
  const rules = rawRules?.trim()
  return (
    <div className='flex flex-col gap-3'>
      {rules && (
        <Section title='Rules'>
          <RulesText rules={rules} />
        </Section>
      )}
      <Section title='Recent Trades'>
        <TradesList trades={trades} />
      </Section>
    </div>
  )
}

export default MarketInfoAccordion
