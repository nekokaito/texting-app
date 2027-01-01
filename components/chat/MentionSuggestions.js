import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  Text,
  View,
} from "react-native";
import { fetchChatMembers } from "../../services/chatService";
import { getMentionSuggestions } from "../../utils/groupMentions.mjs";

// mention suggestions component
export default function MentionSuggestions({
  chatId,
  token,
  query,
  currentUserId,
  theme,
  onSelect,
}) {
  const [members, setMembers] = useState(null);
  const [loadError, setLoadError] = useState(false);
  const [retry, setRetry] = useState(0);

  // load the current roster once for each open mention picker
  useEffect(() => {
    const controller = new AbortController();
    fetchChatMembers(chatId, token, controller.signal)
      .then((roster) => {
        if (!controller.signal.aborted) setMembers(roster);
      })
      .catch(() => {
        if (!controller.signal.aborted) setLoadError(true);
      });
    return () => controller.abort();
  }, [chatId, retry, token]);

  const suggestions = members
    ? getMentionSuggestions(members, query, currentUserId)
    : [];
  if (members && suggestions.length === 0) return null;

  return (
    <View style={{ maxHeight: 150, backgroundColor: theme.colors.surface }}>
      {loadError ? (
        <Pressable
          accessibilityRole="button"
          style={{ padding: 12 }}
          onPress={() => {
            setLoadError(false);
            setRetry((value) => value + 1);
          }}
        >
          <Text style={{ color: theme.colors.error }}>
            Couldn’t load members. Tap to retry.
          </Text>
        </Pressable>
      ) : !members ? (
        <ActivityIndicator
          accessibilityLabel="Loading group members"
          color={theme.colors.primary}
          style={{ padding: 10 }}
        />
      ) : (
        <ScrollView keyboardShouldPersistTaps="always" nestedScrollEnabled showsVerticalScrollIndicator={false} showsHorizontalScrollIndicator={false}>
          {suggestions.map(({ id, value, label }) => (
            <Pressable
              key={id}
              accessibilityRole="button"
              onPress={() => onSelect(value)}
              style={{ paddingHorizontal: 16, paddingVertical: 8 }}
            >
              {label && (
                <Text
                  numberOfLines={1}
                  style={{ color: theme.colors.onSurface, fontWeight: "600" }}
                >
                  {label}
                </Text>
              )}
              <Text
                numberOfLines={1}
                style={{
                  color: label
                    ? theme.colors.onSurfaceVariant
                    : theme.colors.onSurface,
                }}
              >
                @{value}
              </Text>
            </Pressable>
          ))}
        </ScrollView>
      )}
    </View>
  );
}
