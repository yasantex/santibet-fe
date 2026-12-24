import { Fragment } from 'react'
import { HugeiconsIcon } from '@hugeicons/react'
import { RepeatIcon } from '@hugeicons/core-free-icons'
import { formatCompact } from '../../utils/functions'
import { marketTags, type MarketTag } from '../../utils/marketDisplay'
import type { UiMarket } from '../../types/market.types'
import { volumeText } from '../../utils/volume'

/** "₦582K Vol. · 1.2K trades · UEFA Nations League · 7:45 PM" — volume, trade
 *  count (lobby feed only) and context tags. On Trending, the recent bet
 *  count takes the trade count's place. */
const MarketMetaLine = ({
  market,
  className = '',
}: {
  market: UiMarket
  className?: string
}) => {
  const tags: MarketTag[] = marketTags(market)
  // SantiBet and reference volume, labelled apart; nothing when neither is known.
  const volume = volumeText([market])
  const showVolume = !!volume
  const showCount =
    (market.recentBetCount != null && market.recentBetCount > 0) ||
    (market.tradeCount != null && market.tradeCount > 0)
  return (
    <span
      className={`flex min-w-0 items-center gap-1.5 text-xs text-placeholder ${className}`}
    >
      {showVolume && (
        <span className='shrink-0'>{volume}</span>
      )}
      {market.recentBetCount != null && market.recentBetCount > 0 ? (
        <>
          {showVolume && <span aria-hidden>·</span>}
          <span className='shrink-0'>
            {formatCompact(market.recentBetCount)}{' '}
            {market.recentBetCount === 1 ? 'recent bet' : 'recent bets'}
          </span>
        </>
      ) : market.tradeCount != null && market.tradeCount > 0 && (
        <>
          {showVolume && <span aria-hidden>·</span>}
          <span className='shrink-0'>
            {formatCompact(market.tradeCount)}{' '}
            {market.tradeCount === 1 ? 'trade' : 'trades'}
          </span>
        </>
      )}
      {tags.map((tag, i) => (
        <Fragment key={tag.label}>
          {!tag.recurring && (i > 0 || showVolume || showCount) && <span aria-hidden>·</span>}
          <span className='flex min-w-0 items-center gap-1'>
            {tag.recurring && (
              <HugeiconsIcon icon={RepeatIcon} size={14} className='shrink-0' />
            )}
            <span className='truncate'>{tag.label}</span>
          </span>
        </Fragment>
      ))}
    </span>
  )
}

export default MarketMetaLine
