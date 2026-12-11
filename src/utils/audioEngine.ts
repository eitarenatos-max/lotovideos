import * as Tone from 'tone';
import type { LotteryModality } from '../types/lottery.ts';

class LotoAudioEngine {
  private initialized = false;
  private chimeSynth: Tone.PolySynth | null = null;
  private sparkleSynth: Tone.PolySynth | null = null;
  private bellWinSynth: Tone.PolySynth | null = null;
  private bassSynth: Tone.MembraneSynth | null = null;
  private bgViralSynth: Tone.PolySynth | null = null;
  private bgViralGain: Tone.Gain | null = null;
  private viralLoop: Tone.Loop | null = null;
  private audioDestNode: MediaStreamAudioDestinationNode | null = null;
  private customAudioBuffer: AudioBuffer | null = null;
  private customPlayer: Tone.Player | null = null;
  private voiceAnalyser: Tone.Analyser | null = null;

  public audioEnabled = false;
  public isRecording = false;
  public bgVolumePercent = 18;

  public async init(): Promise<void> {
    if (this.initialized) {
      if (Tone.getContext().state !== 'running') {
        await Tone.start();
      }
      return;
    }

    await Tone.start();
    const rawCtx = Tone.getContext().rawContext as AudioContext;
    this.audioDestNode = rawCtx.createMediaStreamDestination();

    const masterReverb = new Tone.Reverb({ decay: 1.8, wet: 0.24 }).toDestination();
    masterReverb.connect(this.audioDestNode);

    this.chimeSynth = new Tone.PolySynth(Tone.Synth, {
      oscillator: { type: 'sine' },
      envelope: { attack: 0.008, decay: 0.2, sustain: 0.04, release: 0.3 },
    });
    this.chimeSynth.volume.value = -9;
    this.chimeSynth.connect(masterReverb);

    this.sparkleSynth = new Tone.PolySynth(Tone.Synth, {
      oscillator: { type: 'triangle' },
      envelope: { attack: 0.01, decay: 0.35, sustain: 0.08, release: 0.7 },
    });
    this.sparkleSynth.volume.value = -10;
    this.sparkleSynth.connect(masterReverb);

    this.bellWinSynth = new Tone.PolySynth(Tone.FMSynth, {
      harmonicity: 2.5,
      modulationIndex: 4,
      oscillator: { type: 'sine' },
      envelope: { attack: 0.015, decay: 0.55, sustain: 0.15, release: 1.1 },
    });
    this.bellWinSynth.volume.value = -9;
    this.bellWinSynth.connect(masterReverb);

    this.bassSynth = new Tone.MembraneSynth({
      pitchDecay: 0.04,
      octaves: 3,
      envelope: { attack: 0.005, decay: 0.3, sustain: 0, release: 0.4 },
    });
    this.bassSynth.volume.value = -10;
    this.bassSynth.toDestination();
    this.bassSynth.connect(this.audioDestNode);

    this.bgViralGain = new Tone.Gain((this.bgVolumePercent / 100) * 0.35).toDestination();
    this.bgViralGain.connect(this.audioDestNode);

    this.bgViralSynth = new Tone.PolySynth(Tone.Synth, {
      oscillator: { type: 'triangle' },
      envelope: { attack: 0.02, decay: 0.25, sustain: 0.12, release: 0.45 },
    }).connect(this.bgViralGain);

    const viralPattern: Array<string[] | null> = [
      ['C4', 'E4', 'G4'],
      null,
      ['G4', 'B4'],
      ['E4'],
      ['A3', 'C4', 'E4'],
      null,
      ['E4', 'G4'],
      ['C4'],
      ['F3', 'A3', 'C4'],
      null,
      ['C4', 'E4'],
      ['A3'],
      ['G3', 'B3', 'D4'],
      ['D4'],
      ['G4'],
      null,
    ];

    let stepIdx = 0;
    this.viralLoop = new Tone.Loop((time) => {
      if (this.audioEnabled || this.isRecording) {
        const chord = viralPattern[stepIdx % viralPattern.length];
        if (chord && this.bgViralSynth) {
          this.bgViralSynth.triggerAttackRelease(chord, '16n', time);
        }
        stepIdx++;
      }
    }, '8n').start(0);

    Tone.getTransport().bpm.value = 114;
    Tone.getTransport().start();
    this.initialized = true;
  }

  public setBgVolume(percent: number): void {
    this.bgVolumePercent = percent;
    if (this.bgViralGain) {
      this.bgViralGain.gain.rampTo((percent / 100) * 0.35, 0.1);
    }
  }

