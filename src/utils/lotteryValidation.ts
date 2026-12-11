import {
  LOTTERY_RULES,
  type NormalizedLotteryData,
  type ValidationCheckItem,
  type ValidationResult,
} from '../types/lottery.ts';

function isValidBrazilianDate(dateStr: string): { valid: boolean; reason?: string } {
  const trimmed = dateStr.trim();
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(trimmed);
  if (!match) {
    return { valid: false, reason: 'Use o formato DD/MM/AAAA (ex: 10/12/2026).' };
  }
  const day = Number(match[1]);
  const month = Number(match[2]);
  const year = Number(match[3]);

  if (year < 1960 || year > 2100) {
    return { valid: false, reason: 'Ano fora do intervalo esperado (1960–2100).' };
  }
  if (month < 1 || month > 12) {
    return { valid: false, reason: 'Mês inválido (deve ser entre 01 e 12).' };
  }
  const testDate = new Date(year, month - 1, day);
  if (
    testDate.getFullYear() !== year ||
    testDate.getMonth() !== month - 1 ||
    testDate.getDate() !== day
  ) {
    return { valid: false, reason: 'Dia inexistente para o mês/ano informado.' };
  }
  return { valid: true };
}

export function validateLotteryData(data: NormalizedLotteryData): ValidationResult {
  const rules = LOTTERY_RULES[data.modalidade];
  const checks: ValidationCheckItem[] = [];
  const errors: string[] = [];
  const warnings: string[] = [];

  // 1. Modalidade correta
  if (!rules) {
    const msg = 'Modalidade de loteria não reconhecida.';
    checks.push({ id: 'modalidade', label: 'Modalidade correta', status: 'error', message: msg });
    errors.push(msg);
  } else if (
    data.tipoJogoApi &&
    data.tipoJogoApi.toUpperCase() !== rules.expectedTipoJogo &&
    !data.tipoJogoApi.toUpperCase().includes(data.modalidade.toUpperCase())
  ) {
    const msg = `Divergência: fonte retornou "${data.tipoJogoApi}", mas a modalidade selecionada é ${rules.nome}.`;
    checks.push({ id: 'modalidade', label: 'Modalidade correta', status: 'error', message: msg });
    errors.push(msg);
  } else {
    checks.push({
      id: 'modalidade',
      label: 'Modalidade correta',
      status: 'ok',
      message: `${rules.nome} (${rules.dezenasCount} dezenas entre ${String(rules.minNumber).padStart(2, '0')} e ${rules.maxNumber})`,
    });
  }

  // 2. Número do concurso
  const concursoClean = data.numeroConcurso.trim();
  const concursoNum = Number(concursoClean);
  if (!/^\d{1,6}$/.test(concursoClean) || !Number.isInteger(concursoNum) || concursoNum <= 0) {
    const msg = 'Número do concurso deve ser um inteiro positivo válido.';
    checks.push({ id: 'concurso', label: 'Número do concurso', status: 'error', message: msg });
    errors.push(msg);
  } else {
    checks.push({
      id: 'concurso',
      label: 'Número do concurso',
      status: 'ok',
      message: `Concurso nº ${concursoClean} verificado.`,
    });
  }

  // 3. Data do sorteio
  const dateValidation = isValidBrazilianDate(data.dataSorteio);
  if (!dateValidation.valid) {
    const msg = dateValidation.reason ?? 'Data do sorteio inválida.';
    checks.push({ id: 'data', label: 'Data do sorteio', status: 'error', message: msg });
    errors.push(msg);
  } else {
    checks.push({
      id: 'data',
      label: 'Data do sorteio',
      status: 'ok',
      message: `Data ${data.dataSorteio} válida.`,
    });
  }

  // 4. Quantidade de dezenas (sem duplicatas e sem vazios)
  const validFilled = data.dezenas
    .map((d) => d.trim())
    .filter((d) => /^\d{1,2}$/.test(d));
  const numericBalls = validFilled.map((d) => parseInt(d, 10));
  const uniqueBalls = new Set(numericBalls);

  if (!rules) {
    checks.push({
      id: 'quantidade_dezenas',
      label: 'Quantidade de dezenas',
      status: 'error',
      message: 'Regras da modalidade indisponíveis.',
    });
  } else if (validFilled.length !== rules.dezenasCount) {
    const msg = `Esperadas ${rules.dezenasCount} dezenas preenchidas; atualmente há ${validFilled.length}.`;
    checks.push({ id: 'quantidade_dezenas', label: 'Quantidade de dezenas', status: 'error', message: msg });
    errors.push(msg);
  } else if (uniqueBalls.size !== rules.dezenasCount) {
    const msg = 'Existem dezenas repetidas na grade sorteada.';
    checks.push({ id: 'quantidade_dezenas', label: 'Quantidade de dezenas', status: 'error', message: msg });
    errors.push(msg);
  } else {
    checks.push({
      id: 'quantidade_dezenas',
      label: 'Quantidade de dezenas',
      status: 'ok',
      message: `${rules.dezenasCount} dezenas distintas preenchidas.`,
    });
  }

  // 5. Intervalo permitido de números
  if (!rules || validFilled.length === 0) {
    const msg = 'Preencha as dezenas para validar o intervalo permitido.';
    checks.push({ id: 'intervalo_dezenas', label: 'Intervalo permitido', status: 'error', message: msg });
    if (validFilled.length > 0) errors.push(msg);
  } else {
    const outOfRange = numericBalls.filter((n) => n < rules.minNumber || n > rules.maxNumber);
    if (outOfRange.length > 0) {
      const msg = `Números fora do intervalo (${String(rules.minNumber).padStart(2, '0')}–${rules.maxNumber}): ${outOfRange.join(', ')}.`;
      checks.push({ id: 'intervalo_dezenas', label: 'Intervalo permitido', status: 'error', message: msg });
      errors.push(msg);
    } else {
      checks.push({
        id: 'intervalo_dezenas',
        label: 'Intervalo permitido',
        status: 'ok',
        message: `Todos os números estão entre ${String(rules.minNumber).padStart(2, '0')} e ${rules.maxNumber}.`,
      });
    }
  }

  // 6. Premiações e ganhadores, quando disponíveis
  const hasAnyTierData = data.faixasPremiacao.some(
    (t) => t.numeroDeGanhadores !== null || t.valorPremio !== null,
  );

  if (data.situacaoPremio === 'nao_informado' && !hasAnyTierData && data.estimativaProximoConcurso === null) {
    const msg = 'Premiações e situação não informadas; vídeo exibirá apenas os dados disponíveis.';
    checks.push({ id: 'premiacoes', label: 'Premiações e ganhadores', status: 'warning', message: msg });
    warnings.push(msg);
  } else {
    let prizeError: string | null = null;
    for (const tier of data.faixasPremiacao) {
      if (tier.numeroDeGanhadores !== null && (!Number.isInteger(tier.numeroDeGanhadores) || tier.numeroDeGanhadores < 0)) {
        prizeError = `Quantidade de ganhadores inválida na faixa "${tier.descricaoFaixa}".`;
        break;
      }
      if (tier.valorPremio !== null && (!Number.isFinite(tier.valorPremio) || tier.valorPremio < 0)) {
        prizeError = `Valor de premiação inválido na faixa "${tier.descricaoFaixa}".`;
        break;
      }
    }

    const mainTier = data.faixasPremiacao[0];
    if (!prizeError && mainTier && mainTier.numeroDeGanhadores !== null) {
      if (data.situacaoPremio === 'acumulado' && mainTier.numeroDeGanhadores > 0) {
        prizeError = `Inconsistência: situação marcada como "Acumulado", mas há ${mainTier.numeroDeGanhadores} ganhador(es) na faixa principal.`;
      } else if (data.situacaoPremio === 'premiado' && mainTier.numeroDeGanhadores === 0) {
        prizeError = 'Inconsistência: situação marcada como "Premiado", mas há 0 ganhadores na faixa principal.';
      }
    }

    if (!prizeError && data.estimativaProximoConcurso !== null && data.estimativaProximoConcurso < 0) {
      prizeError = 'Estimativa do próximo concurso não pode ser negativa.';
    }

    if (prizeError) {
      checks.push({ id: 'premiacoes', label: 'Premiações e ganhadores', status: 'error', message: prizeError });
      errors.push(prizeError);
    } else if (hasAnyTierData || data.estimativaProximoConcurso !== null) {
      checks.push({
        id: 'premiacoes',
        label: 'Premiações e ganhadores',
        status: 'ok',
        message: hasAnyTierData
          ? `${data.faixasPremiacao.length} faixa(s) e valores conferidos.`
          : 'Estimativa do próximo concurso validada (rateio detalhado ausente).',
      });
    } else {
      const warnMsg = 'Situação informada sem tabela de rateio; dados ausentes não serão inventados.';
      checks.push({ id: 'premiacoes', label: 'Premiações e ganhadores', status: 'warning', message: warnMsg });
      warnings.push(warnMsg);
    }
  }

  return {
    isValid: errors.length === 0,
    checks,
    errors,
    warnings,
  };
}
