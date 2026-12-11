import {
  LOTTERY_RULES,
  type DataSourceKind,
  type LotteryModality,
  type NormalizedLotteryData,
  type PrizeStatus,
  type PrizeTier,
} from '../types/lottery.ts';

function toFiniteNumberOrNull(val: unknown): number | null {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string' && val.trim() !== '') {
    const parsed = Number(val);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function toStringOrEmpty(val: unknown): string {
  return typeof val === 'string' ? val.trim() : '';
}

export function formatBRL(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return 'Não informado';
  }
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

export function parseBRLInput(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const cleaned = trimmed.replace(/[R$\s.]/g, '').replace(',', '.');
  const num = Number(cleaned);
  return Number.isFinite(num) && num >= 0 ? num : null;
}

/**
 * Normalizes an official CAIXA Lotteries API JSON payload (both direct servicebus2.caixa.gov.br
 * and mirrored CAIXA schema) without inventing or completing missing fields.
 */
export function normalizeCaixaOfficialPayload(
  raw: unknown,
  modalidade: LotteryModality,
  source: Exclude<DataSourceKind, 'manual'>,
  sourceUrl: string | null = null,
  fetchedAt: string | null = null,
): NormalizedLotteryData {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('Resposta JSON da CAIXA em formato inválido.');
  }

  const obj = raw as Record<string, unknown>;
  const rules = LOTTERY_RULES[modalidade];
  const missingFields: string[] = [];

  const numeroNum = toFiniteNumberOrNull(obj.numero ?? obj.concurso);
  const numeroConcurso =
    numeroNum !== null && numeroNum > 0 ? String(Math.trunc(numeroNum)) : '';
  if (!numeroConcurso) missingFields.push('Número do concurso');

  const dataSorteio = toStringOrEmpty(obj.dataApuracao ?? obj.data);
  if (!dataSorteio) missingFields.push('Data do sorteio');

  const rawDezenas = Array.isArray(obj.listaDezenas)
    ? obj.listaDezenas
    : Array.isArray(obj.dezenas)
      ? obj.dezenas
      : Array.isArray(obj.dezenasSorteadasOrdemSorteio)
        ? obj.dezenasSorteadasOrdemSorteio
        : Array.isArray(obj.dezenasOrdemSorteio)
          ? obj.dezenasOrdemSorteio
          : null;

  const dezenas: string[] = rawDezenas
    ? rawDezenas
        .map((d) => String(d).replace(/\D/g, ''))
        .filter((d) => d.length > 0)
        .map((d) => d.padStart(2, '0'))
    : [];

  if (dezenas.length === 0) missingFields.push('Dezenas sorteadas');

  let situacaoPremio: PrizeStatus = 'nao_informado';
  const rawAccumulated =
    typeof obj.acumulado === 'boolean'
      ? obj.acumulado
      : typeof obj.acumulou === 'boolean'
        ? obj.acumulou
        : null;

  if (rawAccumulated !== null) {
    situacaoPremio = rawAccumulated ? 'acumulado' : 'premiado';
  } else {
    missingFields.push('Situação do prêmio (acumulado)');
  }

  const rawRateio = Array.isArray(obj.listaRateioPremio)
    ? obj.listaRateioPremio
    : Array.isArray(obj.premiacoes)
      ? obj.premiacoes
      : null;

  const faixasPremiacao: PrizeTier[] = [];
  if (rawRateio && rawRateio.length > 0) {
    for (const item of rawRateio) {
      if (item && typeof item === 'object') {
        const tierObj = item as Record<string, unknown>;
        const faixa = toFiniteNumberOrNull(tierObj.faixa) ?? faixasPremiacao.length + 1;
        const descricaoFaixa =
          toStringOrEmpty(tierObj.descricaoFaixa ?? tierObj.descricao) || `Faixa ${faixa}`;
        const numeroDeGanhadores = toFiniteNumberOrNull(
          tierObj.numeroDeGanhadores ?? tierObj.ganhadores,
        );
        const valorPremio = toFiniteNumberOrNull(tierObj.valorPremio);
        faixasPremiacao.push({
          faixa,
          descricaoFaixa,
          numeroDeGanhadores,
          valorPremio,
        });
      }
    }
  } else {
    missingFields.push('Rateio por faixa (ganhadores e premiações)');
  }

  const estimativaProximoConcurso = toFiniteNumberOrNull(obj.valorEstimadoProximoConcurso);
  if (estimativaProximoConcurso === null) {
    missingFields.push('Estimativa do próximo concurso');
  }

  const mainTier = faixasPremiacao[0];
  let premioPrincipalDia: number | null = null;
  if (
    situacaoPremio === 'premiado' &&
    mainTier &&
    mainTier.valorPremio !== null &&
    mainTier.valorPremio > 0
  ) {
    premioPrincipalDia = mainTier.valorPremio;
  } else {
    const accVal = toFiniteNumberOrNull(obj.valorAcumuladoProximoConcurso);
    if (accVal !== null && accVal > 0) {
      premioPrincipalDia = accVal;
    }
  }

  const tipoJogoApi = toStringOrEmpty(obj.tipoJogo ?? obj.loteria) || null;
  const dataProximoConcurso = toStringOrEmpty(obj.dataProximoConcurso) || null;
  const localDirect = toStringOrEmpty(obj.local);
  const localRaw =
    localDirect ||
    [toStringOrEmpty(obj.localSorteio), toStringOrEmpty(obj.nomeMunicipioUFSorteio)]
      .filter(Boolean)
      .join(' - ');

  return {
    modalidade,
    nome: rules.nome,
    tipoJogoApi,
    numeroConcurso,
    dataSorteio,
    dezenas,
    situacaoPremio,
    faixasPremiacao,
    estimativaProximoConcurso,
    estimativaTexto: 'Estimativa Próximo Concurso:',
    premioPrincipalDia,
    dataProximoConcurso,
    localSorteio: localRaw || null,
    source,
    fetchedAt: fetchedAt ?? new Date().toISOString(),
    sourceUrl,
    missingFields,
  };
}
