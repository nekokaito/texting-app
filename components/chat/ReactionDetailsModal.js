import { useMemo, useState } from "react";
import { FlatList, Modal, Pressable, StyleSheet, Text, View } from "react-native";
import AppIcon from "../AppIcon";

// shows who reacted to a message and lets the user remove their own reaction
export default function ReactionDetailsModal({
  visible,
  message,
  currentUserId,
  theme,
  onClose,
  onToggleReaction,
}) {
  const { colors } = theme;
  const [filter, setFilter] = useState("all");
  const details = Array.isArray(message?.reaction_details)
    ? message.reaction_details
    : [];

  const presentEmojis = useMemo(
    () => Array.from(new Set(details.map((item) => item.emoji).filter(Boolean))),
    [details],
  );
  const activeFilter =
    filter !== "all" && presentEmojis.includes(filter) ? filter : "all";
  const rows = useMemo(
    () =>
      details
        .filter((item) => activeFilter === "all" || item.emoji === activeFilter)
        .map((item) => ({
          ...item,
          rowKey: `${item.userId}-${item.emoji}`,
        })),
    [activeFilter, details],
  );

  if (!visible) return null;

  const renderPerson = ({ item }) => {
    const isMine =
      currentUserId != null && String(item.userId) === String(currentUserId);
    const displayName = isMine
      ? "You"
      : item.fullName || item.username || "User";
    return (
      <Pressable
        disabled={!isMine}
        onPress={() => {
          if (!isMine || !onToggleReaction) return;
          onToggleReaction(message, item.emoji);
          if (rows.length <= 1) onClose?.();
        }}
        style={[styles.personRow, { borderColor: colors.outlineVariant }]}
      >
        <View
          style={[styles.avatar, { backgroundColor: colors.primaryContainer }]}
        >
          <Text style={[styles.avatarText, { color: colors.onPrimaryContainer }]}>
            {String(displayName).charAt(0).toUpperCase()}
          </Text>
        </View>
        <Text
          numberOfLines={1}
          style={[styles.personName, { color: colors.onSurface }]}
        >
          {displayName}
        </Text>
        <Text style={styles.personEmoji}>{item.emoji}</Text>
        {isMine && (
          <AppIcon
            name="close-circle-outline"
            size={18}
            color={colors.onSurfaceVariant}
          />
        )}
      </Pressable>
    );
  };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable
          style={[
            styles.sheet,
            {
              backgroundColor: colors.surface,
              borderColor: colors.outlineVariant,
            },
          ]}
          onPress={() => {}}
        >
          <View style={styles.header}>
            <Text style={[styles.title, { color: colors.onSurface }]}>
              Reactions
            </Text>
            <Pressable
              hitSlop={8}
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel="Close reactions"
            >
              <AppIcon name="close" size={22} color={colors.onSurfaceVariant} />
            </Pressable>
          </View>

          <FlatList
            horizontal
            data={["all", ...presentEmojis]}
            keyExtractor={(item) => String(item)}
            showsHorizontalScrollIndicator={false}
            showsVerticalScrollIndicator={false}
            style={styles.filterList}
            contentContainerStyle={styles.filterContent}
            renderItem={({ item }) => {
              const selected = activeFilter === item;
              const count =
                item === "all"
                  ? details.length
                  : details.filter((detail) => detail.emoji === item).length;
              return (
                <Pressable
                  onPress={() => setFilter(item)}
                  style={[
                    styles.filterPill,
                    {
                      backgroundColor: selected
                        ? colors.primaryContainer
                        : colors.surfaceVariant,
                      borderColor: selected
                        ? colors.primary
                        : colors.outlineVariant,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.filterText,
                      {
                        color: selected
                          ? colors.onPrimaryContainer
                          : colors.onSurfaceVariant,
                      },
                    ]}
                  >
                    {item === "all" ? `All ${count}` : `${item} ${count}`}
                  </Text>
                </Pressable>
              );
            }}
          />

          <FlatList
            data={rows}
            keyExtractor={(item) => item.rowKey}
            showsVerticalScrollIndicator={false}
            showsHorizontalScrollIndicator={false}
            style={styles.list}
            ListEmptyComponent={
              <Text style={[styles.empty, { color: colors.onSurfaceVariant }]}>
                No reactions yet.
              </Text>
            }
            renderItem={renderPerson}
          />
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.5)",
    justifyContent: "flex-end",
    padding: 12,
  },
  sheet: {
    borderRadius: 22,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 12,
    maxHeight: "70%",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 10,
  },
  title: {
    fontSize: 17,
    fontWeight: "700",
  },
  filterList: {
    flexGrow: 0,
    marginBottom: 8,
  },
  filterContent: {
    gap: 8,
    paddingRight: 8,
  },
  filterPill: {
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  filterText: {
    fontSize: 13.5,
    fontWeight: "600",
  },
  list: {
    maxHeight: 320,
  },
  personRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 9,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  avatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: {
    fontSize: 15,
    fontWeight: "700",
  },
  personName: {
    flex: 1,
    fontSize: 15,
    fontWeight: "600",
  },
  personEmoji: {
    fontSize: 20,
  },
  empty: {
    textAlign: "center",
    paddingVertical: 22,
    fontSize: 14,
  },
});
