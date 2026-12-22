import type { SendMessageResponse } from './supportChat.types'

/**
 * The support help menu: common issues players pick from before chatting.
 * Edited by support in the back office.
 */

export interface HelpTopic {
  id: string
  title: string
  /** Plain text. */
  answer: string
  /** Set when the topic can also show the player's own details, e.g. "LATEST_DEPOSIT". */
  liveAnswer: string | null
  /** Show "Talk to an agent" straight away rather than after "Did this help?" → No. */
  agentAtOnce: boolean
}

/** GET /support/help — public. */
export interface HelpMenu {
  data: HelpTopic[]
  /** e.g. "We usually reply within a few hours." */
  replyTimeNote: string
}

/** Colour only. NONE = nothing to show, e.g. no deposits yet. */
export type HelpLiveTone = 'OK' | 'WAITING' | 'PROBLEM' | 'NONE'

/** GET /support/help/topics/:id/live — the signed-in player's own details. */
export interface HelpLiveAnswer {
  kind: string
  tone: HelpLiveTone
  /** Already plain English; one per line. */
  lines: string[]
}

/**
 * POST /support/help/agent. From a topic, `message` is optional; from
 * "Something else" it is required. Always a new chat with a person.
 */
export type HelpAgentRequest =
  | { topicId: string; message?: string }
  | { topicId?: undefined; message: string }

export type HelpAgentResponse = SendMessageResponse
