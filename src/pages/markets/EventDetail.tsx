import { Navigate, useNavigate, useParams } from 'react-router'
import { useCategoryCrumbs } from '../../hooks/useCategoryCrumbs'
import useFullEvent from '../../hooks/useFullEvent'
import MultiChoiceEventView from '../../components/markets/MultiChoiceEventView'
import PageNav from '../../components/globals/PageNav'
import RoundClosed from '../../components/markets/RoundClosed'
import { isMultiChoiceEvent, marketHref } from '../../utils/marketDisplay'
import { leadMarket } from '../../utils/gameLines'
import Seo from '../../seo/Seo'
import { toDescription } from '../../seo/seoUtils'

// Multi-choice events have no live stream of their own; refresh the prices.
const EVENT_POLL_MS = 30_000

/**
 * An event's link. A multi-choice event has its own view; any other event (a
 * match with its winner, spreads, totals…) opens on its main market's page,
 * which lists the event's other markets.
 */
const EventDetail = () => {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const { event, markets, isLoading, isError, roundClosed } = useFullEvent(id, {
    refetchMs: EVENT_POLL_MS,
  })
  const multiChoice = !!event && !isLoading && isMultiChoiceEvent(event.markets)
  const categoryCrumbs = useCategoryCrumbs(event?.categorySlug, event?.category)

  const lead =
    event && !isLoading && !multiChoice && !roundClosed ? leadMarket(event, event.markets) : undefined
  if (event && lead) {
    return <Navigate to={marketHref({ id: lead.id, eventId: event.id })} replace />
  }

  return (
    <main className='mx-auto flex w-full max-w-6xl flex-col gap-5 px-3 pt-4 pb-20 md:px-8'>
      <Seo
        title={event?.title ?? 'Event'}
        description={
          event
            ? toDescription(
                `${event.title}: ${markets.length} ${event.category} prediction ` +
                  `market${markets.length === 1 ? '' : 's'} on SantiBet. ` +
                  markets
                    .slice(0, 4)
                    .map((m) => m.subtitle?.trim() || m.title)
                    .join(', ') +
                  '. Back your call and get paid automatically when it resolves.',
              )
            : undefined
        }
        path={`/events/${id}`}
        image={event?.imageUrl}
        noindex={!isLoading && (isError || !event)}
      />
      <PageNav
        crumbs={event ? [...categoryCrumbs, { label: event.title }] : []}
      />
      {roundClosed ? (
        <RoundClosed title={event?.title} categorySlug={event?.categorySlug} />
      ) : isLoading ? (
        <div className='grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_340px]'>
          <div className='h-96 animate-pulse rounded-2xl bg-card' />
          <div className='h-96 animate-pulse rounded-2xl bg-card' />
        </div>
      ) : isError || !event ? (
        <div className='flex flex-col items-center gap-4 py-20 text-center'>
          <p className='text-sm text-neutral-10'>We couldn’t load this event.</p>
          <button
            type='button'
            onClick={() => navigate('/')}
            className='rounded-full bg-brand-green px-5 py-2 text-sm font-semibold text-black'
          >
            Back to markets
          </button>
        </div>
      ) : multiChoice ? (
        <MultiChoiceEventView event={event} allMarkets={markets} />
      ) : (
        <p className='py-16 text-center text-sm text-neutral-10'>
          No markets in this event.
        </p>
      )}
    </main>
  )
}

export default EventDetail
