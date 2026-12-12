import { useSearchParams } from 'react-router'
import {
  isLobbyBetTab,
  lobbyBetParam,
  type LobbyBetTab,
} from '../utils/betKind'

/**
 * The market lists' bet-type tab, kept in `?bet=` so a link or Back lands
 * on the same tab. `betType` is the API param for it (none on All).
 */
const useLobbyBetTab = () => {
  const [searchParams, setSearchParams] = useSearchParams()
  const raw = searchParams.get('bet')
  const tab: LobbyBetTab = isLobbyBetTab(raw) ? raw : 'all'
  const setTab = (next: LobbyBetTab) =>
    setSearchParams(
      (prev) => {
        const params = new URLSearchParams(prev)
        if (next === 'all') params.delete('bet')
        else params.set('bet', next)
        return params
      },
      { replace: true },
    )
  return { tab, setTab, betType: lobbyBetParam(tab) }
}

export default useLobbyBetTab
