/**
 * In-house live chat (replaced Chatwoot). See santibet-be docs/SUPPORT_LIVE_CHAT.md.
 */

export type ConversationStatus = 'OPEN' | 'PENDING' | 'RESOLVED'
export type ConversationSource = 'CHAT' | 'REPORT' | 'AGENT'
export type MessageSender = 'USER' | 'AGENT' | 'SYSTEM' | 'ASSISTANT'
/** ACTIVE = the AI assistant is answering; HANDED_OFF = a person has it; OFF = never AI. */
export type AssistantState = 'ACTIVE' | 'HANDED_OFF' | 'OFF'

/** ACTIVE = the menu bot has the chat (buttons only); DONE = it has stepped aside; null = never had it. */
export type MenuBotState = 'ACTIVE' | 'DONE'
/** Who answers a new chat: the menu bot, the AI assistant, or the support team. */
export type NewChatHandler = 'BOT' | 'AI' | 'PEOPLE'

/** A button under a menu bot message. Tapping it sends `label`, with `id` in the context. */
export interface ChatOption {
  id: string
  label: string
  /** e.g. "TOPIC", "AGENT". */
  action: string
}

export interface ChatConversation {
  id: string
  /** e.g. "SB-10423" — what the player quotes back. */
  ticketNumber: string
  /** OPEN = with support, PENDING = waiting on the player, RESOLVED = done. */
  status: ConversationStatus
  source: ConversationSource
  subject: string | null
  /** First name of the agent handling it. */
  agentName: string | null
  assistantState: AssistantState
  /** The AI assistant's display name, e.g. "Santi". */
  assistantName: string
  menuBotState?: MenuBotState | null
  /** The AI has run out of ways to help, so the player may ask for a person.
   *  Missing on a backend that doesn't judge it yet. */
  canAskForPerson?: boolean
  lastMessageAt: string
  lastMessagePreview: string | null
  lastMessageSender: MessageSender | null
  /** Agent replies the player has not seen. */
  unreadCount: number
  rating: number | null
  resolvedAt: string | null
  createdAt: string
}

export interface ChatMessage {
  id: string
  conversationId: string
  sender: MessageSender
  body: string
  agentName: string | null
  /** The menu bot's buttons; null on every other message. */
  options?: ChatOption[] | null
  createdAt: string
}

/** A message on screen: sent, or still on its way (optimistic) / failed. */
export interface DisplayMessage extends ChatMessage {
  clientMessageId?: string
  /** What it was sent with, so a retry sends the same. */
  context?: ChatContext
  pending?: boolean
  failed?: boolean
}

export interface ChatSummary {
  active: ChatConversation | null
  unread: number
  /** Whether new chats are answered by the AI assistant first. */
  assistant: { enabled: boolean; name: string }
  /** Missing on a backend without the menu bot. */
  newChat?: NewChatHandler
}

export interface ConversationList {
  data: ChatConversation[]
  nextCursor: string | null
}

export interface MessagePage {
  /** Oldest first. */
  data: ChatMessage[]
  hasMore: boolean
}

export interface ChatContext {
  pageUrl?: string
  userAgent?: string
  marketId?: string
  marketTitle?: string
  /** The menu bot button that was tapped. */
  menuOptionId?: string
}

export interface SendMessageRequest {
  conversationId?: string
  /** Without conversationId: open a fresh conversation even if one is open. */
  startNew?: boolean
  body: string
  clientMessageId?: string
  context?: ChatContext
}

export interface SendMessageResponse {
  conversation: ChatConversation
  message: ChatMessage
}

// ── Stream events (on /notifications/stream) ─────────────────────────────────

export interface SupportMessageStreamEvent {
  type: 'support_message'
  conversationId: string
  /** Null when too large to push — re-fetch the thread. */
  message: ChatMessage | null
  unread: number
  at: string
}

export interface SupportTypingStreamEvent {
  type: 'support_typing'
  conversationId: string
  agentName: string | null
  at: string
}

export interface SupportConversationStreamEvent {
  type: 'support_conversation'
  conversationId: string
  status: ConversationStatus
  assistantState?: AssistantState
  menuBotState?: MenuBotState | null
  canAskForPerson?: boolean
  at: string
}

export type SupportStreamEvent =
  | SupportMessageStreamEvent
  | SupportTypingStreamEvent
  | SupportConversationStreamEvent

export type SupportStreamListener = (event: SupportStreamEvent) => void
