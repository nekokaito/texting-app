// Canonicalizes phone numbers across local (01XXXXXXXXX) and international (+8801XXXXXXXXX / 8801XXXXXXXXX) formats
export function normalizeCanonicalPhone(phone) {
  if (!phone) return "";

  let cleaned = String(phone)
    .trim()
    .replace(/[^\d+]/g, "");

  if (!cleaned) return "";
  cleaned = cleaned.replace(/^00/, "+");

  const digitsOnly = cleaned.replace(/\D/g, "");
  if (!digitsOnly) return "";

  if (/^01\d{9}$/.test(digitsOnly)) {
    return `+88${digitsOnly}`;
  }
  if (/^8801\d{9}$/.test(digitsOnly)) {
    return `+${digitsOnly}`;
  }
  return cleaned.startsWith("+") ? `+${digitsOnly}` : digitsOnly;
}

// Generate canonical phone variants (local 01XXXXXXXXX <-> +8801XXXXXXXXX / 8801XXXXXXXXX)
export function getPhoneVariants(phone) {
  if (!phone) return [];

  let cleaned = String(phone)
    .trim()
    .replace(/[^\d+]/g, "");

  if (!cleaned) return [];
  cleaned = cleaned.replace(/^00/, "+");

  const variants = new Set([cleaned]);
  const digitsOnly = cleaned.replace(/\D/g, "");

  if (digitsOnly) {
    variants.add(digitsOnly);
    variants.add(`+${digitsOnly}`);
  }

  if (/^01\d{9}$/.test(digitsOnly)) {
    variants.add(`+88${digitsOnly}`);
    variants.add(`88${digitsOnly}`);
  } else if (/^8801\d{9}$/.test(digitsOnly)) {
    variants.add(`+${digitsOnly}`);
    variants.add(`0${digitsOnly.slice(3)}`);
  }

  return Array.from(variants);
}

function getContactScore(item) {
  const rawName = String(
    item?.name || item?.user?.SAVED_NAME || item?.user?.FULL_NAME || "",
  ).trim();
  const nameScore =
    rawName.length > 0 && rawName.toLowerCase() !== "unknown"
      ? 2
      : rawName.length > 0
        ? 1
        : 0;
  const avatarScore = item?.user?.PROFILE_PICTURE || item?.imageUri ? 1 : 0;
  const phoneScore = normalizeCanonicalPhone(
    item?.user?.PHONE_NUMBER ||
      item?.user?.phoneNumber ||
      item?.phone ||
      item?.phones?.[0],
  )
    ? 1
    : 0;

  return [nameScore, avatarScore, phoneScore];
}

function isBetterContact(candidate, existing) {
  const a = getContactScore(candidate);
  const b = getContactScore(existing);
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return a[i] > b[i];
  }
  return false;
}

function getRegisteredKey(item) {
  const user = item?.user;
  const rawUserId =
    user?.CONTACT_USER_ID ??
    user?.USER_ID ??
    user?.userId ??
    user?.user_id ??
    user?.id;
  if (
    rawUserId !== undefined &&
    rawUserId !== null &&
    String(rawUserId).trim() !== ""
  ) {
    return `uid:${String(rawUserId).trim()}`;
  }

  const canonicalPhone = normalizeCanonicalPhone(
    user?.PHONE_NUMBER || user?.phoneNumber || item?.phone || item?.phones?.[0],
  );
  if (canonicalPhone) {
    return `phone:${canonicalPhone.replace(/\D/g, "")}`;
  }

  const username = String(user?.USERNAME ?? user?.username ?? "")
    .trim()
    .toLowerCase();
  if (username) {
    return `uname:${username}`;
  }

  return `id:${String(item?.id ?? "")}`;
}

function collectNormalizedPhones(item) {
  const rawList = [
    item?.user?.PHONE_NUMBER,
    item?.user?.phoneNumber,
    item?.phone,
    ...(Array.isArray(item?.phones) ? item.phones : []),
  ];
  const seen = new Set();
  for (const raw of rawList) {
    const canonical = normalizeCanonicalPhone(raw);
    if (canonical) seen.add(canonical);
  }
  return Array.from(seen);
}

// Deduplicates registered and unregistered contacts and ensures cross-list exclusivity
export function deduplicateContacts(contacts) {
  if (!Array.isArray(contacts)) return [];

  const registeredMap = new Map();
  const registeredPhoneKeys = new Set();

  for (const item of contacts) {
    if (!item?.registered) continue;

    for (const phone of collectNormalizedPhones(item)) {
      registeredPhoneKeys.add(phone);
    }

    const key = getRegisteredKey(item);
    const existing = registeredMap.get(key);
    if (!existing || isBetterContact(item, existing)) {
      registeredMap.set(key, { ...item, dedupKey: `reg:${key}` });
    }
  }

  const unregisteredMap = new Map();

  for (const item of contacts) {
    if (item?.registered) continue;

    const itemPhones = collectNormalizedPhones(item);
    if (itemPhones.some((phone) => registeredPhoneKeys.has(phone))) {
      continue;
    }

    const primaryPhone = itemPhones[0] || "";
    const key = primaryPhone ? `phone:${primaryPhone}` : `id:${String(item?.id ?? "")}`;
    const existing = unregisteredMap.get(key);
    if (!existing || isBetterContact(item, existing)) {
      unregisteredMap.set(key, {
        ...item,
        phone: item.phone || primaryPhone,
        dedupKey: `inv:${key}`,
      });
    }
  }

  return [
    ...Array.from(registeredMap.values()),
    ...Array.from(unregisteredMap.values()),
  ];
}
