/**
 * The chat with one doctor (web: src/app/patient-dashboard/messages/[doctorId]/, ChatScreen, ChatThread,
 * ChatComposer). Starts or resumes the session (POST /api/chat/init), loads earlier messages
 * (GET /api/chat/sessions/:id/messages), then polls for new ones every 3 seconds while the app is in front
 * (the native chatService shim) and sends with POST .../messages. Words that sound like an emergency show
 * the 112 line before anything is sent. The session is started by hand, not with useLoad: init is a POST,
 * and every POST tells useLoad screens to reload, which would start it again in a loop.
 */

import { useLocalSearchParams } from "expo-router";
import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import { Linking, Pressable, ScrollView, StyleSheet, TextInput, View, type NativeScrollEvent, type NativeSyntheticEvent } from "react-native";
import Svg, { Path } from "react-native-svg";
import { loadCareTeamDoctors } from "@/app/patient-dashboard/components/careTeamDoctors";
import { clockTime, weekdayDayMonth } from "@/lib/format/dateTime";
import { errorMessage } from "@/lib/http/apiClient";
import { connectToChatSession, listChatHistory, startChatSession, uniqueMessages } from "@/services/chatService";
import type { ChatMessage } from "@/types/chat";
import { Button, Notice, Screen, Skeleton, Text, TAP, color, font, radius, space, useLoad } from "@m/kit";
import { Avatar } from "@m/features/messages/Avatar";
import { useSession } from "@m/lib/useSession";

type Connection = ReturnType<typeof connectToChatSession>;

/** The symptoms that never wait for a reply: said the same way on every screen. */
const RED_FLAGS = "Chest pain, trouble breathing or severe tummy pain";
/** Words that should never wait for a reply. The answer is always 112, said plainly (the web's ChatComposer). */
const URGENT =
  /chest ?pains?|pain in (my )?chest|heart attack|stroke|seizure|\bfits?\b|can'?t breathe|cannot breathe|breathless|saans|seene|chhati|faint|passed out|unconscious|suicid|kill myself|vomiting blood|blood in (my )?vomit|severe (stomach|abdominal|belly|tummy) pain/i;
const GROUP_GAP_MS = 10 * 6e4;
const DAY_MS = 864e5;
const sameDay = (a: number, b: number) => new Date(a).toDateString() === new Date(b).toDateString();
const dayLabel = (at: number, now: number) => (sameDay(at, now) ? "Today" : sameDay(at, now - DAY_MS) ? "Yesterday" : weekdayDayMonth.format(at));
const keyOf = (m: ChatMessage) => (m.id != null ? `id:${m.id}` : `${m.senderUserId}:${m.sentAt}:${m.messageText}`);
const call112 = () => Linking.openURL("tel:112").catch(() => {});

