import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import { Button, Surface, useTheme } from "react-native-paper";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";

import AppIcon from "../../../../components/AppIcon";
import DueDatePickerField from "../../../../components/chat-info/DueDatePickerField";
import { API_URL } from "../../../../constants/API";
import {
  pickDocumentFromDevice,
  pickMediaFromGallery,
} from "../../../../services/attachmentService";
import {
  createAssignment,
  deleteAssignment,
  requestGroupRoles,
  updateAssignment,
} from "../../../../services/chatService";
import {
  uploadAttachmentToCloudinary,
  useMediaUploadBusy,
} from "../../../../services/mediaService";
import { fetchWithDatabaseRetry } from "../../../../utils/databaseRetry";
import { getWorkTerm } from "../../../../utils/groupTerminology.mjs";
import { getItem } from "../../../../utils/storage";

function normalizeGroupType(raw) {
  const value = Array.isArray(raw) ? raw[0] : raw;
  const upper = String(value || "").trim().toUpperCase();
  return upper === "WORK" || upper === "STUDY" ? upper : null;
}

function getRoleId(role) {
  const raw = role?.id ?? role?.roleId ?? role?.ROLE_ID;
  const num = Number(raw);
  return Number.isFinite(num) && num > 0 ? num : null;
}

function isFlagEnabled(value, defaultValue = false) {
  if (value === undefined || value === null) return defaultValue;
  return value === true || value === "Y" || value === 1;
}

