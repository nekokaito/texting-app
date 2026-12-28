import GroupRolePicker from "./GroupRolePicker";
import AppIcon from "../AppIcon";
import { useEffect, useState } from "react";
import {
  Dimensions,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { ActivityIndicator, Button, useTheme } from "react-native-paper";

import { API_URL } from "../../constants/API";
import {
  pickDocumentFromDevice,
  pickMediaFromGallery,
} from "../../services/attachmentService";
import {
  uploadAttachmentToCloudinary,
  useMediaUploadBusy,
} from "../../services/mediaService";
import { getWorkTerm } from "../../utils/groupTerminology.mjs";
import { openDocumentInApp } from "../../utils/mediaUtils";
import { getItem } from "../../utils/storage";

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

// shows group forms for notices, submissions, and admin submission review
export default function AcademicModals({
  chatId,
  groupType,
  roleToken,
  noticeModalVisible,
  onCloseNoticeModal,
  onNoticeCreated,
  submissionModalVisible,
  selectedAssignment,
  onCloseSubmissionModal,
  onAssignmentSubmitted,
  adminSubmissionsModalVisible,
  loadingSubmissions,
  currentSubmissions,
  onCloseAdminSubmissionsModal,
}) {
  const { colors } = useTheme();
  const term = getWorkTerm(groupType);
  const isWorkGroup = String(groupType || "").toUpperCase() === "WORK";
  const { width: windowWidth, height: windowHeight } = Dimensions.get("window");

  // Create Notice State
  const [noticeRoleId, setNoticeRoleId] = useState(null);
  const [noticeTitle, setNoticeTitle] = useState("");
  const [noticeContent, setNoticeContent] = useState("");
  const mediaBusy = useMediaUploadBusy();
  const [noticeAttachments, setNoticeAttachments] = useState([]);
  const [postingNotice, setPostingNotice] = useState(false);
  const [noticeError, setNoticeError] = useState("");

  // Submit Assignment / Task State
  const [submissionFile, setSubmissionFile] = useState(null);
  const [submissionNote, setSubmissionNote] = useState("");
  const [submittedIdentifier, setSubmittedIdentifier] = useState("");
  const [submittedSection, setSubmittedSection] = useState("");
  const [submittedDepartment, setSubmittedDepartment] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submissionError, setSubmissionError] = useState("");

  // Admin submission file error
  const [adminFileError, setAdminFileError] = useState("");

  const resetSubmissionForm = () => {
    setSubmissionFile(null);
    setSubmissionNote("");
    setSubmittedIdentifier("");
    setSubmittedSection("");
    setSubmittedDepartment("");
    setSubmissionError("");
  };

  // prefill F1 metadata and note when reopening a submission (e.g. Resubmit)
  useEffect(() => {
    if (submissionModalVisible && selectedAssignment) {
      setSubmissionFile(null);
      setSubmissionNote(selectedAssignment?.userSubmission?.note || "");
      setSubmittedIdentifier(
        selectedAssignment?.userSubmission?.submittedIdentifier || "",
      );
      setSubmittedSection(
        selectedAssignment?.userSubmission?.submittedSection || "",
      );
      setSubmittedDepartment(
        selectedAssignment?.userSubmission?.submittedDepartment || "",
      );
      setSubmissionError("");
    }
  }, [submissionModalVisible, selectedAssignment]);

  useEffect(() => {
    if (!adminSubmissionsModalVisible) {
      setAdminFileError("");
    }
  }, [adminSubmissionsModalVisible]);

  const pickFileToList = async (setter, setError) => {
    setError("");
    try {
      const picked = await pickDocumentFromDevice();
      if (picked) setter((prev) => [...prev, picked]);
    } catch (err) {
      setError(err.message || "Could not select file.");
    }
  };

  const pickMediaToList = async (setter, setError) => {
    setError("");
    try {
      const picked = await pickMediaFromGallery();
      if (picked) setter((prev) => [...prev, picked]);
    } catch (err) {
      setError(err.message || "Could not select media.");
    }
  };

  const pickSubmissionFile = async (picker, fallback) => {
    setSubmissionError("");
    try {
      const picked = await picker();
      if (picked) setSubmissionFile(picked);
    } catch (err) {
      setSubmissionError(err.message || fallback);
    }
  };

  const handleOpenFile = async (fileUrl, fileName) => {
    setAdminFileError("");
    if (!fileUrl) {
      setAdminFileError("File URL is not available.");
      return;
    }
    await openDocumentInApp(fileUrl, fileName);
  };

  // creates notice
  async function handleCreateNotice() {
    setNoticeError("");
    if (!noticeTitle.trim() || !noticeContent.trim()) {
      setNoticeError("Title and content are required.");
      return;
    }

    try {
      setPostingNotice(true);
      const storedSession = await getItem("user_session");
      const token = JSON.parse(storedSession || "{}")?.token;
      if (!token) {
        setNoticeError("User session not found. Please log in again.");
        return;
      }

      const uploadedAttachments = [];
      for (const item of noticeAttachments) {
        const uploaded = await uploadAttachmentToCloudinary(item, token);
        uploadedAttachments.push(uploaded);
      }

      const res = await fetch(`${API_URL}/api/chats/${chatId}/notices`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          title: noticeTitle.trim(),
          roleId: noticeRoleId,
          content: noticeContent.trim(),
          attachments: uploadedAttachments,
        }),
      });

      if (res.ok) {
        setNoticeError("");
        onCloseNoticeModal();
        setNoticeTitle("");
        setNoticeRoleId(null);
        setNoticeContent("");
        setNoticeAttachments([]);
        onNoticeCreated?.(token);
      } else {
        setNoticeError(
          await parseErrorResponse(res, "Failed to create notice."),
        );
      }
    } catch (err) {
      setNoticeError(err.message || "An unexpected error occurred.");
    } finally {
      setPostingNotice(false);
    }
  }

  async function handleSubmitAssignment() {
    setSubmissionError("");
    if (!submissionFile || !selectedAssignment) {
      setSubmissionError("Please select a file to submit.");
      return;
    }

    const trimmedId = submittedIdentifier.trim();
    const trimmedSection = submittedSection.trim();
    const trimmedDept = submittedDepartment.trim();

    if (selectedAssignment?.requireId && !trimmedId) {
      setSubmissionError(
        isWorkGroup
          ? "Employee / Member ID is required."
          : "Student ID is required.",
      );
      return;
    }

    if (!isWorkGroup && selectedAssignment?.requireSection && !trimmedSection) {
      setSubmissionError("Academic section is required.");
      return;
    }

    if (isWorkGroup && selectedAssignment?.requireDepartment && !trimmedDept) {
      setSubmissionError("Department / Team is required.");
      return;
    }

    try {
      setSubmitting(true);
      const storedSession = await getItem("user_session");
      const token = JSON.parse(storedSession || "{}")?.token;
      if (!token) {
        setSubmissionError("User session not found. Please log in again.");
        return;
      }

      const uploaded = await uploadAttachmentToCloudinary(
        submissionFile,
        token,
      );

      const res = await fetch(
        `${API_URL}/api/assignments/${selectedAssignment.assignmentId}/submit`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            fileUrl: uploaded.fileUrl,
            fileName: uploaded.fileName,
            fileType: uploaded.fileType,
            fileSize: uploaded.fileSize,
            note: submissionNote.trim(),
            submittedIdentifier: trimmedId || undefined,
            submittedSection: !isWorkGroup
              ? trimmedSection || undefined
              : undefined,
            submittedDepartment: isWorkGroup
              ? trimmedDept || undefined
              : undefined,
          }),
        },
      );

      if (res.ok) {
        setSubmissionError("");
        onCloseSubmissionModal();
        resetSubmissionForm();
        onAssignmentSubmitted?.(token);
      } else {
        setSubmissionError(
          await parseErrorResponse(
            res,
            `Failed to submit ${term.lowerSingular}.`,
          ),
        );
      }
    } catch (err) {
      setSubmissionError(err.message || "An unexpected error occurred.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      {/* CREATE NOTICE OVERLAY */}
      {noticeModalVisible && (
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          style={[
            styles.modalOverlay,
            { width: windowWidth, height: windowHeight },
          ]}
        >
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => {
              if (!postingNotice) {
                setNoticeError("");
                onCloseNoticeModal();
              }
            }}
          />
          <View
            style={[
              styles.modalContent,
              {
                backgroundColor: colors.elevation?.level3 || colors.surface,
                borderColor: colors.outlineVariant,
              },
            ]}
          >
            <ScrollView
              bounces={false}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              <Text style={[styles.modalTitle, { color: colors.onSurface }]}>
                New Notice & Announcement
              </Text>
              <GroupRolePicker
                chatId={chatId}
                token={roleToken}
                enabled={noticeModalVisible}
                value={noticeRoleId}
                onChange={setNoticeRoleId}
              />
              <TextInput
                placeholder="Announcement Title"
                placeholderTextColor={colors.onSurfaceVariant}
                value={noticeTitle}
                onChangeText={setNoticeTitle}
                style={[
                  styles.input,
                  { color: colors.onSurface, borderColor: colors.outline },
                ]}
              />
              <TextInput
                placeholder="Write your announcement details..."
                placeholderTextColor={colors.onSurfaceVariant}
                value={noticeContent}
                onChangeText={setNoticeContent}
                multiline
                style={[
                  styles.input,
                  {
                    color: colors.onSurface,
                    borderColor: colors.outline,
                    height: 96,
                    textAlignVertical: "top",
                  },
                ]}
              />

              <View style={styles.attachBtnRow}>
                <Button
                  mode="outlined"
                  icon="file-document-outline"
                  style={{ flex: 1 }}
                  disabled={mediaBusy || postingNotice}
                  onPress={() =>
                    pickFileToList(setNoticeAttachments, setNoticeError)
                  }
                >
                  Attach File
                </Button>
                <Button
                  mode="outlined"
                  icon="image-outline"
                  style={{ flex: 1 }}
                  disabled={mediaBusy || postingNotice}
                  onPress={() =>
                    pickMediaToList(setNoticeAttachments, setNoticeError)
                  }
                >
                  Photo / Video
                </Button>
              </View>

              {noticeAttachments.length > 0 && (
                <View style={styles.selectedFilesBox}>
                  {noticeAttachments.map((file, idx) => (
                    <View
                      key={`${file.name}-${idx}`}
                      style={[
                        styles.selectedFileChip,
                        { backgroundColor: colors.secondaryContainer },
                      ]}
                    >
                      <AppIcon
                        name="attach"
                        size={15}
                        color={colors.onSecondaryContainer}
                      />
                      <Text
                        numberOfLines={1}
                        style={[
                          styles.selectedFileText,
                          { color: colors.onSecondaryContainer },
                        ]}
                      >
                        {file.name}
                      </Text>
                      <Pressable
                        onPress={() =>
                          setNoticeAttachments((prev) =>
                            prev.filter((_, i) => i !== idx),
                          )
                        }
                      >
                        <AppIcon
                          name="close-circle"
                          size={17}
                          color={colors.onSecondaryContainer}
                        />
                      </Pressable>
                    </View>
                  ))}
                </View>
              )}

              {!!noticeError && (
                <Text
                  accessibilityRole="alert"
                  style={[styles.inlineError, { color: colors.error }]}
                >
                  {noticeError}
                </Text>
              )}

              <View style={styles.modalButtons}>
                <Button
                  disabled={postingNotice}
                  onPress={() => {
                    setNoticeError("");
                    onCloseNoticeModal();
                  }}
                >
                  Cancel
                </Button>
                <Button
                  mode="contained"
                  loading={postingNotice}
                  disabled={postingNotice}
                  onPress={handleCreateNotice}
                >
                  Publish
                </Button>
              </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      )}

      {/* SUBMIT ASSIGNMENT OVERLAY */}
      {submissionModalVisible && (
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          style={[
            styles.modalOverlay,
            { width: windowWidth, height: windowHeight },
          ]}
        >
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => {
              if (!submitting) {
                resetSubmissionForm();
                onCloseSubmissionModal();
              }
            }}
          />
          <View
            style={[
              styles.modalContent,
              {
                backgroundColor: colors.elevation?.level3 || colors.surface,
                borderColor: colors.outlineVariant,
              },
            ]}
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
                        submissionError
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
                          submissionError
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
                          submissionError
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
                  onPress={() =>
                    pickSubmissionFile(
                      pickDocumentFromDevice,
                      "Could not select file.",
                    )
                  }
                >
                  Select File
                </Button>
                <Button
                  mode="outlined"
                  icon="image-outline"
                  style={{ flex: 1 }}
                  disabled={mediaBusy || submitting}
                  onPress={() =>
                    pickSubmissionFile(
                      pickMediaFromGallery,
                      "Could not select media.",
                    )
                  }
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

              {!!submissionError && (
                <Text
                  accessibilityRole="alert"
                  style={[styles.inlineError, { color: colors.error }]}
                >
                  {submissionError}
                </Text>
              )}

              <View style={styles.modalButtons}>
                <Button
                  disabled={submitting}
                  onPress={() => {
                    resetSubmissionForm();
                    onCloseSubmissionModal();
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
      )}

      {/* ADMIN SUBMISSIONS OVERLAY */}
      {adminSubmissionsModalVisible && (
        <View
          style={[
            styles.modalOverlay,
            { width: windowWidth, height: windowHeight },
          ]}
        >
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={onCloseAdminSubmissionsModal}
          />
          <View
            style={[
              styles.modalContent,
              {
                backgroundColor: colors.elevation?.level3 || colors.surface,
                borderColor: colors.outlineVariant,
              },
            ]}
          >
            <Text style={[styles.modalTitle, { color: colors.onSurface }]}>
              {isWorkGroup ? "Member Submissions" : "Student Submissions"}
            </Text>

            {!!adminFileError && (
              <Text
                accessibilityRole="alert"
                style={[
                  styles.inlineError,
                  { color: colors.error, marginTop: 0, marginBottom: 8 },
                ]}
              >
                {adminFileError}
              </Text>
            )}

            {loadingSubmissions ? (
              <ActivityIndicator
                style={{ marginVertical: 20 }}
                color={colors.primary}
              />
            ) : currentSubmissions.length === 0 ? (
              <Text
                style={{ marginVertical: 15, color: colors.onSurfaceVariant }}
              >
                No submissions received yet.
              </Text>
            ) : (
              <ScrollView style={{ maxHeight: 320, marginVertical: 10 }}>
                {currentSubmissions.map((sub, idx) => (
                  <View
                    key={sub.submissionId || idx}
                    style={{ marginBottom: 12 }}
                  >
                    {idx > 0 && (
                      <View
                        style={[
                          styles.separator,
                          {
                            backgroundColor: colors.outlineVariant,
                            marginBottom: 8,
                          },
                        ]}
                      />
                    )}
                    <Text
                      style={{ fontWeight: "bold", color: colors.onSurface }}
                    >
                      {sub.studentName || sub.userName || "Student"}
                    </Text>
                    {!!sub.note && (
                      <Text
                        style={{
                          fontSize: 13,
                          color: colors.onSurfaceVariant,
                          marginVertical: 2,
                        }}
                      >
                        Note: {sub.note}
                      </Text>
                    )}
                    <Pressable
                      style={[styles.attachmentChip, { marginTop: 6 }]}
                      onPress={() =>
                        handleOpenFile(
                          sub.fileUrl || sub.filePath,
                          sub.fileName,
                        )
                      }
                    >
                      <AppIcon
                        name="download-outline"
                        size={18}
                        color={colors.primary}
                      />
                      <Text
                        style={[
                          styles.attachmentChipText,
                          { color: colors.primary },
                        ]}
                      >
                        {sub.fileName || "Download Submission"}
                      </Text>
                    </Pressable>
                  </View>
                ))}
              </ScrollView>
            )}

            <View style={styles.modalButtons}>
              <Button onPress={onCloseAdminSubmissionsModal}>Close</Button>
            </View>
          </View>
        </View>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  modalOverlay: {
    position: "absolute",
    top: 0,
    left: 0,
    backgroundColor: "rgba(0,0,0,0.6)",
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 20,
    zIndex: 1000,
  },
  modalContent: {
    width: "100%",
    maxWidth: 400,
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 20,
    maxHeight: "82%",
    overflow: "hidden",
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: "700",
    marginBottom: 14,
  },
  input: {
    borderWidth: 1,
    borderRadius: 10,
    padding: 12,
    marginBottom: 12,
  },
  attachBtnRow: {
    flexDirection: "row",
    gap: 8,
  },
  selectedFilesBox: {
    marginTop: 10,
    gap: 6,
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
  modalButtons: {
    flexDirection: "row",
    justifyContent: "flex-end",
    alignItems: "center",
    gap: 10,
    marginTop: 14,
  },
  inlineError: {
    fontSize: 13,
    fontWeight: "600",
    marginTop: 10,
  },
  separator: {
    height: StyleSheet.hairlineWidth,
    marginLeft: 16,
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
});