export default function Chat() {
  const { doctorId } = useLocalSearchParams<{ doctorId: string }>();
  const { user } = useSession();
  const team = useLoad(loadCareTeamDoctors);
  const [sessionId, setSessionId] = useState<number | null>(null);
  const [sessionError, setSessionError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [history, setHistory] = useState<ChatMessage[] | null | undefined>(undefined);
  const [live, setLive] = useState<ChatMessage[]>([]);
  const [sendError, setSendError] = useState<string | null>(null);
  const connection = useRef<Connection | null>(null);
  const [now] = useState(() => Date.now());

  const doctor = team.data?.find((member) => member.doctorId === String(doctorId));
  const doctorName = doctor?.name ?? "Your doctor";
  const messages = uniqueMessages([...(history ?? []), ...live]);
  const isMine = (m: ChatMessage) => m.senderRole === user?.role;

  // start or resume the session, then its history
  useEffect(() => {
    let alive = true;
    setSessionError(null);
    (async () => {
      const id = await startChatSession(Number(doctorId));
      if (!alive) return;
      setSessionId(id);
      const earlier = await listChatHistory(id);
      if (alive) setHistory(earlier);
    })().catch((caught) => alive && setSessionError(errorMessage(caught, "The chat could not open. Check your connection and try again.")));
    return () => {
      alive = false;
    };
  }, [doctorId, attempt]);

  useEffect(() => {
    if (!sessionId) return;
    const opened = connectToChatSession(sessionId, {
      onMessage: (message) => setLive((current) => [...current, message]),
      onError: setSendError,
    });
    connection.current = opened;
    return () => {
      opened.close();
      connection.current = null;
    };
  }, [sessionId]);

  // follow new messages only when the reader is already at the end; otherwise offer a way down
  const scroller = useRef<ScrollView>(null);
  const atEnd = useRef(true);
  const [newBelow, setNewBelow] = useState(false);
  const count = messages.length;
  const lastCount = useRef(0);
  const onContentSize = useCallback(() => {
    if (atEnd.current) scroller.current?.scrollToEnd({ animated: lastCount.current > 0 });
    else if (count > lastCount.current) setNewBelow(true);
    lastCount.current = count;
  }, [count]);
  const onScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
    atEnd.current = contentSize.height - contentOffset.y - layoutMeasurement.height < 120;
    if (atEnd.current && newBelow) setNewBelow(false);
  };

  const send = (text: string) => {
    if (!connection.current || !user?.userId) return;
    atEnd.current = true;
    setSendError(null);
    connection.current.send({ senderUserId: user.userId, senderRole: "PATIENT", messageType: "TEXT", messageText: text, fileUrl: null });
  };

  const ready = !!sessionId && !!user?.userId;

  return (
    <Screen
      scroll={false}
      title={team.loading && !team.data ? undefined : doctorName}
      subtitle={doctor?.specialization || undefined}
      footer={
        <Composer
          disabled={!ready}
          placeholder={`Message ${doctorName}`}
          showNewBelow={newBelow}
          onJumpDown={() => {
            atEnd.current = true;
            setNewBelow(false);
            scroller.current?.scrollToEnd({ animated: true });
          }}
          onSend={send}
        />
      }
    >
      <ScrollView
        ref={scroller}
        style={styles.thread}
        contentContainerStyle={styles.threadInner}
        onScroll={onScroll}
        scrollEventThrottle={64}
        onContentSizeChange={onContentSize}
        keyboardShouldPersistTaps="handled"
        accessibilityLabel={`Messages with ${doctorName}`}
      >
        <View style={styles.intro}>
          <Text variant="small" tone="ink">{`Messages here go to ${doctorName}.`}</Text>
          {history === null && sessionId ? <Text variant="small" tone="ink3">Earlier messages are not shown here yet.</Text> : null}
          <Text variant="small" tone="ink3">
            {`Not for emergencies. ${RED_FLAGS}: call `}
            <Text variant="small" style={styles.link} accessibilityRole="link" onPress={call112}>112</Text>.
          </Text>
        </View>

        {sessionError ? (
          <Notice tone="error" title="The chat did not open" body={sessionError} action="Try again" onAction={() => setAttempt((n) => n + 1)} />
        ) : !sessionId || history === undefined ? (
          <View style={styles.ghosts}>
            <Skeleton height={56} width="70%" />
            <Skeleton height={56} width="55%" />
          </View>
        ) : messages.length === 0 ? (
          <Text variant="small" tone="ink3" style={styles.empty}>{`No messages yet. Write to ${doctorName} below.`}</Text>
        ) : (
          <Thread messages={messages} isMine={isMine} other={{ name: doctorName, photoUrl: doctor?.photoUrl ?? null }} now={now} />
        )}

        {sendError ? <Notice tone="error" title={sendError} body="Check your connection, then send it again." /> : null}
      </ScrollView>
    </Screen>
  );
}

/** One day label when the day changes, one turn per sender (the name on the first bubble, the face by the last). */
function Thread({ messages, isMine, other, now }: { messages: ChatMessage[]; isMine: (m: ChatMessage) => boolean; other: { name: string; photoUrl: string | null }; now: number }) {
  return (
    <View style={styles.messages}>
      {messages.map((message, i) => {
        const at = new Date(message.sentAt).getTime();
        const prev = messages[i - 1];
        const next = messages[i + 1];
        const prevAt = prev ? new Date(prev.sentAt).getTime() : 0;
        const nextAt = next ? new Date(next.sentAt).getTime() : 0;
        const mine = isMine(message);
        const newDay = !prev || !sameDay(prevAt, at);
        const opens = newDay || isMine(prev) !== mine || at - prevAt > GROUP_GAP_MS;
        const closes = !next || isMine(next) !== mine || nextAt - at > GROUP_GAP_MS || !sameDay(nextAt, at);
        const time = clockTime(new Date(at));
        return (
          <Fragment key={keyOf(message)}>
            {newDay ? <Text variant="label" style={styles.day}>{dayLabel(at, now)}</Text> : null}
            <View style={[styles.row, mine && styles.rowMine, opens && styles.rowOpens]}>
              {!mine ? <View style={styles.face}>{closes ? <Avatar name={other.name} src={other.photoUrl} size={28} /> : null}</View> : null}
              <View style={[styles.stack, mine && styles.stackMine]}>
                {!mine && opens ? (
                  <Text variant="small" tone="ink3">
                    <Text variant="smallStrong" tone="ink">{other.name}</Text> Your doctor
                  </Text>
                ) : null}
                <View
                  style={[styles.bubble, mine ? styles.bubbleMine : styles.bubbleTheirs]}
                  accessible
                  accessibilityLabel={`${mine ? "You" : other.name}, ${time}: ${message.messageText}`}
                >
                  <Text variant="body" style={{ color: mine ? color.paper : color.ink }}>{message.messageText}</Text>
                  <Text variant="small" style={[styles.time, { color: mine ? color.hair : color.ink3 }]}>{time}</Text>
                </View>
              </View>
            </View>
          </Fragment>
        );
      })}
    </View>
  );
}

