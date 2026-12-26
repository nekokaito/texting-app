import { io } from "socket.io-client";
import { API_URL } from "../constants/API";
import { handleSessionExpired, onSessionExpired } from "../utils/authSession";
import { getItem } from "../utils/storage";

let socket = null;
let connecting = null;
let sessionGeneration = 0;

// opens or reuses the signed-in user's socket connection
export function connectSocket() {
  if (!connecting) {
    const generation = sessionGeneration;
    const connection = openSocket(generation).finally(() => {
      if (connecting === connection) connecting = null;
    });
    connecting = connection;
  }
  return connecting;
}

// opens socket
async function openSocket(generation) {
  const sessionString = await getItem("user_session");
  if (generation !== sessionGeneration) return null;

  if (!sessionString) {
    console.log("[Socket] No session found");
    return null;
  }

  let session;

  try {
    session = JSON.parse(sessionString);
  } catch {
    console.log("[Socket] Invalid session data");
    return null;
  }

  const token = session?.token;

  if (!token) {
    console.log("[Socket] No token found");
    return null;
  }

  if (socket?.active && socket.auth.token === token) {
    return socket;
  }

  socket?.disconnect();
  console.log("[Socket] Connecting...");

  socket = io(API_URL, {
    transports: ["websocket"],
    reconnectionDelay: 1000,
    reconnectionDelayMax: 5000,
    auth: {
      token,
    },
  });

  socket.on("connect", () => {
    console.log("[Socket] Connected:", socket.id);
  });

  socket.on("connect_error", (error) => {
    console.log("[Socket] Connection error:", error.message);
  });

  socket.on("device-session-ended", () => {
    void handleSessionExpired();
  });

  socket.on("disconnect", (reason) => {
    console.log("[Socket] Disconnected:", reason);
  });

  return socket;
}

// gets socket
export function getSocket() {
  return socket;
}

// disconnects socket
export function disconnectSocket() {
  sessionGeneration++;
  connecting = null;
  if (socket) {
    socket.disconnect();
    socket = null;
  }
}

onSessionExpired(disconnectSocket);
