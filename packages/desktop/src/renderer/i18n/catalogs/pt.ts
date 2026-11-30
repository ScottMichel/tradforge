import { forms, languageName, number, splitDuration } from "../format.js";
import type { Messages } from "./en.js";

export const pt: Messages = {
  steps: "Etapas",
  stepProject: "Projeto",
  stepSettings: "Configurações",
  stepTranslate: "Tradução",
  stepReview: "Revisão",
  stepOf: (step) => `Etapa ${step} de 4`,
  interfaceLanguage: "Idioma da interface",
  noProject: "Nenhum projeto aberto",
  menuReady: (engine, model) => `${engine} pronto · ${model}`,
  menuDown: (engine, model) => `${engine} não responde · ${model}`,
  menuKey: (engine, model) => `${engine} chave encontrada · ${model}`,
  menuNoKey: (engine, model) => `${engine} sem chave · ${model}`,

  projectTitle: "O que você quer traduzir?",
  dropTitle: "Solte uma pasta ou um arquivo aqui",
  dropHint: "Mod de jogo, aplicativo, legendas ou documentos: os formatos são reconhecidos sozinhos.",
  textLanguage: "Idioma dos textos",
  translateInto: "Traduzir para",
  openFolder: "Abrir uma pasta",
  openFile: "Abrir um arquivo",
  chooseFolderTitle: "Escolha uma pasta para traduzir",
  chooseFileTitle: "Escolha um arquivo para traduzir",
  recentProjects: "Projetos recentes",
  formatCount: (count) => forms(count, "formato", "formatos"),
  noFormatFound: "Nenhum arquivo para traduzir foi encontrado",
  projectBadge: (translated, total) =>
    `Projeto tradforge · ${number(translated)} de ${forms(total, "texto traduzido", "textos traduzidos")}`,
  newProjectBadge: "Novo projeto: escolha os formatos a traduzir",
  fileOnly: (file) => `Arquivo: ${file}`,
  columnTranslate: "Traduzir",
  columnFormat: "Formato",
  columnFiles: "Arquivos",
  columnOutput: "Será gravado em",
  translateFormat: (format) => `Traduzir ${format}`,
  skipped: (count, list) => `${forms(count, "arquivo deixado", "arquivos deixados")} de lado: ${list}`,
  showAll: "Mostrar tudo",
  continueToSettings: "Continuar para as configurações",
  createAndContinue: "Criar o projeto e continuar",
  needsProject: "Abra um projeto primeiro.",
  chooseProject: "Escolher uma pasta ou um arquivo",
  xcodeCatalog: "Catálogo do Xcode",
  srtSubtitles: "Legendas SRT",
  vttSubtitles: "Legendas WebVTT",

  settingsTitle: "Configurações",
  languages: "Idiomas",
  engineLegend: "Mecanismo de tradução",
  engineLabel: "Mecanismo",
  ollamaOption: "Ollama (local, gratuito)",
  openAiCompatible: "API compatível com OpenAI",
  model: "Modelo",
  ollamaAddress: "Endereço do Ollama",
  apiAddress: "Endereço da API",
  instructionsLegend: "Instruções para o modelo",
  instructionsLabel: "Tom, público, convenções…",
  saved: "Configurações salvas.",
  save: "Salvar",
  continueToTranslation: "Continuar para a tradução",
  ollamaDown: (host) => `O Ollama não responde em ${host}. Inicie o Ollama (https://ollama.com) e volte aqui.`,
  ollamaError: (host, status) => `O Ollama em ${host} respondeu com um erro (${status}).`,
  ollamaReady: (model) => `O Ollama está pronto, e ${model} está instalado.`,
  ollamaMissingModel: (model) =>
    `O Ollama está pronto, mas ${model} não está instalado: execute "ollama pull ${model}" ou escolha um modelo instalado.`,
  apiKeyFound: (variable) => `Chave de API encontrada na variável ${variable}.`,
  apiKeyMissing: (variable) =>
    `Nenhuma chave de API: crie a variável de ambiente ${variable} com a sua chave e reinicie o aplicativo. ` +
    "A chave nunca é gravada no projeto.",

  translateTitle: "Tradução",
  engineLine: (engine, model) => `Mecanismo: ${engine} · ${model}`,
  statTotal: "textos no projeto",
  statTranslated: "traduzidos",
  statPending: "a traduzir",
  statFailed: "com falha",
  retryFailed: "Tentar de novo as falhas",
  start: "Iniciar a tradução",
  stop: "Parar",
  stopping: "Parando após o lote atual…",
  preparing: "Preparando…",
  progress: (done, total) => `${number(done)} de ${forms(total, "texto", "textos")}`,
  progressFailed: (count) => forms(count, "falha", "falhas"),
  slowDown: (seconds) => `o mecanismo pede para ir mais devagar, pausa de ${seconds} s`,
  nothingToTranslate: "Nada a traduzir: todos os textos têm tradução.",
  nothingNewRetry: (count) =>
    `Nada novo a traduzir, ${forms(count, "texto", "textos")} com falha: marque "Tentar de novo as falhas" para recomeçar.`,
  stopped: (count) =>
    `Parado: ${forms(count, "texto traduzido", "textos traduzidos")}, tudo está salvo. Inicie de novo para continuar.`,
  done: (count, extra) => `Concluído: ${forms(count, "texto traduzido", "textos traduzidos")}${extra}.`,
  reused: (count) => ` (${number(count)} reaproveitados de um texto quase idêntico)`,
  doneFailed: (count) => ` ${forms(count, "falha", "falhas")}: corrija na revisão ou tente de novo.`,
  continueToReview: "Continuar para a revisão",
  duration: (ms) => {
    const { minutes, hours, rest } = splitDuration(ms);
    if (minutes < 1) return "falta menos de um minuto";
    if (minutes < 60) return `faltam cerca de ${minutes} min`;
    return rest === "00" ? `faltam cerca de ${hours} h` : `faltam cerca de ${hours} h ${rest}`;
  },

  builtFiles: "Arquivos traduzidos",
  buildHintTranslate: "Grava a versão traduzida de cada arquivo, no lugar previsto do projeto.",
  buildHintReview: "As traduções aprovadas aqui substituem as do mecanismo.",
  build: "Gravar os arquivos traduzidos",
  force: "Substituir até um arquivo que ficaria muito menor",
  noSourceFile: "Nenhum arquivo de origem encontrado.",
  builtSummary: (written, unchanged) =>
    `${forms(written, "arquivo gravado", "arquivos gravados")}, ${number(unchanged)} já atualizados.`,
  builtFile: (translated, total) => `${number(translated)} de ${number(total)} traduzidos`,
  unchanged: "sem alteração",

  reviewTitle: "Revisão",
  search: "Pesquisar",
  searchPlaceholder: "Texto ou tradução",
  filterAll: "Todos",
  filterFailed: "Falhas",
  filterMachine: "A verificar",
  filterReviewed: "Revisados",
  filterPending: "A traduzir",
  stateFailed: "Falha",
  stateMachine: "Mecanismo",
  stateReviewed: "Revisado",
  statePending: "A traduzir",
  approve: "Aprovar",
  approved: "Aprovado",
  rejected: (reason) => `Recusado: ${reason}`,
  translationOf: (source) => `Tradução de "${source}"`,
  noText: "Nenhum texto aqui.",
  shownOf: (shown, total) =>
    `${number(shown)} textos exibidos de ${number(total)}: refine a pesquisa para encontrar os outros.`,

  // History
  stepHistory: "Histórico",
  historyTitle: "Já traduzido",
  historyIntro:
    "Tudo o que foi traduzido neste computador, com o aplicativo ou a linha de comando: um projeto aparece aqui assim que seus arquivos traduzidos são gravados.",
  historyEmpty: "Nada traduzido ainda: grave os arquivos traduzidos de um projeto e ele aparecerá aqui.",
  historyCategories: {
    games: "Jogos",
    apps: "Aplicativos",
    documents: "Documentos",
    subtitles: "Legendas",
  },
  historyCounts: (files, translated, total, complete) =>
    `${forms(files, "arquivo", "arquivos")} · ` +
    (complete
      ? `${forms(total, "texto", "textos")}, tudo traduzido`
      : `${number(translated)} de ${forms(total, "texto traduzido", "textos traduzidos")}`),
  historyWhen: (day) => `gravado em ${day}`,
  historyFiles: "Arquivos",
  historyOpen: "Abrir o projeto",

  technicalDetail: (detail) => `Detalhe técnico: ${detail}`,
  errors: {
    "not-found": (p) => `Não há nada em ${p.path}: foi movido ou excluído?`,
    "file-not-supported": (p) => `O tradforge não consegue traduzir ${p.file}: o formato não é suportado.`,
    "config-exists": () => "Esta pasta já tem um tradforge.config.json: abra-a como projeto.",
    "no-format-chosen": () => "Marque pelo menos um formato para traduzir.",
    "languages-locked": (p) =>
      `Este projeto já contém traduções (${languageName(p.from ?? "")} → ${languageName(p.to ?? "")}). ` +
      "Para traduzi-lo para outro idioma, abra uma cópia do projeto.",
    busy: () => "Uma tradução está em andamento: espere terminar ou pare-a.",
    "empty-translation": () => "Uma tradução não pode ficar vazia.",
    "text-gone": () => "Este texto não está mais no projeto: abra a revisão de novo.",
    "config-invalid": () => "A configuração do projeto (tradforge.config.json) tem um problema.",
    "file-unreadable": () => "Não foi possível ler um arquivo do projeto.",
    "output-refused": () => "A gravação foi recusada para proteger os seus arquivos.",
    "engine-unavailable": () => "O mecanismo de tradução não pode ser usado agora.",
    "memory-unreadable": () => "Não foi possível ler a memória de tradução (.tradforge/memory.json).",
    "history-unreadable": () => "Não foi possível ler o histórico de traduções.",
    unexpected: () => "Ocorreu um erro inesperado.",
  },
};
