import React, { useEffect, useState } from 'react';
import {
  Bot,
  Captions,
  Film,
  Image as ImageIcon,
  Mic,
  RotateCcw,
  Sparkles,
  Square,
  Volume2,
} from 'lucide-react';
import type { NarrationScript, ScriptTone } from '../types/lottery.ts';

interface ScriptAndMascotPanelProps {
  script: NarrationScript;
  onChangeTone: (tone: ScriptTone) => void;
  onUpdateSceneText: (sceneId: string, text: string) => void;
  onRegenerateScript: () => void;
  bgVolume: number;
  onChangeBgVolume: (vol: number) => void;
  customVoiceName: string | null;
  onUploadCustomVoice: (file: File) => void;
  onClearCustomVoice: () => void;
  showMascot: boolean;
  onToggleMascot: (show: boolean) => void;
  showScriptCaptions: boolean;
  onToggleCaptions: (show: boolean) => void;
  mascotStatus: string;
  onExtractMascotFromVideo: (file: File) => void;
  onUseReferenceVideo: () => void;
  onUploadMascotImage: (file: File) => void;
  onResetNativeMascot: () => void;
}

export const ScriptAndMascotPanel: React.FC<ScriptAndMascotPanelProps> = ({
  script,
  onChangeTone,
  onUpdateSceneText,
  onRegenerateScript,
  bgVolume,
  onChangeBgVolume,
  customVoiceName,
  onUploadCustomVoice,
  onClearCustomVoice,
  showMascot,
  onToggleMascot,
  showScriptCaptions,
  onToggleCaptions,
  mascotStatus,
  onExtractMascotFromVideo,
  onUseReferenceVideo,
  onUploadMascotImage,
  onResetNativeMascot,
}) => {
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [selectedVoiceURI, setSelectedVoiceURI] = useState('');
  const [speechRate, setSpeechRate] = useState(1.05);
  const [isSpeaking, setIsSpeaking] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const loadVoices = () => {
      const list = window.speechSynthesis.getVoices();
      const ptVoices = list.filter((v) => v.lang.toLowerCase().startsWith('pt'));
      const finalList = ptVoices.length > 0 ? ptVoices : list;
      setVoices(finalList);
      if (!selectedVoiceURI && finalList.length > 0) {
        setSelectedVoiceURI(finalList[0].voiceURI);
      }
    };
    loadVoices();
    window.speechSynthesis.onvoiceschanged = loadVoices;
    return () => {
      window.speechSynthesis.onvoiceschanged = null;
    };
  }, [selectedVoiceURI]);

  const handlePreviewSpeech = () => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    if (isSpeaking) {
      setIsSpeaking(false);
      return;
    }

    const utterance = new SpeechSynthesisUtterance(script.fullText);
    utterance.lang = 'pt-BR';
    utterance.rate = speechRate;
    const matched = voices.find((v) => v.voiceURI === selectedVoiceURI);
    if (matched) utterance.voice = matched;
    utterance.onend = () => setIsSpeaking(false);
    utterance.onerror = () => setIsSpeaking(false);
    setIsSpeaking(true);
    window.speechSynthesis.speak(utterance);
  };

  return (
    <div className="space-y-6">
      {/* 1. Roteiro Informativo Próprio */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-white">Roteiro Informativo Próprio</h2>
            <p className="text-xs text-slate-400">
              Gerado exclusivamente com os dados preenchidos, pronto para edição.
            </p>
          </div>
          <button
            type="button"
            onClick={onRegenerateScript}
            className="min-h-[36px] px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-amber-300 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Atualizar do resultado
          </button>
        </div>

        <div className="grid grid-cols-3 gap-2">
          {(
            [
              { id: 'informativo', label: 'Informativo' },
              { id: 'direto', label: 'Direto' },
              { id: 'detalhado', label: 'Detalhado' },
            ] as Array<{ id: ScriptTone; label: string }>
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => onChangeTone(t.id)}
              className={`min-h-[42px] px-3 py-2 rounded-xl border text-xs font-semibold transition cursor-pointer ${
                script.tone === t.id
                  ? 'border-amber-400 bg-amber-500/15 text-amber-300'
                  : 'border-slate-800 bg-slate-950 text-slate-300 hover:border-slate-700'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="space-y-2.5">
          {script.scenes.map((scene) => (
            <div
              key={scene.id}
              className="rounded-xl border border-slate-800 bg-slate-950 p-3 space-y-1.5"
            >
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-white">{scene.title}</span>
                <span className="font-mono-num text-slate-400">{scene.timeRange}</span>
              </div>
              <textarea
                rows={2}
                value={scene.text}
                onChange={(e) => onUpdateSceneText(scene.id, e.target.value)}
                className="w-full p-2.5 rounded-lg bg-slate-900 border border-slate-800 text-xs sm:text-sm text-slate-100 focus:outline-none focus:border-amber-400 resize-y"
              />
            </div>
          ))}
        </div>

        <div className="flex items-center justify-between p-3 rounded-xl border border-slate-800 bg-slate-950">
          <div className="flex items-center gap-2.5">
            <Captions className="w-4 h-4 text-sky-400" />
            <div>
              <span className="text-xs font-semibold text-white block">
                Legendas do roteiro no vídeo
              </span>
              <span className="text-[11px] text-slate-400">
                Exibe o texto sincronizado na base do vídeo 9:16
              </span>
            </div>
          </div>
          <input
            type="checkbox"
            checked={showScriptCaptions}
            onChange={(e) => onToggleCaptions(e.target.checked)}
            className="w-5 h-5 accent-sky-400 rounded cursor-pointer"
          />
        </div>
      </div>

      {/* 2. Narração Personalizável e Trilha Sonora */}
      <div className="space-y-4 pt-4 border-t border-slate-800">
        <h3 className="text-sm font-bold text-white">Narração Personalizável e Áudio</h3>

        <div className="rounded-xl border border-slate-800 bg-slate-950 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
              <Mic className="w-4 h-4 text-amber-400" />
              Locução em áudio (MP3 / WAV para dublagem e AAC)
            </span>
            {customVoiceName && (
              <button
                type="button"
                onClick={onClearCustomVoice}
                className="text-xs text-red-300 hover:text-red-200 cursor-pointer"
              >
                Remover locução
              </button>
            )}
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
            <label className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-amber-300 inline-flex items-center justify-center gap-2 cursor-pointer">
              <Mic className="w-4 h-4" />
              <span>{customVoiceName ? `Arquivo: ${customVoiceName}` : 'Carregar Locução MP3/WAV'}</span>
              <input
                type="file"
                accept="audio/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) onUploadCustomVoice(file);
                }}
              />
            </label>

            {typeof window !== 'undefined' && 'speechSynthesis' in window && (
              <button
                type="button"
                onClick={handlePreviewSpeech}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-sky-600/20 hover:bg-sky-600/30 border border-sky-500/40 text-xs font-semibold text-sky-200 inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                {isSpeaking ? <Square className="w-3.5 h-3.5" /> : <Volume2 className="w-4 h-4" />}
                {isSpeaking ? 'Parar Leitura' : 'Ouvir Roteiro (Voz Navegador)'}
              </button>
            )}
          </div>

          {voices.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Voz da prévia</label>
                <select
                  value={selectedVoiceURI}
                  onChange={(e) => setSelectedVoiceURI(e.target.value)}
                  className="w-full min-h-[40px] px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white focus:outline-none focus:border-sky-400"
                >
                  {voices.map((v) => (
                    <option key={v.voiceURI} value={v.voiceURI}>
                      {v.name} ({v.lang})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1 font-mono-num">
                  Velocidade da leitura: {speechRate.toFixed(2)}x
                </label>
                <input
                  type="range"
                  min={0.8}
                  max={1.35}
                  step={0.05}
                  value={speechRate}
                  onChange={(e) => setSpeechRate(Number(e.target.value))}
                  className="w-full accent-sky-400 cursor-pointer mt-2"
                />
              </div>
            </div>
          )}

          <div className="pt-2 border-t border-slate-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <label htmlFor="bgVolumeSlider" className="text-xs text-slate-300 font-mono-num">
              Volume da trilha sonora original: <strong className="text-amber-300">{bgVolume}%</strong>
            </label>
            <input
              id="bgVolumeSlider"
              type="range"
              min={0}
              max={60}
              value={bgVolume}
              onChange={(e) => onChangeBgVolume(Number(e.target.value))}
              className="w-full sm:w-48 accent-amber-400 cursor-pointer"
            />
          </div>
        </div>
      </div>

      {/* 3. Mascote Sortezinha 3D */}
      <div className="space-y-3 pt-4 border-t border-slate-800">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Bot className="w-4 h-4 text-emerald-400" />
            <div>
              <h3 className="text-sm font-bold text-white">Mascote 3D e Animação Original</h3>
              <p className="text-[11px] text-slate-400">{mascotStatus}</p>
            </div>
          </div>

          <label className="inline-flex items-center gap-2 cursor-pointer bg-slate-950 border border-slate-800 px-3 py-2 rounded-xl select-none min-h-[40px]">
            <input
              type="checkbox"
              checked={showMascot}
              onChange={(e) => onToggleMascot(e.target.checked)}
              className="w-4 h-4 accent-emerald-400 rounded cursor-pointer"
            />
            <span className="text-xs font-semibold text-white">Exibir mascote</span>
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
          <button
            type="button"
            onClick={onResetNativeMascot}
            className="min-h-[44px] px-3 py-2 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 text-xs font-semibold text-emerald-200 flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Sparkles className="w-4 h-4" />
            <span>Padrão: 3D Animado</span>
          </button>

          <button
            type="button"
            onClick={onUseReferenceVideo}
            className="min-h-[44px] px-3 py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/40 text-xs font-semibold text-amber-200 flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Film className="w-4 h-4" />
            <span>Sprite do Vídeo Ref.</span>
          </button>

          <label className="min-h-[44px] px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-slate-200 flex items-center justify-center gap-1.5 cursor-pointer">
            <Film className="w-4 h-4" />
            <span>Extrair de outro MP4</span>
            <input
              type="file"
              accept="video/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) onExtractMascotFromVideo(file);
              }}
            />
          </label>

          <label className="min-h-[44px] px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-slate-200 flex items-center justify-center gap-1.5 cursor-pointer">
            <ImageIcon className="w-4 h-4" />
            <span>Imagem PNG/JPG</span>
            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) onUploadMascotImage(file);
              }}
            />
          </label>
        </div>

        {/* Guia de uso do mascote no software */}
        <div className="rounded-xl border border-slate-800 bg-slate-950 p-4 space-y-2.5 text-xs">
          <h4 className="font-bold text-white">Como usar o Mascote 3D no software</h4>
          <ol className="space-y-1.5 text-slate-300 list-decimal list-inside leading-relaxed">
            <li>
              <strong className="text-slate-100">Coreografia automática completa:</strong> no modo{' '}
              <em>3D Animado Nativo</em>, o mascote inicia pequeno na base, abre os braços em
              apresentação, aponta para cima ao revelar o resultado, aproxima-se da câmera com
              expressões felizes e encerra com aceno, joinha e piscadela.
            </li>
            <li>
              <strong className="text-slate-100">Dezenas reais na cápsula do peito:</strong> as
              bolinhas coloridas dentro do visor transparente do peito recebem automaticamente as
              dezenas conferidas do concurso.
            </li>
            <li>
              <strong className="text-slate-100">Sincronia labial e vídeo de referência:</strong> ao
              carregar uma locução MP3/WAV, a boca LED acompanha o volume da voz em tempo real; se
              preferir, use <em>Sprite do Vídeo Ref.</em> para recortar o personagem diretamente do
              MP4 de referência.
            </li>
          </ol>
        </div>
      </div>
    </div>
  );
};
