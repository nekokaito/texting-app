const ADMIN_MENTION = "admin";

// use the caret so a mention can be completed in the middle of a draft
export function getActiveMention(text, selection) {
  if (selection.start !== selection.end) return null;
  const before = text.slice(0, selection.start);
  const match = /(?:^|[\s([{"'“‘,;!?])@([\p{L}\p{M}\p{N}_ .’'\-]*)$/u.exec(
    before,
  );
  if (!match || match.index + match[0].length !== before.length) return null;

  const suffix = /^[\p{L}\p{M}\p{N}_]*/u.exec(text.slice(selection.start))[0];
  return {
    query: match[1].toLowerCase(),
    start: before.length - match[1].length - 1,
    end: selection.start + suffix.length,
  };
}

// gets mention suggestions
export function getMentionSuggestions(members, query, currentUserId) {
  const peers = members.filter(
    (member) => String(member.userId) !== String(currentUserId),
  );
  const suggestions = peers
    .filter(
      ({ username, fullName }) =>
        username?.toLowerCase() !== ADMIN_MENTION &&
        (username?.toLowerCase().startsWith(query) ||
          fullName?.trim().toLowerCase().startsWith(query) ||
          fullName
            ?.toLowerCase()
            .split(/\s+/)
            .some((part) => part.startsWith(query))),
    )
    .map(({ userId, username, fullName }) => ({
      id: userId,
      value: username,
      label: fullName || username,
    }));

  const hasAdmins = peers.some(
    ({ role }) => role === "OWNER" || role === "ADMIN",
  );
  if (hasAdmins && ADMIN_MENTION.startsWith(query)) {
    suggestions.unshift({ id: "admins", value: ADMIN_MENTION });
  }
  return suggestions;
}

// completes mention
export function completeMention(text, { start, end }, value) {
  const next = text.slice(end);
  const hasSpace = /^\s/u.test(next);
  const hasPunctuation = /^\p{P}/u.test(next);
  const replacement = `@${value}${hasSpace || hasPunctuation ? "" : " "}`;
  const caret = start + replacement.length;
  return {
    text: text.slice(0, start) + replacement + next,
    caret: hasSpace ? caret + 1 : caret,
  };
}

// splits mention text
export function splitMentionText(text, ranges) {
  const parts = [];
  let cursor = 0;
  for (const range of Array.isArray(ranges) ? ranges : []) {
    if (!Array.isArray(range)) continue;
    const [start, end, target] = range;
    if (
      !Number.isInteger(start) ||
      !Number.isInteger(end) ||
      start < cursor ||
      end <= start ||
      end > text.length ||
      text[start] !== "@"
    ) {
      continue;
    }
    if (start > cursor) parts.push({ text: text.slice(cursor, start) });
    parts.push({
      text: text.slice(start, end),
      mention: true,
      ...(target != null ? { target } : {}),
    });
    cursor = end;
  }
  if (cursor < text.length) parts.push({ text: text.slice(cursor) });
  return parts;
}

// older messages only stored spans, so resolve their tags against the current roster
export function resolveMentionMembers(members, text, target) {
  if (Number.isSafeInteger(target) && target > 0) {
    return [{ userId: target }];
  }
  const alias = text.slice(1).toLowerCase();
  if (
    target === ADMIN_MENTION ||
    alias === ADMIN_MENTION ||
    alias === "the admin"
  ) {
    return members.filter(({ role }) => role === "OWNER" || role === "ADMIN");
  }
  const username = members.find(
    (member) => member.username?.toLowerCase() === alias,
  );
  if (username) return [username];
  const names = members.filter(
    (member) => member.fullName?.trim().toLowerCase() === alias,
  );
  return names.length === 1 ? names : [];
}
