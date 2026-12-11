export type HandPose = 'relaxed' | 'open_present' | 'point_up' | 'thumbs_up' | 'wave';
export type EyeMode = 'normal' | 'blink' | 'happy_arc' | 'wide_surprise' | 'wink_left';

export interface MascotRenderState {
  t: number;
  duration: number;
  mouthOpen: number;
  drawnNumbers: string[];
  showMascot: boolean;
  customMascotImg: HTMLImageElement | null;
  mascotFaceCoords: { eyeX: number; eyeY: number; mouthX: number; mouthY: number };
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * clamp01(t);
}

function drawRoundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawSparkle(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  alpha: number,
  color = '#fef08a',
): void {
  if (alpha <= 0.02 || radius <= 0.5) return;
  ctx.save();
  ctx.globalAlpha = clamp01(alpha);
  ctx.translate(x, y);

  const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, radius * 2.4);
  glow.addColorStop(0, 'rgba(254, 240, 138, 0.95)');
  glow.addColorStop(0.45, 'rgba(250, 204, 21, 0.35)');
  glow.addColorStop(1, 'rgba(250, 204, 21, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, 0, radius * 2.4, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = color;
  ctx.beginPath();
  const spikes = 4;
  const outer = radius * 1.85;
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

function drawSegmentedHand(
  ctx: CanvasRenderingContext2D,
  side: 'left' | 'right',
  pose: HandPose,
  t: number,
): void {
  const dir = side === 'left' ? -1 : 1;

  ctx.save();
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 1.7;

  const drawPalm = (pw: number, ph: number) => {
    const palmGrad = ctx.createLinearGradient(-pw / 2, -ph / 2, pw / 2, ph / 2);
    palmGrad.addColorStop(0, '#ffffff');
    palmGrad.addColorStop(0.7, '#e2e8f0');
    palmGrad.addColorStop(1, '#cbd5e1');
    ctx.fillStyle = palmGrad;
    drawRoundRect(ctx, -pw / 2, -ph / 2, pw, ph, 8);
    ctx.fill();
    ctx.stroke();
  };

  const drawFingerSegment = (
    fx: number,
    fy: number,
    angle: number,
    length: number,
    width: number,
    curlBend = 0,
  ) => {
    ctx.save();
    ctx.translate(fx, fy);
    ctx.rotate(angle);
    const seg1 = length * 0.54;
    const seg2 = length * 0.46;

    ctx.fillStyle = '#f8fafc';
    drawRoundRect(ctx, -width / 2, -seg1, width, seg1, width / 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(-width * 0.4, -seg1 - 1, width * 0.8, 2);

    ctx.translate(0, -seg1);
    ctx.rotate(curlBend);
    ctx.fillStyle = '#ffffff';
    drawRoundRect(ctx, -width / 2, -seg2, width, seg2 + 1, width / 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  };

  if (pose === 'thumbs_up') {
    drawPalm(24, 24);
    for (let f = 0; f < 4; f++) {
      const fy = -9 + f * 6.0;
      ctx.fillStyle = '#f8fafc';
      drawRoundRect(ctx, dir * 2 - 7, fy, 14, 5.4, 2.7);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(dir * 2, fy + 0.8);
      ctx.lineTo(dir * 2, fy + 4.6);
      ctx.stroke();
    }
    drawFingerSegment(-dir * 4, -10, 0, 21, 8.5, 0.05 * dir);
    ctx.restore();
    return;
  }

  if (pose === 'point_up') {
    drawPalm(23, 23);
    drawFingerSegment(-dir * 5, -9, -0.04 * dir, 24, 6.2, 0.03 * dir);
    for (let f = 0; f < 3; f++) {
      const fx = dir * (1 + f * 4.5);
      drawFingerSegment(fx, -4, dir * 0.2, 10, 5.2, dir * 1.15);
    }
    drawFingerSegment(-dir * 9, 2, dir * 0.75, 13, 6.2, dir * 0.35);
    ctx.restore();
    return;
  }

  if (pose === 'wave' || pose === 'open_present') {
    drawPalm(24, 22);
    const spread = pose === 'wave' ? 0.24 : 0.16;
    const fingerCurl = Math.sin(t * 5.2) * 0.06;
    const offsets = [-8, -2.8, 2.8, 8];
    const lengths = [14.5, 17.5, 16.5, 13.5];

    offsets.forEach((ox, idx) => {
      const baseAngle = (idx - 1.5) * spread;
      drawFingerSegment(ox, -9, baseAngle, lengths[idx], 5.1, fingerCurl);
    });

    drawFingerSegment(-dir * 11, -1, -dir * 0.85, 14, 6.0, -dir * 0.15);
    ctx.restore();
    return;
  }

  drawPalm(22, 21);
  [-6, -1.5, 3, 7].forEach((ox, idx) => {
    drawFingerSegment(ox, -8, (idx - 1.5) * 0.09, 13.5, 5.0, 0.22);
  });
  drawFingerSegment(-dir * 10, 1, -dir * 0.6, 12, 5.6, 0.2);
  ctx.restore();
}

/**
 * Symmetric arm renderer: positive lift angles ALWAYS raise the arm UPWARD
 * for both left (viewer's left, -X) and right (viewer's right, +X) sides.
 */
function drawArticulatedArm(
  ctx: CanvasRenderingContext2D,
  side: 'left' | 'right',
  shoulderLift: number,
  elbowLift: number,
  handPose: HandPose,
  handTiltOffset: number,
  t: number,
): void {
  const dir = side === 'left' ? -1 : 1;
  const shoulderRot = -dir * shoulderLift;
  const elbowRot = -dir * elbowLift;

  ctx.save();
  ctx.translate(dir * 63, 32);
  ctx.rotate(shoulderRot);

  // Articulação do ombro verde-esmeralda com borda dourada
  const shoulderGrad = ctx.createRadialGradient(-3, -3, 2, 0, 0, 16);
  shoulderGrad.addColorStop(0, '#34d399');
  shoulderGrad.addColorStop(0.6, '#059669');
  shoulderGrad.addColorStop(1, '#064e3b');
  ctx.fillStyle = shoulderGrad;
  ctx.beginPath();
  ctx.arc(0, 0, 15.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#facc15';
  ctx.lineWidth = 2.6;
  ctx.stroke();

  // Braço superior branco perolado com detalhe verde
  ctx.fillStyle = '#f1f5f9';
  drawRoundRect(ctx, dir === -1 ? -22 : 0, -7.5, 22, 15, 7.5);
  ctx.fill();
  ctx.strokeStyle = '#059669';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Cotovelo articulado
  ctx.translate(dir * 22, 0);
  ctx.fillStyle = '#059669';
  ctx.beginPath();
  ctx.arc(0, 0, 8.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#fde047';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  ctx.rotate(elbowRot);

  // Antebraço metálico esmeralda
  const foreGrad = ctx.createLinearGradient(0, -9, 0, 9);
  foreGrad.addColorStop(0, '#34d399');
  foreGrad.addColorStop(0.5, '#059669');
  foreGrad.addColorStop(1, '#064e3b');
  ctx.fillStyle = foreGrad;
  drawRoundRect(ctx, dir === -1 ? -24 : 0, -8.5, 24, 17, 8);
  ctx.fill();

  // Punho dourado
  ctx.fillStyle = '#eab308';
  drawRoundRect(ctx, dir === -1 ? -30 : 20, -10, 10, 20, 4.5);
  ctx.fill();
  ctx.strokeStyle = '#fef08a';
  ctx.lineWidth = 1.3;
  ctx.stroke();

  // Mão robótica compensando a rotação para manter gestos verticais sempre legíveis
  ctx.translate(dir * 42, -1);
  ctx.rotate(-(shoulderRot + elbowRot) + handTiltOffset);
  drawSegmentedHand(ctx, side, handPose, t);

  ctx.restore();
}

export function computeMascotChoreography(t: number, duration: number) {
  const p = clamp01(t / Math.max(1, duration));

  let x = 360;
  let y = 1072;
  let scale = 0.94;

  // Fase 1 -> 2: entra pequeno na base e cresce suavemente para plano médio
  const introBlend = smoothstep(0.0, 0.1, p);
  scale = lerp(0.88, 1.04, introBlend);
  y = lerp(1088, 1060, introBlend);

  // Fase 4: movimentação corporal lateral
  const swayActive = smoothstep(0.42, 0.5, p) * (1 - smoothstep(0.6, 0.68, p));
  x += Math.sin(t * 3.1) * 14 * swayActive;

  // Fase 5: aproximação suave da câmera mantendo proporções
  const zoomBlend = smoothstep(0.6, 0.76, p);
  scale = lerp(scale, 1.32, zoomBlend);
  y = lerp(y, 1106, zoomBlend);

  // Flutuação contínua sutil
  const hoverY = Math.sin(t * 2.9) * 6.5;
  y += hoverY;

  let headTilt = Math.sin(t * 2.1) * 0.04;

  // Ângulos positivos = braços erguidos para cima simetricamente
  let leftLift = -0.22 + Math.sin(t * 2.6) * 0.05;
  let leftElbow = -0.15 + Math.cos(t * 2.6) * 0.05;
  let rightLift = -0.22 - Math.sin(t * 2.6) * 0.05;
  let rightElbow = -0.15 - Math.cos(t * 2.6) * 0.05;
  let leftPose: HandPose = 'relaxed';
  let rightPose: HandPose = 'relaxed';
  let leftHandTilt = -0.25;
  let rightHandTilt = 0.25;

  if (p >= 0.08 && p < 0.26) {
    // Primeira interação: abre os dois braços em gesto de apresentação
    const openT = smoothstep(0.08, 0.16, p) * (1 - smoothstep(0.22, 0.26, p) * 0.25);
    leftLift = lerp(-0.2, 0.32, openT);
    leftElbow = lerp(-0.15, 0.24, openT);
    rightLift = lerp(-0.2, 0.32, openT);
    rightElbow = lerp(-0.15, 0.24, openT);
    leftPose = 'open_present';
    rightPose = 'open_present';
    leftHandTilt = -0.35 * openT;
    rightHandTilt = 0.35 * openT;
    headTilt = Math.sin(t * 2.5) * 0.06 + 0.04 * openT;
  } else if (p >= 0.26 && p < 0.5) {
    // Gestos de comemoração: mão direita aponta indicador para cima anunciando boa notícia
    const celebT = smoothstep(0.26, 0.33, p);
    rightLift = lerp(-0.1, 0.55, celebT) + Math.sin(t * 5.2) * 0.07;
    rightElbow = lerp(-0.1, 0.48, celebT);
    rightPose = 'point_up';
    rightHandTilt = 0.05;

    leftLift = -0.32 + Math.sin(t * 4.4) * 0.06;
    leftElbow = -0.2;
    leftPose = 'relaxed';
    leftHandTilt = -0.15;
    headTilt = -0.04 + Math.sin(t * 3.4) * 0.04;
  } else if (p >= 0.5 && p < 0.72) {
    // Movimentação corporal e energia positiva antes da aproximação
    const sway = Math.sin(t * 4.2);
    leftLift = 0.18 + sway * 0.14;
    leftElbow = 0.16 + sway * 0.1;
    rightLift = 0.18 - sway * 0.14;
    rightElbow = 0.16 - sway * 0.1;
    leftPose = 'open_present';
    rightPose = 'open_present';
    leftHandTilt = -0.2;
    rightHandTilt = 0.2;
  } else if (p >= 0.72) {
    // Gestos finais & Encerramento: joinha com a esquerda (lado esquerdo do vídeo) e aceno com a direita
    const finalT = smoothstep(0.72, 0.8, p);
    leftLift = lerp(0.0, 0.14, finalT) + Math.sin(t * 3.6) * 0.05;
    leftElbow = lerp(0.0, 0.18, finalT);
    leftPose = 'thumbs_up';
    leftHandTilt = 0.02;

    rightLift = lerp(0.0, 0.42, finalT) + Math.sin(t * 6.5) * 0.14;
    rightElbow = lerp(0.0, 0.46, finalT) + Math.cos(t * 6.5) * 0.1;
    rightPose = 'wave';
    rightHandTilt = Math.sin(t * 7.2) * 0.16;

    headTilt = Math.sin(t * 2.2) * 0.04 - (p > 0.91 ? 0.055 : 0);
  }

  let eyeMode: EyeMode = 'normal';
  const blinkCycle = t % 3.4;
  if (blinkCycle > 3.22 && blinkCycle < 3.38) {
    eyeMode = 'blink';
  }
  if (p >= 0.1 && p < 0.2) {
    eyeMode = 'happy_arc';
  } else if (p >= 0.28 && p < 0.42) {
    eyeMode = 'wide_surprise';
  } else if (p >= 0.78 && p < 0.86) {
    eyeMode = 'happy_arc';
  } else if (p >= 0.91 && p <= 0.99) {
    eyeMode = 'wink_left';
  }

  return {
    x,
    y,
    scale,
    headTilt,
    leftLift,
    leftElbow,
    rightLift,
    rightElbow,
    leftPose,
    rightPose,
    leftHandTilt,
    rightHandTilt,
    eyeMode,
    isForeground: p >= 0.66,
    celebrationBoost: p >= 0.28 ? 1 : 0,
    p,
  };
}

export function renderSortezinhaMascot(
  ctx: CanvasRenderingContext2D,
  state: MascotRenderState,
): void {
  if (!state.showMascot) return;

  const { t, duration, mouthOpen, drawnNumbers, customMascotImg, mascotFaceCoords } = state;
  const choreo = computeMascotChoreography(t, duration);

  ctx.save();
  ctx.translate(choreo.x, choreo.y);
  ctx.scale(choreo.scale, choreo.scale);

  if (customMascotImg && customMascotImg.complete && customMascotImg.naturalWidth > 0) {
    const talkSquashX = 1 + mouthOpen * 0.03;
    const talkSquashY = 1 - mouthOpen * 0.02;
    ctx.rotate(choreo.headTilt);
    ctx.scale(talkSquashX, talkSquashY);

    const aspect = customMascotImg.naturalWidth / customMascotImg.naturalHeight;
    const drawH = 310;
    const drawW = drawH * aspect;
    ctx.drawImage(customMascotImg, -drawW / 2, -drawH / 2, drawW, drawH);

    const { eyeX, eyeY, mouthX, mouthY } = mascotFaceCoords;
    if (choreo.eyeMode === 'wink_left') {
      ctx.save();
      ctx.fillStyle = '#18181b';
      ctx.beginPath();
      ctx.ellipse(eyeX, eyeY, 17, 15, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.shadowColor = '#facc15';
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.arc(eyeX, eyeY - 2, 11, Math.PI * 0.12, Math.PI * 0.88);
      ctx.stroke();
      ctx.restore();
      drawSparkle(ctx, eyeX - 28, eyeY - 14, 15, 0.95);
    }

    if (mouthOpen > 0.15) {
      ctx.save();
      ctx.fillStyle = '#18181b';
      ctx.beginPath();
      ctx.ellipse(mouthX, mouthY, 15, 9, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fde047';
      ctx.shadowColor = '#facc15';
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.ellipse(mouthX, mouthY, 11 + mouthOpen * 4, 3 + mouthOpen * 6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    ctx.restore();
    return;
  }

  // Partículas douradas orbitando discretamente ao redor do personagem
  for (let i = 0; i < 6; i++) {
    const angle = t * 0.9 + (i * Math.PI) / 3;
    const px = Math.cos(angle) * 112;
    const py = -10 + Math.sin(angle * 1.4) * 76;
    const pAlpha = 0.35 + 0.35 * Math.sin(t * 3.5 + i);
    drawSparkle(ctx, px, py, 3.8 + (i % 2) * 1.6, pAlpha, '#fde047');
  }

  // 1. Sombra suave de contato no plano médio/baixo
  if (!choreo.isForeground) {
    const shadowGrad = ctx.createRadialGradient(0, 152, 8, 0, 152, 95);
    shadowGrad.addColorStop(0, 'rgba(0, 0, 0, 0.56)');
    shadowGrad.addColorStop(0.6, 'rgba(0, 0, 0, 0.22)');
    shadowGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = shadowGrad;
    ctx.beginPath();
    ctx.ellipse(0, 152, 92, 18, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // 2. Pernas pequenas, articuladas e metálicas + pés compactos
  ctx.save();
  const legGrad = ctx.createLinearGradient(-44, 94, -14, 134);
  legGrad.addColorStop(0, '#047857');
  legGrad.addColorStop(0.5, '#10b981');
  legGrad.addColorStop(1, '#064e3b');

  [-45, 17].forEach((lx) => {
    ctx.fillStyle = legGrad;
    drawRoundRect(ctx, lx, 94, 28, 34, 12);
    ctx.fill();
    ctx.strokeStyle = '#eab308';
    ctx.lineWidth = 2.2;
    ctx.stroke();

    ctx.fillStyle = '#fde047';
    drawRoundRect(ctx, lx + 4, 102, 20, 5.5, 2.7);
    ctx.fill();
  });

  const bootGrad = ctx.createLinearGradient(0, 122, 0, 148);
  bootGrad.addColorStop(0, '#ffffff');
  bootGrad.addColorStop(0.7, '#e2e8f0');
  bootGrad.addColorStop(1, '#94a3b8');

  [-52, 12].forEach((bx) => {
    ctx.fillStyle = bootGrad;
    drawRoundRect(ctx, bx, 122, 40, 23, 11);
    ctx.fill();
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = '#eab308';
    drawRoundRect(ctx, bx + 2, 140, 36, 5.5, 2.5);
    ctx.fill();
  });
  ctx.restore();

  // 3. Corpo compacto arredondado (armadura verde-esmeralda + branco + prata + dourado)
  ctx.save();
  const torsoGrad = ctx.createRadialGradient(-24, 34, 10, 0, 56, 82);
  torsoGrad.addColorStop(0, '#34d399');
  torsoGrad.addColorStop(0.42, '#059669');
  torsoGrad.addColorStop(0.84, '#065f46');
  torsoGrad.addColorStop(1, '#022c22');

  ctx.fillStyle = torsoGrad;
  drawRoundRect(ctx, -60, 14, 120, 92, 40);
  ctx.fill();
  ctx.strokeStyle = '#facc15';
  ctx.lineWidth = 3.5;
  ctx.stroke();

  // Reflexo metálico sutil na armadura
  ctx.fillStyle = '#f8fafc';
  drawRoundRect(ctx, -55, 28, 10, 52, 5);
  ctx.fill();
  drawRoundRect(ctx, 45, 28, 10, 52, 5);
  ctx.fill();

  ctx.fillStyle = '#eab308';
  drawRoundRect(ctx, -46, 96, 92, 8, 4);
  ctx.fill();

  // Cápsula circular transparente no centro do peito com acabamento dourado
  const ringGrad = ctx.createLinearGradient(-40, 22, 40, 98);
  ringGrad.addColorStop(0, '#fef08a');
  ringGrad.addColorStop(0.35, '#eab308');
  ringGrad.addColorStop(0.7, '#a16207');
  ringGrad.addColorStop(1, '#fde047');

  ctx.fillStyle = ringGrad;
  ctx.beginPath();
  ctx.arc(0, 60, 41.5, 0, Math.PI * 2);
  ctx.fill();

  const domeGrad = ctx.createRadialGradient(-10, 46, 4, 0, 60, 35);
  domeGrad.addColorStop(0, 'rgba(255, 255, 255, 0.96)');
  domeGrad.addColorStop(0.65, 'rgba(241, 245, 249, 0.92)');
  domeGrad.addColorStop(1, 'rgba(203, 213, 225, 0.95)');
  ctx.fillStyle = domeGrad;
  ctx.beginPath();
  ctx.arc(0, 60, 34.5, 0, Math.PI * 2);
  ctx.fill();

  // Bolinhas coloridas numeradas flutuando dentro da cápsula
  const validNums = drawnNumbers.filter((d) => /^\d{1,2}$/.test(d.trim()));
  const bellyBalls = [
    { fallback: '07', bg: '#16a34a', bx: -14, by: 45, r: 9.8, phase: 0.0 },
    { fallback: '60', bg: '#db2777', bx: 14, by: 44, r: 9.2, phase: 1.2 },
    { fallback: '13', bg: '#2563eb', bx: 1, by: 60, r: 10.6, phase: 2.4 },
    { fallback: '54', bg: '#dc2626', bx: -17, by: 66, r: 9.4, phase: 3.6 },
    { fallback: '34', bg: '#eab308', bx: 16, by: 68, r: 9.6, phase: 4.8 },
    { fallback: '21', bg: '#1d4ed8', bx: -4, by: 79, r: 9.0, phase: 5.5 },
  ];

  bellyBalls.forEach((b, idx) => {
    const label = validNums[idx] ? validNums[idx].padStart(2, '0') : b.fallback;
    const orbitX = Math.sin(t * 2.1 + b.phase) * 3.4;
    const orbitY = Math.cos(t * 2.5 + b.phase) * 3.0;

    ctx.save();
    ctx.translate(b.bx + orbitX, b.by + orbitY);
    ctx.fillStyle = b.bg;
    ctx.beginPath();
    ctx.arc(0, 0, b.r, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(0, 0, b.r * 0.64, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#0f172a';
    ctx.font = `900 ${Math.round(b.r * 0.74)}px "Montserrat", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, 0, 0.5);
    ctx.restore();
  });

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.88)';
  ctx.lineWidth = 3.2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(0, 60, 27, Math.PI * 1.15, Math.PI * 1.55);
  ctx.stroke();
  ctx.restore();

  // 4. Braços articulados e mãos robóticas com dedos segmentados
  drawArticulatedArm(
    ctx,
    'left',
    choreo.leftLift,
    choreo.leftElbow,
    choreo.leftPose,
    choreo.leftHandTilt,
    t,
  );
  drawArticulatedArm(
    ctx,
    'right',
    choreo.rightLift,
    choreo.rightElbow,
    choreo.rightPose,
    choreo.rightHandTilt,
    t,
  );

  // Partículas luminosas acompanhando os gestos comemorativos
  if (choreo.celebrationBoost > 0) {
    const pPulse = 0.5 + 0.5 * Math.sin(t * 6);
    drawSparkle(ctx, -112, -4 + Math.sin(t * 4) * 8, 9 * pPulse, 0.75);
    drawSparkle(ctx, 114, -14 + Math.cos(t * 4.5) * 8, 10 * pPulse, 0.85);
  }

  // 5. Cabeça grande arredondada + Antena dourada com Trevo Verde-Esmeralda
  ctx.save();
  ctx.translate(0, -34);
  ctx.rotate(choreo.headTilt);

  const stemGrad = ctx.createLinearGradient(-4, -52, 4, -84);
  stemGrad.addColorStop(0, '#a16207');
  stemGrad.addColorStop(0.5, '#fef08a');
  stemGrad.addColorStop(1, '#eab308');
  ctx.fillStyle = stemGrad;
  drawRoundRect(ctx, -3.5, -83, 7, 33, 3.5);
  ctx.fill();

  ctx.fillStyle = '#facc15';
  ctx.beginPath();
  ctx.ellipse(0, -53, 17, 6.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#a16207';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  const cloverAngle = Math.sin(t * 2.4) * 0.12;
  ctx.save();
  ctx.translate(0, -93);
  ctx.rotate(cloverAngle);
  [
    [-8.8, -8.8],
    [8.8, -8.8],
    [-8.8, 8.8],
    [8.8, 8.8],
  ].forEach(([lx, ly]) => {
    const emeraldLeafGrad = ctx.createRadialGradient(lx - 3, ly - 3, 1, lx, ly, 12);
    emeraldLeafGrad.addColorStop(0, '#86efac');
    emeraldLeafGrad.addColorStop(0.45, '#10b981');
    emeraldLeafGrad.addColorStop(0.85, '#047857');
    emeraldLeafGrad.addColorStop(1, '#064e3b');

    ctx.fillStyle = emeraldLeafGrad;
    ctx.beginPath();
    ctx.arc(lx, ly, 10.6, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 1.2;
    ctx.stroke();
  });
  ctx.fillStyle = '#bbf7d0';
  ctx.beginPath();
  ctx.arc(0, 0, 4.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  [-90, 70].forEach((ex, i) => {
    const earGrad = ctx.createLinearGradient(ex, -25, ex + 20, 23);
    earGrad.addColorStop(0, '#10b981');
    earGrad.addColorStop(0.5, '#059669');
    earGrad.addColorStop(1, '#064e3b');
    ctx.fillStyle = earGrad;
    drawRoundRect(ctx, ex, -25, 20, 48, 10);
    ctx.fill();
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 2.6;
    ctx.stroke();

    ctx.fillStyle = '#f8fafc';
    drawRoundRect(ctx, i === 0 ? ex - 3 : ex + 18, -18, 5, 34, 2.5);
    ctx.fill();

    ctx.fillStyle = '#fde047';
    drawRoundRect(ctx, i === 0 ? ex - 7 : ex + 22, -13, 4.5, 24, 2.2);
    ctx.fill();
  });

  const helmetGrad = ctx.createLinearGradient(0, -56, 0, 44);
  helmetGrad.addColorStop(0, '#ffffff');
  helmetGrad.addColorStop(0.75, '#f1f5f9');
  helmetGrad.addColorStop(1, '#cbd5e1');

  ctx.fillStyle = helmetGrad;
  drawRoundRect(ctx, -78, -55, 156, 98, 44);
  ctx.fill();
  ctx.strokeStyle = '#facc15';
  ctx.lineWidth = 3.5;
  ctx.stroke();

  ctx.save();
  drawRoundRect(ctx, -78, -55, 156, 98, 44);
  ctx.clip();

  const crownGrad = ctx.createLinearGradient(0, -56, 0, -18);
  crownGrad.addColorStop(0, '#34d399');
  crownGrad.addColorStop(0.55, '#059669');
  crownGrad.addColorStop(1, '#064e3b');
  ctx.fillStyle = crownGrad;
  ctx.beginPath();
  ctx.moveTo(-82, -58);
  ctx.lineTo(82, -58);
  ctx.lineTo(82, -26);
  ctx.quadraticCurveTo(35, -34, 18, -22);
  ctx.quadraticCurveTo(0, -15, -18, -22);
  ctx.quadraticCurveTo(-35, -34, -82, -26);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  ctx.strokeStyle = '#eab308';
  ctx.lineWidth = 4;
  drawRoundRect(ctx, -64, -41, 128, 74, 31);
  ctx.stroke();

  const visorGrad = ctx.createLinearGradient(0, -40, 0, 32);
  visorGrad.addColorStop(0, '#27272a');
  visorGrad.addColorStop(0.5, '#18181b');
  visorGrad.addColorStop(1, '#09090b');
  ctx.fillStyle = visorGrad;
  drawRoundRect(ctx, -62, -39, 124, 70, 29);
  ctx.fill();

  ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
  drawRoundRect(ctx, -48, -34, 96, 15, 7.5);
  ctx.fill();

  const browRaise =
    -mouthOpen * 4 -
    (choreo.eyeMode === 'wide_surprise' ? 3 : 0) -
    (choreo.eyeMode === 'wink_left' ? 2 : 0);
  ctx.strokeStyle = '#fde047';
  ctx.lineWidth = 3.8;
  ctx.lineCap = 'round';
  ctx.shadowColor = '#facc15';
  ctx.shadowBlur = 11;

  ctx.beginPath();
  ctx.arc(-28, -21 + browRaise, 12.5, Math.PI * 1.15, Math.PI * 1.85);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(28, -21 + browRaise, 12.5, Math.PI * 1.15, Math.PI * 1.85);
  ctx.stroke();

  if (choreo.eyeMode === 'blink') {
    ctx.strokeStyle = '#fef08a';
    ctx.lineWidth = 4.8;
    [-28, 28].forEach((ox) => {
      ctx.beginPath();
      ctx.moveTo(ox - 13, -3);
      ctx.lineTo(ox + 13, -3);
      ctx.stroke();
    });
  } else if (choreo.eyeMode === 'wink_left') {
    ctx.strokeStyle = '#fef08a';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(-28, -3, 14, Math.PI * 0.1, Math.PI * 0.9);
    ctx.stroke();

    ctx.lineWidth = 4.6;
    ctx.beginPath();
    ctx.arc(28, -4, 15, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(28, -4, 10.5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.arc(32, -8, 5.2, 0, Math.PI * 2);
    ctx.fill();
  } else if (choreo.eyeMode === 'happy_arc') {
    ctx.strokeStyle = '#fef08a';
    ctx.lineWidth = 5.2;
    [-28, 28].forEach((ox) => {
      ctx.beginPath();
      ctx.arc(ox, -1, 14, Math.PI * 1.1, Math.PI * 1.9);
      ctx.stroke();
    });
  } else {
    const radiusBoost = choreo.eyeMode === 'wide_surprise' ? 2.2 : 0;
    [-28, 28].forEach((ox) => {
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 4.6;
      ctx.beginPath();
      ctx.arc(ox, -4, 15 + radiusBoost, 0, Math.PI * 2);
      ctx.stroke();

      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(ox, -4, 10.5 + radiusBoost * 0.7, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(ox + 4, -8, 5.2 + radiusBoost * 0.35, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  const isWideSmile = choreo.eyeMode === 'happy_arc' || choreo.eyeMode === 'wink_left';
  const mWidth = 19 + mouthOpen * 7 + (isWideSmile ? 3 : 0);
  const mHeight = 6 + mouthOpen * 12;
  ctx.fillStyle = '#fde047';
  ctx.beginPath();
  if (choreo.eyeMode === 'wide_surprise' && mouthOpen < 0.25) {
    ctx.ellipse(0, 15, 11, 12, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (mouthOpen < 0.15) {
    ctx.arc(0, 10, isWideSmile ? 18.5 : 16.5, 0.06 * Math.PI, 0.94 * Math.PI);
    ctx.closePath();
    ctx.fill();
  } else {
    ctx.ellipse(0, 15, mWidth, mHeight, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f59e0b';
    ctx.beginPath();
    ctx.ellipse(0, 15 + mHeight * 0.35, mWidth * 0.65, mHeight * 0.45, 0, 0, Math.PI);
    ctx.fill();
  }

  ctx.shadowBlur = 0;
  ctx.strokeStyle = 'rgba(24, 24, 27, 0.35)';
  ctx.lineWidth = 1;
  for (let gx = -22; gx <= 22; gx += 4) {
    ctx.beginPath();
    ctx.moveTo(gx, 6);
    ctx.lineTo(gx, 28);
    ctx.stroke();
  }
  for (let gy = 8; gy <= 26; gy += 4) {
    ctx.beginPath();
    ctx.moveTo(-24, gy);
    ctx.lineTo(24, gy);
    ctx.stroke();
  }
  ctx.restore();

  if (!choreo.isForeground) {
    ctx.save();
    ctx.translate(0, 134);
    ctx.fillStyle = '#064e3b';
    drawRoundRect(ctx, -96, -16, 192, 34, 17);
    ctx.fill();
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 2.8;
    ctx.stroke();

    ctx.font = '900 20px "Montserrat", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#022c22';
    ctx.fillText('SORTEZINHA', 0, 3.5);

    const textGoldGrad = ctx.createLinearGradient(0, -10, 0, 10);
    textGoldGrad.addColorStop(0, '#fef9c3');
    textGoldGrad.addColorStop(0.5, '#facc15');
    textGoldGrad.addColorStop(1, '#ca8a04');
    ctx.fillStyle = textGoldGrad;
    ctx.fillText('SORTEZINHA', 0, 1);
    ctx.restore();
  }

  if (choreo.eyeMode === 'wink_left') {
    drawSparkle(ctx, -56, -42, 16, 0.95);
  }

  ctx.restore();
}
