import React from 'react';
import {
  Download,
  Lock,
  RotateCcw,
  ShieldCheck,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { VIDEO_HEIGHT, VIDEO_WIDTH } from '../utils/videoRenderer.ts';
import type { ExportProgressInfo } from '../utils/videoExporter.ts';

interface VideoPreviewStageProps {
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  clockText: string;
  durationSec: number;
  audioEnabled: boolean;
  showSafeZone: boolean;
  isRecording: boolean;
  exportProgress: ExportProgressInfo | null;
  canExport: boolean;
  validationReady: boolean;
  onToggleAudio: () => void;
  onToggleSafeZone: () => void;
  onRestartPreview: () => void;
  onStartExport: () => void;
  onGoToValidation: () => void;
}

export const VideoPreviewStage: React.FC<VideoPreviewStageProps> = ({
  canvasRef,
  clockText,
  durationSec,
  audioEnabled,
  showSafeZone,
  isRecording,
  exportProgress,
  canExport,
  validationReady,
  onToggleAudio,
  onToggleSafeZone,
  onRestartPreview,
  onStartExport,
  onGoToValidation,
}) => {
  return (
    <div className="w-full max-w-[390px] mx-auto bg-slate-900 border border-slate-800 rounded-2xl p-3.5 space-y-3.5">
      <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
        <span className="font-semibold text-slate-200 font-mono-num">
          1080×1920 · 9:16 · 30 FPS
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onToggleSafeZone}
            className={`min-h-[32px] px-2.5 py-1 rounded-lg border text-[11px] font-medium transition cursor-pointer ${
              showSafeZone
                ? 'border-amber-400/60 bg-amber-500/10 text-amber-300'
                : 'border-slate-700 bg-slate-800 text-slate-300 hover:text-white'
            }`}
          >
            {showSafeZone ? 'Margens: ON' : 'Margens: OFF'}
          </button>
          <span className="font-mono-num text-slate-300">{clockText}</span>
        </div>
      </div>

      {/* Canvas Vertical 9:16 */}
      <div className="relative w-full aspect-[9/16] rounded-xl overflow-hidden bg-black border border-slate-800">
        <canvas
          ref={canvasRef}
          width={VIDEO_WIDTH}
          height={VIDEO_HEIGHT}
          className="w-full h-full object-contain block"
        />
      </div>

      {/* Controles de prévia */}
      <div className="grid grid-cols-2 gap-2.5">
        <button
          type="button"
          onClick={onRestartPreview}
          disabled={isRecording}
          className="min-h-[44px] px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-50 border border-slate-700 text-xs font-semibold text-white inline-flex items-center justify-center gap-1.5 transition cursor-pointer"
        >
          <RotateCcw className="w-4 h-4" />
          Reiniciar Prévia
        </button>

        <button
          type="button"
          onClick={onToggleAudio}
          disabled={isRecording}
          className="min-h-[44px] px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-50 border border-slate-700 text-xs font-semibold text-slate-200 inline-flex items-center justify-center gap-1.5 transition cursor-pointer"
        >
          {audioEnabled ? (
            <>
              <Volume2 className="w-4 h-4 text-emerald-400" />
              Som Ativado
            </>
          ) : (
            <>
              <VolumeX className="w-4 h-4 text-slate-400" />
              Ativar Som
            </>
          )}
        </button>
      </div>

      {/* Botão de exportação MP4 bloqueado até conferência obrigatória */}
      {canExport ? (
        <button
          type="button"
          onClick={onStartExport}
          disabled={isRecording}
          className="w-full min-h-[48px] px-4 py-3 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-60 text-slate-950 font-bold text-sm inline-flex items-center justify-center gap-2 transition cursor-pointer"
        >
          <Download className="w-4 h-4" />
          {isRecording
            ? exportProgress?.phase === 'transcoding'
              ? 'Finalizando MP4 (H.264 / AAC)...'
              : `Gravando 1080×1920 (${Math.round(durationSec)}s)...`
            : `Gerar MP4 1080×1920 (${Math.round(durationSec)}s)`}
        </button>
      ) : (
        <button
          type="button"
          onClick={onGoToValidation}
          className="w-full min-h-[48px] px-4 py-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-amber-500/40 text-amber-300 font-semibold text-xs sm:text-sm inline-flex items-center justify-center gap-2 transition cursor-pointer"
        >
          {validationReady ? (
            <>
              <ShieldCheck className="w-4 h-4" />
              Confirmar conferência para liberar MP4
            </>
          ) : (
            <>
              <Lock className="w-4 h-4" />
              Conferência obrigatória pendente
            </>
          )}
        </button>
      )}

      {isRecording && exportProgress && (
        <div className="p-3 rounded-xl bg-slate-950 border border-amber-500/35 space-y-2">
          <div className="flex items-center justify-between text-xs font-mono-num">
            <span className="text-amber-300 font-semibold">
              {exportProgress.phase === 'transcoding'
                ? 'Convertendo H.264 + AAC...'
                : 'Capturando 30 FPS...'}
            </span>
            <span className="text-white">{exportProgress.percent}%</span>
          </div>
          <div className="w-full h-2 bg-slate-800 rounded-full overflow-hidden">
            <div
              className="h-full bg-amber-400 transition-all duration-150"
              style={{ width: `${exportProgress.percent}%` }}
            />
          </div>
          <p className="text-[11px] text-slate-400">
            Mantenha esta aba aberta até o download do MP4 iniciar.
          </p>
        </div>
      )}
    </div>
  );
};