/** The field that grows with the text, and Send. The return key adds a line, as on the web's phones. */
function Composer({
  disabled,
  placeholder,
  showNewBelow,
  onJumpDown,
  onSend,
}: {
  disabled: boolean;
  placeholder: string;
  showNewBelow: boolean;
  onJumpDown: () => void;
  onSend: (text: string) => void;
}) {
  const [text, setText] = useState("");
  const submit = () => {
    const message = text.trim();
    if (!message || disabled) return;
    onSend(message);
    setText("");
  };
  const canSend = !disabled && !!text.trim();
  return (
    <View style={styles.composer}>
      {showNewBelow ? (
        <View style={styles.downWrap}>
          <Button kind="ghost" full={false} label="New message" onPress={onJumpDown} />
        </View>
      ) : null}
      {URGENT.test(text) ? (
        <Notice
          tone="error"
          title="If this is an emergency, call 112 now. Do not wait for a reply."
          action="Call 112"
          onAction={call112}
        />
      ) : null}
      <View style={styles.box}>
        <TextInput
          accessibilityLabel="Message"
          value={text}
          onChangeText={setText}
          placeholder={placeholder}
          placeholderTextColor={color.soft}
          editable={!disabled}
          multiline
          maxFontSizeMultiplier={1.6}
          style={styles.field}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Send"
          accessibilityState={{ disabled: !canSend }}
          disabled={!canSend}
          onPress={submit}
          style={({ pressed }) => [styles.send, !canSend && styles.sendOff, pressed && { opacity: 0.85 }]}
        >
          <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={canSend ? color.greenInk : color.ink3} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
            <Path d="M12 19V5M5 12l7-7 7 7" />
          </Svg>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  thread: { flex: 1, marginHorizontal: -space.xl },
  threadInner: { paddingHorizontal: space.xl, paddingBottom: space.lg, gap: space.md },
  intro: { gap: space.xs, padding: space.lg, borderRadius: radius.media, backgroundColor: color.paper },
  link: { color: color.ink, textDecorationLine: "underline", fontFamily: font.semibold },
  ghosts: { gap: space.sm },
  empty: { textAlign: "center", paddingVertical: space.xl },
  messages: { gap: 2 },
  day: { textAlign: "center", marginTop: space.md, marginBottom: space.xs },
  row: { flexDirection: "row", alignItems: "flex-end", gap: space.sm },
  rowMine: { justifyContent: "flex-end" },
  rowOpens: { marginTop: space.sm },
  face: { width: 28 },
  stack: { maxWidth: "78%", gap: 2 },
  stackMine: { alignItems: "flex-end" },
  bubble: { paddingHorizontal: space.md, paddingVertical: space.sm, borderRadius: 18, gap: 2 },
  bubbleMine: { backgroundColor: color.ink },
  bubbleTheirs: { backgroundColor: color.paper },
  time: { fontSize: 12, lineHeight: 15, alignSelf: "flex-end" },
  composer: { gap: space.sm, paddingBottom: space.sm },
  downWrap: { alignItems: "center" },
  box: { flexDirection: "row", alignItems: "flex-end", gap: space.sm, padding: space.xs, paddingLeft: space.lg, borderRadius: 26, backgroundColor: color.paper, borderWidth: 1.5, borderColor: color.hair2 },
  field: { flex: 1, minHeight: TAP, maxHeight: 132, paddingTop: 12, paddingBottom: 12, fontFamily: font.regular, fontSize: 17, lineHeight: 22, color: color.ink },
  send: { width: TAP, height: TAP, borderRadius: TAP / 2, alignItems: "center", justifyContent: "center", backgroundColor: color.green },
  sendOff: { backgroundColor: color.bg2 },
});