// full-screen assignment / task create and edit management page
export default function ManageAssignmentScreen() {
  const router = useRouter();
  const theme = useTheme();
  const { colors } = theme;
  const mediaBusy = useMediaUploadBusy();

  const {
    chatId: rawChatId,
    id: fallbackChatId,
    assignmentId: rawAssignmentId,
    groupType: routeGroupType,
  } = useLocalSearchParams();

  const resolvedChatId = rawChatId || fallbackChatId;
  const chatId = Array.isArray(resolvedChatId)
    ? resolvedChatId[0]
    : resolvedChatId;
  const resolvedAssignmentId = Array.isArray(rawAssignmentId)
    ? rawAssignmentId[0]
    : rawAssignmentId;
  const assignmentId = resolvedAssignmentId
    ? String(resolvedAssignmentId)
    : null;
  const isEdit = Boolean(assignmentId);

  const normalizedRouteGroupType = normalizeGroupType(routeGroupType);
  const [groupType, setGroupType] = useState(
    normalizedRouteGroupType || "STUDY",
  );
  const term = getWorkTerm(groupType);
  const isWorkGroup = String(groupType || "").toUpperCase() === "WORK";

  // auth state
  const [token, setToken] = useState(null);
  const [initialLoading, setInitialLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [inlineError, setInlineError] = useState("");

  // form fields
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [dueDate, setDueDate] = useState(null);
  const [allowLate, setAllowLate] = useState(true);

  // audience: target role id (null = everyone)
  const [targetRoleId, setTargetRoleId] = useState(null);
  const [audienceTouched, setAudienceTouched] = useState(false);

  // submission requirements
  const [requireId, setRequireId] = useState(false);
  const [requireSection, setRequireSection] = useState(false);
  const [requireDepartment, setRequireDepartment] = useState(false);

  // submission visibility: ROLE_DEFAULT, CREATOR_ONLY, SELECTED_ROLES
  const [submissionVisibility, setSubmissionVisibility] =
    useState("ROLE_DEFAULT");
  const [viewerRoleIds, setViewerRoleIds] = useState([]);

  // attachments
  const [existingAttachments, setExistingAttachments] = useState([]);
  const [newAttachments, setNewAttachments] = useState([]);

  // edit mode extras
  const [submissionCount, setSubmissionCount] = useState(0);

  // group roles list
  const [roles, setRoles] = useState([]);

  // delete confirmation modal state
  const [deleteModalVisible, setDeleteModalVisible] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");

  const navigateBack = useCallback(() => {
    if (router.canGoBack?.()) {
      router.back();
    } else if (chatId) {
      router.replace({
        pathname: `/chats/assignments/${chatId}`,
        params: groupType ? { groupType } : {},
      });
    }
  }, [router, chatId, groupType]);

  // load group roles and existing assignment (or groupType when missing in create mode)
  const loadInitialData = useCallback(async () => {
    try {
      setInitialLoading(true);
      setInlineError("");

      if (!chatId) {
        setInlineError("Group chat ID is missing.");
        return;
      }

      const storedSession = await getItem("user_session");
      const session = JSON.parse(storedSession || "{}");
      const userToken = session.token;
      setToken(userToken);

      if (!userToken) {
        setInlineError("User session not found.");
        return;
      }

      // load roles
      try {
        const rolesRes = await requestGroupRoles(chatId, userToken);
        if (rolesRes && Array.isArray(rolesRes.roles)) {
          setRoles(rolesRes.roles);
        }
      } catch (err) {
        console.warn("Could not load roles:", err);
      }

      // fetch assignments if editing OR if route didn't carry a valid groupType
      if (assignmentId || !normalizedRouteGroupType) {
        const res = await fetchWithDatabaseRetry(
          `${API_URL}/api/chats/${encodeURIComponent(chatId)}/assignments`,
          { headers: { Authorization: `Bearer ${userToken}` } },
        );

        const resolvedType = normalizedRouteGroupType || "STUDY";
        const localTerm = getWorkTerm(resolvedType);

        if (res.ok) {
          const data = await res.json();
          const serverGroupType = normalizeGroupType(data.groupType);
          const effectiveType = serverGroupType || resolvedType;
          const effectiveTerm = getWorkTerm(effectiveType);
          if (serverGroupType) setGroupType(serverGroupType);

          if (assignmentId) {
            const found = (data.assignments || []).find(
              (item) => String(item.assignmentId) === assignmentId,
            );
            if (found) {
              setTitle(found.title || "");
              setDescription(found.description || "");
              setDueDate(found.dueDate || null);

              const rawAllowLate = found.allowLate ?? found.ALLOW_LATE;
              setAllowLate(isFlagEnabled(rawAllowLate, true));

              const rawAudienceId =
                found.roleId ?? found.ROLE_ID ?? found.audienceRoleId ?? null;
              const numericAudienceId = Number(rawAudienceId);
              setTargetRoleId(
                rawAudienceId != null &&
                  rawAudienceId !== "" &&
                  Number.isFinite(numericAudienceId) &&
                  numericAudienceId > 0
                  ? numericAudienceId
                  : null,
              );
              setAudienceTouched(false);

              setRequireId(
                isFlagEnabled(
                  found.requireId ??
                  found.REQUIRE_SUBMITTER_ID ??
                  found.REQUIRE_ID,
                  false,
                ),
              );
              setRequireSection(
                isFlagEnabled(
                  found.requireSection ?? found.REQUIRE_SECTION,
                  false,
                ),
              );
              setRequireDepartment(
                isFlagEnabled(
                  found.requireDepartment ?? found.REQUIRE_DEPARTMENT,
                  false,
                ),
              );
              setSubmissionVisibility(
                found.submissionVisibility ||
                found.SUBMISSION_VISIBILITY ||
                "ROLE_DEFAULT",
              );

              const rawViewers =
                found.viewerRoleIds || found.VIEWER_ROLE_IDS || [];
              const parsedViewers = Array.isArray(rawViewers)
                ? rawViewers
                : typeof rawViewers === "string"
                  ? rawViewers.split(",")
                  : [];
              setViewerRoleIds(
                parsedViewers
                  .map(Number)
                  .filter((n) => Number.isFinite(n) && n > 0),
              );

              setExistingAttachments(found.attachments || []);
              setSubmissionCount(
                Number(found.submissionCount || found.SUBMISSION_COUNT || 0),
              );
            } else {
              setInlineError(`${effectiveTerm.singular} not found.`);
            }
          }
        } else if (assignmentId) {
          setInlineError(`Failed to load ${localTerm.lowerSingular} details.`);
        }
      }
    } catch (err) {
      setInlineError(err.message || "Network error loading data.");
    } finally {
      setInitialLoading(false);
    }
  }, [chatId, assignmentId, normalizedRouteGroupType]);

  useEffect(() => {
    loadInitialData();
  }, [loadInitialData]);

  // picks question document
  const handlePickDocument = async () => {
    Keyboard.dismiss();
    setInlineError("");
    try {
      const picked = await pickDocumentFromDevice();
      if (picked) {
        setNewAttachments((prev) => [...prev, picked]);
      }
    } catch (err) {
      setInlineError(err.message || "Could not select file.");
    }
  };

  // picks question media
  const handlePickMedia = async () => {
    Keyboard.dismiss();
    setInlineError("");
    try {
      const picked = await pickMediaFromGallery();
      if (picked) {
        setNewAttachments((prev) => [...prev, picked]);
      }
    } catch (err) {
      setInlineError(err.message || "Could not select media.");
    }
  };

  const removeNewAttachmentAt = (idx) => {
    Keyboard.dismiss();
    setNewAttachments((prev) => prev.filter((_, i) => i !== idx));
  };

  const removeExistingAttachmentAt = (idx) => {
    Keyboard.dismiss();
    setExistingAttachments((prev) => prev.filter((_, i) => i !== idx));
  };

  const toggleViewerRole = (roleId) => {
    Keyboard.dismiss();
    const numId = Number(roleId);
    if (!Number.isFinite(numId) || numId <= 0) return;
    setViewerRoleIds((prev) =>
      prev.includes(numId)
        ? prev.filter((id) => id !== numId)
        : [...prev, numId],
    );
  };

  // saves or creates the assignment
  const handleSave = async () => {
    Keyboard.dismiss();
    setInlineError("");
    if (!token) {
      setInlineError("User session not found.");
      return;
    }
    if (!title.trim()) {
      setInlineError(`${term.singular} title is required.`);
      return;
    }
    if (
      submissionVisibility === "SELECTED_ROLES" &&
      viewerRoleIds.length === 0
    ) {
      setInlineError(
        "Select at least one role, or choose another submission visibility option.",
      );
      return;
    }

    try {
      setSubmitting(true);

      // upload any newly picked attachments
      const uploadedAttachments = [];
      for (const item of newAttachments) {
        const uploaded = await uploadAttachmentToCloudinary(item, token);
        uploadedAttachments.push(uploaded);
      }

      const normalizedExisting = existingAttachments.map((att) => {
        const url = att.fileUrl || att.filePath || "";
        return {
          ...att,
          fileUrl: url,
          filePath: att.filePath || url,
        };
      });

      const allAttachments = [...normalizedExisting, ...uploadedAttachments];

      const payload = {
        title: title.trim(),
        description: description.trim(),
        dueDate: dueDate || null,
        roleId: targetRoleId != null ? Number(targetRoleId) : null,
        attachments: allAttachments,
        allowLate: Boolean(allowLate),
        requireId: Boolean(requireId),
        requireSection: isWorkGroup ? false : Boolean(requireSection),
        requireDepartment: isWorkGroup ? Boolean(requireDepartment) : false,
        submissionVisibility,
        viewerRoleIds:
          submissionVisibility === "SELECTED_ROLES" ? viewerRoleIds : [],
      };

      // omit audience when untouched so an existing restricted audience is preserved
      if (isEdit && !audienceTouched) {
        delete payload.roleId;
      }

      if (isEdit) {
        await updateAssignment(assignmentId, token, payload);
      } else {
        await createAssignment(chatId, token, payload);
      }

      navigateBack();
    } catch (err) {
      setInlineError(err.message || `Failed to save ${term.lowerSingular}.`);
    } finally {
      setSubmitting(false);
    }
  };

  // deletes the assignment
  const handleDelete = async () => {
    try {
      setDeleting(true);
      setDeleteError("");
      await deleteAssignment(assignmentId, token);
      setDeleteModalVisible(false);
      navigateBack();
    } catch (err) {
      setDeleteError(err.message || `Failed to delete ${term.lowerSingular}.`);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <>
      <Stack.Screen
        options={{
          title: isEdit ? `Edit ${term.singular}` : `Create ${term.singular}`,
          headerBackTitleVisible: false,
          headerStyle: { backgroundColor: colors.background },
          headerTintColor: colors.onBackground,
          headerRight: () => (
            <Button
              mode="contained"
              compact
              loading={submitting}
              disabled={submitting || initialLoading}
              onPress={handleSave}
            >
              {isEdit ? "Save" : "Post"}
            </Button>
          ),
        }}
      />

      {initialLoading ? (
        <View style={[styles.center, { backgroundColor: colors.background }]}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      ) : (
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          style={{ flex: 1, backgroundColor: colors.background }}
        >
          <ScrollView
            contentContainerStyle={styles.scrollContent}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            showsHorizontalScrollIndicator={false}
          >
            {/* Inline Error Banner */}
            {!!inlineError && (
              <Surface
                elevation={1}
                style={[
                  styles.errorBanner,
                  { backgroundColor: colors.errorContainer },
                ]}
              >
                <AppIcon
                  name="alert-circle"
                  size={20}
                  color={colors.onErrorContainer}
                />
                <Text
                  accessibilityRole="alert"
                  style={[
                    styles.errorBannerText,
                    { color: colors.onErrorContainer },
                  ]}
                >
                  {inlineError}
                </Text>
              </Surface>
            )}

            {/* Title & Instructions */}
            <Surface
              elevation={1}
              style={[styles.card, { backgroundColor: colors.surface }]}
            >
              <Text
                style={[styles.sectionTitle, { color: colors.onSurfaceVariant }]}
              >
                {term.singular} Details
              </Text>

              <TextInput
                placeholder={`${term.singular} Title *`}
                placeholderTextColor={colors.onSurfaceVariant}
                value={title}
                onChangeText={setTitle}
                style={[
                  styles.input,
                  { color: colors.onSurface, borderColor: colors.outline },
                ]}
              />

              <TextInput
                placeholder="Instructions & Description..."
                placeholderTextColor={colors.onSurfaceVariant}
                value={description}
                onChangeText={setDescription}
                multiline
                style={[
                  styles.input,
                  styles.textArea,
                  { color: colors.onSurface, borderColor: colors.outline },
                ]}
              />
            </Surface>

            {/* Audience Section */}
            <Surface
              elevation={1}
              style={[styles.card, { backgroundColor: colors.surface }]}
            >
              <Text
                style={[styles.sectionTitle, { color: colors.onSurfaceVariant }]}
              >
                Who can see this {term.lowerSingular}
              </Text>

              <View style={styles.roleOptions}>
                <Pressable
                  style={[
                    styles.radioOptionRow,
                    targetRoleId === null && {
                      backgroundColor: colors.primaryContainer,
                      borderRadius: 8,
                    },
                  ]}
                  onPress={() => {
                    Keyboard.dismiss();
                    setTargetRoleId(null);
                    setAudienceTouched(true);
                  }}
                >
                  <AppIcon
                    name={
                      targetRoleId === null
                        ? "radio-button-on"
                        : "radio-button-off"
                    }
                    size={20}
                    color={
                      targetRoleId === null
                        ? colors.primary
                        : colors.onSurfaceVariant
                    }
                  />
                  <Text
                    style={[
                      styles.radioOptionText,
                      {
                        color:
                          targetRoleId === null
                            ? colors.onPrimaryContainer
                            : colors.onSurface,
                        fontWeight: targetRoleId === null ? "700" : "400",
                      },
                    ]}
                  >
                    Everyone in group
                  </Text>
                </Pressable>

                {roles.map((r) => {
                  const roleId = getRoleId(r);
                  if (roleId == null) return null;
                  const roleName = r.name || r.NAME || `Role #${roleId}`;
                  const isSelected =
                    targetRoleId != null && Number(targetRoleId) === roleId;
                  return (
                    <Pressable
                      key={roleId}
                      style={[
                        styles.radioOptionRow,
                        isSelected && {
                          backgroundColor: colors.primaryContainer,
                          borderRadius: 8,
                        },
                      ]}
                      onPress={() => {
                        Keyboard.dismiss();
                        setTargetRoleId(roleId);
                        setAudienceTouched(true);
                      }}
                    >
                      <AppIcon
                        name={
                          isSelected ? "radio-button-on" : "radio-button-off"
                        }
                        size={20}
                        color={
                          isSelected ? colors.primary : colors.onSurfaceVariant
                        }
                      />
                      <Text
                        style={[
                          styles.radioOptionText,
                          {
                            color: isSelected
                              ? colors.onPrimaryContainer
                              : colors.onSurface,
                            fontWeight: isSelected ? "700" : "400",
                          },
                        ]}
                      >
                        {roleName} only
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </Surface>

            {/* Due Date & Deadlines */}
            <Surface
              elevation={1}
              style={[styles.card, { backgroundColor: colors.surface }]}
            >
              <DueDatePickerField
                value={dueDate}
                onChange={setDueDate}
                label={`${term.singular} Deadline`}
              />

              <View style={styles.switchRow}>
                <View style={{ flex: 1, paddingRight: 10 }}>
                  <Text style={[styles.switchLabel, { color: colors.onSurface }]}>
                    Allow Late Submissions
                  </Text>
                  <Text
                    style={[
                      styles.switchDescription,
                      { color: colors.onSurfaceVariant },
                    ]}
                  >
                    {allowLate
                      ? "Members can submit after deadline, marked as late."
                      : "Submissions will be automatically locked at deadline."}
                  </Text>
                </View>
                <Switch
                  value={allowLate}
                  onValueChange={(next) => {
                    Keyboard.dismiss();
                    setAllowLate(next);
                  }}
                  trackColor={{ true: colors.primary }}
                />
              </View>
            </Surface>

            {/* Submission Requirements */}
            <Surface
              elevation={1}
              style={[styles.card, { backgroundColor: colors.surface }]}
            >
              <Text
                style={[styles.sectionTitle, { color: colors.onSurfaceVariant }]}
              >
                Required Submission Fields
              </Text>

              <View style={styles.switchRow}>
                <View style={{ flex: 1, paddingRight: 10 }}>
                  <Text style={[styles.switchLabel, { color: colors.onSurface }]}>
                    {isWorkGroup
                      ? "Require Employee / Member ID"
                      : "Require Student ID"}
                  </Text>
                  <Text
                    style={[
                      styles.switchDescription,
                      { color: colors.onSurfaceVariant },
                    ]}
                  >
                    {isWorkGroup
                      ? "Members must provide their ID before submitting."
                      : "Students must provide their Student ID before submitting."}
                  </Text>
                </View>
                <Switch
                  value={requireId}
                  onValueChange={(next) => {
                    Keyboard.dismiss();
                    setRequireId(next);
                  }}
                  trackColor={{ true: colors.primary }}
                />
              </View>

              {!isWorkGroup ? (
                <View style={styles.switchRow}>
                  <View style={{ flex: 1, paddingRight: 10 }}>
                    <Text
                      style={[styles.switchLabel, { color: colors.onSurface }]}
                    >
                      Require Section
                    </Text>
                    <Text
                      style={[
                        styles.switchDescription,
                        { color: colors.onSurfaceVariant },
                      ]}
                    >
                      Students must enter their academic section.
                    </Text>
                  </View>
                  <Switch
                    value={requireSection}
                    onValueChange={(next) => {
                      Keyboard.dismiss();
                      setRequireSection(next);
                    }}
                    trackColor={{ true: colors.primary }}
                  />
                </View>
              ) : (
                <View style={styles.switchRow}>
                  <View style={{ flex: 1, paddingRight: 10 }}>
                    <Text
                      style={[styles.switchLabel, { color: colors.onSurface }]}
                    >
                      Require Department / Team
                    </Text>
                    <Text
                      style={[
                        styles.switchDescription,
                        { color: colors.onSurfaceVariant },
                      ]}
                    >
                      Members must provide their department before submitting.
                    </Text>
                  </View>
                  <Switch
                    value={requireDepartment}
                    onValueChange={(next) => {
                      Keyboard.dismiss();
                      setRequireDepartment(next);
                    }}
                    trackColor={{ true: colors.primary }}
                  />
                </View>
              )}
            </Surface>

            {/* Submission Visibility */}
            <Surface
              elevation={1}
              style={[styles.card, { backgroundColor: colors.surface }]}
            >
              <Text
                style={[styles.sectionTitle, { color: colors.onSurfaceVariant }]}
              >
                Who can view submissions
              </Text>

              {/* ROLE_DEFAULT */}
              <Pressable
                style={[
                  styles.radioOptionRow,
                  submissionVisibility === "ROLE_DEFAULT" && {
                    backgroundColor: colors.primaryContainer,
                    borderRadius: 8,
                  },
                ]}
                onPress={() => setSubmissionVisibility("ROLE_DEFAULT")}
              >
                <AppIcon
                  name={
                    submissionVisibility === "ROLE_DEFAULT"
                      ? "radio-button-on"
                      : "radio-button-off"
                  }
                  size={20}
                  color={
                    submissionVisibility === "ROLE_DEFAULT"
                      ? colors.primary
                      : colors.onSurfaceVariant
                  }
                />
                <View style={{ flex: 1 }}>
                  <Text
                    style={[
                      styles.radioOptionText,
                      {
                        color:
                          submissionVisibility === "ROLE_DEFAULT"
                            ? colors.onPrimaryContainer
                            : colors.onSurface,
                        fontWeight:
                          submissionVisibility === "ROLE_DEFAULT"
                            ? "700"
                            : "500",
                      },
                    ]}
                  >
                    Roles with View Submissions permission
                  </Text>
                  <Text
                    style={[
                      styles.radioOptionSubtext,
                      { color: colors.onSurfaceVariant },
                    ]}
                  >
                    Standard group permission rule.
                  </Text>
                </View>
              </Pressable>

              {/* CREATOR_ONLY */}
              <Pressable
                style={[
                  styles.radioOptionRow,
                  submissionVisibility === "CREATOR_ONLY" && {
                    backgroundColor: colors.primaryContainer,
                    borderRadius: 8,
                  },
                ]}
                onPress={() => setSubmissionVisibility("CREATOR_ONLY")}
              >
                <AppIcon
                  name={
                    submissionVisibility === "CREATOR_ONLY"
                      ? "radio-button-on"
                      : "radio-button-off"
                  }
                  size={20}
                  color={
                    submissionVisibility === "CREATOR_ONLY"
                      ? colors.primary
                      : colors.onSurfaceVariant
                  }
                />
                <View style={{ flex: 1 }}>
                  <Text
                    style={[
                      styles.radioOptionText,
                      {
                        color:
                          submissionVisibility === "CREATOR_ONLY"
                            ? colors.onPrimaryContainer
                            : colors.onSurface,
                        fontWeight:
                          submissionVisibility === "CREATOR_ONLY"
                            ? "700"
                            : "500",
                      },
                    ]}
                  >
                    Only me
                  </Text>
                  <Text
                    style={[
                      styles.radioOptionSubtext,
                      { color: colors.onSurfaceVariant },
                    ]}
                  >
                    Only the author can view received submissions.
                  </Text>
                </View>
              </Pressable>

              {/* SELECTED_ROLES */}
              <Pressable
                style={[
                  styles.radioOptionRow,
                  submissionVisibility === "SELECTED_ROLES" && {
                    backgroundColor: colors.primaryContainer,
                    borderRadius: 8,
                  },
                ]}
                onPress={() => setSubmissionVisibility("SELECTED_ROLES")}
              >
                <AppIcon
                  name={
                    submissionVisibility === "SELECTED_ROLES"
                      ? "radio-button-on"
                      : "radio-button-off"
                  }
                  size={20}
                  color={
                    submissionVisibility === "SELECTED_ROLES"
                      ? colors.primary
                      : colors.onSurfaceVariant
                  }
                />
                <View style={{ flex: 1 }}>
                  <Text
                    style={[
                      styles.radioOptionText,
                      {
                        color:
                          submissionVisibility === "SELECTED_ROLES"
                            ? colors.onPrimaryContainer
                            : colors.onSurface,
                        fontWeight:
                          submissionVisibility === "SELECTED_ROLES"
                            ? "700"
                            : "500",
                      },
                    ]}
                  >
                    Selected roles
                  </Text>
                  <Text
                    style={[
                      styles.radioOptionSubtext,
                      { color: colors.onSurfaceVariant },
                    ]}
                  >
                    Custom vertical selection of allowed viewer roles.
                  </Text>
                </View>
              </Pressable>

              {/* Roles checkboxes when SELECTED_ROLES is active */}
              {submissionVisibility === "SELECTED_ROLES" && (
                <View
                  style={[
                    styles.viewerRolesBox,
                    { borderLeftColor: colors.outlineVariant },
                  ]}
                >
                  {roles.length === 0 ? (
                    <Text
                      style={[
                        styles.emptyRolesText,
                        { color: colors.onSurfaceVariant },
                      ]}
                    >
                      No custom roles created in this group yet.
                    </Text>
                  ) : (
                    roles.map((r) => {
                      const rId = getRoleId(r);
                      if (rId == null) return null;
                      const rName = r.name || r.NAME || `Role #${rId}`;
                      const isChecked = viewerRoleIds.includes(rId);
                      return (
                        <Pressable
                          key={rId}
                          style={styles.checkboxRow}
                          onPress={() => toggleViewerRole(rId)}
                        >
                          <AppIcon
                            name={isChecked ? "checkbox" : "square-outline"}
                            size={20}
                            color={
                              isChecked
                                ? colors.primary
                                : colors.onSurfaceVariant
                            }
                          />
                          <Text
                            style={[
                              styles.checkboxLabel,
                              { color: colors.onSurface },
                            ]}
                          >
                            {rName}
                          </Text>
                        </Pressable>
                      );
                    })
                  )}
                </View>
              )}
            </Surface>

            {/* Attachments Section */}
            <Surface
              elevation={1}
              style={[styles.card, { backgroundColor: colors.surface }]}
            >
              <Text
                style={[styles.sectionTitle, { color: colors.onSurfaceVariant }]}
              >
                Attached Files & Documents
              </Text>

              <View style={styles.attachBtnRow}>
                <Button
                  mode="outlined"
                  icon="file-document-outline"
                  style={{ flex: 1 }}
                  disabled={mediaBusy || submitting}
                  onPress={handlePickDocument}
                >
                  Document / PDF
                </Button>
                <Button
                  mode="outlined"
                  icon="image-outline"
                  style={{ flex: 1 }}
                  disabled={mediaBusy || submitting}
                  onPress={handlePickMedia}
                >
                  Media
                </Button>
              </View>

              {/* Existing Attachments */}
              {existingAttachments.map((att, idx) => (
                <View
                  key={att.attachmentId || `existing-${idx}`}
                  style={[
                    styles.attachmentChip,
                    { backgroundColor: colors.secondaryContainer },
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
                      styles.attachmentText,
                      { color: colors.onSecondaryContainer },
                    ]}
                  >
                    {att.fileName || "Existing Attachment"}
                  </Text>
                  <Pressable onPress={() => removeExistingAttachmentAt(idx)}>
                    <AppIcon
                      name="close-circle"
                      size={18}
                      color={colors.onSecondaryContainer}
                    />
                  </Pressable>
                </View>
              ))}

              {/* Newly Picked Attachments */}
              {newAttachments.map((file, idx) => (
                <View
                  key={`new-${file.name}-${idx}`}
                  style={[
                    styles.attachmentChip,
                    { backgroundColor: colors.tertiaryContainer },
                  ]}
                >
                  <AppIcon
                    name="attach"
                    size={16}
                    color={colors.onTertiaryContainer}
                  />
                  <Text
                    numberOfLines={1}
                    style={[
                      styles.attachmentText,
                      { color: colors.onTertiaryContainer },
                    ]}
                  >
                    {file.name}
                  </Text>
                  <Pressable onPress={() => removeNewAttachmentAt(idx)}>
                    <AppIcon
                      name="close-circle"
                      size={18}
                      color={colors.onTertiaryContainer}
                    />
                  </Pressable>
                </View>
              ))}
            </Surface>

            {/* Delete Option (Edit mode only) */}
            {isEdit && (
              <Surface
                elevation={1}
                style={[
                  styles.card,
                  {
                    backgroundColor: colors.surface,
                    borderColor: colors.error,
                    borderWidth: 1,
                  },
                ]}
              >
                <Text style={[styles.sectionTitle, { color: colors.error }]}>
                  Danger Zone
                </Text>
                <Text
                  style={[
                    styles.switchDescription,
                    { color: colors.onSurfaceVariant, marginBottom: 10 },
                  ]}
                >
                  Deleting this {term.lowerSingular} will permanently remove it
                  from the chat.
                </Text>
                <Button
                  mode="outlined"
                  textColor={colors.error}
                  icon="trash-can-outline"
                  onPress={() => {
                    Keyboard.dismiss();
                    setDeleteError("");
                    setDeleteModalVisible(true);
                  }}
                >
                  Delete {term.singular}
                </Button>
              </Surface>
            )}
          </ScrollView>
        </KeyboardAvoidingView>
      )}

      {/* Web-Safe Inline Delete Confirmation Dialog */}
      <Modal
        visible={deleteModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (!deleting) {
            setDeleteError("");
            setDeleteModalVisible(false);
          }
        }}
      >
        <View style={styles.modalOverlay}>
          <View
            style={[styles.dialogContent, { backgroundColor: colors.surface }]}
          >
            <View style={styles.dialogHeader}>
              <AppIcon name="alert-circle" size={26} color={colors.error} />
              <Text style={[styles.dialogTitle, { color: colors.onSurface }]}>
                Delete {term.singular}?
              </Text>
            </View>

            <Text
              style={[
                styles.dialogMessage,
                { color: colors.onSurfaceVariant },
              ]}
            >
              {submissionCount > 0
                ? `This will also delete ${submissionCount} submission(s) and attached files.`
                : `Are you sure you want to delete this ${term.lowerSingular}? This action cannot be undone.`}
            </Text>

            {!!deleteError && (
              <Text
                accessibilityRole="alert"
                style={[styles.dialogError, { color: colors.error }]}
              >
                {deleteError}
              </Text>
            )}

            <View style={styles.dialogActions}>
              <Button
                disabled={deleting}
                onPress={() => {
                  setDeleteError("");
                  setDeleteModalVisible(false);
                }}
              >
                Cancel
              </Button>
              <Button
                mode="contained"
                buttonColor={colors.error}
                textColor="#FFFFFF"
                loading={deleting}
                disabled={deleting}
                onPress={handleDelete}
              >
                Delete
              </Button>
            </View>
          </View>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 48,
    gap: 14,
  },
  card: {
    borderRadius: 14,
    padding: 16,
  },
  sectionTitle: {
    fontSize: 12,
    fontWeight: "700",
    textTransform: "uppercase",
    letterSpacing: 0.5,
    marginBottom: 10,
  },
  input: {
    borderWidth: 1,
    borderRadius: 10,
    padding: 12,
    marginBottom: 10,
    fontSize: 15,
  },
  textArea: {
    height: 110,
    textAlignVertical: "top",
  },
  roleOptions: {
    gap: 6,
  },
  radioOptionRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 10,
    paddingHorizontal: 8,
  },
  radioOptionText: {
    fontSize: 15,
  },
  radioOptionSubtext: {
    fontSize: 12,
    marginTop: 2,
  },
  switchRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 8,
  },
  switchLabel: {
    fontSize: 15,
    fontWeight: "600",
  },
  switchDescription: {
    fontSize: 12,
    marginTop: 2,
    lineHeight: 16,
  },
  viewerRolesBox: {
    marginTop: 8,
    marginLeft: 28,
    paddingLeft: 10,
    borderLeftWidth: 2,
    gap: 8,
  },
  emptyRolesText: {
    fontSize: 13,
    fontStyle: "italic",
    paddingVertical: 4,
  },
  checkboxRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingVertical: 6,
  },
  checkboxLabel: {
    fontSize: 14,
  },
  attachBtnRow: {
    flexDirection: "row",
    gap: 10,
    marginBottom: 8,
  },
  attachmentChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 8,
    marginTop: 8,
  },
  attachmentText: {
    flex: 1,
    fontSize: 13,
    fontWeight: "600",
  },
  errorBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 12,
    borderRadius: 10,
  },
  errorBannerText: {
    flex: 1,
    fontSize: 14,
    fontWeight: "600",
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.55)",
    justifyContent: "center",
    alignItems: "center",
    padding: 20,
  },
  dialogContent: {
    width: "100%",
    maxWidth: 380,
    borderRadius: 16,
    padding: 20,
  },
  dialogHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginBottom: 10,
  },
  dialogTitle: {
    fontSize: 18,
    fontWeight: "700",
  },
  dialogMessage: {
    fontSize: 14,
    lineHeight: 20,
    marginBottom: 14,
  },
  dialogError: {
    fontSize: 13,
    fontWeight: "600",
    marginBottom: 12,
  },
  dialogActions: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: 10,
  },
});