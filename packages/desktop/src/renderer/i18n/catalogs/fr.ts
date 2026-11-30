import { forms, languageName, number, splitDuration } from "../format.js";
import type { Messages } from "./en.js";

export const fr: Messages = {
  steps: "Étapes",
  stepProject: "Projet",
  stepSettings: "Réglages",
  stepTranslate: "Traduction",
  stepReview: "Relecture",
  stepOf: (step) => `Étape ${step} sur 4`,
  interfaceLanguage: "Langue de l'interface",
  noProject: "Aucun projet ouvert",
  menuReady: (engine, model) => `${engine} prêt · ${model}`,
  menuDown: (engine, model) => `${engine} ne répond pas · ${model}`,
  menuKey: (engine, model) => `${engine} clé trouvée · ${model}`,
  menuNoKey: (engine, model) => `${engine} sans clé · ${model}`,

  projectTitle: "Que veux-tu traduire ?",
  dropTitle: "Glisse un dossier ou un fichier ici",
  dropHint: "Mod de jeu, application, sous-titres ou documents : les formats sont reconnus tout seuls.",
  textLanguage: "Langue des textes",
  translateInto: "Traduire en",
  openFolder: "Ouvrir un dossier",
  openFile: "Ouvrir un fichier",
  chooseFolderTitle: "Choisis un dossier à traduire",
  chooseFileTitle: "Choisis un fichier à traduire",
  recentProjects: "Projets récents",
  formatCount: (count) => forms(count, "format", "formats"),
  noFormatFound: "Aucun fichier à traduire trouvé",
  projectBadge: (translated, total) =>
    `Projet tradforge · ${number(translated)} sur ${forms(total, "texte traduit", "textes traduits")}`,
  newProjectBadge: "Nouveau projet : choisis les formats à traduire",
  fileOnly: (file) => `Fichier : ${file}`,
  columnTranslate: "Traduire",
  columnFormat: "Format",
  columnFiles: "Fichiers",
  columnOutput: "Sera écrit dans",
  translateFormat: (format) => `Traduire ${format}`,
  skipped: (count, list) => `${forms(count, "fichier laissé", "fichiers laissés")} de côté : ${list}`,
  showAll: "Tout afficher",
  continueToSettings: "Continuer vers les réglages",
  createAndContinue: "Créer le projet et continuer",
  needsProject: "Ouvre d'abord un projet.",
  chooseProject: "Choisir un dossier ou un fichier",
  xcodeCatalog: "Catalogue Xcode",
  srtSubtitles: "Sous-titres SRT",
  vttSubtitles: "Sous-titres WebVTT",

  settingsTitle: "Réglages",
  languages: "Langues",
  engineLegend: "Moteur de traduction",
  engineLabel: "Moteur",
  ollamaOption: "Ollama (local, gratuit)",
  openAiCompatible: "API compatible OpenAI",
  model: "Modèle",
  ollamaAddress: "Adresse d'Ollama",
  apiAddress: "Adresse de l'API",
  instructionsLegend: "Consignes pour le modèle",
  instructionsLabel: "Ton, public, conventions…",
  saved: "Réglages enregistrés.",
  save: "Enregistrer",
  continueToTranslation: "Continuer vers la traduction",
  ollamaDown: (host) => `Ollama ne répond pas à ${host}. Lance Ollama (https://ollama.com), puis reviens ici.`,
  ollamaError: (host, status) => `Ollama à ${host} a répondu par une erreur (${status}).`,
  ollamaReady: (model) => `Ollama est prêt, et ${model} est installé.`,
  ollamaMissingModel: (model) =>
    `Ollama est prêt, mais ${model} n'est pas installé : lance « ollama pull ${model} », ou choisis un modèle installé.`,
  apiKeyFound: (variable) => `Clé d'API trouvée dans la variable ${variable}.`,
  apiKeyMissing: (variable) =>
    `Aucune clé d'API : crée la variable d'environnement ${variable} avec ta clé, puis relance l'application. ` +
    "La clé n'est jamais écrite dans le projet.",

  translateTitle: "Traduction",
  engineLine: (engine, model) => `Moteur : ${engine} · ${model}`,
  statTotal: "textes dans le projet",
  statTranslated: "traduits",
  statPending: "à traduire",
  statFailed: "en échec",
  retryFailed: "Réessayer les échecs",
  start: "Lancer la traduction",
  stop: "Arrêter",
  stopping: "Arrêt après le lot en cours…",
  preparing: "Préparation…",
  progress: (done, total) => `${number(done)} sur ${forms(total, "texte", "textes")}`,
  progressFailed: (count) => forms(count, "échec", "échecs"),
  slowDown: (seconds) => `le moteur demande de ralentir, pause de ${seconds} s`,
  nothingToTranslate: "Rien à traduire : tous les textes ont une traduction.",
  nothingNewRetry: (count) =>
    `Rien de nouveau à traduire, ${forms(count, "texte", "textes")} en échec : coche « Réessayer les échecs » pour recommencer.`,
  stopped: (count) =>
    `Arrêté : ${forms(count, "texte traduit", "textes traduits")}, tout est enregistré. Relance pour continuer.`,
  done: (count, extra) => `Terminé : ${forms(count, "texte traduit", "textes traduits")}${extra}.`,
  reused: (count) => ` (dont ${number(count)} repris d'un texte presque identique)`,
  doneFailed: (count) => ` ${forms(count, "échec", "échecs")} : corrige-les dans la relecture, ou réessaie-les.`,
  continueToReview: "Continuer vers la relecture",
  duration: (ms) => {
    const { minutes, hours, rest } = splitDuration(ms);
    if (minutes < 1) return "moins d'une minute restante";
    if (minutes < 60) return `environ ${minutes} min restantes`;
    return rest === "00" ? `environ ${hours} h restantes` : `environ ${hours} h ${rest} restantes`;
  },

  builtFiles: "Fichiers traduits",
  buildHintTranslate: "Écrit la version traduite de chaque fichier, à l'endroit prévu dans le projet.",
  buildHintReview: "Les traductions validées ici remplacent celles du moteur.",
  build: "Écrire les fichiers traduits",
  force: "Remplacer même un fichier qui deviendrait beaucoup plus petit",
  noSourceFile: "Aucun fichier source trouvé.",
  builtSummary: (written, unchanged) =>
    `${forms(written, "fichier écrit", "fichiers écrits")}, ${number(unchanged)} déjà à jour.`,
  builtFile: (translated, total) => `${number(translated)} sur ${number(total)} traduits`,
  unchanged: "inchangé",

  reviewTitle: "Relecture",
  search: "Rechercher",
  searchPlaceholder: "Texte ou traduction",
  filterAll: "Tous",
  filterFailed: "Échecs",
  filterMachine: "À vérifier",
  filterReviewed: "Relus",
  filterPending: "À traduire",
  stateFailed: "Échec",
  stateMachine: "Moteur",
  stateReviewed: "Relu",
  statePending: "À traduire",
  approve: "Valider",
  approved: "Validé",
  rejected: (reason) => `Refusé : ${reason}`,
  translationOf: (source) => `Traduction de « ${source} »`,
  noText: "Aucun texte ici.",
  shownOf: (shown, total) =>
    `${number(shown)} textes affichés sur ${number(total)} : affine la recherche pour trouver les autres.`,

  // History
  stepHistory: "Historique",
  historyTitle: "Déjà traduit",
  historyIntro:
    "Tout ce qui a été traduit sur cet ordinateur, avec l'application ou en ligne de commande : un projet apparaît ici dès que ses fichiers traduits sont écrits.",
  historyEmpty: "Rien de traduit pour l'instant : écris les fichiers traduits d'un projet, et il apparaîtra ici.",
  historyCategories: {
    games: "Jeux",
    apps: "Applications",
    documents: "Documents",
    subtitles: "Sous-titres",
  },
  historyCounts: (files, translated, total, complete) =>
    `${forms(files, "fichier", "fichiers")} · ` +
    (complete
      ? `${forms(total, "texte", "textes")}, tout est traduit`
      : `${number(translated)} sur ${forms(total, "texte traduit", "textes traduits")}`),
  historyWhen: (day) => `écrit le ${day}`,
  historyFiles: "Fichiers",
  historyOpen: "Ouvrir le projet",

  technicalDetail: (detail) => `Détail technique : ${detail}`,
  errors: {
    "not-found": (p) => `Rien à l'emplacement ${p.path} : a-t-il été déplacé ou supprimé ?`,
    "file-not-supported": (p) => `tradforge ne sait pas traduire ${p.file} : son format n'est pas pris en charge.`,
    "config-exists": () => "Ce dossier a déjà un tradforge.config.json : ouvre-le comme un projet.",
    "no-format-chosen": () => "Coche au moins un format à traduire.",
    "languages-locked": (p) =>
      `Ce projet contient déjà des traductions (${languageName(p.from ?? "")} → ${languageName(p.to ?? "")}). ` +
      "Pour le traduire dans une autre langue, ouvre une copie du projet.",
    busy: () => "Une traduction est en cours : attends qu'elle se termine, ou arrête-la.",
    "empty-translation": () => "Une traduction ne peut pas être vide.",
    "text-gone": () => "Ce texte n'est plus dans le projet : rouvre la relecture.",
    "config-invalid": () => "La configuration du projet (tradforge.config.json) a un problème.",
    "file-unreadable": () => "Un fichier du projet n'a pas pu être lu.",
    "output-refused": () => "L'écriture a été refusée, pour protéger tes fichiers.",
    "engine-unavailable": () => "Le moteur de traduction ne peut pas être utilisé pour le moment.",
    "memory-unreadable": () => "La mémoire de traduction (.tradforge/memory.json) n'a pas pu être lue.",
    "history-unreadable": () => "L'historique des traductions n'a pas pu être lu.",
    unexpected: () => "Une erreur inattendue s'est produite.",
  },
};
