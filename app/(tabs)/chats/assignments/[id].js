import AttachmentPreviewList from "../../../../components/chat-info/AttachmentPreviewList";
import MediaViewerModal from "../../../../components/chat/MediaViewerModal";
import { fetchWithDatabaseRetry } from "../../../../utils/databaseRetry";
import AppIcon from "../../../../components/AppIcon";
import {
  Stack,
  useFocusEffect,
  useLocalSearchParams,
  useRouter,
} from "expo-router";
import { useCallback, useRef, useState } from "react";
import {
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import {
  ActivityIndicator,
  Button,
  Surface,
  useTheme,
} from "react-native-paper";

import { API_URL } from "../../../../constants/API";
import { submitAssignment } from "../../../../services/chatService";
import {
  pickDocumentFromDevice,
  pickMediaFromGallery,
} from "../../../../services/attachmentService";
import {
  uploadAttachmentToCloudinary,
  useMediaUploadBusy,
} from "../../../../services/mediaService";
import { getWorkTerm } from "../../../../utils/groupTerminology.mjs";
import { getItem } from "../../../../utils/storage";

const ASSIGNMENTS_PAGE_SIZE = 5;

function mergeAssignmentsById(existing, incoming) {
  const seen = new Set(existing.map((a) => String(a.assignmentId)));
  const merged = [...existing];
  for (const item of incoming) {
    if (!seen.has(String(item.assignmentId))) {
      seen.add(String(item.assignmentId));
      merged.push(item);
    }
  }
  return merged;
}

function normalizeGroupType(raw) {
  const value = Array.isArray(raw) ? raw[0] : raw;
  const upper = String(value || "").trim().toUpperCase();
  return upper === "WORK" || upper === "STUDY" ? upper : null;
}

// assignments / tasks screen
export default function AssignmentsPage() {
  const mediaBusy = useMediaUploadBusy();
  const {
    id: rawId,
    itemId: rawItemId,
    groupType: routeGroupType,
  } = useLocalSearchParams();
  const id = Array.isArray(rawId) ? rawId[0] : rawId;
  const itemId = Array.isArray(rawItemId) ? rawItemId[0] : rawItemId;

  const router = useRouter();
  const theme = useTheme();
  const { colors } = theme;

  const [groupType, setGroupType] = useState(
    normalizeGroupType(routeGroupType),
  );
  const term = getWorkTerm(groupType);
  const isWorkGroup = String(groupType || "").toUpperCase() === "WORK";

  const [assignments, setAssignments] = useState([]);
  const visibleAssignments = itemId
    ? assignments.filter((item) => String(item.assignmentId) === String(itemId))
    : assignments;
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [offset, setOffset] = useState(0);
  const [isAdmin, setIsAdmin] = useState(false);
  const [currentUserId, setCurrentUserId] = useState(null);
  const [mediaViewer, setMediaViewer] = useState(null);
  const requestIdRef = useRef(0);
  const loadingMoreRef = useRef(false);

  // Submit Assignment / Task Modal
  const [selectedAssignment, setSelectedAssignment] = useState(null);
  const [submitModalVisible, setSubmitModalVisible] = useState(false);
  const [submissionFile, setSubmissionFile] = useState(null);
  const [submissionNote, setSubmissionNote] = useState("");
  const [submittedIdentifier, setSubmittedIdentifier] = useState("");
  const [submittedSection, setSubmittedSection] = useState("");
  const [submittedDepartment, setSubmittedDepartment] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");

  const openManageScreen = useCallback(
    (assignmentId) => {
      const params = { chatId: id };
      if (groupType) params.groupType = groupType;
      if (assignmentId != null) params.assignmentId = assignmentId;
      router.push({
        pathname: "/chats/assignments/manage",
        params,
      });
    },
    [router, id, groupType],
  );

  const resetSubmissionForm = () => {
    setSubmissionFile(null);
    setSubmissionNote("");
    setSubmittedIdentifier("");
    setSubmittedSection("");
    setSubmittedDepartment("");
    setSubmitError("");
  };

  const openSubmitModal = (item) => {
    setSelectedAssignment(item);
    setSubmissionFile(null);
    setSubmissionNote(item?.userSubmission?.note || "");
    setSubmittedIdentifier(item?.userSubmission?.submittedIdentifier || "");
    setSubmittedSection(item?.userSubmission?.submittedSection || "");
    setSubmittedDepartment(item?.userSubmission?.submittedDepartment || "");
    setSubmitError("");
    setSubmitModalVisible(true);
  };

  // loads assignments and the member's group role
  const loadAssignmentsAndRole = useCallback(async () => {
    if (!id) return;
    const reqId = ++requestIdRef.current;
    loadingMoreRef.current = false;
    setLoadingMore(false);
    try {
      const storedSession = await getItem("user_session");
      if (reqId !== requestIdRef.current) return;
      const session = JSON.parse(storedSession || "{}");
      const token = session.token;
      const sessionUserId = session.userId || session.user?.userId;
      setCurrentUserId(sessionUserId || null);
      if (!token) return;

      const assignmentsUrl = itemId
        ? `${API_URL}/api/chats/${id}/assignments?itemId=${encodeURIComponent(String(itemId))}`
        : `${API_URL}/api/chats/${id}/assignments?limit=${ASSIGNMENTS_PAGE_SIZE}&offset=0`;

      const [assignmentsRes, membersRes] = await Promise.all([
        fetchWithDatabaseRetry(assignmentsUrl, {
          headers: { Authorization: `Bearer ${token}` },
        }),
        fetchWithDatabaseRetry(`${API_URL}/api/chats/${id}/members`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
      ]);
      if (reqId !== requestIdRef.current) return;

      if (assignmentsRes.ok) {
        const data = await assignmentsRes.json();
        const incoming = data.assignments || [];
        setAssignments(incoming);
        setOffset(incoming.length);
        setHasMore(!itemId && Boolean(data.hasMore) && incoming.length > 0);
        const serverType = normalizeGroupType(data.groupType);
        if (serverType) setGroupType(serverType);
      }

      if (membersRes.ok) {
        const mData = await membersRes.json();
        const me = (mData.members || []).find(
          (m) => String(m.userId) === String(sessionUserId),
        );
        setIsAdmin(me?.role === "ADMIN");
      }
    } catch (err) {
      console.error("Load assignments error:", err);
    } finally {
      if (reqId === requestIdRef.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [id, itemId]);

  const loadMoreAssignments = useCallback(async () => {
    if (
      !id ||
      itemId ||
      loading ||
      refreshing ||
      loadingMore ||
      loadingMoreRef.current ||
      !hasMore
    ) {
      return;
    }
    const reqId = requestIdRef.current;
    loadingMoreRef.current = true;
    try {
      setLoadingMore(true);
      const storedSession = await getItem("user_session");
      if (reqId !== requestIdRef.current) return;
      const token = JSON.parse(storedSession || "{}")?.token;
      if (!token || reqId !== requestIdRef.current) return;

      const res = await fetchWithDatabaseRetry(
        `${API_URL}/api/chats/${id}/assignments?limit=${ASSIGNMENTS_PAGE_SIZE}&offset=${offset}`,
        { headers: { Authorization: `Bearer ${token}` } },
      );
      if (reqId !== requestIdRef.current) return;

      if (res.ok) {
        const data = await res.json();
        const incoming = data.assignments || [];
        setAssignments((prev) => mergeAssignmentsById(prev, incoming));
        setOffset((prev) => prev + incoming.length);
        setHasMore(Boolean(data.hasMore) && incoming.length > 0);
        const serverType = normalizeGroupType(data.groupType);
        if (serverType) setGroupType(serverType);
      }
    } catch (err) {
      console.error("Load more assignments error:", err);
    } finally {
      if (reqId === requestIdRef.current) {
        loadingMoreRef.current = false;
        setLoadingMore(false);
      }
    }
  }, [id, itemId, loading, refreshing, loadingMore, hasMore, offset]);

  useFocusEffect(
    useCallback(() => {
      loadAssignmentsAndRole();
    }, [loadAssignmentsAndRole]),
  );

  // picks submission file
  const handlePickSubmissionFile = async () => {
    setSubmitError("");
    try {
      const picked = await pickDocumentFromDevice();
      if (picked) {
        setSubmissionFile(picked);
      }
    } catch (err) {
      setSubmitError(err.message || "Could not pick file.");
    }
  };

  // picks submission media
  const handlePickSubmissionMedia = async () => {
    setSubmitError("");
    try {
      const picked = await pickMediaFromGallery();
      if (picked) {
        setSubmissionFile(picked);
      }
    } catch (err) {
      setSubmitError(err.message || "Could not pick media.");
    }
  };

  // uploads the selected file before submitting the assignment / task
  const handleSubmitAssignment = async () => {
    setSubmitError("");
    if (!submissionFile || !selectedAssignment) {
      setSubmitError("Please choose a file to submit.");
      return;
    }

    const trimmedId = submittedIdentifier.trim();
    const trimmedSection = submittedSection.trim();
    const trimmedDept = submittedDepartment.trim();

    if (selectedAssignment.requireId && !trimmedId) {
      setSubmitError(
        isWorkGroup
          ? "Employee / Member ID is required."
          : "Student ID is required.",
      );
      return;
    }
    if (!isWorkGroup && selectedAssignment.requireSection && !trimmedSection) {
      setSubmitError("Section is required.");
      return;
    }
    if (isWorkGroup && selectedAssignment.requireDepartment && !trimmedDept) {
      setSubmitError("Department / Team is required.");
      return;
    }

    try {
      setSubmitting(true);
      const storedSession = await getItem("user_session");
      const token = JSON.parse(storedSession || "{}")?.token;
      if (!token) {
        setSubmitError("User session not found. Please log in again.");
        return;
      }

      const uploaded = await uploadAttachmentToCloudinary(
        submissionFile,
        token,
      );

      await submitAssignment(selectedAssignment.assignmentId, token, {
        fileUrl: uploaded.fileUrl,
        fileName: uploaded.fileName,
        fileType: uploaded.fileType,
        fileSize: uploaded.fileSize,
        note: submissionNote.trim(),
        submittedIdentifier: trimmedId || undefined,
        submittedSection: !isWorkGroup ? trimmedSection || undefined : undefined,
        submittedDepartment: isWorkGroup ? trimmedDept || undefined : undefined,
      });

      setSubmitModalVisible(false);
      resetSubmissionForm();
      loadAssignmentsAndRole();
    } catch (err) {
      setSubmitError(err.message || `Could not submit ${term.lowerSingular}.`);
    } finally {
      setSubmitting(false);
    }
  };

  const openSubmissions = (item) => {
    router.push({
      pathname: `/chats/assignments/submissions/${item.assignmentId}`,
      params: {
        chatId: id,
        ...(groupType ? { groupType } : {}),
        ...(item.title ? { title: item.title } : {}),
      },
    });
  };

  const formatDate = (iso) => {
    if (!iso) return "";
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";
    return d.toLocaleDateString([], {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  };

  const renderAssignmentItem = ({ item }) => {
    const isCreator =
      currentUserId != null &&
      String(item.createdBy) === String(currentUserId);
    const canEdit = isAdmin || isCreator;
    const canViewSubs =
      item.canViewSubmissions === true ||
      (isAdmin && item.canViewSubmissions !== false);
    const isRejected =
      String(item.userSubmission?.status || "").toUpperCase() === "REJECTED";

    return (
      <Surface
        elevation={2}
        style={[
          styles.assignmentCard,
          {
            backgroundColor: colors.surface,
            borderLeftColor: colors.tertiary,
          },
        ]}
      >
        <View style={styles.cardTopRow}>
          <View
            style={[
              styles.badge,
              { backgroundColor: colors.tertiaryContainer },
            ]}
          >
            <AppIcon
              name="document-text"
              size={13}
              color={colors.onTertiaryContainer}
            />
            <Text
              style={[
                styles.badgeText,
                { color: colors.onTertiaryContainer },
              ]}
            >
              {term.singular.toUpperCase()}
            </Text>
          </View>

          {!!item.dueDate && (
            <Text
              style={[
                styles.dueText,
                { color: colors.onSurfaceVariant },
              ]}
            >
              Due {formatDate(item.dueDate)}
            </Text>
          )}
        </View>

        <Text style={[styles.cardTitle, { color: colors.onSurface }]}>
          {item.title}
        </Text>

        {!!item.description && (
          <Text
            style={[
              styles.cardBody,
              { color: colors.onSurfaceVariant },
            ]}
          >
            {item.description}
          </Text>
        )}

        {/* Question PDFs / Attached Files */}
        <AttachmentPreviewList
          attachments={item.attachments}
          onOpenImage={setMediaViewer}
          onOpenVideo={setMediaViewer}
        />

        <View style={styles.actionFooter}>
          {isAdmin ? (
            <View style={styles.adminActionRow}>
              {canViewSubs && (
                <Button
                  mode="contained-tonal"
                  icon="folder-open-outline"
                  onPress={() => openSubmissions(item)}
                >
                  View Submissions
                </Button>
              )}
              {canEdit && (
                <Button
                  mode="outlined"
                  icon="pencil-outline"
                  onPress={() => openManageScreen(item.assignmentId)}
                >
                  Edit
                </Button>
              )}
            </View>
          ) : (
            <>
              {(canViewSubs || canEdit) && (
                <View style={[styles.adminActionRow, { marginBottom: 10 }]}>
                  {canViewSubs && (
                    <Button
                      mode="contained-tonal"
                      compact
                      icon="folder-open-outline"
                      onPress={() => openSubmissions(item)}
                    >
                      View Submissions
                    </Button>
                  )}
                  {canEdit && (
                    <Button
                      mode="outlined"
                      compact
                      icon="pencil-outline"
                      onPress={() => openManageScreen(item.assignmentId)}
                    >
                      Edit
                    </Button>
                  )}
                </View>
              )}
              {item.userSubmission ? (
                <View>
                  <View style={styles.submittedStatusRow}>
                    {isRejected ? (
                      <View
                        style={[
                          styles.rejectedBadge,
                          { backgroundColor: colors.error },
                        ]}
                      >
                        <Text
                          style={[
                            styles.rejectedBadgeText,
                            { color: colors.onError },
                          ]}
                        >
                          REJECTED
                        </Text>
                      </View>
                    ) : (
                      <View style={styles.submittedCue}>
                        <AppIcon
                          name="checkmark-circle"
                          size={16}
                          color={colors.primary}
                        />
                        <Text
                          style={[
                            styles.submittedCueText,
                            { color: colors.primary },
                          ]}
                        >
                          Submitted
                        </Text>
                      </View>
                    )}
                    <Button
                      mode="outlined"
                      compact
                      disabled={item.isLocked}
                      onPress={() => openSubmitModal(item)}
                    >
                      Resubmit
                    </Button>
                  </View>

                  <View style={styles.submittedPreview}>
                    <AttachmentPreviewList
                      compact
                      attachments={[
                        {
                          fileUrl:
                            item.userSubmission.fileUrl ||
                            item.userSubmission.filePath,
                          fileName: item.userSubmission.fileName,
                          fileType: item.userSubmission.fileType,
                          fileSize: item.userSubmission.fileSize,
                        },
                      ]}
                      onOpenImage={setMediaViewer}
                      onOpenVideo={setMediaViewer}
                    />
                  </View>

                  {isRejected && !!item.userSubmission.rejectionNote && (
                    <Text
                      style={[
                        styles.rejectedNote,
                        { color: colors.error },
                      ]}
                    >
                      {item.userSubmission.rejectionNote}
                    </Text>
                  )}

                  {(item.userSubmission.submittedIdentifier ||
                    item.userSubmission.submittedSection ||
                    item.userSubmission.submittedDepartment) && (
                      <View style={styles.submittedMetaRow}>
                        {!!item.userSubmission.submittedIdentifier && (
                          <Text
                            style={[
                              styles.submittedMetaText,
                              { color: colors.onSurfaceVariant },
                            ]}
                          >
                            ID: {item.userSubmission.submittedIdentifier}
                          </Text>
                        )}
                        {!!item.userSubmission.submittedSection && (
                          <Text
                            style={[
                              styles.submittedMetaText,
                              { color: colors.onSurfaceVariant },
                            ]}
                          >
                            Section: {item.userSubmission.submittedSection}
                          </Text>
                        )}
                        {!!item.userSubmission.submittedDepartment && (
                          <Text
                            style={[
                              styles.submittedMetaText,
                              { color: colors.onSurfaceVariant },
                            ]}
                          >
                            Dept: {item.userSubmission.submittedDepartment}
                          </Text>
                        )}
                      </View>
                    )}
                </View>
              ) : (
                <Button
                  mode="contained"
                  icon="upload-outline"
                  disabled={item.isLocked}
                  onPress={() => openSubmitModal(item)}
                >
                  {item.isLocked
                    ? "Submissions Locked"
                    : `Submit ${term.singular}`}
                </Button>
              )}
            </>
          )}
        </View>
      </Surface>
    );
  };

  return (
    <>
      <Stack.Screen
        options={{
          title: term.plural,
          headerBackTitleVisible: false,
          headerStyle: { backgroundColor: colors.background },
          headerTintColor: colors.onBackground,
          headerRight: () =>
            isAdmin ? (
              <Button compact mode="text" onPress={() => openManageScreen()}>
                + Create
              </Button>
            ) : null,
        }}
      />

      {loading ? (
        <View style={[styles.center, { backgroundColor: colors.background }]}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      ) : (
        <FlatList
          data={visibleAssignments}
          keyExtractor={(item, idx) => String(item.assignmentId ?? idx)}
          renderItem={renderAssignmentItem}
          style={[styles.container, { backgroundColor: colors.background }]}
          contentContainerStyle={styles.content}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                loadAssignmentsAndRole();
              }}
              tintColor={colors.primary}
            />
          }
          onEndReached={loadMoreAssignments}
          onEndReachedThreshold={0.4}
          ListHeaderComponent={
            itemId ? (
              <Button onPress={() => router.setParams({ itemId: "" })}>
                View all {term.lowerPlural}
              </Button>
            ) : null
          }
          ListEmptyComponent={
            itemId ? (
              <Text style={{ color: colors.onSurface }}>
                This {term.lowerSingular} is unavailable.
              </Text>
            ) : (
              <View style={styles.emptyBox}>
                <AppIcon
                  name="document-text-outline"
                  size={48}
                  color={colors.onSurfaceVariant}
                />
                <Text
                  style={[styles.emptyTitle, { color: colors.onBackground }]}
                >
                  No {term.plural} Yet
                </Text>
                <Text
                  style={[styles.emptyBody, { color: colors.onSurfaceVariant }]}
                >
                  {isWorkGroup
                    ? "Work items assigned to this group will appear here for submission."
                    : "Coursework and tasks assigned to this group will appear here for submission."}
                </Text>
                {isAdmin && (
                  <Button
                    mode="contained"
                    style={{ marginTop: 18 }}
                    onPress={() => openManageScreen()}
                  >
                    Create {term.singular}
                  </Button>
                )}
              </View>
            )
          }
          ListFooterComponent={
            loadingMore ? (
              <View style={styles.footerLoader}>
                <ActivityIndicator size="small" color={colors.primary} />
              </View>
            ) : null
          }
          showsVerticalScrollIndicator={false}
          showsHorizontalScrollIndicator={false}
        />
      )}

      {mediaViewer && (
        <MediaViewerModal
          visible
          mediaUrl={mediaViewer.url}
          resolvedUri={mediaViewer.resolvedUri || ""}
          mediaType={mediaViewer.type === "video" ? "video" : "image"}
          fileName={mediaViewer.fileName}
          aspectRatio={mediaViewer.aspectRatio || undefined}
          onClose={() => setMediaViewer(null)}
        />
      )}

      {/* SUBMIT ASSIGNMENT MODAL */}
      <Modal
        visible={submitModalVisible}
        animationType="slide"
        transparent
        onRequestClose={() => {
          if (!submitting) {
            resetSubmissionForm();
            setSubmitModalVisible(false);
          }
        }}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          style={styles.modalOverlay}
        >
          <View
            style={[styles.modalContent, { backgroundColor: colors.surface }]}
          >
            <ScrollView
              bounces={false}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
              showsHorizontalScrollIndicator={false}
            >
              <Text style={[styles.modalTitle, { color: colors.onSurface }]}>
                Submit {term.singular}
              </Text>
              <Text
                style={{
                  marginBottom: 12,
                  color: colors.onSurfaceVariant,
                  fontWeight: "600",
                }}
              >
                {selectedAssignment?.title}
              </Text>

              {/* F1: Submitter ID */}
              <TextInput
                placeholder={
                  isWorkGroup
                    ? `Employee / Member ID ${selectedAssignment?.requireId ? "*" : "(optional)"}`
                    : `Student ID ${selectedAssignment?.requireId ? "*" : "(optional)"}`
                }
                placeholderTextColor={colors.onSurfaceVariant}
                value={submittedIdentifier}
                onChangeText={setSubmittedIdentifier}
                style={[
                  styles.input,
                  {
                    color: colors.onSurface,
                    borderColor:
                      selectedAssignment?.requireId &&
                        !submittedIdentifier.trim() &&
                        submitError
                        ? colors.error
                        : colors.outline,
                  },
                ]}
              />

              {/* F1: Section for STUDY groups */}
              {!isWorkGroup && (
                <TextInput
                  placeholder={`Section ${selectedAssignment?.requireSection ? "*" : "(optional)"}`}
                  placeholderTextColor={colors.onSurfaceVariant}
                  value={submittedSection}
                  onChangeText={setSubmittedSection}
                  style={[
                    styles.input,
                    {
                      color: colors.onSurface,
                      borderColor:
                        selectedAssignment?.requireSection &&
                          !submittedSection.trim() &&
                          submitError
                          ? colors.error
                          : colors.outline,
                    },
                  ]}
                />
              )}

              {/* F1: Department for WORK groups */}
              {isWorkGroup && (
                <TextInput
                  placeholder={`Department / Team ${selectedAssignment?.requireDepartment ? "*" : "(optional)"}`}
                  placeholderTextColor={colors.onSurfaceVariant}
                  value={submittedDepartment}
                  onChangeText={setSubmittedDepartment}
                  style={[
                    styles.input,
                    {
                      color: colors.onSurface,
                      borderColor:
                        selectedAssignment?.requireDepartment &&
                          !submittedDepartment.trim() &&
                          submitError
                          ? colors.error
                          : colors.outline,
                    },
                  ]}
                />
              )}

              <View style={styles.attachBtnRow}>
                <Button
                  mode="outlined"
                  icon="upload"
                  style={{ flex: 1 }}
                  disabled={mediaBusy || submitting}
                  onPress={handlePickSubmissionFile}
                >
                  Select File
                </Button>
                <Button
                  mode="outlined"
                  icon="image-outline"
                  style={{ flex: 1 }}
                  disabled={mediaBusy || submitting}
                  onPress={handlePickSubmissionMedia}
                >
                  Photo / Video
                </Button>
              </View>

              {submissionFile && (
                <View
                  style={[
                    styles.selectedFileChip,
                    {
                      backgroundColor: colors.secondaryContainer,
                      marginTop: 10,
                    },
                  ]}
                >
                  <AppIcon
                    name="document-attach-outline"
                    size={16}
                    color={colors.onSecondaryContainer}
                  />
                  <Text
                    numberOfLines={1}
                    style={[
                      styles.selectedFileText,
                      { color: colors.onSecondaryContainer },
                    ]}
                  >
                    {submissionFile.name}
                  </Text>
                  <Pressable onPress={() => setSubmissionFile(null)}>
                    <AppIcon
                      name="close-circle"
                      size={17}
                      color={colors.onSecondaryContainer}
                    />
                  </Pressable>
                </View>
              )}

              <TextInput
                placeholder={
                  isWorkGroup
                    ? "Notes (optional)"
                    : "Notes for instructor (optional)"
                }
                placeholderTextColor={colors.onSurfaceVariant}
                value={submissionNote}
                onChangeText={setSubmissionNote}
                style={[
                  styles.input,
                  {
                    color: colors.onSurface,
                    borderColor: colors.outline,
                    marginTop: 12,
                  },
                ]}
              />

              {!!submitError && (
                <Text
                  accessibilityRole="alert"
                  style={[styles.inlineError, { color: colors.error }]}
                >
                  {submitError}
                </Text>
              )}

              <View style={styles.modalButtons}>
                <Button
                  disabled={submitting}
                  onPress={() => {
                    resetSubmissionForm();
                    setSubmitModalVisible(false);
                  }}
                >
                  Cancel
                </Button>
                <Button
                  mode="contained"
                  loading={submitting}
                  disabled={submitting}
                  onPress={handleSubmitAssignment}
                >
                  Submit
                </Button>
              </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: 16, paddingBottom: 36, gap: 14 },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  footerLoader: { paddingVertical: 12, alignItems: "center" },
  emptyBox: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 70,
    paddingHorizontal: 24,
  },
  emptyTitle: { fontSize: 19, fontWeight: "700", marginTop: 14 },
  emptyBody: {
    fontSize: 14,
    textAlign: "center",
    marginTop: 6,
    lineHeight: 20,
  },
  assignmentCard: {
    borderRadius: 14,
    borderLeftWidth: 4,
    padding: 16,
  },
  cardTopRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 10,
  },
  badge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  badgeText: { fontSize: 11, fontWeight: "700", letterSpacing: 0.4 },
  dueText: { fontSize: 12, fontWeight: "600" },
  cardTitle: { fontSize: 19, fontWeight: "700", lineHeight: 25 },
  cardBody: { fontSize: 15, lineHeight: 22, marginTop: 8 },
  actionFooter: { marginTop: 14 },
  adminActionRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 8,
  },
  submittedMetaRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
    marginTop: 6,
  },
  submittedMetaText: {
    fontSize: 12,
    fontWeight: "600",
  },
  submittedStatusRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    marginBottom: 8,
  },
  submittedCue: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  submittedCueText: {
    fontSize: 12,
    fontWeight: "700",
    letterSpacing: 0.3,
  },
  submittedPreview: {
    width: "100%",
  },
  rejectedBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  rejectedBadgeText: {
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 0.3,
  },
  rejectedNote: {
    fontSize: 13,
    fontWeight: "600",
    marginTop: 6,
  },
  attachBtnRow: {
    flexDirection: "row",
    gap: 8,
  },
  selectedFileChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  selectedFileText: {
    flex: 1,
    fontSize: 13,
    fontWeight: "600",
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.55)",
    justifyContent: "center",
    padding: 20,
  },
  modalContent: {
    borderRadius: 14,
    padding: 20,
    maxHeight: "88%",
  },
  modalTitle: { fontSize: 18, fontWeight: "700", marginBottom: 14 },
  input: { borderWidth: 1, borderRadius: 10, padding: 12, marginBottom: 12 },
  modalButtons: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: 10,
    marginTop: 14,
  },
  inlineError: {
    fontSize: 13,
    fontWeight: "600",
    marginTop: 10,
  },
});