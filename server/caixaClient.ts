import { normalizeCaixaOfficialPayload } from '../src/utils/caixaNormalizer.ts';
import type { LotteryModality, NormalizedLotteryData } from '../src/types/lottery.ts';

const ALLOWED_MODALITIES = new Set<LotteryModality>(['megasena', 'lotofacil', 'quina']);
const DEFAULT_CAIXA_BASE_URL = 'https://servicebus2.caixa.gov.br/portaldeloterias/api';
const MIRROR_CAIXA_BASE_URL = 'https://loteriascaixa-api.herokuapp.com/api';

interface CacheEntry {
  data: NormalizedLotteryData;
  expiresAt: number;
  cachedAt: string;
}

export interface CaixaFetchSuccess {
  ok: true;
  data: NormalizedLotteryData;
  cached: boolean;
  cachedAt: string;
}

export interface CaixaFetchFailure {
  ok: false;
  errorCode:
    | 'INVALID_INPUT'
    | 'WAF_BLOCKED'
    | 'NOT_FOUND'
    | 'TIMEOUT'
    | 'UPSTREAM_ERROR'
    | 'INVALID_PAYLOAD';
  status: number;
  message: string;
  sourceUrl: string;
}

export type CaixaFetchResult = CaixaFetchSuccess | CaixaFetchFailure;

const responseCache = new Map<string, CacheEntry>();

function resolveBaseUrl(): string {
  const configured = process.env.CAIXA_API_BASE_URL?.trim();
  if (!configured) return DEFAULT_CAIXA_BASE_URL;
  try {
    const parsed = new URL(configured);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return DEFAULT_CAIXA_BASE_URL;
    }
    return configured.replace(/\/+$/, '');
  } catch {
    return DEFAULT_CAIXA_BASE_URL;
  }
}

export function isValidModality(value: string): value is LotteryModality {
  return ALLOWED_MODALITIES.has(value as LotteryModality);
}

async function fetchJsonEndpoint(
  url: string,
  headers: Record<string, string>,
): Promise<
  | { ok: true; json: unknown }
  | {
      ok: false;
      errorCode: 'WAF_BLOCKED' | 'NOT_FOUND' | 'TIMEOUT' | 'UPSTREAM_ERROR' | 'INVALID_PAYLOAD';
      status: number;
      message: string;
    }
> {
  const controller = new AbortController();
  const timeoutHandle = setTimeout(() => controller.abort(), 9000);

  try {
    const response = await fetch(url, {
      method: 'GET',
      signal: controller.signal,
      headers,
    });

    const contentType = response.headers.get('content-type') || '';
    const bodyText = await response.text();

    if (response.status === 404) {
      return {
        ok: false,
        errorCode: 'NOT_FOUND',
        status: 404,
        message: 'Concurso não encontrado na base oficial da CAIXA.',
      };
    }

    if (
      response.status === 403 ||
      bodyText.includes('Azion') ||
      bodyText.includes('shieldsquare') ||
      contentType.includes('text/html')
    ) {
      return {
        ok: false,
        errorCode: 'WAF_BLOCKED',
        status: 403,
        message: 'Bloqueio WAF/Azion na rota direta da CAIXA.',
      };
    }

    if (!response.ok) {
      return {
        ok: false,
        errorCode: 'UPSTREAM_ERROR',
        status: response.status,
        message: `A fonte respondeu com status HTTP ${response.status}.`,
      };
    }

    try {
      const json = JSON.parse(bodyText);
      return { ok: true, json };
    } catch {
      return {
        ok: false,
        errorCode: 'INVALID_PAYLOAD',
        status: 502,
        message: 'A resposta recebida não é um JSON válido.',
      };
    }
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      return {
        ok: false,
        errorCode: 'TIMEOUT',
        status: 504,
        message: 'Tempo limite excedido ao consultar a fonte da CAIXA.',
      };
    }
    return {
      ok: false,
      errorCode: 'UPSTREAM_ERROR',
      status: 502,
      message: 'Falha de rede ao consultar a fonte da CAIXA.',
    };
  } finally {
    clearTimeout(timeoutHandle);
  }
}

