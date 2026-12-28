export const GROUP_MEMBER_PREVIEW_LIMIT = 3;

// searches group members
export function searchGroupMembers(members, query) {
  const normalized = query.trim().toLowerCase().replace(/^@/, "");
  if (!normalized) return members;
  return members.filter(({ fullName, username }) =>
    [fullName, username].some((value) =>
      value?.toLowerCase().includes(normalized),
    ),
  );
}

// gets group member actions
export function getGroupMemberActions(
  viewerRole,
  viewerId,
  member,
  viewerPermissions = {},
) {
  const isSelf = String(viewerId) === String(member.userId);
  const isAdmin = viewerRole === "ADMIN";
  const canManageRoles = isAdmin || Boolean(viewerPermissions?.canManageRoles);
  const canManageMembers =
    isAdmin || Boolean(viewerPermissions?.canManageMembers);
  return {
    chat: !isSelf,
    assignRole: canManageRoles,
    promote: !isSelf && isAdmin && member.role === "MEMBER",
    demote: isAdmin && member.role === "ADMIN",
    editTitle: isAdmin && member.role === "ADMIN",
    remove: !isSelf && (isAdmin || (canManageMembers && member.role === "MEMBER")),
  };
}
