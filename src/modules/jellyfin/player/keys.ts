// The "player" keys (keymap.json): p play/pause, , and . seek 10s, < and >
// previous/next, m mute, = and - volume, x stop, F favourite. Mounted by the
// sidebar mini player (always there once Jellyfin is on) and the /jellyfin
// page, so they work wherever something plays — the TUI does the same.
// Bound only while something is loaded and no video is up (the video player
// binds the same keys to the video), so the hint line shows them only then.
import { useQueryClient } from "@utsukta/spa-core/lib/query";
import { useShortcuts } from "@utsukta/spa-core/lib/shortcuts";
import { toggleFavorite } from "../library/FavoriteButton";
import { current, currentSession, muted, next, position, prev, seek, setMuted, setVolume, stop, toggle, volume } from "../store";
import { videoActive } from "../video/state";

export function usePlayerShortcuts(): void {
  const qc = useQueryClient();
  useShortcuts("player", () =>
    !current() || videoActive()
      ? {}
      : {
          "player.toggle": () => { toggle(); },
          "player.back": () => { seek(position() - 10); },
          "player.forward": () => { seek(position() + 10); },
          "player.previous": () => { prev(); },
          "player.next": () => { next(); },
          "player.mute": () => { setMuted(!muted()); },
          "player.volume_up": () => { setVolume(volume() + 0.1); },
          "player.volume_down": () => { setVolume(volume() - 0.1); },
          "player.stop": () => { stop(); },
          "player.fav": () => {
            const it = current(), s = currentSession();
            if (!it || !s) return false;
            void toggleFavorite(qc, s, it);
          },
        },
  );
}
