// formats profile birthday
export function formatProfileBirthday(value, now = new Date()) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value))
    return "";
  const [year, month, day] = value.split("-").map(Number);
  const birthday = new Date(0);
  birthday.setFullYear(year, month - 1, day);
  birthday.setHours(0, 0, 0, 0);
  if (
    birthday.getMonth() !== month - 1 ||
    birthday.getDate() !== day ||
    birthday > now
  ) {
    return "";
  }

  const birthdayPassed =
    now.getMonth() > birthday.getMonth() ||
    (now.getMonth() === birthday.getMonth() && now.getDate() >= day);
  const age = now.getFullYear() - year - (birthdayPassed ? 0 : 1);
  const date = birthday.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
  return `${date} (${age} ${age === 1 ? "year" : "years"} old)`;
}
