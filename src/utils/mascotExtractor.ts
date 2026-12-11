export interface MascotFaceCoords {
  eyeX: number;
  eyeY: number;
  mouthX: number;
  mouthY: number;
}

export interface ExtractedMascotResult {
  image: HTMLImageElement;
  faceCoords: MascotFaceCoords;
}

export const DEFAULT_FACE_COORDS: MascotFaceCoords = {
  eyeX: -20,
  eyeY: -44,
  mouthX: 0,
  mouthY: -17,
};

function detectVisorFeatures(imgData: ImageData, w: number, h: number): MascotFaceCoords {
  const d = imgData.data;
  let minX = w;
  let maxX = 0;
  let minY = h;
  let maxY = 0;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (d[(y * w + x) * 4 + 3] > 180) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  const maskW = Math.max(1, maxX - minX);
  const maskH = Math.max(1, maxY - minY);
  const drawH = 310;
  const drawW = drawH * (w / h);

  const goldPoints: Array<{ x: number; y: number }> = [];
  const searchYStart = Math.floor(minY + maskH * 0.22);
  const searchYEnd = Math.floor(minY + maskH * 0.52);
  const searchXStart = Math.floor(minX + maskW * 0.28);
  const searchXEnd = Math.floor(minX + maskW * 0.72);

  for (let y = searchYStart; y < searchYEnd; y++) {
    for (let x = searchXStart; x < searchXEnd; x++) {
      const i = (y * w + x) * 4;
      const r = d[i];
      const g = d[i + 1];
      const b = d[i + 2];
      const a = d[i + 3];
      if (a > 200 && r > 195 && g > 145 && b < 135) {
        goldPoints.push({ x, y });
      }
    }
  }

  if (goldPoints.length <= 15) {
    return { ...DEFAULT_FACE_COORDS };
  }

  const centerPxX = (minX + maxX) * 0.5;
  const ys = goldPoints.map((p) => p.y).sort((a, b) => a - b);
  const splitY = ys[Math.floor(ys.length * 0.72)];

  const leftEyePts = goldPoints.filter((p) => p.y < splitY && p.x < centerPxX - 4);
  const mouthPts = goldPoints.filter((p) => p.y >= splitY);

  const toCanvasX = (px: number) => (px / w - 0.5) * drawW;
  const toCanvasY = (py: number) => (py / h - 0.5) * drawH;

  const coords: MascotFaceCoords = { ...DEFAULT_FACE_COORDS };

  if (leftEyePts.length > 0) {
    const avgEX = leftEyePts.reduce((s, p) => s + p.x, 0) / leftEyePts.length;
    const avgEY = leftEyePts.reduce((s, p) => s + p.y, 0) / leftEyePts.length;
    coords.eyeX = toCanvasX(avgEX);
    coords.eyeY = toCanvasY(avgEY);
  }

  if (mouthPts.length > 0) {
    const avgMX = mouthPts.reduce((s, p) => s + p.x, 0) / mouthPts.length;
    const avgMY = mouthPts.reduce((s, p) => s + p.y, 0) / mouthPts.length;
    coords.mouthX = toCanvasX(avgMX);
    coords.mouthY = toCanvasY(avgMY);
  }

  return coords;
}

export function loadMascotImageFile(file: File): Promise<ExtractedMascotResult> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (ev) => {
      const img = new Image();
      img.onload = () => {
        resolve({ image: img, faceCoords: { ...DEFAULT_FACE_COORDS } });
      };
      img.onerror = () => reject(new Error('Não foi possível carregar a imagem selecionada.'));
      img.src = String(ev.target?.result || '');
    };
    reader.onerror = () => reject(new Error('Erro ao ler o arquivo de imagem.'));
    reader.readAsDataURL(file);
  });
}

export function extractMascotFromVideoFile(file: File): Promise<ExtractedMascotResult> {
  const videoUrl = URL.createObjectURL(file);
  return extractMascotFromVideoUrl(videoUrl, true);
}

