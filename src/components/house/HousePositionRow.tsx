import HouseCashOutButton from './HouseCashOutButton'
import { formatCurrency, toMajorUnits } from '../../utils/functions'
import { outcomeTone, TONE_STYLES } from '../../utils/marketDisplay'
import { formatOdds } from '../../utils/odds'
import type { BetPosition } from '../../types/bet.types'
import type { UiMarket } from '../../types/market.types'

/** An open House bet on the market page: pick, stake, odds, payout, Cash Out. */
const HousePositionRow = ({
  position,
  market,
}: {
  position: BetPosition
  market: UiMarket
}) => {
  const index = market.outcomes.findIndex((o) => o.id === position.outcomeId)
  const label = market.outcomes[index]?.label ?? position.outcomeLabel ?? ''
  const tone = TONE_STYLES[outcomeTone(market, position.outcomeId, Math.max(index, 0))]
  const stake = position.stake ? toMajorUnits(position.stake.amount) : null
  const net = position.netReturn ?? position.potentialReturn
  return (
    <div className='flex flex-col gap-2 rounded-lg border border-border bg-white p-3'>
      <div className='flex items-center justify-between gap-2'>
        <span className={`truncate text-xs font-bold uppercase ${tone.percent}`}>{label}</span>
        {position.odds && (
          <span className='text-xs font-semibold text-black'>{formatOdds(position.odds)}</span>
        )}
      </div>
      <div className='flex items-end justify-between gap-2'>
        <div className='text-xs text-neutral-10'>
          {stake != null && (
            <p>
              Stake <span className='font-semibold text-black'>{formatCurrency(stake)}</span>
            </p>
          )}
          {net && (
            <p>
              Pays{' '}
              <span className='font-semibold text-black'>
                {formatCurrency(toMajorUnits(net.amount))}
              </span>{' '}
              if it wins
            </p>
          )}
        </div>
        <HouseCashOutButton position={position} title={`${market.title} · ${label}`} />
      </div>
    </div>
  )
}

export default HousePositionRow
