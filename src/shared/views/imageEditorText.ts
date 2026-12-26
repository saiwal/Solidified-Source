// The image editor's (Filerobot) own texts. It would otherwise ask two outside
// servers for them each time it opens, and get English for most.
// @ts-expect-error: the package ships no types for this file
import english from "react-filerobot-image-editor/lib/context/defaultTranslations";

const de: Record<string, string> = {
  name: "Name", save: "Speichern", saveAs: "Speichern unter", back: "Zurück", loading: "Lädt…",
  resetOperations: "Alle Änderungen zurücksetzen",
  changesLoseWarningHint: "Beim Zurücksetzen gehen deine Änderungen verloren. Fortfahren?",
  discardChangesWarningHint: "Wenn du das Fenster schließt, wird deine letzte Änderung nicht gespeichert.",
  cancel: "Abbrechen", apply: "Anwenden", warning: "Achtung", confirm: "Bestätigen", discardChanges: "Änderungen verwerfen",
  undoTitle: "Rückgängig", redoTitle: "Wiederholen", showImageTitle: "Original zeigen",
  zoomInTitle: "Vergrößern", zoomOutTitle: "Verkleinern", toggleZoomMenuTitle: "Zoom-Menü",
  adjustTab: "Anpassen", finetuneTab: "Feinabstimmung", filtersTab: "Filter", annotateTabLabel: "Beschriften",
  resize: "Größe ändern", resizeTab: "Größe", imageName: "Bildname", invalidImageError: "Ungültiges Bild.",
  uploadImageError: "Das Bild konnte nicht hochgeladen werden.", areNotImages: "sind keine Bilder", isNotImage: "ist kein Bild", toBeUploaded: "zum Hochladen",
  cropTool: "Zuschneiden", original: "Original", custom: "Eigenes", square: "Quadrat", landscape: "Querformat", portrait: "Hochformat",
  ellipse: "Ellipse", classicTv: "Klassisches TV", cover: "Titelbild",
  arrowTool: "Pfeil", blurTool: "Unschärfe", brightnessTool: "Helligkeit", contrastTool: "Kontrast", ellipseTool: "Ellipse",
  unFlipX: "Horizontal zurückspiegeln", flipX: "Horizontal spiegeln", unFlipY: "Vertikal zurückspiegeln", flipY: "Vertikal spiegeln",
  hue: "Farbton", brightness: "Helligkeit", saturation: "Sättigung", value: "Wert",
  imageTool: "Bild", importing: "Wird importiert…", addImage: "+ Bild hinzufügen", uploadImage: "Bild hochladen", fromGallery: "Aus der Galerie",
  lineTool: "Linie", penTool: "Stift", polygonTool: "Vieleck", sides: "Seiten", rectangleTool: "Rechteck", cornerRadius: "Eckenradius",
  resizeWidthTitle: "Breite in Pixeln", resizeHeightTitle: "Höhe in Pixeln", toggleRatioLockTitle: "Seitenverhältnis sperren",
  resetSize: "Auf Originalgröße zurücksetzen", rotateTool: "Drehen",
  textTool: "Text", textSpacings: "Textabstände", textAlignment: "Textausrichtung", fontFamily: "Schriftart", size: "Größe",
  letterSpacing: "Zeichenabstand", lineHeight: "Zeilenhöhe", warmthTool: "Wärme",
  padding: "Abstand", paddings: "Abstände", shadow: "Schatten", horizontal: "Horizontal", vertical: "Vertikal", blur: "Unschärfe",
  opacity: "Deckkraft", transparency: "Transparenz", position: "Position", stroke: "Kontur",
  saveAsModalTitle: "Speichern unter", extension: "Dateityp", format: "Format", nameIsRequired: "Ein Name ist nötig.", quality: "Qualität",
  imageDimensionsHoverTitle: "Größe des gespeicherten Bildes (Breite × Höhe)",
  cropSizeLowerThanResizedWarning: "Der Ausschnitt ist kleiner als die gewählte Größe, das kann die Qualität mindern.",
  actualSize: "Originalgröße (100 %)", fitSize: "Einpassen", addImageTitle: "Bild zum Hinzufügen wählen…",
  mutualizedFailedToLoadImg: "Das Bild konnte nicht geladen werden.", tabsMenu: "Menü", download: "Herunterladen",
  width: "Breite", height: "Höhe", cropItemNoEffect: "Keine Vorschau für diesen Zuschnitt",
};

