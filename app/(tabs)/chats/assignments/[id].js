import { fetchWithDatabaseRetry } from "../../../../utils/databaseRetry";
import AppIcon from "../../../../components/AppIcon";
import {
  Stack,
  useFocusEffect,
  useLocalSearchParams,
  useRouter,
} from "expo-router";
import { useCallback, useState } from "react";
import {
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
import { openDocumentInApp } from "../../../../utils/mediaUtils";
import { getItem } from "../../../../utils/storage";

// safely extract an error message even when a proxy returns non-json text
async function parseErrorResponse(res, fallback) {
  const text = await res.text().catch(() => "");
  if (text) {
    try {
      const data = JSON.parse(text);
      return data?.error || data?.message || fallback;
    } catch {
      return `${fallback} (HTTP ${res.status})`;
    }
  }
  return res.status ? `${fallback} (HTTP ${res.status})` : fallback;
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
  const [isAdmin, setIsAdmin] = useState(false);
  const [currentUserId, setCurrentUserId] = useState(null);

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

  // Admin Submissions Modal
  const [submissionsModalVisible, setSubmissionsModalVisible] = useState(false);
  const [submissions, setSubmissions] = useState([]);
  const [loadingSubmissions, setLoadingSubmissions] = useState(false);
  const [submissionsError, setSubmissionsError] = useState("");

  // loads assignments and the member's group role
  const loadAssignmentsAndRole = useCallback(async () => {
    if (!id) return;
    try {
      const storedSession = await getItem("user_session");
      const session = JSON.parse(storedSession || "{}");
      const token = session.token;
      const sessionUserId = session.userId || session.user?.userId;
      setCurrentUserId(sessionUserId || null);
      if (!token) return;

      const [assignmentsRes, membersRes] = await Promise.all([
        fetchWithDatabaseRetry(`${API_URL}/api/chats/${id}/assignments`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
        fetchWithDatabaseRetry(`${API_URL}/api/chats/${id}/members`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
      ]);

      if (assignmentsRes.ok) {
        const data = await assignmentsRes.json();
        setAssignments(data.assignments || []);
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
      setLoading(false);
      setRefreshing(false);
    }
  }, [id]);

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

  const handleViewSubmissions = async (assignmentId) => {
    try {
      setSubmissionsError("");
      setLoadingSubmissions(true);
      setSubmissionsModalVisible(true);
      const storedSession = await getItem("user_session");
      const token = JSON.parse(storedSession || "{}")?.token;
      if (!token) {
        setSubmissionsError("User session not found. Please log in again.");
        return;
      }

      const res = await fetchWithDatabaseRetry(
        `${API_URL}/api/assignments/${assignmentId}/submissions`,
        {
          headers: { Authorization: `Bearer ${token}` },
        },
      );

      if (res.ok) {
        const data = await res.json();
        setSubmissions(data.submissions || []);
      } else {
        setSubmissionsError(
          await parseErrorResponse(res, "Failed to load submissions."),
        );
      }
    } catch {
      setSubmissionsError("Could not fetch submissions.");
    } finally {
      setLoadingSubmissions(false);
    }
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
        <ScrollView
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
        >
          {itemId && (
            <Button onPress={() => router.setParams({ itemId: "" })}>
              View all {term.lowerPlural}
            </Button>
          )}
          {itemId && visibleAssignments.length === 0 ? (
            <Text style={{ color: colors.onSurface }}>
              This {term.lowerSingular} is unavailable.
            </Text>
          ) : visibleAssignments.length === 0 ? (
            <View style={styles.emptyBox}>
              <AppIcon
                name="document-text-outline"
                size={48}
                color={colors.onSurfaceVariant}
              />
              <Text style={[styles.emptyTitle, { color: colors.onBackground }]}>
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
          ) : (
            visibleAssignments.map((item, idx) => {
              const isCreator =
                currentUserId != null &&
                String(item.createdBy) === String(currentUserId);
              const canEdit = isAdmin || isCreator;
              const canViewSubs =
                item.canViewSubmissions === true ||
                (isAdmin && item.canViewSubmissions !== false);

              return (
                <Surface
                  key={item.assignmentId || idx}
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
                  {item.attachments &&
                    item.attachments.map((att, attIdx) => (
                      <Pressable
                        key={att.attachmentId || attIdx}
                        style={[
                          styles.attachmentChip,
                          { backgroundColor: colors.secondaryContainer },
                        ]}
                        onPress={() =>
                          openDocumentInApp(
                            att.filePath || att.fileUrl,
                            att.fileName,
                          )
                        }
                      >
                        <AppIcon
                          name="document-attach-outline"
                          size={17}
                          color={colors.onSecondaryContainer}
                        />
                        <Text
                          numberOfLines={1}
                          style={[
                            styles.attachmentText,
                            { color: colors.onSecondaryContainer },
                          ]}
                        >
                          {att.fileName || "Question Attachment"}
                        </Text>
                      </Pressable>
                    ))}

                  <View style={styles.actionFooter}>
                    {isAdmin ? (
                      <View style={styles.adminActionRow}>
                        {canViewSubs && (
                          <Button
                            mode="contained-tonal"
                            icon="folder-open-outline"
                            onPress={() =>
                              handleViewSubmissions(item.assignmentId)
                            }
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
                          <View
                            style={[
                              styles.adminActionRow,
                              { marginBottom: 10 },
                            ]}
                          >
                            {canViewSubs && (
                              <Button
                                mode="contained-tonal"
                                compact
                                icon="folder-open-outline"
                                onPress={() =>
                                  handleViewSubmissions(item.assignmentId)
                                }
                              >
                                View Submissions
                              </Button>
                            )}
                            {canEdit && (
                              <Button
                                mode="outlined"
                                compact
                                icon="pencil-outline"
                                onPress={() =>
                                  openManageScreen(item.assignmentId)
                                }
                              >
                                Edit
                              </Button>
                            )}
                          </View>
                        )}
                        {item.userSubmission ? (
                          <View>
                            <View style={styles.submittedRow}>
                              <Pressable
                                style={styles.submittedBadge}
                                onPress={() =>
                                  openDocumentInApp(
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
                                <Text
                                  style={styles.submittedText}
                                  numberOfLines={1}
                                >
                                  {item.userSubmission.fileName}
                                </Text>
                              </Pressable>

                              <Button
                                mode="outlined"
                                compact
                                onPress={() => openSubmitModal(item)}
                              >
                                Resubmit
                              </Button>
                            </View>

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
                                      ID:{" "}
                                      {item.userSubmission.submittedIdentifier}
                                    </Text>
                                  )}
                                  {!!item.userSubmission.submittedSection && (
                                    <Text
                                      style={[
                                        styles.submittedMetaText,
                                        { color: colors.onSurfaceVariant },
                                      ]}
                                    >
                                      Section:{" "}
                                      {item.userSubmission.submittedSection}
                                    </Text>
                                  )}
                                  {!!item.userSubmission.submittedDepartment && (
                                    <Text
                                      style={[
                                        styles.submittedMetaText,
                                        { color: colors.onSurfaceVariant },
                                      ]}
                                    >
                                      Dept:{" "}
                                      {item.userSubmission.submittedDepartment}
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
            })
          )}
        </ScrollView>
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

      {/* ADMIN SUBMISSIONS MODAL */}
      <Modal
        visible={submissionsModalVisible}
        animationType="slide"
        transparent
        onRequestClose={() => setSubmissionsModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View
            style={[
              styles.modalContent,
              { backgroundColor: colors.surface, maxHeight: "80%" },
            ]}
          >
            <Text style={[styles.modalTitle, { color: colors.onSurface }]}>
              {isWorkGroup ? "Member Submissions" : "Student Submissions"}
            </Text>

            {loadingSubmissions ? (
              <ActivityIndicator
                style={{ marginVertical: 20 }}
                color={colors.primary}
              />
            ) : submissionsError ? (
              <Text
                accessibilityRole="alert"
                style={[
                  styles.inlineError,
                  { color: colors.error, marginVertical: 15 },
                ]}
              >
                {submissionsError}
              </Text>
            ) : submissions.length === 0 ? (
              <Text
                style={{ marginVertical: 15, color: colors.onSurfaceVariant }}
              >
                No submissions received yet.
              </Text>
            ) : (
              <ScrollView style={{ marginVertical: 8 }}>
                {submissions.map((sub, idx) => (
                  <View
                    key={sub.submissionId || idx}
                    style={{ marginBottom: 14 }}
                  >
                    <Text
                      style={{ fontWeight: "700", color: colors.onSurface }}
                    >
                      {sub.studentName || "Student"}
                    </Text>
                    {!!sub.note && (
                      <Text
                        style={{
                          fontSize: 13,
                          color: colors.onSurfaceVariant,
                          marginTop: 2,
                        }}
                      >
                        Note: {sub.note}
                      </Text>
                    )}
                    <Pressable
                      style={[
                        styles.attachmentChip,
                        { backgroundColor: colors.secondaryContainer },
                      ]}
                      onPress={() =>
                        openDocumentInApp(
                          sub.fileUrl || sub.filePath,
                          sub.fileName,
                        )
                      }
                    >
                      <AppIcon
                        name="download-outline"
                        size={17}
                        color={colors.onSecondaryContainer}
                      />
                      <Text
                        style={[
                          styles.attachmentText,
                          { color: colors.onSecondaryContainer },
                        ]}
                      >
                        {sub.fileName || "Open Submission"}
                      </Text>
                    </Pressable>
                  </View>
                ))}
              </ScrollView>
            )}

            <View style={styles.modalButtons}>
              <Button onPress={() => setSubmissionsModalVisible(false)}>
                Close
              </Button>
            </View>
          </View>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: 16, paddingBottom: 36, gap: 14 },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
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
  submittedRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  submittedBadge: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  submittedText: {
    flex: 1,
    fontSize: 14,
    fontWeight: "600",
    color: "#34C759",
  },
  attachmentChip: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 8,
    marginTop: 10,
  },
  attachmentText: { fontSize: 13, fontWeight: "600", flexShrink: 1 },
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