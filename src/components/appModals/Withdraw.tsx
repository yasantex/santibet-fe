import { useRef, useState } from 'react'
import ModalComponent, { type ModalProps } from '../globals/ModalComponent'
import { HugeiconsIcon } from '@hugeicons/react'
import { CheckmarkCircle02Icon } from '@hugeicons/core-free-icons'
import { Button } from '../globals/Button'
import { FormInput } from '../globals/FormInput'
import { useSantiBetMutation, useSantiBetQuery } from '../../data_layer/utils'
import type {
  CryptoWalletResponse,
  WalletBalance,
  WithdrawalAccountsListResponse,
  WithdrawalRecord,
} from '../../types/wallet.types'
import type { BaseApiResponse } from '../../types/types'
import { isAxiosError } from 'axios'
import { showWarningToast } from '../../utils/toastUtils'
import { useQueryClient } from '@tanstack/react-query'
import { useDebounce } from 'use-debounce'
import { useWithdrawalQuote } from '../../data_layer/wallet'
import ConfirmWithdrawal from './ConfirmWithdrawal'
import { useNavigate } from 'react-router'
import { KYC_PATH } from '../../utils/authRedirect'
import { randomId } from '../../utils/deviceFingerprint'
import useVerificationStatus, {
  KYC_WITHDRAWAL_THRESHOLD,
  VERIFICATION_ITEMS,
  type VerificationItem,
} from '../../hooks/useVerificationStatus'
import {
  formatCurrency,
  toMajorUnits,
  toMinorUnits,
  withdrawableBalance,
} from '../../utils/functions'

type WithdrawalQuoteResponse = BaseApiResponse & {
  fromAmountNgn: string
  currency: string
  network: string
  estimatedReceive: string
  rate: string
  expiresAt: string
}

type WithdrawStep = 'form' | 'quote'

// The minimum withdrawal is a backend setting an operator can change, and the
// API only reveals it by rejecting an amount (AMOUNT_BELOW_MINIMUM with
// `minimum`, kobo). The form keeps no minimum of its own: the debounced quote
// applies the server's, and its rejection is shown under the amount.
const belowMinimum = (error: unknown): string | null => {
  if (!isAxiosError(error)) return null
  const data = error.response?.data
  return data?.code === 'AMOUNT_BELOW_MINIMUM' && data?.minimum != null
    ? String(data.minimum)
    : null
}