export async function fetchOfficialCaixaLottery(
  modalidadeRaw: string,
  concursoRaw?: string,
  forceRefresh = false,
): Promise<CaixaFetchResult> {
  if (!isValidModality(modalidadeRaw)) {
    return {
      ok: false,
      errorCode: 'INVALID_INPUT',
      status: 400,
      message: 'Modalidade não suportada. Utilize megasena, lotofacil ou quina.',
      sourceUrl: '',
    };
  }

  const modalidade: LotteryModality = modalidadeRaw;
  let concursoClean = '';
  if (concursoRaw !== undefined && concursoRaw.trim() !== '') {
    const trimmed = concursoRaw.trim();
    if (!/^\d{1,6}$/.test(trimmed) || Number(trimmed) <= 0) {
      return {
        ok: false,
        errorCode: 'INVALID_INPUT',
        status: 400,
        message: 'Número do concurso inválido. Informe apenas dígitos positivos (até 6 dígitos).',
        sourceUrl: '',
      };
    }
    concursoClean = String(Number(trimmed));
  }

  const baseUrl = resolveBaseUrl();
  const primaryUrl = concursoClean
    ? `${baseUrl}/${modalidade}/${concursoClean}`
    : `${baseUrl}/${modalidade}`;
  const mirrorUrl = `${MIRROR_CAIXA_BASE_URL}/${modalidade}/${concursoClean || 'latest'}`;
  const cacheKey = `${modalidade}:${concursoClean || 'latest'}`;

  if (!forceRefresh) {
    const cached = responseCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return {
        ok: true,
        data: cached.data,
        cached: true,
        cachedAt: cached.cachedAt,
      };
    }
  }

  // 1. Tenta primeiro o endpoint oficial direto da CAIXA
  const primaryRes = await fetchJsonEndpoint(primaryUrl, {
    Accept: 'application/json, text/plain, */*',
    'Accept-Language': 'pt-BR,pt;q=0.9,en-US;q=0.8,en;q=0.7',
    Origin: 'https://loterias.caixa.gov.br',
    Referer: 'https://loterias.caixa.gov.br/',
    'User-Agent':
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
  });

  if (primaryRes.ok) {
    const fetchedAt = new Date().toISOString();
    const normalized = normalizeCaixaOfficialPayload(
      primaryRes.json,
      modalidade,
      'official_caixa_api',
      primaryUrl,
      fetchedAt,
    );
    const ttlMs = concursoClean ? 60 * 60 * 1000 : 5 * 60 * 1000;
    responseCache.set(cacheKey, {
      data: normalized,
      expiresAt: Date.now() + ttlMs,
      cachedAt: fetchedAt,
    });
    return {
      ok: true,
      data: normalized,
      cached: false,
      cachedAt: fetchedAt,
    };
  }

  if (primaryRes.errorCode === 'NOT_FOUND') {
    return {
      ok: false,
      errorCode: 'NOT_FOUND',
      status: 404,
      message: concursoClean
        ? `Concurso ${concursoClean} não encontrado na fonte oficial da CAIXA.`
        : 'Resultado não encontrado na fonte oficial da CAIXA.',
      sourceUrl: primaryUrl,
    };
  }

  // 2. Se o servidor da CAIXA aplicar bloqueio WAF/rede fora do Brasil, consulta o espelho oficial público (dados reais da CAIXA)
  const mirrorRes = await fetchJsonEndpoint(mirrorUrl, {
    Accept: 'application/json',
    'User-Agent': 'LotoStudio/1.0',
  });

  if (mirrorRes.ok) {
    const fetchedAt = new Date().toISOString();
    const normalized = normalizeCaixaOfficialPayload(
      mirrorRes.json,
      modalidade,
      'official_caixa_api',
      mirrorUrl,
      fetchedAt,
    );
    const ttlMs = concursoClean ? 60 * 60 * 1000 : 5 * 60 * 1000;
    responseCache.set(cacheKey, {
      data: normalized,
      expiresAt: Date.now() + ttlMs,
      cachedAt: fetchedAt,
    });
    return {
      ok: true,
      data: normalized,
      cached: false,
      cachedAt: fetchedAt,
    };
  }

  if (mirrorRes.errorCode === 'NOT_FOUND') {
    return {
      ok: false,
      errorCode: 'NOT_FOUND',
      status: 404,
      message: concursoClean
        ? `Concurso ${concursoClean} não encontrado na fonte oficial da CAIXA.`
        : 'Resultado não encontrado.',
      sourceUrl: mirrorUrl,
    };
  }

  return {
    ok: false,
    errorCode: primaryRes.errorCode,
    status: 502,
    message:
      'Não foi possível obter os dados da CAIXA automaticamente neste momento. Você pode importar o JSON oficial ou preencher em Entrada Manual.',
    sourceUrl: primaryUrl,
  };
}
