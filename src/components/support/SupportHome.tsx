import { useState } from 'react'
import { Link } from 'react-router'
import { HugeiconsIcon } from '@hugeicons/react'
import {
  ArrowDown01Icon,
  ArrowRight01Icon,
  Cancel01Icon,
  MessageMultiple01Icon,
  Search01Icon,
  SentIcon,
} from '@hugeicons/core-free-icons'
import { useFaqs } from '../../data_layer/pages'
import { useHelpMenu } from '../../data_layer/supportHelp'
import type { HelpTopic } from '../../types/supportHelp.types'

/** FAQs shown before the player searches; "See all" opens the full page. */
const FAQ_PREVIEW = 5

const Row = ({
  label,
  sub,
  icon,
  badge,
  onClick,
}: {
  label: string
  sub?: string
  icon: typeof SentIcon
  badge?: number
  onClick: () => void
}) => (
  <button
    type='button'
    onClick={onClick}
    className='flex w-full cursor-pointer items-center gap-3 px-4 py-3.5 text-left hover:bg-hover'
  >
    <span className='flex min-w-0 flex-1 flex-col'>
      <span className='text-sm font-semibold text-black'>{label}</span>
      {sub && <span className='truncate text-xs text-neutral-10'>{sub}</span>}
    </span>
    {badge != null && badge > 0 && (
      <span className='flex h-5 min-w-5 items-center justify-center rounded-full bg-error px-1 text-[11px] font-bold text-white'>
        {badge > 9 ? '9+' : badge}
      </span>
    )}
    <HugeiconsIcon icon={icon} size={20} className='shrink-0 text-black' />
  </button>
)

/**
 * The support home, opened from the floating Support button: a greeting,
 * past messages, the help menu (common issues, then "Something else"), the
 * FAQs with a search, and "Send us a message" for when the FAQs don't answer
 * it. Most players reach for Support rather than the FAQ
 * page, so the answers sit here first.
 */
