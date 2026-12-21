import { useEffect, useState } from 'react'
import { HugeiconsIcon } from '@hugeicons/react'
import {
  Cancel01Icon,
  SquareArrowUp02Icon,
} from '@hugeicons/core-free-icons'

/** Chrome / Edge / Samsung Internet's install event (not in the DOM types). */
interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

const DISMISSED_KEY = 'install-prompt-dismissed-at'
const VISITS_KEY = 'install-prompt-visits'
/** Ask again this long after "Not now". */
const SNOOZE_MS = 14 * 24 * 60 * 60 * 1000
/** Only from the player's second visit: the first belongs to the cookie banner. */
const MIN_VISITS = 2
/** And not the moment the page opens. */
const SHOW_AFTER_MS = 8000

const isStandalone = () =>
  window.matchMedia('(display-mode: standalone)').matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true

/** iPhone / iPad (iPadOS reports itself as a Mac with touch). */
const isIos = () =>
  /iphone|ipad|ipod/i.test(navigator.userAgent) ||
  (/macintosh/i.test(navigator.userAgent) && navigator.maxTouchPoints > 1)

const snoozed = () => {
  const at = Number(localStorage.getItem(DISMISSED_KEY) || 0)
  return Date.now() - at < SNOOZE_MS
}

/**
 * "Add SantiBet to your home screen", on phones only. Android browsers that
 * support it get an Install button (the browser's own dialog); iOS has no such
 * dialog, so it shows the two taps instead. Hidden once installed, and for two
 * weeks after "Not now".
 */
const InstallPrompt = () => {
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null)
  const [mode, setMode] = useState<'android' | 'ios' | null>(null)

  useEffect(() => {
    if (isStandalone() || snoozed()) return
    const visits = Number(localStorage.getItem(VISITS_KEY) || 0) + 1
    localStorage.setItem(VISITS_KEY, String(visits))
    if (visits < MIN_VISITS) return

    let timer: number | undefined
    const onPrompt = (e: Event) => {
      e.preventDefault()
      setDeferred(e as BeforeInstallPromptEvent)
      timer = window.setTimeout(() => setMode('android'), SHOW_AFTER_MS)
    }
    const onInstalled = () => setMode(null)
    window.addEventListener('beforeinstallprompt', onPrompt)
    window.addEventListener('appinstalled', onInstalled)
    if (isIos()) timer = window.setTimeout(() => setMode('ios'), SHOW_AFTER_MS)
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt)
      window.removeEventListener('appinstalled', onInstalled)
      window.clearTimeout(timer)
    }
  }, [])

  if (!mode) return null

  const dismiss = () => {
    localStorage.setItem(DISMISSED_KEY, String(Date.now()))
    setMode(null)
  }
  const install = async () => {
    if (!deferred) return
    await deferred.prompt()
    const { outcome } = await deferred.userChoice
    setDeferred(null)
    if (outcome === 'accepted') setMode(null)
    else dismiss()
  }

  return (
    <div
      role='dialog'
      aria-label='Add SantiBet to your home screen'
      className='fixed right-20 bottom-20 left-3 z-40 flex items-start gap-3 rounded-2xl border border-border bg-white p-3 shadow-xl md:hidden'
    >
      <img
        src='/icons/icon-192.png'
        alt=''
        className='h-10 w-10 shrink-0 rounded-xl'
      />
      <div className='flex min-w-0 flex-1 flex-col gap-1'>
        <p className='text-sm font-semibold text-black'>Get the SantiBet app</p>
        {mode === 'android' ? (
          <>
            <p className='text-xs text-neutral-10'>
              Add it to your home screen. It opens full screen, like an app.
            </p>
            <button
              type='button'
              onClick={install}
              className='mt-1 w-fit cursor-pointer rounded-full bg-black px-4 py-1.5 text-xs font-semibold text-white'
            >
              Install
            </button>
          </>
        ) : (
          <p className='text-xs leading-relaxed text-neutral-10'>
            Tap{' '}
            <HugeiconsIcon
              icon={SquareArrowUp02Icon}
              size={14}
              className='inline align-text-bottom text-black'
            />{' '}
            <span className='font-semibold text-black'>Share</span>, then{' '}
            <span className='font-semibold text-black'>Add to Home Screen</span>.
          </p>
        )}
      </div>
      <button
        type='button'
        aria-label='Not now'
        title='Not now'
        onClick={dismiss}
        className='shrink-0 cursor-pointer text-neutral-10 hover:text-black'
      >
        <HugeiconsIcon icon={Cancel01Icon} size={18} />
      </button>
    </div>
  )
}

export default InstallPrompt
