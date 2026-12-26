// normalizes profile phone
export function normalizeProfilePhone(value) {
  const compact = value.trim().replace(/[\s()-]/g, "");
  const number = compact.startsWith("01")
    ? `+88${compact}`
    : compact.startsWith("880")
      ? `+${compact}`
      : compact;
  return /^\+8801[3-9]\d{8}$/.test(number) ? number : null;
}
