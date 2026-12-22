// prefer the side that fits the menu and scroll when neither side is tall enough
export function placeMenu(anchor, viewport, width, height, margin = 8) {
  const right = Math.max(margin, viewport.width - margin);
  const bottom = Math.max(margin, viewport.height - margin);
  const left = Math.max(margin, Math.min(anchor.x, right - width));
  const below = Math.max(
    margin,
    Math.min(anchor.y + anchor.height + 4, bottom),
  );
  const above = Math.max(margin, Math.min(anchor.y - 4, bottom));
  const spaceBelow = bottom - below;
  const spaceAbove = above - margin;
  const openAbove = height > spaceBelow && spaceAbove > spaceBelow;
  let maxHeight = openAbove ? spaceAbove : spaceBelow;
  if (maxHeight < 44) {
    maxHeight = bottom - margin;
    return { left, top: margin, maxHeight };
  }
  return {
    left,
    top: openAbove ? above - Math.min(height, maxHeight) : below,
    maxHeight,
  };
}
