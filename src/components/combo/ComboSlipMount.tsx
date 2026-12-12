import { useState } from 'react'
import BetSlipFab from './BetSlipFab'
import ComboSlip from './ComboSlip'

/**
 * App-level mount for the bet slip: the floating slip button plus the
 * slide-over panel. Rendered once in the layout so the slip is reachable from
 * any page and its state (Redux) persists across navigation.
 *
 * Tapping a sports outcome only adds it to the slip; the button's count and
 * odds update, and the panel opens when the player taps the button, so they
 * can make all their picks first.
 */
const ComboSlipMount = () => {
  const [open, setOpen] = useState(false)

  return (
    <>
      <BetSlipFab onClick={() => setOpen(true)} />
      <ComboSlip open={open} onClose={() => setOpen(false)} />
    </>
  )
}

export default ComboSlipMount
