import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { useQueryClient, type QueryClient } from '@tanstack/react-query'
import { Cookies, useCookies } from 'react-cookie'
import { apiClient } from './utils'
import {
  BONUS_KEY,
  BETS_KEY,
  BET_PORTFOLIO_KEY,
  BET_POSITIONS_KEY,
  DEPOSITS_KEY,
  EXCHANGE_ORDERS_KEY,
  EXCHANGE_POSITIONS_KEY,
  NOTIFICATIONS_KEY,
  SPORTS_EXCHANGE_ORDERS_KEY,
  UNREAD_COUNT_KEY,
  WALLET_BALANCE_KEY,
  WALLET_TRANSACTIONS_KEY,
} from './queryKeys'
import { showSuccessToast, showWarningToast } from '../utils/toastUtils'
import {
  NotificationStreamContext,
  type DepositListener,
  type DepositSuccessEvent,
  type DepositFailedListener,
  type DepositFailedEvent,
  type DepositStatusEvent,
  type DepositStatusListener,
} from './notificationStreamContext'
import type { NotificationType } from '../types/notification.types'
import type {
  ChatSummary,
  SupportStreamEvent,
  SupportStreamListener,
} from '../types/supportChat.types'
import { CHAT_CONVERSATIONS_KEY, CHAT_SUMMARY_KEY } from './supportChat'

/** `hello` is sent once on connect and seeds the badge. */
interface HelloPayload {
  unread: number
}

/** Payload of the `notification` event. */
interface StreamNotification {
  type: 'notification'
  notificationType: NotificationType
  title: string
  body?: string | null
  data?: Record<string, unknown> | null
  at: string
}

/** Notification types whose arrival means the wallet balance moved. */
const WALLET_MOVING_TYPES: NotificationType[] = [
  'DEPOSIT_SUCCESS',
  'DEPOSIT_FAILED',
  'WITHDRAWAL_REQUESTED',
  'WITHDRAWAL_APPROVED',
  'WITHDRAWAL_FAILED',
  'WITHDRAWAL_COMPLETED',
  'CASH_OUT_COMPLETED',
  'WINNINGS_CREDITED',
  // A settled market can move money with no winnings notification: a voided
  // bet's stake is refunded, and a combo can settle with it.
  'MARKET_RESOLVED',
  'BONUS_UPDATE',
]

/**
 * Types that can change the live bonus: bonus events themselves, a deposit
 * (forfeits the new-member bonus / grants the deposit bonus), KYC (activates a
 * PENDING_KYC bonus) and settlement of a bonus bet.
 */
const BONUS_MOVING_TYPES: NotificationType[] = [
  'BONUS_UPDATE',
  'DEPOSIT_SUCCESS',
  'KYC_UPDATE',
  'MARKET_RESOLVED',
  'WINNINGS_CREDITED',
]

/** Types that report bad news, so they must not surface as a success toast. */
const FAILURE_TYPES: NotificationType[] = [
  'DEPOSIT_FAILED',
  'WITHDRAWAL_FAILED',
  'SECURITY_ALERT',
]

/** Notification types that change bet or position state. */
const BET_MOVING_TYPES: NotificationType[] = [
  'BET_ACCEPTED',
  'CASH_OUT_COMPLETED',
  'MARKET_RESOLVED',
  'WINNINGS_CREDITED',
  'BONUS_UPDATE',
]

/** Bonus endings are not a success, so they toast neutrally-as-warning. */
const BONUS_BAD_EVENTS = ['EXPIRED', 'LOST', 'FORFEITED', 'VOIDED', 'CANCELLED']

const RECONNECT_BASE_DELAY = 1000
const RECONNECT_MAX_DELAY = 30000
/** How long a connection must hold before its success resets the backoff. */
const STABLE_CONNECTION_MS = 10000

/**
 * The interceptor in `utils.ts` rotates the access token through a standalone
 * `Cookies` instance, which does not notify `CookiesProvider` subscribers. Read
 * the jar directly at connect time so a reconnect always carries a fresh token.
 */
const readToken = () => {
  const raw = new Cookies().get('token')
  return typeof raw === 'string' && raw ? raw : null
}

const toAmount = (value: unknown) => {
  if (typeof value === 'number') return Number.isFinite(value) ? value : undefined
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value)
    return Number.isFinite(parsed) ? parsed : undefined
  }
  return undefined
}

const buildStreamUrl = (token: string) => {
  const base = (apiClient.defaults.baseURL ?? '').replace(/\/+$/, '')
  // EventSource cannot set headers, so the token travels as a query param.
  return `${base}/notifications/stream?token=${encodeURIComponent(token)}`
}

