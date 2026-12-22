import { useState } from 'react'
import classNames from 'classnames'
import { isAxiosError } from 'axios'
import { useQueryClient } from '@tanstack/react-query'
import { HugeiconsIcon } from '@hugeicons/react'
import {
  Alert02Icon,
  ArrowLeft02Icon,
  Cancel01Icon,
  CustomerSupportIcon,
} from '@hugeicons/core-free-icons'
import {
  HELP_MENU_KEY,
  isHelpTopicGone,
  startAgentChat,
  useHelpLiveAnswer,
} from '../../data_layer/supportHelp'
import {
  CHAT_CONVERSATIONS_KEY,
  CHAT_SUMMARY_KEY,
} from '../../data_layer/supportChat'
import type { HelpLiveTone, HelpTopic } from '../../types/supportHelp.types'
import type { ChatConversation } from '../../types/supportChat.types'

const MAX_CHARS = 4000

const TONE_CLASS: Record<HelpLiveTone, string> = {
  OK: 'border-success/30 bg-success-bg text-black',
  WAITING: 'border-warning/30 bg-market-warning text-black',
  PROBLEM: 'border-error/30 bg-error-bg text-black',
  NONE: 'border-border bg-card text-black',
}

const TONE_DOT: Record<HelpLiveTone, string> = {
  OK: 'bg-success',
  WAITING: 'bg-warning',
  PROBLEM: 'bg-error',
  NONE: 'bg-neutral-10',
}

interface Props {
  /** null = "Something else": no written answer, the player says what they need. */
  topic: HelpTopic | null
  replyTimeNote: string
  userId: string | null
  onBack: () => void
  onClose: () => void
  onSignIn: () => void
  /** The chat a person will answer; the panel opens it. */
  onStarted: (conversation: ChatConversation) => void
}

/**
 * One help-menu topic: its written answer, the player's own details when the
 * topic has them, then "Did this help?" and the way to an agent. Also the
 * "Something else" screen, where the player types what they need.
 */
const HelpTopicView = ({
  topic,
  replyTimeNote,
  userId,
  onBack,
  onClose,
  onSignIn,
  onStarted,
}: Props) => {
  const signedIn = !!userId
  const [helped, setHelped] = useState<'yes' | 'no' | null>(null)
  const showAgent = !topic || topic.agentAtOnce || helped === 'no'

  return (
    <>
      <header className='flex items-center gap-2 border-b border-border px-3 py-3'>
        <HeaderButton label='Back' onClick={onBack}>
          <HugeiconsIcon icon={ArrowLeft02Icon} size={20} />
        </HeaderButton>
        <span className='min-w-0 flex-1 truncate px-1 text-sm font-semibold text-black'>
          {topic ? topic.title : 'Something else'}
        </span>
        <HeaderButton label='Close support' onClick={onClose}>
          <HugeiconsIcon icon={Cancel01Icon} size={20} />
        </HeaderButton>
      </header>

      <div className='flex flex-1 flex-col gap-4 overflow-y-auto px-4 py-4'>
        {topic && (
          <>
            <p className='text-sm leading-relaxed whitespace-pre-line text-black'>
              {topic.answer}
            </p>

            {topic.liveAnswer &&
              (signedIn ? (
                <LiveDetails topicId={topic.id} userId={userId} />
              ) : (
                <button
                  type='button'
                  onClick={onSignIn}
                  className='w-fit cursor-pointer text-sm font-semibold text-black underline underline-offset-2'
                >
                  Sign in to see your account details
                </button>
              ))}

            {!topic.agentAtOnce && (
              <div className='flex flex-col gap-2 border-t border-border pt-4'>
                {helped === 'yes' ? (
                  <p className='text-sm text-neutral-10'>Glad that helped.</p>
                ) : (
                  <>
                    <p className='text-sm font-semibold text-black'>Did this help?</p>
                    <div className='flex gap-2'>
                      {(['yes', 'no'] as const).map((answer) => (
                        <button
                          key={answer}
                          type='button'
                          aria-pressed={helped === answer}
                          onClick={() => setHelped(answer)}
                          className={classNames(
                            'cursor-pointer rounded-full border px-5 py-1.5 text-sm font-semibold',
                            helped === answer
                              ? 'border-black bg-black text-white'
                              : 'border-border text-black hover:bg-hover',
                          )}
                        >
                          {answer === 'yes' ? 'Yes' : 'No'}
                        </button>
                      ))}
                    </div>
                  </>
                )}
              </div>
            )}
          </>
        )}

        {showAgent && (
          <AgentSection
            topic={topic}
            replyTimeNote={replyTimeNote}
            signedIn={signedIn}
            onSignIn={onSignIn}
            onStarted={onStarted}
            onTopicGone={onBack}
          />
        )}
      </div>
    </>
  )
}

const HeaderButton = ({
  label,
  onClick,
  children,
}: {
  label: string
  onClick: () => void
  children: React.ReactNode
}) => (
  <button
    type='button'
    aria-label={label}
    title={label}
    onClick={onClick}
    className='flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-black hover:bg-hover'
  >
    {children}
  </button>
)

