import { useState } from 'react'
import { HugeiconsIcon } from '@hugeicons/react'
import { ArrowDown01Icon, ArrowRight02Icon } from '@hugeicons/core-free-icons'
import ComboLegs from './ComboLegs'
import CashOutButton from '../markets/CashOutButton'
import ShareBetButton from '../markets/ShareBetButton'
import MarketTitleLink from '../markets/MarketTitleLink'
import ExchangeCashOutButton from '../exchange/ExchangeCashOutButton'
import BonusBetBadge from '../bonus/BonusBetBadge'
import BetKindBadge from '../bets/BetKindBadge'
import { betKindOf } from '../../utils/betKind'
import { MarketThumb, OutcomeChip } from './PortfolioBits'
import {
  canCashOut,
  formatCurrency,
  formatSharePrice,
  isBonusPosition,
  isPoolPosition,
} from '../../utils/functions'
import { useOddsFormat } from '../../hooks/useOddsFormat'
import { formatOdds, oddsFromPrice } from '../../utils/odds'
import { formatMinor, formatShareMinor } from '../../utils/exchange'
import { POSITION_GRID, type PositionRow as Row } from './positionRows'

const Cell = ({
  label,
  children,
  className = '',
}: {
  label: string
  children: React.ReactNode
  className?: string
}) => (
  <div className={`flex flex-col text-sm md:block ${className}`}>
    <span className='text-[11px] text-neutral-10 md:hidden'>{label}</span>
    {children}
  </div>
)

/** "from → to", or just "from" when there's no current figure. */
const MoveLine = ({
  from,
  to,
  className = '',
}: {
  from: string
  to: string | null
  className?: string
}) => (
  <span className={`flex items-center gap-1 ${className}`}>
    {from}
    {to && (
      <>
        <HugeiconsIcon icon={ArrowRight02Icon} size={12} />
        {to}
      </>
    )}
  </span>
)

