import type { BetKind } from '../../types/bet.types'
import { BET_KIND_HINT, BET_KIND_LABEL } from '../../utils/betKind'

const TONE: Record<BetKind, string> = {
  HOUSE: 'bg-brand-green/30 text-black',
  EXCHANGE: 'bg-blue-500/15 text-blue-700 dark:text-blue-300',
  POOL: 'bg-violet-500/15 text-violet-700 dark:text-violet-300',
  FIXED_ODDS: 'bg-hover text-neutral-10',
  COMBO: 'bg-warning/20 text-warning',
}

/** A small pill naming the kind of bet: "vs SantiBet", "Pool", "Combo"… */
const BetKindBadge = ({
  kind,
  className = '',
}: {
  kind: BetKind
  className?: string
}) => (
  <span
    title={BET_KIND_HINT[kind]}
    className={`inline-flex w-fit shrink-0 items-center rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap ${TONE[kind]} ${className}`}
  >
    {BET_KIND_LABEL[kind]}
  </span>
)

export default BetKindBadge