const invalidateForNotification = (
  qc: QueryClient,
  notificationType: NotificationType,
) => {
  if (WALLET_MOVING_TYPES.includes(notificationType)) {
    qc.invalidateQueries({ queryKey: WALLET_BALANCE_KEY })
    qc.invalidateQueries({ queryKey: WALLET_TRANSACTIONS_KEY })
    qc.invalidateQueries({ queryKey: DEPOSITS_KEY })
  }
  if (BET_MOVING_TYPES.includes(notificationType)) {
    qc.invalidateQueries({ queryKey: BETS_KEY })
    qc.invalidateQueries({ queryKey: BET_POSITIONS_KEY })
    qc.invalidateQueries({ queryKey: BET_PORTFOLIO_KEY })
    qc.invalidateQueries({ queryKey: EXCHANGE_ORDERS_KEY })
    qc.invalidateQueries({ queryKey: EXCHANGE_POSITIONS_KEY })
    qc.invalidateQueries({ queryKey: SPORTS_EXCHANGE_ORDERS_KEY })
  }
  if (BONUS_MOVING_TYPES.includes(notificationType)) {
    qc.invalidateQueries({ queryKey: BONUS_KEY })
  }
}

/**
 * Holds the SSE connection to `/notifications/stream` for the whole app.
 *
 * The notification list stays the durable source of truth — the stream only
 * nudges caches and surfaces toasts, so a dropped connection degrades to the
 * existing polling rather than losing state.
 */
