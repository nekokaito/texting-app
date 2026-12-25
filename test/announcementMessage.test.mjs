import assert from "node:assert/strict";
import test from "node:test";
import {
  getForwardedAnnouncement,
  parseAnnouncementMessage,
  splitForwardedAnnouncement,
} from "../utils/announcementMessage.mjs";
import {
  formatChatPreview,
  getMessageDisplayContent,
  normalizeMessage,
} from "../utils/messageUtils.js";

const profilePhoto = "https://example.test/sam.png";

const assignment = {
  message_type: "ANNOUNCEMENT",
  content: "📝 ASSIGNMENT: Reading\nDue: Jan 3, 2027\n\nFull instructions",
  sender_name: "Sam",
  sender_avatar: profilePhoto,
};

test("assignment forwards carry the title and original author and group", () => {
  const forward = getForwardedAnnouncement(assignment, 17, "English Class");
  assert.equal(forward.copyAttachments, false);
  const text = forward.content;
  const origin = {
    chatId: 17,
    group: "English Class",
    author: "Sam",
    avatar: profilePhoto,
  };
  assert.deepEqual(splitForwardedAnnouncement(text), {
    content: "📝 ASSIGNMENT: Reading",
    origin,
  });
  assert.deepEqual(parseAnnouncementMessage("ANNOUNCEMENT", text, true), {
    kind: "ASSIGNMENT",
    title: "Reading",
    origin,
    sourceChatId: 17,
  });
  assert.deepEqual(
    getForwardedAnnouncement(
      { ...assignment, content: text, is_forwarded: true, sender_name: "Lee" },
      21,
      "Another group",
    ),
    forward,
  );
});

test("an original assignment still shows its instructions and due date", () => {
  assert.deepEqual(
    parseAnnouncementMessage("ANNOUNCEMENT", assignment.content, false),
    {
      kind: "ASSIGNMENT",
      title: "Reading",
      body: "Full instructions",
      dueText: "Jan 3, 2027",
    },
  );
});

test("legacy forwards and malformed group identifiers cannot open a group", () => {
  const legacy = { ...assignment, is_forwarded: true };
  assert.deepEqual(getForwardedAnnouncement(legacy, 21, "Another group"), {
    content: "📝 ASSIGNMENT: Reading",
    copyAttachments: false,
  });
  assert.deepEqual(
    parseAnnouncementMessage("ANNOUNCEMENT", legacy.content, true),
    { kind: "ASSIGNMENT", title: "Reading" },
  );
  const { content } = getForwardedAnnouncement(assignment, 17, "English Class");
  assert.equal(
    parseAnnouncementMessage(
      "ANNOUNCEMENT",
      content.replace('"chatId":17', '"chatId":99999999999999999'),
      true,
    ).sourceChatId,
    undefined,
  );
  assert.throws(
    () => getForwardedAnnouncement(assignment, -1, "English Class"),
    /original group is unavailable/,
  );
  const existingCopy =
    "📝 ASSIGNMENT: Reading\n\nAssigned by Sam in English Class.\nOriginal group ID: 17";
  assert.equal(
    parseAnnouncementMessage("ANNOUNCEMENT", existingCopy, true).sourceChatId,
    17,
  );
});

test("notices preserve their text, attachment behavior and author attribution", () => {
  const content =
    "📢 NOTICE: Class moved\n\nMeet on Friday.\nBring your notes.";
  const notice = normalizeMessage({
    MESSAGE_TYPE: "ANNOUNCEMENT",
    MESSAGE_TEXT: content,
    SENDER_FULL_NAME: "Sam",
    SENDER_PROFILE_PICTURE: profilePhoto,
  });
  const forward = getForwardedAnnouncement(notice, 17, "English Class");
  assert.equal(forward.copyAttachments, true);
  assert.equal(splitForwardedAnnouncement(forward.content).content, content);
  const announcement = parseAnnouncementMessage(
    "ANNOUNCEMENT",
    forward.content,
    true,
  );
  assert.equal(announcement.body, "Meet on Friday.\nBring your notes.");
  assert.equal(announcement.origin.avatar, profilePhoto);
  const forwarded = normalizeMessage({
    MESSAGE_TYPE: "ANNOUNCEMENT",
    MESSAGE_TEXT: forward.content,
    IS_FORWARDED: "Y",
  });
  assert.equal(getMessageDisplayContent(forwarded), content);
  assert.equal(
    formatChatPreview({
      LAST_MESSAGE_TEXT: forward.content.slice(0, 41),
      LAST_MESSAGE_TYPE: "ANNOUNCEMENT",
    }),
    "📢 NOTICE: Class moved",
  );
  assert.deepEqual(
    getForwardedAnnouncement(forwarded, 21, "Another group"),
    forward,
  );
});

test("invalid profile URLs fall back to an initial and plain text still forwards normally", () => {
  const { content } = getForwardedAnnouncement(
    { ...assignment, sender_avatar: "file:///phone/private.png" },
    17,
    "English Class",
  );
  assert.equal(splitForwardedAnnouncement(content).origin.avatar, null);
  assert.equal(
    getForwardedAnnouncement({ message_type: "TEXT", content: "Hello" }, 17),
    null,
  );
});
