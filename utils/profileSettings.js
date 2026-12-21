import { useFocusEffect } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { API_URL } from "../constants/API";
import { getItem } from "./storage";
import { fetchWithDatabaseRetry } from "./databaseRetry";

export async function requestProfile(path = "", method = "GET", body, signal) {
  const session = JSON.parse((await getItem("user_session")) || "null");
  if (!session?.token) throw new Error("Please log in again.");

  const request = method === "GET" ? fetchWithDatabaseRetry : fetch;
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
  return data;
}

export function useEditableProfile() {
  const [profile, setProfile] = useState(null);
  const [error, setError] = useState("");
  const request = useRef(null);

  const retry = useCallback(() => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setError("");
    requestProfile("", "GET", undefined, controller.signal)
      .then(({ user }) => {
        if (!controller.signal.aborted) setProfile(user);
      })
      .catch((error) => {
        if (!controller.signal.aborted) setError(error.message);
      });
  }, []);

  useFocusEffect(
    useCallback(() => {
      retry();
      return () => request.current?.abort();
    }, [retry]),
  );

  return { profile, error, retry };
}
