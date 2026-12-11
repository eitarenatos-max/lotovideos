import { checkBackendAvailable } from '../services/caixaApi.ts';
import { audioEngine } from './audioEngine.ts';
import type { NormalizedLotteryData } from '../types/lottery.ts';

export interface ExportProgressInfo {
  phase: 'recording' | 'transcoding';
  percent: number;
  elapsedSec: number;
  totalSec: number;
}

export async function exportCanvasToMp4(
  canvas: HTMLCanvasElement,
  data: NormalizedLotteryData,
  durationSec: number,
  onRestartTimeline: () => void,
  onProgress: (info: ExportProgressInfo) => void,
  authToken?: string | null,
): Promise<{ filename: string; usedServerTranscode: boolean; format: 'mp4' | 'webm' }> {
  if (typeof canvas.captureStream !== 'function' || typeof MediaRecorder === 'undefined') {
    throw new Error(
      'Este navegador não suporta captura de vídeo em tempo real (MediaRecorder / captureStream).',
    );
  }

  const hasBackend = await checkBackendAvailable();

  await audioEngine.init();
  audioEngine.isRecording = true;

  const canvasStream = canvas.captureStream(30);
  const combinedTracks: MediaStreamTrack[] = [...canvasStream.getVideoTracks()];
  const audioTracks = audioEngine.getRecordingAudioTracks();
  if (audioTracks.length > 0) {
    combinedTracks.push(audioTracks[0]);
  }
  const combinedStream = new MediaStream(combinedTracks);

  // Em hospedagem estática (GitHub Pages), prioriza MP4 nativo H.264/AAC do navegador;
  // com servidor Node/FFmpeg ativo, grava VP9/VP8 para transcodificação padronizada.
  const mimeCandidates = hasBackend
    ? [
        'video/webm;codecs=vp9,opus',
        'video/webm;codecs=vp8,opus',
        'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
        'video/mp4;codecs=avc1,mp4a.40.2',
        'video/mp4',
        'video/webm',
      ]
    : [
        'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
        'video/mp4;codecs=avc1,mp4a.40.2',
        'video/mp4',
        'video/webm;codecs=vp9,opus',
        'video/webm;codecs=vp8,opus',
        'video/webm',
      ];
  const selectedMime = mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || '';

  const recorder = selectedMime
    ? new MediaRecorder(combinedStream, {
        mimeType: selectedMime,
        videoBitsPerSecond: 8000000,
      })
    : new MediaRecorder(combinedStream);

  const chunks: Blob[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) chunks.push(e.data);
  };

  onRestartTimeline();
  audioEngine.restartVoicePlayback();

  const recordedBlob = await new Promise<Blob>((resolve, reject) => {
    const startTs = performance.now();
    const progressTimer = window.setInterval(() => {
      const elapsed = Math.min(durationSec, (performance.now() - startTs) / 1000);
      onProgress({
        phase: 'recording',
        percent: Math.round((elapsed / durationSec) * 75),
        elapsedSec: Math.floor(elapsed),
        totalSec: Math.round(durationSec),
      });
    }, 150);

    recorder.onerror = () => {
      window.clearInterval(progressTimer);
      reject(new Error('Falha durante a captura do vídeo no navegador.'));
    };

    recorder.onstop = () => {
      window.clearInterval(progressTimer);
      resolve(new Blob(chunks, { type: selectedMime || 'video/webm' }));
    };

    recorder.start(200);
    window.setTimeout(() => {
      if (recorder.state === 'recording') {
        recorder.stop();
      }
    }, durationSec * 1000 + 250);
  }).finally(() => {
    audioEngine.isRecording = false;
    audioEngine.stopVoicePlayback();
  });

  const cleanName = data.nome.replace(/\s+/g, '');
  const cleanConcurso = data.numeroConcurso.trim() || 'manual';
  let finalBlob: Blob | null = null;
  let usedServerTranscode = false;
  let finalFormat: 'mp4' | 'webm' = 'mp4';

  if (hasBackend) {
    onProgress({
      phase: 'transcoding',
      percent: 82,
      elapsedSec: Math.round(durationSec),
      totalSec: Math.round(durationSec),
    });

    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/octet-stream',
      };
      if (authToken) {
        headers.Authorization = `Bearer ${authToken}`;
      }
      const resp = await fetch('./api/video/transcode', {
        method: 'POST',
        headers,
        body: recordedBlob,
      });

      if (resp.status === 401) {
        throw new Error('Sessão expirada. Entre novamente com sua senha para exportar MP4.');
      }

      if (resp.ok) {
        finalBlob = await resp.blob();
        usedServerTranscode = true;
        finalFormat = 'mp4';
      }
    } catch (err) {
      if (err instanceof Error && err.message.includes('Sessão expirada')) {
        throw err;
      }
      // Fallback below
    }
  }

  if (!finalBlob) {
    finalBlob = recordedBlob;
    finalFormat = selectedMime.includes('mp4') ? 'mp4' : 'webm';
  }

  const targetFilename = `Resultado_${cleanName}_Concurso_${cleanConcurso}_1080x1920.${finalFormat}`;

  onProgress({
    phase: 'transcoding',
    percent: 100,
    elapsedSec: Math.round(durationSec),
    totalSec: Math.round(durationSec),
  });

  const url = URL.createObjectURL(finalBlob);
  const link = document.createElement('a');
  link.href = url;
  link.download = targetFilename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 5000);

  return { filename: targetFilename, usedServerTranscode, format: finalFormat };
}