const Withdraw = ({
  open,
  handleClose,
  wallet,
}: ModalProps & { wallet: WalletBalance }) => {
  const [selectedAccountId, setSelectedAccountId] = useState('')
  const [amount, setAmount] = useState('')
  const [amountError, setAmountError] = useState('')
  // From a 403 VERIFICATION_REQUIRED: what the server says is missing.
  // Overrides the client's check until the amount changes.
  const [serverCheck, setServerCheck] = useState<VerificationItem[] | null>(
    null,
  )
  const [threshold, setThreshold] = useState(KYC_WITHDRAWAL_THRESHOLD)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [withdrawalId, setWithdrawalId] = useState('')
  const [step, setStep] = useState<WithdrawStep>('form')
  const [quote, setQuote] = useState<WithdrawalQuoteResponse | null>(null)
  const [pendingWithdrawal, setPendingWithdrawal] = useState<{
    amount: string
    paymentMethodId: string
  } | null>(null)
  const queryClient = useQueryClient()

  const { data: accountsData } =
    useSantiBetQuery<WithdrawalAccountsListResponse>({
      path: '/wallet/withdrawal-accounts',
      queryKey: ['withdrawal-accounts'],
      enabled: open,
    })
  const { data: cryptoData } = useSantiBetQuery<CryptoWalletResponse>({
    path: '/wallet/crypto/accounts',
    queryKey: ['crypto-withdrawal-accounts'],
    enabled: open,
  })
  const bankAccounts = accountsData?.data ?? []
  const cryptoAccounts = cryptoData?.data ?? []

  const withdrawalAccounts = [
    ...bankAccounts.map((account) => ({
      ...account,
      type: 'bank' as const,
    })),
    ...cryptoAccounts.map((account) => ({
      ...account,
      type: 'crypto' as const,
    })),
  ]

  const hasWithdrawalAccount = withdrawalAccounts.length > 0
  const selectedAccount = withdrawalAccounts.find(
    (account) => account.id === selectedAccountId,
  )
  const isCryptoSelected = selectedAccount?.type === 'crypto'

  // Fresh form each time the modal opens, and again once the saved accounts
  // load (to preselect the first). Done during render rather than in an effect
  // (react.dev/learn/you-might-not-need-an-effect) so the reset lands before
  // the opened modal first paints.
  const [prevOpen, setPrevOpen] = useState(false)
  const [prevAccountsData, setPrevAccountsData] = useState(accountsData)
  if (open !== prevOpen || accountsData !== prevAccountsData) {
    setPrevOpen(open)
    setPrevAccountsData(accountsData)
    if (open) {
      setAmount('')
      setAmountError('')
      setServerCheck(null)
      setConfirmOpen(false)
      setWithdrawalId('')
      setStep('form')
      setQuote(null)
      setPendingWithdrawal(null)
      setSelectedAccountId(bankAccounts[0]?.id ?? cryptoAccounts[0]?.id ?? '')
    }
  }

  const navigate = useNavigate()

  const minimumMessage = (minimumKobo: string) =>
    `Minimum withdrawal is ${formatCurrency(toMajorUnits(minimumKobo), wallet?.currency)}`

  // No verification below the threshold (₦500,000 unless the server says
  // otherwise); at or above it, phone, email and ID (KYC). The server
  // enforces this too; checking here saves the player a failed request.
  const verification = useVerificationStatus(open)
  const thresholdText = formatCurrency(threshold, wallet?.currency)
  const numericAmount = Number(amount)
  const missing = serverCheck
    ? serverCheck
    : Number.isNaN(numericAmount)
      ? []
      : verification.missingFor(numericAmount, threshold)
  const needsVerification = missing.length > 0
  // "phone number, email and ID"
  const missingText =
    missing.length > 1
      ? `${missing.slice(0, -1).map((m) => m.label).join(', ')} and ${missing[missing.length - 1].label}`
      : (missing[0]?.label ?? '')
  const goVerify = (to: string) => {
    handleClose()
    navigate(to)
  }

  // 403 VERIFICATION_REQUIRED: `missing` lists what's still needed (EMAIL /
  // PHONE / KYC) and `threshold` is in kobo. Shown under the amount.
  const showVerificationRequired = (errorData: {
    missing?: string[]
    threshold?: string | number
  }) => {
    const serverThreshold = toMajorUnits(errorData.threshold ?? 0)
    if (serverThreshold > 0) setThreshold(serverThreshold)
    setServerCheck(
      (errorData.missing ?? [])
        .map((code) => VERIFICATION_ITEMS[code])
        .filter(Boolean),
    )
    setStep('form')
    setQuote(null)
    setPendingWithdrawal(null)
  }

  // One id per withdrawal asked for: a retry of the same request (double tap,
  // timeout) sends the same id, so the server makes it once.
  const pendingRequest = useRef<{ key: string; id: string } | null>(null)

  const { mutateAsync: postWithdrawal, isPending } = useSantiBetMutation<
    WithdrawalRecord,
    { amount: string; paymentMethodId: string; clientRequestId: string }
  >({
    path: '/wallet/withdrawals',
    mutationOptions: {
      onSuccess: (data) => {
        pendingRequest.current = null
        queryClient.invalidateQueries({ queryKey: ['/wallet', {}] })
        queryClient.invalidateQueries({ queryKey: ['wallet-transactions'] })
        setWithdrawalId(data.id)
        setStep('form')
        setQuote(null)
        setPendingWithdrawal(null)
        if (data.codeRequired) {
          setConfirmOpen(true)
          return
        }
        handleClose()
      },
      onError: (error) => {
        // The server answered, so a fixed-up retry is a new request. With no
        // answer (timeout, network) it may have gone through: keep the id.
        if (isAxiosError(error) && error.response) pendingRequest.current = null
        if (isAxiosError(error)) {
          const errorData = error.response?.data
          if (errorData?.code === 'VERIFICATION_REQUIRED') {
            showVerificationRequired(errorData)
            return
          }
          // The balance can't cover amount + fee: back to the
          // amount, with the server's own figures.
          if (errorData?.code === 'EXCEEDS_WINNINGS_BALANCE') {
            const requested = toMajorUnits(errorData.requested ?? 0)
            const available = toMajorUnits(errorData.available ?? 0)
            handleBackToForm()
            setAmountError(
              requested > available
                ? `You need ${formatCurrency(requested - available)} more to withdraw this amount, including the fee. Withdrawable: ${formatCurrency(available)}.`
                : 'Amount exceeds your withdrawable balance',
            )
            return
          }
          const minimum = belowMinimum(error)
          if (minimum) {
            handleBackToForm()
            setAmountError(minimumMessage(minimum))
          }
          showWarningToast(errorData?.message)
        } else {
          showWarningToast(error.message)
        }
      },
    },
  })

  const requestWithdrawal = (payload: { amount: string; paymentMethodId: string }) => {
    const key = JSON.stringify(payload)
    if (pendingRequest.current?.key !== key) {
      pendingRequest.current = { key, id: randomId() }
    }
    return postWithdrawal({ ...payload, clientRequestId: pendingRequest.current.id })
  }

  const { mutateAsync: getQuote, isPending: isQuoting } = useSantiBetMutation<
    WithdrawalQuoteResponse,
    { amount: string; paymentMethodId: string }
  >({
    path: '/wallet/crypto/withdrawal-quote',
    mutationOptions: {
      onSuccess: (data) => {
        setQuote(data)
        setStep('quote')
      },
      onError: (error) => {
        if (isAxiosError(error)) {
          const errorData = error.response?.data
          if (errorData?.code === 'VERIFICATION_REQUIRED') {
            showVerificationRequired(errorData)
            return
          }
          const minimum = belowMinimum(error)
          if (minimum) {
            handleBackToForm()
            setAmountError(minimumMessage(minimum))
          }
          showWarningToast(errorData?.message)
        } else {
          showWarningToast(error.message)
        }
      },
    },
  })

  // Only winnings can be withdrawn; deposits have to be bet first.
  const winningBalance = withdrawableBalance(wallet)
  // Its House part is withdrawn free; the fee applies only to the Exchange part.
  const houseWinnings = toMajorUnits(wallet?.withdrawableHouse ?? 0)
  const exchangeWinnings = toMajorUnits(wallet?.withdrawableExchange ?? 0)

  // The fee, the total debit and the server's minimum for the amount typed.
  // Debounced: the quote endpoint is rate-limited. Withdrawals carry no
  // statutory charges: betting charges come off winnings on the bet slip.
  const [debouncedAmount] = useDebounce(amount, 500)
  const debouncedNumeric = Number(debouncedAmount)
  const chargesKobo =
    open && debouncedNumeric > 0
      ? String(toMinorUnits(debouncedNumeric))
      : null
  const { data: chargesQuote, error: chargesError } =
    useWithdrawalQuote(chargesKobo)
  // The quote turned this amount down as below the minimum (kobo).
  const quoteMinimum =
    amount === debouncedAmount ? belowMinimum(chargesError) : null
  // The hook keeps the last quote while the next loads: only trust one for
  // the amount on screen.
  const quoteForAmount =
    chargesQuote &&
    amount === debouncedAmount &&
    chargesQuote.amount === chargesKobo
      ? chargesQuote
      : null
  // The withdrawal fee, on top of the amount.
  const quotedFee = toMajorUnits(quoteForAmount?.fee ?? 0)
  // Everything that leaves the wallet (amount + fee), from the server.
  const quotedDebit =
    quoteForAmount?.totalDebit != null
      ? toMajorUnits(quoteForAmount.totalDebit)
      : null

  // The most this user can ask for right now, net of the fee and the
  // per-withdrawal maximum (the quote's figure is the fresher one).
  // Not `withdrawable`: asking for all of that fails once the fee is added.
  const maxWithdrawalMinor =
    quoteForAmount?.maxAmount ?? wallet?.maxWithdrawal ?? null
  const maxWithdrawal =
    maxWithdrawalMinor != null ? toMajorUnits(maxWithdrawalMinor) : null

  const validateAmount = () => {
    const numeric = Number(amount)
    if (!amount || Number.isNaN(numeric) || numeric <= 0) {
      setAmountError('Enter a valid amount')
      return null
    }
    if (quoteMinimum) {
      setAmountError(minimumMessage(quoteMinimum))
      return null
    }
    if (numeric > winningBalance) {
      setAmountError('Amount exceeds your withdrawable balance')
      return null
    }
    if (maxWithdrawal != null && numeric > maxWithdrawal) {
      setAmountError(
        maxWithdrawal > 0
          ? `The most you can withdraw right now is ${formatCurrency(maxWithdrawal, wallet?.currency)}, after the fee.`
          : 'Your withdrawable balance is below the minimum withdrawal once the fee is added.',
      )
      return null
    }
    // The fee comes out of the same balance. The server still has the final
    // say (EXCEEDS_WINNINGS_BALANCE), e.g. if the quote is stale.
    const debit = quotedDebit ?? numeric + quotedFee
    if (debit > winningBalance) {
      setAmountError(
        `You need ${formatCurrency(debit - winningBalance)} more to withdraw this amount, including the fee. Withdrawable: ${formatCurrency(winningBalance)}.`,
      )
      return null
    }
    // Explained (with a link to verify) under the amount field.
    if (missing.length > 0) return null
    if (!selectedAccountId) {
      setAmountError('Select an account')
      return null
    }
    setAmountError('')
    return numeric
  }

  const handleSubmit = async () => {
    const numeric = validateAmount()
    if (numeric === null) return

    const payload = {
      amount: String(toMinorUnits(numeric)),
      paymentMethodId: selectedAccountId,
    }

    try {
      if (isCryptoSelected) {
        setPendingWithdrawal(payload)
        await getQuote(payload)
      } else {
        await requestWithdrawal(payload)
      }
    } catch (error) {
      console.error(error)
    }
  }

  const handleConfirmQuote = async () => {
    if (!pendingWithdrawal) return
    try {
      await requestWithdrawal(pendingWithdrawal)
    } catch (error) {
      console.error(error)
    }
  }

  const handleBackToForm = () => {
    setStep('form')
    setQuote(null)
    setPendingWithdrawal(null)
  }

  const handleDone = () => {
    handleClose()
    setConfirmOpen(false)
  }

  return (
    <>
      <ModalComponent
        open={open}
        handleClose={handleDone}
        title={step === 'quote' ? 'Confirm Withdrawal Quote' : 'Withdraw Funds'}
        className='max-w-125! w-[90%]!'
      >
        {verification.loading ? (
          <div className='flex justify-center py-8'>
            <span className='h-6 w-6 animate-spin rounded-full border-2 border-brand-green border-t-transparent' />
          </div>
        ) : !hasWithdrawalAccount ? (
          <div className='flex flex-col items-center gap-3 py-4'>
            <p className='text-sm text-left text-neutral-10'>
              You need a withdrawal account before you can withdraw. Add one
              from your Wallet page, then come back here.
            </p>
            <Button
              type='button'
              text='Got it'
              variation='plain'
              size='large'
              className='w-full'
              onClick={handleDone}
            />
          </div>
        ) : step === 'quote' && quote ? (
          <div className='flex flex-col gap-4'>
            <div className='flex flex-col gap-3 rounded-lg border border-border p-4'>
              <div className='flex justify-between gap-4 text-sm font-medium text-black'>
                <p>You send</p>
                <span>
                  {formatCurrency(
                    toMajorUnits(quote.fromAmountNgn),
                    wallet?.currency,
                  )}
                </span>
              </div>
              <div className='flex justify-between gap-4 text-sm font-medium text-black'>
                <p>You receive (est.)</p>
                <span>
                  {quote.estimatedReceive} {quote.currency}
                </span>
              </div>
              <div className='flex justify-between gap-4 text-sm font-medium text-black'>
                <p>Network</p>
                <span>{quote.network}</span>
              </div>
              <div className='flex justify-between gap-4 text-sm font-medium text-black'>
                <p>Rate</p>
                <span>{quote.rate}</span>
              </div>
              <div className='flex justify-between gap-4 text-sm font-medium text-black'>
                <p>Quote expires</p>
                <span>{new Date(quote.expiresAt).toLocaleTimeString()}</span>
              </div>
            </div>

            <p className='text-xs text-neutral-10'>
              The on-chain network fee is deducted separately when the
              withdrawal is sent.
            </p>

            <div className='flex gap-2.5'>
              <Button
                type='button'
                text='Back'
                variation='plain'
                size='large'
                className='w-full'
                onClick={handleBackToForm}
                disabled={isPending}
              />
              <Button
                type='button'
                text='Confirm withdrawal'
                variation='primary'
                size='large'
                className='w-full'
                loading={isPending}
                disabled={isPending}
                onClick={handleConfirmQuote}
              />
            </div>
          </div>
        ) : (
          <div className='flex flex-col gap-4'>
            <div className='flex flex-col gap-1'>
              <p className='text-sm font-semibold text-neutral-10'>
                Withdrawable:{' '}
                <span className='text-black'>
                  {formatCurrency(winningBalance, wallet?.currency)}
                </span>
                {maxWithdrawal != null && maxWithdrawal > 0 && (
                  <button
                    type='button'
                    onClick={() => {
                      setAmount(String(maxWithdrawal))
                      setAmountError('')
                      setServerCheck(null)
                    }}
                    className='ml-2 cursor-pointer rounded-full border border-border px-2 py-0.5 text-xs font-semibold text-black hover:border-success'
                  >
                    Max {formatCurrency(maxWithdrawal, wallet?.currency)}
                  </button>
                )}
              </p>
              {exchangeWinnings > 0 && (
                <p className='text-xs font-medium text-black'>
                  {formatCurrency(houseWinnings, wallet?.currency)} free to
                  withdraw ·{' '}
                  {formatCurrency(exchangeWinnings, wallet?.currency)} from
                  Exchange (fee applies)
                </p>
              )}
              <p className='text-xs text-neutral-10'>
                Only winnings can be withdrawn. Deposits have to be bet first.
                House winnings are withdrawn free and are used first. The
                withdrawal fee applies only to Exchange winnings, on top of the
                amount you request.
              </p>
            </div>
            <div className='flex flex-col gap-1.5'>
              <span className='text-xs font-medium text-neutral-10'>
                Withdraw to
              </span>
              <div className='flex flex-col gap-2 max-h-40 overflow-y-auto'>
                {withdrawalAccounts.map((account) => (
                  <button
                    key={`${account.type}-${account.id}`}
                    type='button'
                    onClick={() => setSelectedAccountId(account.id)}
                    className={`flex items-center justify-between gap-3 rounded-lg border p-3 text-left transition-colors ${
                      selectedAccountId === account.id
                        ? 'border-success'
                        : 'border-border'
                    }`}
                  >
                    <div className='flex flex-col gap-2.5 min-w-0'>
                      <span className='text-sm font-semibold text-black truncate'>
                        {account.type === 'bank'
                          ? account.label
                          : account.label ||
                            `${account.currency} · ${account.network}`}
                      </span>

                      <span className='text-xs text-neutral-10 font-medium truncate'>
                        {account.type === 'bank'
                          ? `${account.accountName} · ${account.accountNumber}`
                          : `${account.currency} (${account.network}) · ${account.address}`}
                      </span>
                    </div>

                    {selectedAccountId === account.id && (
                      <HugeiconsIcon
                        icon={CheckmarkCircle02Icon}
                        size={18}
                        className='shrink-0 text-success'
                      />
                    )}
                  </button>
                ))}
              </div>
            </div>

            <FormInput
              type='text'
              name='amount'
              value={amount}
              hasTitle
              title='Amount'
              placeholder='Enter amount'
              onChange={(e) => {
                const val = e.target.value.replace(/[^\d.]/g, '')
                setAmount(val)
                if (amountError) setAmountError('')
                setServerCheck(null)
              }}
              onBlur={() => {}}
              errors={
                amountError || (quoteMinimum ? minimumMessage(quoteMinimum) : '')
              }
            />
            {needsVerification && !amountError && (
              <div className='-mt-2 flex flex-col gap-1.5 rounded-lg bg-warning/10 px-3 py-2.5 text-xs text-black'>
                <span className='font-semibold'>
                  Verify your {missingText} to withdraw {thresholdText} or more
                </span>
                <span className='flex flex-wrap gap-x-3 gap-y-1'>
                  {/* Phone and email share one page: one link for both. */}
                  {missing
                    .filter(
                      (m, i) => missing.findIndex((x) => x.to === m.to) === i,
                    )
                    .map((m) => (
                      <button
                        key={m.to}
                        type='button'
                        onClick={() => goVerify(m.to)}
                        className='cursor-pointer font-semibold text-black underline underline-offset-2'
                      >
                        {m.to === KYC_PATH
                          ? 'Verify ID'
                          : `Verify ${missing
                              .filter((x) => x.to === m.to)
                              .map((x) => x.label)
                              .join(' & ')}`}
                      </button>
                    ))}
                </span>
              </div>
            )}
            {quoteForAmount && !amountError && (
              // What they receive, the fee and what leaves the wallet.
              <div className='-mt-1 flex flex-col gap-2 rounded-lg border border-border p-3 text-sm'>
                <div className='flex justify-between gap-4 font-medium text-neutral-10'>
                  <p>You'll receive</p>
                  <span className='text-black'>
                    {formatCurrency(
                      toMajorUnits(quoteForAmount.netPayable),
                      wallet?.currency,
                    )}
                  </span>
                </div>
                {quotedFee > 0 && (
                  <div className='flex justify-between gap-4 font-medium text-neutral-10'>
                    <p>Withdrawal fee</p>
                    <span className='text-black'>
                      {formatCurrency(quotedFee, wallet?.currency)}
                    </span>
                  </div>
                )}
                <div className='flex justify-between gap-4 font-semibold text-black'>
                  <p>Total from your wallet</p>
                  <span>
                    {formatCurrency(quotedDebit ?? 0, wallet?.currency)}
                  </span>
                </div>
                {/* Why there is, or isn't, a fee: it applies only to the part
                    paid from Exchange winnings (House is used first). */}
                {quotedFee > 0 ? (
                  <p className='text-xs text-neutral-10'>
                    {formatCurrency(quotedFee, wallet?.currency)} fee:{' '}
                    {formatCurrency(
                      toMajorUnits(quoteForAmount.fromExchangeWinnings ?? 0),
                      wallet?.currency,
                    )}{' '}
                    of this comes from Exchange winnings.
                  </p>
                ) : (
                  exchangeWinnings > 0 && (
                    <p className='text-xs text-success'>
                      Free: paid from your House winnings.
                    </p>
                  )
                )}
              </div>
            )}
            {Number(wallet?.bonus ?? 0) + Number(wallet?.bonusLocked ?? 0) > 0 && (
              <p className='-mt-2 text-xs text-neutral-10'>
                Bonus credit and locked winnings can’t be withdrawn. They turn
                into cash once your bonus terms are met.
              </p>
            )}

            <Button
              type='button'
              text={isCryptoSelected ? 'Get quote' : 'Request withdrawal'}
              variation='primary'
              size='large'
              className='w-full'
              loading={isCryptoSelected ? isQuoting : isPending}
              disabled={
                needsVerification || (isCryptoSelected ? isQuoting : isPending)
              }
              onClick={handleSubmit}
            />
          </div>
        )}
      </ModalComponent>

      <ConfirmWithdrawal
        open={confirmOpen}
        handleClose={handleDone}
        id={withdrawalId}
      />
    </>
  )
}

export default Withdraw