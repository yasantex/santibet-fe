import { useEffect, useState } from 'react'
import {
  accountRefusalText,
  depositRoomMinor,
  withNairaAmounts,
} from '../../utils/accountRefusal'
import { QRCodeSVG } from 'qrcode.react'
import ModalComponent, { type ModalProps } from '../globals/ModalComponent'
import { HugeiconsIcon } from '@hugeicons/react'
import {
  CheckmarkCircle02Icon,
  AlertCircleIcon,
  CreditCardIcon,
  BitcoinIcon,
  BankIcon,
  ArrowRight01Icon,
  GiftIcon,
} from '@hugeicons/core-free-icons'
import { Button } from '../globals/Button'
import { FormInput } from '../globals/FormInput'
import {
  apiClient,
  useSantiBetMutation,
  useSantiBetQuery,
} from '../../data_layer/utils'
import {
  useNotificationStream,
  type DepositStatusEvent,
} from '../../data_layer/notificationStreamContext'
import {
  WALLET_BALANCE_KEY,
  WALLET_TRANSACTIONS_KEY,
} from '../../data_layer/queryKeys'
import type {
  StartDepositResponse,
  DepositRecord,
  CryptoAddressResponse,
  CryptoNetworksResponse,
  CryptoNetworkId,
  StartDepositPayload,
} from '../../types/wallet.types'
import { isAxiosError } from 'axios'
import { showWarningToast } from '../../utils/toastUtils'
import { useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router'
import {
  formatCurrency,
  formatDate,
  toMajorUnits,
  toMinorUnits,
} from '../../utils/functions'
import { CopyButton } from '../globals/CopyButton'
import type { UserData } from '../../types/types'
import DepositBonusOffer from '../bonus/DepositBonusOffer'
import { invalidateBonuses, useBonusOffer } from '../../data_layer/bonuses'
import { formatKobo, koboToNumber } from '../../utils/bonus'

type DepositStep =
  | 'method'
  | 'amount'
  | 'instructions'
  | 'checkout-pending'
  | 'result'
  | 'crypto-currency'
  | 'crypto-network'
  | 'crypto-address'

type DepositMethod = 'bank' | 'crypto' | 'checkout'
type CryptoCurrency = 'USDC' | 'USDT'
type CryptoNetwork = CryptoNetworkId

// Display metadata; the actual selectable set per currency comes from the API
// (GET /api/wallet/crypto/networks).
const NETWORK_LABELS: Record<CryptoNetwork, { label: string; subtitle: string }> =
  {
    trc20: { label: 'Tron (TRC20)', subtitle: 'Low fees · fast' },
    erc20: { label: 'Ethereum (ERC20)', subtitle: 'Higher fees' },
    bep20: { label: 'BNB Smart Chain (BEP20)', subtitle: 'Low fees' },
  }

/**
 * How long to wait on the push alone before also polling. Covers the case
 * where the stream is up but its event never lands — or the provider's webhook
 * reached the backend before its own status said "paid". Short, because the
 * user is staring at this screen; verify is a cheap, rate-limited re-query.
 */
const POLL_FALLBACK_DELAY = 15 * 1000

/**
 * FALLBACK base Kudipal link. The backend normally returns the full checkout
 * URL as `checkoutUrl`; this is only used if that field is missing.
 */
const KUDIPAL_PAYMENT_LINK =
  import.meta.env.VITE_APP_KUDIPAL_PAYMENT_LINK ||
  'https://pay.kudipal.co/6aab00b80d7c110022360b2f'

/**
 * Fallback URL builder: the base link plus the deposit `reference` (so the
 * webhook can reconcile) and the `amount` to collect in Naira. Used only when
 * the backend response has no `checkoutUrl`.
 */
const buildKudipalCheckoutUrl = (reference: string, amountNaira: number) => {
  const url = new URL(KUDIPAL_PAYMENT_LINK)
  url.searchParams.set('reference', reference)
  url.searchParams.set('amount', String(amountNaira))
  return url.toString()
}

/**
 * Pull the reconciliation reference out of the deposit-create response. The
 * bank rail exposes it as `instructions.reference`; for the Kudipal channel the
 * backend may instead surface it on the deposit record — try both, then fall
 * back to the deposit id so the checkout still carries a stable handle.
 */
const extractDepositReference = (res: StartDepositResponse): string =>
  res.instructions?.reference ||
  res.deposit?.providerRef ||
  res.deposit?.id ||
  ''

const DEPOSIT_METHODS: {
  id: DepositMethod
  label: string
  subtitle: string
  icon: typeof CreditCardIcon
  available: boolean
}[] = [
  {
    id: 'crypto' as DepositMethod,
    label: 'Crypto',
    subtitle: 'Instant · No limit',
    icon: BitcoinIcon,
    available: true,
  },
  {
    id: 'bank' as DepositMethod,
    label: 'Bank Transfer',
    subtitle: 'Virtual account · Instant',
    icon: BankIcon,
    available: true,
  },
  {
    id: 'checkout' as DepositMethod,
    label: 'Card / Checkout',
    subtitle: 'Card, transfer & more · Instant',
    icon: CreditCardIcon,
    available: true,
  },
]

const Deposit = ({ open, handleClose }: ModalProps) => {
  const navigate = useNavigate()
  const [step, setStep] = useState<DepositStep>('method')
  const [method, setMethod] = useState<DepositMethod | null>(null)

  // Bank transfer state
  const [amount, setAmount] = useState('')
  const [amountError, setAmountError] = useState('')
  // 422 DEPOSIT_LIMIT: naira still allowed under the player's deposit limit.
  const [depositRoom, setDepositRoom] = useState<number | null>(null)
  const [startResponse, setStartResponse] =
    useState<StartDepositResponse | null>(null)
  // Kudipal hosted-checkout URL for the current deposit; kept so the pending
  // screen can re-open it if the payment tab was closed.
  const [checkoutUrl, setCheckoutUrl] = useState<string | null>(null)
  // How the deposit finished, whichever path got there first — the pushed
  // DEPOSIT_SUCCESS event or the polled verify call.
  const [settled, setSettled] = useState<{
    status: 'COMPLETED' | 'FAILED'
    reason?: string | null
  } | null>(null)

  // Crypto state
  const [cryptoCurrency, setCryptoCurrency] = useState<CryptoCurrency | null>(
    null,
  )
  const [cryptoNetwork, setCryptoNetwork] = useState<CryptoNetwork | null>(null)
  // Live on-chain progress for a crypto deposit, from the `deposit_status` push.
  const [cryptoProgress, setCryptoProgress] =
    useState<DepositStatusEvent | null>(null)

  // First-deposit bonus tickbox. `null` = untouched, so the offer's own
  // default (pre-ticked) applies.
  const { data: bonusOffer } = useBonusOffer(open)
  const [bonusOptIn, setBonusOptIn] = useState<boolean | null>(null)
  const optedIn = bonusOptIn ?? bonusOffer?.defaultChecked ?? true
  // What the result screen should say about the bonus, captured at submit.
  const [bonusExpected, setBonusExpected] = useState(false)

  const queryClient = useQueryClient()
  const {
    connected: streamConnected,
    subscribeToDepositSuccess,
    subscribeToDepositFailed,
    subscribeToDepositStatus,
  } = useNotificationStream()

  const resetAll = () => {
    setStep('method')
    setMethod(null)
    setAmount('')
    setAmountError('')
    setDepositRoom(null)
    setStartResponse(null)
    setCheckoutUrl(null)
    setSettled(null)
    setCryptoCurrency(null)
    setCryptoNetwork(null)
    setCryptoProgress(null)
    setBonusOptIn(null)
    setBonusExpected(false)
  }

  // Reset to a clean slate each time the modal transitions closed → open.
  // Done at render time (not in an effect) per react.dev/learn/you-might-not-
  // need-an-effect, so the fresh state is ready on the first opened render.
  const [wasOpen, setWasOpen] = useState(open)
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) resetAll()
  }

  // ---------- Bank transfer ----------

  const { mutateAsync: startDeposit, isPending: isStarting } =
    useSantiBetMutation<
      StartDepositResponse,
      StartDepositPayload
    >({
      path: '/wallet/deposits',
      mutationOptions: {
        // Success is handled in handleAmountSubmit so the bank and Kudipal
        // rails can branch on the awaited result.
        onError: (error) => {
          if (isAxiosError(error)) {
            const errorData = error.response?.data
            // Shown under the amount, with the amount still allowed.
            if (errorData?.code === 'DEPOSIT_LIMIT') return
            const message = errorData?.message
            showWarningToast(
              accountRefusalText(errorData, 'deposit') ??
                (typeof message === 'string' ? withNairaAmounts(message) : message),
            )
          } else {
            showWarningToast(error.message)
          }
        },
      },
    })

  const depositId = startResponse?.deposit.id ?? ''

  // Resolve the waiting screen from a deposit record, whichever call returned it.
  const settleFromRecord = (data: DepositRecord) => {
    if (data.status === 'PENDING') return
    if (data.status === 'COMPLETED') {
      queryClient.invalidateQueries({ queryKey: WALLET_BALANCE_KEY })
      queryClient.invalidateQueries({
        queryKey: WALLET_TRANSACTIONS_KEY,
      })
      // The deposit may have granted the deposit bonus or ended the
      // new-member one.
      invalidateBonuses(queryClient)
    }
    setSettled({
      status: data.status === 'COMPLETED' ? 'COMPLETED' : 'FAILED',
      reason: data.failureReason,
    })
    setStep('result')
  }

  const { mutateAsync: verifyDeposit } = useSantiBetMutation<
    DepositRecord,
    void
  >({
    path: `/wallet/deposits/${depositId}/verify`,
    mutationOptions: {
      onSuccess: settleFromRecord,
      // The fallback poll retries silently rather than toasting on every
      // transient hiccup. One error is meaningful: 409 DEPOSIT_NOT_PENDING
      // means another path (webhook or the backend sweep) already settled it
      // and the push was missed — read the record for its final state.
      onError: (error) => {
        if (
          isAxiosError(error) &&
          error.response?.status === 409 &&
          error.response.data?.code === 'DEPOSIT_NOT_PENDING' &&
          depositId
        ) {
          apiClient
            .get<DepositRecord>(`/wallet/deposits/${depositId}`)
            .then((res) => settleFromRecord(res.data))
            .catch(() => {})
        }
      },
    },
  })

  // Primary path: the backend pushes DEPOSIT_SUCCESS once the transfer is
  // credited, for both the bank and crypto rails. Crypto has no deposit id up
  // front, so on that screen any success belongs to the address on display.
  const isAwaitingPayment =
    step === 'instructions' ||
    step === 'crypto-address' ||
    step === 'checkout-pending'

  useEffect(() => {
    if (!isAwaitingPayment) return
    return subscribeToDepositSuccess((event) => {
      if (depositId && event.depositId && event.depositId !== depositId) return
      queryClient.invalidateQueries({ queryKey: WALLET_BALANCE_KEY })
      queryClient.invalidateQueries({ queryKey: WALLET_TRANSACTIONS_KEY })
      setSettled({ status: 'COMPLETED' })
      setStep('result')
    })
  }, [
    isAwaitingPayment,
    depositId,
    subscribeToDepositSuccess,
    queryClient,
  ])

  // Crypto progress: show "detected, confirming" as soon as the chain sees it,
  // so the user is not left staring at "waiting" through the confirmations.
  useEffect(() => {
    if (step !== 'crypto-address') return
    return subscribeToDepositStatus((event) => {
      if (
        cryptoCurrency &&
        event.currency &&
        event.currency.toUpperCase() !== cryptoCurrency.toUpperCase()
      )
        return
      setCryptoProgress(event)
      if (event.status === 'SUCCESSFUL') {
        queryClient.invalidateQueries({ queryKey: WALLET_BALANCE_KEY })
      }
    })
  }, [step, cryptoCurrency, subscribeToDepositStatus, queryClient])

  // Failure path: a DEPOSIT_FAILED push resolves the waiting screen to a
  // failure result instead of leaving it waiting indefinitely.
  useEffect(() => {
    if (!isAwaitingPayment) return
    return subscribeToDepositFailed((event) => {
      if (depositId && event.depositId && event.depositId !== depositId) return
      setSettled({ status: 'FAILED', reason: event.reason })
      setStep('result')
    })
  }, [isAwaitingPayment, depositId, subscribeToDepositFailed])

  // Fallback: poll while the push connection is down, and once the wait has
  // run long enough that a dropped event is the likelier explanation.
  useEffect(() => {
    if ((step !== 'instructions' && step !== 'checkout-pending') || !depositId)
      return

    const expiresAtStr = startResponse?.instructions?.expiresAt
    const expiresAt = expiresAtStr ? new Date(expiresAtStr).getTime() : null
    const waitingSince = Date.now()

    const poll = () => {
      if (expiresAt && Date.now() > expiresAt) return
      // While the stream is healthy, hold off until the grace period lapses.
      if (streamConnected && Date.now() - waitingSince < POLL_FALLBACK_DELAY) {
        return
      }
      verifyDeposit().catch(() => {})
    }

    const intervalId = setInterval(poll, 5000)

    // Coming back to this tab — typically from the Kudipal checkout tab, or the
    // bank app — is the moment the user has most likely just paid. Check now
    // instead of waiting out the push grace period.
    const checkNow = () => {
      if (document.visibilityState !== 'visible') return
      if (expiresAt && Date.now() > expiresAt) return
      verifyDeposit().catch(() => {})
    }
    document.addEventListener('visibilitychange', checkNow)
    window.addEventListener('focus', checkNow)

    return () => {
      clearInterval(intervalId)
      document.removeEventListener('visibilitychange', checkNow)
      window.removeEventListener('focus', checkNow)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, depositId, streamConnected])

  const handleAmountSubmit = async () => {
    const numeric = Number(amount)
    if (!amount || Number.isNaN(numeric) || numeric <= 0) {
      setAmountError('Enter a valid amount')
      return
    }
    setAmountError('')

    const isCheckout = method === 'checkout'
    // Open the checkout tab synchronously within the click so pop-up blockers
    // allow it; we point it at the Kudipal URL once the deposit is created.
    const checkoutTab = isCheckout ? window.open('', '_blank') : null

    try {
      const amountKobo = toMinorUnits(numeric)
      const data = await startDeposit({
        amount: String(amountKobo),
        ...(isCheckout ? { channel: 'kudipal' } : {}),
        // Send the tickbox whenever it was shown: unticked declines for good.
        ...(bonusOffer?.show ? { bonusOptIn: optedIn } : {}),
      })
      setBonusExpected(
        !!bonusOffer?.show &&
          (data.bonusOptIn ?? optedIn) &&
          amountKobo >= koboToNumber(bonusOffer.minDepositKobo),
      )

      if (isCheckout) {
        // Prefer the backend-supplied checkout URL (reference + amount appended
        // server-side, link owned by the backend). Fall back to building it
        // from the env link + reference only if the field isn't present yet.
        const reference = extractDepositReference(data)
        const url =
          data.checkoutUrl ||
          (reference ? buildKudipalCheckoutUrl(reference, numeric) : '')
        if (!url) {
          checkoutTab?.close()
          showWarningToast('Could not start checkout. Please try again.')
          return
        }
        setCheckoutUrl(url)
        if (checkoutTab) checkoutTab.location.href = url
        else window.open(url, '_blank', 'noopener,noreferrer')
        setStartResponse(data)
        setStep('checkout-pending')
      } else {
        setStartResponse(data)
        setStep('instructions')
      }
    } catch (error) {
      checkoutTab?.close()
      if (isAxiosError(error) && error.response?.data?.code === 'DEPOSIT_LIMIT') {
        const data = error.response.data
        const room = depositRoomMinor(data)
        setDepositRoom(room != null ? toMajorUnits(room) : null)
        setAmountError(accountRefusalText(data, 'deposit') ?? 'This is over your deposit limit.')
        return
      }
      console.error(error)
    }
  }

  // Crypto
  const { data: userProfile } = useSantiBetQuery<UserData>({
    path: '/auth/me',
  })

  // Supported networks per currency (drives the currency + network choices).
  const { data: networksData } = useSantiBetQuery<CryptoNetworksResponse>({
    path: '/wallet/crypto/networks',
    queryKey: ['crypto-networks'],
    enabled: method === 'crypto',
  })

  const cryptoCurrencies = (networksData?.data?.length
    ? networksData.data.map((d) => d.currency)
    : (['USDC', 'USDT'] as CryptoCurrency[]))

  const availableNetworks: CryptoNetworkId[] =
    networksData?.data?.find((d) => d.currency === cryptoCurrency)?.networks ??
    []

  const {
    data: cryptoAddress,
    isLoading: isLoadingAddress,
    isError: isCryptoError,
    error,
  } = useSantiBetQuery<CryptoAddressResponse>({
    path: `/wallet/crypto/address?currency=${cryptoCurrency}&network=${cryptoNetwork}`,
    queryKey: ['crypto-address', cryptoCurrency, cryptoNetwork],
    enabled: step === 'crypto-address' && !!cryptoCurrency && !!cryptoNetwork,
    queryOptions: {
      // While the provider is still provisioning the address, keep polling
      // (it's not an error) until the backend returns status READY.
      refetchInterval: (query) =>
        query.state.data?.status === 'GENERATING' ? 4000 : false,
    },
  })

  const isGeneratingAddress =
    cryptoAddress?.status === 'GENERATING' ||
    (!!cryptoAddress && !cryptoAddress.address)

  const handleSelectMethod = (id: DepositMethod) => {
    if (id === 'crypto' && !userProfile?.emailVerified) {
      showWarningToast(
        'Please verify your email on your profile to deposit with crypto',
        {
          label: 'Verify email',
          onClick: () => {
            handleClose()
            navigate('/account-profile?tab=verification')
          },
        },
      )
      return
    }
    if (
      id === 'crypto' &&
      (!userProfile?.firstName || !userProfile?.lastName)
    ) {
      showWarningToast(
        'Please update your profile information to include your first name and last name to deposit with crypto',
        {
          label: 'Update profile',
          onClick: () => {
            handleClose()
            navigate('/account-profile')
          },
        },
      )
      return
    }
    setMethod(id)
    setStep(id === 'crypto' ? 'crypto-currency' : 'amount')
  }

  const defaultNetwork =
    networksData?.data?.find((d) => d.currency === cryptoCurrency)
      ?.defaultNetwork ?? null

  const handleSelectCryptoCurrency = (currency: CryptoCurrency) => {
    setCryptoCurrency(currency)
    // Pre-select the currency's default network so the user can just continue.
    setCryptoNetwork(
      networksData?.data?.find((d) => d.currency === currency)
        ?.defaultNetwork ?? null,
    )
    setStep('crypto-network')
  }

  // If the networks list resolves after the currency was picked, adopt the
  // default (render-time adjust — no effect, to satisfy the lint rule).
  if (
    step === 'crypto-network' &&
    !cryptoNetwork &&
    defaultNetwork &&
    availableNetworks.includes(defaultNetwork)
  ) {
    setCryptoNetwork(defaultNetwork)
  }

  const handleDone = () => {
    resetAll()
    handleClose()
  }

  const instructions = startResponse?.instructions

  const title =
    step === 'method'
      ? 'Deposit Funds'
      : step === 'amount'
        ? 'Deposit Funds'
        : step === 'instructions'
          ? 'Complete Your Deposit'
          : step === 'checkout-pending'
            ? 'Complete Your Payment'
            : step === 'crypto-currency'
            ? 'Select Crypto'
            : step === 'crypto-network'
              ? 'Select Network'
              : step === 'crypto-address'
                ? 'Deposit Crypto'
                : settled?.status === 'COMPLETED'
                  ? 'Deposit Successful'
                  : 'Deposit Failed'

  return (
    <ModalComponent
      open={open}
      handleClose={handleDone}
      title={title}
      className='max-w-125! w-[90%]!'
    >
      {step === 'method' && (
        <div className='flex flex-col gap-2.5'>
          {bonusOffer?.show && bonusOffer.label && (
            <div className='flex items-center gap-2 rounded-lg bg-surface-success/60 px-3 py-2'>
              <HugeiconsIcon icon={GiftIcon} size={16} className='shrink-0 text-success' />
              <p className='text-xs font-semibold text-black'>
                {bonusOffer.label}
                {bonusOffer.minDepositKobo &&
                  ` on a first deposit of ${formatKobo(bonusOffer.minDepositKobo)} or more`}
              </p>
            </div>
          )}
          {DEPOSIT_METHODS.map((m) => (
            <button
              key={m.id}
              type='button'
              disabled={!m.available}
              onClick={() => handleSelectMethod(m.id)}
              className='flex w-full items-center gap-3 rounded-lg border border-border px-4 py-3 text-left hover:bg-hover disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer'
            >
              <HugeiconsIcon icon={m.icon} size={20} className='text-black' />
              <div className='flex-1'>
                <p className='text-sm font-semibold text-black'>{m.label}</p>
                <p className='text-xs text-neutral-10'>{m.subtitle}</p>
              </div>
              <HugeiconsIcon
                icon={ArrowRight01Icon}
                size={18}
                className='text-neutral-10'
              />
            </button>
          ))}
        </div>
      )}

      {step === 'amount' && (
        <div className='flex flex-col gap-4'>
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
              if (depositRoom != null) setDepositRoom(null)
            }}
            onBlur={() => {}}
            errors={amountError}
          />
          {depositRoom != null && (
            <button
              type='button'
              onClick={() => {
                setAmount(String(depositRoom))
                setAmountError('')
                setDepositRoom(null)
              }}
              className='-mt-2 self-start rounded-full bg-brand-green/15 px-3 py-1 text-xs font-semibold text-black hover:bg-brand-green/25'
            >
              Deposit {formatCurrency(depositRoom)} instead
            </button>
          )}
          <DepositBonusOffer
            offer={bonusOffer}
            checked={optedIn}
            onChange={setBonusOptIn}
            amount={Number(amount) || 0}
            onNavigate={handleClose}
          />
          <Button
            type='button'
            text='Continue'
            variation='primary'
            size='large'
            className='w-full'
            loading={isStarting}
            disabled={isStarting}
            onClick={handleAmountSubmit}
          />
        </div>
      )}

      {step === 'instructions' && instructions && (
        <div className='flex flex-col gap-4'>
          <p className='text-sm text-left text-neutral-10'>
            Transfer the <span className='font-bold'>EXACT</span> amount to
            the account below. We&apos;ll credit your wallet automatically as
            soon as it arrives. No need to stay on this screen.
          </p>

          <div className='flex flex-col gap-2.5 rounded-lg border border-border p-4'>
            {[
              {
                label: 'Amount',
                value: startResponse
                  ? formatCurrency(toMajorUnits(startResponse.deposit.amount))
                  : undefined,
              },
              { label: 'Bank', value: instructions.bankName },
              { label: 'Account Number', value: instructions.accountNumber },
              { label: 'Account Name', value: instructions.accountName },
            ].map((row) => (
              <div
                key={row.label}
                className='flex items-center justify-between gap-3'
              >
                <div className='flex flex-col'>
                  <span className='text-xs text-neutral-10'>{row.label}</span>
                  <span className='text-sm font-semibold text-black'>
                    {row.value}
                  </span>
                </div>
                <CopyButton value={row.value!} />
              </div>
            ))}
          </div>

          <div className='flex items-center justify-center gap-2 text-xs text-neutral-10'>
            <span className='h-1.5 w-1.5 animate-pulse rounded-full bg-brand-green' />
            Waiting for your transfer to arrive…
          </div>

          <p className='text-xs text-center text-neutral-10'>
            Expires {formatDate(instructions.expiresAt)}{' '}
          </p>

          <Button
            type='button'
            text='Close'
            variation='plain'
            size='large'
            className='w-full'
            onClick={handleDone}
          />
        </div>
      )}

      {step === 'checkout-pending' && (
        <div className='flex flex-col gap-4'>
          <p className='text-sm text-left text-neutral-10'>
            We opened the Kudipal checkout in a new tab. Finish your payment
            there and we&apos;ll credit your wallet automatically as soon as
            it&apos;s confirmed. No need to stay on this screen.
          </p>

          <div className='flex items-center justify-between gap-3 rounded-lg border border-border p-4'>
            <div className='flex flex-col'>
              <span className='text-xs text-neutral-10'>Amount</span>
              <span className='text-sm font-semibold text-black'>
                {startResponse
                  ? formatCurrency(toMajorUnits(startResponse.deposit.amount))
                  : formatCurrency(Number(amount) || 0)}
              </span>
            </div>
          </div>

          <div className='flex items-center justify-center gap-2 text-xs text-neutral-10'>
            <span className='h-1.5 w-1.5 animate-pulse rounded-full bg-brand-green' />
            Waiting for your payment to be confirmed…
          </div>

          {checkoutUrl && (
            <Button
              type='button'
              text='Reopen checkout'
              variation='primary'
              size='large'
              className='w-full'
              onClick={() =>
                window.open(checkoutUrl, '_blank', 'noopener,noreferrer')
              }
            />
          )}
          <Button
            type='button'
            text='Close'
            variation='plain'
            size='large'
            className='w-full'
            onClick={handleDone}
          />
        </div>
      )}

      {step === 'crypto-currency' && (
        <div className='flex flex-col gap-2.5'>
          <p className='text-sm text-left text-neutral-10 mb-1'>
            Choose which coin you want to deposit with.
          </p>
          {cryptoCurrencies.map((currency) => (
            <button
              key={currency}
              type='button'
              onClick={() => handleSelectCryptoCurrency(currency)}
              className='flex w-full items-center gap-3 rounded-lg border border-border px-4 py-3 text-left hover:bg-hover cursor-pointer'
            >
              <span className='flex-1 text-sm font-semibold text-black'>
                {currency}
              </span>
              <HugeiconsIcon
                icon={ArrowRight01Icon}
                size={18}
                className='text-neutral-10'
              />
            </button>
          ))}
        </div>
      )}

      {step === 'crypto-network' && (
        <div className='flex flex-col gap-2.5'>
          <p className='text-sm text-left text-neutral-10 mb-1'>
            Choose the network to receive your {cryptoCurrency} on. It must
            match the network you send from.
          </p>
          {availableNetworks.length === 0 ? (
            <p className='py-4 text-center text-sm text-neutral-10'>
              Loading supported networks…
            </p>
          ) : (
            availableNetworks.map((id) => {
              const meta = NETWORK_LABELS[id]
              const selected = cryptoNetwork === id
              return (
                <button
                  key={id}
                  type='button'
                  onClick={() => setCryptoNetwork(id)}
                  className={`flex w-full items-center gap-3 rounded-lg border px-4 py-3 text-left cursor-pointer transition-colors ${
                    selected
                      ? 'border-brand-green bg-brand-green/10'
                      : 'border-border hover:bg-hover'
                  }`}
                >
                  <div className='flex-1'>
                    <p className='flex items-center gap-2 text-sm font-semibold text-black'>
                      {meta?.label ?? id.toUpperCase()}
                      {defaultNetwork === id && (
                        <span className='rounded-full bg-brand-green/20 px-2 py-0.5 text-[10px] font-bold text-success uppercase'>
                          Recommended
                        </span>
                      )}
                    </p>
                    {meta?.subtitle && (
                      <p className='text-xs text-neutral-10'>{meta.subtitle}</p>
                    )}
                  </div>
                  <span
                    className={`flex h-4 w-4 items-center justify-center rounded-full border ${
                      selected
                        ? 'border-brand-green bg-brand-green'
                        : 'border-border'
                    }`}
                  >
                    {selected && (
                      <span className='h-1.5 w-1.5 rounded-full bg-black' />
                    )}
                  </span>
                </button>
              )
            })
          )}

          <Button
            type='button'
            text='Continue'
            variation='primary'
            size='large'
            className='w-full'
            disabled={!cryptoNetwork}
            onClick={() => setStep('crypto-address')}
          />
          <button
            type='button'
            onClick={() => setStep('crypto-currency')}
            className='text-sm font-semibold text-neutral-10 hover:text-black'
          >
            ← Back
          </button>
        </div>
      )}

      {step === 'crypto-address' && (
        <div className='flex flex-col gap-4'>
          {(isLoadingAddress || isGeneratingAddress) && (
            <div className='flex flex-col items-center gap-3 py-8'>
              <span className='h-6 w-6 animate-spin rounded-full border-2 border-brand-green border-t-transparent' />
              <p className='text-sm text-center text-neutral-10'>
                {isGeneratingAddress
                  ? `Generating your ${cryptoNetwork?.toUpperCase()} address…`
                  : 'Fetching your deposit address…'}
              </p>
            </div>
          )}

          {isCryptoError && !isLoadingAddress && (
            <p className='text-sm text-center text-error py-6'>
              {error?.message ??
                "Couldn't load a deposit address. Please try again."}
            </p>
          )}

          {cryptoAddress && !isGeneratingAddress && (
            <>
              <DepositBonusOffer
                offer={bonusOffer}
                checked
                onChange={() => {}}
                informational
                onNavigate={handleClose}
              />
              <p className='text-sm text-left text-neutral-10'>
                Send only {cryptoAddress.currency} on the{' '}
                {cryptoAddress.network} network to this address. Your balance
                updates automatically once it's confirmed on-chain.
              </p>

              <div className='flex justify-center'>
                <div className='rounded-xl bg-white p-3'>
                  <QRCodeSVG
                    value={cryptoAddress.address}
                    size={172}
                    marginSize={0}
                  />
                </div>
              </div>

              <div className='flex flex-col gap-2.5 rounded-lg border border-border p-4'>
                {[
                  { label: 'Currency', value: cryptoAddress.currency },
                  { label: 'Network', value: cryptoAddress.network },
                  { label: 'Address', value: cryptoAddress.address },
                  ...(cryptoAddress.destinationTag
                    ? [
                        {
                          label: 'Destination Tag',
                          value: cryptoAddress.destinationTag,
                        },
                      ]
                    : []),
                ].map((row) => (
                  <div
                    key={row.label}
                    className='flex items-center justify-between gap-3'
                  >
                    <div className='flex flex-col min-w-0'>
                      <span className='text-xs text-neutral-10'>
                        {row.label}
                      </span>
                      <span className='text-sm font-semibold text-black truncate'>
                        {row.value}
                      </span>
                    </div>
                    <CopyButton value={row.value} />
                  </div>
                ))}
              </div>

              <div className='flex items-center justify-center gap-2 text-xs text-neutral-10'>
                <span className='h-1.5 w-1.5 animate-pulse rounded-full bg-brand-green' />
                {cryptoProgress?.status === 'SUCCESSFUL'
                  ? 'Deposit confirmed. Crediting your balance…'
                  : cryptoProgress?.status === 'PENDING'
                    ? `Deposit detected${
                        cryptoProgress.amount
                          ? ` (${cryptoProgress.amount} ${cryptoProgress.currency ?? ''})`
                          : ''
                      }. Confirming on the network…`
                    : 'Waiting for your deposit to arrive…'}
              </div>

              <p className='text-xs text-center text-neutral-10'>
                Sending any other coin or network may result in permanent loss
                of funds.
              </p>
            </>
          )}

          <div className='flex gap-3'>
            <Button
              type='button'
              text='Change network'
              variation='plain'
              size='large'
              className='w-full'
              onClick={() => setStep('crypto-network')}
            />
            <Button
              type='button'
              text='Done'
              variation='primary'
              size='large'
              className='w-full'
              onClick={handleDone}
            />
          </div>
        </div>
      )}

      {step === 'result' && settled && (
        <div className='flex flex-col items-center gap-4'>
          <HugeiconsIcon
            icon={
              settled.status === 'COMPLETED'
                ? CheckmarkCircle02Icon
                : AlertCircleIcon
            }
            size={32}
            className={
              settled.status === 'COMPLETED' ? 'text-success' : 'text-error'
            }
          />
          <p className='text-sm text-center text-neutral-10'>
            {settled.status === 'COMPLETED'
              ? 'Your deposit has been credited to your wallet.'
              : settled.reason || 'This deposit could not be completed.'}
          </p>
          {settled.status === 'COMPLETED' && bonusExpected && (
            <div className='flex w-full items-center gap-2 rounded-lg bg-surface-success/60 px-3 py-2.5'>
              <HugeiconsIcon icon={GiftIcon} size={16} className='shrink-0 text-success' />
              <p className='flex-1 text-xs text-black'>
                Your first deposit bonus is on its way.{' '}
                <button
                  type='button'
                  onClick={() => {
                    handleDone()
                    navigate('/bonuses')
                  }}
                  className='font-semibold underline underline-offset-2'
                >
                  View bonus
                </button>
              </p>
            </div>
          )}
          <Button
            type='button'
            text='Done'
            variation='primary'
            size='large'
            className='w-full'
            onClick={handleDone}
          />
        </div>
      )}
    </ModalComponent>
  )
}

export default Deposit
