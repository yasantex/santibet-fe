import { useEffect, useState } from 'react'

/** Whole seconds left until `until` (ISO or epoch ms), ticking every 250 ms. */
const useSecondsLeft = (until?: string | number | null) => {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (until == null) return
    const id = window.setInterval(() => setNow(Date.now()), 250)
    return () => window.clearInterval(id)
  }, [until])
  if (until == null) return null
  const end = typeof until === 'number' ? until : Date.parse(until)
  return Number.isNaN(end) ? null : Math.max(0, Math.ceil((end - now) / 1000))
}

export default useSecondsLeft
