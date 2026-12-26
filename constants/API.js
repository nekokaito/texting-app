// api base url and runtime override
const rawUrl = process.env.EXPO_PUBLIC_API_URL || "";
export let API_URL = rawUrl.replace(/\/$/, "");

// sets api url
export function setApiUrl(url) {
  API_URL = url;
}
