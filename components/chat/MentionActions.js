import { useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { Avatar, Divider, Menu, Text, useTheme } from "react-native-paper";
import { API_URL } from "../../constants/API";
import { fetchChatMembers } from "../../services/chatService";
import { resolveMentionMembers } from "../../utils/groupMentions.mjs";
import AnchoredMenu from "../AnchoredMenu";

export default function MentionActions({
  mention,
  chatId,
  token,
  currentUserId,
  onClose,
}) {
  const router = useRouter();
  const { colors } = useTheme();
  const [roster, setRoster] = useState(null);
  const [rosterError, setRosterError] = useState(false);
  const [retry, setRetry] = useState(0);
  const [selected, setSelected] = useState(null);
  const [profile, setProfile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState("");
  const request = useRef(null);
  const needsRoster = !Number.isSafeInteger(mention.target);

  // only role tags and older messages need the current group roster
  useEffect(() => {
    if (!needsRoster) return;
    const controller = new AbortController();
    fetchChatMembers(chatId, token, controller.signal)
      .then((members) => {
        if (!controller.signal.aborted) setRoster(members);
      })
      .catch(() => {
        if (!controller.signal.aborted) setRosterError(true);
      });
    return () => controller.abort();
  }, [chatId, needsRoster, retry, token]);

  useEffect(() => () => request.current?.abort(), []);

  const members = resolveMentionMembers(
    roster || [],
    mention.text,
    mention.target,
  );
  const member = selected ?? (members.length === 1 ? members[0] : null);
  const awaitingRoster = needsRoster && !roster && !rosterError;
  const title =
    profile?.fullName || member?.fullName || member?.username || mention.text;

  const runAction = async (action) => {
    if (request.current || !member) return;
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setActionError("");

    try {
      if (!token) throw new Error("Please sign in again.");
      const headers = { Authorization: `Bearer ${token}` };
      const response =
        action === "profile"
          ? await fetch(
              `${API_URL}/api/user/${encodeURIComponent(member.userId)}`,
              {
                headers,
                signal: controller.signal,
              },
            )
          : await fetch(`${API_URL}/api/chats`, {
              method: "POST",
              headers: { ...headers, "Content-Type": "application/json" },
              body: JSON.stringify({ recipientId: Number(member.userId) }),
              signal: controller.signal,
            });
      const data = await response.json();
      if (controller.signal.aborted) return;
      if (!response.ok)
        throw new Error(data.error || "Unable to complete the action.");
      if (action === "profile") {
        if (!data.user) throw new Error("Profile unavailable.");
        setProfile(data.user);
      } else {
        const directChatId = data.chatId ?? data.CHAT_ID;
        if (!directChatId) throw new Error("Unable to open chat.");
        onClose();
        router.push(`/chats/${directChatId}`);
      }
    } catch (error) {
      if (!controller.signal.aborted) setActionError(error.message);
    } finally {
      request.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  };

  return (
    <AnchoredMenu
      visible
      anchor={mention.anchor}
      onDismiss={onClose}
      width={304}
    >
      <Text
        variant="titleSmall"
        style={[styles.heading, { color: colors.onSurface }]}
      >
        {title}
      </Text>
      {awaitingRoster ? (
        <ActivityIndicator style={styles.progress} color={colors.primary} />
      ) : rosterError ? (
        <Menu.Item
          title="Couldn’t load members. Retry"
          onPress={() => {
            setRosterError(false);
            setRetry((value) => value + 1);
          }}
        />
      ) : profile ? (
        <>
          <View style={styles.profile}>
            {profile.profilePicture ? (
              <Avatar.Image
                size={52}
                source={{ uri: profile.profilePicture }}
              />
            ) : (
              <Avatar.Text
                size={52}
                label={title.replace(/^@/, "").slice(0, 1).toUpperCase()}
              />
            )}
            {!!profile.username && (
              <Text variant="bodyMedium">@{profile.username}</Text>
            )}
            {!!profile.bio && <Text variant="bodyMedium">{profile.bio}</Text>}
            {!!profile.phoneNumber && (
              <Text variant="bodyMedium">{profile.phoneNumber}</Text>
            )}
          </View>
          <Divider />
          <Menu.Item
            leadingIcon="arrow-back"
            title="Back"
            onPress={() => setProfile(null)}
          />
        </>
      ) : member ? (
        <>
          <Menu.Item
            leadingIcon="account-outline"
            title="View profile"
            disabled={busy}
            onPress={() => runAction("profile")}
          />
          {String(member.userId) !== String(currentUserId) && (
            <Menu.Item
              leadingIcon="chatbubble-ellipses"
              title="Chat"
              disabled={busy}
              onPress={() => runAction("chat")}
            />
          )}
          {selected && (
            <Menu.Item
              leadingIcon="arrow-back"
              title="Back"
              disabled={busy}
              onPress={() => {
                setSelected(null);
                setActionError("");
              }}
            />
          )}
          {busy && (
            <ActivityIndicator style={styles.progress} color={colors.primary} />
          )}
          {!!actionError && (
            <Text
              accessibilityRole="alert"
              style={[styles.heading, { color: colors.error }]}
            >
              {actionError}
            </Text>
          )}
        </>
      ) : members.length ? (
        members.map((entry) => (
          <Menu.Item
            key={entry.userId}
            leadingIcon="account-outline"
            title={entry.fullName || `@${entry.username}`}
            onPress={() => setSelected(entry)}
          />
        ))
      ) : (
        <Text style={[styles.heading, { color: colors.onSurfaceVariant }]}>
          No matching group members.
        </Text>
      )}
    </AnchoredMenu>
  );
}

const styles = StyleSheet.create({
  heading: { paddingHorizontal: 16, paddingVertical: 8 },
  profile: { paddingHorizontal: 16, paddingBottom: 12, gap: 8 },
  progress: { padding: 12 },
});
