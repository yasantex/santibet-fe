import { useState } from 'react'
import { useNavigate } from 'react-router'
import { useQueryClient } from '@tanstack/react-query'
import { Button } from '../globals/Button'
import { FormInput } from '../globals/FormInput'
import ModalComponent from '../globals/ModalComponent'
import {
  TOURNAMENTS_KEY,
  tournamentError,
  useJoinTournament,
} from '../../data_layer/tournaments'
import { useUpdateLeaderboardProfile } from '../../data_layer/points'
import { HANDLE_PATTERN, handleErrorMessage } from '../../utils/points'
import { accountRefusalText } from '../../utils/accountRefusal'
import { VERIFY_CONTACT_PATH } from '../../hooks/useVerificationStatus'
import { showSuccessToast, showWarningToast } from '../../utils/toastUtils'

/**
 * Joins a tournament. A player with no leaderboard name is asked for one
 * here (the same name as the points boards), then joined straight away.
 */
const JoinTournamentButton = ({
  slug,
  className = '',
  size = 'large',
}: {
  slug: string
  className?: string
  size?: 'medium' | 'large'
}) => {
  const qc = useQueryClient()
  const navigate = useNavigate()
  const { mutateAsync: join, isPending } = useJoinTournament(slug)
  const { mutateAsync: saveHandle, isPending: savingHandle } =
    useUpdateLeaderboardProfile()
  const [askHandle, setAskHandle] = useState(false)
  const [handle, setHandle] = useState('')
  const [handleError, setHandleError] = useState('')

  const tryJoin = async () => {
    try {
      await join()
      showSuccessToast('You’re in! Your free credits are ready.')
      return true
    } catch (err) {
      const { code, data } = tournamentError(err)
      switch (code) {
        case 'HANDLE_REQUIRED':
          setAskHandle(true)
          break
        case 'CONTACT_NOT_VERIFIED':
          showWarningToast('Verify your phone or email first.')
          navigate(VERIFY_CONTACT_PATH)
          break
        case 'ALREADY_JOINED':
          void qc.invalidateQueries({ queryKey: TOURNAMENTS_KEY })
          break
        case 'TOURNAMENT_NOT_RUNNING':
          showWarningToast('This tournament has ended.')
          void qc.invalidateQueries({ queryKey: TOURNAMENTS_KEY })
          break
        default:
          showWarningToast(
            accountRefusalText(data) ??
              (data?.message as string | undefined) ??
              'We couldn’t join you. Try again.',
          )
      }
      return false
    }
  }

  const submitHandle = async (e: React.FormEvent) => {
    e.preventDefault()
    const value = handle.trim()
    if (!HANDLE_PATTERN.test(value)) {
      setHandleError('Use 3–20 letters, numbers or underscores.')
      return
    }
    setHandleError('')
    try {
      await saveHandle({ optIn: true, handle: value })
    } catch (err) {
      const { code, data } = tournamentError(err)
      setHandleError(
        handleErrorMessage(code ?? undefined) ??
          (data?.message as string | undefined) ??
          'We couldn’t save that name. Try again.',
      )
      return
    }
    if (await tryJoin()) setAskHandle(false)
  }

  return (
    <>
      <Button
        type='button'
        variation='primary'
        size={size}
        text='Join for free'
        className={className}
        loading={isPending}
        disabled={isPending}
        onClick={() => void tryJoin()}
      />
      <ModalComponent
        open={askHandle}
        handleClose={() => setAskHandle(false)}
        title='Choose a leaderboard name'
        subtitle='This is how other players see you on the boards. Shown instead of your real name.'
        className='w-[92%]! max-w-md'
      >
        <form onSubmit={submitHandle} className='flex flex-col gap-3 pt-2'>
          <FormInput
            type='text'
            name='handle'
            value={handle}
            hasTitle
            title='Leaderboard name'
            placeholder='e.g. naija_oracle'
            onChange={(e) => {
              setHandle(e.target.value)
              setHandleError('')
            }}
            onBlur={() => {}}
            errors={handleError}
          />
          <Button
            type='submit'
            variation='primary'
            size='large'
            text='Save and join'
            loading={savingHandle || isPending}
            disabled={savingHandle || isPending}
          />
        </form>
      </ModalComponent>
    </>
  )
}

export default JoinTournamentButton
