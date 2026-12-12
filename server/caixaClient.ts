import { normalizeCaixaOfficialPayload } from '../utils/caixaNormalizer.ts';
import type { LotteryModality, NormalizedLotteryData } from '../types/lottery.ts';

const CLIENT_CACHE_KEY = 'lotostudio_caixa_cache_v1';
const LATEST_TTL_MS = 5 * 60 * 1000;
const SPECIFIC_TTL_MS = 60 * 60 * 1000;
const MIRROR_CAIXA_BASE_URL = 'https://loteriascaixa-api.herokuapp.com/api';

interface ClientCacheEntry {
  data: NormalizedLotteryData;
  cachedAt: string;
  expiresAt: number;
}

export interface ClientCaixaResponse {
  ok: boolean;
  data?: NormalizedLotteryData;
  cached?: boolean;
  fromLocalCache?: boolean;
  cachedAt?: string;
  errorCode?: string;
  message?: string;
  sourceUrl?: string;
}

let backendAvailabilityPromise: Promise<boolean> | null = null;

export async function checkBackendAvailable(): Promise<boolean> {
  if (backendAvailabilityPromise) {
    return backendAvailabilityPromise;
  }

  if (typeof window !== 'undefined' && window.location.hostname.endsWith('.github.io')) {
    backendAvailabilityPromise = Promise.resolve(false);
    return false;
  }

  backendAvailabilityPromise = (async () => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 2500);
    try {
      const res = await fetch('./api/health', {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      });
      if (!res.ok) return false;
      const contentType = res.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) return false;
      const data = (await res.json()) as { ok?: boolean };
      return Boolean(data?.ok);
    } catch {
      return false;
    } finally {
      window.clearTimeout(timer);
    }
  })();

  return backendAvailabilityPromise;
}

function readLocalCache(): Record<string, ClientCacheEntry> {
  try {
    const raw = localStorage.getItem(CLIENT_CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeLocalCacheEntry(key: string, entry: ClientCacheEntry): void {
  try {
    const cache = readLocalCache();
    cache[key] = entry;
    const keys = Object.keys(cache);
    if (keys.length > 25) {
      keys
        .sort((a, b) => cache[a].expiresAt - cache[b].expiresAt)
        .slice(0, keys.length - 25)
        .forEach((k) => {
          delete cache[k];
        });
    }
    localStorage.setItem(CLIENT_CACHE_KEY, JSON.stringify(cache));
  } catch {
    // Ignore storage quota errors
  }
}

export function getCachedLotterySnapshot(
  modalidade: LotteryModality,
  concurso?: string,
): ClientCacheEntry | null {
  const key = `${modalidade}:${concurso?.trim() || 'latest'}`;
  const cache = readLocalCache();
  const entry = cache[key];
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) return null;
  return entry;
}

async function fetchFromPublicCorsMirror(
  modalidade: LotteryModality,
  cleanConcurso: string,
): Promise<ClientCaixaResponse> {
  const targetConcurso = cleanConcurso || 'latest';
  const mirrorUrl = `${MIRROR_CAIXA_BASE_URL}/${encodeURIComponent(modalidade)}/${encodeURIComponent(targetConcurso)}`;
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 10000);

  try {
    const res = await fetch(mirrorUrl, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });

    if (res.status === 404) {
      return {
        ok: false,
        errorCode: 'NOT_FOUND',
        message: cleanConcurso
          ? `Concurso ${cleanConcurso} não encontrado na fonte oficial da CAIXA.`
          : 'Resultado não encontrado na fonte oficial da CAIXA.',
        sourceUrl: mirrorUrl,
      };
    }

    if (!res.ok) {
      return {
        ok: false,
        errorCode: 'UPSTREAM_ERROR',
        message: `Não foi possível consultar a fonte oficial da CAIXA (HTTP ${res.status}). Utilize a Entrada Manual ou cole o JSON oficial.`,
        sourceUrl: mirrorUrl,
      };
    }

    const json = (await res.json()) as unknown;
    const fetchedAt = new Date().toISOString();
    const normalized = normalizeCaixaOfficialPayload(
      json,
      modalidade,
      'official_caixa_api',
      mirrorUrl,
      fetchedAt,
    );

    return {
      ok: true,
      data: normalized,
      cached: false,
      cachedAt: fetchedAt,
      sourceUrl: mirrorUrl,
    };
  } catch {
    return {
      ok: false,
      errorCode: 'NETWORK_ERROR',
      message:
        'Não foi possível conectar à consulta automática no modo estático. Você pode importar o JSON oficial da CAIXA ou preencher em Entrada Manual.',
      sourceUrl: mirrorUrl,
    };
  } finally {
    window.clearTimeout(timer);
  }
}

const GUIDI_CAIXA_BASE_URL = 'https://api.guidi.dev.br/loteria';
const CAIXA_DIRECT_BASE_URL = 'https://servicebus2.caixa.gov.br/portaldeloterias/api';

async function fetchDirectJsonFromBrowser(
  url: string,
  modalidade: LotteryModality,
): Promise<ClientCaixaResponse | null> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 7000);
  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) return null;
    const json = (await res.json()) as unknown;
    const fetchedAt = new Date().toISOString();
    const normalized = normalizeCaixaOfficialPayload(
      json,
      modalidade,
      'official_caixa_api',
      url,
      fetchedAt,
    );
    return {
      ok: true,
      data: normalized,
      cached: false,
      cachedAt: fetchedAt,
      sourceUrl: url,
    };
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

