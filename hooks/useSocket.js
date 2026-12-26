import { useEffect, useState } from "react";
import { connectSocket } from "../services/socket";

// subscribes to chat events from the socket
export function useSocket() {
  const [socket, setSocket] = useState(null);

  useEffect(() => {
    let mounted = true;

    async function setupSocket() {
      const connectedSocket = await connectSocket();

      if (mounted) {
        setSocket(connectedSocket);
      }
    }

    setupSocket().catch((error) => {
      if (mounted) console.warn("Unable to connect to chat:", error.message);
    });

    return () => {
      mounted = false;
    };
  }, []);

  return socket;
}
