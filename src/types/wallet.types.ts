export interface WalletBalance {
  currency: string
  trading: string
  winnings: string
  pendingWithdrawal: string
  pendingDeposit: string
  /** Cash the player can bet with: `trading` + `winnings`. Not all of it can
   *  be withdrawn — see `withdrawable`. */
  total: string
  /** Cash that can be withdrawn (= `winnings`). Deposited money in `trading`
   *  has to be bet first. A withdrawal's fee is taken from this on top of the
   *  amount requested. */
  withdrawable?: string
  /** Kobo: the part of `withdrawable` won on House bets. Withdrawn free. */
  withdrawableHouse?: string
  /** Kobo: the part of `withdrawable` won on matched Exchange bets. The
   *  withdrawal fee applies only to this part (House is used first). */
  withdrawableExchange?: string
  /** Kobo: the most this user can ask to withdraw right now, after the fee
   *  and the per-withdrawal maximum. `"0"` when they
   *  can't reach the minimum. Use it for "Max", not `withdrawable`. */
  maxWithdrawal?: string
  /** Bonus credit (kobo). Never part of `total` and never withdrawable. */
  bonus?: string
  /** Locked bonus winnings (kobo). Never part of `total`. */
  bonusLocked?: string
}
export type TransactionType =
  | 'DEPOSIT'
  | 'WITHDRAWAL'
  | 'CONVERSION'
  | 'BET_PLACED'
  | 'BET_REFUND'
  | 'WINNINGS_PAYOUT'
  | 'CASH_OUT'
  | 'TRANSFER'
  | 'FEE'
  | 'BONUS'
  | 'ADJUSTMENT'
  | 'REVERSAL'

export type TransactionStatus =
  | 'PENDING'
  | 'PROCESSING'
  | 'COMPLETED'
  | 'FAILED'
  | 'CANCELED'
/** One statutory charge on a withdrawal. `rate` is in basis points (500 = 5%). */
export interface WithdrawalDeduction {
  label: string
  rate: number
  /** Kobo. */
  amount: string
}

/**
 * Statutory charges (NRC, State Regulator, SantiBet commission) on
 * withdrawals made while they applied. They were removed from withdrawals
 * (backend PR #427): new withdrawals never carry them, but history and detail
 * responses still do for older rows. Their presence is the only sign a charge
 * applied; never decide from a date or a setting.
 */
export interface WithdrawalBreakdown {
  deductions?: WithdrawalDeduction[]
  /** Kobo: the sum of `deductions`. */
  totalDeductions?: string
  /** Kobo: what reaches the bank. The amount requested when the charges are
   *  on top; the amount minus the charges when they're taken out. */
  netPayable?: string
  /** Sent with `deductions`. `true`: the charges come out of the amount.
   *  `false`: they're added on top of it. */
  deductionsIncluded?: boolean
  /** Kobo: everything that leaves the wallet (amount or net + charges + fee).
   *  Show this rather than adding the parts up. */
  totalDebit?: string
}

/** `POST /wallet/withdrawal-quote`: read-only preview of a withdrawal's cost.
 *  All kobo. No statutory charges: only the fee, on top of the amount. */
export interface WithdrawalChargesQuote {
  /** What the player asked for. */
  amount: string
  /** The withdrawal fee, on top of the amount. `"0"` when the amount fits
   *  inside House winnings: the fee applies only to the Exchange part. */
  fee: string
  /** How much of `totalDebit` comes from House winnings (used first). */
  fromHouseWinnings?: string
  /** How much of `totalDebit` comes from Exchange winnings (fee included). */
  fromExchangeWinnings?: string
  /** What reaches the bank or address. Equal to `amount`. */
  netPayable: string
  /** What leaves the wallet: `amount + fee`. */
  totalDebit: string
  /** The most this user can ask for right now. */
  maxAmount: string
}

export interface Transaction extends WithdrawalBreakdown {
  id: string
  type: TransactionType
  direction: string
  status: TransactionStatus
  bucket: string
  amount: string
  fee: string
  currency: string
  description: string
  createdAt: string
  completedAt: string | null
}

export interface TransactionResponse {
  data: Transaction[]
  nextCursor: string
}

export interface DepositRecord {
  id: string
  amount: string
  currency: string
  status: string
  provider: string
  providerRef: string
  failureReason: string | null
  createdAt: string
  completedAt: string | null
}

export interface DepositInstructions {
  kind: string
  bankName: string
  accountNumber: string
  accountName: string
  reference: string
  expiresAt: string
}

export interface StartDepositPayload {
  amount: string
  channel?: string
  /** The first-deposit bonus tickbox. Send it whenever the box was shown. */
  bonusOptIn?: boolean
}

export interface StartDepositResponse {
  deposit: DepositRecord
  /** Echo of the request's `bonusOptIn`. */
  bonusOptIn?: boolean | null
  /** Bank-transfer (virtual account) rail only; absent for hosted checkout. */
  instructions?: DepositInstructions
  /**
   * Hosted-checkout rail (channel: "kudipal") only: the full Kudipal payment
   * URL with `reference` + `amount` already appended by the backend. The
   * frontend just opens it — so the link lives server-side and can change
   * without a frontend deploy.
   */
  checkoutUrl?: string
}

export interface TransferRequest {
  amount: string
}

export interface TransferResponse {
  currency: string
  trading: string
  winnings: string
  pendingWithdrawal: string
  pendingDeposit: string
  total: string
}

export interface WithdrawalAccount {
  id: string
  accountNumber: string
  bankCode: string
  accountName: string
  label: string
  verified: boolean
  createdAt: string
}

export interface WithdrawalAccountsListResponse {
  data: WithdrawalAccount[]
}

export interface WithdrawalRecord extends WithdrawalBreakdown {
  id: string
  amount: string
  fee: string
  currency: string
  status: string
  reviewStatus: string
  destination: string
  failureReason: string | null
  createdAt: string
  dispatchedAt: string | null
  completedAt: string | null
  codeRequired: boolean
  /** Kobo: how much of `totalDebit` came from Exchange winnings. `"0"` on
   *  withdrawals made before the House/Exchange split. */
  fromExchangeWinnings?: string
}

export interface RequestWithdrawalRequest {
  amount: string
  paymentMethodId: string
}

export interface CryptoAddressResponse {
  /** READY → address is usable; GENERATING → still provisioning, keep polling. */
  status?: 'READY' | 'GENERATING'
  address: string
  currency: string
  network: string
  destinationTag: string | null
}

export type CryptoNetworkId = 'trc20' | 'erc20' | 'bep20'

export interface CryptoNetworkInfo {
  currency: 'USDC' | 'USDT'
  networks: CryptoNetworkId[]
  defaultNetwork: CryptoNetworkId
}

export interface CryptoNetworksResponse {
  data: CryptoNetworkInfo[]
}

export interface CryptoWithdrawalAccount {
  address: string
  network: string
  currency: string
  label: string
}

export interface CrytpoAddress {
  id: string;
  address: string;
  network: string;
  currency: string;
  label: string;
  verified: boolean;
  createdAt: string; 
}
export interface CryptoWalletResponse {
  data: CrytpoAddress[];
}

