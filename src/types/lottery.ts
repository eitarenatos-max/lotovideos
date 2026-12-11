export type LotteryModality = 'megasena' | 'lotofacil' | 'quina';

export type DataSourceKind = 'official_caixa_api' | 'official_caixa_json' | 'manual';

export type PrizeStatus = 'acumulado' | 'premiado' | 'nao_informado';

export interface PrizeTier {
  faixa: number;
  descricaoFaixa: string;
  numeroDeGanhadores: number | null;
  valorPremio: number | null;
}

export interface LotteryTheme {
  bgTop: string;
  bgMid: string;
  bgBottom: string;
  glow: string;
  ballText: string;
  totalBadgeBg: string;
  totalValueColor: string;
  accentHex: string;
}

export interface LotteryRules {
  id: LotteryModality;
  nome: string;
  apiSlug: LotteryModality;
  expectedTipoJogo: string;
  dezenasCount: number;
  minNumber: number;
  maxNumber: number;
  defaultDurationSec: number;
  mainTierDescription: string;
  theme: LotteryTheme;
}

export interface NormalizedLotteryData {
  modalidade: LotteryModality;
  nome: string;
  tipoJogoApi: string | null;
  numeroConcurso: string;
  dataSorteio: string;
  dezenas: string[];
  situacaoPremio: PrizeStatus;
  faixasPremiacao: PrizeTier[];
  estimativaProximoConcurso: number | null;
  estimativaTexto: string;
  premioPrincipalDia: number | null;
  dataProximoConcurso: string | null;
  localSorteio: string | null;
  source: DataSourceKind;
  fetchedAt: string | null;
  sourceUrl: string | null;
  missingFields: string[];
}

export interface ValidationCheckItem {
  id:
    | 'modalidade'
    | 'concurso'
    | 'data'
    | 'quantidade_dezenas'
    | 'intervalo_dezenas'
    | 'premiacoes';
  label: string;
  status: 'ok' | 'error' | 'warning';
  message: string;
}

export interface ValidationResult {
  isValid: boolean;
  checks: ValidationCheckItem[];
  errors: string[];
  warnings: string[];
}

export type ScriptTone = 'informativo' | 'direto' | 'detalhado';

export interface ScriptScene {
  id: string;
  title: string;
  timeRange: string;
  text: string;
}

export interface NarrationScript {
  tone: ScriptTone;
  scenes: ScriptScene[];
  fullText: string;
}

export const LOTTERY_RULES: Record<LotteryModality, LotteryRules> = {
  megasena: {
    id: 'megasena',
    nome: 'Mega-Sena',
    apiSlug: 'megasena',
    expectedTipoJogo: 'MEGA_SENA',
    dezenasCount: 6,
    minNumber: 1,
    maxNumber: 60,
    defaultDurationSec: 15,
    mainTierDescription: '6 acertos',
    theme: {
      bgTop: '#063723',
      bgMid: '#0c5c3b',
      bgBottom: '#042416',
      glow: 'rgba(52, 211, 153, 0.28)',
      ballText: '#064e3b',
      totalBadgeBg: 'rgba(4, 28, 18, 0.62)',
      totalValueColor: '#fef08a',
      accentHex: '#10b981',
    },
  },
  lotofacil: {
    id: 'lotofacil',
    nome: 'Lotofácil',
    apiSlug: 'lotofacil',
    expectedTipoJogo: 'LOTOFACIL',
    dezenasCount: 15,
    minNumber: 1,
    maxNumber: 25,
    defaultDurationSec: 28,
    mainTierDescription: '15 acertos',
    theme: {
      bgTop: '#310b47',
      bgMid: '#4f1670',
      bgBottom: '#230636',
      glow: 'rgba(192, 108, 255, 0.25)',
      ballText: '#3b0d54',
      totalBadgeBg: 'rgba(25, 4, 38, 0.55)',
      totalValueColor: '#fde047',
      accentHex: '#a855f7',
    },
  },
  quina: {
    id: 'quina',
    nome: 'Quina',
    apiSlug: 'quina',
    expectedTipoJogo: 'QUINA',
    dezenasCount: 5,
    minNumber: 1,
    maxNumber: 80,
    defaultDurationSec: 15,
    mainTierDescription: '5 acertos',
    theme: {
      bgTop: '#0f174d',
      bgMid: '#1e2c7a',
      bgBottom: '#090e33',
      glow: 'rgba(96, 165, 250, 0.28)',
      ballText: '#1e1b4b',
      totalBadgeBg: 'rgba(9, 14, 51, 0.62)',
      totalValueColor: '#fef08a',
      accentHex: '#3b82f6',
    },
  },
};

export function createEmptyLotteryData(modalidade: LotteryModality): NormalizedLotteryData {
  const rules = LOTTERY_RULES[modalidade];
  return {
    modalidade,
    nome: rules.nome,
    tipoJogoApi: null,
    numeroConcurso: '',
    dataSorteio: '',
    dezenas: Array.from({ length: rules.dezenasCount }, () => ''),
    situacaoPremio: 'nao_informado',
    faixasPremiacao: [
      {
        faixa: 1,
        descricaoFaixa: rules.mainTierDescription,
        numeroDeGanhadores: null,
        valorPremio: null,
      },
    ],
    estimativaProximoConcurso: null,
    estimativaTexto: 'Estimativa Próximo Concurso:',
    premioPrincipalDia: null,
    dataProximoConcurso: null,
    localSorteio: null,
    source: 'manual',
    fetchedAt: null,
    sourceUrl: null,
    missingFields: [],
  };
}