/** The player's own details, under the written answer. Quiet when it can't load. */
const LiveDetails = ({ topicId, userId }: { topicId: string; userId: string }) => {
  const { data, isLoading, isError, error, refetch } = useHelpLiveAnswer(topicId, userId, true)

  if (isLoading) {
    return (
      <div className='flex flex-col gap-2 rounded-xl border border-border p-3'>
        <div className='h-3.5 w-4/5 animate-pulse rounded bg-card' />
        <div className='h-3.5 w-1/2 animate-pulse rounded bg-card' />
      </div>
    )
  }
  // Hidden since the menu loaded: the written answer is enough.
  if (isError && isHelpTopicGone(error)) return null
  if (isError || !data) {
    return (
      <p className='text-xs text-neutral-10'>
        We couldn’t load your account details.{' '}
        <button type='button' onClick={() => void refetch()} className='font-semibold text-black underline'>
          Try again
        </button>
      </p>
    )
  }
  if (data.lines.length === 0) return null

  return (
    <div
      className={classNames(
        'flex gap-2.5 rounded-xl border p-3 text-sm',
        TONE_CLASS[data.tone] ?? TONE_CLASS.NONE,
      )}
    >
      <span
        aria-hidden
        className={classNames('mt-1.5 h-2 w-2 shrink-0 rounded-full', TONE_DOT[data.tone] ?? TONE_DOT.NONE)}
      />
      <div className='flex min-w-0 flex-col gap-1 break-words'>
        {data.lines.map((line, i) => (
          <p key={i}>{line}</p>
        ))}
      </div>
    </div>
  )
}

const AgentSection = ({
  topic,
  replyTimeNote,
  signedIn,
  onSignIn,
  onStarted,
  onTopicGone,
}: {
  topic: HelpTopic | null
  replyTimeNote: string
  signedIn: boolean
  onSignIn: () => void
  onStarted: (conversation: ChatConversation) => void
  onTopicGone: () => void
}) => {
  const queryClient = useQueryClient()
  const [message, setMessage] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const needsMessage = !topic
  const canSend = !sending && (!needsMessage || !!message.trim())

  const send = async () => {
    if (!canSend) return
    setSending(true)
    setError('')
    const text = message.trim()
    try {
      const { conversation } = await startAgentChat(
        topic
          ? { topicId: topic.id, ...(text ? { message: text } : {}) }
          : { message: text },
      )
      void queryClient.invalidateQueries({ queryKey: CHAT_SUMMARY_KEY })
      void queryClient.invalidateQueries({ queryKey: CHAT_CONVERSATIONS_KEY })
      onStarted(conversation)
    } catch (err) {
      setSending(false)
      if (isHelpTopicGone(err)) {
        // Hidden since the menu loaded: reload it and go back to the list.
        void queryClient.invalidateQueries({ queryKey: HELP_MENU_KEY })
        onTopicGone()
        return
      }
      setError(
        isAxiosError(err) && typeof err.response?.data?.message === 'string'
          ? err.response.data.message
          : 'Couldn’t reach the team just now. Please try again.',
      )
    }
  }

  return (
    <div className='flex flex-col gap-3 rounded-2xl bg-card p-4'>
      <div className='flex items-center gap-2'>
        <span className='flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-black text-white'>
          <HugeiconsIcon icon={CustomerSupportIcon} size={16} />
        </span>
        <div className='flex min-w-0 flex-col'>
          <span className='text-sm font-semibold text-black'>Talk to an agent</span>
          {replyTimeNote && <span className='text-xs text-neutral-10'>{replyTimeNote}</span>}
        </div>
      </div>

      {!signedIn ? (
        <>
          <p className='text-xs text-neutral-10'>
            Sign in to chat with our team. We’ll keep the conversation on your account.
          </p>
          <button
            type='button'
            onClick={onSignIn}
            className='w-full cursor-pointer rounded-full bg-black py-3 text-sm font-semibold text-white'
          >
            Sign in
          </button>
        </>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            void send()
          }}
          className='flex flex-col gap-3'
        >
          <textarea
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            rows={3}
            maxLength={MAX_CHARS}
            required={needsMessage}
            autoFocus={needsMessage}
            placeholder={needsMessage ? 'Tell us what you need help with' : 'Anything to add? (optional)'}
            aria-label={needsMessage ? 'What do you need help with?' : 'Anything to add?'}
            className='w-full resize-none rounded-xl border border-border bg-white px-3 py-2 text-sm text-black outline-none focus:border-black placeholder:text-placeholder'
          />
          {topic && (
            <p className='-mt-1 text-[11px] text-neutral-10'>
              The agent will see your issue and what you were shown here.
            </p>
          )}
          {error && (
            <p className='flex items-center gap-1.5 text-xs text-error'>
              <HugeiconsIcon icon={Alert02Icon} size={14} />
              {error}
            </p>
          )}
          <button
            type='submit'
            disabled={!canSend}
            className='w-full cursor-pointer rounded-full bg-black py-3 text-sm font-semibold text-white transition-opacity disabled:cursor-default disabled:opacity-40'
          >
            {sending ? 'Connecting…' : 'Talk to an agent'}
          </button>
        </form>
      )}
    </div>
  )
}

export default HelpTopicView
