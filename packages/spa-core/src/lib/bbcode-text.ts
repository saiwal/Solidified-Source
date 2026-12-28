// The words the BBCode renderer and the editor's toolbar print themselves.
// Not in the i18n dictionaries: bbcode.ts and the editor's serializers also
// run in plain-node tests, which can't load those.
import { pageLang } from "./date.ts";

const en = {
  // Reshare header. The kind word is the link to the original. One sentence
  // per kind: the article and the word order differ between languages.
  share: {
    post:    ["{author} wrote a {link}{on}", "post"],
    card:    ["{author} wrote a {link}{on}", "card"],
    article: ["{author} wrote an {link}{on}", "article"],
  },
  on: " on {date}",
  original: "View original {kind}",
  sharedPost: "Shared post",
  cardEmbed: "Card embed",
  open: "Click to open/close",
  spoiler: "Spoiler",
  readMore: "Read more",
  showLess: "Show less",
  observer: "Different viewers will see this text differently",
  wrote: "wrote:",
  encrypted: "Encrypted content",
  header: "Header",
  cell: "Cell",
};

type Text = Omit<typeof en, "share"> & { share: Record<"post" | "card" | "article", string[]> };

const TEXT: Record<string, Text> = {
  en,
  de: {
    share: {
      post:    ["{author} schrieb{on} einen {link}", "Beitrag"],
      card:    ["{author} schrieb{on} eine {link}", "Karte"],
      article: ["{author} schrieb{on} einen {link}", "Artikel"],
    },
    on: " am {date}",
    original: "{kind} im Original ansehen",
    sharedPost: "Geteilter Beitrag",
    cardEmbed: "Eingebettete Karte",
    open: "Zum Öffnen/Schließen klicken",
    spoiler: "Spoiler",
    readMore: "Weiterlesen",
    showLess: "Weniger anzeigen",
    observer: "Dieser Text sieht für jeden Betrachter anders aus",
    wrote: "schrieb:",
    encrypted: "Verschlüsselter Inhalt",
    header: "Überschrift",
    cell: "Zelle",
  },
  hi: {
    share: {
      post:    ["{author} ने{on} एक {link} लिखी", "पोस्ट"],
      card:    ["{author} ने{on} एक {link} लिखा", "कार्ड"],
      article: ["{author} ने{on} एक {link} लिखा", "लेख"],
    },
    on: " {date} को",
    original: "मूल {kind} देखें",
    sharedPost: "साझा पोस्ट",
    cardEmbed: "एम्बेड किया गया कार्ड",
    open: "खोलने/बंद करने के लिए क्लिक करें",
    spoiler: "स्पॉइलर",
    readMore: "और पढ़ें",
    showLess: "कम दिखाएँ",
    observer: "अलग-अलग देखने वालों को यह पाठ अलग दिखेगा",
    wrote: "ने लिखा:",
    encrypted: "एन्क्रिप्टेड सामग्री",
    header: "शीर्षक",
    cell: "सेल",
  },
};

export const bbText = (): Text => TEXT[pageLang()?.split("-")[0] ?? "en"] ?? en;

// The serializers must not store these words as if the author had typed them,
// whatever language the HTML was rendered in.
const ALL = Object.values(TEXT);

/** The summary of a [spoiler] or [open] that has no title of its own. */
export const isDefaultSummary = (summary: string): boolean =>
  ALL.some((x) => summary === x.open || summary === x.spoiler);

const WROTE = new RegExp(`\\s*(?:${ALL.map((x) => x.wrote).join("|")})\\s*$`, "i");

/** "Ada wrote:" → "Ada". */
export const quoteLabelAuthor = (label: string): string => label.replace(WROTE, "").trim();