const PositionRow = ({ row }: { row: Extract<Row, { kind: 'position' }> }) => {
  const { position } = row
  const { format: oddsFormat } = useOddsFormat()
  const pool = isPoolPosition(position)
  const outcomeLabel = position.outcomeLabel ?? ''
  const avg = Number(position.avgPrice) || 0
  const now = Number(position.currentPrice) || 0
  const contracts =
    position.contracts != null
      ? Number(position.contracts)
      : (Number(position.shares) || 0) / 100
  const pnlPct = row.pnl != null && row.traded > 0 ? (row.pnl / row.traded) * 100 : null
  // Pool bets have no share price: their odds are the estimated payout over
  // the stake, and move until the market closes.
  const poolOdds = pool && row.traded > 0 && row.toWin > 0 ? row.toWin / row.traded : 0
  const poolChance = poolOdds > 0 ? 100 / poolOdds : 0
  const poolChanceText =
    poolChance > 0 && poolChance < 1 ? '<1%' : `${Math.round(poolChance)}%`

  return (
    <div
      className={`grid grid-cols-3 items-center gap-x-3 gap-y-3 rounded-xl bg-card p-3 md:gap-y-0 ${POSITION_GRID}`}
    >
      <div className='col-span-3 flex min-w-0 items-center gap-3 md:col-span-1'>
        <MarketThumb imageUrl={position.market?.imageUrl} title={row.title} />
        <div className='flex min-w-0 flex-col gap-1'>
          <MarketTitleLink
            marketId={position.marketId}
            marketStatus={position.market?.status}
            settled={false}
            className='truncate text-left text-sm font-semibold text-black'
          >
            {row.title}
          </MarketTitleLink>
          <div className='flex flex-wrap items-center gap-2'>
            {outcomeLabel && (
              <OutcomeChip
                label={outcomeLabel}
                price={pool ? undefined : formatSharePrice(avg)}
              />
            )}
            {!pool && contracts > 0 && (
              <span className='text-xs text-neutral-10'>
                {contracts.toLocaleString(undefined, { maximumFractionDigits: 2 })}{' '}
                shares
              </span>
            )}
            <BetKindBadge kind={betKindOf(position)} />
            {isBonusPosition(position) && <BonusBetBadge />}
          </div>
        </div>
      </div>

      <Cell label='Odds: Bought → Now' className='text-neutral-10'>
        {pool ? (
          poolOdds > 0 ? (
            <span className='flex flex-col'>
              <span className='text-black'>
                {oddsFormat === 'odds' ? formatOdds(poolOdds) : poolChanceText}
              </span>
              <span className='text-xs'>
                {oddsFormat === 'odds' ? poolChanceText : formatOdds(poolOdds)}{' '}
                · est.
              </span>
            </span>
          ) : (
            '-'
          )
        ) : (
          // The user's format leads and the other reads underneath, so the
          // share price and its decimal odds are both on screen (SB-042).
          <span className='flex flex-col'>
            <MoveLine
              from={oddsFormat === 'odds' ? formatOdds(oddsFromPrice(avg)) : formatSharePrice(avg)}
              to={now > 0 ? (oddsFormat === 'odds' ? formatOdds(oddsFromPrice(now)) : formatSharePrice(now)) : null}
              className='text-black'
            />
            <MoveLine
              from={oddsFormat === 'odds' ? formatSharePrice(avg) : formatOdds(oddsFromPrice(avg))}
              to={now > 0 ? (oddsFormat === 'odds' ? formatSharePrice(now) : formatOdds(oddsFromPrice(now))) : null}
              className='text-xs'
            />
          </span>
        )}
      </Cell>
      <Cell label='Stake' className='text-neutral-10'>
        {formatCurrency(row.traded)}
      </Cell>
      <Cell label='Potential Winnings' className='text-neutral-10'>
        {formatCurrency(row.toWin)}
      </Cell>
      <Cell label='Cash Out Value'>
        {row.value == null ? (
          <span className='flex flex-col'>
            <span className='font-semibold text-black'>-</span>
            <span className='text-xs text-neutral-10'>Settles at close</span>
          </span>
        ) : (
          <span className='flex flex-col'>
            <span className='font-semibold text-black'>
              {formatCurrency(row.value)}
            </span>
            {row.pnl != null && (
              <span
                className={`text-xs font-medium ${row.pnl >= 0 ? 'text-success' : 'text-error'}`}
              >
                {row.pnl >= 0 ? '+' : '-'}
                {formatCurrency(Math.abs(row.pnl))}
                {pnlPct != null && ` (${Math.abs(pnlPct).toFixed(2)}%)`}
              </span>
            )}
          </span>
        )}
      </Cell>

      <div className='col-span-3 flex items-center justify-end gap-2 md:col-span-1'>
        {canCashOut(position) && (
          <CashOutButton
            position={position}
            title={row.title}
            outcomeLabel={outcomeLabel}
            size='small'
            label='Cash Out'
          />
        )}
        <ShareBetButton
          marketId={position.marketId}
          outcomeId={position.outcomeId}
          title={row.title}
          outcomeLabel={outcomeLabel}
          price={pool ? undefined : formatSharePrice(avg)}
          stake={formatCurrency(row.traded)}
        />
      </div>
    </div>
  )
}

/** Matched Exchange shares. Any unmatched rest is on Pending Orders. */
const ExchangeRow = ({ row }: { row: Extract<Row, { kind: 'exchange' }> }) => {
  const { position } = row
  const { format: oddsFormat } = useOddsFormat()
  const price = formatShareMinor(position.averagePriceMinor)
  const cost = Number(position.costMinor)
  const odds = formatOdds(
    cost > 0 ? Number(position.grossEntitlementMinor) / cost : 0,
  )
  return (
    <div
      className={`grid grid-cols-3 items-center gap-x-3 gap-y-3 rounded-xl bg-card p-3 md:gap-y-0 ${POSITION_GRID}`}
    >
      <div className='col-span-3 flex min-w-0 items-center gap-3 md:col-span-1'>
        <MarketThumb title={row.title} />
        <div className='flex min-w-0 flex-col gap-1'>
          <MarketTitleLink
            marketId={position.betMarketId ?? position.marketId}
            settled={false}
            className='truncate text-left text-sm font-semibold text-black'
          >
            {row.title}
          </MarketTitleLink>
          <div className='flex flex-wrap items-center gap-2'>
            <OutcomeChip label={position.outcomeLabel} price={price} />
            <span className='text-xs text-neutral-10'>
              {position.quantity.toLocaleString()} shares
              {position.lockedQuantity > 0 &&
                ` (${position.lockedQuantity.toLocaleString()} for sale)`}
            </span>
            <BetKindBadge kind='EXCHANGE' />
            {position.funding === 'BONUS' && <BonusBetBadge />}
          </div>
          {position.soldQuantity > 0 && (
            <span className='text-xs text-neutral-10'>
              Sold {position.soldQuantity.toLocaleString()} shares for{' '}
              {formatMinor(position.soldNetMinor)}
            </span>
          )}
        </div>
      </div>
      <Cell label='Odds: Bought' className='text-neutral-10'>
        <span className='flex flex-col'>
          <span className='text-black'>{oddsFormat === 'odds' ? odds : price}</span>
          <span className='text-xs'>{oddsFormat === 'odds' ? price : odds}</span>
        </span>
      </Cell>
      <Cell label='Stake' className='text-neutral-10'>
        {formatCurrency(row.traded)}
      </Cell>
      <Cell label='Potential Winnings' className='text-neutral-10'>
        {formatCurrency(row.toWin)}
      </Cell>
      <Cell label='Cash Out Value'>
        <span className='flex flex-col'>
          <span className='font-semibold text-black'>-</span>
          {position.cashOutEligible && (
            <span className='text-xs text-neutral-10'>Quoted at Cash Out</span>
          )}
        </span>
      </Cell>
      <div className='col-span-3 flex items-center justify-end md:col-span-1'>
        {position.cashOutEligible && <ExchangeCashOutButton position={position} />}
      </div>
    </div>
  )
}

