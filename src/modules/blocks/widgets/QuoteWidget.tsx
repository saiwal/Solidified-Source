// Quote of the day — same quote for everyone on a given date (deterministic
// pick from a bundled list), with a shuffle button for a random one. No
// backend, no config: purely a client-side content block.

import { createSignal } from "solid-js";
import { useI18n } from "@utsukta/spa-core/i18n";
import { IoShuffleOutline } from "solid-icons/io";
import { IconButton } from "@ui/Button";
import { WidgetShell } from "@ui/WidgetShell";

type Lang = "en" | "de" | "hi";
const QUOTES: { en: string; de: string; hi: string; by: string | Record<Lang, string> }[] = [
  { by: "Steve Jobs",
    en: "The only way to do great work is to love what you do.",
    de: "Großartiges leistet nur, wer liebt, was er tut.",
    hi: "महान काम करने का एकमात्र तरीका है अपने काम से प्यार करना।" },
  { by: "Leonardo da Vinci",
    en: "Simplicity is the ultimate sophistication.",
    de: "Einfachheit ist die höchste Stufe der Vollendung.",
    hi: "सादगी ही सबसे ऊँची परिपक्वता है।" },
  { by: "Cory House",
    en: "Code is like humor. When you have to explain it, it's bad.",
    de: "Code ist wie Humor. Wenn man ihn erklären muss, ist er schlecht.",
    hi: "कोड चुटकुले जैसा है। अगर समझाना पड़े, तो वह अच्छा नहीं है।" },
  { by: "John Johnson",
    en: "First, solve the problem. Then, write the code.",
    de: "Löse zuerst das Problem. Schreib dann den Code.",
    hi: "पहले समस्या सुलझाएँ। फिर कोड लिखें।" },
  { by: "Martin Fowler",
    en: "Any fool can write code that a computer can understand. Good programmers write code that humans can understand.",
    de: "Code, den ein Computer versteht, kann jeder schreiben. Gute Programmierer schreiben Code, den Menschen verstehen.",
    hi: "कंप्यूटर की समझ में आने वाला कोड तो कोई भी लिख सकता है। अच्छे प्रोग्रामर ऐसा कोड लिखते हैं जो इंसानों की समझ में आए।" },
  { by: "Kent Beck",
    en: "Make it work, make it right, make it fast.",
    de: "Erst zum Laufen bringen, dann richtig machen, dann schnell machen.",
    hi: "पहले चलने लायक बनाएँ, फिर सही बनाएँ, फिर तेज़ बनाएँ।" },
  { by: "Thomas Fuchs",
    en: "The best error message is the one that never shows up.",
    de: "Die beste Fehlermeldung ist die, die nie erscheint.",
    hi: "सबसे अच्छा त्रुटि संदेश वह है जो कभी दिखे ही नहीं।" },
  { by: "Linus Torvalds",
    en: "Talk is cheap. Show me the code.",
    de: "Reden kostet nichts. Zeig mir den Code.",
    hi: "बातें करना आसान है। मुझे कोड दिखाइए।" },
  { by: "Harold Abelson",
    en: "Programs must be written for people to read, and only incidentally for machines to execute.",
    de: "Programme müssen für Menschen geschrieben werden, die sie lesen, und nur nebenbei für Maschinen, die sie ausführen.",
    hi: "प्रोग्राम इंसानों के पढ़ने के लिए लिखे जाने चाहिए, मशीनें उन्हें चलाएँ यह तो बस साथ की बात है।" },
  { by: "Donald Knuth",
    en: "Premature optimization is the root of all evil.",
    de: "Vorzeitige Optimierung ist die Wurzel allen Übels.",
    hi: "समय से पहले किया गया अनुकूलन सारी बुराइयों की जड़ है।" },
  { by: "Charlie Chaplin",
    en: "A day without laughter is a day wasted.",
    de: "Ein Tag ohne Lachen ist ein verlorener Tag.",
    hi: "हँसी के बिना बीता दिन बेकार गया दिन है।" },
  { by: { en: "Lao Tzu", de: "Laotse", hi: "लाओत्से" },
    en: "The journey of a thousand miles begins with a single step.",
    de: "Eine Reise von tausend Meilen beginnt mit dem ersten Schritt.",
    hi: "हज़ार मील का सफ़र एक कदम से शुरू होता है।" },
  { by: "Nelson Mandela",
    en: "It always seems impossible until it's done.",
    de: "Es erscheint immer unmöglich, bis es vollbracht ist.",
    hi: "जब तक हो न जाए, हर काम असंभव लगता है।" },
  { by: { en: "Buddha", de: "Buddha", hi: "बुद्ध" },
    en: "What we think, we become.",
    de: "Was wir denken, das werden wir.",
    hi: "हम जैसा सोचते हैं, वैसे ही बन जाते हैं।" },
  { by: "Franklin D. Roosevelt",
    en: "The only limit to our realization of tomorrow will be our doubts of today.",
    de: "Die einzige Grenze für unser Morgen sind unsere Zweifel von heute.",
    hi: "हमारे कल की एकमात्र सीमा हमारे आज के संदेह होंगे।" },
  { by: { en: "Yoda", de: "Yoda", hi: "योडा" },
    en: "Do or do not. There is no try.",
    de: "Tu es oder tu es nicht. Es gibt kein Versuchen.",
    hi: "करो या मत करो। कोशिश जैसा कुछ नहीं होता।" },
  { by: "Albert Einstein",
    en: "In the middle of difficulty lies opportunity.",
    de: "Inmitten der Schwierigkeit liegt die Möglichkeit.",
    hi: "कठिनाई के बीच ही अवसर छिपा होता है।" },
  { by: "Stewart Brand",
    en: "Stay hungry, stay foolish.",
    de: "Bleib hungrig, bleib verrückt.",
    hi: "भूखे रहिए, दीवाने रहिए।" },
  { by: "Peter Marshall",
    en: "Small deeds done are better than great deeds planned.",
    de: "Kleine Taten, die man ausführt, sind besser als große, die man plant.",
    hi: "किए गए छोटे काम सोचे गए बड़े कामों से बेहतर हैं।" },
  { by: { en: "Chinese Proverb", de: "Chinesisches Sprichwort", hi: "चीनी कहावत" },
    en: "The best time to plant a tree was 20 years ago. The second best time is now.",
    de: "Die beste Zeit, einen Baum zu pflanzen, war vor 20 Jahren. Die zweitbeste ist jetzt.",
    hi: "पेड़ लगाने का सबसे अच्छा समय 20 साल पहले था। दूसरा सबसे अच्छा समय अभी है।" },
];

