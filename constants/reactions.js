export const REACTION_OPTIONS = [
  { key: "love", emoji: "❤️", label: "Love" },
  { key: "haha", emoji: "😂", label: "Haha" },
  { key: "wow", emoji: "😮", label: "Wow" },
  { key: "sad", emoji: "😢", label: "Sad" },
  { key: "angry", emoji: "😡", label: "Angry" },
  { key: "thumbs_up", emoji: "👍", label: "Thumbs Up" },
];

// finds the signed-in user's current reaction emoji
export function getMyReaction(details, userId) {
  if (!Array.isArray(details) || userId == null) return null;
  const mine = details.find(
    (detail) => String(detail?.userId) === String(userId),
  );
  return mine?.emoji || null;
}

// groups reaction details into emoji pills with counts
export function groupReactionDetails(details) {
  const groups = new Map();
  (Array.isArray(details) ? details : []).forEach((detail) => {
    const emoji = detail?.emoji;
    if (!emoji) return;
    if (!groups.has(emoji)) {
      groups.set(emoji, { emoji, count: 0, userIds: [] });
    }
    const group = groups.get(emoji);
    group.count += 1;
    group.userIds.push(detail.userId);
  });
  return Array.from(groups.values());
}