// Tap a combo to see every leg: its market, pick and odds.
const ComboRow = ({ row }: { row: Extract<Row, { kind: 'combo' }> }) => {
  const { combo } = row
  const [expanded, setExpanded] = useState(false)
  return (
    <div
      role='button'
      tabIndex={0}
      aria-expanded={expanded}
      onClick={() => setExpanded((e) => !e)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          setExpanded((x) => !x)
        }
      }}
      className={`grid cursor-pointer grid-cols-3 items-center gap-x-3 gap-y-3 rounded-xl bg-card p-3 transition-colors hover:bg-hover/40 ${expanded ? '' : 'md:gap-y-0'} ${POSITION_GRID}`}
    >
      <div className='col-span-3 flex min-w-0 items-center gap-3 md:col-span-1'>
        <MarketThumb imageUrl={combo.legs[0]?.market?.imageUrl} title='Combo' />
        <div className='flex min-w-0 flex-col gap-1'>
          <span className='flex items-center gap-1 text-sm font-semibold text-black'>
            <span className='truncate'>{row.title}</span>
            <HugeiconsIcon
              icon={ArrowDown01Icon}
              size={16}
              className={`shrink-0 text-neutral-10 transition-transform ${expanded ? 'rotate-180' : ''}`}
            />
          </span>
          <div className='flex min-w-0 items-center gap-2'>
            <span className='truncate text-xs text-neutral-10'>
              {expanded
                ? 'Tap to hide picks'
                : combo.legs
                    .map((l) => l.outcomeLabel ?? l.market?.title ?? '')
                    .filter(Boolean)
                    .join(' · ')}
            </span>
          </div>
        </div>
      </div>
      <Cell label='Combined odds' className='text-black'>
        {formatOdds(combo.combinedOdds)}
      </Cell>
      <Cell label='Stake' className='text-neutral-10'>
        {formatCurrency(row.traded)}
      </Cell>
      <Cell label='Potential Winnings' className='text-neutral-10'>
        {formatCurrency(row.toWin)}
      </Cell>
      <Cell label='Cash Out Value'>
        <span className='flex flex-col'>
          <span className='font-semibold text-black'>-</span>
          <span className='text-xs text-neutral-10'>
            {combo.legs.filter((l) => l.status === 'WON').length}/
            {combo.legs.length} legs won
          </span>
        </span>
      </Cell>
      <div className='hidden md:block' />
      {expanded && (
        <div className='col-span-3 md:col-span-6'>
          <ComboLegs combo={combo} />
        </div>
      )}
    </div>
  )
}

const PositionsTable = ({ rows }: { rows: Row[] }) => (
  <div className='flex flex-col gap-2'>
    <div
      className={`hidden items-end gap-x-3 px-3 pb-1 text-xs font-medium text-neutral-10 md:grid ${POSITION_GRID}`}
    >
      <span>Event / Your Pick</span>
      <span>Odds: Bought → Now</span>
      <span>Stake</span>
      <span>Potential Winnings</span>
      <span>Cash Out Value</span>
      <span />
    </div>
    {rows.map((row) =>
      row.kind === 'combo' ? (
        <ComboRow key={row.id} row={row} />
      ) : row.kind === 'exchange' ? (
        <ExchangeRow key={row.id} row={row} />
      ) : (
        <PositionRow key={row.id} row={row} />
      ),
    )}
  </div>
)

export default PositionsTable