const SupportHome = ({
  firstName,
  signedIn,
  unreadCount,
  hasConversation,
  onMessages,
  onSend,
  onTopic,
  onClose,
}: {
  firstName?: string | null
  signedIn: boolean
  unreadCount: number
  /** A conversation is open: "Send us a message" continues it. */
  hasConversation: boolean
  onMessages: () => void
  onSend: () => void
  /** A help-menu topic was picked; null = "Something else". */
  onTopic: (topic: HelpTopic | null) => void
  onClose: () => void
}) => {
  const { data: faqs, isLoading, isError, refetch } = useFaqs()
  const { data: menu } = useHelpMenu()
  const topics = menu?.data ?? []
  const [search, setSearch] = useState('')
  const [openId, setOpenId] = useState<string | null>(null)

  const q = search.trim().toLowerCase()
  const matches = (faqs ?? []).filter(
    (f) => !q || f.question.toLowerCase().includes(q) || f.answer.toLowerCase().includes(q),
  )
  const shown = q ? matches : matches.slice(0, FAQ_PREVIEW)
  const sendSub = hasConversation
    ? 'Continue your conversation with our team'
    : 'Didn’t find your answer? Our team will help'

  return (
    <div className='flex flex-1 flex-col overflow-y-auto bg-card'>
      {/* Greeting */}
      <div className='bg-brand-green px-5 pt-4 pb-14 text-black'>
        <div className='flex justify-end'>
          <button
            type='button'
            aria-label='Close support'
            title='Close'
            onClick={onClose}
            className='flex h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-black/10 hover:bg-black/20'
          >
            <HugeiconsIcon icon={Cancel01Icon} size={20} />
          </button>
        </div>
        <p className='mt-4 text-2xl leading-tight font-bold'>
          Hi{firstName ? ` ${firstName}` : ' there'} 👋
          <br />
          How can we help?
        </p>
      </div>

      <div className='-mt-8 flex flex-col gap-3 px-4 pb-6'>
        {/* Past conversations */}
        {signedIn && (
          <div className='overflow-hidden rounded-2xl bg-white shadow-sm'>
            <Row
              label='Messages'
              sub='Your conversations with support'
              icon={MessageMultiple01Icon}
              badge={unreadCount}
              onClick={onMessages}
            />
          </div>
        )}

        {/* Help menu: common issues in support's order, then our own "Something else". */}
        {topics.length > 0 && (
          <nav aria-label='Common issues' className='flex flex-col rounded-2xl bg-white p-2 shadow-sm'>
            <p className='px-2 pt-1.5 pb-1 text-xs font-semibold text-neutral-10'>
              What do you need help with?
            </p>
            {[...topics, null].map((topic) => (
              <button
                key={topic?.id ?? 'something-else'}
                type='button'
                onClick={() => onTopic(topic)}
                className='flex w-full cursor-pointer items-center justify-between gap-3 rounded-lg px-2 py-2.5 text-left text-sm text-black hover:bg-hover'
              >
                {topic ? topic.title : 'Something else'}
                <HugeiconsIcon icon={ArrowRight01Icon} size={16} className='shrink-0 text-black' />
              </button>
            ))}
          </nav>
        )}

        {/* FAQs */}
        <div className='flex flex-col gap-1 rounded-2xl bg-white p-2 shadow-sm'>
          <label className='flex items-center gap-2 rounded-xl bg-card px-3 py-2.5'>
            <input
              type='search'
              value={search}
              onChange={(e) => {
                setSearch(e.target.value)
                setOpenId(null)
              }}
              placeholder='Search for help'
              aria-label='Search for help'
              className='min-w-0 flex-1 bg-transparent text-sm font-semibold text-black outline-none placeholder:text-black'
            />
            <HugeiconsIcon icon={Search01Icon} size={18} className='shrink-0 text-black' />
          </label>

          {isLoading ? (
            <div className='flex flex-col gap-2 px-2 py-3'>
              {[0, 1, 2].map((i) => (
                <div key={i} className='h-4 animate-pulse rounded bg-card' />
              ))}
            </div>
          ) : isError ? (
            <p className='px-2 py-3 text-sm text-neutral-10'>
              We couldn’t load the FAQs.{' '}
              <button type='button' onClick={() => refetch()} className='font-semibold text-black underline'>
                Try again
              </button>
            </p>
          ) : shown.length === 0 ? (
            <p className='px-2 py-3 text-sm text-neutral-10'>
              {q ? `No answers match “${search.trim()}”.` : 'No FAQs yet.'}
            </p>
          ) : (
            <ul className='flex flex-col'>
              {shown.map((faq) => {
                const open = openId === faq.id
                return (
                  <li key={faq.id}>
                    <button
                      type='button'
                      aria-expanded={open}
                      onClick={() => setOpenId(open ? null : faq.id)}
                      className='flex w-full cursor-pointer items-center justify-between gap-3 rounded-lg px-2 py-2.5 text-left text-sm text-black hover:bg-hover'
                    >
                      {faq.question}
                      <HugeiconsIcon
                        icon={open ? ArrowDown01Icon : ArrowRight01Icon}
                        size={16}
                        className='shrink-0 text-black'
                      />
                    </button>
                    {open && (
                      <p className='px-2 pb-3 text-sm leading-relaxed whitespace-pre-line text-neutral-10'>
                        {faq.answer}
                      </p>
                    )}
                  </li>
                )
              })}
            </ul>
          )}

          {!q && matches.length > FAQ_PREVIEW && (
            <Link
              to='/faqs'
              onClick={onClose}
              className='px-2 py-2 text-xs font-semibold text-black underline underline-offset-2'
            >
              See all {matches.length} FAQs
            </Link>
          )}
        </div>

        {/* For when the FAQs didn't answer it */}
        <button
          type='button'
          onClick={onSend}
          className='flex w-full cursor-pointer items-center gap-3 rounded-2xl bg-white shadow-sm px-4 py-3.5 text-left hover:bg-hover'
        >
          <span className='flex min-w-0 flex-1 flex-col'>
            <span className='text-sm font-semibold text-black'>Send us a message</span>
            <span className='text-xs text-neutral-10'>{sendSub}</span>
          </span>
          <HugeiconsIcon icon={SentIcon} size={20} className='shrink-0 text-black' />
        </button>
      </div>
    </div>
  )
}

export default SupportHome