async function fetchFromBrowserFallbacks(
  modalidade: LotteryModality,
  cleanConcurso: string,
): Promise<ClientCaixaResponse | null> {
  const urls = [
    `${GUIDI_CAIXA_BASE_URL}/${encodeURIComponent(modalidade)}/${encodeURIComponent(cleanConcurso || 'ultimo')}`,
    cleanConcurso
      ? `${CAIXA_DIRECT_BASE_URL}/${encodeURIComponent(modalidade)}/${encodeURIComponent(cleanConcurso)}`
      : `${CAIXA_DIRECT_BASE_URL}/${encodeURIComponent(modalidade)}`,
  ];

  for (const url of urls) {
    const res = await fetchDirectJsonFromBrowser(url, modalidade);
    if (res?.ok && res.data) {
      return res;
    }
  }
  return null;
}

export async function fetchLotteryFromCaixa(
  modalidade: LotteryModality,
  concurso?: string,
  forceRefresh = false,
  authToken?: string | null,
): Promise<ClientCaixaResponse> {
  const cleanConcurso = concurso?.trim() || '';
  const cacheKey = `${modalidade}:${cleanConcurso || 'latest'}`;

  if (!forceRefresh) {
    const localHit = getCachedLotterySnapshot(modalidade, cleanConcurso);
    if (localHit) {
      return {
        ok: true,
        data: localHit.data,
        cached: true,
        fromLocalCache: true,
        cachedAt: localHit.cachedAt,
      };
    }
  }

  let serverFailure: ClientCaixaResponse | null = null;
  const hasBackend = await checkBackendAvailable();
  if (hasBackend) {
    const endpoint = cleanConcurso
      ? `./api/loterias/${encodeURIComponent(modalidade)}/${encodeURIComponent(cleanConcurso)}`
      : `./api/loterias/${encodeURIComponent(modalidade)}`;
    const url = forceRefresh ? `${endpoint}?refresh=1` : endpoint;

    try {
      const headers: Record<string, string> = { Accept: 'application/json' };
      if (authToken) {
        headers.Authorization = `Bearer ${authToken}`;
      }
      const response = await fetch(url, {
        method: 'GET',
        headers,
      });

      if (response.status === 401) {
        return {
          ok: false,
          errorCode: 'UNAUTHORIZED',
          message: 'Sessão expirada. Entre novamente com sua senha.',
        };
      }

      const rawText = await response.text();
      let payload: ClientCaixaResponse | null = null;
      try {
        payload = JSON.parse(rawText) as ClientCaixaResponse;
      } catch {
        payload = null;
      }

      if (response.ok && payload?.ok && payload.data) {
        const ttl = cleanConcurso ? SPECIFIC_TTL_MS : LATEST_TTL_MS;
        const cachedAt = payload.cachedAt ?? new Date().toISOString();
        writeLocalCacheEntry(cacheKey, {
          data: payload.data,
          cachedAt,
          expiresAt: Date.now() + ttl,
        });
        return payload;
      }

      if (payload && !payload.ok) {
        serverFailure = payload;
        if (payload.errorCode === 'NOT_FOUND') {
          return {
            ok: false,
            errorCode: 'NOT_FOUND',
            message: payload.message ?? 'Concurso não encontrado na fonte oficial da CAIXA.',
            sourceUrl: payload.sourceUrl,
          };
        }
      }
    } catch {
      // Fall through to browser fallbacks
    }
  }

  const directBrowserResult = await fetchFromBrowserFallbacks(modalidade, cleanConcurso);
  if (directBrowserResult?.ok && directBrowserResult.data) {
    const ttl = cleanConcurso ? SPECIFIC_TTL_MS : LATEST_TTL_MS;
    const cachedAt = directBrowserResult.cachedAt ?? new Date().toISOString();
    writeLocalCacheEntry(cacheKey, {
      data: directBrowserResult.data,
      cachedAt,
      expiresAt: Date.now() + ttl,
    });
    return directBrowserResult;
  }

  if (serverFailure && serverFailure.errorCode === 'WAF_BLOCKED') {
    return serverFailure;
  }

  const mirrorResult = await fetchFromPublicCorsMirror(modalidade, cleanConcurso);
  if (mirrorResult.ok && mirrorResult.data) {
    const ttl = cleanConcurso ? SPECIFIC_TTL_MS : LATEST_TTL_MS;
    const cachedAt = mirrorResult.cachedAt ?? new Date().toISOString();
    writeLocalCacheEntry(cacheKey, {
      data: mirrorResult.data,
      cachedAt,
      expiresAt: Date.now() + ttl,
    });
    return mirrorResult;
  }

  const cache = readLocalCache();
  const stale = cache[cacheKey];
  if (stale) {
    return {
      ok: true,
      data: stale.data,
      cached: true,
      fromLocalCache: true,
      cachedAt: stale.cachedAt,
      message: 'Exibindo última consulta oficial salva em cache local.',
    };
  }

  return serverFailure ?? mirrorResult;
}

export function parseOfficialCaixaJson(
  rawText: string,
  modalidade: LotteryModality,
): NormalizedLotteryData {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('O texto colado não é um JSON válido.');
  }

  return normalizeCaixaOfficialPayload(
    parsed,
    modalidade,
    'official_caixa_json',
    `https://servicebus2.caixa.gov.br/portaldeloterias/api/${modalidade}`,
    new Date().toISOString(),
  );
}
