import type { UiMarket } from '../../types/market.types'
import { volumeLabels } from '../../utils/volume'

/**
 * Volume for one market or a whole event: SantiBet's matched volume, and the
 * reference (partner) volume labelled apart, never added together (graph
 * requirements). Detail views (`with24h`) also show the last 24 hours and
 * keep ₦0; compact views drop it.
 */
const VolumeFigures = ({
  markets,
  className,
  with24h = false,
}: {
  markets: UiMarket[]
  className?: string
  /** Detail pages: also show the last 24 hours, and ₦0. */
  with24h?: boolean
}) => (
  <>
    {volumeLabels(markets, { detailed: with24h }).map((l) => (
      <span key={l.text} className={className} title={l.title}>
        {l.text}
      </span>
    ))}
  </>
)

export default VolumeFigures
