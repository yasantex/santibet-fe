export type NotificationType =
  | 'ACCOUNT_VERIFICATION'
  | 'KYC_UPDATE'
  | 'DEPOSIT_SUCCESS'
  | 'DEPOSIT_FAILED'
  | 'WITHDRAWAL_REQUESTED'
  | 'WITHDRAWAL_APPROVED'
  | 'WITHDRAWAL_FAILED'
  | 'WITHDRAWAL_COMPLETED'
  | 'BET_ACCEPTED'
  | 'CASH_OUT_COMPLETED'
  | 'MARKET_RESOLVED'
  | 'WINNINGS_CREDITED'
  | 'SECURITY_ALERT'
  /** A live-chat reply the player had not seen after a couple of minutes. `data.conversationId` opens it. */
  | 'SUPPORT_REPLY'
  /** Bonus granted / activated / won / completed / ended — see `data.event`. */
  | 'BONUS_UPDATE'

/**
 * `data.receipt` on a receipt notification, sent the moment a bet, combo,
 * Exchange match or Cash Out is accepted (type BET_ACCEPTED or
 * CASH_OUT_COMPLETED). The title and body are ready to show as they are;
 * a pool bet's body already says its payout is an estimate.
 */
export type NotificationReceipt = 'BET' | 'COMBO' | 'EXCHANGE_BUY' | 'EXCHANGE_SELL' | 'CASH_OUT'

export interface AppNotification {
  id: string
  type: NotificationType
  title: string
  /** Written when the event happened; not rebuilt from `type` at read time. */
  body: string | null
  data: Record<string, unknown> | null
  /** null while unread. */
  readAt: string | null
  createdAt: string
}

export interface NotificationResponse {
  data: AppNotification[]
  nextCursor: string | null
}
