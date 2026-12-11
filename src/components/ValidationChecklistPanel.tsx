import React from 'react';
import { AlertCircle, CheckCircle2, ShieldCheck, XCircle } from 'lucide-react';
import { formatBRL } from '../utils/caixaNormalizer.ts';
import type { NormalizedLotteryData, ValidationResult } from '../types/lottery.ts';

interface ValidationChecklistPanelProps {
  data: NormalizedLotteryData;
  validation: ValidationResult;
  confirmed: boolean;
  onToggleConfirmed: (value: boolean) => void;
}

export const ValidationChecklistPanel: React.FC<ValidationChecklistPanelProps> = ({
  data,
  validation,
  confirmed,
  onToggleConfirmed,
}) => {
  const situationLabel =
    data.situacaoPremio === 'acumulado'
      ? 'Acumulado'
      : data.situacaoPremio === 'premiado'
        ? 'Premiado'
        : 'Não informado';

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-base font-bold text-white flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-amber-400" />
            Etapa Obrigatória de Conferência
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Revise todos os dados antes de liberar a geração do vídeo MP4 (1080×1920).
          </p>
        </div>
        <span className="text-xs font-mono-num text-slate-300">
          {data.source === 'manual' ? 'Entrada Manual' : 'Fonte Oficial CAIXA'}
        </span>
      </div>

      {/* Resumo tabular do concurso para conferência rápida */}
      <div className="rounded-xl border border-slate-800 bg-slate-950 divide-y divide-slate-800/80 text-xs">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-3.5">
          <div>
            <span className="block text-slate-400">Modalidade</span>
            <span className="font-semibold text-white">{data.nome}</span>
          </div>
          <div>
            <span className="block text-slate-400">Concurso</span>
            <span className="font-semibold text-white font-mono-num">
              {data.numeroConcurso || 'Não informado'}
            </span>
          </div>
          <div>
            <span className="block text-slate-400">Data do sorteio</span>
            <span className="font-semibold text-white font-mono-num">
              {data.dataSorteio || 'Não informada'}
            </span>
          </div>
          <div>
            <span className="block text-slate-400">Situação</span>
            <span className="font-semibold text-amber-300">{situationLabel}</span>
          </div>
        </div>

        <div className="p-3.5 space-y-1.5">
          <span className="block text-slate-400">Dezenas conferidas</span>
          <p className="font-mono-num font-bold text-sm text-white tracking-wide">
            {data.dezenas.some((d) => d.trim() !== '')
              ? data.dezenas.map((d) => (d.trim() ? d.padStart(2, '0') : '--')).join(' · ')
              : 'Nenhuma dezena preenchida'}
          </p>
        </div>

        <div className="p-3.5 space-y-2">
          <span className="block text-slate-400">Rateio e estimativa</span>
          <div className="space-y-1">
            {data.faixasPremiacao.map((tier, idx) => (
              <div
                key={`check-tier-${idx}`}
                className="flex flex-wrap items-center justify-between gap-2 text-slate-200 font-mono-num"
              >
                <span>{tier.descricaoFaixa}</span>
                <span>
                  {tier.numeroDeGanhadores !== null
                    ? `${tier.numeroDeGanhadores} ganh.`
                    : 'Ganh. não inf.'}{' '}
                  · {formatBRL(tier.valorPremio)}
                </span>
              </div>
            ))}
          </div>
          <div className="pt-1 flex items-center justify-between text-slate-200 font-mono-num border-t border-slate-800/70">
            <span>Estimativa próximo concurso</span>
            <span className="text-amber-300 font-semibold">
              {formatBRL(data.estimativaProximoConcurso)}
            </span>
          </div>
        </div>
      </div>

      {/* Checklist técnico dos 6 critérios obrigatórios */}
      <div className="space-y-2">
        {validation.checks.map((item) => (
          <div
            key={item.id}
            className={`flex items-start gap-3 p-3 rounded-xl border text-xs ${
              item.status === 'ok'
                ? 'border-emerald-500/25 bg-emerald-950/15 text-emerald-100'
                : item.status === 'warning'
                  ? 'border-amber-500/30 bg-amber-950/20 text-amber-100'
                  : 'border-red-500/35 bg-red-950/25 text-red-100'
            }`}
          >
            {item.status === 'ok' && (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            )}
            {item.status === 'warning' && (
              <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            )}
            {item.status === 'error' && (
              <XCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
            )}
            <div>
              <span className="font-bold block">{item.label}</span>
              <span className="text-slate-300">{item.message}</span>
            </div>
          </div>
        ))}
      </div>

      {/* Confirmação manual obrigatória */}
      <label
        className={`flex items-start gap-3 p-4 rounded-xl border transition select-none ${
          validation.isValid
            ? confirmed
              ? 'border-emerald-500 bg-emerald-950/30 cursor-pointer'
              : 'border-amber-400/50 bg-slate-900 hover:border-amber-400 cursor-pointer'
            : 'border-slate-800 bg-slate-950 opacity-60 cursor-not-allowed'
        }`}
      >
        <input
          type="checkbox"
          disabled={!validation.isValid}
          checked={confirmed}
          onChange={(e) => onToggleConfirmed(e.target.checked)}
          className="mt-0.5 w-5 h-5 accent-emerald-500 rounded cursor-pointer shrink-0"
        />
        <div className="text-xs sm:text-sm">
          <span className="font-bold text-white block">
            Conferi os dados do concurso e autorizo a geração do vídeo
          </span>
          <span className="text-xs text-slate-400 block mt-0.5">
            {validation.isValid
              ? 'Qualquer alteração nos números ou valores exigirá nova conferência.'
              : 'Corrija os erros apontados acima para habilitar a confirmação.'}
          </span>
        </div>
      </label>
    </div>
  );
};
