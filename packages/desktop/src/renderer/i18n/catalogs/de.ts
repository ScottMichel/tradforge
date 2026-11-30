import { forms, languageName, number, splitDuration } from "../format.js";
import type { Messages } from "./en.js";

export const de: Messages = {
  steps: "Schritte",
  stepProject: "Projekt",
  stepSettings: "Einstellungen",
  stepTranslate: "Übersetzung",
  stepReview: "Durchsicht",
  stepOf: (step) => `Schritt ${step} von 4`,
  interfaceLanguage: "Sprache der Oberfläche",
  noProject: "Kein Projekt geöffnet",
  menuReady: (engine, model) => `${engine} bereit · ${model}`,
  menuDown: (engine, model) => `${engine} antwortet nicht · ${model}`,
  menuKey: (engine, model) => `${engine} Schlüssel gefunden · ${model}`,
  menuNoKey: (engine, model) => `${engine} ohne Schlüssel · ${model}`,

  projectTitle: "Was möchtest du übersetzen?",
  dropTitle: "Zieh einen Ordner oder eine Datei hierher",
  dropHint: "Spiel-Mod, App, Untertitel oder Dokumente: Die Formate werden von selbst erkannt.",
  textLanguage: "Sprache der Texte",
  translateInto: "Übersetzen nach",
  openFolder: "Ordner öffnen",
  openFile: "Datei öffnen",
  chooseFolderTitle: "Wähle einen Ordner zum Übersetzen",
  chooseFileTitle: "Wähle eine Datei zum Übersetzen",
  recentProjects: "Zuletzt geöffnete Projekte",
  formatCount: (count) => forms(count, "Format", "Formate"),
  noFormatFound: "Keine Datei zum Übersetzen gefunden",
  projectBadge: (translated, total) =>
    `tradforge-Projekt · ${number(translated)} von ${forms(total, "Text übersetzt", "Texten übersetzt")}`,
  newProjectBadge: "Neues Projekt: Wähle die Formate, die übersetzt werden sollen",
  fileOnly: (file) => `Datei: ${file}`,
  columnTranslate: "Übersetzen",
  columnFormat: "Format",
  columnFiles: "Dateien",
  columnOutput: "Wird geschrieben nach",
  translateFormat: (format) => `${format} übersetzen`,
  skipped: (count, list) => `${forms(count, "Datei ausgelassen", "Dateien ausgelassen")}: ${list}`,
  showAll: "Alle anzeigen",
  continueToSettings: "Weiter zu den Einstellungen",
  createAndContinue: "Projekt anlegen und weiter",
  needsProject: "Öffne zuerst ein Projekt.",
  chooseProject: "Ordner oder Datei wählen",
  xcodeCatalog: "Xcode-Katalog",
  srtSubtitles: "SRT-Untertitel",
  vttSubtitles: "WebVTT-Untertitel",

  settingsTitle: "Einstellungen",
  languages: "Sprachen",
  engineLegend: "Übersetzungsdienst",
  engineLabel: "Dienst",
  ollamaOption: "Ollama (lokal, kostenlos)",
  openAiCompatible: "OpenAI-kompatible API",
  model: "Modell",
  ollamaAddress: "Adresse von Ollama",
  apiAddress: "Adresse der API",
  instructionsLegend: "Anweisungen für das Modell",
  instructionsLabel: "Tonfall, Zielgruppe, Konventionen…",
  saved: "Einstellungen gespeichert.",
  save: "Speichern",
  continueToTranslation: "Weiter zur Übersetzung",
  ollamaDown: (host) =>
    `Ollama antwortet nicht unter ${host}. Starte Ollama (https://ollama.com) und komm dann zurück.`,
  ollamaError: (host, status) => `Ollama unter ${host} hat mit einem Fehler geantwortet (${status}).`,
  ollamaReady: (model) => `Ollama ist bereit, und ${model} ist installiert.`,
  ollamaMissingModel: (model) =>
    `Ollama ist bereit, aber ${model} ist nicht installiert: Führe „ollama pull ${model}“ aus oder wähle ein installiertes Modell.`,
  apiKeyFound: (variable) => `API-Schlüssel in der Variable ${variable} gefunden.`,
  apiKeyMissing: (variable) =>
    `Kein API-Schlüssel: Lege die Umgebungsvariable ${variable} mit deinem Schlüssel an und starte die Anwendung neu. ` +
    "Der Schlüssel wird nie in das Projekt geschrieben.",

  translateTitle: "Übersetzung",
  engineLine: (engine, model) => `Dienst: ${engine} · ${model}`,
  statTotal: "Texte im Projekt",
  statTranslated: "übersetzt",
  statPending: "zu übersetzen",
  statFailed: "fehlgeschlagen",
  retryFailed: "Fehlgeschlagene erneut versuchen",
  start: "Übersetzung starten",
  stop: "Anhalten",
  stopping: "Wird nach dem laufenden Stapel angehalten…",
  preparing: "Wird vorbereitet…",
  progress: (done, total) => `${number(done)} von ${forms(total, "Text", "Texten")}`,
  progressFailed: (count) => forms(count, "Fehler", "Fehler"),
  slowDown: (seconds) => `der Dienst bittet um weniger Anfragen, Pause von ${seconds} s`,
  nothingToTranslate: "Nichts zu übersetzen: Alle Texte haben eine Übersetzung.",
  nothingNewRetry: (count) =>
    `Nichts Neues zu übersetzen, ${forms(count, "Text", "Texte")} fehlgeschlagen: Kreuze „Fehlgeschlagene erneut versuchen“ an.`,
  stopped: (count) =>
    `Angehalten: ${forms(count, "Text übersetzt", "Texte übersetzt")}, alles ist gespeichert. Starte erneut, um fortzufahren.`,
  done: (count, extra) => `Fertig: ${forms(count, "Text übersetzt", "Texte übersetzt")}${extra}.`,
  reused: (count) => ` (davon ${number(count)} von einem fast gleichen Text übernommen)`,
  doneFailed: (count) =>
    ` ${forms(count, "Fehler", "Fehler")}: Korrigiere sie in der Durchsicht oder versuche es erneut.`,
  continueToReview: "Weiter zur Durchsicht",
  duration: (ms) => {
    const { minutes, hours, rest } = splitDuration(ms);
    if (minutes < 1) return "noch weniger als eine Minute";
    if (minutes < 60) return `noch etwa ${minutes} Min.`;
    return rest === "00" ? `noch etwa ${hours} Std.` : `noch etwa ${hours} Std. ${rest} Min.`;
  },

  builtFiles: "Übersetzte Dateien",
  buildHintTranslate: "Schreibt die übersetzte Fassung jeder Datei an die vorgesehene Stelle im Projekt.",
  buildHintReview: "Die hier bestätigten Übersetzungen ersetzen die des Dienstes.",
  build: "Übersetzte Dateien schreiben",
  force: "Auch eine Datei ersetzen, die viel kleiner würde",
  noSourceFile: "Keine Quelldatei gefunden.",
  builtSummary: (written, unchanged) =>
    `${forms(written, "Datei geschrieben", "Dateien geschrieben")}, ${number(unchanged)} schon aktuell.`,
  builtFile: (translated, total) => `${number(translated)} von ${number(total)} übersetzt`,
  unchanged: "unverändert",

  reviewTitle: "Durchsicht",
  search: "Suchen",
  searchPlaceholder: "Text oder Übersetzung",
  filterAll: "Alle",
  filterFailed: "Fehler",
  filterMachine: "Zu prüfen",
  filterReviewed: "Geprüft",
  filterPending: "Zu übersetzen",
  stateFailed: "Fehler",
  stateMachine: "Dienst",
  stateReviewed: "Geprüft",
  statePending: "Zu übersetzen",
  approve: "Bestätigen",
  approved: "Bestätigt",
  rejected: (reason) => `Abgelehnt: ${reason}`,
  translationOf: (source) => `Übersetzung von „${source}“`,
  noText: "Hier gibt es keine Texte.",
  shownOf: (shown, total) =>
    `${number(shown)} von ${number(total)} Texten angezeigt: Verfeinere die Suche, um die anderen zu finden.`,

  // History
  stepHistory: "Verlauf",
  historyTitle: "Bereits übersetzt",
  historyIntro:
    "Alles, was auf diesem Computer übersetzt wurde, mit der Anwendung oder der Befehlszeile: Ein Projekt erscheint hier, sobald seine übersetzten Dateien geschrieben sind.",
  historyEmpty: "Noch nichts übersetzt: Schreib die übersetzten Dateien eines Projekts, dann erscheint es hier.",
  historyCategories: {
    games: "Spiele",
    apps: "Anwendungen",
    documents: "Dokumente",
    subtitles: "Untertitel",
  },
  historyCounts: (files, translated, total, complete) =>
    `${forms(files, "Datei", "Dateien")} · ` +
    (complete
      ? `${forms(total, "Text", "Texte")}, alles übersetzt`
      : `${number(translated)} von ${forms(total, "Text übersetzt", "Texte übersetzt")}`),
  historyWhen: (day) => `zuletzt geschrieben am ${day}`,
  historyFiles: "Dateien",
  historyOpen: "Projekt öffnen",

  technicalDetail: (detail) => `Technische Einzelheiten: ${detail}`,
  errors: {
    "not-found": (p) => `Unter ${p.path} ist nichts: Wurde es verschoben oder gelöscht?`,
    "file-not-supported": (p) => `tradforge kann ${p.file} nicht übersetzen: Das Format wird nicht unterstützt.`,
    "config-exists": () => "Dieser Ordner hat schon eine tradforge.config.json: Öffne ihn als Projekt.",
    "no-format-chosen": () => "Kreuze mindestens ein Format zum Übersetzen an.",
    "languages-locked": (p) =>
      `Dieses Projekt enthält schon Übersetzungen (${languageName(p.from ?? "")} → ${languageName(p.to ?? "")}). ` +
      "Um es in eine andere Sprache zu übersetzen, öffne eine Kopie des Projekts.",
    busy: () => "Eine Übersetzung läuft: Warte, bis sie fertig ist, oder halte sie an.",
    "empty-translation": () => "Eine Übersetzung darf nicht leer sein.",
    "text-gone": () => "Dieser Text ist nicht mehr im Projekt: Öffne die Durchsicht erneut.",
    "config-invalid": () => "Die Konfiguration des Projekts (tradforge.config.json) hat ein Problem.",
    "file-unreadable": () => "Eine Datei des Projekts konnte nicht gelesen werden.",
    "output-refused": () => "Das Schreiben wurde verweigert, um deine Dateien zu schützen.",
    "engine-unavailable": () => "Der Übersetzungsdienst ist gerade nicht verfügbar.",
    "memory-unreadable": () => "Der Übersetzungsspeicher (.tradforge/memory.json) konnte nicht gelesen werden.",
    "history-unreadable": () => "Der Übersetzungsverlauf konnte nicht gelesen werden.",
    unexpected: () => "Ein unerwarteter Fehler ist aufgetreten.",
  },
};
