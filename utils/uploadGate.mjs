// reserve synchronously so two taps cannot start overlapping uploads
export function createUploadGate() {
  let active = false;
  const listeners = new Set();

  function publish(value) {
    active = value;
    for (const listener of listeners) listener();
  }

  return {
    isActive: () => active,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    async run(task) {
      if (active)
        throw new Error("Please wait until the current upload is complete.");
      publish(true);
      try {
        return await task();
      } finally {
        publish(false);
      }
    },
  };
}