export function extractMascotFromVideoUrl(
  videoUrl: string,
  revokeOnFinish = false,
): Promise<ExtractedMascotResult> {
  return new Promise((resolve, reject) => {
    const tempVideo = document.createElement('video');
    tempVideo.src = videoUrl;
    tempVideo.muted = true;
    tempVideo.playsInline = true;

    const cleanup = () => {
      if (revokeOnFinish) URL.revokeObjectURL(videoUrl);
    };

    tempVideo.onloadedmetadata = () => {
      tempVideo.currentTime = Math.min(1.6, tempVideo.duration * 0.08);
    };

    tempVideo.onerror = () => {
      cleanup();
      reject(new Error('Não foi possível abrir este vídeo para extração.'));
    };

    tempVideo.onseeked = () => {
      try {
        const vw = tempVideo.videoWidth;
        const vh = tempVideo.videoHeight;

        const cropW = Math.floor(vw * 0.56);
        const cropH = Math.floor(vh * 0.39);
        const cropX = Math.floor((vw - cropW) / 2);
        const cropY = Math.floor(vh * 0.56);

        const offCanvas = document.createElement('canvas');
        offCanvas.width = cropW;
        offCanvas.height = cropH;
        const offCtx = offCanvas.getContext('2d');
        if (!offCtx) {
          throw new Error('Contexto 2D indisponível.');
        }

        offCtx.drawImage(tempVideo, cropX, cropY, cropW, cropH, 0, 0, cropW, cropH);
        const imgData = offCtx.getImageData(0, 0, cropW, cropH);
        const d = imgData.data;

        const visited = new Uint8Array(cropW * cropH);
        const queue = new Int32Array(cropW * cropH);
        let head = 0;
        let tail = 0;

        const rowBgColors: Array<[number, number, number]> = new Array(cropH);
        for (let y = 0; y < cropH; y++) {
          let rSum = 0;
          let gSum = 0;
          let bSum = 0;
          let count = 0;
          [2, 5, cropW - 3, cropW - 6].forEach((sx) => {
            const safeX = Math.max(0, Math.min(cropW - 1, sx));
            const idx = (y * cropW + safeX) * 4;
            rSum += d[idx];
            gSum += d[idx + 1];
            bSum += d[idx + 2];
            count++;
          });
          rowBgColors[y] = [rSum / count, gSum / count, bSum / count];
        }

        const isBgColor = (x: number, y: number) => {
          const i = (y * cropW + x) * 4;
          const [bgR, bgG, bgB] = rowBgColors[y];
          const dr = d[i] - bgR;
          const dg = d[i + 1] - bgG;
          const db = d[i + 2] - bgB;
          return Math.sqrt(dr * dr + dg * dg + db * db) < 56;
        };

        for (let x = 0; x < cropW; x++) {
          const topIdx = x;
          const botIdx = (cropH - 1) * cropW + x;
          if (!visited[topIdx]) {
            visited[topIdx] = 1;
            queue[tail++] = topIdx;
          }
          if (!visited[botIdx] && isBgColor(x, cropH - 1)) {
            visited[botIdx] = 1;
            queue[tail++] = botIdx;
          }
        }
        for (let y = 0; y < cropH; y++) {
          const leftIdx = y * cropW;
          const rightIdx = y * cropW + (cropW - 1);
          if (!visited[leftIdx] && isBgColor(0, y)) {
            visited[leftIdx] = 1;
            queue[tail++] = leftIdx;
          }
          if (!visited[rightIdx] && isBgColor(cropW - 1, y)) {
            visited[rightIdx] = 1;
            queue[tail++] = rightIdx;
          }
        }

        while (head < tail) {
          const curr = queue[head++];
          const cx = curr % cropW;
          const cy = (curr / cropW) | 0;
          d[curr * 4 + 3] = 0;

          const neighbors = [
            cx > 0 ? curr - 1 : -1,
            cx < cropW - 1 ? curr + 1 : -1,
            cy > 0 ? curr - cropW : -1,
            cy < cropH - 1 ? curr + cropW : -1,
          ];
          for (let n = 0; n < 4; n++) {
            const nb = neighbors[n];
            if (nb >= 0 && !visited[nb]) {
              const nx = nb % cropW;
              const ny = (nb / cropW) | 0;
              if (isBgColor(nx, ny)) {
                visited[nb] = 1;
                queue[tail++] = nb;
              }
            }
          }
        }

        for (let y = 1; y < cropH - 1; y++) {
          for (let x = 1; x < cropW - 1; x++) {
            const idx = y * cropW + x;
            if (d[idx * 4 + 3] > 0) {
              let transparentNeighbors = 0;
              if (d[(idx - 1) * 4 + 3] === 0) transparentNeighbors++;
              if (d[(idx + 1) * 4 + 3] === 0) transparentNeighbors++;
              if (d[(idx - cropW) * 4 + 3] === 0) transparentNeighbors++;
              if (d[(idx + cropW) * 4 + 3] === 0) transparentNeighbors++;
              if (transparentNeighbors >= 2) {
                d[idx * 4 + 3] = 95;
              } else if (transparentNeighbors === 1) {
                d[idx * 4 + 3] = 190;
              }
            }
          }
        }

        offCtx.putImageData(imgData, 0, 0);
        const faceCoords = detectVisorFeatures(imgData, cropW, cropH);

        const extractedImg = new Image();
        extractedImg.onload = () => {
          URL.revokeObjectURL(videoUrl);
          resolve({ image: extractedImg, faceCoords });
        };
        extractedImg.onerror = () => {
          URL.revokeObjectURL(videoUrl);
          reject(new Error('Falha ao gerar imagem recortada do mascote.'));
        };
        extractedImg.src = offCanvas.toDataURL('image/png');
      } catch (err) {
        URL.revokeObjectURL(videoUrl);
        reject(err instanceof Error ? err : new Error('Erro ao extrair frame do vídeo.'));
      }
    };
  });
}
