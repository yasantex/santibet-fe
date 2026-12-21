import { useNavigate } from 'react-router'
import { HugeiconsIcon } from '@hugeicons/react'
import { Clock01Icon } from '@hugeicons/core-free-icons'

/**
 * Shown in place of a daily question's page once today's round has closed:
 * the event leaves the feed until tomorrow's round opens, so its page would
 * otherwise break.
 */
const RoundClosed = ({
  title,
  categorySlug,
}: {
  title?: string
  categorySlug?: string
}) => {
  const navigate = useNavigate()
  return (
    <div className='flex flex-col items-center gap-4 py-20 text-center'>
      <span className='flex h-14 w-14 items-center justify-center rounded-full bg-card'>
        <HugeiconsIcon icon={Clock01Icon} size={26} />
      </span>
      {title && <p className='max-w-md text-base font-semibold text-black'>{title}</p>}
      <p className='max-w-sm text-sm text-neutral-10'>
        Today’s round has closed, come back tomorrow.
      </p>
      <button
        type='button'
        onClick={() => navigate(categorySlug ? `/category/${categorySlug}` : '/')}
        className='rounded-full bg-brand-green px-5 py-2 text-sm font-semibold text-black'
      >
        {categorySlug ? 'More in this category' : 'Back to markets'}
      </button>
    </div>
  )
}

export default RoundClosed
