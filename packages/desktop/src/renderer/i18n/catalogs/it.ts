import { forms, languageName, number, splitDuration } from "../format.js";
import type { Messages } from "./en.js";

export const it: Messages = {
  steps: "Passaggi",
  stepProject: "Progetto",
  stepSettings: "Impostazioni",
  stepTranslate: "Traduzione",
  stepReview: "Revisione",
  stepOf: (step) => `Passaggio ${step} di 4`,
  interfaceLanguage: "Lingua dell'interfaccia",
  noProject: "Nessun progetto aperto",
  menuReady: (engine, model) => `${engine} pronto · ${model}`,
  menuDown: (engine, model) => `${engine} non risponde · ${model}`,
  menuKey: (engine, model) => `${engine} chiave trovata · ${model}`,
  menuNoKey: (engine, model) => `${engine} senza chiave · ${model}`,

  projectTitle: "Che cosa vuoi tradurre?",
  dropTitle: "Trascina qui una cartella o un file",
  dropHint: "Mod di un gioco, app, sottotitoli o documenti: i formati vengono riconosciuti da soli.",
  textLanguage: "Lingua dei testi",
  translateInto: "Traduci in",
  openFolder: "Apri una cartella",
  openFile: "Apri un file",
  chooseFolderTitle: "Scegli una cartella da tradurre",
  chooseFileTitle: "Scegli un file da tradurre",
  recentProjects: "Progetti recenti",
  formatCount: (count) => forms(count, "formato", "formati"),
  noFormatFound: "Nessun file da tradurre trovato",
  projectBadge: (translated, total) =>
    `Progetto tradforge · ${number(translated)} su ${forms(total, "testo tradotto", "testi tradotti")}`,
  newProjectBadge: "Nuovo progetto: scegli i formati da tradurre",
  fileOnly: (file) => `File: ${file}`,
  columnTranslate: "Tradurre",
  columnFormat: "Formato",
  columnFiles: "File",
  columnOutput: "Verrà scritto in",
  translateFormat: (format) => `Tradurre ${format}`,
  skipped: (count, list) => `${forms(count, "file escluso", "file esclusi")}: ${list}`,
  showAll: "Mostra tutto",
  continueToSettings: "Continua con le impostazioni",
  createAndContinue: "Crea il progetto e continua",
  needsProject: "Apri prima un progetto.",
  chooseProject: "Scegli una cartella o un file",
  xcodeCatalog: "Catalogo Xcode",
  srtSubtitles: "Sottotitoli SRT",
  vttSubtitles: "Sottotitoli WebVTT",

  settingsTitle: "Impostazioni",
  languages: "Lingue",
  engineLegend: "Motore di traduzione",
  engineLabel: "Motore",
  ollamaOption: "Ollama (locale, gratuito)",
  openAiCompatible: "API compatibile con OpenAI",
  model: "Modello",
  ollamaAddress: "Indirizzo di Ollama",
  apiAddress: "Indirizzo dell'API",
  instructionsLegend: "Istruzioni per il modello",
  instructionsLabel: "Tono, pubblico, convenzioni…",
  saved: "Impostazioni salvate.",
  save: "Salva",
  continueToTranslation: "Continua con la traduzione",
  ollamaDown: (host) => `Ollama non risponde su ${host}. Avvia Ollama (https://ollama.com), poi torna qui.`,
  ollamaError: (host, status) => `Ollama su ${host} ha risposto con un errore (${status}).`,
  ollamaReady: (model) => `Ollama è pronto, e ${model} è installato.`,
  ollamaMissingModel: (model) =>
    `Ollama è pronto, ma ${model} non è installato: esegui «ollama pull ${model}» oppure scegli un modello installato.`,
  apiKeyFound: (variable) => `Chiave API trovata nella variabile ${variable}.`,
  apiKeyMissing: (variable) =>
    `Nessuna chiave API: crea la variabile d'ambiente ${variable} con la tua chiave, poi riavvia l'applicazione. ` +
    "La chiave non viene mai scritta nel progetto.",

  translateTitle: "Traduzione",
  engineLine: (engine, model) => `Motore: ${engine} · ${model}`,
  statTotal: "testi nel progetto",
  statTranslated: "tradotti",
  statPending: "da tradurre",
  statFailed: "non riusciti",
  retryFailed: "Riprova quelli non riusciti",
  start: "Avvia la traduzione",
  stop: "Ferma",
  stopping: "Arresto dopo il blocco in corso…",
  preparing: "Preparazione…",
  progress: (done, total) => `${number(done)} su ${forms(total, "testo", "testi")}`,
  progressFailed: (count) => forms(count, "errore", "errori"),
  slowDown: (seconds) => `il motore chiede di rallentare, pausa di ${seconds} s`,
  nothingToTranslate: "Niente da tradurre: tutti i testi hanno una traduzione.",
  nothingNewRetry: (count) =>
    `Niente di nuovo da tradurre, ${forms(count, "testo non riuscito", "testi non riusciti")}: spunta «Riprova quelli non riusciti» per ricominciare.`,
  stopped: (count) =>
    `Fermato: ${forms(count, "testo tradotto", "testi tradotti")}, tutto è salvato. Riavvia per continuare.`,
  done: (count, extra) => `Finito: ${forms(count, "testo tradotto", "testi tradotti")}${extra}.`,
  reused: (count) => ` (di cui ${number(count)} ripresi da un testo quasi identico)`,
  doneFailed: (count) => ` ${forms(count, "errore", "errori")}: correggili nella revisione, oppure riprova.`,
  continueToReview: "Continua con la revisione",
  duration: (ms) => {
    const { minutes, hours, rest } = splitDuration(ms);
    if (minutes < 1) return "manca meno di un minuto";
    if (minutes < 60) return `mancano circa ${minutes} min`;
    return rest === "00" ? `mancano circa ${hours} h` : `mancano circa ${hours} h ${rest}`;
  },

  builtFiles: "File tradotti",
  buildHintTranslate: "Scrive la versione tradotta di ogni file, nel punto previsto del progetto.",
  buildHintReview: "Le traduzioni approvate qui sostituiscono quelle del motore.",
  build: "Scrivi i file tradotti",
  force: "Sostituisci anche un file che diventerebbe molto più piccolo",
  noSourceFile: "Nessun file di origine trovato.",
  builtSummary: (written, unchanged) =>
    `${forms(written, "file scritto", "file scritti")}, ${number(unchanged)} già aggiornati.`,
  builtFile: (translated, total) => `${number(translated)} su ${number(total)} tradotti`,
  unchanged: "invariato",

  reviewTitle: "Revisione",
  search: "Cerca",
  searchPlaceholder: "Testo o traduzione",
  filterAll: "Tutti",
  filterFailed: "Non riusciti",
  filterMachine: "Da controllare",
  filterReviewed: "Rivisti",
  filterPending: "Da tradurre",
  stateFailed: "Errore",
  stateMachine: "Motore",
  stateReviewed: "Rivisto",
  statePending: "Da tradurre",
  approve: "Approva",
  approved: "Approvato",
  rejected: (reason) => `Rifiutato: ${reason}`,
  translationOf: (source) => `Traduzione di «${source}»`,
  noText: "Nessun testo qui.",
  shownOf: (shown, total) =>
    `${number(shown)} testi mostrati su ${number(total)}: affina la ricerca per trovare gli altri.`,

  // History
  stepHistory: "Cronologia",
  historyTitle: "Già tradotto",
  historyIntro:
    "Tutto ciò che è stato tradotto su questo computer, con l'applicazione o la riga di comando: un progetto compare qui appena i suoi file tradotti sono scritti.",
  historyEmpty: "Ancora niente di tradotto: scrivi i file tradotti di un progetto e comparirà qui.",
  historyCategories: {
    games: "Giochi",
    apps: "Applicazioni",
    documents: "Documenti",
    subtitles: "Sottotitoli",
  },
  historyCounts: (files, translated, total, complete) =>
    `${forms(files, "file", "file")} · ` +
    (complete
      ? `${forms(total, "testo", "testi")}, tutto tradotto`
      : `${number(translated)} su ${forms(total, "testo tradotto", "testi tradotti")}`),
  historyWhen: (day) => `scritto il ${day}`,
  historyFiles: "File",
  historyOpen: "Apri il progetto",

  technicalDetail: (detail) => `Dettaglio tecnico: ${detail}`,
  errors: {
    "not-found": (p) => `Non c'è niente in ${p.path}: è stato spostato o eliminato?`,
    "file-not-supported": (p) => `tradforge non sa tradurre ${p.file}: il suo formato non è supportato.`,
    "config-exists": () => "Questa cartella ha già un tradforge.config.json: aprila come progetto.",
    "no-format-chosen": () => "Spunta almeno un formato da tradurre.",
    "languages-locked": (p) =>
      `Questo progetto contiene già delle traduzioni (${languageName(p.from ?? "")} → ${languageName(p.to ?? "")}). ` +
      "Per tradurlo in un'altra lingua, apri una copia del progetto.",
    busy: () => "C'è una traduzione in corso: aspetta che finisca, oppure fermala.",
    "empty-translation": () => "Una traduzione non può essere vuota.",
    "text-gone": () => "Questo testo non è più nel progetto: riapri la revisione.",
    "config-invalid": () => "La configurazione del progetto (tradforge.config.json) ha un problema.",
    "file-unreadable": () => "Non è stato possibile leggere un file del progetto.",
    "output-refused": () => "La scrittura è stata rifiutata, per proteggere i tuoi file.",
    "engine-unavailable": () => "Il motore di traduzione non è utilizzabile in questo momento.",
    "memory-unreadable": () => "Non è stato possibile leggere la memoria di traduzione (.tradforge/memory.json).",
    "history-unreadable": () => "Non è stato possibile leggere la cronologia delle traduzioni.",
    unexpected: () => "Si è verificato un errore imprevisto.",
  },
};
