import { formatBRL } from './caixaNormalizer.ts';
import type { MascotFaceCoords } from './mascotExtractor.ts';
import { renderSortezinhaMascot } from './sortezinhaMascot.ts';
import {
  LOTTERY_RULES,
  type NarrationScript,
  type NormalizedLotteryData,
} from '../types/lottery.ts';

export const VIDEO_WIDTH = 1080;
export const VIDEO_HEIGHT = 1920;
const LOGICAL_WIDTH = 720;
const LOGICAL_HEIGHT = 1280;
const SCALE_FACTOR = 1.5;

interface Particle {
  x: number;
  y: number;
  radius: number;
  speedY: number;
  speedX: number;
  alpha: number;
  pulseOffset: number;
  isStar: boolean;
}

interface ConfettiPiece {
  x: number;
  y: number;
  w: number;
  h: number;
  speedY: number;
  swaySpeed: number;
  swayOffset: number;
  rot: number;
  rotSpeed: number;
}

export interface RenderContextOptions {
  data: NormalizedLotteryData;
  script: NarrationScript;
  videoDuration: number;
  t: number;
  isRecording: boolean;
  showSafeZone: boolean;
  showMascot: boolean;
  showScriptCaptions: boolean;
  customMascotImg: HTMLImageElement | null;
  mascotFaceCoords: MascotFaceCoords;
  mouthOpen: number;
}

const particles: Particle[] = Array.from({ length: 75 }, () => ({
  x: Math.random() * LOGICAL_WIDTH,
  y: Math.random() * LOGICAL_HEIGHT,
  radius: 1.5 + Math.random() * 4.5,
  speedY: -0.25 - Math.random() * 0.65,
  speedX: (Math.random() - 0.5) * 0.35,
  alpha: 0.25 + Math.random() * 0.75,
  pulseOffset: Math.random() * Math.PI * 2,
  isStar: Math.random() > 0.78,
}));

const goldConfetti: ConfettiPiece[] = Array.from({ length: 55 }, () => ({
  x: Math.random() * LOGICAL_WIDTH,
  y: -20 - Math.random() * 500,
  w: 7 + Math.random() * 8,
  h: 4 + Math.random() * 5,
  speedY: 2.2 + Math.random() * 2.8,
  swaySpeed: 1.5 + Math.random() * 2.5,
  swayOffset: Math.random() * Math.PI * 2,
  rot: Math.random() * Math.PI * 2,
  rotSpeed: (Math.random() - 0.5) * 0.14,
}));

function drawRoundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawStarSparkle(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  alpha: number,
  color = '#fff5cc',
): void {
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  ctx.translate(x, y);

  const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, radius * 2.5);
  grad.addColorStop(0, 'rgba(255, 240, 170, 0.95)');
  grad.addColorStop(0.4, 'rgba(255, 200, 70, 0.35)');
  grad.addColorStop(1, 'rgba(255, 200, 70, 0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 0, radius * 2.5, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = color;
  ctx.beginPath();
  const spikes = 4;
  const outer = radius * 1.9;
  const inner = radius * 0.32;
  for (let i = 0; i < spikes * 2; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const angle = (i * Math.PI) / spikes;
    const px = Math.cos(angle) * r;
    const py = Math.sin(angle) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawSafeZoneOverlay(ctx: CanvasRenderingContext2D, show: boolean, isRecording: boolean): void {
  if (!show || isRecording) return;
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
  ctx.lineWidth = 2;
  ctx.setLineDash([8, 6]);
  ctx.strokeRect(45, 120, LOGICAL_WIDTH - 150, LOGICAL_HEIGHT - 360);
  ctx.setLineDash([]);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
  ctx.font = '600 14px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('ÁREA SEGURA REELS / TIKTOK / SHORTS', 52, 112);
  ctx.restore();
}

function getActiveCaption(options: RenderContextOptions): string {
  const { scenes } = options.script;
  if (!scenes || scenes.length === 0) return '';
  const dur = options.videoDuration;
  const isLoto = options.data.modalidade === 'lotofacil';
  const t = options.t;

  if (t < (isLoto ? 1.8 : 1.1)) return scenes[0]?.text ?? '';
  if (t < (isLoto ? 14.0 : 4.2)) return scenes[1]?.text ?? '';
  if (t < (isLoto ? 21.0 : 9.2)) return scenes[2]?.text ?? '';
  if (t <= dur) return scenes[3]?.text ?? '';
  return '';
}

function drawWrappedCaption(
  ctx: CanvasRenderingContext2D,
  text: string,
  centerX: number,
  y: number,
  maxWidth: number,
): void {
  if (!text.trim()) return;
  ctx.save();
  ctx.font = '700 18px "Montserrat", sans-serif';
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const w of words) {
    const test = current ? `${current} ${w}` : w;
    if (ctx.measureText(test).width > maxWidth && current) {
      lines.push(current);
      current = w;
    } else {
      current = test;
    }
  }
  if (current) lines.push(current);
  const visibleLines = lines.slice(0, 2);

  const lineH = 24;
  const padX = 22;
  const padY = 12;
  const boxH = visibleLines.length * lineH + padY * 2;
  const boxW = Math.min(
    maxWidth + padX * 2,
    Math.max(...visibleLines.map((l) => ctx.measureText(l).width)) + padX * 2,
  );

  ctx.fillStyle = 'rgba(0, 0, 0, 0.58)';
  drawRoundRect(ctx, centerX - boxW / 2, y - boxH / 2, boxW, boxH, 14);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = '#f8fafc';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  visibleLines.forEach((line, idx) => {
    const ly = y - ((visibleLines.length - 1) * lineH) / 2 + idx * lineH;
    ctx.fillText(line, centerX, ly);
  });
  ctx.restore();
}

export interface FrameEvents {
  revealedBallIndex: number;
  shouldTriggerFanfare: boolean;
}

export function renderLotteryVideoFrame(
  ctx: CanvasRenderingContext2D,
  options: RenderContextOptions,
  lastRevealedIndex: number,
  fanfarePlayed: boolean,
): FrameEvents {
  const { data, t } = options;
  const rules = LOTTERY_RULES[data.modalidade];
  const theme = rules.theme;
  const isLotofacil = data.modalidade === 'lotofacil';

  let maxRevealed = lastRevealedIndex;
  let triggerFanfare = false;

  ctx.save();
  ctx.scale(SCALE_FACTOR, SCALE_FACTOR);

  // 1. Fundo gradiente com luz radial cinematográfica
  const bgGrad = ctx.createLinearGradient(0, 0, 0, LOGICAL_HEIGHT);
  bgGrad.addColorStop(0, theme.bgTop);
  bgGrad.addColorStop(0.5, theme.bgMid);
  bgGrad.addColorStop(1, theme.bgBottom);
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

  const radialLight = ctx.createRadialGradient(
    LOGICAL_WIDTH * 0.5,
    LOGICAL_HEIGHT * 0.44,
    40,
    LOGICAL_WIDTH * 0.5,
    LOGICAL_HEIGHT * 0.44,
    620,
  );
  radialLight.addColorStop(0, theme.glow);
  radialLight.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = radialLight;
  ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

  // 2. Partículas douradas flutuantes
  particles.forEach((p, idx) => {
    p.y += p.speedY;
    p.x += p.speedX;
    if (p.y < -20) p.y = LOGICAL_HEIGHT + 20;
    if (p.x < -20) p.x = LOGICAL_WIDTH + 20;
    if (p.x > LOGICAL_WIDTH + 20) p.x = -20;

    const pulse = 0.55 + 0.45 * Math.sin(t * 3 + p.pulseOffset + idx);
    if (p.isStar) {
      drawStarSparkle(ctx, p.x, p.y, p.radius * 1.4, p.alpha * pulse);
    } else {
      ctx.save();
      ctx.globalAlpha = p.alpha * pulse;
      const pGrad = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.radius * 2.2);
      pGrad.addColorStop(0, '#fff3b0');
      pGrad.addColorStop(0.5, 'rgba(251, 191, 36, 0.5)');
      pGrad.addColorStop(1, 'rgba(251, 191, 36, 0)');
      ctx.fillStyle = pGrad;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius * 2.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  });

  const centerX = 360;

  // 3. Cabeçalho do vídeo
  const headerAlpha = Math.min(1, t / 0.45);
  const headerOffsetY = (1 - headerAlpha) * -16;

  ctx.save();
  ctx.globalAlpha = headerAlpha;
  ctx.textAlign = 'center';
  ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
  ctx.shadowBlur = 12;
  ctx.shadowOffsetY = 4;

  ctx.fillStyle = '#ffffff';
  ctx.font = '800 30px "Montserrat", sans-serif';
  ctx.fillText('RESULTADO', centerX, 146 + headerOffsetY);

  const concursoDisplay = data.numeroConcurso.trim() || '—';
  ctx.font = '900 52px "Montserrat", sans-serif';
  ctx.fillText(`${data.nome} ${concursoDisplay}`, centerX, 206 + headerOffsetY);

  ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
  ctx.font = '700 23px "Montserrat", sans-serif';
  const datePart = data.dataSorteio.trim() ? ` (${data.dataSorteio.trim()})` : '';
  ctx.fillText(`Concurso ${concursoDisplay}${datePart}`, centerX, 248 + headerOffsetY);
  ctx.restore();

  // 4. Destaque superior (apenas quando houver valor real)
  const topHighlightValue =
    data.premioPrincipalDia !== null && data.premioPrincipalDia > 0
      ? formatBRL(data.premioPrincipalDia)
      : data.estimativaProximoConcurso !== null && data.estimativaProximoConcurso > 0
        ? formatBRL(data.estimativaProximoConcurso)
        : null;

  if (topHighlightValue) {
    const topLabel =
      data.premioPrincipalDia !== null && data.premioPrincipalDia > 0
        ? 'PRÊMIO PRINCIPAL DO CONCURSO'
        : 'ESTIMATIVA DO PRÓXIMO CONCURSO';
    const badgeAlpha = Math.min(1, Math.max(0, (t - 0.35) / 0.45));
    ctx.save();
    ctx.globalAlpha = badgeAlpha;

    const badgeW = 540;
    const badgeH = 74;
    const badgeX = centerX - badgeW / 2;
    const badgeY = 278 + headerOffsetY;

    ctx.fillStyle = theme.totalBadgeBg;
    drawRoundRect(ctx, badgeX, badgeY, badgeW, badgeH, 16);
    ctx.fill();

    ctx.strokeStyle = 'rgba(253, 224, 71, 0.6)';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
    ctx.font = '700 15px "Montserrat", sans-serif';
    ctx.fillText(topLabel, centerX, badgeY + 25);

    ctx.fillStyle = theme.totalValueColor;
    ctx.font = '900 30px "Montserrat", sans-serif';
    ctx.fillText(topHighlightValue, centerX, badgeY + 58);
    ctx.restore();
  }

  // 5. Grade de bolas sorteadas
  const totalBalls = data.dezenas.length;
  const revealStart = isLotofacil ? 1.8 : 0.55;
  const revealDuration = isLotofacil ? 11.8 : 3.2;
  const intervalPerBall = revealDuration / Math.max(1, totalBalls);

  const cols = isLotofacil ? 5 : data.modalidade === 'quina' ? 5 : 3;
  const ballRadius = isLotofacil ? 40 : data.modalidade === 'quina' ? 50 : 62;
  const gapX = isLotofacil ? 104 : data.modalidade === 'quina' ? 120 : 162;
  const gapY = isLotofacil ? 96 : 148;
  const startGridX = centerX - ((cols - 1) * gapX) / 2;
  const startGridY = isLotofacil ? 426 : data.modalidade === 'quina' ? 498 : 454;

  let activeGlowBall: { x: number; y: number; progress: number } | null = null;

  data.dezenas.forEach((numRaw, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const bx = startGridX + col * gapX;
    const by = startGridY + row * gapY;

    const ballTriggerTime = revealStart + idx * intervalPerBall;
    const timeSinceReveal = t - ballTriggerTime;

    if (timeSinceReveal >= 0 && idx > maxRevealed) {
      maxRevealed = idx;
    }

    let scale = 1;
    if (timeSinceReveal >= 0 && timeSinceReveal < 0.35) {
      const p = timeSinceReveal / 0.35;
      scale = 1 + Math.sin(p * Math.PI) * 0.18;
    }

    ctx.save();
    ctx.translate(bx, by);
    ctx.scale(scale, scale);

    ctx.shadowColor = 'rgba(0, 0, 0, 0.32)';
    ctx.shadowBlur = 14;
    ctx.shadowOffsetY = 6;

    const ballGrad = ctx.createRadialGradient(
      -ballRadius * 0.25,
      -ballRadius * 0.25,
      4,
      0,
      0,
      ballRadius,
    );
    ballGrad.addColorStop(0, '#ffffff');
    ballGrad.addColorStop(0.85, '#f5f3ff');
    ballGrad.addColorStop(1, '#e2e8f0');

    ctx.fillStyle = ballGrad;
    ctx.beginPath();
    ctx.arc(0, 0, ballRadius, 0, Math.PI * 2);
    ctx.fill();

    if (timeSinceReveal >= 0) {
      const textAlpha = Math.min(1, timeSinceReveal / 0.2);
      ctx.globalAlpha = textAlpha;
      ctx.shadowColor = 'transparent';
      ctx.fillStyle = theme.ballText;
      ctx.font = isLotofacil
        ? '900 35px "Montserrat", sans-serif'
        : data.modalidade === 'quina'
          ? '900 42px "Montserrat", sans-serif'
          : '900 50px "Montserrat", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const displayNum = numRaw.trim() ? numRaw.trim().padStart(2, '0') : '--';
      ctx.fillText(displayNum, 0, 3);
    }

    ctx.restore();

    if (timeSinceReveal >= 0 && timeSinceReveal < 0.5) {
      activeGlowBall = { x: bx, y: by, progress: timeSinceReveal / 0.5 };
    }
  });

  if (activeGlowBall) {
    const glowInfo = activeGlowBall as { x: number; y: number; progress: number };
    const glowAlpha = 1 - glowInfo.progress;
    ctx.save();
    const aura = ctx.createRadialGradient(
      glowInfo.x,
      glowInfo.y,
      ballRadius * 0.5,
      glowInfo.x,
      glowInfo.y,
      ballRadius * 2.1,
    );
    aura.addColorStop(0, `rgba(255, 245, 180, ${0.85 * glowAlpha})`);
    aura.addColorStop(0.5, `rgba(251, 191, 36, ${0.45 * glowAlpha})`);
    aura.addColorStop(1, 'rgba(251, 191, 36, 0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(glowInfo.x, glowInfo.y, ballRadius * 2.1, 0, Math.PI * 2);
    ctx.fill();
    drawStarSparkle(
      ctx,
      glowInfo.x + ballRadius * 0.65,
      glowInfo.y - ballRadius * 0.65,
      16 * glowAlpha,
      glowAlpha,
    );
    ctx.restore();
  }

  // 6. Revelação da premiação / situação oficial
  const finaleStart = isLotofacil ? 14.2 : 4.2;
  if (t >= finaleStart) {
    if (!fanfarePlayed) {
      triggerFanfare = true;
    }

    const ft = t - finaleStart;
    const boxY = isLotofacil ? 726 : 730;

    if (ft < 1.1) {
      const sweepProgress = ft / 1.1;
      const trailX = 80 + sweepProgress * 560;
      const trailY = boxY + 35 + Math.sin(sweepProgress * Math.PI) * 35;

      ctx.save();
      const trailGrad = ctx.createRadialGradient(trailX, trailY, 2, trailX, trailY, 65);
      trailGrad.addColorStop(0, 'rgba(255, 250, 210, 0.95)');
      trailGrad.addColorStop(0.4, 'rgba(251, 191, 36, 0.5)');
      trailGrad.addColorStop(1, 'rgba(251, 191, 36, 0)');
      ctx.fillStyle = trailGrad;
      ctx.beginPath();
      ctx.arc(trailX, trailY, 65, 0, Math.PI * 2);
      ctx.fill();

      for (let s = 0; s < 10; s++) {
        const sx = trailX - s * 16 + Math.sin(s * 2 + t * 10) * 10;
        const sy = trailY + Math.cos(s * 3 + t * 8) * 12;
        drawStarSparkle(ctx, sx, sy, 6 - s * 0.4, (1 - s / 10) * 0.9);
      }
      ctx.restore();
    }

    const mainTier = data.faixasPremiacao[0];
    const titleAlpha = Math.min(1, ft / 0.45);
    const boxAlpha = Math.min(1, Math.max(0, (ft - 0.2) / 0.5));
    const boxW = 580;
    const boxH = 152;
    const boxX = centerX - boxW / 2;
    const rectY = boxY + 22;

    if (data.situacaoPremio === 'acumulado') {
      const pulseScale = 1 + Math.sin(ft * 4.5) * 0.025;
      ctx.save();
      ctx.globalAlpha = titleAlpha;
      ctx.translate(centerX, boxY);
      ctx.scale(pulseScale, pulseScale);
      ctx.textAlign = 'center';
      ctx.shadowColor = 'rgba(251, 191, 36, 0.75)';
      ctx.shadowBlur = 20;

      const accGrad = ctx.createLinearGradient(0, -25, 0, 15);
      accGrad.addColorStop(0, '#fef08a');
      accGrad.addColorStop(0.5, '#facc15');
      accGrad.addColorStop(1, '#ca8a04');
      ctx.fillStyle = accGrad;
      ctx.font = '900 46px "Montserrat", sans-serif';
      ctx.fillText('ACUMULOU!', 0, 0);
      ctx.restore();

      drawStarSparkle(ctx, centerX - 195, boxY - 14, 11, titleAlpha * 0.95);
      drawStarSparkle(ctx, centerX + 195, boxY - 14, 11, titleAlpha * 0.95);

      ctx.save();
      ctx.globalAlpha = boxAlpha;
      ctx.fillStyle = 'rgba(8, 32, 20, 0.56)';
      drawRoundRect(ctx, boxX, rectY, boxW, boxH, 24);
      ctx.fill();
      ctx.strokeStyle = 'rgba(253, 224, 71, 0.88)';
      ctx.lineWidth = 3;
      ctx.shadowColor = 'rgba(250, 204, 21, 0.65)';
      ctx.shadowBlur = 16;
      ctx.stroke();
      ctx.shadowBlur = 0;

      ctx.fillStyle = '#ffffff';
      ctx.font = '700 21px "Montserrat", sans-serif';
      ctx.textAlign = 'center';

      if (data.estimativaProximoConcurso !== null && data.estimativaProximoConcurso > 0) {
        ctx.fillText(data.estimativaTexto, centerX, rectY + 42);
        const prizeStr = formatBRL(data.estimativaProximoConcurso);
        const prizeGrad = ctx.createLinearGradient(0, rectY + 60, 0, rectY + 122);
        prizeGrad.addColorStop(0, '#fef08a');
        prizeGrad.addColorStop(0.5, '#eab308');
        prizeGrad.addColorStop(1, '#ca8a04');
        ctx.fillStyle = prizeGrad;
        ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
        ctx.shadowBlur = 10;
        ctx.shadowOffsetY = 4;

        let fontSize = 50;
        ctx.font = `900 ${fontSize}px "Montserrat", sans-serif`;
        while (ctx.measureText(prizeStr).width > boxW - 36 && fontSize > 30) {
          fontSize -= 2;
          ctx.font = `900 ${fontSize}px "Montserrat", sans-serif`;
        }
        ctx.fillText(prizeStr, centerX, rectY + 108);
      } else {
        ctx.fillText('Sem acertadores na faixa principal', centerX, rectY + 56);
        ctx.fillStyle = '#fde047';
        ctx.font = '800 24px "Montserrat", sans-serif';
        ctx.fillText('Estimativa não informada na fonte', centerX, rectY + 104);
      }
      ctx.restore();
    } else if (data.situacaoPremio === 'premiado') {
      const faixaTitle =
        mainTier?.descricaoFaixa?.toUpperCase() || rules.mainTierDescription.toUpperCase();
      ctx.save();
      ctx.globalAlpha = titleAlpha;
      ctx.textAlign = 'center';
      ctx.shadowColor = 'rgba(251, 191, 36, 0.55)';
      ctx.shadowBlur = 16;
      ctx.fillStyle = '#fcd34d';
      ctx.font = '900 34px "Montserrat", sans-serif';
      ctx.fillText(`${faixaTitle}:`, centerX, boxY);
      ctx.restore();

      drawStarSparkle(ctx, centerX - 180, boxY - 12, 10, titleAlpha * 0.95);
      drawStarSparkle(ctx, centerX + 180, boxY - 12, 10, titleAlpha * 0.95);

      ctx.save();
      ctx.globalAlpha = boxAlpha;
      ctx.fillStyle = 'rgba(15, 5, 25, 0.48)';
      drawRoundRect(ctx, boxX, rectY, boxW, boxH, 24);
      ctx.fill();
      ctx.strokeStyle = 'rgba(253, 224, 71, 0.85)';
      ctx.lineWidth = 2.5;
      ctx.shadowColor = 'rgba(250, 204, 21, 0.6)';
      ctx.shadowBlur = 14;
      ctx.stroke();
      ctx.shadowBlur = 0;

      ctx.fillStyle = '#ffffff';
      ctx.font = '700 23px "Montserrat", sans-serif';
      ctx.textAlign = 'center';

      const winnersText =
        mainTier && mainTier.numeroDeGanhadores !== null
          ? `${mainTier.numeroDeGanhadores} ${
              mainTier.numeroDeGanhadores === 1 ? 'aposta ganhadora' : 'apostas ganhadoras'
            }`
          : 'Premiação confirmada';
      ctx.fillText(winnersText, centerX, rectY + 44);

      if (mainTier && mainTier.valorPremio !== null && mainTier.valorPremio > 0) {
        const prizeStr = formatBRL(mainTier.valorPremio);
        const prizeGrad = ctx.createLinearGradient(0, rectY + 60, 0, rectY + 122);
        prizeGrad.addColorStop(0, '#fef08a');
        prizeGrad.addColorStop(0.5, '#eab308');
        prizeGrad.addColorStop(1, '#ca8a04');
        ctx.fillStyle = prizeGrad;
        ctx.shadowColor = 'rgba(0, 0, 0, 0.5)';
        ctx.shadowBlur = 10;
        ctx.shadowOffsetY = 4;

        let fontSize = 52;
        ctx.font = `900 ${fontSize}px "Montserrat", sans-serif`;
        while (ctx.measureText(prizeStr).width > boxW - 36 && fontSize > 30) {
          fontSize -= 2;
          ctx.font = `900 ${fontSize}px "Montserrat", sans-serif`;
        }
        ctx.fillText(prizeStr, centerX, rectY + 108);
      } else {
        ctx.fillStyle = '#fde047';
        ctx.font = '800 24px "Montserrat", sans-serif';
        ctx.fillText('Valor não informado', centerX, rectY + 104);
      }
      ctx.restore();
    } else {
      ctx.save();
      ctx.globalAlpha = titleAlpha;
      ctx.textAlign = 'center';
      ctx.fillStyle = '#fcd34d';
      ctx.font = '900 32px "Montserrat", sans-serif';
      ctx.fillText('RATEIO OFICIAL', centerX, boxY);
      ctx.restore();

      ctx.save();
      ctx.globalAlpha = boxAlpha;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.56)';
      drawRoundRect(ctx, boxX, rectY, boxW, boxH, 24);
      ctx.fill();
      ctx.strokeStyle = 'rgba(253, 224, 71, 0.6)';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      ctx.font = '700 22px "Montserrat", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('Consulte as faixas de premiação', centerX, rectY + 56);
      ctx.fillStyle = '#fde047';
      ctx.font = '800 22px "Montserrat", sans-serif';
      ctx.fillText('nos canais oficiais da CAIXA', centerX, rectY + 100);
      ctx.restore();
    }

    const shimmerX = centerX - 280 + ((t * 150) % 560);
    drawStarSparkle(ctx, shimmerX, rectY + 152, 12, 0.9);
  }

  // 7. Confetes dourados nos momentos de comemoração
  const confettiStart = isLotofacil ? 18.0 : 6.0;
  if (t >= confettiStart) {
    const confAlpha = Math.min(1, (t - confettiStart) / 0.6);
    goldConfetti.forEach((c) => {
      c.y += c.speedY;
      c.rot += c.rotSpeed;
      if (c.y > LOGICAL_HEIGHT + 20) c.y = -20;
      const cx = c.x + Math.sin(t * c.swaySpeed + c.swayOffset) * 22;

      ctx.save();
      ctx.globalAlpha = confAlpha * 0.9;
      ctx.translate(cx, c.y);
      ctx.rotate(c.rot);
      ctx.scale(1, Math.cos(t * 5 + c.swayOffset));

      const cGrad = ctx.createLinearGradient(-c.w / 2, 0, c.w / 2, 0);
      cGrad.addColorStop(0, '#fde047');
      cGrad.addColorStop(0.5, '#f59e0b');
      cGrad.addColorStop(1, '#fef08a');
      ctx.fillStyle = cGrad;
      ctx.fillRect(-c.w / 2, -c.h / 2, c.w, c.h);
      ctx.restore();
    });
  }

  // 8. Mascote Robótico 3D Animado (8 fases de coreografia fiéis ao vídeo de referência)
  renderSortezinhaMascot(ctx, {
    t,
    duration: options.videoDuration,
    mouthOpen: options.mouthOpen,
    drawnNumbers: data.dezenas,
    showMascot: options.showMascot,
    customMascotImg: options.customMascotImg,
    mascotFaceCoords: options.mascotFaceCoords,
  });

  // 9. Legendas sincronizadas do roteiro informativo (opcional)
  if (options.showScriptCaptions) {
    const caption = getActiveCaption(options);
    drawWrappedCaption(ctx, caption, centerX, 1215, 610);
  }

  // 10. Área segura opcional
  drawSafeZoneOverlay(ctx, options.showSafeZone, options.isRecording);

  ctx.restore();

  return {
    revealedBallIndex: maxRevealed,
    shouldTriggerFanfare: triggerFanfare,
  };
}
