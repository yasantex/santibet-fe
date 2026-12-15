import { useModalControl } from '../../hooks/useModalControl'
import {
  formatCurrency,
  formatDate,
  toMajorUnits,
  withdrawableBalance,
} from '../../utils/functions'
import { HugeiconsIcon } from '@hugeicons/react'
import { ViewIcon, ViewOffIcon } from '@hugeicons/core-free-icons'
import { useEffect, useRef, useState } from 'react'
import Deposit from '../../components/appModals/Deposit'
import type {
  DepositRecord,
  Transaction,
  TransactionResponse,
  TransactionStatus,
  TransactionType,
  WalletBalance,
  WithdrawalRecord,
} from '../../types/wallet.types'
import Withdraw from '../../components/appModals/Withdraw'
import {
  useSantiBetInfiniteQuery,
  useSantiBetQuery,
} from '../../data_layer/utils'
import { TransactionStatusConfig } from '../../utils/status'
import { StatusBadge } from '../../components/globals/ReusedText'
import FilterComponent from '../../components/globals/FilterComponent'
import { filterCategories } from '../../utils/filters'
import WithdrawalAccounts from '../../components/account/WithdrawalAccounts'
import WithdrawalCharges from '../../components/account/WithdrawalCharges'
import { Button } from '../../components/globals/Button'
import SuspendedHint from '../../components/globals/SuspendedHint'
import useAccountSuspended from '../../hooks/useAccountSuspended'
import { useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router'
import BonusBreakdown from '../../components/bonus/BonusBreakdown'
import { useBonusAwards } from '../../data_layer/bonuses'
import { formatKobo, koboToNumber } from '../../utils/bonus'
import { WALLET_LABELS } from '../../utils/walletLabels'

type TransactionFilterValues = Record<'type' | 'status', string[]>

// A FEE credit is a refund, e.g. the welcome offer's "Fee rebate".
const transactionTypeLabel = (item: Transaction) =>
  item.type === 'FEE' && item.direction === 'CREDIT'
    ? 'Fee rebate'
    : item.type.replaceAll('_', ' ').toLowerCase()

/** Rows that moved bonus credit rather than cash (bonus bets, wins, grants). */
const isBonusTransaction = (item: Transaction) =>
  item.bucket === 'BONUS' || item.type === 'BONUS'

const transactionStatus: Partial<Record<TransactionType, string>> = {
  DEPOSIT: '/wallet/deposits',
  WITHDRAWAL: '/wallet/withdrawals',
}

const CheckTransactionStatus = ({
  id,
  type,
}: {
  id: string
  type: TransactionType
}) => {
  const [checking, setChecking] = useState(false)
  const wasFetching = useRef(false)
  const queryClient = useQueryClient()

  const basePath = transactionStatus[type]

  const { isFetching } = useSantiBetQuery<WithdrawalRecord | DepositRecord>({
    path: `${basePath}/${id}`,
    queryKey: ['transaction-status', type, id],
    enabled: checking && !!basePath,
  })

  useEffect(() => {
    if (wasFetching.current && !isFetching) {
      queryClient.invalidateQueries({ queryKey: ['wallet-transactions'] })
      setChecking(false)
    }
    wasFetching.current = isFetching
  }, [isFetching, queryClient])

  if (!basePath) return null

  return (
    <button
      type='button'
      onClick={() => setChecking(true)}
      disabled={checking}
      className='text-xs mt-2.5 cursor-pointer font-semibold text-neutral-10 underline underline-offset-2 disabled:cursor-not-allowed disabled:opacity-50'
    >
      {checking ? 'Checking…' : 'Check status'}
    </button>
  )
}

const AccountWallet = () => {
  const { modal, modalOpen, handleModalOpen, handleModalClose } =
    useModalControl()
  const suspended = useAccountSuspended()
  const [visible, setVisible] = useState(true)
  const [filters, setFilters] = useState<TransactionFilterValues>({
    type: [],
    status: [],
  })
  const { data: wallet, isLoading } = useSantiBetQuery<WalletBalance>({
    path: '/wallet',
  })
  // Bonus credit is shown apart from cash and never added to `total`. A
  // player can hold several bonuses; each is listed with its own balance.
  const { awards, totals } = useBonusAwards()
  const bonusBalance = koboToNumber(totals?.balanceKobo ?? wallet?.bonus)
  const bonusLocked = koboToNumber(wallet?.bonusLocked)

  const {
    data: walletTransactions,
    hasNextPage,
    isFetchingNextPage,
    fetchNextPage,
  } = useSantiBetInfiniteQuery<TransactionResponse>({
    path: '/wallet/transactions',
    params: {
      type: filters.type[0] as TransactionType | undefined,
      status: filters.status[0] as TransactionStatus | undefined,
    },
    queryKey: ['wallet-transactions', filters],
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
  })

  const transactions =
    walletTransactions?.pages.flatMap((page) => page.data ?? []) ?? []

  const sentinelRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const sentinel = sentinelRef.current
    if (!sentinel || !hasNextPage) return

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting && !isFetchingNextPage) {
          fetchNextPage()
        }
      },
      { threshold: 0.1 },
    )

    observer.observe(sentinel)
    return () => observer.disconnect()
  }, [hasNextPage, isFetchingNextPage, fetchNextPage])

  return (
    <main className='mx-auto flex w-full flex-col gap-6'>
      <h1 className='text-[18px] font-bold text-black md:text-[28px]'>
        Wallet
      </h1>

      <div className='flex flex-col gap-4 w-full'>
        <div className='flex flex-col w-full rounded-lg bg-card '>
          {isLoading || !wallet ? (
            <div className='h-64 w-full animate-pulse bg-card' />
          ) : (
            <div className='flex flex-col gap-4 p-4 border-b border-border/40'>
              <div className='flex items-center justify-between'>
                <span
                  className='text-sm text-placeholder'
                  title={WALLET_LABELS.balanceHint}
                >
                  {WALLET_LABELS.balance}
                  <span className='ml-1.5 text-xs text-neutral-10'>
                    {WALLET_LABELS.balanceHint.toLowerCase()}
                  </span>
                </span>
                <button
                  type='button'
                  onClick={() => setVisible((v) => !v)}
                  className='flex items-center gap-1.5 text-xs font-semibold text-success'
                >
                  <HugeiconsIcon
                    icon={visible ? ViewIcon : ViewOffIcon}
                    size={16}
                  />
                  {visible ? 'Hide' : 'Show'}
                </button>
              </div>

              <span className='md:text-3xl text-2xl font-bold text-black'>
                {visible
                  ? formatCurrency(
                      toMajorUnits(wallet?.total ?? 0),
                      wallet?.currency,
                    )
                  : '••••••'}
              </span>
              {/* Three separate figures: cash (above), withdrawable cash and
                  total bonus credit. Bonus is never added to cash. */}
              <div className='-mt-1 flex flex-wrap gap-x-6 gap-y-1 text-xs text-neutral-10'>
                <span>
                  Withdrawable cash{' '}
                  <span className='font-semibold text-black'>
                    {visible
                      ? formatCurrency(withdrawableBalance(wallet), wallet?.currency)
                      : '••••••'}
                  </span>
                </span>
                <span>
                  Total bonus credit{' '}
                  <span className='font-semibold text-black'>
                    {visible ? formatKobo(bonusBalance) : '••••••'}
                  </span>
                </span>
              </div>

              <div className='flex flex-row items-center gap-2.5'>
                <Button
                  type='button'
                  text='Deposit'
                  variation='primary'
                  size='medium'
                  className='w-fit!'
                  disabled={suspended}
                  onClick={() => handleModalOpen('deposit')}
                />
                <Button
                  type='button'
                  text='Withdraw'
                  variation='plain'
                  size='medium'
                  className='w-fit! border border-black!'
                  disabled={suspended}
                  onClick={() => handleModalOpen('withdraw')}
                />
              </div>
              {suspended && <SuspendedHint />}
            </div>
          )}

          {awards.length > 0 ? (
            <div className='border-b border-border/40 p-4'>
              <BonusBreakdown awards={awards} totalKobo={bonusBalance} />
            </div>
          ) : (
            (bonusBalance > 0 || bonusLocked > 0) && (
              <div className='flex items-center justify-between gap-3 border-b border-border/40 p-4'>
                <div className='flex flex-col'>
                  <span className='text-sm text-placeholder'>
                    {WALLET_LABELS.bonus}
                  </span>
                  <span className='text-base font-bold text-black'>
                    {formatKobo(bonusBalance)}
                    {bonusLocked > 0 && (
                      <span className='ml-2 text-xs font-medium text-neutral-10'>
                        + {formatKobo(bonusLocked)} locked
                      </span>
                    )}
                  </span>
                </div>
                <Link
                  to='/bonuses'
                  className='text-xs font-semibold text-black hover:underline'
                >
                  View bonus
                </Link>
              </div>
            )
          )}

          <WithdrawalAccounts />
        </div>
        <div className='flex flex-col gap-4 w-full'>
          <div className='flex items-center justify-between'>
            <h2 className='text-base font-semibold text-black'>Transactions</h2>
            <FilterComponent
              categories={filterCategories}
              initialFilters={filters}
              onApply={(nextFilters) =>
                setFilters({
                  type: nextFilters.type ?? [],
                  status: nextFilters.status ?? [],
                })
              }
              onReset={() => setFilters({ type: [], status: [] })}
            />
          </div>

          <div className='flex flex-col gap-2 rounded-lg bg-card p-4 '>
            {isLoading ? (
              <div className='flex flex-col gap-3'>
                {Array.from({ length: 5 }).map((_, i) => (
                  <div
                    key={i}
                    className='h-12 animate-pulse rounded-lg bg-hover'
                  />
                ))}
              </div>
            ) : transactions?.length === 0 ? (
              <p className='py-6 text-center text-sm text-black'>
                No transactions yet.
              </p>
            ) : (
              <>
                <div className='flex flex-col divide-y divide-border max-h-150 overflow-y-auto'>
                  {transactions.map((item) => {
                    const isPositive = item.direction === 'CREDIT'
                    return (
                      <div
                        key={item.id}
                        className='flex items-center justify-between gap-4 py-3'
                      >
                        <div className='flex items-center gap-3'>
                          <span
                            className={`h-8 w-8 shrink-0 rounded-full ${
                              isPositive
                                ? 'bg-success'
                                : 'bg-[#16191a]! dark:bg-[#e4e5e3]! dark:text-[#000000]!'
                            }`}
                          />
                          <div className='flex flex-col'>
                            <span className='flex items-center gap-2'>
                              <span className='text-sm font-semibold text-black capitalize'>
                                {transactionTypeLabel(item)}
                              </span>
                              {isBonusTransaction(item) && (
                                <span className='rounded-full bg-surface-success px-2 py-0.5 text-[10px] font-semibold text-success'>
                                  Bonus
                                </span>
                              )}
                            </span>
                            <span className='text-sm text-black'>
                              {item.description}
                            </span>
                            {item.type === 'WITHDRAWAL' &&
                              !!item.deductions?.length && (
                                <details className='mt-1 text-xs text-neutral-10'>
                                  <summary className='cursor-pointer select-none'>
                                    {item.deductionsIncluded
                                      ? `${formatCurrency(toMajorUnits(item.totalDeductions ?? 0))} charges taken out`
                                      : `+ ${formatCurrency(toMajorUnits(item.totalDeductions ?? 0))} charges`}
                                  </summary>
                                  <div className='mt-2 min-w-56'>
                                    <WithdrawalCharges
                                      breakdown={item}
                                      amount={item.amount}
                                      fee={item.fee}
                                    />
                                  </div>
                                </details>
                              )}
                            <span className='text-xs text-placeholder'>
                              {formatDate(item.createdAt)}
                            </span>
                          </div>
                        </div>

                        <div className='flex flex-col items-end gap-0.5'>
                          <span
                            className={`shrink-0 text-sm font-semibold ${
                              isPositive ? 'text-success' : 'text-black'
                            }`}
                          >
                            {isPositive ? '+' : '-'}
                            {formatCurrency(
                              toMajorUnits(item.amount),
                              item.currency,
                            )}
                          </span>
                          <StatusBadge
                            value={item.status}
                            statusConfig={TransactionStatusConfig}
                          />
                          {(item.type === 'DEPOSIT' ||
                            item.type === 'WITHDRAWAL') &&
                            item.status === 'PENDING' && (
                              <CheckTransactionStatus
                                id={item.id}
                                type={item.type}
                              />
                            )}
                        </div>
                      </div>
                    )
                  })}
                </div>
                {hasNextPage && (
                  <div ref={sentinelRef} className='flex justify-center py-3'>
                    {isFetchingNextPage && (
                      <span className='text-xs text-neutral-10'>
                        Loading more…
                      </span>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>
      <Deposit
        open={modalOpen && modal === 'deposit'}
        handleClose={() => {
          handleModalClose()
        }}
      />
      <Withdraw
        open={modalOpen && modal === 'withdraw'}
        handleClose={() => {
          handleModalClose()
        }}
        wallet={wallet!}
      />
    </main>
  )
}

export default AccountWallet
