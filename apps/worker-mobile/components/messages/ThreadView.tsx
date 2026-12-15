import {
  canDeleteMessage,
  canEditMessage,
  canReactToMessage,
  clampMessageDraft,
  composerSendsOnEnter,
  insertTextAtSelection,
  isOwnMessagingMessage,
  messagingClockLabel,
  messagingDayLabel,
  messagingInitials,
  ORG_WORKER_COMPOSER_COMMON_EMOJIS,
  ORG_WORKER_MESSAGE_MAX_LENGTH,
  ORG_WORKER_REACTION_EMOJI,
  ORG_WORKER_REACTION_KEYS,
  shouldFollowMessageTail,
  shouldSeparateMessagingDay,
  shouldShowMessagingSender,
  splitMessageBody,
  type LocalMessagingMessage,
  type OrgWorkerMessageReactionSummary,
  type OrgWorkerReactionKey,
} from '@bridge-hive/domain';
import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type NativeSyntheticEvent,
  type TextInputSelectionChangeEventData,
} from 'react-native';
import Animated, {
  Easing,
  interpolate,
  interpolateColor,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { IconButton } from '@/components/ui/IconButton';
import { colors, radii, shadows, spacing, typography } from '@/constants/theme';
import { useReducedMotion } from '@/hooks/useReducedMotion';

type Copy = {
  organization: string;
  conversationSubtitle: string;
  privacy: string;
  loading: string;
  loadEarlier: string;
  startConversation: string;
  startConversationBody: string;
  composerPlaceholder: string;
  sendMessage: string;
  pending: string;
  sent: string;
  failed: string;
  retry: string;
  newMessages: string;
  back: string;
  loadError: string;
  insertEmoji: string;
  emojiPickerTitle: string;
  react: string;
  reactionPickerTitle: string;
  clearReaction: string;
  editMessage: string;
  editingMessage: string;
  edited: string;
  cancelEdit: string;
  deleteMessage: string;
  deleteMessageTitle: string;
  deleteMessageBody: string;
  messageDeleted: string;
  deleteChat: string;
  deleteChatTitle: string;
  deleteChatBody: string;
  cancel: string;
  confirmDelete: string;
  deleting: string;
  deleteFailed: string;
  deleteUnavailable: string;
};

type DeleteResult = 'unavailable' | string | null;

type DeleteConfirm =
  | { kind: 'message'; message: LocalMessagingMessage }
  | { kind: 'chat' };

type Props = {
  title: string;
  locale: string;
  copy: Copy;
  messages: LocalMessagingMessage[];
  currentUserId?: string | null;
  draft: string;
  onDraft: (value: string) => void;
  onSend: () => void;
  onRetryMessage: (message: LocalMessagingMessage) => void;
  sending: boolean;
  loading: boolean;
  /** Load error only (tap = retry load). Send errors use `sendError`. */
  error: string | null;
  /** Send or edit failure note shown by the composer; the failed bubble owns retry. */
  sendError?: string | null;
  onRetryLoad: () => void;
  hasOlder: boolean;
  loadingOlder: boolean;
  onLoadOlder: () => void;
  onBack: () => void;
  reactionSummaries: Record<string, OrgWorkerMessageReactionSummary>;
  reactionsEnabled: boolean;
  onToggleReaction: (messageId: string, key: OrgWorkerReactionKey) => void;
  deletesEnabled: boolean;
  onDeleteMessage: (message: LocalMessagingMessage) => Promise<DeleteResult>;
  onDeleteChat: () => Promise<DeleteResult>;
  editing: boolean;
  onBeginEdit: (message: LocalMessagingMessage) => void;
  onCancelEdit: () => void;
};

export function ThreadView({
  title,
  locale,
  copy,
  messages,
  currentUserId,
  draft,
  onDraft,
  onSend,
  onRetryMessage,
  sending,
  loading,
  error,
  sendError,
  onRetryLoad,
  hasOlder,
  loadingOlder,
  onLoadOlder,
  onBack,
  reactionSummaries,
  reactionsEnabled,
  onToggleReaction,
  deletesEnabled,
  onDeleteMessage,
  onDeleteChat,
  editing,
  onBeginEdit,
  onCancelEdit,
}: Props) {
  const insets = useSafeAreaInsets();
  const [deleteConfirm, setDeleteConfirm] = useState<DeleteConfirm | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const listRef = useRef<FlatList<LocalMessagingMessage>>(null);
  const inputRef = useRef<TextInput>(null);
  const nearBottomRef = useRef(true);
  const ownSendRef = useRef(false);
  const tailIdRef = useRef<string | null>(null);
  const preserveRef = useRef(false);
  const selectionRef = useRef({ start: draft.length, end: draft.length });
  const [selection, setSelection] = useState({ start: draft.length, end: draft.length });
  const [showJump, setShowJump] = useState(false);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [reactTarget, setReactTarget] = useState<LocalMessagingMessage | null>(null);
  const [composerFocused, setComposerFocused] = useState(false);
  const reducedMotion = useReducedMotion();
  const canSend = draft.trim().length > 0 && !sending;
  const hasDraft = draft.trim().length > 0;
  const name = title.trim() || copy.organization;
  const focusProgress = useSharedValue(0);
  const readyProgress = useSharedValue(0);
  const sendPress = useSharedValue(1);
  const emojiPress = useSharedValue(1);
  const headerPulse = useSharedValue(0);

  useEffect(() => {
    focusProgress.value = withTiming(composerFocused ? 1 : 0, {
      duration: reducedMotion ? 0 : 180,
      easing: Easing.out(Easing.cubic),
    });
  }, [composerFocused, focusProgress, reducedMotion]);

  useEffect(() => {
    readyProgress.value = reducedMotion
      ? withTiming(canSend ? 1 : 0, { duration: 0 })
      : withSpring(canSend ? 1 : 0, { damping: 18, stiffness: 240, mass: 0.7 });
  }, [canSend, readyProgress, reducedMotion]);

  useEffect(() => {
    if (reducedMotion) {
      headerPulse.value = 0;
      return;
    }
    headerPulse.value = withRepeat(
      withTiming(1, { duration: 1800, easing: Easing.inOut(Easing.quad) }),
      -1,
      true,
    );
  }, [headerPulse, reducedMotion]);

  const avatarRingStyle = useAnimatedStyle(() => ({
    opacity: reducedMotion ? 0 : 0.35 + headerPulse.value * 0.5,
    transform: [{ scale: reducedMotion ? 1 : 1 + headerPulse.value * 0.08 }],
  }));

  const composerShellStyle = useAnimatedStyle(() => ({
    borderColor: interpolateColor(
      focusProgress.value,
      [0, 1],
      [colors.border, colors.tealStrong],
    ),
    backgroundColor: interpolateColor(
      focusProgress.value,
      [0, 1],
      [colors.surfaceSubdued, colors.white],
    ),
    shadowOpacity: interpolate(focusProgress.value, [0, 1], [0, 0.08]),
    shadowRadius: interpolate(focusProgress.value, [0, 1], [0, 10]),
    elevation: interpolate(focusProgress.value, [0, 1], [0, 3]),
  }));

  const sendButtonStyle = useAnimatedStyle(() => ({
    transform: [{ scale: sendPress.value * interpolate(readyProgress.value, [0, 1], [0.94, 1]) }],
    backgroundColor: interpolateColor(
      readyProgress.value,
      [0, 1],
      ['transparent', colors.navy],
    ),
    borderColor: interpolateColor(
      readyProgress.value,
      [0, 1],
      [colors.border, colors.navy],
    ),
  }));

  const emojiButtonStyle = useAnimatedStyle(() => ({
    transform: [{ scale: emojiPress.value }],
    opacity: interpolate(focusProgress.value, [0, 1], [0.72, 1]),
  }));

  useEffect(() => {
    selectionRef.current = selection;
  }, [selection]);

  const followTail = () => {
    listRef.current?.scrollToEnd({ animated: false });
    setShowJump(false);
    nearBottomRef.current = true;
  };

  const insertEmoji = (emoji: string) => {
    const next = insertTextAtSelection(draft, emoji, selectionRef.current, ORG_WORKER_MESSAGE_MAX_LENGTH);
    onDraft(next.value);
    setSelection(next.selection);
    selectionRef.current = next.selection;
    requestAnimationFrame(() => {
      inputRef.current?.focus();
      inputRef.current?.setNativeProps?.({ selection: next.selection });
    });
  };

  const openReactFor = (message: LocalMessagingMessage) => {
    const canReact = reactionsEnabled && canReactToMessage(message);
    const canDelete = deletesEnabled && canDeleteMessage(message, currentUserId);
    const canEdit = canEditMessage(message, currentUserId);
    if (!canReact && !canDelete && !canEdit) return;
    setReactTarget(message);
  };

  useEffect(() => {
    if (!editing) return;
    const next = { start: draft.length, end: draft.length };
    setSelection(next);
    selectionRef.current = next;
    requestAnimationFrame(() => inputRef.current?.focus());
  }, [editing]);

  const closeDeleteConfirm = () => {
    if (deleteBusy) return;
    setDeleteConfirm(null);
    setDeleteError(null);
  };

  const runDelete = async () => {
    if (!deleteConfirm || deleteBusy) return;
    setDeleteBusy(true);
    setDeleteError(null);
    const result =
      deleteConfirm.kind === 'chat'
        ? await onDeleteChat()
        : await onDeleteMessage(deleteConfirm.message);
    setDeleteBusy(false);
    if (result === null) {
      setDeleteConfirm(null);
      return;
    }
    setDeleteError(result === 'unavailable' ? copy.deleteUnavailable : copy.deleteFailed);
  };

  return (
    <KeyboardAvoidingView
      style={styles.screen}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      keyboardVerticalOffset={Platform.OS === 'ios' ? insets.top : 0}
    >
      <View style={styles.header}>
        <IconButton
          icon="chevron-back"
          accessibilityLabel={copy.back}
          onPress={onBack}
          size={20}
          backgroundColor={colors.surfaceSubdued}
        />
        <View style={styles.avatarWrap}>
          <Animated.View pointerEvents="none" style={[styles.avatarRing, avatarRingStyle]} />
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>{messagingInitials(name)}</Text>
          </View>
        </View>
        <View style={styles.headerText}>
          <Text style={styles.title} numberOfLines={1}>
            {name}
          </Text>
          <View style={styles.subtitleRow}>
            <View style={styles.liveDot} />
            <Text style={styles.subtitle} numberOfLines={1}>
              {copy.conversationSubtitle}
            </Text>
          </View>
        </View>
        {deletesEnabled ? (
          <IconButton
            icon="trash"
            accessibilityLabel={copy.deleteChat}
            onPress={() => {
              setDeleteError(null);
              setDeleteConfirm({ kind: 'chat' });
            }}
            size={18}
            color={colors.white}
            backgroundColor={colors.error}
          />
        ) : null}
      </View>
      <View style={styles.privacy} accessibilityRole="text">
        <Ionicons name="shield-checkmark" size={15} color={colors.tealStrong} />
        <Text style={styles.privacyText}>{copy.privacy}</Text>
      </View>
      {loading && messages.length === 0 ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.teal} />
          <Text style={styles.muted}>{copy.loading}</Text>
        </View>
      ) : (
        <View style={styles.flex}>
          <FlatList
            ref={listRef}
            data={messages}
            keyExtractor={(item) => item.clientMessageId || item.id}
            contentContainerStyle={styles.thread}
            keyboardShouldPersistTaps="handled"
            onScroll={(event) => {
              const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
              const distance = contentSize.height - contentOffset.y - layoutMeasurement.height;
              nearBottomRef.current = distance < 96;
              if (nearBottomRef.current) setShowJump(false);
            }}
            scrollEventThrottle={32}
            onContentSizeChange={() => {
              if (preserveRef.current) {
                preserveRef.current = false;
                return;
              }
              const tail = messages[messages.length - 1]?.id ?? null;
              if (!tail || tail === tailIdRef.current) return;
              tailIdRef.current = tail;
              const follow = shouldFollowMessageTail({
                nearBottom: nearBottomRef.current,
                ownSend: ownSendRef.current,
              });
              ownSendRef.current = false;
              if (follow) followTail();
              else setShowJump(true);
            }}
            ListHeaderComponent={
              <View>
                {error ? (
                  <Pressable onPress={onRetryLoad} style={styles.inlineNote} accessibilityRole="button">
                    <Text style={styles.inlineNoteText}>{error}</Text>
                  </Pressable>
                ) : null}
                {hasOlder ? (
                  <Pressable
                    onPress={() => {
                      preserveRef.current = true;
                      onLoadOlder();
                    }}
                    disabled={loadingOlder}
                    style={styles.earlier}
                    accessibilityRole="button"
                  >
                    <Text style={styles.earlierText}>
                      {loadingOlder ? copy.loading : copy.loadEarlier}
                    </Text>
                  </Pressable>
                ) : null}
              </View>
            }
            ListEmptyComponent={
              <View style={styles.empty}>
                <Ionicons name="chatbubble-ellipses-outline" size={28} color={colors.tealStrong} />
                <Text style={styles.emptyTitle}>{copy.startConversation}</Text>
                <Text style={styles.emptyBody}>{copy.startConversationBody}</Text>
              </View>
            }
            renderItem={({ item, index }) => {
              const previous = messages[index - 1];
              const mine = isOwnMessagingMessage(item, currentUserId);
              const dayChanged = shouldSeparateMessagingDay(previous?.createdAt, item.createdAt);
              const showSender = shouldShowMessagingSender({
                mine,
                senderUserId: item.senderUserId,
                previousSenderUserId: previous?.senderUserId,
                dayChanged,
              });
              const day = dayChanged ? messagingDayLabel(item.createdAt, locale) : null;
              const summary = reactionSummaries[item.id];
              const isDeleted = Boolean(item.deletedAt);
              const canReact = reactionsEnabled && canReactToMessage(item);
              const canDelete = deletesEnabled && canDeleteMessage(item, currentUserId);
              const canEdit = canEditMessage(item, currentUserId);
              return (
                <View>
                  {day ? <Text style={styles.day}>{day}</Text> : null}
                  <View style={[styles.bubbleRow, mine ? styles.mine : styles.theirs]}>
                    <Pressable
                      onLongPress={() => openReactFor(item)}
                      delayLongPress={280}
                      accessibilityRole="button"
                      accessibilityLabel={canEdit || canDelete ? copy.editMessage : copy.react}
                      disabled={!canReact && !canDelete && !canEdit}
                      style={[
                        styles.bubble,
                        mine ? styles.bubbleMine : styles.bubbleTheirs,
                        isDeleted && styles.bubbleDeleted,
                      ]}
                    >
                      {showSender ? (
                        <Text style={styles.sender}>
                          {item.senderName?.trim() || copy.organization}
                        </Text>
                      ) : null}
                      {isDeleted ? (
                        <Text style={[styles.body, styles.bodyDeleted, mine && styles.bodyMine]}>
                          {copy.messageDeleted}
                        </Text>
                      ) : (
                      <Text style={[styles.body, mine && styles.bodyMine]}>
                        {splitMessageBody(item.body).map((part, partIndex) =>
                          part.type === 'link' ? (
                            <Text
                              key={`${item.id}-link-${partIndex}`}
                              style={[styles.link, mine && styles.linkMine]}
                              onPress={() => void Linking.openURL(part.value)}
                            >
                              {part.value}
                            </Text>
                          ) : (
                            <Text key={`${item.id}-text-${partIndex}`}>{part.value}</Text>
                          ),
                        )}
                      </Text>
                      )}
                      <View style={styles.meta}>
                        <Text style={[styles.metaText, mine && styles.metaMine]}>
                          {messagingClockLabel(item.createdAt, locale)}
                        </Text>
                        {item.editedAt && !isDeleted ? (
                          <Text style={[styles.metaText, mine && styles.metaMine]}>{copy.edited}</Text>
                        ) : null}
                        {mine && item.localStatus === 'pending' ? (
                          <Text style={[styles.metaText, styles.metaMine]}>{copy.pending}</Text>
                        ) : null}
                        {mine && item.localStatus === 'sent' ? (
                          <Text style={[styles.metaText, styles.metaMine]}>{copy.sent}</Text>
                        ) : null}
                        {item.localStatus === 'failed' ? (
                          <Pressable
                            onPress={() => onRetryMessage(item)}
                            accessibilityRole="button"
                            accessibilityLabel={copy.retry}
                          >
                            <Text style={styles.failed}>
                              {copy.failed} · {copy.retry}
                            </Text>
                          </Pressable>
                        ) : null}
                      </View>
                    </Pressable>
                    {canReact ? (
                      <Pressable
                        onPress={() => openReactFor(item)}
                        style={[styles.reactBtn, mine ? styles.reactBtnMine : styles.reactBtnTheirs]}
                        accessibilityRole="button"
                        accessibilityLabel={copy.react}
                      >
                        <Ionicons name="happy-outline" size={16} color={colors.tealStrong} />
                      </Pressable>
                    ) : null}
                  </View>
                  {!isDeleted && summary && summary.reactions.length > 0 ? (
                    <View
                      style={[
                        styles.chipRow,
                        mine ? styles.chipRowMine : styles.chipRowTheirs,
                      ]}
                    >
                      {summary.reactions.map((chip) => (
                        <Pressable
                          key={`${item.id}-${chip.key}`}
                          onPress={() => onToggleReaction(item.id, chip.key)}
                          style={[styles.chip, chip.reactedByMe && styles.chipMine]}
                          accessibilityRole="button"
                          accessibilityLabel={`${chip.emoji} ${chip.count}`}
                          accessibilityState={{ selected: chip.reactedByMe }}
                        >
                          <Text style={styles.chipText}>
                            {chip.emoji} {chip.count}
                          </Text>
                        </Pressable>
                      ))}
                    </View>
                  ) : null}
                </View>
              );
            }}
          />
          {showJump ? (
            <Pressable onPress={followTail} style={styles.jump} accessibilityRole="button">
              <Text style={styles.jumpText}>{copy.newMessages}</Text>
            </Pressable>
          ) : null}
        </View>
      )}
      <View style={[styles.composer, { paddingBottom: Math.max(insets.bottom, spacing.md) }]}>
        {sendError ? (
          <Text
            style={styles.sendErrorText}
            accessibilityRole="alert"
            accessibilityLiveRegion="polite"
          >
            {sendError}
          </Text>
        ) : null}
        {editing ? (
          <View style={styles.editBar}>
            <View style={styles.editMark} />
            <Text style={styles.editTitle} numberOfLines={1}>
              {copy.editingMessage}
            </Text>
            <Pressable
              onPress={onCancelEdit}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={copy.cancelEdit}
            >
              <Ionicons name="close" size={18} color={colors.navy} />
            </Pressable>
          </View>
        ) : null}
        <Animated.View
          style={[
            styles.composerShell,
            composerShellStyle,
            { shadowColor: colors.navy, shadowOffset: { width: 0, height: 4 } },
          ]}
        >
          <Animated.View style={emojiButtonStyle}>
            <Pressable
              onPress={() => setEmojiOpen(true)}
              onPressIn={() => {
                emojiPress.value = withTiming(0.92, { duration: reducedMotion ? 0 : 90 });
              }}
              onPressOut={() => {
                emojiPress.value = withSpring(1, { damping: 16, stiffness: 320 });
              }}
              style={styles.emojiBtn}
              accessibilityRole="button"
              accessibilityLabel={copy.insertEmoji}
            >
              <Ionicons
                name="happy-outline"
                size={20}
                color={composerFocused || hasDraft ? colors.tealStrong : colors.textMuted}
              />
            </Pressable>
          </Animated.View>
          <TextInput
            ref={inputRef}
            value={draft}
            onChangeText={(value) => onDraft(clampMessageDraft(value))}
            onFocus={() => setComposerFocused(true)}
            onBlur={() => setComposerFocused(false)}
            onSelectionChange={(
              event: NativeSyntheticEvent<TextInputSelectionChangeEventData>,
            ) => {
              const next = event.nativeEvent.selection;
              setSelection(next);
              selectionRef.current = next;
            }}
            selection={selection}
            placeholder={copy.composerPlaceholder}
            placeholderTextColor={colors.textMuted}
            style={styles.input}
            multiline
            scrollEnabled
            textAlignVertical="center"
            accessibilityLabel={copy.composerPlaceholder}
            onKeyPress={(event) => {
              if (Platform.OS !== 'web') return;
              const native = event.nativeEvent as {
                key: string;
                shiftKey?: boolean;
                isComposing?: boolean;
              };
              if (
                !composerSendsOnEnter({
                  key: native.key,
                  shiftKey: Boolean(native.shiftKey),
                  composing: Boolean(native.isComposing),
                })
              ) {
                return;
              }
              const maybePrevent = event as { preventDefault?: () => void };
              maybePrevent.preventDefault?.();
              if (canSend) {
                ownSendRef.current = true;
                onSend();
              }
            }}
          />
          <Animated.View style={[styles.send, sendButtonStyle]}>
            <Pressable
              onPress={() => {
                if (!canSend) return;
                ownSendRef.current = true;
                onSend();
              }}
              onPressIn={() => {
                if (!canSend) return;
                sendPress.value = withTiming(0.9, { duration: reducedMotion ? 0 : 80 });
              }}
              onPressOut={() => {
                sendPress.value = withSpring(1, { damping: 14, stiffness: 320 });
              }}
              disabled={!canSend}
              style={styles.sendHit}
              accessibilityRole="button"
              accessibilityLabel={copy.sendMessage}
              accessibilityState={{ disabled: !canSend, busy: sending }}
            >
              {sending ? (
                <ActivityIndicator color={colors.white} size="small" />
              ) : (
                <Ionicons
                  name={editing ? 'checkmark' : 'arrow-up'}
                  size={18}
                  color={canSend ? colors.white : colors.textMuted}
                />
              )}
            </Pressable>
          </Animated.View>
        </Animated.View>
      </View>

      <Modal
        visible={emojiOpen}
        animationType="slide"
        transparent
        onRequestClose={() => setEmojiOpen(false)}
      >
        <Pressable style={styles.sheetBackdrop} onPress={() => setEmojiOpen(false)}>
          <Pressable
            style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, spacing.lg) }]}
            onPress={(e) => e.stopPropagation()}
          >
            <Text style={styles.sheetTitle}>{copy.emojiPickerTitle}</Text>
            <View style={styles.emojiGrid}>
              {ORG_WORKER_COMPOSER_COMMON_EMOJIS.map((emoji) => (
                <Pressable
                  key={emoji}
                  onPress={() => {
                    insertEmoji(emoji);
                    setEmojiOpen(false);
                  }}
                  style={styles.emojiCell}
                  accessibilityRole="button"
                  accessibilityLabel={emoji}
                >
                  <Text style={styles.emojiGlyph}>{emoji}</Text>
                </Pressable>
              ))}
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      <Modal
        visible={Boolean(reactTarget)}
        animationType="fade"
        transparent
        onRequestClose={() => setReactTarget(null)}
      >
        <Pressable style={styles.sheetBackdrop} onPress={() => setReactTarget(null)}>
          <Pressable
            style={[styles.reactionBar, { paddingBottom: Math.max(insets.bottom, spacing.md) }]}
            onPress={(e) => e.stopPropagation()}
          >
            <View style={styles.menuHandle} />
            {reactionsEnabled && reactTarget && canReactToMessage(reactTarget) ? (
              <Text style={styles.sheetTitle}>{copy.reactionPickerTitle}</Text>
            ) : null}
            {reactionsEnabled && reactTarget && canReactToMessage(reactTarget) ? (
            <View style={styles.reactionKeys}>
              {ORG_WORKER_REACTION_KEYS.map((key) => {
                const mine =
                  reactTarget &&
                  reactionSummaries[reactTarget.id]?.reactions.some(
                    (chip) => chip.key === key && chip.reactedByMe,
                  );
                return (
                  <Pressable
                    key={key}
                    onPress={() => {
                      if (!reactTarget) return;
                      onToggleReaction(reactTarget.id, key);
                      setReactTarget(null);
                    }}
                    style={[styles.reactionKey, mine && styles.chipMine]}
                    accessibilityRole="button"
                    accessibilityLabel={
                      mine
                        ? copy.clearReaction
                        : `${ORG_WORKER_REACTION_EMOJI[key]}`
                    }
                    accessibilityState={{ selected: Boolean(mine) }}
                  >
                    <Text style={styles.emojiGlyph}>{ORG_WORKER_REACTION_EMOJI[key]}</Text>
                  </Pressable>
                );
              })}
            </View>
            ) : null}
            {(reactTarget && canEditMessage(reactTarget, currentUserId)) ||
            (deletesEnabled && reactTarget && canDeleteMessage(reactTarget, currentUserId)) ? (
            <View style={styles.actionList}>
              {reactTarget && canEditMessage(reactTarget, currentUserId) ? (
                <Pressable
                  onPress={() => {
                    const target = reactTarget;
                    setReactTarget(null);
                    onBeginEdit(target);
                  }}
                  style={styles.actionRow}
                  accessibilityRole="button"
                  accessibilityLabel={copy.editMessage}
                >
                  <View style={styles.actionIcon}>
                    <Ionicons name="create-outline" size={16} color={colors.navy} />
                  </View>
                  <Text style={styles.actionText}>{copy.editMessage}</Text>
                </Pressable>
              ) : null}
              {deletesEnabled && reactTarget && canDeleteMessage(reactTarget, currentUserId) ? (
                <Pressable
                  onPress={() => {
                    const target = reactTarget;
                    setReactTarget(null);
                    setDeleteError(null);
                    setDeleteConfirm({ kind: 'message', message: target });
                  }}
                  style={[styles.actionRow, styles.actionRowDanger]}
                  accessibilityRole="button"
                  accessibilityLabel={copy.deleteMessage}
                >
                  <View style={[styles.actionIcon, styles.actionIconDanger]}>
                    <Ionicons name="trash-outline" size={16} color={colors.error} />
                  </View>
                  <Text style={styles.actionDanger}>{copy.deleteMessage}</Text>
                </Pressable>
              ) : null}
            </View>
            ) : null}
          </Pressable>
        </Pressable>
      </Modal>

      <Modal
        visible={Boolean(deleteConfirm)}
        animationType="fade"
        transparent
        onRequestClose={closeDeleteConfirm}
      >
        <Pressable style={styles.confirmBackdrop} onPress={closeDeleteConfirm}>
          <Pressable style={styles.confirmCard} onPress={(e) => e.stopPropagation()}>
            <View style={styles.confirmIcon}>
              <Ionicons name="trash-outline" size={20} color={colors.error} />
            </View>
            <Text style={styles.confirmTitle}>
              {deleteConfirm?.kind === 'chat' ? copy.deleteChatTitle : copy.deleteMessageTitle}
            </Text>
            <Text style={styles.confirmBody}>
              {deleteConfirm?.kind === 'chat' ? copy.deleteChatBody : copy.deleteMessageBody}
            </Text>
            {deleteError ? <Text style={styles.confirmError}>{deleteError}</Text> : null}
            <View style={styles.confirmActions}>
              <Pressable
                onPress={closeDeleteConfirm}
                disabled={deleteBusy}
                style={[styles.confirmBtn, styles.confirmBtnQuiet]}
                accessibilityRole="button"
              >
                <Text style={styles.confirmBtnQuietText}>{copy.cancel}</Text>
              </Pressable>
              <Pressable
                onPress={() => void runDelete()}
                disabled={deleteBusy}
                style={[styles.confirmBtn, styles.confirmBtnDanger, deleteBusy && { opacity: 0.6 }]}
                accessibilityRole="button"
              >
                <Text style={styles.confirmBtnDangerText}>
                  {deleteBusy ? copy.deleting : copy.confirmDelete}
                </Text>
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1, position: 'relative' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
    paddingBottom: spacing.sm,
    backgroundColor: colors.white,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  avatarWrap: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarRing: {
    position: 'absolute',
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 1.5,
    borderColor: colors.yellow,
  },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.navy,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontFamily: typography.fonts.displaySemibold,
    fontSize: 14,
    color: colors.white,
    letterSpacing: 0.4,
  },
  headerText: { flex: 1, minWidth: 0, gap: 3 },
  title: {
    fontFamily: typography.fonts.displaySemibold,
    fontSize: 17,
    lineHeight: 22,
    letterSpacing: -0.3,
    color: colors.navy,
  },
  subtitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  liveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.yellow,
  },
  subtitle: {
    flex: 1,
    fontFamily: typography.fonts.medium,
    fontSize: 12,
    lineHeight: 16,
    color: colors.textSecondary,
  },
  privacy: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    marginHorizontal: spacing.screen,
    marginTop: spacing.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    borderRadius: 14,
    backgroundColor: colors.white,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  privacyText: {
    flex: 1,
    fontFamily: typography.fonts.regular,
    fontSize: 13,
    lineHeight: 18,
    color: colors.textSecondary,
  },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.sm },
  muted: { fontFamily: typography.fonts.regular, fontSize: 13, color: colors.textSecondary },
  thread: { paddingHorizontal: spacing.md, paddingVertical: spacing.md, flexGrow: 1 },
  inlineNote: {
    alignSelf: 'center',
    marginBottom: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radii.md,
    backgroundColor: colors.errorLight,
  },
  inlineNoteText: { fontFamily: typography.fonts.medium, fontSize: 13, color: colors.error },
  sendErrorText: {
    fontFamily: typography.fonts.medium,
    fontSize: 13,
    color: colors.error,
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.xs,
  },
  earlier: { alignSelf: 'center', paddingVertical: spacing.sm },
  earlierText: { fontFamily: typography.fonts.semibold, fontSize: 13, color: colors.tealStrong },
  empty: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.huge,
    gap: spacing.xs,
  },
  emptyTitle: {
    fontFamily: typography.fonts.semibold,
    fontSize: 16,
    color: colors.navy,
    textAlign: 'center',
  },
  emptyBody: {
    fontFamily: typography.fonts.regular,
    fontSize: 14,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  day: {
    alignSelf: 'center',
    marginVertical: spacing.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
    borderRadius: radii.full,
    overflow: 'hidden',
    backgroundColor: 'rgba(11, 42, 67, 0.08)',
    fontFamily: typography.fonts.medium,
    fontSize: 11,
    color: colors.textSecondary,
  },
  bubbleRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    marginBottom: 4,
    gap: 6,
  },
  mine: { justifyContent: 'flex-end' },
  theirs: { justifyContent: 'flex-start' },
  bubble: {
    maxWidth: '78%',
    borderRadius: 18,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  bubbleMine: { backgroundColor: colors.navy, borderBottomRightRadius: 6 },
  bubbleTheirs: { backgroundColor: colors.white, borderBottomLeftRadius: 6 },
  sender: {
    fontFamily: typography.fonts.semibold,
    fontSize: 12,
    color: colors.tealStrong,
    marginBottom: 2,
  },
  body: {
    fontFamily: typography.fonts.regular,
    fontSize: 16,
    lineHeight: 21,
    color: colors.navy,
  },
  bodyMine: { color: colors.white },
  link: { textDecorationLine: 'underline', color: colors.tealStrong },
  linkMine: { color: colors.yellow },
  meta: { marginTop: 3, flexDirection: 'row', justifyContent: 'flex-end', gap: 6, flexWrap: 'wrap' },
  metaText: { fontFamily: typography.fonts.regular, fontSize: 11, color: colors.textSecondary },
  metaMine: { color: 'rgba(255,255,255,0.78)' },
  failed: { fontFamily: typography.fonts.semibold, fontSize: 11, color: colors.error },
  reactBtn: {
    width: 28,
    height: 28,
    borderRadius: radii.full,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.white,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  reactBtnMine: {},
  reactBtnTheirs: {},
  editBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 8,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 14,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: '#E6EBEF',
  },
  editMark: {
    width: 3,
    height: 18,
    borderRadius: 2,
    backgroundColor: colors.yellow,
  },
  editTitle: {
    flex: 1,
    fontFamily: typography.fonts.semibold,
    fontSize: 14,
    color: colors.navy,
  },
  menuHandle: {
    alignSelf: 'center',
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#E6EBEF',
    marginBottom: 14,
  },
  actionList: {
    gap: 8,
    marginTop: 4,
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 56,
    paddingHorizontal: 12,
    borderRadius: 14,
    backgroundColor: '#F5F7F8',
  },
  actionRowDanger: {
    backgroundColor: colors.errorLight,
  },
  actionIcon: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.white,
  },
  actionIconDanger: {
    backgroundColor: colors.white,
  },
  actionText: {
    fontFamily: typography.fonts.semibold,
    fontSize: 16,
    color: colors.navy,
  },
  actionDanger: {
    fontFamily: typography.fonts.semibold,
    fontSize: 16,
    color: colors.error,
  },
  bubbleDeleted: { opacity: 0.8 },
  bodyDeleted: { fontStyle: 'italic', opacity: 0.85 },
  confirmBackdrop: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
    backgroundColor: 'rgba(7,29,48,0.55)',
  },
  confirmCard: {
    width: '100%',
    maxWidth: 380,
    padding: spacing.lg,
    borderRadius: radii.xl,
    backgroundColor: colors.white,
    gap: spacing.sm,
  },
  confirmIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.errorLight,
  },
  confirmTitle: { fontFamily: typography.fonts.semibold, fontSize: 17, color: colors.navy },
  confirmBody: {
    fontFamily: typography.fonts.regular,
    fontSize: 14,
    lineHeight: 21,
    color: colors.textSecondary,
  },
  confirmError: { fontFamily: typography.fonts.semibold, fontSize: 13, color: colors.error },
  confirmActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  confirmBtn: {
    minHeight: 44,
    paddingHorizontal: spacing.lg,
    borderRadius: radii.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmBtnQuiet: { borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white },
  confirmBtnQuietText: { fontFamily: typography.fonts.semibold, fontSize: 14, color: colors.navy },
  confirmBtnDanger: { backgroundColor: colors.error },
  confirmBtnDangerText: { fontFamily: typography.fonts.semibold, fontSize: 14, color: colors.white },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: spacing.sm,
    marginTop: 2,
  },
  chipRowMine: { justifyContent: 'flex-end', paddingRight: 36 },
  chipRowTheirs: { justifyContent: 'flex-start', paddingLeft: 4 },
  chip: {
    borderRadius: radii.full,
    paddingHorizontal: 8,
    paddingVertical: 4,
    backgroundColor: colors.white,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  chipMine: {
    borderColor: colors.tealStrong,
    backgroundColor: colors.tealSoft,
  },
  chipText: { fontSize: 13, color: colors.navy },
  jump: {
    position: 'absolute',
    alignSelf: 'center',
    bottom: spacing.sm,
    backgroundColor: colors.navy,
    borderRadius: radii.full,
    paddingHorizontal: spacing.md,
    paddingVertical: 8,
  },
  jumpText: { fontFamily: typography.fonts.semibold, fontSize: 13, color: colors.white },
  composer: {
    paddingHorizontal: spacing.screen,
    paddingTop: spacing.sm,
    backgroundColor: colors.white,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    ...shadows.sticky,
  },
  composerShell: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 2,
    minHeight: 48,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 22,
    paddingLeft: 4,
    paddingRight: 4,
    paddingVertical: 4,
  },
  emojiBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  input: {
    flex: 1,
    minHeight: 40,
    maxHeight: 120,
    paddingHorizontal: spacing.sm,
    paddingTop: Platform.OS === 'ios' ? 10 : 8,
    paddingBottom: Platform.OS === 'ios' ? 10 : 8,
    fontFamily: typography.fonts.regular,
    fontSize: 15,
    lineHeight: 21,
    color: colors.navy,
    backgroundColor: 'transparent',
  },
  send: {
    width: 36,
    height: 36,
    marginBottom: 2,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  sendHit: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetBackdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(7,29,48,0.35)',
  },
  sheet: {
    backgroundColor: colors.white,
    borderTopLeftRadius: radii.xl,
    borderTopRightRadius: radii.xl,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
  },
  reactionBar: {
    backgroundColor: colors.white,
    borderTopLeftRadius: radii.xl,
    borderTopRightRadius: radii.xl,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
  },
  sheetTitle: {
    fontFamily: typography.fonts.semibold,
    fontSize: 16,
    color: colors.navy,
    marginBottom: spacing.md,
  },
  emojiGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  emojiCell: {
    width: 44,
    height: 44,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceSubdued,
  },
  emojiGlyph: { fontSize: 24 },
  reactionKeys: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 8,
  },
  reactionKey: {
    flex: 1,
    height: 48,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceSubdued,
  },
});
