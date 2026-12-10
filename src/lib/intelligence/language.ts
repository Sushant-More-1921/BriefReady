import type { LanguageDetectionResult } from "@/types/intelligence";

const DEVANAGARI_REGEX = /[\u0900-\u097F]/g;
const LATIN_WORD_REGEX = /[A-Za-z]{2,}/g;
const OTHER_SCRIPT_REGEX =
  /[\u0600-\u06FF\u0400-\u04FF\u4E00-\u9FFF\u3040-\u30FF\uAC00-\uD7AF\u0980-\u09FF\u0A00-\u0A7F\u0A80-\u0AFF\u0B00-\u0B7F\u0B80-\u0BFF\u0C00-\u0C7F\u0C80-\u0CFF\u0D00-\u0D7F]/g;

// Distinct Devanagari markers for Marathi vs Hindi
const MARATHI_DEVANAGARI_MARKERS = [
  "मला",
  "पाहिजे",
  "असेल",
  "आहे",
  "आहेत",
  "अशी",
  "ज्यामध्ये",
  "आणि",
  "साठी",
  "करायचे",
  "करायची",
  "हवे",
  "हवी",
  "माझ्या",
  "तुम्ही",
  "आमच्या",
  "ळ",
];

const HINDI_DEVANAGARI_MARKERS = [
  "मुझे",
  "चाहिए",
  "जिसमें",
  "हो",
  "है",
  "हैं",
  "और",
  "के लिए",
  "होगा",
  "होंगे",
  "करना",
  "बनाना",
  "बनवाना",
  "मेरा",
  "हमारा",
  "एक",
  "नहीं",
];

// Romanized Hindi (Hinglish) and Romanized Marathi (Minglish) markers
const HINGLISH_MARKERS = new Set([
  "mujhe",
  "muze",
  "chahiye",
  "chaahiye",
  "chahie",
  "ek",
  "aur",
  "jisme",
  "jismein",
  "hona",
  "banwana",
  "banwani",
  "banani",
  "banana",
  "karni",
  "karna",
  "liye",
  "mera",
  "meri",
  "hamara",
  "aapka",
  "nahi",
  "nhi",
  "kya",
  "kaise",
  "jaldi",
  "achha",
  "accha",
  "bhi",
  "hai",
  "hain",
  "mein",
  "ke",
  "ko",
  "se",
  "ka",
  "ki",
]);

const MINGLISH_MARKERS = new Set([
  "mala",
  "pahije",
  "paahije",
  "asel",
  "ahe",
  "aahe",
  "ahet",
  "ashi",
  "ani",
  "aani",
  "madhe",
  "madhye",
  "sathi",
  "saathi",
  "banvaychi",
  "banvaycha",
  "banvayche",
  "karaychi",
  "karaycha",
  "karayche",
  "majhya",
  "majha",
  "amchya",
  "tumhi",
  "kashi",
  "kasa",
  "kase",
  "havi",
  "hava",
  "have",
  "jyamadhe",
]);

const COMMON_ENGLISH_WORDS = new Set([
  "a",
  "an",
  "the",
  "and",
  "or",
  "with",
  "for",
  "to",
  "of",
  "in",
  "on",
  "is",
  "are",
  "be",
  "need",
  "want",
  "build",
  "create",
  "make",
  "website",
  "app",
  "application",
  "page",
  "pages",
  "product",
  "contact",
  "form",
  "login",
  "user",
  "users",
  "payment",
  "design",
  "modern",
  "fast",
  "quickly",
  "mobile",
  "desktop",
  "system",
  "project",
  "client",
  "should",
  "must",
  "will",
  "not",
  "no",
  "only",
  "all",
  "every",
]);

function countMarkerHits(text: string, markers: string[]): number {
  let score = 0;
  for (const marker of markers) {
    if (text.includes(marker)) {
      score += 1;
    }
  }
  return score;
}

/**
 * Automatically detects English, Hindi, Marathi, mixed-language (Hinglish/Minglish
 * or Devanagari+English), or unsupported scripts from the client request.
 */
