const addressPattern =
  /^([a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)*)(?::(\d{1,5}))?$/i;

export function apiUrlFromAddress(value) {
  const input = value.trim().toLowerCase();
  const scheme = input.match(/^(https?):\/\//)?.[1];
  const address = input.replace(/^https?:\/\//, "").replace(/\/$/, "");
  const match = address.match(addressPattern);
  if (!match || (match[2] && (+match[2] < 1 || +match[2] > 65535))) {
    throw new Error("Enter a server URL or hostname with a valid port.");
  }

  const host = match[1];
  const octets = host.split(".");
  const isIpv4 =
    octets.length === 4 && octets.every((part) => /^\d+$/.test(part));
  if (
    isIpv4 &&
    octets.some(
      (part) => +part > 255 || (part.length > 1 && part.startsWith("0")),
    )
  ) {
    throw new Error("Enter a valid IPv4 address.");
  }

  // use cleartext only for local addresses entered in the development prompt
  const [first, second] = octets.map(Number);
  const isLocal = isIpv4
    ? first === 10 ||
      first === 127 ||
      (first === 192 && second === 168) ||
      (first === 172 && second >= 16 && second <= 31) ||
      (first === 169 && second === 254)
    : host === "localhost" || host.endsWith(".local");
  if (scheme === "http" && !isLocal) {
    throw new Error("Use HTTPS for a remote server.");
  }
  return `${scheme || (isLocal ? "http" : "https")}://${address}`;
}

// checks api server
export async function checkApiServer(url, timeoutMs = 5000) {
  if (!url) return false;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(`${url}/api/health`, {
      signal: controller.signal,
    });
    return response.ok && (await response.json())?.status === "OK";
  } catch {
    return false;
  } finally {
    clearTimeout(timeout);
  }
}
