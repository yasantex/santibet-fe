import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
} from 'react'
import ReactDOM from 'react-dom'
import { HugeiconsIcon } from '@hugeicons/react'
import { InformationCircleIcon } from '@hugeicons/core-free-icons'

const GAP = 6
const MARGIN = 8

/**
 * An info icon that explains a term. Opens on hover or keyboard focus, and on
 * tap for touch screens (tap again or anywhere else to close).
 *
 * Safe inside a tab or other button: the icon isn't a nested <button>, and a
 * tap on it doesn't reach the parent's onClick. The tip is drawn in a portal,
 * so scroll boxes (`overflow-x-auto` tab bars) don't clip it.
 */
const InfoTip = ({
  text,
  label = 'What this means',
  size = 14,
  className = '',
}: {
  text: ReactNode
  /** Read out by screen readers for the icon. */
  label?: string
  size?: number
  className?: string
}) => {
  const [open, setOpen] = useState(false)
  // Opened by a tap or click: stays until the player closes it.
  const [pinned, setPinned] = useState(false)
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null)
  const triggerRef = useRef<HTMLSpanElement>(null)
  const tipRef = useRef<HTMLDivElement>(null)
  const id = useId()

  const close = useCallback(() => {
    setOpen(false)
    setPinned(false)
  }, [])

  // Above the icon, or below it when there's no room; kept on screen. Runs
  // before paint, so a position left from the last opening never shows.
  useLayoutEffect(() => {
    if (!open) return
    const trigger = triggerRef.current
    const tip = tipRef.current
    if (!trigger || !tip) return
    const r = trigger.getBoundingClientRect()
    const h = tip.offsetHeight
    const w = tip.offsetWidth
    const top = r.top - GAP - h < MARGIN ? r.bottom + GAP : r.top - GAP - h
    const left = Math.min(
      Math.max(r.left + r.width / 2 - w / 2, MARGIN),
      window.innerWidth - w - MARGIN,
    )
    setPos({ top, left })
  }, [open])

  useEffect(() => {
    if (!open) return
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node
      if (triggerRef.current?.contains(target) || tipRef.current?.contains(target)) return
      close()
    }
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') close()
    }
    // Fixed position: it would drift from the icon on scroll, so just close.
    window.addEventListener('scroll', close, true)
    window.addEventListener('resize', close)
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('scroll', close, true)
      window.removeEventListener('resize', close)
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open, close])

  const toggle = () => {
    if (pinned) close()
    else {
      setOpen(true)
      setPinned(true)
    }
  }

  const onClick = (e: MouseEvent) => {
    // Not the parent tab's click, nor a <label>'s checkbox.
    e.preventDefault()
    e.stopPropagation()
    toggle()
  }

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      e.stopPropagation()
      toggle()
    }
  }

  return (
    <>
      <span
        ref={triggerRef}
        role='button'
        tabIndex={0}
        aria-label={label}
        aria-expanded={open}
        aria-describedby={open ? id : undefined}
        onClick={onClick}
        onKeyDown={onKeyDown}
        onPointerEnter={(e) => e.pointerType === 'mouse' && setOpen(true)}
        onPointerLeave={(e) => e.pointerType === 'mouse' && !pinned && setOpen(false)}
        onFocus={() => setOpen(true)}
        onBlur={() => !pinned && setOpen(false)}
        // The parent's colour, faded: reads on any background (green tabs too).
        className={`inline-flex shrink-0 cursor-help items-center rounded-full align-middle opacity-60 outline-none hover:opacity-100 focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-brand-green ${className}`}
      >
        <HugeiconsIcon icon={InformationCircleIcon} size={size} />
      </span>
      {open &&
        ReactDOM.createPortal(
          <div
            ref={tipRef}
            id={id}
            role='tooltip'
            // A portal's clicks still bubble to React parents: don't open the card.
            onClick={(e) => e.stopPropagation()}
            style={{
              top: pos?.top ?? 0,
              left: pos?.left ?? 0,
              visibility: pos ? 'visible' : 'hidden',
            }}
            className='fixed z-200 max-w-60 rounded-lg border border-border bg-card px-3 py-2 text-left text-xs leading-relaxed font-normal whitespace-normal normal-case text-black shadow-md'
          >
            {text}
          </div>,
          document.body,
        )}
    </>
  )
}

export default InfoTip
