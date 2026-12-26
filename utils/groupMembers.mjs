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
export function getGroupMemberActions(viewerRole, viewerId, member) {
  const isSelf = String(viewerId) === String(member.userId);
  const isAdmin = viewerRole === "ADMIN" || viewerRole === "OWNER";
  return {
    chat: !isSelf,
    assignRole: isAdmin,
    promote: !isSelf && isAdmin && member.role === "MEMBER",
    remove:
      !isSelf &&
      isAdmin &&
      (member.role === "MEMBER" ||
        (viewerRole === "OWNER" && member.role === "ADMIN")),
  };
}