export function detectClientRequestLanguage(
  rawText: string
): LanguageDetectionResult {
  const text = rawText.trim();
  if (!text) {
    return {
      detectedLanguage: "Unsupported / Unrecognized",
      primaryLanguage: "Unsupported",
      secondaryLanguage: null,
      isMixedLanguage: false,
      supported: false,
      confidence: "low",
      analysisStatus: "Warning: Empty Input",
      warningMessage: "Client request text is empty.",
    };
  }

  const devanagariMatches = text.match(DEVANAGARI_REGEX) ?? [];
  const otherScriptMatches = text.match(OTHER_SCRIPT_REGEX) ?? [];
  const latinWords = (text.match(LATIN_WORD_REGEX) ?? []).map((w) =>
    w.toLowerCase()
  );

  // Unsupported non-Latin/non-Devanagari scripts
  if (
    otherScriptMatches.length > 0 &&
    devanagariMatches.length === 0 &&
    latinWords.length < 3
  ) {
    return {
      detectedLanguage: "Unsupported / Unrecognized",
      primaryLanguage: "Unsupported",
      secondaryLanguage: null,
      isMixedLanguage: false,
      supported: false,
      confidence: "medium",
      analysisStatus: "Warning: Unsupported Language",
      warningMessage:
        "Detected a script outside English, Hindi, and Marathi. Original request is preserved, but review results carefully.",
    };
  }

  // Case 1: Devanagari script present (Hindi or Marathi, possibly mixed with English)
  if (devanagariMatches.length > 0) {
    const marathiScore = countMarkerHits(text, MARATHI_DEVANAGARI_MARKERS);
    const hindiScore = countMarkerHits(text, HINDI_DEVANAGARI_MARKERS);
    const primary: "Hindi" | "Marathi" =
      marathiScore > hindiScore ? "Marathi" : "Hindi";
    const hasEnglishMix = latinWords.length >= 2;

    if (hasEnglishMix) {
      return {
        detectedLanguage: `${primary} + English (Mixed)`,
        primaryLanguage: primary,
        secondaryLanguage: "English",
        isMixedLanguage: true,
        supported: true,
        confidence: "high",
        analysisStatus: "Supported (Mixed Language)",
        warningMessage: null,
      };
    }

    return {
      detectedLanguage: primary,
      primaryLanguage: primary,
      secondaryLanguage: null,
      isMixedLanguage: false,
      supported: true,
      confidence: marathiScore !== hindiScore ? "high" : "medium",
      analysisStatus: "Supported",
      warningMessage: null,
    };
  }

  // Case 2: Latin script — check Hinglish / Minglish vs pure English
  let hinglishHits = 0;
  let minglishHits = 0;
  let englishHits = 0;

  for (const word of latinWords) {
    if (MINGLISH_MARKERS.has(word)) minglishHits += 1;
    if (HINGLISH_MARKERS.has(word)) hinglishHits += 1;
    if (COMMON_ENGLISH_WORDS.has(word)) englishHits += 1;
  }

  if (minglishHits >= 2 && minglishHits >= hinglishHits) {
    return {
      detectedLanguage: "Marathi + English (Mixed)",
      primaryLanguage: "Marathi",
      secondaryLanguage: "English",
      isMixedLanguage: true,
      supported: true,
      confidence: minglishHits >= 3 ? "high" : "medium",
      analysisStatus: "Supported (Mixed Language)",
      warningMessage: null,
    };
  }

  if (hinglishHits >= 2) {
    return {
      detectedLanguage: "Hindi + English (Mixed)",
      primaryLanguage: "Hindi",
      secondaryLanguage: "English",
      isMixedLanguage: true,
      supported: true,
      confidence: hinglishHits >= 3 ? "high" : "medium",
      analysisStatus: "Supported (Mixed Language)",
      warningMessage: null,
    };
  }

  // Check if Latin text appears to be recognizable English vs unsupported language (e.g. Spanish/French/German)
  const nonEnglishHints = new Set([
    "bonjour",
    "merci",
    "pour",
    "avec",
    "une",
    "hola",
    "gracias",
    "para",
    "quiero",
    "necesito",
    "sitio",
    "pagina",
    "paginas",
    "danke",
    "ich",
    "brauche",
    "eine",
    "und",
    "nicht",
    "ciao",
    "vorrei",
    "per",
    "con",
  ]);
  const nonEnglishCount = latinWords.filter((w) =>
    nonEnglishHints.has(w)
  ).length;

  if (nonEnglishCount >= 2 && englishHits <= 1) {
    return {
      detectedLanguage: "Unsupported / Unrecognized",
      primaryLanguage: "Unsupported",
      secondaryLanguage: null,
      isMixedLanguage: false,
      supported: false,
      confidence: "medium",
      analysisStatus: "Warning: Unsupported Language",
      warningMessage:
        "This request does not appear to be in English, Hindi, or Marathi. Original text is preserved; verify extracted findings manually.",
    };
  }

  if (latinWords.length === 0) {
    return {
      detectedLanguage: "Unsupported / Unrecognized",
      primaryLanguage: "Unsupported",
      secondaryLanguage: null,
      isMixedLanguage: false,
      supported: false,
      confidence: "low",
      analysisStatus: "Warning: Unrecognized Input",
      warningMessage:
        "Unable to confidently identify English, Hindi, or Marathi text in this request.",
    };
  }

  return {
    detectedLanguage: "English",
    primaryLanguage: "English",
    secondaryLanguage: null,
    isMixedLanguage: false,
    supported: true,
    confidence: englishHits >= 2 ? "high" : "medium",
    analysisStatus: "Supported",
    warningMessage: null,
  };
}
