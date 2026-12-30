import AppIcon from "../AppIcon";
import { useRouter } from "expo-router";
import { Alert, Pressable, StyleSheet, Text, View } from "react-native";
import { Button, Surface, useTheme } from "react-native-paper";

import { getWorkTerm } from "../../utils/groupTerminology.mjs";
import { openDocumentInApp } from "../../utils/mediaUtils";

// group academic section component
export default function GroupAcademicSection({
  chatId,
  groupType,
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
  const term = getWorkTerm(groupType);
  const assignmentsRoute = groupType
    ? `/chats/assignments/${chatId}?groupType=${encodeURIComponent(groupType)}`
    : `/chats/assignments/${chatId}`;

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
            <AppIcon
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
          <AppIcon
            name="chevron-forward"
            size={20}
            color={colors.onSurfaceVariant}
          />
        </Pressable>

        {isAdmin && (
          <Button compact mode="contained-tonal" onPress={onOpenNoticeModal}>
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
                        <AppIcon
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
              <AppIcon name="arrow-forward" size={16} color={colors.primary} />
            </Pressable>
          </>
        )}
      </Surface>

      {/* ASSIGNMENTS / TASKS */}
      <View style={styles.featuredHeaderRow}>
        <Pressable
          style={styles.featuredHeaderButton}
          onPress={() => router.push(assignmentsRoute)}
        >
          <View
            style={[
              styles.featuredIconCircle,
              { backgroundColor: colors.tertiaryContainer },
            ]}
          >
            <AppIcon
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
            {term.plural}
          </Text>
          <AppIcon
            name="chevron-forward"
            size={20}
            color={colors.onSurfaceVariant}
          />
        </Pressable>

        {isAdmin && (
          <Button
            compact
            mode="contained-tonal"
            onPress={() =>
              router.push({
                pathname: "/chats/assignments/manage",
                params: { chatId, groupType },
              })
            }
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
            onPress={() => router.push(assignmentsRoute)}
          >
            <Text
              style={[
                styles.featuredEmptyText,
                { color: colors.onSurfaceVariant },
              ]}
            >
              No {term.lowerPlural} posted yet. Tap to view {term.lowerPlural}{" "}
              page.
            </Text>
          </Pressable>
        ) : (
          <>
            {assignments.slice(0, 2).map((item, index) => {
              const canViewSubs =
                item.canViewSubmissions === true ||
                (isAdmin && item.canViewSubmissions !== false);

              return (
              <Pressable
                key={item.assignmentId || index}
                onPress={() => router.push(assignmentsRoute)}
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
                        <AppIcon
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

                  {canViewSubs && (
                    <Button
                      mode="contained-tonal"
                      compact
                      icon="folder-open-outline"
                      style={{ marginTop: 10, alignSelf: "flex-start" }}
                      onPress={() => {
                        if (onViewSubmissions) {
                          onViewSubmissions(item.assignmentId, item);
                        } else {
                          router.push({
                            pathname: `/chats/assignments/submissions/${item.assignmentId}`,
                            params: {
                              chatId,
                              groupType,
                              ...(item.title ? { title: item.title } : {}),
                            },
                          });
                        }
                      }}
                    >
                      View Submissions
                    </Button>
                  )}

                  {!isAdmin &&
                    (item.userSubmission ? (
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
                          <AppIcon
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
                        Submit {term.singular}
                      </Button>
                    ))}
                </View>
              </Pressable>
              );
            })}

            <Pressable
              style={[
                styles.viewAllFooter,
                { borderTopColor: colors.outlineVariant },
              ]}
              onPress={() => router.push(assignmentsRoute)}
            >
              <Text style={[styles.viewAllText, { color: colors.primary }]}>
                Open {term.plural} Page ({assignments.length})
              </Text>
              <AppIcon name="arrow-forward" size={16} color={colors.primary} />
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
