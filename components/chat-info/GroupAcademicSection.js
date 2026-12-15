import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { Alert, Pressable, StyleSheet, Text, View } from "react-native";
import { Button, Surface, useTheme } from "react-native-paper";

import { openDocumentInApp } from "../../utils/mediaUtils";

export default function GroupAcademicSection({
  chatId,
  isAdmin,
  notices,
  assignments,
  onOpenNoticeModal,
  onOpenAssignmentModal,
  onViewSubmissions,
  onOpenSubmitModal,
}) {
  const router = useRouter();
  const { colors } = useTheme();

  const handleOpenFile = async (fileUrl, fileName) => {
    if (!fileUrl) {
      Alert.alert("Error", "File URL is not available.");
      return;
    }
    await openDocumentInApp(fileUrl, fileName);
  };

  return (
    <>
      {/* NOTICES & ANNOUNCEMENTS */}
      <View style={styles.featuredHeaderRow}>
        <Pressable
          style={styles.featuredHeaderButton}
          onPress={() => router.push(`/chats/notices/${chatId}`)}
        >
          <View
            style={[
              styles.featuredIconCircle,
              { backgroundColor: colors.primaryContainer },
            ]}
          >
            <Ionicons
              name="megaphone"
              size={20}
              color={colors.onPrimaryContainer}
            />
          </View>
          <Text
            style={[
              styles.featuredSectionTitle,
              { color: colors.onBackground },
            ]}
          >
            Notices & Announcements
          </Text>
          <Ionicons
            name="chevron-forward"
            size={20}
            color={colors.onSurfaceVariant}
          />
        </Pressable>

        {isAdmin && (
          <Button
            compact
            mode="contained-tonal"
            onPress={onOpenNoticeModal}
          >
            + Add
          </Button>
        )}
      </View>

      <Surface
        elevation={2}
        style={[
          styles.featuredCard,
          {
            backgroundColor: colors.surface,
            borderLeftColor: colors.primary,
          },
        ]}
      >
        {notices.length === 0 ? (
          <Pressable
            style={styles.featuredEmptyBox}
            onPress={() => router.push(`/chats/notices/${chatId}`)}
          >
            <Text
              style={[
                styles.featuredEmptyText,
                { color: colors.onSurfaceVariant },
              ]}
            >
              No notices posted yet. Tap to view all announcements.
            </Text>
          </Pressable>
        ) : (
          <>
            {notices.slice(0, 2).map((item, index) => (
              <Pressable
                key={item.noticeId || index}
                onPress={() => router.push(`/chats/notices/${chatId}`)}
              >
                {index > 0 && (
                  <View
                    style={[
                      styles.featuredSeparator,
                      { backgroundColor: colors.outlineVariant },
                    ]}
                  />
                )}
                <View style={styles.featuredItem}>
                  <View style={styles.featuredItemTopRow}>
                    <Text
                      style={[
                        styles.featuredItemTitle,
                        { color: colors.onSurface },
                      ]}
                    >
                      {item.title}
                    </Text>
                    {item.createdBy && (
                      <Text
                        style={[
                          styles.featuredMetaText,
                          { color: colors.primary },
                        ]}
                      >
                        {item.createdBy}
                      </Text>
                    )}
                  </View>

                  <Text
                    numberOfLines={3}
                    style={[
                      styles.featuredItemBody,
                      { color: colors.onSurfaceVariant },
                    ]}
                  >
                    {item.content}
                  </Text>

                  {item.attachments &&
                    item.attachments.map((att, attIdx) => (
                      <Pressable
                        key={att.attachmentId || attIdx}
                        style={[
                          styles.attachmentChip,
                          { backgroundColor: colors.secondaryContainer },
                        ]}
                        onPress={() =>
                          handleOpenFile(
                            att.filePath || att.fileUrl,
                            att.fileName,
                          )
                        }
                      >
                        <Ionicons
                          name="document-attach-outline"
                          size={16}
                          color={colors.onSecondaryContainer}
                        />
                        <Text
                          numberOfLines={1}
                          style={[
                            styles.attachmentChipText,
                            { color: colors.onSecondaryContainer },
                          ]}
                        >
                          {att.fileName || "View Attachment"}
                        </Text>
                      </Pressable>
                    ))}
                </View>
              </Pressable>
            ))}

            <Pressable
              style={[
                styles.viewAllFooter,
                { borderTopColor: colors.outlineVariant },
              ]}
              onPress={() => router.push(`/chats/notices/${chatId}`)}
            >
              <Text style={[styles.viewAllText, { color: colors.primary }]}>
                View all notices ({notices.length})
              </Text>
              <Ionicons
                name="arrow-forward"
                size={16}
                color={colors.primary}
              />
            </Pressable>
          </>
        )}
      </Surface>

      {/* ASSIGNMENTS */}
      <View style={styles.featuredHeaderRow}>
        <Pressable
          style={styles.featuredHeaderButton}
          onPress={() => router.push(`/chats/assignments/${chatId}`)}
        >
          <View
            style={[
              styles.featuredIconCircle,
              { backgroundColor: colors.tertiaryContainer },
            ]}
          >
            <Ionicons
              name="document-text"
              size={20}
              color={colors.onTertiaryContainer}
            />
          </View>
          <Text
            style={[
              styles.featuredSectionTitle,
              { color: colors.onBackground },
            ]}
          >
            Assignments
          </Text>
          <Ionicons
            name="chevron-forward"
            size={20}
            color={colors.onSurfaceVariant}
          />
        </Pressable>

        {isAdmin && (
          <Button
            compact
            mode="contained-tonal"
            onPress={onOpenAssignmentModal}
          >
            + Create
          </Button>
        )}
      </View>

      <Surface
        elevation={2}
        style={[
          styles.featuredCard,
          {
            backgroundColor: colors.surface,
            borderLeftColor: colors.tertiary,
          },
        ]}
      >
        {assignments.length === 0 ? (
          <Pressable
            style={styles.featuredEmptyBox}
            onPress={() => router.push(`/chats/assignments/${chatId}`)}
          >
            <Text
              style={[
                styles.featuredEmptyText,
                { color: colors.onSurfaceVariant },
              ]}
            >
              No assignments posted yet. Tap to view assignments page.
            </Text>
          </Pressable>
        ) : (
          <>
            {assignments.slice(0, 2).map((item, index) => (
              <Pressable
                key={item.assignmentId || index}
                onPress={() => router.push(`/chats/assignments/${chatId}`)}
              >
                {index > 0 && (
                  <View
                    style={[
                      styles.featuredSeparator,
                      { backgroundColor: colors.outlineVariant },
                    ]}
                  />
                )}
                <View style={styles.featuredItem}>
                  <Text
                    style={[
                      styles.featuredItemTitle,
                      { color: colors.onSurface },
                    ]}
                  >
                    {item.title}
                  </Text>

                  {!!item.description && (
                    <Text
                      numberOfLines={3}
                      style={[
                        styles.featuredItemBody,
                        { color: colors.onSurfaceVariant },
                      ]}
                    >
                      {item.description}
                    </Text>
                  )}

                  {item.attachments &&
                    item.attachments.map((att, attIdx) => (
                      <Pressable
                        key={att.attachmentId || attIdx}
                        style={[
                          styles.attachmentChip,
                          { backgroundColor: colors.secondaryContainer },
                        ]}
                        onPress={() =>
                          handleOpenFile(
                            att.filePath || att.fileUrl,
                            att.fileName,
                          )
                        }
                      >
                        <Ionicons
                          name="document-attach-outline"
                          size={16}
                          color={colors.onSecondaryContainer}
                        />
                        <Text
                          numberOfLines={1}
                          style={[
                            styles.attachmentChipText,
                            { color: colors.onSecondaryContainer },
                          ]}
                        >
                          {att.fileName || "Question Attachment"}
                        </Text>
                      </Pressable>
                    ))}

                  {isAdmin ? (
                    <Button
                      mode="contained-tonal"
                      compact
                      icon="folder-open-outline"
                      style={{ marginTop: 10, alignSelf: "flex-start" }}
                      onPress={() => onViewSubmissions(item.assignmentId)}
                    >
                      View Submissions
                    </Button>
                  ) : item.userSubmission ? (
                    <View style={styles.submissionActionsRow}>
                      <Pressable
                        style={styles.submissionInfo}
                        onPress={() =>
                          handleOpenFile(
                            item.userSubmission.fileUrl ||
                              item.userSubmission.filePath,
                            item.userSubmission.fileName,
                          )
                        }
                      >
                        <Ionicons
                          name="checkmark-circle"
                          size={18}
                          color="#34C759"
                        />
                        <Text style={styles.submittedText}>
                          Submitted: {item.userSubmission.fileName}
                        </Text>
                      </Pressable>

                      <Button
                        compact
                        mode="text"
                        onPress={() => onOpenSubmitModal(item)}
                      >
                        Resubmit
                      </Button>
                    </View>
                  ) : (
                    <Button
                      mode="contained"
                      compact
                      icon="upload-outline"
                      style={{ marginTop: 10, alignSelf: "flex-start" }}
                      onPress={() => onOpenSubmitModal(item)}
                    >
                      Submit Assignment
                    </Button>
                  )}
                </View>
              </Pressable>
            ))}

            <Pressable
              style={[
                styles.viewAllFooter,
                { borderTopColor: colors.outlineVariant },
              ]}
              onPress={() => router.push(`/chats/assignments/${chatId}`)}
            >
              <Text style={[styles.viewAllText, { color: colors.primary }]}>
                Open Assignments Page ({assignments.length})
              </Text>
              <Ionicons
                name="arrow-forward"
                size={16}
                color={colors.primary}
              />
            </Pressable>
          </>
        )}
      </Surface>
    </>
  );
}

