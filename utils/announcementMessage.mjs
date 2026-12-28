const noticePrefix = /^📢\s*NOTICE:/i;
const assignmentPrefix = /^📝\s*(ASSIGNMENT|TASK):/i;
const sourceGroupLine = /^Original group ID: ([1-9]\d*)$/;
const originSeparator = "\n\nForwarded from: ";

function profileImageUrl(value) {
  if (typeof value !== "string" || value.length > 512) return null;
  try {
    const url = new URL(value);
    return /^https?:$/.test(url.protocol) && !url.username && !url.password
      ? url.href
      : null;
  } catch {
    return null;
  }
}

// keep the original notice text intact and store attribution after it
export function splitForwardedAnnouncement(content) {
  if (typeof content !== "string") return { content };
  const separator = content.lastIndexOf(originSeparator);
  if (separator < 0) return { content };

  try {
    const { chatId, group, author, avatar } = JSON.parse(
      content.slice(separator + originSeparator.length),
    );
    if (
      Number.isSafeInteger(chatId) &&
      chatId > 0 &&
      typeof group === "string" &&
      group.trim() &&
      typeof author === "string" &&
      author.trim()
    ) {
      return {
        content: content.slice(0, separator),
        origin: { chatId, group, author, avatar: profileImageUrl(avatar) },
      };
    }
  } catch {
    // leave text alone when it only resembles an attribution trailer
  }
  return { content };
}

// parses announcement message
export function parseAnnouncementMessage(messageType, rawContent, isForwarded) {
  const rawText = String(rawContent || "");
  const assignmentMatch = assignmentPrefix.exec(rawText.trimStart());
  const isAssignment = Boolean(assignmentMatch);
  const termLabel = isAssignment ? assignmentMatch[1].toUpperCase() : null;
  if (
    !isAssignment &&
    !noticePrefix.test(rawText.trimStart()) &&
    messageType !== "ANNOUNCEMENT"
  ) {
    return null;
  }

  const kind = isAssignment ? "ASSIGNMENT" : "NOTICE";
  const defaultTitle = isAssignment
    ? termLabel === "TASK"
      ? "New Task"
      : "New Assignment"
    : "New Notice";
  const { content, origin } = isForwarded
    ? splitForwardedAnnouncement(rawText)
    : { content: rawText };
  const text = content.trim();
  const [firstLine, ...lines] = text.split(/\r?\n/);
  const title =
    firstLine
      .replace(isAssignment ? assignmentPrefix : noticePrefix, "")
      .trim() || defaultTitle;

  // older forwards have no source and must never open the destination group's assignments
  if (isAssignment && isForwarded) {
    if (origin) {
      return { kind, termLabel, title, origin, sourceChatId: origin.chatId };
    }
    const [, context, source] = lines;
    const match = lines.length === 3 && sourceGroupLine.exec(source);
    const sourceChatId = match && Number(match[1]);
    if (
      context?.startsWith("Assigned by ") &&
      Number.isSafeInteger(sourceChatId)
    ) {
      return { kind, termLabel, title, body: context, sourceChatId };
    }
    return { kind, termLabel, title };
  }

  const dueLine = isAssignment && /^Due:\s*/i.test(lines[0]?.trim() ?? "");
  return {
    kind,
    ...(termLabel ? { termLabel } : {}),
    title,
    ...(origin ? { origin } : {}),
    dueText: dueLine ? lines[0].trim().replace(/^Due:\s*/i, "") : "",
    body: lines
      .slice(dueLine ? 1 : 0)
      .join("\n")
      .trim(),
  };
}

// chooses the label for an announcement’s source
function contextLabel(value, fallback, limit) {
  return (
    String(value ?? "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, limit) || fallback
  );
}

// gets forwarded announcement
export function getForwardedAnnouncement(message, chatId, chatName) {
  const announcement = parseAnnouncementMessage(
    String(message.message_type ?? "").toUpperCase(),
    message.content,
    message.is_forwarded,
  );
  if (!announcement) return null;

  const isAssignment = announcement.kind === "ASSIGNMENT";
  const copyAttachments = !isAssignment;
  const prefix = announcement.termLabel === "TASK" ? "TASK" : "ASSIGNMENT";
  const defaultTitle = prefix === "TASK" ? "New Task" : "New Assignment";
  const title = isAssignment
    ? contextLabel(announcement.title, defaultTitle, 240)
    : null;

  // legacy copies have no reliable origin to carry forward
  if (message.is_forwarded) {
    return {
      content:
        isAssignment && !announcement.sourceChatId
          ? `📝 ${prefix}: ${title}`
          : message.content,
      copyAttachments,
    };
  }

  const sourceChatId = Number(chatId);
  if (!Number.isSafeInteger(sourceChatId) || sourceChatId < 1) {
    throw new Error("The original group is unavailable.");
  }
  const author = contextLabel(message.sender_name, "a group member", 100);
  const group = contextLabel(chatName, `Group #${sourceChatId}`, 100);
  const avatar = profileImageUrl(message.sender_avatar);
  const content = isAssignment ? `📝 ${prefix}: ${title}` : message.content;
  const origin = {
    chatId: sourceChatId,
    group,
    author,
    ...(avatar ? { avatar } : {}),
  };
  return {
    content: content + originSeparator + JSON.stringify(origin),
    copyAttachments,
  };
}
