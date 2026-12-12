import { useEffect, useState } from 'react'

/**
 * Time left until `iso`, ticking every second: "2d 5h" a day or more out,
 * "05:12:09" under a day. `ended` once it's passed (or with no time).
 */
const useCountdown = (iso?: string | null) => {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(id)
  }, [])

  const target = iso ? new Date(iso).getTime() : NaN
  const left = Number.isNaN(target) ? 0 : Math.max(0, target - now)
  const d = Math.floor(left / 86_400_000)
  const h = Math.floor((left % 86_400_000) / 3_600_000)
  const m = Math.floor((left % 3_600_000) / 60_000)
  const s = Math.floor((left % 60_000) / 1000)
  const pad = (n: number) => String(n).padStart(2, '0')
  return {
    label: d > 0 ? `${d}d ${h}h` : `${pad(h)}:${pad(m)}:${pad(s)}`,
    ended: left === 0,
  }
}

export default useCountdown
