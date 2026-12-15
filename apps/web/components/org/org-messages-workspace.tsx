'use client';

import {
  applyOptimisticReaction,
  canDeleteMessage,
  canReactToMessage,
  clampMessageDraft,
  filterConversationsByQuery,
  insertTextAtSelection,
  mergeMessagePage,
  mergeReactionSummaries,
  messagePreview,
  messagingChannelName,
  messagingClockLabel,
  messagingDayLabel,
  messagingInboxTime,
  messagingInitials,
  normalizeMessageBody,
  ORG_WORKER_MESSAGE_MAX_LENGTH,
  ORG_WORKER_REACTION_EMOJI,
  ORG_WORKER_REACTION_KEYS,
  shouldSeparateMessagingDay,
  shouldShowMessagingSender,
  subscribeMessagingRealtime,
  subscribeReactionBroadcast,
  sumConversationUnread,
  unicodeCharLength,
  unreadBadgeLabel,
  workerRoleLabelForMessaging,
  type OrgWorkerConversationSummary,
  type OrgWorkerMessageReactionSummary,
  type OrgWorkerMessageRow,
  type OrgWorkerReactionKey,
} from '@bridge-hive/domain';
import {
  MessageSquare,
  RefreshCw,
  Search,
  SendHorizonal,
  ShieldCheck,
  Smile,
  Trash2,
} from 'lucide-react';
import dynamic from 'next/dynamic';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { useOrgMessagingAlerts } from '@/components/org/org-messaging-alerts-provider';
import {
  areOrgMessagingDeletesUnavailable,
  clearOrgConversation,
  deleteOrgMessage,
} from '@/lib/org-messaging-deletion';
import { shouldMarkConversationRead } from '@/lib/org-messaging-alerts';
import {
  areOrgMessagingReactionsUnavailable,
  clearOrgMessageReaction,
  listOrgMessageReactionSummaries,
  setOrgMessageReaction,
} from '@/lib/org-messaging-reactions';
import { orgMessagesCopy, type OrgMessagesLocale } from '@/lib/org-messages-i18n';
import { createClient } from '@/lib/supabase/client';
import { cn } from '@/lib/utils';

const ComposerEmojiPopover = dynamic(
  () =>
    import('@/components/org/composer-emoji-popover').then(
      (mod) => mod.ComposerEmojiPopover,
    ),
  { ssr: false },
);

type Props = {
  organizationId: string;
  currentUserId: string;
  locale?: OrgMessagesLocale;
  initialConversationId?: string | null;
};

type LocalMessage = OrgWorkerMessageRow & {
  localStatus?: 'pending' | 'failed' | 'sent';
};

function parseConversations(value: unknown): OrgWorkerConversationSummary[] {
  if (!Array.isArray(value)) return [];
  return value.filter((row): row is OrgWorkerConversationSummary => {
    if (!row || typeof row !== 'object') return false;
    const c = row as Partial<OrgWorkerConversationSummary>;
    return typeof c.id === 'string' && typeof c.workerId === 'string';
  });
}

function parseMessages(value: unknown): OrgWorkerMessageRow[] {
  if (!Array.isArray(value)) return [];
  return value.filter((row): row is OrgWorkerMessageRow => {
    if (!row || typeof row !== 'object') return false;
    const m = row as Partial<OrgWorkerMessageRow>;
    return (
      typeof m.id === 'string' &&
      typeof m.body === 'string' &&
      typeof m.clientMessageId === 'string' &&
      typeof m.createdAt === 'string'
    );
  });
}

function WorkerAvatar({
  name,
  size = 'md',
  tone = 'navy',
}: {
  name: string;
  size?: 'sm' | 'md' | 'lg';
  tone?: 'navy' | 'teal' | 'honey';
}) {
  const dim =
    size === 'lg' ? 'h-11 w-11 text-[13px]' : size === 'sm' ? 'h-8 w-8 text-[11px]' : 'h-10 w-10 text-xs';
  const gradient =
    tone === 'teal'
      ? 'from-[#0e4a5c] via-[#148a96] to-[#16a6b6]'
      : tone === 'honey'
        ? 'from-[#0b2a43] via-[#123a5c] to-[#c99212]'
        : 'from-[#071d30] via-[#0b2a43] to-[#0e4a5c]';

  return (
    <span
      aria-hidden
      className={cn(
        'relative inline-flex shrink-0 items-center justify-center rounded-xl bg-gradient-to-br font-semibold tracking-[0.04em] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.18),0_8px_16px_rgba(7,29,48,0.18)] ring-1 ring-white/20',
        dim,
        gradient,
      )}
    >
      {messagingInitials(name, 'W')}
    </span>
  );
}