function dayOfYearIndex(): number {
  const now = new Date();
  const start = new Date(now.getFullYear(), 0, 0);
  const diff = now.getTime() - start.getTime();
  const day = Math.floor(diff / 86400000);
  return day % QUOTES.length;
}

export default function QuoteWidget() {
  const { t, locale } = useI18n();
  const [index, setIndex] = createSignal(dayOfYearIndex());

  const lang = (): Lang => (locale() === "de" || locale() === "hi" ? locale() as Lang : "en");
  const quote = () => QUOTES[index()];
  const author = () => { const by = quote().by; return typeof by === "string" ? by : by[lang()]; };

  const shuffle = () => setIndex((i) => (i + 1 + Math.floor(Math.random() * (QUOTES.length - 1))) % QUOTES.length);

  return (
    <WidgetShell>
    <div class="hz-quote px-(--ws-px) py-4">
      <div class="flex items-start justify-between gap-2">
        <blockquote class="hz-quote-text text-sm text-txt italic leading-snug">
          “{quote()[lang()]}”
        </blockquote>
        <IconButton label={t("widgets.quote_shuffle")} size="sm" class="hz-quote-next shrink-0" onClick={shuffle}>
          <IoShuffleOutline size={16} />
        </IconButton>
      </div>
      <p class="hz-quote-by text-xs text-muted mt-2">— {author()}</p>
    </div>
    </WidgetShell>
  );
}