const styles = StyleSheet.create({
  featuredHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingTop: 18,
    paddingBottom: 10,
  },
  featuredHeaderButton: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginRight: 8,
  },
  featuredIconCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
  },
  featuredSectionTitle: {
    fontSize: 18,
    fontWeight: "700",
    letterSpacing: 0.1,
  },
  featuredCard: {
    marginHorizontal: 14,
    borderRadius: 14,
    borderLeftWidth: 4,
    overflow: "hidden",
  },
  featuredEmptyBox: {
    paddingHorizontal: 16,
    paddingVertical: 18,
  },
  featuredEmptyText: {
    fontSize: 14,
    fontWeight: "500",
    lineHeight: 20,
  },
  featuredItem: {
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  featuredItemTopRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  featuredItemTitle: {
    flex: 1,
    fontSize: 17,
    fontWeight: "700",
    lineHeight: 23,
  },
  featuredMetaText: {
    fontSize: 12,
    fontWeight: "600",
  },
  featuredItemBody: {
    fontSize: 15,
    fontWeight: "400",
    lineHeight: 21,
    marginTop: 6,
  },
  featuredSeparator: {
    height: StyleSheet.hairlineWidth,
  },
  viewAllFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  viewAllText: {
    fontSize: 14,
    fontWeight: "700",
  },
  attachmentChip: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    marginTop: 10,
  },
  attachmentChipText: {
    fontSize: 13,
    fontWeight: "600",
    flexShrink: 1,
  },
  submissionActionsRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 10,
  },
  submissionInfo: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  submittedText: {
    fontSize: 14,
    fontWeight: "600",
    color: "#34C759",
  },
});