export function OrgMessagesWorkspace({
  organizationId,
  currentUserId,
  locale = 'en',
  initialConversationId = null,
}: Props) {
  const copy = orgMessagesCopy(locale);
  const supabase = useMemo(() => createClient(), []);
  const alerts = useOrgMessagingAlerts();
  const useSharedAlerts = Boolean(
    alerts?.enabled && alerts.organizationId === organizationId,
  );

  const [localConversations, setLocalConversations] = useState<
    OrgWorkerConversationSummary[]
  >([]);
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(initialConversationId);
  const [messages, setMessages] = useState<LocalMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [localInboxLoading, setLocalInboxLoading] = useState(true);
  const [threadLoading, setThreadLoading] = useState(false);
  const [localInboxError, setLocalInboxError] = useState<string | null>(null);
  const [threadError, setThreadError] = useState<string | null>(null);
  const [online, setOnline] = useState(true);
  const [reactionSummaries, setReactionSummaries] = useState<
    Record<string, OrgWorkerMessageReactionSummary>
  >({});
  const [reactionsEnabled, setReactionsEnabled] = useState(true);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [reactMenuFor, setReactMenuFor] = useState<string | null>(null);
  const [deletesEnabled, setDeletesEnabled] = useState(
    () => !areOrgMessagingDeletesUnavailable(),
  );
  const [pendingDelete, setPendingDelete] = useState<
    { kind: 'message'; id: string } | { kind: 'chat'; id: string } | null
  >(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const composerRef = useRef<HTMLTextAreaElement | null>(null);
  const messagesRef = useRef<LocalMessage[]>([]);
  const selectedIdRef = useRef<string | null>(selectedId);
  const threadGenRef = useRef(0);
  const loadThreadRef = useRef<(conversationId: string, opts?: { quiet?: boolean }) => Promise<void>>(
    async () => undefined,
  );
  const loadInboxRef = useRef<() => Promise<void>>(async () => undefined);
  const refreshReactionsRef = useRef<(rows: OrgWorkerMessageRow[]) => Promise<void>>(
    async () => undefined,
  );
  const alertsRef = useRef(alerts);
  const conversationsRef = useRef<OrgWorkerConversationSummary[]>([]);
  const reactionGenRef = useRef<Record<string, number>>({});
  const reactionSnapshotRef = useRef<
    Record<string, OrgWorkerMessageReactionSummary | undefined>
  >({});
  messagesRef.current = messages;
  selectedIdRef.current = selectedId;
  alertsRef.current = alerts;

  const conversations = useSharedAlerts
    ? alerts!.conversations
    : localConversations;
  conversationsRef.current = conversations;

  const setConversations = useCallback(
    (
      updater:
        | OrgWorkerConversationSummary[]
        | ((
            prev: OrgWorkerConversationSummary[],
          ) => OrgWorkerConversationSummary[]),
    ) => {
      const shared = alertsRef.current;
      if (useSharedAlerts && shared) {
        shared.patchConversations((prev) =>
          typeof updater === 'function' ? updater(prev) : updater,
        );
        return;
      }
      setLocalConversations(updater);
    },
    [useSharedAlerts],
  );

  const inboxLoading = useSharedAlerts
    ? alerts!.unreadStatus === 'loading' ||
      (alerts!.unreadStatus === 'idle' && conversations.length === 0)
    : localInboxLoading;
  const inboxError = useSharedAlerts
    ? alerts!.unreadStatus === 'error'
      ? copy.retry
      : null
    : localInboxError;

  const filtered = useMemo(
    () => filterConversationsByQuery(conversations, query),
    [conversations, query],
  );
  const selected = conversations.find((c) => c.id === selectedId) ?? null;
  const unreadTotal = useMemo(
    () =>
      useSharedAlerts ? alerts!.unreadTotal : sumConversationUnread(conversations),
    [alerts, conversations, useSharedAlerts],
  );
  const unreadLabel = unreadBadgeLabel(unreadTotal);
  const draftLength = unicodeCharLength(draft);
  const canSend = draft.trim().length > 0 && online;
  const showDraftMeter = draftLength >= ORG_WORKER_MESSAGE_MAX_LENGTH - 200;

  useEffect(() => {
    const el = composerRef.current;
    if (!el) return;
    // Grow inside the fixed shell only — outer panel height stays locked.
    el.style.height = '40px';
    const next = Math.min(Math.max(el.scrollHeight, 40), 112);
    el.style.height = `${next}px`;
  }, [draft]);

  useEffect(() => {
    if (initialConversationId) setSelectedId(initialConversationId);
  }, [initialConversationId]);

  const setFocusedConversationId = alerts?.setFocusedConversationId;
  useEffect(() => {
    if (!useSharedAlerts || !setFocusedConversationId) return;
    setFocusedConversationId(selectedId);
    return () => {
      setFocusedConversationId(null);
    };
  }, [selectedId, setFocusedConversationId, useSharedAlerts]);

  const loadInbox = useCallback(async () => {
    const shared = alertsRef.current;
    if (useSharedAlerts && shared) {
      await shared.refreshInbox();
      return;
    }
    setLocalInboxLoading(true);
    setLocalInboxError(null);
    const { data, error } = await supabase.rpc(
      'list_org_worker_conversations' as never,
      {
        p_organization_id: organizationId,
        p_limit: 100,
      } as never,
    );
    if (error) {
      setLocalInboxError(error.message);
      setLocalConversations([]);
    } else {
      setLocalConversations(parseConversations(data));
    }
    setLocalInboxLoading(false);
  }, [organizationId, supabase, useSharedAlerts]);
  loadInboxRef.current = loadInbox;

  const refreshReactions = useCallback(
    async (rows: OrgWorkerMessageRow[]) => {
      if (!reactionsEnabled || areOrgMessagingReactionsUnavailable()) {
        if (areOrgMessagingReactionsUnavailable()) setReactionsEnabled(false);
        return;
      }
      const ids = rows.filter((row) => canReactToMessage(row)).map((row) => row.id);
      if (!ids.length) return;
      const result = await listOrgMessageReactionSummaries(supabase, ids);
      if (result.unavailable) {
        setReactionsEnabled(false);
        return;
      }
      if (result.error) return;
      setReactionSummaries((prev) => {
        const merged = mergeReactionSummaries(Object.values(prev), result.data);
        const map: Record<string, OrgWorkerMessageReactionSummary> = { ...prev };
        for (const row of merged) map[row.messageId] = row;
        return map;
      });
    },
    [reactionsEnabled, supabase],
  );
  refreshReactionsRef.current = refreshReactions;

  const loadThread = useCallback(
    async (conversationId: string, opts?: { quiet?: boolean }) => {
      const generation = ++threadGenRef.current;
      const quiet =
        opts?.quiet === true ||
        (selectedIdRef.current === conversationId && messagesRef.current.length > 0);
      if (!quiet) {
        setThreadLoading(true);
      }
      setThreadError(null);
      const { data, error } = await supabase.rpc(
        'list_org_worker_messages' as never,
        {
          p_conversation_id: conversationId,
          p_before_created_at: null,
          p_before_id: null,
          p_limit: 80,
        } as never,
      );
      if (generation !== threadGenRef.current) return;
      if (error) {
        setThreadError(error.message);
        if (!quiet) setMessages([]);
      } else {
        const rows = parseMessages(data);
        setMessages((prev) => {
          const pendingLocal = prev.filter(
            (m) =>
              m.conversationId === conversationId &&
              (m.localStatus === 'pending' || m.localStatus === 'failed'),
          );
          return mergeMessagePage(pendingLocal, rows) as LocalMessage[];
        });
        void refreshReactionsRef.current(rows);
        const latest = rows[rows.length - 1];
        const tabVisible =
          typeof document === 'undefined'
            ? true
            : document.visibilityState === 'visible';
        const unreadAlready =
          conversationsRef.current.find((c) => c.id === conversationId)
            ?.unreadCount ?? 0;
        if (
          latest &&
          unreadAlready > 0 &&
          shouldMarkConversationRead({
            conversationId,
            selectedConversationId: selectedIdRef.current,
            tabVisible,
          })
        ) {
          await supabase.rpc(
            'mark_org_worker_conversation_read' as never,
            {
              p_conversation_id: conversationId,
              p_message_id: latest.id,
            } as never,
          );
          if (generation !== threadGenRef.current) return;
          const shared = alertsRef.current;
          if (useSharedAlerts && shared) {
            shared.applyLocalRead(conversationId);
          } else {
            setLocalConversations((prev) => {
              const current = prev.find((c) => c.id === conversationId);
              if (!current || current.unreadCount === 0) return prev;
              return prev.map((c) =>
                c.id === conversationId ? { ...c, unreadCount: 0 } : c,
              );
            });
          }
        }
      }
      if (generation === threadGenRef.current) {
        setThreadLoading(false);
      }
    },
    [supabase, useSharedAlerts],
  );
  loadThreadRef.current = loadThread;

  useEffect(() => {
    if (useSharedAlerts) return;
    void loadInbox();
  }, [loadInbox, useSharedAlerts]);

  useEffect(() => {
    if (!selectedId) {
      setMessages([]);
      setReactionSummaries({});
      setReactMenuFor(null);
      setThreadLoading(false);
      return;
    }
    void loadThreadRef.current(selectedId, { quiet: false });
  }, [selectedId]);

  useEffect(() => {
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    setOnline(typeof navigator === 'undefined' ? true : navigator.onLine);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState !== 'visible') return;
      if (!selectedIdRef.current) return;
      void loadThreadRef.current(selectedIdRef.current, { quiet: true });
    };
    window.addEventListener('visibilitychange', onVisibility);
    return () => window.removeEventListener('visibilitychange', onVisibility);
  }, []);

  useEffect(() => {
    if (!selectedId) return;
    let debounceTimer: ReturnType<typeof setTimeout> | null = null;
    const channelName = messagingChannelName('org-thread', {
      organizationId,
      conversationId: selectedId,
    });
    const messagesSub = subscribeMessagingRealtime({
      client: supabase,
      channelName,
      table: 'organization_worker_messages',
      filter: `conversation_id=eq.${selectedId}`,
      // INSERT for new messages, UPDATE when a sender deletes one.
      event: '*',
      onChange: () => {
        if (debounceTimer) clearTimeout(debounceTimer);
        debounceTimer = setTimeout(() => {
          void loadThreadRef.current(selectedId, { quiet: true });
        }, 180);
      },
      onSubscribed: () => {
        void loadThreadRef.current(selectedId, { quiet: true });
      },
    });
    const reactionsSub = subscribeReactionBroadcast({
      client: supabase,
      conversationId: selectedId,
      onChange: () => {
        void refreshReactionsRef.current(messagesRef.current);
      },
      onSubscribed: () => {
        void refreshReactionsRef.current(messagesRef.current);
      },
    });
    return () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      messagesSub.unsubscribe();
      reactionsSub.unsubscribe();
    };
  }, [organizationId, selectedId, supabase]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'auto', block: 'end' });
  }, [messages.length, selectedId]);

  const sendMessage = async (clientMessageId: string, body: string) => {
    if (!selectedId) return;
    const { data, error } = await supabase.rpc(
      'send_org_worker_message' as never,
      {
        p_conversation_id: selectedId,
        p_body: body,
        p_client_message_id: clientMessageId,
      } as never,
    );
    if (error) {
      setMessages((prev) =>
        prev.map((m) =>
          m.clientMessageId === clientMessageId
            ? { ...m, localStatus: 'failed' }
            : m,
        ),
      );
      return;
    }
    const server = data as OrgWorkerMessageRow | null;
    if (server && typeof server === 'object' && 'id' in server) {
      setMessages((prev) =>
        mergeMessagePage(
          prev.filter((m) => m.clientMessageId !== clientMessageId),
          [
            {
              id: String((server as OrgWorkerMessageRow).id),
              conversationId: selectedId,
              senderUserId: String(
                (server as { sender_user_id?: string; senderUserId?: string })
                  .senderUserId ??
                  (server as { sender_user_id?: string }).sender_user_id ??
                  currentUserId,
              ),
              senderKind: 'organization_staff',
              body: String((server as OrgWorkerMessageRow).body ?? body),
              clientMessageId,
              createdAt: String(
                (server as { created_at?: string; createdAt?: string }).createdAt ??
                  (server as { created_at?: string }).created_at ??
                  new Date().toISOString(),
              ),
              senderName: copy.you,
              localStatus: 'sent',
            },
          ],
        ) as LocalMessage[],
      );
    } else {
      setMessages((prev) =>
        prev.map((m) =>
          m.clientMessageId === clientMessageId
            ? { ...m, localStatus: 'failed' }
            : m,
        ),
      );
      return;
    }
    void loadInbox();
  };

  const onSend = async () => {
    if (!selectedId) return;
    const normalized = normalizeMessageBody(draft);
    if (!normalized.ok) return;
    const clientMessageId =
      typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? crypto.randomUUID()
        : `tmp-${Date.now()}`;
    const optimistic: LocalMessage = {
      id: `temp-${clientMessageId}`,
      conversationId: selectedId,
      senderUserId: currentUserId,
      senderKind: 'organization_staff',
      body: normalized.body,
      clientMessageId,
      createdAt: new Date().toISOString(),
      senderName: copy.you,
      localStatus: 'pending',
    };
    setMessages((prev) => [...prev, optimistic]);
    setDraft('');
    await sendMessage(clientMessageId, normalized.body);
  };

  const onRetry = async (message: LocalMessage) => {
    setMessages((prev) =>
      prev.map((m) =>
        m.clientMessageId === message.clientMessageId
          ? { ...m, localStatus: 'pending' }
          : m,
      ),
    );
    await sendMessage(message.clientMessageId, message.body);
  };

  const insertEmojiAtCaret = (emoji: string) => {
    const el = composerRef.current;
    const start = el?.selectionStart ?? unicodeCharLength(draft);
    const end = el?.selectionEnd ?? start;
    // Convert UTF-16 offsets to code-point indexes for domain helper.
    const before = draft.slice(0, start);
    const afterEnd = draft.slice(0, end);
    const cpStart = unicodeCharLength(before);
    const cpEnd = unicodeCharLength(afterEnd);
    const next = insertTextAtSelection(draft, emoji, { start: cpStart, end: cpEnd });
    setDraft(next.value);
    requestAnimationFrame(() => {
      const node = composerRef.current;
      if (!node) return;
      node.focus();
      // Approximate caret as UTF-16 by reconstructing from code points.
      const caretStr = Array.from(next.value).slice(0, next.selection.start).join('');
      const caret = caretStr.length;
      node.setSelectionRange(caret, caret);
    });
  };

  const onToggleReaction = async (messageId: string, key: OrgWorkerReactionKey) => {
    if (!reactionsEnabled) return;
    const message = messages.find((row) => row.id === messageId);
    if (!message || !canReactToMessage(message)) return;
    const current = reactionSummaries[messageId];
    const mine = current?.reactions.find((chip) => chip.reactedByMe);
    const desired: OrgWorkerReactionKey | null = mine?.key === key ? null : key;
    const generation = (reactionGenRef.current[messageId] ?? 0) + 1;
    reactionGenRef.current[messageId] = generation;
    reactionSnapshotRef.current[messageId] = current;
    setReactionSummaries((prev) => ({
      ...prev,
      [messageId]: applyOptimisticReaction(prev[messageId], messageId, desired),
    }));
    const result =
      desired == null
        ? await clearOrgMessageReaction(supabase, messageId)
        : await setOrgMessageReaction(supabase, messageId, desired);
    if (reactionGenRef.current[messageId] !== generation) return;
    if (result.unavailable) {
      setReactionsEnabled(false);
    }
    if (result.error || result.unavailable) {
      setReactionSummaries((prev) => {
        const next = { ...prev };
        const snapshot = reactionSnapshotRef.current[messageId];
        if (snapshot) next[messageId] = snapshot;
        else delete next[messageId];
        return next;
      });
      return;
    }
    void refreshReactions(messages.filter((row) => row.id === messageId));
  };

  const confirmDelete = async () => {
    if (!pendingDelete || deleteBusy) return;
    setDeleteBusy(true);
    setDeleteError(null);

    if (pendingDelete.kind === 'message') {
      const messageId = pendingDelete.id;
      const result = await deleteOrgMessage(supabase, messageId);
      if (result.unavailable) setDeletesEnabled(false);
      if (result.error) {
        setDeleteError(result.unavailable ? copy.deleteUnavailable : copy.deleteFailed);
        setDeleteBusy(false);
        return;
      }
      // The server erased the text. Mirror it locally until the refetch lands.
      const deletedAt = new Date().toISOString();
      setMessages((prev) =>
        prev.map((m) => (m.id === messageId ? { ...m, body: '', deletedAt } : m)),
      );
      setReactionSummaries((prev) => {
        const next = { ...prev };
        delete next[messageId];
        return next;
      });
      setPendingDelete(null);
      setDeleteBusy(false);
      void loadInbox();
      return;
    }

    const conversationId = pendingDelete.id;
    const result = await clearOrgConversation(supabase, conversationId);
    if (result.unavailable) setDeletesEnabled(false);
    if (result.error) {
      setDeleteError(result.unavailable ? copy.deleteUnavailable : copy.deleteFailed);
      setDeleteBusy(false);
      return;
    }
    setConversations((prev) => prev.filter((c) => c.id !== conversationId));
    if (selectedId === conversationId) {
      setSelectedId(null);
      setMessages([]);
      setReactionSummaries({});
    }
    setPendingDelete(null);
    setDeleteBusy(false);
    void loadInbox();
  };

  const closeDeleteDialog = () => {
    if (deleteBusy) return;
    setPendingDelete(null);
    setDeleteError(null);
  };

  const selectedName = selected?.workerName?.trim() || 'Worker';
  const selectedRole = selected
    ? workerRoleLabelForMessaging(selected.workerRole, locale)
    : '';

  return (
    <div
      className="bh-org-surface-glass relative grid h-[calc(100dvh-7.5rem)] min-h-[26rem] w-full overflow-hidden max-lg:grid-rows-[minmax(12rem,34%)_minmax(0,1fr)] lg:grid-cols-[minmax(16rem,20rem)_minmax(0,1fr)]"
    >
      <span
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 z-[1] h-px bg-gradient-to-r from-transparent via-white/90 to-transparent"
      />
      <aside className="relative flex min-h-0 flex-col overflow-hidden border-b border-white/45 bg-white/20 backdrop-blur-xl lg:border-b-0 lg:border-r lg:border-white/45">
        <div className="relative overflow-hidden border-b border-white/45 px-4 pb-3.5 pt-4">
          <span
            aria-hidden
            className="bh-orb-drift pointer-events-none absolute -right-8 -top-10 h-28 w-28 rounded-full bg-[#16a6b6]/18 blur-2xl"
          />
          <span
            aria-hidden
            className="bh-orb-drift pointer-events-none absolute -bottom-10 left-6 h-24 w-24 rounded-full bg-[#e4b334]/14 blur-2xl"
            style={{ animationDelay: '-6s' }}
          />
          <div className="relative mb-3 flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-[#ffe27a] via-[#e4b334] to-[#c9920f] text-[#071d30] shadow-[inset_0_1px_0_rgba(255,255,255,0.55),0_8px_16px_rgba(228,179,52,0.28)] ring-1 ring-white/50">
                <MessageSquare className="h-4 w-4" strokeWidth={2.4} aria-hidden />
              </span>
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#0a5f69]">
                  {copy.inboxLabel}
                </p>
                <p className="mt-0.5 truncate text-[15px] font-bold tracking-tight text-[#071d30]">
                  {filtered.length} {copy.conversations}
                  {unreadLabel ? (
                    <span className="ml-2 inline-flex items-center rounded-full border border-white/55 bg-white/55 px-2 py-0.5 text-[10px] font-bold text-[#071d30] backdrop-blur-sm">
                      {unreadLabel} {copy.unread}
                    </span>
                  ) : null}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void loadInbox()}
              className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-white/55 bg-white/45 text-[#071d30] shadow-[inset_0_1px_0_rgba(255,255,255,0.75)] backdrop-blur-md transition hover:-translate-y-0.5 hover:bg-white/65"
              aria-label={copy.retry}
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden />
            </button>
          </div>

          <label className="relative block">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#4a6270]"
              aria-hidden
            />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={copy.searchPlaceholder}
              aria-label={copy.searchPlaceholder}
              className="h-11 w-full rounded-xl border border-white/60 bg-white/50 pl-10 pr-3 text-sm font-medium text-[#071d30] shadow-[inset_0_1px_0_rgba(255,255,255,0.8)] outline-none backdrop-blur-md transition placeholder:text-[#4a6270]/70 focus:ring-2 focus:ring-[#16a6b6]/45"
            />
          </label>

          {!online ? (
            <p className="mt-2 rounded-lg border border-bh-warning/30 bg-bh-warning-soft/80 px-2.5 py-1.5 text-xs font-medium text-[#071d30] backdrop-blur-sm">
              {copy.offline}
            </p>
          ) : null}
          {inboxError ? (
            <button
              type="button"
              className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-bh-danger"
              onClick={() => void loadInbox()}
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden />
              {copy.retry}
            </button>
          ) : null}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-2 py-2">
          {inboxLoading ? (
            <p className="px-3 py-4 text-sm text-bh-muted">{copy.loading}</p>
          ) : filtered.length === 0 ? (
            <div className="m-2 rounded-2xl border border-white/55 bg-white/40 px-5 py-8 text-center shadow-[inset_0_1px_0_rgba(255,255,255,0.75)] backdrop-blur-md">
              <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-[#7adceb] via-[#16a6b6] to-[#0a5f69] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.4),0_8px_16px_rgba(22,166,182,0.28)] ring-1 ring-white/45">
                <MessageSquare className="h-5 w-5" aria-hidden />
              </span>
              <p className="mt-4 text-sm font-semibold text-[#071d30]">{copy.emptyInbox}</p>
              <p className="mt-1 text-xs leading-5 text-[#4a6270]">{copy.emptyInboxHint}</p>
            </div>
          ) : (
            <ul className="space-y-1">
              {filtered.map((c) => {
                const active = c.id === selectedId;
                const unread = c.unreadCount > 0;
                const name = c.workerName?.trim() || 'Worker';
                const role = workerRoleLabelForMessaging(c.workerRole, locale);
                const preview =
                  messagePreview(c.lastMessagePreview ?? '', 90) || '—';
                return (
                  <li key={c.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedId(c.id)}
                      className={cn(
                        'group relative flex w-full items-start gap-3 overflow-hidden rounded-2xl border border-transparent px-3 py-3 text-left transition duration-200',
                        active
                          ? 'border-white/60 bg-[linear-gradient(135deg,rgba(22,166,182,0.16)_0%,rgba(255,255,255,0.48)_100%)] shadow-[inset_0_1px_0_rgba(255,255,255,0.75),0_10px_22px_rgba(7,29,48,0.06)] backdrop-blur-md'
                          : 'hover:border-white/45 hover:bg-white/40 hover:shadow-[0_8px_18px_rgba(7,29,48,0.05)] hover:backdrop-blur-md',
                      )}
                    >
                      {unread ? (
                        <span
                          aria-hidden
                          className="absolute bottom-3 left-0 top-3 w-[3px] rounded-r-full bg-[#e4b334]"
                        />
                      ) : null}
                      <WorkerAvatar name={name} tone={unread ? 'honey' : 'navy'} />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p
                              className={cn(
                                'truncate text-[14px] leading-5 tracking-[-0.01em] text-[#071d30]',
                                unread ? 'font-bold' : 'font-semibold',
                              )}
                            >
                              {name}
                            </p>
                            <p className="mt-0.5 truncate text-[11px] font-medium uppercase tracking-[0.08em] text-[rgba(11,42,67,0.48)]">
                              {role}
                            </p>
                          </div>
                          <div className="flex shrink-0 flex-col items-end gap-1">
                            <p
                              className={cn(
                                'text-[11px] tabular-nums',
                                unread
                                  ? 'font-semibold text-bh-teal-strong'
                                  : 'text-bh-muted',
                              )}
                            >
                              {messagingInboxTime(c.lastMessageAt, locale)}
                            </p>
                            {unread ? (
                              <span className="inline-flex min-w-[1.4rem] items-center justify-center rounded-full bg-gradient-to-br from-[#ffe27a] via-[#e4b334] to-[#c9920f] px-1.5 py-0.5 text-[10px] font-bold text-[#071d30] shadow-[0_4px_10px_rgba(228,179,52,0.28)]">
                                {unreadBadgeLabel(c.unreadCount)}
                              </span>
                            ) : null}
                          </div>
                        </div>
                        <p
                          className={cn(
                            'mt-1.5 truncate text-[13px] leading-5',
                            unread
                              ? 'font-medium text-[#071d30]'
                              : 'text-[rgba(11,42,67,0.62)]',
                          )}
                        >
                          {preview}
                        </p>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </aside>

      <section className="relative flex min-h-0 flex-col overflow-hidden bg-white/15 backdrop-blur-xl">
        <span
          aria-hidden
          className="bh-orb-drift pointer-events-none absolute -right-12 top-8 h-40 w-40 rounded-full bg-[#16a6b6]/12 blur-3xl"
        />
        <span
          aria-hidden
          className="bh-orb-drift pointer-events-none absolute -bottom-16 left-10 h-36 w-36 rounded-full bg-[#e4b334]/10 blur-3xl"
          style={{ animationDelay: '-8s' }}
        />
        {!selected ? (
          <div className="relative flex min-h-0 flex-1 flex-col items-center justify-center overflow-y-auto px-6 text-center">
            <div className="relative max-w-md overflow-hidden rounded-[1.5rem] border border-white/60 bg-[linear-gradient(165deg,rgba(255,255,255,0.55)_0%,rgba(248,251,253,0.36)_48%,rgba(232,242,250,0.3)_100%)] px-8 py-10 shadow-[0_18px_40px_rgba(7,29,48,0.08),inset_0_1px_0_rgba(255,255,255,0.8)] backdrop-blur-xl">
              <span
                aria-hidden
                className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/90 to-transparent"
              />
              <span
                aria-hidden
                className="pointer-events-none absolute -right-10 -top-12 h-36 w-36 rounded-full bg-[#16a6b6]/20 blur-2xl"
              />
              <span
                aria-hidden
                className="pointer-events-none absolute -bottom-14 -left-8 h-32 w-32 rounded-full bg-[#e4b334]/16 blur-2xl"
              />
              <span className="relative mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-[#ffe27a] via-[#e4b334] to-[#c9920f] text-[#071d30] shadow-[inset_0_1px_0_rgba(255,255,255,0.55),0_10px_22px_rgba(228,179,52,0.28)] ring-1 ring-white/50">
                <MessageSquare className="h-6 w-6" aria-hidden />
              </span>
              <p className="relative mt-5 text-lg font-semibold tracking-[-0.02em] text-[#071d30]">
                {copy.emptyThread}
              </p>
              <p className="relative mt-2 text-sm leading-6 text-[#4a6270]">
                {copy.emptyThreadHint}
              </p>
            </div>
          </div>
        ) : (
          <>
            <header className="relative z-[1] flex shrink-0 items-center gap-3 border-b border-white/45 bg-white/35 px-4 py-3 backdrop-blur-xl sm:px-5 sm:py-4">
              <WorkerAvatar name={selectedName} size="lg" tone="teal" />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="truncate text-[17px] font-semibold tracking-[-0.02em] text-[#071d30]">
                    {selectedName}
                  </h2>
                  <span className="inline-flex items-center rounded-full border border-[rgba(20,169,181,0.22)] bg-[rgba(20,169,181,0.10)] px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.08em] text-bh-teal-strong">
                    {selectedRole}
                  </span>
                </div>
                <p className="mt-0.5 text-xs font-medium text-[rgba(11,42,67,0.55)]">
                  {copy.directMessage}
                </p>
              </div>
              {deletesEnabled ? (
                <button
                  type="button"
                  className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl border border-[rgba(180,35,24,0.22)] bg-white px-3 text-xs font-semibold text-[#b42318] shadow-sm transition hover:bg-[rgba(180,35,24,0.06)]"
                  aria-label={copy.deleteChat}
                  onClick={() => {
                    setDeleteError(null);
                    setPendingDelete({ kind: 'chat', id: selected.id });
                  }}
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden />
                  <span className="max-sm:sr-only">{copy.deleteChat}</span>
                </button>
              ) : null}
            </header>

            <div className="min-h-0 flex-1 space-y-1 overflow-x-hidden overflow-y-auto px-4 py-4 sm:px-5">
              <div className="mb-4 flex items-start gap-2.5 rounded-2xl border border-[rgba(228,179,52,0.28)] bg-[linear-gradient(135deg,rgba(255,210,90,0.16),rgba(255,255,255,0.88))] px-3.5 py-3 text-xs leading-5 text-[#071d30] shadow-sm">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#c99212]" aria-hidden />
                <p>{copy.privacy}</p>
              </div>

              {threadLoading && messages.length === 0 ? (
                <p className="px-1 text-sm text-bh-muted">{copy.loading}</p>
              ) : null}
              {threadError ? (
                <button
                  type="button"
                  className="text-xs font-semibold text-bh-danger"
                  onClick={() => selectedId && void loadThread(selectedId)}
                >
                  {copy.retry}
                </button>
              ) : null}

              {messages.map((m, index) => {
                const mine = m.senderUserId === currentUserId;
                const previous = index > 0 ? messages[index - 1] : null;
                const dayChanged = shouldSeparateMessagingDay(
                  previous?.createdAt,
                  m.createdAt,
                );
                const showSender = shouldShowMessagingSender({
                  mine,
                  previousSenderUserId: previous?.senderUserId ?? null,
                  senderUserId: m.senderUserId,
                  dayChanged,
                });
                const day = dayChanged
                  ? messagingDayLabel(m.createdAt, locale)
                  : null;
                const senderLabel = mine
                  ? copy.you
                  : m.senderKind === 'organization_staff'
                    ? m.senderName || copy.staff
                    : m.senderName || selectedName;

                return (
                  <div key={m.id}>
                    {day ? (
                      <div className="my-4 flex items-center gap-3">
                        <span className="h-px flex-1 bg-[rgba(11,42,67,0.08)]" />
                        <span className="rounded-full border border-[rgba(11,42,67,0.08)] bg-white/90 px-3 py-1 text-[11px] font-semibold tracking-[0.02em] text-[rgba(11,42,67,0.62)] shadow-sm">
                          {day}
                        </span>
                        <span className="h-px flex-1 bg-[rgba(11,42,67,0.08)]" />
                      </div>
                    ) : null}

                    <div
                      className={cn(
                        'group/msg relative flex gap-2.5 px-1 py-1.5',
                        mine ? 'justify-end' : 'justify-start',
                        !showSender && !mine ? 'pl-[46px]' : null,
                      )}
                    >
                      {!mine && showSender ? (
                        <WorkerAvatar name={senderLabel} size="sm" />
                      ) : null}
                      <div className="relative max-w-[min(78%,36rem)]">
                        <div
                          className={cn(
                            'rounded-2xl px-3.5 py-2.5 text-sm shadow-[0_8px_18px_rgba(7,29,48,0.06)]',
                            mine
                              ? 'rounded-br-md bg-[linear-gradient(160deg,#0b2a43_0%,#123a5c_100%)] text-white'
                              : 'rounded-bl-md border border-[rgba(11,42,67,0.08)] bg-white text-[#071d30]',
                          )}
                        >
                          {showSender ? (
                            <p
                              className={cn(
                                'mb-1 text-[11px] font-semibold',
                                mine ? 'text-white/75' : 'text-bh-teal-strong',
                              )}
                            >
                              {senderLabel}
                            </p>
                          ) : null}
                          {m.deletedAt ? (
                            <p
                              className={cn(
                                'flex items-center gap-1.5 italic leading-6',
                                mine ? 'text-white/70' : 'text-bh-muted',
                              )}
                            >
                              <Trash2 className="h-3.5 w-3.5 shrink-0" aria-hidden />
                              {copy.messageDeleted}
                            </p>
                          ) : (
                            <p className="whitespace-pre-wrap break-words leading-6">
                              {m.body}
                            </p>
                          )}
                          <div
                            className={cn(
                              'mt-1.5 flex items-center justify-end gap-2 text-[10px]',
                              mine ? 'text-white/65' : 'text-bh-muted',
                            )}
                          >
                            <span>{messagingClockLabel(m.createdAt, locale)}</span>
                            {m.localStatus === 'pending' ? (
                              <span>{copy.pending}</span>
                            ) : null}
                            {m.localStatus === 'failed' ? (
                              <button
                                type="button"
                                className="font-semibold underline"
                                onClick={() => void onRetry(m)}
                              >
                                {copy.retry}
                              </button>
                            ) : null}
                          </div>
                        </div>
                        {(reactionsEnabled && canReactToMessage(m)) ||
                        (deletesEnabled && canDeleteMessage(m, currentUserId)) ? (
                          <div
                            className={cn(
                              'absolute -top-2 flex items-start gap-1 opacity-100 transition focus-within:opacity-100 sm:opacity-0 sm:group-hover/msg:opacity-100',
                              mine ? 'left-0' : 'right-0',
                            )}
                          >
                            {deletesEnabled && canDeleteMessage(m, currentUserId) ? (
                              <button
                                type="button"
                                className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-[rgba(180,35,24,0.22)] bg-white text-[#b42318] shadow-sm hover:bg-[rgba(180,35,24,0.08)]"
                                aria-label={copy.deleteMessage}
                                title={copy.deleteMessage}
                                onClick={() => {
                                  setDeleteError(null);
                                  setPendingDelete({ kind: 'message', id: m.id });
                                }}
                              >
                                <Trash2 className="h-3.5 w-3.5" aria-hidden />
                              </button>
                            ) : null}
                            {reactionsEnabled && canReactToMessage(m) ? (
                            <div className="relative">
                            <button
                              type="button"
                              className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-[rgba(11,42,67,0.10)] bg-white text-[#0b2a43] shadow-sm hover:border-bh-teal/40"
                              aria-label={copy.react}
                              onClick={() =>
                                setReactMenuFor((prev) => (prev === m.id ? null : m.id))
                              }
                            >
                              <Smile className="h-3.5 w-3.5" aria-hidden />
                            </button>
                            {reactMenuFor === m.id ? (
                              <div className="absolute top-8 z-20 flex gap-1 rounded-xl border border-[rgba(11,42,67,0.10)] bg-white p-1.5 shadow-lg">
                                {ORG_WORKER_REACTION_KEYS.map((key) => {
                                  const mineChip = reactionSummaries[m.id]?.reactions.some(
                                    (chip) => chip.key === key && chip.reactedByMe,
                                  );
                                  return (
                                    <button
                                      key={key}
                                      type="button"
                                      className={cn(
                                        'flex h-8 w-8 items-center justify-center rounded-lg text-base hover:bg-[rgba(20,169,181,0.12)]',
                                        mineChip && 'bg-[rgba(20,169,181,0.16)]',
                                      )}
                                      aria-label={
                                        mineChip
                                          ? copy.clearReaction
                                          : ORG_WORKER_REACTION_EMOJI[key]
                                      }
                                      onClick={() => {
                                        void onToggleReaction(m.id, key);
                                        setReactMenuFor(null);
                                      }}
                                    >
                                      {ORG_WORKER_REACTION_EMOJI[key]}
                                    </button>
                                  );
                                })}
                              </div>
                            ) : null}
                            </div>
                            ) : null}
                          </div>
                        ) : null}
                        {reactionSummaries[m.id]?.reactions.length && !m.deletedAt ? (
                          <div
                            className={cn(
                              'mt-1.5 flex flex-wrap gap-1.5',
                              mine ? 'justify-end' : 'justify-start',
                            )}
                          >
                            {reactionSummaries[m.id]!.reactions.map((chip) => (
                              <button
                                key={`${m.id}-${chip.key}`}
                                type="button"
                                className={cn(
                                  'inline-flex items-center rounded-full border px-2 py-0.5 text-xs shadow-sm',
                                  chip.reactedByMe
                                    ? 'border-bh-teal/40 bg-[rgba(20,169,181,0.14)] text-[#0b2a43]'
                                    : 'border-[rgba(11,42,67,0.10)] bg-white text-[#071d30]',
                                )}
                                aria-pressed={chip.reactedByMe}
                                onClick={() => void onToggleReaction(m.id, chip.key)}
                              >
                                {chip.emoji} {chip.count}
                              </button>
                            ))}
                          </div>
                        ) : null}
                      </div>
                    </div>
                  </div>
                );
              })}
              <div ref={bottomRef} />
            </div>

            <footer className="relative z-[1] shrink-0 border-t border-white/45 bg-white/30 px-3 py-2.5 backdrop-blur-xl sm:px-4">
              {!online ? (
                <p className="mb-2 px-1 text-[11px] font-medium text-[#b42318]">
                  {copy.offline}
                </p>
              ) : null}
              <div className="relative flex items-end gap-2">
                <div
                  className={cn(
                    'relative flex min-h-11 min-w-0 flex-1 items-end rounded-[22px] border border-white/60 bg-white/55 px-1.5 py-1 shadow-[inset_0_1px_0_rgba(255,255,255,0.8)] backdrop-blur-md transition-[box-shadow,background-color] duration-200',
                    emojiOpen
                      ? 'ring-1 ring-[rgba(20,169,181,0.35)]'
                      : 'focus-within:ring-1 focus-within:ring-[rgba(20,169,181,0.28)]',
                  )}
                >
                  <button
                    type="button"
                    className={cn(
                      'mb-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[rgba(11,42,67,0.45)] transition hover:bg-[rgba(11,42,67,0.05)] hover:text-bh-teal-strong',
                      emojiOpen && 'bg-[rgba(20,169,181,0.12)] text-bh-teal-strong',
                    )}
                    aria-label={copy.insertEmoji}
                    aria-expanded={emojiOpen}
                    onClick={() => setEmojiOpen((open) => !open)}
                  >
                    <Smile className="h-[18px] w-[18px]" aria-hidden />
                  </button>
                  <ComposerEmojiPopover
                    open={emojiOpen}
                    title={copy.emojiPickerTitle}
                    searchLabel={copy.emojiSearch}
                    onClose={() => setEmojiOpen(false)}
                    onPick={insertEmojiAtCaret}
                  />
                  <textarea
                    ref={composerRef}
                    value={draft}
                    onChange={(e) => setDraft(clampMessageDraft(e.target.value))}
                    rows={1}
                    placeholder={copy.composerPlaceholder}
                    aria-label={copy.composerPlaceholder}
                    className="max-h-[7rem] min-h-10 flex-1 resize-none overflow-y-auto bg-transparent px-1.5 py-2 text-[15px] leading-5 text-[#071d30] outline-none placeholder:text-[rgba(11,42,67,0.38)]"
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        if (canSend) void onSend();
                      }
                      if (e.key === 'Escape' && emojiOpen) {
                        e.preventDefault();
                        setEmojiOpen(false);
                      }
                    }}
                  />
                  {showDraftMeter ? (
                    <span
                      className={cn(
                        'mb-2 mr-1 shrink-0 text-[10px] font-semibold tabular-nums',
                        draftLength >= ORG_WORKER_MESSAGE_MAX_LENGTH
                          ? 'text-[#b42318]'
                          : 'text-[rgba(11,42,67,0.4)]',
                      )}
                      aria-live="polite"
                    >
                      {ORG_WORKER_MESSAGE_MAX_LENGTH - draftLength}
                    </span>
                  ) : null}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (!canSend) return;
                    void onSend();
                  }}
                  disabled={!canSend}
                  aria-label={copy.send}
                  className={cn(
                    'mb-0.5 inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-all duration-200 ease-out',
                    canSend
                      ? 'scale-100 bg-[#148a96] text-white opacity-100 shadow-[0_6px_14px_rgba(20,138,150,0.28)] hover:bg-[#0e6f79] active:scale-95'
                      : 'pointer-events-none scale-90 bg-[rgba(11,42,67,0.08)] text-[rgba(11,42,67,0.28)] opacity-70',
                  )}
                >
                  <SendHorizonal className="h-4 w-4 translate-x-px" aria-hidden />
                </button>
              </div>
            </footer>
          </>
        )}
      </section>

      {pendingDelete ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[rgba(7,29,48,0.55)] px-4"
          role="presentation"
          onClick={closeDeleteDialog}
          onKeyDown={(e) => {
            if (e.key === 'Escape') closeDeleteDialog();
          }}
        >
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="org-messages-delete-title"
            aria-describedby="org-messages-delete-body"
            className="w-full max-w-md rounded-2xl border border-[rgba(11,42,67,0.12)] bg-white p-5 shadow-[0_24px_60px_rgba(7,29,48,0.28)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[rgba(180,35,24,0.10)] text-[#b42318]">
                <Trash2 className="h-5 w-5" aria-hidden />
              </span>
              <div className="min-w-0">
                <h3
                  id="org-messages-delete-title"
                  className="text-base font-semibold text-[#071d30]"
                >
                  {pendingDelete.kind === 'chat'
                    ? copy.deleteChatTitle
                    : copy.deleteMessageTitle}
                </h3>
                <p
                  id="org-messages-delete-body"
                  className="mt-1.5 text-sm leading-6 text-[rgba(11,42,67,0.72)]"
                >
                  {pendingDelete.kind === 'chat'
                    ? copy.deleteChatBody
                    : copy.deleteMessageBody}
                </p>
                {deleteError ? (
                  <p className="mt-2 text-sm font-semibold text-[#b42318]" role="alert">
                    {deleteError}
                  </p>
                ) : null}
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                className="h-10 rounded-xl border border-[rgba(11,42,67,0.14)] bg-white px-4 text-sm font-semibold text-[#071d30] hover:bg-[#f4f8fb] disabled:opacity-60"
                onClick={closeDeleteDialog}
                disabled={deleteBusy}
                autoFocus
              >
                {copy.cancel}
              </button>
              <button
                type="button"
                className="h-10 rounded-xl bg-[#b42318] px-4 text-sm font-semibold text-white shadow-sm hover:bg-[#912018] disabled:opacity-60"
                onClick={() => void confirmDelete()}
                disabled={deleteBusy}
              >
                {deleteBusy ? copy.deleting : copy.confirmDelete}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
