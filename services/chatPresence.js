// watches presence updates and returns a listener cleanup function
export function subscribeToChatPresence(socket, userId, onChange) {
  const requestStatus = () => socket.emit("get_user_status", { userId });
  const handleStatus = (update) => {
    if (String(update?.userId) !== String(userId)) return;
    if (update.status === "ONLINE" || update.status === "OFFLINE") {
      onChange(update.status === "ONLINE");
    }
  };

  socket.on("user_status", handleStatus);
  socket.on("connect", requestStatus);
  if (socket.connected) requestStatus();

  return () => {
    socket.off("user_status", handleStatus);
    socket.off("connect", requestStatus);
  };
}