const hi: Record<string, string> = {
  name: "नाम", save: "सहेजें", saveAs: "इस रूप में सहेजें", back: "वापस", loading: "लोड हो रहा है…",
  resetOperations: "सभी बदलाव रीसेट करें",
  changesLoseWarningHint: "रीसेट करने पर आपके बदलाव खो जाएँगे। जारी रखें?",
  discardChangesWarningHint: "विंडो बंद करने पर आपका आखिरी बदलाव सहेजा नहीं जाएगा।",
  cancel: "रद्द करें", apply: "लागू करें", warning: "चेतावनी", confirm: "पुष्टि करें", discardChanges: "बदलाव छोड़ें",
  undoTitle: "पूर्ववत करें", redoTitle: "फिर से करें", showImageTitle: "मूल चित्र दिखाएँ",
  zoomInTitle: "बड़ा करें", zoomOutTitle: "छोटा करें", toggleZoomMenuTitle: "ज़ूम मेनू",
  adjustTab: "समायोजन", finetuneTab: "बारीक समायोजन", filtersTab: "फ़िल्टर", annotateTabLabel: "एनोटेट",
  resize: "आकार बदलें", resizeTab: "आकार", imageName: "चित्र का नाम", invalidImageError: "चित्र मान्य नहीं है।",
  uploadImageError: "चित्र अपलोड नहीं हो सका।", areNotImages: "चित्र नहीं हैं", isNotImage: "चित्र नहीं है", toBeUploaded: "अपलोड के लिए",
  cropTool: "काटें", original: "मूल", custom: "कस्टम", square: "वर्ग", landscape: "आड़ा", portrait: "खड़ा",
  ellipse: "दीर्घवृत्त", classicTv: "क्लासिक टीवी", cinemascope: "सिनेमास्कोप", cover: "कवर",
  arrowTool: "तीर", blurTool: "धुंधलापन", brightnessTool: "चमक", contrastTool: "कंट्रास्ट", ellipseTool: "दीर्घवृत्त",
  unFlipX: "क्षैतिज पलटना हटाएँ", flipX: "क्षैतिज पलटें", unFlipY: "लंबवत पलटना हटाएँ", flipY: "लंबवत पलटें",
  hue: "रंगत", brightness: "चमक", saturation: "संतृप्ति", value: "मान",
  imageTool: "चित्र", importing: "आयात हो रहा है…", addImage: "+ चित्र जोड़ें", uploadImage: "चित्र अपलोड करें", fromGallery: "गैलरी से",
  lineTool: "रेखा", penTool: "पेन", polygonTool: "बहुभुज", sides: "भुजाएँ", rectangleTool: "आयत", cornerRadius: "कोनों की गोलाई",
  resizeWidthTitle: "चौड़ाई पिक्सेल में", resizeHeightTitle: "ऊँचाई पिक्सेल में", toggleRatioLockTitle: "अनुपात लॉक करें",
  resetSize: "मूल आकार पर लौटें", rotateTool: "घुमाएँ",
  textTool: "टेक्स्ट", textSpacings: "टेक्स्ट की दूरी", textAlignment: "टेक्स्ट संरेखण", fontFamily: "फ़ॉन्ट", size: "आकार",
  letterSpacing: "अक्षरों की दूरी", lineHeight: "पंक्ति की ऊँचाई", warmthTool: "गर्माहट",
  padding: "पैडिंग", paddings: "पैडिंग", shadow: "छाया", horizontal: "क्षैतिज", vertical: "लंबवत", blur: "धुंधलापन",
  opacity: "अपारदर्शिता", transparency: "पारदर्शिता", position: "स्थिति", stroke: "रूपरेखा",
  saveAsModalTitle: "इस रूप में सहेजें", extension: "फ़ाइल प्रकार", format: "फ़ॉर्मैट", nameIsRequired: "नाम ज़रूरी है।", quality: "गुणवत्ता",
  imageDimensionsHoverTitle: "सहेजे गए चित्र का आकार (चौड़ाई × ऊँचाई)",
  cropSizeLowerThanResizedWarning: "चुना गया भाग तय आकार से छोटा है, इससे गुणवत्ता घट सकती है।",
  actualSize: "असली आकार (100%)", fitSize: "स्क्रीन में फ़िट करें", addImageTitle: "जोड़ने के लिए चित्र चुनें…",
  mutualizedFailedToLoadImg: "चित्र लोड नहीं हो सका।", tabsMenu: "मेनू", download: "डाउनलोड करें",
  width: "चौड़ाई", height: "ऊँचाई", cropItemNoEffect: "इस काट के लिए पूर्वावलोकन नहीं है",
};

/** Always the full set: the editor keeps the last texts it was given, so
 * switching back to English needs the English ones. */
export const imageEditorText = (locale: string): Record<string, string> =>
  ({ ...english, cover: "Cover", ...({ de, hi } as Record<string, Record<string, string>>)[locale] });
