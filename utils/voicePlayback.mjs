// creates voice playback
export function createVoicePlayback(createPlayer, configure) {
  let active = null;

  function stop(id, notify = true) {
    if (!active || (id && id !== active.id)) return;
    const current = active;
    active = null;
    current.subscription?.remove();
    try {
      current.player?.remove();
    } finally {
      if (notify) current.publish({ playing: false, isBuffering: false });
    }
  }

  return {
    stop,
    seek(id, seconds) {
      if (active?.id === id) return active.player?.seekTo(seconds);
    },
    async toggle(id, uri, status, publish) {
      if (active?.id === id) {
        if (active.player?.playing) active.player.pause();
        else active.player?.play();
        return;
      }
      stop();
      const session = { id, publish };
      active = session;
      publish({ isBuffering: true });
      try {
        await configure();
        if (active !== session) return;
        const player = createPlayer({ uri });
        session.player = player;
        let resumeAt = status.currentTime || 0;
        session.subscription = player.addListener(
          "playbackStatusUpdate",
          (next) => {
            if (active !== session) return;
            if (next.didJustFinish) {
              publish({ ...next, currentTime: 0, playing: false });
              stop(id);
              return;
            }
            publish(next);
            if (next.isLoaded && resumeAt > 0) {
              const position = resumeAt;
              resumeAt = 0;
              Promise.resolve(player.seekTo(position)).catch((error) =>
                console.warn("Voice seek failed:", error.message),
              );
            }
          },
        );
        player.play();
      } catch (error) {
        if (active === session) stop(id);
        throw error;
      }
    },
  };
}
