import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Database,
  Download,
  FileText,
  Film,
  Lock,
  ShieldCheck,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { AuthGate } from './components/AuthGate.tsx';
import { OfficialSourcePanel } from './components/OfficialSourcePanel.tsx';
import { ScriptAndMascotPanel } from './components/ScriptAndMascotPanel.tsx';
import { ValidationChecklistPanel } from './components/ValidationChecklistPanel.tsx';
import { VideoPreviewStage } from './components/VideoPreviewStage.tsx';
import {
  checkBackendAvailable,
  fetchLotteryFromCaixa,
  parseOfficialCaixaJson,
} from './services/caixaApi.ts';
import {
  LOTTERY_RULES,
  createEmptyLotteryData,
  type LotteryModality,
  type NarrationScript,
  type NormalizedLotteryData,
  type ScriptTone,
} from './types/lottery.ts';
import { audioEngine } from './utils/audioEngine.ts';
import { validateLotteryData } from './utils/lotteryValidation.ts';
import {
  DEFAULT_FACE_COORDS,
  extractMascotFromVideoFile,
  extractMascotFromVideoUrl,
  loadMascotImageFile,
  type MascotFaceCoords,
} from './utils/mascotExtractor.ts';
import { buildInformativeScript } from './utils/scriptGenerator.ts';
import { exportCanvasToMp4, type ExportProgressInfo } from './utils/videoExporter.ts';
import { renderLotteryVideoFrame } from './utils/videoRenderer.ts';

type WorkspaceTab = 'dados' | 'roteiro' | 'conferencia';
type MobileSection = WorkspaceTab | 'previa';

