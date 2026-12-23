// node --experimental-strip-types src/modules/jellyfin/video/tracks.test.ts
import assert from "node:assert/strict";
import { chooseTracks, fileAudio, trackPref } from "./tracks.ts";

const sub = (Index: number, Language: string, DisplayTitle: string, text = true, IsForced = false) =>
  ({ Index, Type: "Subtitle", Language, DisplayTitle, IsTextSubtitleStream: text, IsForced });
const src = {
  Id: "x", SupportsDirectPlay: true, SupportsTranscoding: true,
  DefaultAudioStreamIndex: 2, DefaultSubtitleStreamIndex: 3,
  MediaStreams: [
    { Index: 1, Type: "Audio", Language: "eng", DisplayTitle: "English" },
    { Index: 2, Type: "Audio", Language: "jpn", DisplayTitle: "Japanese" },
    sub(3, "eng", "English forced", true, true),
    sub(4, "eng", "English PGS", false),
    sub(5, "eng", "English SRT"),
    sub(6, "", "Commentary"),
  ],
};
const pref = (lang: string, label = "", forced = false) => ({ lang, label, forced });

assert.equal(fileAudio(src), 1);
// Nothing picked yet: Jellyfin's defaults
assert.deepEqual(chooseTracks(src, {}), { audio: 2, subtitle: 3 });
// "Off" is a choice; an unavailable language is off, not the server's default
assert.equal(chooseTracks(src, { subtitle: "off" }).subtitle, -1);
assert.equal(chooseTracks(src, { subtitle: pref("ger") }).subtitle, -1);
// Same language: the full text track, not the forced or image one…
assert.equal(chooseTracks(src, { subtitle: pref("eng") }).subtitle, 5);
// …unless that is the kind that was picked
assert.equal(chooseTracks(src, { subtitle: trackPref(src.MediaStreams[2]) }).subtitle, 3);
assert.equal(chooseTracks(src, { subtitle: trackPref(src.MediaStreams[3]) }).subtitle, 4);
// No language tag: by its label only
assert.equal(chooseTracks(src, { subtitle: pref("", "Commentary") }).subtitle, 6);
assert.equal(chooseTracks(src, { subtitle: pref("") }).subtitle, -1);
// Audio: the picked language, else the default
assert.equal(chooseTracks(src, { audio: pref("eng") }).audio, 1);
assert.equal(chooseTracks(src, { audio: pref("fre") }).audio, 2);
console.log("tracks ok");
