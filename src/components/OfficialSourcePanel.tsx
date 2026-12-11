import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowDownUp,
  CheckCircle2,
  ClipboardPaste,
  FileJson,
  Globe,
  RefreshCw,
  Search,
  Shuffle,
  Trash2,
} from 'lucide-react';
import { formatBRL, parseBRLInput } from '../utils/caixaNormalizer.ts';
import {
  LOTTERY_RULES,
  type LotteryModality,
  type NormalizedLotteryData,
  type PrizeStatus,
  type PrizeTier,
} from '../types/lottery.ts';

interface OfficialSourcePanelProps {
  data: NormalizedLotteryData;
  isFetching: boolean;
  fetchError: string | null;
  fetchNotice: string | null;
  onSelectModality: (mod: LotteryModality) => void;
  onFetchCaixa: (concursoQuery: string, forceRefresh?: boolean) => void;
  onImportOfficialJson: (rawJson: string) => void;
  onChangeData: (updater: (prev: NormalizedLotteryData) => NormalizedLotteryData) => void;
  onSwitchToManual: () => void;
  onNotify: (msg: string) => void;
}

export const OfficialSourcePanel: React.FC<OfficialSourcePanelProps> = ({
  data,
  isFetching,
  fetchError,
  fetchNotice,
  onSelectModality,
  onFetchCaixa,
  onImportOfficialJson,
  onChangeData,
  onSwitchToManual,
  onNotify,
}) => {
  const [concursoSearch, setConcursoSearch] = useState('');
  const [quickPaste, setQuickPaste] = useState('');
  const [showJsonModal, setShowJsonModal] = useState(false);
  const [rawJsonInput, setRawJsonInput] = useState('');

  const rules = LOTTERY_RULES[data.modalidade];
  const isOfficial = data.source !== 'manual';

  const handleApplyQuickPaste = () => {
    const matches = quickPaste.match(/\d{1,2}/g);
    if (!matches || matches.length === 0) {
      onNotify('Informe ou cole os números separados por espaço, traço ou vírgula.');
      return;
    }
    const formatted = matches
      .slice(0, rules.dezenasCount)
      .map((n) => n.padStart(2, '0'));
    while (formatted.length < rules.dezenasCount) {
      formatted.push('');
    }
    onChangeData((prev) => ({
      ...prev,
      source: 'manual',
      tipoJogoApi: null,
      dezenas: formatted,
    }));
    onNotify(`${Math.min(matches.length, rules.dezenasCount)} dezena(s) preenchida(s) na grade.`);
  };

  const handleSortBalls = () => {
    onChangeData((prev) => {
      const filled = prev.dezenas.filter((d) => /^\d{1,2}$/.test(d.trim()));
      const emptyCount = prev.dezenas.length - filled.length;
      const sorted = filled
        .map((d) => String(parseInt(d, 10)).padStart(2, '0'))
        .sort((a, b) => Number(a) - Number(b));
      return {
        ...prev,
        dezenas: [...sorted, ...Array.from({ length: emptyCount }, () => '')],
      };
    });
  };

  const handleGenerateManualSample = () => {
    const chosen = new Set<number>();
    while (chosen.size < rules.dezenasCount) {
      chosen.add(Math.floor(Math.random() * (rules.maxNumber - rules.minNumber + 1)) + rules.minNumber);
    }
    const sorted = Array.from(chosen)
      .sort((a, b) => a - b)
      .map((n) => String(n).padStart(2, '0'));
    onChangeData((prev) => ({
      ...prev,
      source: 'manual',
      tipoJogoApi: null,
      dezenas: sorted,
    }));
    onNotify('Grade preenchida para teste em Entrada Manual (não representa resultado oficial).');
  };

  const handleClearManual = () => {
    onChangeData((prev) => ({
      ...prev,
      source: 'manual',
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
      premioPrincipalDia: null,
      fetchedAt: null,
      sourceUrl: null,
      missingFields: [],
    }));
  };

  const handleUpdateTier = (index: number, patch: Partial<PrizeTier>) => {
    onChangeData((prev) => {
      const nextTiers = prev.faixasPremiacao.map((t, i) => (i === index ? { ...t, ...patch } : t));
      return {
        ...prev,
        source: 'manual',
        tipoJogoApi: null,
        faixasPremiacao: nextTiers,
      };
    });
  };

  const handleAddTier = () => {
    onChangeData((prev) => ({
      ...prev,
      source: 'manual',
      tipoJogoApi: null,
      faixasPremiacao: [
        ...prev.faixasPremiacao,
        {
          faixa: prev.faixasPremiacao.length + 1,
          descricaoFaixa: `${prev.faixasPremiacao.length + 1}ª faixa`,
          numeroDeGanhadores: null,
          valorPremio: null,
        },
      ],
    }));
  };

  const handleRemoveTier = (index: number) => {
    if (data.faixasPremiacao.length <= 1) return;
    onChangeData((prev) => ({
      ...prev,
      source: 'manual',
      tipoJogoApi: null,
      faixasPremiacao: prev.faixasPremiacao.filter((_, i) => i !== index),
    }));
  };

  return (
    <div className="space-y-6">
      {/* 1. Escolha da Modalidade */}
      <div>
        <label className="block text-xs font-semibold text-slate-400 mb-2.5">
          Modalidade da loteria
        </label>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          {(['megasena', 'lotofacil', 'quina'] as LotteryModality[]).map((modKey) => {
            const mod = LOTTERY_RULES[modKey];
            const active = data.modalidade === modKey;
            return (
              <button
                key={modKey}
                type="button"
                onClick={() => onSelectModality(modKey)}
                className={`min-h-[56px] px-4 py-3 rounded-xl border text-left transition flex items-center justify-between cursor-pointer ${
                  active
                    ? 'border-amber-400 bg-slate-800 text-white'
                    : 'border-slate-800 bg-slate-900/60 text-slate-300 hover:border-slate-700'
                }`}
              >
                <div>
                  <span className="block text-sm font-bold">{mod.nome}</span>
                  <span className="text-xs text-slate-400 font-mono-num">
                    {mod.dezenasCount} dez · {mod.defaultDurationSec}s
                  </span>
                </div>
                <span
                  className="w-3.5 h-3.5 rounded-full shrink-0 border border-white/40"
                  style={{ backgroundColor: mod.theme.accentHex }}
                />
              </button>
            );
          })}
        </div>
      </div>

      {/* 2. Consulta Oficial Loterias CAIXA */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-white flex items-center gap-2">
              <Globe className="w-4 h-4 text-emerald-400" />
              Consulta Oficial Loterias CAIXA
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Busca diretamente do portal oficial da CAIXA sem inventar campos ausentes.
            </p>
          </div>
          <div className="text-xs text-slate-400 font-mono-num">
            {isOfficial ? (
              <span className="text-emerald-400 font-semibold">
                Fonte: Oficial CAIXA {data.fetchedAt ? `· ${new Date(data.fetchedAt).toLocaleTimeString('pt-BR')}` : ''}
              </span>
            ) : (
              <span className="text-amber-300 font-semibold">Modo: Entrada Manual</span>
            )}
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <input
              type="text"
              inputMode="numeric"
              value={concursoSearch}
              onChange={(e) => setConcursoSearch(e.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder="Nº do concurso (vazio = último sorteio)"
              className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white placeholder-slate-500 font-mono-num focus:outline-none focus:border-amber-400"
            />
          </div>
          <button
            type="button"
            disabled={isFetching}
            onClick={() => onFetchCaixa(concursoSearch, false)}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-sm font-semibold flex items-center justify-center gap-2 transition whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Search className="w-4 h-4" />
            {isFetching ? 'Consultando...' : 'Consultar CAIXA'}
          </button>
          <button
            type="button"
            disabled={isFetching}
            onClick={() => onFetchCaixa(concursoSearch, true)}
            title="Ignorar cache e consultar novamente"
            className="min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-50 border border-slate-700 text-slate-200 text-sm font-medium flex items-center justify-center gap-1.5 transition whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${isFetching ? 'animate-spin' : ''}`} />
            Atualizar
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
          <button
            type="button"
            onClick={() => setShowJsonModal((v) => !v)}
            className="text-sky-400 hover:text-sky-300 font-medium inline-flex items-center gap-1.5 py-1 cursor-pointer"
          >
            <FileJson className="w-3.5 h-3.5" />
            {showJsonModal ? 'Ocultar importação de JSON oficial' : 'Importar JSON oficial da CAIXA'}
          </button>
          {isOfficial && (
            <button
              type="button"
              onClick={onSwitchToManual}
              className="text-slate-400 hover:text-slate-200 font-medium py-1 cursor-pointer"
            >
              Alternar para Entrada Manual
            </button>
          )}
        </div>

        {showJsonModal && (
          <div className="pt-2 border-t border-slate-800 space-y-2.5">
            <p className="text-xs text-slate-300 leading-relaxed">
              Caso a rede do servidor seja bloqueada pelo firewall da CAIXA, abra{' '}
              <a
                href={`https://servicebus2.caixa.gov.br/portaldeloterias/api/${data.modalidade}${
                  concursoSearch ? `/${concursoSearch}` : ''
                }`}
                target="_blank"
                rel="noreferrer"
                className="text-amber-300 underline break-all"
              >
                servicebus2.caixa.gov.br/portaldeloterias/api/{data.modalidade}
                {concursoSearch ? `/${concursoSearch}` : ''}
              </a>{' '}
              no seu navegador, copie o JSON oficial e cole abaixo:
            </p>
            <textarea
              rows={4}
              value={rawJsonInput}
              onChange={(e) => setRawJsonInput(e.target.value)}
              placeholder='{"numero": 2800, "dataApuracao": "...", "listaDezenas": [...]}'
              className="w-full p-3 rounded-xl bg-slate-950 border border-slate-700 text-xs font-mono-num text-slate-200 focus:outline-none focus:border-sky-400"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  onImportOfficialJson(rawJsonInput);
                  setShowJsonModal(false);
                  setRawJsonInput('');
                }}
                className="min-h-[40px] px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold cursor-pointer"
              >
                Validar e Carregar JSON Oficial
              </button>
            </div>
          </div>
        )}

        {fetchError && (
          <div className="rounded-xl border border-red-500/40 bg-red-950/30 p-3 text-xs text-red-200 flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="font-semibold">Falha na consulta oficial</p>
              <p className="text-red-200/90 leading-relaxed">{fetchError}</p>
            </div>
          </div>
        )}

        {fetchNotice && !fetchError && (
          <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/20 p-3 text-xs text-emerald-200 flex items-start gap-2.5">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p>{fetchNotice}</p>
              {data.missingFields.length > 0 && (
                <p className="text-amber-200">
                  Campos ausentes na fonte oficial (não foram inventados):{' '}
                  {data.missingFields.join(', ')}.
                </p>
              )}
            </div>
          </div>
        )}
      </div>

      {/* 3. Dados do Concurso (Editável / Entrada Manual) */}
      <div className="space-y-4 pt-2 border-t border-slate-800">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-white">Dados do Concurso e Dezenas</h3>
          <button
            type="button"
            onClick={handleClearManual}
            className="text-xs text-slate-400 hover:text-red-300 inline-flex items-center gap-1 py-1 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Limpar campos
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <label htmlFor="inputConcurso" className="block text-xs font-medium text-slate-400 mb-1.5">
              Número do concurso
            </label>
            <input
              id="inputConcurso"
              type="text"
              inputMode="numeric"
              value={data.numeroConcurso}
              onChange={(e) =>
                onChangeData((prev) => ({
                  ...prev,
                  source: 'manual',
                  tipoJogoApi: null,
                  numeroConcurso: e.target.value.replace(/\D/g, '').slice(0, 6),
                }))
              }
              placeholder="Ex: 2850"
              className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white font-semibold font-mono-num focus:outline-none focus:border-amber-400"
            />
          </div>

          <div>
            <label htmlFor="inputData" className="block text-xs font-medium text-slate-400 mb-1.5">
              Data do sorteio (DD/MM/AAAA)
            </label>
            <input
              id="inputData"
              type="text"
              value={data.dataSorteio}
              onChange={(e) =>
                onChangeData((prev) => ({
                  ...prev,
                  source: 'manual',
                  tipoJogoApi: null,
                  dataSorteio: e.target.value.slice(0, 10),
                }))
              }
              placeholder="DD/MM/AAAA"
              className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white font-semibold font-mono-num focus:outline-none focus:border-amber-400"
            />
          </div>
        </div>

        {/* Dezenas Sorteadas */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-400">
              Dezenas sorteadas ({rules.dezenasCount} números entre{' '}
              {String(rules.minNumber).padStart(2, '0')} e {rules.maxNumber})
            </span>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={handleSortBalls}
                className="text-xs font-semibold text-sky-400 hover:text-sky-300 inline-flex items-center gap-1 py-1 cursor-pointer"
              >
                <ArrowDownUp className="w-3.5 h-3.5" />
                Ordenar
              </button>
              <button
                type="button"
                onClick={handleGenerateManualSample}
                className="text-xs font-semibold text-amber-400 hover:text-amber-300 inline-flex items-center gap-1 py-1 cursor-pointer"
                title="Preenche números apenas para ensaio em modo Entrada Manual"
              >
                <Shuffle className="w-3.5 h-3.5" />
                Ensaio Manual
              </button>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={quickPaste}
              onChange={(e) => setQuickPaste(e.target.value)}
              placeholder={`Colar dezenas (ex: ${data.modalidade === 'lotofacil' ? '01 02 03 ...' : '08 12 33 37 39 60'})`}
              className="flex-1 min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs sm:text-sm text-white placeholder-slate-500 font-mono-num focus:outline-none focus:border-amber-400"
            />
            <button
              type="button"
              onClick={handleApplyQuickPaste}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-amber-300 inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ClipboardPaste className="w-4 h-4" />
              Preencher Grade
            </button>
          </div>

          <div
            className={`grid gap-2 ${
              data.modalidade === 'lotofacil'
                ? 'grid-cols-5'
                : data.modalidade === 'quina'
                  ? 'grid-cols-5'
                  : 'grid-cols-3 sm:grid-cols-6'
            }`}
          >
            {data.dezenas.map((val, idx) => (
              <input
                key={`${data.modalidade}-ball-${idx}`}
                type="text"
                inputMode="numeric"
                maxLength={2}
                value={val}
                aria-label={`Dezena ${idx + 1}`}
                onFocus={(e) => e.target.select()}
                onChange={(e) => {
                  const clean = e.target.value.replace(/\D/g, '');
                  onChangeData((prev) => {
                    const nextBalls = [...prev.dezenas];
                    nextBalls[idx] = clean;
                    return {
                      ...prev,
                      source: 'manual',
                      tipoJogoApi: null,
                      dezenas: nextBalls,
                    };
                  });
                }}
                onBlur={(e) => {
                  const clean = e.target.value.replace(/\D/g, '');
                  if (!clean) return;
                  onChangeData((prev) => {
                    const nextBalls = [...prev.dezenas];
                    nextBalls[idx] = clean.padStart(2, '0');
                    return { ...prev, dezenas: nextBalls };
                  });
                }}
                placeholder="--"
                className="ball-input w-full min-h-[46px] py-2 text-center rounded-xl bg-slate-950 border border-slate-700 text-white font-bold text-base font-mono-num focus:outline-none focus:border-amber-400"
              />
            ))}
          </div>
        </div>
      </div>

      {/* 4. Situação do Prêmio, Rateio por Faixa e Estimativa */}
      <div className="space-y-4 pt-4 border-t border-slate-800">
        <div>
          <label className="block text-xs font-medium text-slate-400 mb-2">
            Situação do prêmio
          </label>
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                { id: 'acumulado', label: 'Acumulou' },
                { id: 'premiado', label: 'Premiado' },
                { id: 'nao_informado', label: 'Não informado' },
              ] as Array<{ id: PrizeStatus; label: string }>
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() =>
                  onChangeData((prev) => ({
                    ...prev,
                    source: 'manual',
                    tipoJogoApi: null,
                    situacaoPremio: opt.id,
                  }))
                }
                className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs sm:text-sm font-semibold transition cursor-pointer ${
                  data.situacaoPremio === opt.id
                    ? 'border-amber-400 bg-amber-500/15 text-amber-300'
                    : 'border-slate-800 bg-slate-950 text-slate-300 hover:border-slate-700'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Faixas de Premiação e Ganhadores */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-400">
              Ganhadores e valores por faixa
            </span>
            <button
              type="button"
              onClick={handleAddTier}
              className="text-xs font-semibold text-sky-400 hover:text-sky-300 py-1 cursor-pointer"
            >
              + Adicionar faixa
            </button>
          </div>

          <div className="space-y-2">
            {data.faixasPremiacao.map((tier, idx) => (
              <div
                key={`tier-${idx}`}
                className="grid grid-cols-1 sm:grid-cols-12 gap-2 p-3 rounded-xl bg-slate-950 border border-slate-800"
              >
                <div className="sm:col-span-4">
                  <label className="block text-[11px] text-slate-400 mb-1">Faixa</label>
                  <input
                    type="text"
                    value={tier.descricaoFaixa}
                    onChange={(e) => handleUpdateTier(idx, { descricaoFaixa: e.target.value })}
                    className="w-full min-h-[40px] px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white focus:outline-none focus:border-amber-400"
                  />
                </div>
                <div className="sm:col-span-3">
                  <label className="block text-[11px] text-slate-400 mb-1">Ganhadores</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={tier.numeroDeGanhadores === null ? '' : String(tier.numeroDeGanhadores)}
                    placeholder="Não inf."
                    onChange={(e) => {
                      const clean = e.target.value.replace(/\D/g, '');
                      handleUpdateTier(idx, {
                        numeroDeGanhadores: clean === '' ? null : parseInt(clean, 10),
                      });
                    }}
                    className="w-full min-h-[40px] px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white font-mono-num focus:outline-none focus:border-amber-400"
                  />
                </div>
                <div className="sm:col-span-4">
                  <label className="block text-[11px] text-slate-400 mb-1">
                    Valor (R$){tier.valorPremio !== null ? ` · ${formatBRL(tier.valorPremio)}` : ''}
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={tier.valorPremio === null ? '' : String(tier.valorPremio)}
                    placeholder="Não informado"
                    onChange={(e) => {
                      const raw = e.target.value.replace(/[^\d.,]/g, '');
                      const parsed = raw === '' ? null : parseBRLInput(raw);
                      handleUpdateTier(idx, { valorPremio: parsed });
                    }}
                    className="w-full min-h-[40px] px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-amber-300 font-semibold font-mono-num focus:outline-none focus:border-amber-400"
                  />
                </div>
                <div className="sm:col-span-1 flex items-end justify-end">
                  {data.faixasPremiacao.length > 1 && (
                    <button
                      type="button"
                      onClick={() => handleRemoveTier(idx)}
                      aria-label="Remover faixa"
                      className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-500 hover:text-red-400 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Estimativa Próximo Concurso & Prêmio Destaque */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <label htmlFor="inputEstimativa" className="block text-xs font-medium text-slate-400 mb-1.5">
              Estimativa do próximo concurso (R$)
            </label>
            <input
              id="inputEstimativa"
              type="text"
              value={
                data.estimativaProximoConcurso === null
                  ? ''
                  : String(data.estimativaProximoConcurso)
              }
              placeholder="Vazio se não informado"
              onChange={(e) => {
                const parsed = parseBRLInput(e.target.value);
                onChangeData((prev) => ({
                  ...prev,
                  source: 'manual',
                  tipoJogoApi: null,
                  estimativaProximoConcurso: parsed,
                }));
              }}
              className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-amber-300 font-bold font-mono-num focus:outline-none focus:border-amber-400"
            />
            {data.estimativaProximoConcurso !== null && (
              <p className="text-[11px] text-slate-400 mt-1 font-mono-num">
                Exibição: {formatBRL(data.estimativaProximoConcurso)}
              </p>
            )}
          </div>

          <div>
            <label htmlFor="inputPremioDestaque" className="block text-xs font-medium text-slate-400 mb-1.5">
              Destaque acima das bolas (R$, opcional)
            </label>
            <input
              id="inputPremioDestaque"
              type="text"
              value={data.premioPrincipalDia === null ? '' : String(data.premioPrincipalDia)}
              placeholder="Opcional"
              onChange={(e) => {
                const parsed = parseBRLInput(e.target.value);
                onChangeData((prev) => ({
                  ...prev,
                  source: 'manual',
                  tipoJogoApi: null,
                  premioPrincipalDia: parsed,
                }));
              }}
              className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-emerald-300 font-bold font-mono-num focus:outline-none focus:border-emerald-400"
            />
            {data.premioPrincipalDia !== null && (
              <p className="text-[11px] text-slate-400 mt-1 font-mono-num">
                Exibição: {formatBRL(data.premioPrincipalDia)}
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