export default function App() {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('dados');
  const [mobileSection, setMobileSection] = useState<MobileSection>('dados');

  const [lotteryDataMap, setLotteryDataMap] = useState<
    Record<LotteryModality, NormalizedLotteryData>
  >(() => ({
    megasena: createEmptyLotteryData('megasena'),
    lotofacil: createEmptyLotteryData('lotofacil'),
    quina: createEmptyLotteryData('quina'),
  }));
  const [currentModality, setCurrentModality] = useState<LotteryModality>('megasena');

  const [isFetching, setIsFetching] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [fetchNotice, setFetchNotice] = useState<string | null>(null);

  // Conferência obrigatória
  const [validationConfirmed, setValidationConfirmed] = useState(false);

  // Roteiro & narração
  const [scriptTone, setScriptTone] = useState<ScriptTone>('informativo');
  const [customScript, setCustomScript] = useState<NarrationScript | null>(null);
  const [showScriptCaptions, setShowScriptCaptions] = useState(false);

  // Áudio & Mascote
  const [audioEnabled, setAudioEnabled] = useState(false);
  const [bgVolume, setBgVolume] = useState(18);
  const [customVoiceName, setCustomVoiceName] = useState<string | null>(null);
  const [customVoiceDuration, setCustomVoiceDuration] = useState<number | null>(null);

  const [showMascot, setShowMascot] = useState(true);
  const [showSafeZone, setShowSafeZone] = useState(false);
  const [mascotStatus, setMascotStatus] = useState('Mascote 3D nativo em alta definição ativo');
  const customMascotImgRef = useRef<HTMLImageElement | null>(null);
  const mascotFaceCoordsRef = useRef<MascotFaceCoords>({ ...DEFAULT_FACE_COORDS });

  // Gravação e exportação
  const [isRecording, setIsRecording] = useState(false);
  const [exportProgress, setExportProgress] = useState<ExportProgressInfo | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [hasServerApi, setHasServerApi] = useState(false);
  const [authChecking, setAuthChecking] = useState(true);
  const [authConfigured, setAuthConfigured] = useState(false);
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [isExportingZip, setIsExportingZip] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [clockText, setClockText] = useState('00:00 / 00:15');
  const startTimeRef = useRef<number>(performance.now());
  const lastRevealedIndexRef = useRef<number>(-1);
  const fanfarePlayedRef = useRef<boolean>(false);

  const currentData = lotteryDataMap[currentModality];
  const rules = LOTTERY_RULES[currentModality];
  const videoDuration = customVoiceDuration ?? rules.defaultDurationSec;

  const validation = useMemo(() => validateLotteryData(currentData), [currentData]);

  const activeScript = useMemo(() => {
    if (customScript) return customScript;
    return buildInformativeScript(currentData, scriptTone);
  }, [customScript, currentData, scriptTone]);

  const notify = useCallback((msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => {
      setToastMsg((prev) => (prev === msg ? null : prev));
    }, 4500);
  }, []);

  const restartPreview = useCallback(() => {
    startTimeRef.current = performance.now();
    lastRevealedIndexRef.current = -1;
    fanfarePlayedRef.current = false;
    audioEngine.restartVoicePlayback();
  }, []);

  const handleFetchCaixa = useCallback(
    async (
      mod: LotteryModality,
      concursoQuery = '',
      forceRefresh = false,
      tokenOverride?: string | null,
    ) => {
      setIsFetching(true);
      setFetchError(null);
      setFetchNotice(null);

      const res = await fetchLotteryFromCaixa(
        mod,
        concursoQuery,
        forceRefresh,
        tokenOverride !== undefined ? tokenOverride : authToken,
      );
      setIsFetching(false);

      if (res.errorCode === 'UNAUTHORIZED') {
        setAuthToken(null);
        setAuthConfigured(true);
        return;
      }

      if (!res.ok || !res.data) {
        setFetchError(res.message ?? 'Não foi possível consultar a fonte oficial da CAIXA.');
        return;
      }

      const fetchedData = res.data;
      setLotteryDataMap((prev) => ({
        ...prev,
        [mod]: fetchedData,
      }));
      setValidationConfirmed(false);
      setCustomScript(null);
      restartPreview();

      const cacheOrigin = res.fromLocalCache
        ? 'cache local'
        : res.cached
          ? 'cache do servidor'
          : 'API oficial da CAIXA';
      setFetchNotice(
        `Concurso ${fetchedData.numeroConcurso || '—'} carregado via ${cacheOrigin}. Confira os dados antes de gerar o vídeo.`,
      );
    },
    [authToken, restartPreview],
  );

  const handleFetchCaixaRef = useRef(handleFetchCaixa);
  handleFetchCaixaRef.current = handleFetchCaixa;

  // Detecta backend Node/FFmpeg e verifica status da autenticação antes de carregar dados
  useEffect(() => {
    let active = true;
    const bootstrap = async () => {
      const serverAvailable = await checkBackendAvailable();
      if (!active) return;
      setHasServerApi(serverAvailable);

      if (!serverAvailable) {
        setAuthChecking(false);
        void handleFetchCaixaRef.current('megasena', '', false, null);
        return;
      }

      try {
        const resp = await fetch('./api/auth/status', {
          headers: { Accept: 'application/json' },
        });
        const statusData = (await resp.json().catch(() => null)) as {
          ok?: boolean;
          configured?: boolean;
        } | null;
        if (!active) return;
        setAuthConfigured(Boolean(statusData?.configured));
      } catch {
        if (!active) return;
        setAuthConfigured(true);
      } finally {
        if (active) setAuthChecking(false);
      }
    };

    void bootstrap();
    return () => {
      active = false;
    };
  }, []);

  const handleSelectModality = (mod: LotteryModality) => {
    setCurrentModality(mod);
    setValidationConfirmed(false);
    setCustomScript(null);
    setFetchError(null);
    setFetchNotice(null);
    restartPreview();
  };

  const handleChangeData = (
    updater: (prev: NormalizedLotteryData) => NormalizedLotteryData,
  ) => {
    setLotteryDataMap((prev) => ({
      ...prev,
      [currentModality]: updater(prev[currentModality]),
    }));
    setValidationConfirmed(false);
    setCustomScript(null);
  };

  const handleImportOfficialJson = (rawJson: string) => {
    try {
      const parsed = parseOfficialCaixaJson(rawJson, currentModality);
      setLotteryDataMap((prev) => ({
        ...prev,
        [currentModality]: parsed,
      }));
      setValidationConfirmed(false);
      setCustomScript(null);
      setFetchError(null);
      setFetchNotice(
        `JSON oficial da CAIXA importado (Concurso ${parsed.numeroConcurso || '—'}). Realize a conferência obrigatória.`,
      );
      restartPreview();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'JSON inválido.');
    }
  };

  const handleToggleAudio = async () => {
    await audioEngine.init();
    const next = !audioEnabled;
    audioEngine.audioEnabled = next;
    setAudioEnabled(next);
    if (next) {
      restartPreview();
    } else {
      audioEngine.stopVoicePlayback();
    }
  };

  const handleUploadCustomVoice = async (file: File) => {
    try {
      const dur = await audioEngine.loadCustomVoiceFile(file);
      setCustomVoiceDuration(dur);
      setCustomVoiceName(file.name);
      setAudioEnabled(true);
      audioEngine.audioEnabled = true;
      restartPreview();
      notify(`Locução carregada (${dur}s) com sincronia labial.`);
    } catch {
      notify('Não foi possível decodificar este arquivo de áudio.');
    }
  };

  const handleClearCustomVoice = () => {
    audioEngine.clearCustomVoice();
    setCustomVoiceDuration(null);
    setCustomVoiceName(null);
    restartPreview();
    notify('Locução personalizada removida.');
  };

  const handleExtractMascotFromVideo = async (file: File) => {
    notify('Extraindo mascote 3D e removendo fundo...');
    try {
      const result = await extractMascotFromVideoFile(file);
      customMascotImgRef.current = result.image;
      mascotFaceCoordsRef.current = result.faceCoords;
      setShowMascot(true);
      setMascotStatus('Mascote 3D recortado do vídeo e calibrado');
      restartPreview();
      notify('Mascote extraído com fundo removido!');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Erro ao processar vídeo do mascote.');
    }
  };

  const handleUseReferenceVideo = async () => {
    notify('Carregando mascote do vídeo de referência...');
    try {
      const result = await extractMascotFromVideoUrl(
        `${import.meta.env.BASE_URL}assets/aistudio/gemini_generated_video_9527b844_85578eb6.mp4`,
      );
      customMascotImgRef.current = result.image;
      mascotFaceCoordsRef.current = result.faceCoords;
      setShowMascot(true);
      setMascotStatus('Sprite extraído do vídeo de referência e calibrado');
      restartPreview();
      notify('Mascote do vídeo de referência aplicado!');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Erro ao carregar vídeo de referência.');
    }
  };

  const handleUploadMascotImage = async (file: File) => {
    try {
      const result = await loadMascotImageFile(file);
      customMascotImgRef.current = result.image;
      mascotFaceCoordsRef.current = result.faceCoords;
      setShowMascot(true);
      setMascotStatus('Imagem customizada aplicada');
      notify('Imagem do mascote carregada!');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Erro ao carregar imagem.');
    }
  };

  const handleResetNativeMascot = () => {
    customMascotImgRef.current = null;
    mascotFaceCoordsRef.current = { ...DEFAULT_FACE_COORDS };
    setShowMascot(true);
    setMascotStatus('Mascote 3D nativo em alta definição ativo');
    notify('Mascote 3D nativo restaurado.');
  };

  const handleStartExport = async () => {
    if (!validation.isValid || !validationConfirmed) {
      setActiveTab('conferencia');
      setMobileSection('conferencia');
      notify('Complete e confirme a etapa obrigatória de conferência antes de gerar o MP4.');
      return;
    }

    const canvas = canvasRef.current;
    if (!canvas) return;

    setIsRecording(true);
    setExportProgress({
      phase: 'recording',
      percent: 0,
      elapsedSec: 0,
      totalSec: Math.round(videoDuration),
    });

    try {
      const res = await exportCanvasToMp4(
        canvas,
        currentData,
        videoDuration,
        restartPreview,
        (prog) => setExportProgress(prog),
        authToken,
      );
      notify(
        res.usedServerTranscode
          ? `Vídeo MP4 (1080×1920, H.264, 30 FPS, AAC) gerado: ${res.filename}`
          : res.format === 'mp4'
            ? `Vídeo MP4 (1080×1920) gerado no navegador: ${res.filename}`
            : `Vídeo gerado em WebM (${res.filename}). Para MP4 via FFmpeg, execute com servidor Node.`,
      );
    } catch (err) {
      notify(
        err instanceof Error
          ? err.message
          : 'Erro ao gerar o vídeo MP4. Verifique os requisitos do navegador.',
      );
    } finally {
      setIsRecording(false);
      setExportProgress(null);
      restartPreview();
    }
  };

  // Loop de renderização 1080x1920 em tempo real
  const latestRenderState = useRef({
    currentData,
    activeScript,
    videoDuration,
    isRecording,
    showSafeZone,
    showMascot,
    showScriptCaptions,
  });

  latestRenderState.current = {
    currentData,
    activeScript,
    videoDuration,
    isRecording,
    showSafeZone,
    showMascot,
    showScriptCaptions,
  };

  useEffect(() => {
    let rafId = 0;

    const loop = (now: number) => {
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      const st = latestRenderState.current;

      if (canvas && ctx) {
        const elapsedRaw = (now - startTimeRef.current) / 1000;
        const t = st.isRecording
          ? Math.min(elapsedRaw, st.videoDuration)
          : elapsedRaw % st.videoDuration;

        if (!st.isRecording && elapsedRaw >= st.videoDuration) {
          startTimeRef.current = now;
          lastRevealedIndexRef.current = -1;
          fanfarePlayedRef.current = false;
          if (audioEngine.audioEnabled) {
            audioEngine.restartVoicePlayback();
          }
        }

        const secs = Math.floor(t);
        const totalSecs = Math.round(st.videoDuration);
        setClockText(
          `00:${String(secs).padStart(2, '0')} / 00:${String(totalSecs).padStart(2, '0')}`,
        );

        const mouthOpen = audioEngine.getMascotMouthLevel(
          t,
          st.currentData.modalidade,
          st.videoDuration,
        );

        const events = renderLotteryVideoFrame(
          ctx,
          {
            data: st.currentData,
            script: st.activeScript,
            videoDuration: st.videoDuration,
            t,
            isRecording: st.isRecording,
            showSafeZone: st.showSafeZone,
            showMascot: st.showMascot,
            showScriptCaptions: st.showScriptCaptions,
            customMascotImg: customMascotImgRef.current,
            mascotFaceCoords: mascotFaceCoordsRef.current,
            mouthOpen,
          },
          lastRevealedIndexRef.current,
          fanfarePlayedRef.current,
        );

        if (events.revealedBallIndex > lastRevealedIndexRef.current) {
          lastRevealedIndexRef.current = events.revealedBallIndex;
          audioEngine.playBallChime(events.revealedBallIndex);
        }

        if (events.shouldTriggerFanfare && !fanfarePlayedRef.current) {
          fanfarePlayedRef.current = true;
          audioEngine.playPrizeFanfare();
        }
      }

      rafId = window.requestAnimationFrame(loop);
    };

    rafId = window.requestAnimationFrame(loop);
    return () => window.cancelAnimationFrame(rafId);
  }, []);

  const handleLockApp = async () => {
    const currentToken = authToken;
    audioEngine.stopVoicePlayback();
    setAuthToken(null);
    setAuthConfigured(true);
    if (currentToken) {
      await fetch('./api/auth/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${currentToken}` },
      }).catch(() => undefined);
    }
  };

  const handleDownloadGithubZip = async () => {
    if (!authToken || isExportingZip) return;
    setIsExportingZip(true);
    try {
      const resp = await fetch('./api/project/export-zip', {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (resp.status === 401) {
        setAuthToken(null);
        setAuthConfigured(true);
        return;
      }
      if (!resp.ok) {
        notify('Não foi possível gerar o pacote ZIP.');
        return;
      }
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'lotostudio-hd-github.zip';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.setTimeout(() => URL.revokeObjectURL(url), 5000);
    } catch {
      notify('Falha ao baixar o arquivo ZIP.');
    } finally {
      setIsExportingZip(false);
    }
  };

  if (authChecking) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-300 flex items-center justify-center text-sm">
        Verificando acesso...
      </div>
    );
  }

  if (hasServerApi && !authToken) {
    return (
      <AuthGate
        configured={authConfigured}
        onAuthenticated={(token) => {
          setAuthToken(token);
          setAuthConfigured(true);
          restartPreview();
          void handleFetchCaixa(currentModality, '', false, token);
        }}
      />
    );
  }

  const canExport = validation.isValid && validationConfirmed;

  return (
    <div className="min-h-screen flex flex-col bg-slate-950 text-slate-100 pb-20 lg:pb-0">
      {/* Top Bar de 3 Zonas */}
      <header className="sticky top-0 z-30 border-b border-slate-800 bg-slate-950/90 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4 sm:gap-8">
          <span className="text-base sm:text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0 font-display">
            LotoStudio HD
          </span>

          <nav className="hidden lg:flex items-center gap-6 text-sm font-medium">
            <button
              type="button"
              onClick={() => setActiveTab('dados')}
              className={`py-1.5 border-b-2 transition whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'dados'
                  ? 'border-amber-400 text-white'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              1. Dados Oficiais e Manual
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('roteiro')}
              className={`py-1.5 border-b-2 transition whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'roteiro'
                  ? 'border-amber-400 text-white'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              2. Roteiro e Mascote 3D
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('conferencia')}
              className={`py-1.5 border-b-2 transition whitespace-nowrap shrink-0 cursor-pointer inline-flex items-center gap-1.5 ${
                activeTab === 'conferencia'
                  ? 'border-amber-400 text-white'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              <span>3. Conferência Obrigatória</span>
              {canExport && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />}
            </button>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleToggleAudio}
              className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-slate-100 inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {audioEnabled ? (
                <>
                  <Volume2 className="w-4 h-4 text-emerald-400" />
                  <span>Som Ativo</span>
                </>
              ) : (
                <>
                  <VolumeX className="w-4 h-4 text-slate-400" />
                  <span>Ativar Som</span>
                </>
              )}
            </button>
            {hasServerApi && authToken && (
              <button
                type="button"
                onClick={() => void handleLockApp()}
                title="Bloquear acesso"
                className="min-h-[40px] px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-slate-300 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Lock className="w-3.5 h-3.5 text-amber-400" />
                <span className="hidden sm:inline">Bloquear</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Toast */}
      {toastMsg && (
        <div
          role="status"
          className="fixed bottom-20 lg:bottom-6 right-4 left-4 sm:left-auto sm:max-w-sm z-50 bg-slate-900 border border-slate-700 text-white px-4 py-3 rounded-xl shadow-2xl text-xs sm:text-sm font-medium"
        >
          {toastMsg}
        </div>
      )}

      {/* Workspace Principal */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-5 sm:py-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Coluna de Edição / Conferência */}
        <section
          className={`lg:col-span-7 bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-6 space-y-5 ${
            mobileSection === 'previa' ? 'hidden lg:block' : 'block'
          }`}
        >
          {/* Barra de etapas visível no desktop para avançar com 1 clique */}
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-800 text-xs text-slate-400">
            <span>
              {activeTab === 'dados' && 'Etapa 1 de 3 · Fonte Oficial CAIXA ou Entrada Manual'}
              {activeTab === 'roteiro' && 'Etapa 2 de 3 · Roteiro Próprio, Narração e Mascote 3D'}
              {activeTab === 'conferencia' && 'Etapa 3 de 3 · Conferência Obrigatória'}
            </span>
            <div className="hidden lg:flex items-center gap-2">
              {activeTab !== 'conferencia' && (
                <button
                  type="button"
                  onClick={() =>
                    setActiveTab(activeTab === 'dados' ? 'roteiro' : 'conferencia')
                  }
                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300 font-semibold cursor-pointer"
                >
                  Avançar etapa
                </button>
              )}
            </div>
          </div>

          {/* Conteúdo por aba */}
          <div className={activeTab === 'dados' ? 'block' : 'hidden'}>
            <OfficialSourcePanel
              data={currentData}
              isFetching={isFetching}
              fetchError={fetchError}
              fetchNotice={fetchNotice}
              onSelectModality={handleSelectModality}
              onFetchCaixa={(concurso, refresh) =>
                void handleFetchCaixa(currentModality, concurso, refresh)
              }
              onImportOfficialJson={handleImportOfficialJson}
              onChangeData={handleChangeData}
              onSwitchToManual={() => {
                handleChangeData((prev) => ({ ...prev, source: 'manual', tipoJogoApi: null }));
                setFetchNotice(null);
              }}
              onNotify={notify}
            />
          </div>

          <div className={activeTab === 'roteiro' ? 'block' : 'hidden'}>
            <ScriptAndMascotPanel
              script={activeScript}
              onChangeTone={(tone) => {
                setScriptTone(tone);
                setCustomScript(null);
              }}
              onUpdateSceneText={(sceneId, text) => {
                const base = customScript ?? buildInformativeScript(currentData, scriptTone);
                const updatedScenes = base.scenes.map((s) =>
                  s.id === sceneId ? { ...s, text } : s,
                );
                setCustomScript({
                  tone: base.tone,
                  scenes: updatedScenes,
                  fullText: updatedScenes.map((s) => s.text).join(' '),
                });
              }}
              onRegenerateScript={() => {
                setCustomScript(null);
                notify('Roteiro regenerado com os dados atuais.');
              }}
              bgVolume={bgVolume}
              onChangeBgVolume={(vol) => {
                setBgVolume(vol);
                audioEngine.setBgVolume(vol);
              }}
              customVoiceName={customVoiceName}
              onUploadCustomVoice={(file) => void handleUploadCustomVoice(file)}
              onClearCustomVoice={handleClearCustomVoice}
              showMascot={showMascot}
              onToggleMascot={setShowMascot}
              showScriptCaptions={showScriptCaptions}
              onToggleCaptions={setShowScriptCaptions}
              mascotStatus={mascotStatus}
              onExtractMascotFromVideo={(file) => void handleExtractMascotFromVideo(file)}
              onUseReferenceVideo={() => void handleUseReferenceVideo()}
              onUploadMascotImage={(file) => void handleUploadMascotImage(file)}
              onResetNativeMascot={handleResetNativeMascot}
            />
          </div>

          <div className={activeTab === 'conferencia' ? 'block' : 'hidden'}>
            <ValidationChecklistPanel
              data={currentData}
              validation={validation}
              confirmed={validationConfirmed}
              onToggleConfirmed={setValidationConfirmed}
            />
          </div>
        </section>

        {/* Coluna da Prévia 9:16 (1080x1920) e Exportação MP4 */}
        <section
          className={`lg:col-span-5 lg:sticky lg:top-20 ${
            mobileSection === 'previa' ? 'block' : 'hidden lg:block'
          }`}
        >
          <VideoPreviewStage
            canvasRef={canvasRef}
            clockText={clockText}
            durationSec={videoDuration}
            audioEnabled={audioEnabled}
            showSafeZone={showSafeZone}
            isRecording={isRecording}
            exportProgress={exportProgress}
            canExport={canExport}
            validationReady={validation.isValid}
            onToggleAudio={() => void handleToggleAudio()}
            onToggleSafeZone={() => setShowSafeZone((v) => !v)}
            onRestartPreview={restartPreview}
            onStartExport={() => void handleStartExport()}
            onGoToValidation={() => {
              setActiveTab('conferencia');
              setMobileSection('conferencia');
            }}
          />
        </section>
      </main>

      {/* Rodapé com exportação direta para GitHub */}
      <footer className="border-t border-slate-800/80 bg-slate-950/80 py-4 px-4 sm:px-6">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-400">
          <span>
            {hasServerApi
              ? 'LotoStudio HD · Exportação MP4 1080×1920 (H.264 / AAC)'
              : 'LotoStudio HD · Hospedagem Estática (GitHub Pages)'}
          </span>
          {hasServerApi && authToken && (
            <button
              type="button"
              disabled={isExportingZip}
              onClick={() => void handleDownloadGithubZip()}
              className="min-h-[38px] px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-60 border border-slate-700 text-slate-200 font-semibold inline-flex items-center gap-2 transition cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-amber-400" />
              <span>
                {isExportingZip ? 'Gerando ZIP...' : 'Baixar ZIP pronto para GitHub'}
              </span>
            </button>
          )}
        </div>
      </footer>

      {/* Navegação Inferior Mobile (respeitando <= 15% da altura e alvos >= 44px) */}
      <nav
        aria-label="Navegação móvel"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 h-16 bg-slate-950/95 backdrop-blur-md border-t border-slate-800 grid grid-cols-4"
      >
        {(
          [
            { id: 'dados', label: 'Dados', icon: Database },
            { id: 'roteiro', label: 'Roteiro', icon: FileText },
            { id: 'conferencia', label: 'Conferir', icon: ShieldCheck },
            { id: 'previa', label: 'Vídeo MP4', icon: Film },
          ] as Array<{ id: MobileSection; label: string; icon: React.ComponentType<{ className?: string }> }>
        ).map((item) => {
          const Icon = item.icon;
          const active = mobileSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setMobileSection(item.id);
                if (item.id !== 'previa') {
                  setActiveTab(item.id);
                }
              }}
              className={`min-h-[44px] flex flex-col items-center justify-center gap-1 text-[11px] font-semibold transition cursor-pointer ${
                active ? 'text-amber-400' : 'text-slate-400'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
