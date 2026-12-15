import { useCallback, useSyncExternalStore } from 'react'
import { Cookies } from 'react-cookie'
import { apiClient } from '../data_layer/utils'
import {
  chanceLabel as formatChance,
  outcomePriceLabel,
  type OddsFormat,
} from '../utils/marketDisplay'

// v2: everyone starts on Percentage again (Dec 2026); a choice made from
// here on is remembered. Earlier choices under `oddsFormat` are ignored.
const STORAGE_KEY = 'oddsFormat.v2'

const read = (): OddsFormat => {
  try {
    return localStorage.getItem(STORAGE_KEY) === 'odds' ? 'odds' : 'percent'
  } catch {
    return 'percent'
  }
}

// Held in memory and shared across every mounted card, so switching in the
// menu updates them all at once (and other tabs, via the storage event);
// localStorage only persists it.
let current: OddsFormat = read()
const listeners = new Set<() => void>()
const notify = () => listeners.forEach((l) => l())

// No choice saved on this device: follow the admin default (house config).
const hasStoredChoice = () => {
  try {
    return localStorage.getItem(STORAGE_KEY) != null
  } catch {
    return false
  }
}
if (typeof window !== 'undefined' && !hasStoredChoice()) {
  apiClient
    .get<{ defaultOddsFormat?: 'PERCENT' | 'DECIMAL' }>('/house/config')
    .then(({ data }) => {
      if (hasStoredChoice()) return
      const next: OddsFormat = data.defaultOddsFormat === 'DECIMAL' ? 'odds' : 'percent'
      if (next !== current) {
        current = next
        notify()
      }
    })
    .catch(() => {})
}
const onStorage = (e: StorageEvent) => {
  if (e.key !== STORAGE_KEY) return
  current = read()
  notify()
}
const subscribe = (listener: () => void) => {
  listeners.add(listener)
  if (listeners.size === 1) window.addEventListener('storage', onStorage)
  return () => {
    listeners.delete(listener)
    if (listeners.size === 0) window.removeEventListener('storage', onStorage)
  }
}

// The account keeps the choice too (`PATCH /auth/me`), so it isn't only per
// device. Best effort: a failed save leaves the local choice in place.
const saveToAccount = (next: OddsFormat) => {
  const token = new Cookies().get('token') as string | undefined
  if (!token) return
  apiClient
    .patch(
      '/auth/me',
      { oddsFormat: next === 'odds' ? 'DECIMAL' : 'PERCENT' },
      { headers: { Authorization: `Bearer ${token}` } },
    )
    .catch(() => {})
}

export const useOddsFormat = () => {
  const format = useSyncExternalStore(subscribe, () => current, () => current)

  const setFormat = useCallback((next: OddsFormat) => {
    current = next
    try {
      localStorage.setItem(STORAGE_KEY, next)
    } catch {
      // Storage blocked: the choice lasts until the page reloads.
    }
    notify()
    saveToAccount(next)
  }, [])

  const priceLabel = useCallback(
    (...[market, outcome]: Parameters<typeof outcomePriceLabel>) =>
      outcomePriceLabel(market, outcome, { format }),
    [format],
  )

  // An outcome's chance ("58%") or, in decimal mode, its odds ("1.73x").
  const chanceLabel = useCallback(
    (outcome: Parameters<typeof formatChance>[0]) =>
      formatChance(outcome, format),
    [format],
  )

  return { format, setFormat, priceLabel, chanceLabel }
}
