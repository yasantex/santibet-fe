import ModalComponent from '../globals/ModalComponent'
import GameLines from './GameLines'
import useFullEvent from '../../hooks/useFullEvent'
import { useComboSlip } from '../../hooks/useComboSlip'
import { isPeerOnly } from '../../utils/betKind'
import { showSuccessToast } from '../../utils/toastUtils'

/**
 * Every line of one match (all handicaps, every Over/Under, both teams to score…), opened
 * from the match list. The list only carries each match's main lines; this
 * loads the whole match when opened. Tapping a price puts it on the bet slip,
 * replacing any other pick from this match (one pick per match in a combo). A
 * Peer-only line opens its page instead.
 */
const MatchLinesModal = ({
  eventId,
  title,
  open,
  onClose,
}: {
  eventId: string
  title: string
  open: boolean
  onClose: () => void
}) => {
  // Loads only while open.
  const { event, markets, isLoading, isError } = useFullEvent(
    open ? eventId : undefined,
  )
  const combo = useComboSlip()
  // This match's pick on the slip, if any: lit up, and its line strip follows.
  const picked = markets.find((m) => combo.selectedOutcomeIdForMarket(m.id))

  const peerOnly = markets.length > 0 && markets.every(isPeerOnly)

  return (
    <ModalComponent
      open={open}
      handleClose={onClose}
      title={title}
      subtitle={
        peerOnly
          ? 'Tap a price to place a Peer bet on it.'
          : 'Tap a price to add it to your bet slip.'
      }
      // Phones: a margin all round, so the page shows behind it.
      className='w-[92%]! max-w-2xl px-4! md:px-6!'
    >
      <div className='flex flex-col gap-3 pt-2 pb-1'>
        {isLoading ? (
          Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className='h-24 animate-pulse rounded-xl bg-hover' />
          ))
        ) : isError || !event ? (
          <p className='py-10 text-center text-sm text-neutral-10'>
            We couldn’t load this match’s lines.
          </p>
        ) : (
          <GameLines
            event={event}
            markets={markets}
            selectedMarketId={picked?.id}
            selectedOutcomeId={
              picked ? (combo.selectedOutcomeIdForMarket(picked.id) ?? undefined) : undefined
            }
            onPick={(m, o, moved) => {
              const replaced = combo.pickForMatch(m, o)
              if (replaced && !moved) {
                showSuccessToast('Replaced your pick for this match')
              }
            }}
          />
        )}
        {!peerOnly && (
          <p className='text-center text-[11px] text-neutral-10'>
            Combos take one pick per match. Picking another line here replaces it.
          </p>
        )}
      </div>
    </ModalComponent>
  )
}

export default MatchLinesModal
