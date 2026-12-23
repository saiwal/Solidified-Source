// Which audio and subtitle track a video starts with: the language last picked
// in this browser, else the user's Jellyfin defaults. Pure, so it can be
// checked without a browser (tracks.test.ts).
import type { JfMediaSource, JfMediaStream } from "../api";

export interface TrackPref { lang: string; label: string; forced: boolean }

export const trackPref = (m: JfMediaStream): TrackPref =>
  ({ lang: m.Language ?? "", label: m.DisplayTitle ?? "", forced: !!m.IsForced });

/** The stream closest to `pref`: same language, then the same kind of track. */
function match(streams: JfMediaStream[], pref: TrackPref): JfMediaStream | undefined {
  const score = (m: JfMediaStream) =>
    (m.DisplayTitle === pref.label ? 4 : 0) + (!!m.IsForced === pref.forced ? 2 : 0) + (m.IsTextSubtitleStream ? 1 : 0);
  return streams
    .filter((m) => (pref.lang ? m.Language === pref.lang : !!pref.label && m.DisplayTitle === pref.label))
    .reduce<JfMediaStream | undefined>((best, m) => (best && score(best) >= score(m) ? best : m), undefined);
}

/** The audio track a browser plays from the file itself; any other needs the server. */
export const fileAudio = (src: JfMediaSource) =>
  src.MediaStreams.find((m) => m.Type === "Audio" && !m.IsExternal)?.Index;

/** Starting tracks as MediaStream indexes; subtitle -1 = off. */
export function chooseTracks(
  src: JfMediaSource,
  prefs: { audio?: TrackPref; subtitle?: TrackPref | "off" },
): { audio?: number; subtitle: number } {
  const of = (type: string) => src.MediaStreams.filter((m) => m.Type === type);
  const audio = (prefs.audio && match(of("Audio"), prefs.audio)?.Index) ?? src.DefaultAudioStreamIndex ?? fileAudio(src);
  const subtitle = prefs.subtitle === "off" ? -1
    : prefs.subtitle ? match(of("Subtitle"), prefs.subtitle)?.Index ?? -1
    : src.DefaultSubtitleStreamIndex ?? -1;
  return { audio, subtitle };
}
