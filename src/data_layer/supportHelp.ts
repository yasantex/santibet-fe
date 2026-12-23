import { useQuery } from '@tanstack/react-query'
import axios from 'axios'
import { Cookies } from 'react-cookie'
import { apiClient } from './utils'
import type {
  HelpAgentRequest,
  HelpAgentResponse,
  HelpLiveAnswer,
  HelpMenu,
} from '../types/supportHelp.types'

/**
 * The support help menu (see SupportHome). The menu is public, so it goes
 * straight through `apiClient` rather than `useSantiBetQuery`, which waits
 * for a token.
 */

export const HELP_MENU_KEY = ['support', 'help', 'menu'] as const
export const helpLiveKey = (topicId: string, userId: string) =>
  ['support', 'help', 'live', topicId, userId] as const

export const isHelpTopicGone = (error: unknown) =>
  axios.isAxiosError(error) &&
  error.response?.status === 404 &&
  error.response.data?.code === 'HELP_TOPIC_NOT_FOUND'

const authHeaders = () => {
  const token = new Cookies().get('token')
  return typeof token === 'string' && token ? { Authorization: `Bearer ${token}` } : {}
}

export const useHelpMenu = () =>
  useQuery({
    queryKey: HELP_MENU_KEY,
    queryFn: async () => {
      try {
        return (await apiClient.get<HelpMenu>('/support/help')).data
      } catch (error) {
        // Endpoint not deployed yet: same as no menu.
        if (axios.isAxiosError(error) && error.response?.status === 404) {
          return { data: [], replyTimeNote: '' } satisfies HelpMenu
        }
        throw error
      }
    },
    staleTime: 60_000,
    retry: 2,
  })

/** The signed-in player's own details for a topic. Always fresh: it's their money. */
export const useHelpLiveAnswer = (topicId: string, userId: string | null, enabled: boolean) =>
  useQuery({
    queryKey: helpLiveKey(topicId, userId ?? ''),
    queryFn: async () =>
      (
        await apiClient.get<HelpLiveAnswer>(
          `/support/help/topics/${encodeURIComponent(topicId)}/live`,
          { headers: authHeaders() },
        )
      ).data,
    enabled: enabled && !!userId,
    staleTime: 0,
    retry: (count, error) => !isHelpTopicGone(error) && count < 1,
  })

/** Starts a new chat with a person (never the AI assistant). */
export const startAgentChat = async (body: HelpAgentRequest) =>
  (
    await apiClient.post<HelpAgentResponse>('/support/help/agent', body, {
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
    })
  ).data