  public async loadCustomVoiceFile(file: File): Promise<number> {
    await this.init();
    const arrayBuffer = await file.arrayBuffer();
    const rawCtx = Tone.getContext().rawContext as AudioContext;
    this.customAudioBuffer = await rawCtx.decodeAudioData(arrayBuffer);

    if (this.customPlayer) {
      this.customPlayer.dispose();
    }

    this.voiceAnalyser = new Tone.Analyser('waveform', 256);
    this.customPlayer = new Tone.Player(this.customAudioBuffer).toDestination();
    if (this.audioDestNode) {
      this.customPlayer.connect(this.audioDestNode);
    }
    this.customPlayer.connect(this.voiceAnalyser);
    this.audioEnabled = true;

    return Math.max(8, Math.round(this.customAudioBuffer.duration));
  }

  public clearCustomVoice(): void {
    if (this.customPlayer) {
      try {
        this.customPlayer.stop();
        this.customPlayer.dispose();
      } catch {
        // ignore
      }
      this.customPlayer = null;
    }
    this.customAudioBuffer = null;
    this.voiceAnalyser = null;
  }

  public hasCustomVoice(): boolean {
    return Boolean(this.customPlayer && this.customAudioBuffer);
  }

  public getCustomVoiceDuration(): number | null {
    return this.customAudioBuffer ? Math.max(8, Math.round(this.customAudioBuffer.duration)) : null;
  }

  public restartVoicePlayback(): void {
    if (this.customPlayer && (this.audioEnabled || this.isRecording)) {
      try {
        this.customPlayer.stop();
        this.customPlayer.start();
      } catch {
        // ignore
      }
    }
  }

  public stopVoicePlayback(): void {
    if (this.customPlayer && this.customPlayer.state === 'started') {
      try {
        this.customPlayer.stop();
      } catch {
        // ignore
      }
    }
  }

  public playBallChime(index: number): void {
    if ((!this.audioEnabled && !this.isRecording) || !this.chimeSynth || this.customPlayer) return;
    const melodyNotes = [
      'C5', 'D5', 'E5', 'G5', 'A5',
      'D5', 'E5', 'G5', 'A5', 'B5',
      'E5', 'G5', 'A5', 'B5', 'D6',
    ];
    try {
      this.chimeSynth.triggerAttackRelease(melodyNotes[index % melodyNotes.length], '16n');
    } catch {
      // ignore
    }
  }

  public playPrizeFanfare(): void {
    if ((!this.audioEnabled && !this.isRecording) || !this.bellWinSynth || this.customPlayer) return;
    try {
      const now = Tone.now();
      ['G5', 'B5', 'D6', 'G6', 'B6'].forEach((n, idx) => {
        this.sparkleSynth?.triggerAttackRelease(n, '16n', now + idx * 0.05);
      });
      this.bassSynth?.triggerAttackRelease('C2', '8n', now + 0.1);
      this.bellWinSynth.triggerAttackRelease(['C5', 'E5', 'G5', 'C6'], '4n', now + 0.12);
      this.bellWinSynth.triggerAttackRelease(['D5', 'F#5', 'A5', 'D6'], '4n', now + 0.55);
      this.bellWinSynth.triggerAttackRelease(['G5', 'B5', 'D6', 'G6'], '2n', now + 0.95);
    } catch {
      // ignore
    }
  }

  public getMascotMouthLevel(
    t: number,
    modalidade: LotteryModality,
    videoDuration: number,
  ): number {
    if (this.customPlayer && this.voiceAnalyser && (this.audioEnabled || this.isRecording)) {
      const values = this.voiceAnalyser.getValue();
      if (values instanceof Float32Array) {
        let sum = 0;
        for (let i = 0; i < values.length; i++) {
          sum += Math.abs(values[i]);
        }
        return Math.min(1, (sum / values.length) * 6.5);
      }
    }

    const pauseStart = modalidade === 'lotofacil' ? 13.8 : 3.9;
    const pauseEnd = modalidade === 'lotofacil' ? 14.3 : 4.4;
    if ((t >= pauseStart && t <= pauseEnd) || t > videoDuration - 0.5) {
      return 0.05;
    }
    const syllable = Math.abs(Math.sin(t * 11.5) * Math.cos(t * 4.3));
    return syllable > 0.25 ? syllable : 0.06;
  }

  public getRecordingAudioTracks(): MediaStreamTrack[] {
    if (this.audioDestNode && this.audioDestNode.stream) {
      return this.audioDestNode.stream.getAudioTracks();
    }
    return [];
  }
}

export const audioEngine = new LotoAudioEngine();
