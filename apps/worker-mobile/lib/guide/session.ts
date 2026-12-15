import { matchGuideTopic } from '@/lib/guide/search';
import { getGuideTopic, type GuideTopicId } from '@/lib/guide/topics';

export type GuideMessage =
  | { id: string; role: 'assistant'; kind: 'greeting' }
  | { id: string; role: 'assistant'; kind: 'fallback' }
  | { id: string; role: 'assistant'; kind: 'blocked' }
  | {
      id: string;
      role: 'assistant';
      kind: 'topic';
      topicId: GuideTopicId;
      stepIndex: number;
    }
  | { id: string; role: 'user'; kind: 'user'; text: string };

type GuideSessionState = {
  userId: string | null;
  messages: GuideMessage[];
};

let sequence = 0;
let state: GuideSessionState = {
  userId: null,
  messages: [],
};

const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

function nextId(): string {
  sequence += 1;
  return `guide-${sequence}`;
}

export function greetingMessage(): GuideMessage {
  return { id: 'guide-greeting', role: 'assistant', kind: 'greeting' };
}

export function getGuideSessionSnapshot(): GuideSessionState {
  return state;
}

export function subscribeGuideSession(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Drop the previous worker's transcript when the signed-in user changes. */
export function syncGuideSessionUser(userId: string | null): void {
  if (state.userId === userId) {
    if (state.messages.length === 0) {
      state = { userId, messages: [greetingMessage()] };
      emit();
    }
    return;
  }
  state = { userId, messages: [greetingMessage()] };
  emit();
}

export function resetGuideSessionForTests(): void {
  sequence = 0;
  state = { userId: null, messages: [] };
  emit();
}

function commit(messages: GuideMessage[]): void {
  state = { ...state, messages };
  emit();
}

export function restartGuide(): void {
  commit([greetingMessage()]);
}

export function openGuideTopic(topicId: GuideTopicId, userText: string): void {
  commit([
    ...state.messages,
    { id: nextId(), role: 'user', kind: 'user', text: userText },
    { id: nextId(), role: 'assistant', kind: 'topic', topicId, stepIndex: 0 },
  ]);
}

export function showGuideBlocked(): void {
  commit([
    ...state.messages,
    { id: nextId(), role: 'assistant', kind: 'blocked' },
  ]);
}

export type GuideAskResult = 'topic' | 'fallback' | 'ignored';

export function askGuide(text: string): GuideAskResult {
  const trimmed = text.trim();
  if (!trimmed) return 'ignored';
  const topicId = matchGuideTopic(trimmed);
  if (!topicId) {
    commit([
      ...state.messages,
      { id: nextId(), role: 'user', kind: 'user', text: trimmed },
      { id: nextId(), role: 'assistant', kind: 'fallback' },
    ]);
    return 'fallback';
  }
  openGuideTopic(topicId, trimmed);
  return 'topic';
}

export function moveGuideStep(messageId: string, delta: number): void {
  const messages = state.messages.map((message) => {
    if (message.role !== 'assistant' || message.kind !== 'topic' || message.id !== messageId) {
      return message;
    }
    const count = getGuideTopic(message.topicId).stepKeys.length;
    const stepIndex = Math.min(count - 1, Math.max(0, message.stepIndex + delta));
    return { ...message, stepIndex };
  });
  commit(messages);
}
