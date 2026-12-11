import { formatBRL } from './caixaNormalizer.ts';
import type { NarrationScript, NormalizedLotteryData, ScriptScene, ScriptTone } from '../types/lottery.ts';

function formatNumbersForSpeech(dezenas: string[]): string {
  const clean = dezenas.map((d) => d.trim()).filter(Boolean);
  if (clean.length === 0) return 'números não preenchidos';
  if (clean.length === 1) return clean[0];
  return `${clean.slice(0, -1).join(', ')} e ${clean[clean.length - 1]}`;
}

/**
 * Builds an original informative script strictly from available verified/entered fields.
 * Never fabricates or completes missing prize amounts, winner counts, or dates.
 */
export function buildInformativeScript(
  data: NormalizedLotteryData,
  tone: ScriptTone,
): NarrationScript {
  const concursoTxt = data.numeroConcurso.trim() ? `concurso ${data.numeroConcurso.trim()}` : 'concurso';
  const dataTxt = data.dataSorteio.trim() ? `realizado em ${data.dataSorteio.trim()}` : '';
  const dezenasTxt = formatNumbersForSpeech(data.dezenas);

  const mainTier = data.faixasPremiacao[0];
  const secondaryTiers = data.faixasPremiacao
    .slice(1)
    .filter((t) => t.numeroDeGanhadores !== null && t.valorPremio !== null);

  const abertura =
    tone === 'direto'
      ? `Resultado oficial ${data.nome}, ${concursoTxt}${dataTxt ? `, ${dataTxt}` : ''}.`
      : `Confira o resultado da ${data.nome}, ${concursoTxt}${dataTxt ? `, ${dataTxt}` : ''}.`;

  const dezenasScene = `As dezenas sorteadas foram: ${dezenasTxt}.`;

  let premiacaoText = '';
  if (data.situacaoPremio === 'acumulado') {
    premiacaoText = 'Não houve acertadores na faixa principal e o prêmio acumulou.';
  } else if (data.situacaoPremio === 'premiado') {
    if (mainTier && mainTier.numeroDeGanhadores !== null && mainTier.valorPremio !== null) {
      const plural = mainTier.numeroDeGanhadores === 1 ? 'aposta ganhadora levou' : 'apostas ganhadoras levaram';
      premiacaoText = `Na faixa principal de ${mainTier.descricaoFaixa}, ${mainTier.numeroDeGanhadores} ${plural} ${formatBRL(mainTier.valorPremio)}.`;
    } else if (mainTier && mainTier.numeroDeGanhadores !== null) {
      const plural = mainTier.numeroDeGanhadores === 1 ? 'aposta ganhadora' : 'apostas ganhadoras';
      premiacaoText = `Na faixa principal de ${mainTier.descricaoFaixa}, houve ${mainTier.numeroDeGanhadores} ${plural}.`;
    } else {
      premiacaoText = 'Houve premiação confirmada na faixa principal.';
    }
  } else {
    premiacaoText = 'Consulte o detalhamento de premiação no canal oficial das Loterias CAIXA.';
  }

  if (tone === 'detalhado' && secondaryTiers.length > 0) {
    const extra = secondaryTiers
      .slice(0, 2)
      .map(
        (t) =>
          `Em ${t.descricaoFaixa}, ${t.numeroDeGanhadores} ganhador(es) com ${formatBRL(t.valorPremio)}`,
      )
      .join('. ');
    premiacaoText = `${premiacaoText} ${extra}.`;
  }

  let encerramento = '';
  if (data.estimativaProximoConcurso !== null && data.estimativaProximoConcurso > 0) {
    encerramento = `Para o próximo sorteio, o prêmio estimado é de ${formatBRL(data.estimativaProximoConcurso)}. Boa sorte!`;
  } else {
    encerramento = 'Confira sempre seu bilhete oficial. Boa sorte nos próximos sorteios!';
  }

  const isLoto = data.modalidade === 'lotofacil';
  const scenes: ScriptScene[] = [
    {
      id: 'abertura',
      title: 'Abertura',
      timeRange: isLoto ? '00s – 02s' : '00s – 01s',
      text: abertura,
    },
    {
      id: 'dezenas',
      title: 'Dezenas Sorteadas',
      timeRange: isLoto ? '02s – 14s' : '01s – 04s',
      text: dezenasScene,
    },
    {
      id: 'premiacao',
      title: 'Situação e Premiação',
      timeRange: isLoto ? '14s – 21s' : '04s – 09s',
      text: premiacaoText,
    },
    {
      id: 'encerramento',
      title: 'Próximo Concurso',
      timeRange: isLoto ? '21s – 28s' : '09s – 15s',
      text: encerramento,
    },
  ];

  return {
    tone,
    scenes,
    fullText: scenes.map((s) => s.text).join(' '),
  };
}
