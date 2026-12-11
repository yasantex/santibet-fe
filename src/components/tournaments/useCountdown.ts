import { useEffect, useState } from 'react'

/** "05:12:09" until `iso`, ticking every second; "00:00:00" once passed. */
const useCountdown = (iso?: string | null) => {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(id)
  }, [])

  const target = iso ? new Date(iso).getTime() : NaN
  const left = Number.isNaN(target) ? 0 : Math.max(0, target - now)
  const h = Math.floor(left / 3_600_000)
  const m = Math.floor((left % 3_600_000) / 60_000)
  const s = Math.floor((left % 60_000) / 1000)
  const pad = (n: number) => String(n).padStart(2, '0')
  return { label: `${pad(h)}:${pad(m)}:${pad(s)}`, ended: left === 0 }
}

export default useCountdown
