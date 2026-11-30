import { forms, languageName, number, splitDuration } from "../format.js";
import type { Messages } from "./en.js";

export const es: Messages = {
  steps: "Pasos",
  stepProject: "Proyecto",
  stepSettings: "Ajustes",
  stepTranslate: "Traducción",
  stepReview: "Revisión",
  stepOf: (step) => `Paso ${step} de 4`,
  interfaceLanguage: "Idioma de la interfaz",
  noProject: "Ningún proyecto abierto",
  menuReady: (engine, model) => `${engine} listo · ${model}`,
  menuDown: (engine, model) => `${engine} no responde · ${model}`,
  menuKey: (engine, model) => `${engine} clave encontrada · ${model}`,
  menuNoKey: (engine, model) => `${engine} sin clave · ${model}`,

  projectTitle: "¿Qué quieres traducir?",
  dropTitle: "Suelta aquí una carpeta o un archivo",
  dropHint: "Un mod de juego, una aplicación, subtítulos o documentos: los formatos se reconocen solos.",
  textLanguage: "Idioma de los textos",
  translateInto: "Traducir a",
  openFolder: "Abrir una carpeta",
  openFile: "Abrir un archivo",
  chooseFolderTitle: "Elige una carpeta para traducir",
  chooseFileTitle: "Elige un archivo para traducir",
  recentProjects: "Proyectos recientes",
  formatCount: (count) => forms(count, "formato", "formatos"),
  noFormatFound: "No se encontró ningún archivo para traducir",
  projectBadge: (translated, total) =>
    `Proyecto tradforge · ${number(translated)} de ${forms(total, "texto traducido", "textos traducidos")}`,
  newProjectBadge: "Proyecto nuevo: elige los formatos que quieres traducir",
  fileOnly: (file) => `Archivo: ${file}`,
  columnTranslate: "Traducir",
  columnFormat: "Formato",
  columnFiles: "Archivos",
  columnOutput: "Se escribirá en",
  translateFormat: (format) => `Traducir ${format}`,
  skipped: (count, list) => `${forms(count, "archivo descartado", "archivos descartados")}: ${list}`,
  showAll: "Mostrar todo",
  continueToSettings: "Continuar a los ajustes",
  createAndContinue: "Crear el proyecto y continuar",
  needsProject: "Primero abre un proyecto.",
  chooseProject: "Elegir una carpeta o un archivo",
  xcodeCatalog: "Catálogo de Xcode",
  srtSubtitles: "Subtítulos SRT",
  vttSubtitles: "Subtítulos WebVTT",

  settingsTitle: "Ajustes",
  languages: "Idiomas",
  engineLegend: "Motor de traducción",
  engineLabel: "Motor",
  ollamaOption: "Ollama (local, gratuito)",
  openAiCompatible: "API compatible con OpenAI",
  model: "Modelo",
  ollamaAddress: "Dirección de Ollama",
  apiAddress: "Dirección de la API",
  instructionsLegend: "Instrucciones para el modelo",
  instructionsLabel: "Tono, público, convenciones…",
  saved: "Ajustes guardados.",
  save: "Guardar",
  continueToTranslation: "Continuar a la traducción",
  ollamaDown: (host) => `Ollama no responde en ${host}. Inicia Ollama (https://ollama.com) y vuelve aquí.`,
  ollamaError: (host, status) => `Ollama en ${host} respondió con un error (${status}).`,
  ollamaReady: (model) => `Ollama está listo y ${model} está instalado.`,
  ollamaMissingModel: (model) =>
    `Ollama está listo, pero ${model} no está instalado: ejecuta «ollama pull ${model}» o elige un modelo instalado.`,
  apiKeyFound: (variable) => `Clave de API encontrada en la variable ${variable}.`,
  apiKeyMissing: (variable) =>
    `No hay clave de API: crea la variable de entorno ${variable} con tu clave y reinicia la aplicación. ` +
    "La clave nunca se escribe en el proyecto.",

  translateTitle: "Traducción",
  engineLine: (engine, model) => `Motor: ${engine} · ${model}`,
  statTotal: "textos en el proyecto",
  statTranslated: "traducidos",
  statPending: "por traducir",
  statFailed: "con error",
  retryFailed: "Reintentar los errores",
  start: "Iniciar la traducción",
  stop: "Detener",
  stopping: "Deteniendo tras el lote actual…",
  preparing: "Preparando…",
  progress: (done, total) => `${number(done)} de ${forms(total, "texto", "textos")}`,
  progressFailed: (count) => forms(count, "error", "errores"),
  slowDown: (seconds) => `el motor pide ir más despacio, pausa de ${seconds} s`,
  nothingToTranslate: "Nada que traducir: todos los textos tienen traducción.",
  nothingNewRetry: (count) =>
    `Nada nuevo que traducir, ${forms(count, "texto", "textos")} con error: marca «Reintentar los errores» para volver a intentarlo.`,
  stopped: (count) =>
    `Detenido: ${forms(count, "texto traducido", "textos traducidos")}, todo está guardado. Vuelve a iniciar para continuar.`,
  done: (count, extra) => `Terminado: ${forms(count, "texto traducido", "textos traducidos")}${extra}.`,
  reused: (count) => ` (${number(count)} reutilizados de un texto casi idéntico)`,
  doneFailed: (count) => ` ${forms(count, "error", "errores")}: corrígelos en la revisión o vuelve a intentarlo.`,
  continueToReview: "Continuar a la revisión",
  duration: (ms) => {
    const { minutes, hours, rest } = splitDuration(ms);
    if (minutes < 1) return "queda menos de un minuto";
    if (minutes < 60) return `quedan unos ${minutes} min`;
    return rest === "00" ? `quedan unas ${hours} h` : `quedan unas ${hours} h ${rest}`;
  },

  builtFiles: "Archivos traducidos",
  buildHintTranslate: "Escribe la versión traducida de cada archivo, en el lugar previsto del proyecto.",
  buildHintReview: "Las traducciones aprobadas aquí sustituyen a las del motor.",
  build: "Escribir los archivos traducidos",
  force: "Sustituir incluso un archivo que quedaría mucho más pequeño",
  noSourceFile: "No se encontró ningún archivo de origen.",
  builtSummary: (written, unchanged) =>
    `${forms(written, "archivo escrito", "archivos escritos")}, ${number(unchanged)} ya al día.`,
  builtFile: (translated, total) => `${number(translated)} de ${number(total)} traducidos`,
  unchanged: "sin cambios",

  reviewTitle: "Revisión",
  search: "Buscar",
  searchPlaceholder: "Texto o traducción",
  filterAll: "Todos",
  filterFailed: "Errores",
  filterMachine: "Por revisar",
  filterReviewed: "Revisados",
  filterPending: "Por traducir",
  stateFailed: "Error",
  stateMachine: "Motor",
  stateReviewed: "Revisado",
  statePending: "Por traducir",
  approve: "Aprobar",
  approved: "Aprobado",
  rejected: (reason) => `Rechazado: ${reason}`,
  translationOf: (source) => `Traducción de «${source}»`,
  noText: "No hay textos aquí.",
  shownOf: (shown, total) =>
    `${number(shown)} textos mostrados de ${number(total)}: afina la búsqueda para encontrar los demás.`,

  // History
  stepHistory: "Historial",
  historyTitle: "Ya traducido",
  historyIntro:
    "Todo lo traducido en este ordenador, con la aplicación o la línea de comandos: un proyecto aparece aquí en cuanto se escriben sus archivos traducidos.",
  historyEmpty: "Todavía no hay nada traducido: escribe los archivos traducidos de un proyecto y aparecerá aquí.",
  historyCategories: {
    games: "Juegos",
    apps: "Aplicaciones",
    documents: "Documentos",
    subtitles: "Subtítulos",
  },
  historyCounts: (files, translated, total, complete) =>
    `${forms(files, "archivo", "archivos")} · ` +
    (complete
      ? `${forms(total, "texto", "textos")}, todo traducido`
      : `${number(translated)} de ${forms(total, "texto traducido", "textos traducidos")}`),
  historyWhen: (day) => `escrito el ${day}`,
  historyFiles: "Archivos",
  historyOpen: "Abrir el proyecto",

  technicalDetail: (detail) => `Detalle técnico: ${detail}`,
  errors: {
    "not-found": (p) => `No hay nada en ${p.path}: ¿se movió o se eliminó?`,
    "file-not-supported": (p) => `tradforge no puede traducir ${p.file}: su formato no es compatible.`,
    "config-exists": () => "Esta carpeta ya tiene un tradforge.config.json: ábrela como proyecto.",
    "no-format-chosen": () => "Marca al menos un formato para traducir.",
    "languages-locked": (p) =>
      `Este proyecto ya contiene traducciones (${languageName(p.from ?? "")} → ${languageName(p.to ?? "")}). ` +
      "Para traducirlo a otro idioma, abre una copia del proyecto.",
    busy: () => "Hay una traducción en curso: espera a que termine o detenla.",
    "empty-translation": () => "Una traducción no puede estar vacía.",
    "text-gone": () => "Este texto ya no está en el proyecto: vuelve a abrir la revisión.",
    "config-invalid": () => "La configuración del proyecto (tradforge.config.json) tiene un problema.",
    "file-unreadable": () => "No se pudo leer un archivo del proyecto.",
    "output-refused": () => "Se rechazó la escritura para proteger tus archivos.",
    "engine-unavailable": () => "El motor de traducción no se puede usar en este momento.",
    "memory-unreadable": () => "No se pudo leer la memoria de traducción (.tradforge/memory.json).",
    "history-unreadable": () => "No se pudo leer el historial de traducciones.",
    unexpected: () => "Se produjo un error inesperado.",
  },
};
