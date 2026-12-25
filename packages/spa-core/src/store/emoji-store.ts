import { createSignal } from 'solid-js';

export type EmojiEntry = { shortname: string; filepath: string };
export type EmojiMap = Record<string, EmojiEntry>;

// A signal, not a plain variable: posts render before this 100KB+ fetch
// lands, and sanitizeHtml() must re-run when it does or they keep raw
// :shortcodes: forever.
const [map, setMap] = createSignal<EmojiMap>({});

fetch('/smilies', { credentials: 'include' })
  .then(r => r.ok ? r.json() : {})
  .then((data: EmojiMap) => setMap(data))
  .catch(() => {});

export const getEmojiMap = map;

/** Images from a standard (Unicode) set — everything else is the hub's own. */
export const isStandardEmoji = (e: EmojiEntry) =>
  e.filepath.startsWith('addon/emoji/') || e.filepath.startsWith('images/emoji/emojitwo/');

// Standard images are named after their code points ("1f468-200d-1f373.png"),
// except the twelve core ships itself.
const NAMED: Record<string, string> = {
  astonished_face: '😲', bottle_with_popping_cork: '🍾', clapping_hands: '👏', disappointed_face: '😞',
  grinning_face: '😀', kiss_mark: '💋', red_heart: '❤️', sleeping_face: '😴', slightly_smiling_face: '🙂',
  smiling_face_with_halo: '😇', smiling_face_with_horns: '😈', winking_face_with_tongue: '😜',
};

/** The Unicode character(s) of an emoji, for places that take text rather than
 *  the hub's images (Matrix). null for the hub's own ones, which have none. */
export function emojiChar(e: EmojiEntry): string | null {
  if (!isStandardEmoji(e)) return null;
  const stem = e.filepath.split('/').pop()!.replace(/\.\w+$/, '');
  if (NAMED[stem]) return NAMED[stem];
  if (!/^[\da-f]{2,5}(-[\da-f]{2,5})*$/i.test(stem)) return null;
  return String.fromCodePoint(...stem.split('-').map((h) => parseInt(h, 16)));
}

// Recently used shortnames, newest first. Per device (localStorage) — fed by
// both the toolbar picker and the inline `:` autocomplete.
const RECENT_KEY = 'hz-emoji-recent';
const RECENT_MAX = 24;

function readRecent(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((s) => typeof s === 'string').slice(0, RECENT_MAX) : [];
  } catch { return []; }
}

const [recent, setRecent] = createSignal<string[]>(readRecent());
export const recentEmoji = recent;

export function addRecentEmoji(shortname: string) {
  const next = [shortname, ...recent().filter((s) => s !== shortname)].slice(0, RECENT_MAX);
  setRecent(next);
  try { localStorage.setItem(RECENT_KEY, JSON.stringify(next)); } catch { /* private mode */ }
}
