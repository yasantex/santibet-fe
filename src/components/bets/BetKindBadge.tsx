import type { BetKind } from '../../types/bet.types'
import { BET_KIND_HINT, BET_KIND_LABEL } from '../../utils/betKind'
import InfoTip from '../globals/InfoTip'

const TONE: Record<BetKind, string> = {
  HOUSE: 'bg-brand-green/30 text-black',
  EXCHANGE: 'bg-blue-500/15 text-blue-700 dark:text-blue-300',
  POOL: 'bg-violet-500/15 text-violet-700 dark:text-violet-300',
  FIXED_ODDS: 'bg-hover text-neutral-10',
  COMBO: 'bg-warning/20 text-warning',
}

/** A small pill naming the kind of bet: "vs SantiBet", "Pool", "Combo"…, with
 *  an info icon that explains it. */
const BetKindBadge = ({
  kind,
  className = '',
}: {
  kind: BetKind
  className?: string
}) => (
  <span
    className={`inline-flex w-fit shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap ${TONE[kind]} ${className}`}
  >
    {BET_KIND_LABEL[kind]}
    <InfoTip
      text={BET_KIND_HINT[kind]}
      label={`What ${BET_KIND_LABEL[kind]} means`}
      size={12}
    />
  </span>
)

/** Who a game is bet against, on its card or page: "vs SantiBet", "Peer" or
 *  both (see `opponentKinds`). Nothing when neither applies. Sports only,
 *  and not live or esports (see `hidesOpponents`): the rest don't offer
 *  vs SantiBet, so there's nothing to tell apart. */
export const OpponentBadges = ({ kinds }: { kinds: BetKind[] }) =>
  kinds.length === 0 ? null : (
    <div className='flex flex-wrap items-center gap-1.5'>
      {kinds.map((kind) => (
        <BetKindBadge key={kind} kind={kind} />
      ))}
    </div>
  )

/** The line under a bet slip's title saying who it's against: the badge on
 *  sports, else text. */
export const SlipOpponent = ({
  kind,
  sports,
}: {
  kind: 'HOUSE' | 'EXCHANGE'
  sports?: boolean
}) => {
  const peer = kind === 'EXCHANGE'
  if (!sports) {
    return (
      <p className='text-xs text-neutral-10'>
        {peer ? 'Peer · matched with other customers' : 'Against the House'}
      </p>
    )
  }
  return (
    <div className='mt-2 flex flex-wrap items-center gap-2'>
      <BetKindBadge kind={kind} />
      {peer && <span className='text-xs text-neutral-10'>Matched with other customers</span>}
    </div>
  )
}

export default BetKindBadge