export const NotificationStreamProvider = ({
  children,
}: {
  children: ReactNode
}) => {
  const queryClient = useQueryClient()
  // Reactive only for login/logout; the value itself is re-read from the jar.
  const [cookies] = useCookies(['token'])
  const hasSession = !!cookies?.token

  const [connected, setConnected] = useState(false)

  const depositListeners = useRef(new Set<DepositListener>())
  const depositFailedListeners = useRef(new Set<DepositFailedListener>())

  const subscribeToDepositSuccess = useCallback(
    (listener: DepositListener) => {
      depositListeners.current.add(listener)
      return () => {
        depositListeners.current.delete(listener)
      }
    },
    [],
  )

  const depositStatusListeners = useRef(new Set<DepositStatusListener>())

  const subscribeToDepositStatus = useCallback(
    (listener: DepositStatusListener) => {
      depositStatusListeners.current.add(listener)
      return () => {
        depositStatusListeners.current.delete(listener)
      }
    },
    [],
  )

  const supportListeners = useRef(new Set<SupportStreamListener>())

  const subscribeToSupport = useCallback((listener: SupportStreamListener) => {
    supportListeners.current.add(listener)
    return () => {
      supportListeners.current.delete(listener)
    }
  }, [])

  const subscribeToDepositFailed = useCallback(
    (listener: DepositFailedListener) => {
      depositFailedListeners.current.add(listener)
      return () => {
        depositFailedListeners.current.delete(listener)
      }
    },
    [],
  )

  useEffect(() => {
    if (!hasSession) return

    let source: EventSource | null = null
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null
    let attempt = 0
    let cancelled = false
    // Distinguishes the first connect from a reconnect, which has to backfill
    // anything the server emitted while we were disconnected.
    let hasConnectedBefore = false
    let openedAt = 0

    const scheduleReconnect = () => {
      if (cancelled) return
      const delay = Math.min(
        RECONNECT_BASE_DELAY * 2 ** attempt,
        RECONNECT_MAX_DELAY,
      )
      attempt += 1
      reconnectTimer = setTimeout(connect, delay)
    }

    function connect() {
      if (cancelled) return

      const token = readToken()
      if (!token) {
        // Token is mid-rotation or gone; retry rather than dropping the stream.
        scheduleReconnect()
        return
      }

      source = new EventSource(buildStreamUrl(token))

      source.onopen = () => {
        if (cancelled) return
        openedAt = Date.now()
        setConnected(true)

        if (hasConnectedBefore) {
          // The stream is fire-and-forget: re-read the durable list once so
          // anything emitted while we were down is not missed.
          queryClient.invalidateQueries({ queryKey: NOTIFICATIONS_KEY })
          queryClient.invalidateQueries({ queryKey: UNREAD_COUNT_KEY })
          queryClient.invalidateQueries({ queryKey: WALLET_BALANCE_KEY })
          queryClient.invalidateQueries({ queryKey: CHAT_SUMMARY_KEY })
        }
        hasConnectedBefore = true
      }

      source.addEventListener('hello', (event) => {
        try {
          const { unread } = JSON.parse(
            (event as MessageEvent).data,
          ) as HelloPayload
          queryClient.setQueryData(UNREAD_COUNT_KEY, { unread })
        } catch (error) {
          console.error('Malformed `hello` payload', error)
        }
      })

      source.addEventListener('notification', (event) => {
        let payload: StreamNotification
        try {
          payload = JSON.parse((event as MessageEvent).data)
        } catch (error) {
          console.error('Malformed `notification` payload', error)
          return
        }

        const { notificationType, title, data } = payload

        // Bump the badge immediately, then reconcile against the server.
        queryClient.setQueryData<{ unread: number }>(
          UNREAD_COUNT_KEY,
          (previous) => ({ unread: (previous?.unread ?? 0) + 1 }),
        )
        queryClient.invalidateQueries({ queryKey: NOTIFICATIONS_KEY })
        queryClient.invalidateQueries({ queryKey: UNREAD_COUNT_KEY })

        invalidateForNotification(queryClient, notificationType)
        if (notificationType === 'SUPPORT_REPLY') {
          queryClient.invalidateQueries({ queryKey: CHAT_SUMMARY_KEY })
        }

        if (notificationType === 'DEPOSIT_SUCCESS') {
          const depositEvent: DepositSuccessEvent = {
            depositId:
              typeof data?.depositId === 'string' ? data.depositId : undefined,
            // The wallet API serialises minor units as strings; accept either.
            amount: toAmount(data?.amount),
          }
          depositListeners.current.forEach((listener) => {
            try {
              listener(depositEvent)
            } catch (error) {
              console.error('Deposit listener failed', error)
            }
          })
        }

        if (notificationType === 'DEPOSIT_FAILED') {
          const failedEvent: DepositFailedEvent = {
            depositId:
              typeof data?.depositId === 'string' ? data.depositId : undefined,
            reason:
              typeof data?.reason === 'string'
                ? data.reason
                : typeof data?.failureReason === 'string'
                  ? data.failureReason
                  : null,
          }
          depositFailedListeners.current.forEach((listener) => {
            try {
              listener(failedEvent)
            } catch (error) {
              console.error('Deposit failed listener failed', error)
            }
          })
        }

        const isBadBonusEvent =
          notificationType === 'BONUS_UPDATE' &&
          typeof data?.event === 'string' &&
          BONUS_BAD_EVENTS.includes(data.event)
        // A fresh grant is announced by the "bonus added" banner instead.
        const isBonusGrant =
          notificationType === 'BONUS_UPDATE' && data?.event === 'GRANTED'

        if (title && !isBonusGrant) {
          if (FAILURE_TYPES.includes(notificationType) || isBadBonusEvent) {
            showWarningToast(title)
          } else {
            showSuccessToast(title)
          }
        }
      })

      // Live crypto deposit progress (seen on-chain → confirmed). Display only:
      // the credit itself arrives as a DEPOSIT_SUCCESS notification.
      source.addEventListener('deposit_status', (event) => {
        let payload: DepositStatusEvent
        try {
          payload = JSON.parse((event as MessageEvent).data)
        } catch (error) {
          console.error('Malformed `deposit_status` payload', error)
          return
        }
        depositStatusListeners.current.forEach((listener) => {
          try {
            listener(payload)
          } catch (error) {
            console.error('Deposit status listener failed', error)
          }
        })
      })

      // Live chat. The badge is kept in the summary cache; the open chat panel
      // listens for the rest (message bodies, typing, status).
      const onSupport = (event: Event) => {
        let payload: SupportStreamEvent
        try {
          payload = JSON.parse((event as MessageEvent).data)
        } catch (error) {
          console.error('Malformed support payload', error)
          return
        }
        if (payload.type === 'support_message') {
          queryClient.setQueryData<ChatSummary>(CHAT_SUMMARY_KEY, (previous) =>
            previous ? { ...previous, unread: payload.unread } : previous,
          )
          queryClient.invalidateQueries({ queryKey: CHAT_SUMMARY_KEY })
          queryClient.invalidateQueries({ queryKey: CHAT_CONVERSATIONS_KEY })
        } else if (payload.type === 'support_conversation') {
          queryClient.invalidateQueries({ queryKey: CHAT_SUMMARY_KEY })
          queryClient.invalidateQueries({ queryKey: CHAT_CONVERSATIONS_KEY })
        }
        supportListeners.current.forEach((listener) => {
          try {
            listener(payload)
          } catch (error) {
            console.error('Support listener failed', error)
          }
        })
      }
      source.addEventListener('support_message', onSupport)
      source.addEventListener('support_typing', onSupport)
      source.addEventListener('support_conversation', onSupport)

      source.onerror = () => {
        if (cancelled) return
        setConnected(false)
        // Only a connection that actually held counts as recovery. A server
        // that accepts then drops immediately must still back off, rather than
        // being retried once a second forever.
        if (openedAt && Date.now() - openedAt > STABLE_CONNECTION_MS) {
          attempt = 0
        }
        openedAt = 0
        // Reconnect by hand instead of letting EventSource retry: its retry
        // reuses the original URL, which would pin a rotated-out token.
        source?.close()
        source = null
        scheduleReconnect()
      }
    }

    connect()

    return () => {
      cancelled = true
      if (reconnectTimer) clearTimeout(reconnectTimer)
      source?.close()
      setConnected(false)
    }
  }, [hasSession, queryClient])

  const value = useMemo(
    () => ({
      connected,
      subscribeToDepositSuccess,
      subscribeToDepositFailed,
      subscribeToDepositStatus,
      subscribeToSupport,
    }),
    [
      connected,
      subscribeToDepositSuccess,
      subscribeToDepositFailed,
      subscribeToDepositStatus,
      subscribeToSupport,
    ],
  )

  return (
    <NotificationStreamContext.Provider value={value}>
      {children}
    </NotificationStreamContext.Provider>
  )
}
