/**
 * Query keys shared between the data-layer hooks and the notification stream.
 *
 * The stream pushes events that invalidate caches owned by other modules, so
 * the keys live here rather than in one of them — importing across data-layer
 * modules would otherwise make `notifications` and `notificationStream`
 * circular.
 */
export const NOTIFICATIONS_KEY = ['notifications']
export const UNREAD_COUNT_KEY = ['/notifications/unread-count', {}]

export const WALLET_BALANCE_KEY = ['/wallet', {}]
export const WALLET_TRANSACTIONS_KEY = ['wallet-transactions']
export const DEPOSITS_KEY = ['/wallet/deposits']

export const BETS_KEY = ['bets']
export const BET_POSITIONS_KEY = ['bet-positions']
export const BET_PORTFOLIO_KEY = ['bet-portfolio']

// A sports Exchange order is in both order lists, so a change to one
// refreshes the other.
export const EXCHANGE_ORDERS_KEY = ['exchange-orders']
export const EXCHANGE_POSITIONS_KEY = ['exchange-positions']
export const SPORTS_EXCHANGE_ORDERS_KEY = ['sports-exchange-orders']

export const BONUS_KEY = ['bonuses']
export const CURRENT_BONUS_KEY = ['bonuses', 'current']
export const BONUS_OFFER_KEY = ['bonuses', 'offer']
export const BONUS_AWARDS_KEY = ['bonuses', 'awards']
