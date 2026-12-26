import { API_URL } from "../constants/API";
import { getItem } from "../utils/storage";

// requests linked devices
export async function requestLinkedDevices(path = "", method = "GET", token) {
  if (!token) {
    const raw = await getItem("user_session");
    token = raw ? JSON.parse(raw)?.token : null;
    if (!token) throw new Error("Sign in to view your devices.");
  }

  const response = await fetch(`${API_URL}/api/auth/linked-devices${path}`, {
    method,
    headers: { Accept: "application/json", Authorization: `Bearer ${token}` },
    cache: "no-store",
  });
  const data = await response.json();
  if (!response.ok) {
    const error = new Error(data.error || "Unable to load signed-in devices.");
    error.status = response.status;
    throw error;
  }
  return data;
}
