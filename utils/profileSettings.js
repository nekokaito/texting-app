import { useFocusEffect } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { API_URL } from "../constants/API";
import { getItem } from "./storage";
import { fetchWithDatabaseRetry } from "./databaseRetry";

const photoListeners = new Set();

// requests profile
export async function requestProfile(
  path = "",
  method = "GET",
  body,
  signal,
  { background = false } = {},
) {
  const session = JSON.parse((await getItem("user_session")) || "null");
  if (!session?.token) throw new Error("Please log in again.");

  const request =
    method === "GET" && !background ? fetchWithDatabaseRetry : fetch;
  const response = await request(`${API_URL}/api/user/profile${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${session.token}`,
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    signal,
  });
  const data = await response.json();
  if (!response.ok)
    throw new Error(data.error || "Unable to update your profile.");
  if (path === "" && method === "PUT" && body?.profilePicture) {
    photoListeners.forEach((listener) => listener());
  }
  return data;
}

// loads and updates editable profile fields
export function useEditableProfile({ watchPhoto = false } = {}) {
  const [profile, setProfile] = useState(null);
  const [error, setError] = useState("");
  const request = useRef(null);

  const retry = useCallback(() => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setError("");
    requestProfile("", "GET", undefined, controller.signal, {
      background: watchPhoto,
    })
      .then(({ user }) => {
        if (!controller.signal.aborted) setProfile(user);
      })
      .catch((error) => {
        if (!controller.signal.aborted) setError(error.message);
      });
  }, [watchPhoto]);

  useFocusEffect(
    useCallback(() => {
      retry();
      // refresh the tab avatar when either profile editor saves a photo
      if (watchPhoto) photoListeners.add(retry);
      return () => {
        photoListeners.delete(retry);
        request.current?.abort();
      };
    }, [retry, watchPhoto]),
  );

  return { profile, error, retry };
}
