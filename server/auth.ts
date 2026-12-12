import 'dotenv/config';
import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import express from 'express';
import {
  handleAuthLogin,
  handleAuthLogout,
  handleAuthSetup,
  handleAuthStatus,
  requireAuth,
} from './server/auth.ts';
import { fetchOfficialCaixaLottery } from './server/caixaClient.ts';

const execFileAsync = promisify(execFile);
const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

interface MediaProbeInfo {
  hasAudio: boolean;
  videoCodec: string;
  width: number;
  height: number;
}

async function probeMediaInfo(filePath: string): Promise<MediaProbeInfo> {
  try {
    const { stdout } = await execFileAsync(
      'ffprobe',
      [
        '-v',
        'error',
        '-show_entries',
        'stream=codec_type,codec_name,width,height',
        '-of',
        'json',
        filePath,
      ],
      { timeout: 15000 },
    );
    const parsed = JSON.parse(stdout) as {
      streams?: Array<{
        codec_type?: string;
        codec_name?: string;
        width?: number;
        height?: number;
      }>;
    };
    const streams = Array.isArray(parsed.streams) ? parsed.streams : [];
    const videoStream = streams.find((s) => s.codec_type === 'video');
    const hasAudio = streams.some((s) => s.codec_type === 'audio');
    return {
      hasAudio,
      videoCodec: (videoStream?.codec_name || '').toLowerCase(),
      width: Number(videoStream?.width || 0),
      height: Number(videoStream?.height || 0),
    };
  } catch {
    return { hasAudio: false, videoCodec: '', width: 0, height: 0 };
  }
}

async function createApp() {
  const app = express();
  app.set('trust proxy', 1);

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, timestamp: new Date().toISOString() });
  });

  const authJsonParser = express.json({ limit: '16kb' });
  app.get('/api/auth/status', handleAuthStatus);
  app.post('/api/auth/setup', authJsonParser, handleAuthSetup);
  app.post('/api/auth/login', authJsonParser, handleAuthLogin);
  app.post('/api/auth/logout', handleAuthLogout);

  // Exporta pacote limpo pronto para importar no GitHub (.zip)
  app.get('/api/project/export-zip', requireAuth, async (_req, res) => {
    const workId = crypto.randomUUID();
    const tmpRoot = os.tmpdir();
    const zipPath = path.resolve(tmpRoot, `lotostudio-hd-github-${workId}.zip`);
    const normalizedTmp = path.resolve(tmpRoot) + path.sep;
    if (!zipPath.startsWith(normalizedTmp)) {
      res.status(500).json({ ok: false, message: 'Caminho temporário inválido.' });
      return;
    }

    const pyScript = `
import os, sys, zipfile

root = os.path.abspath(sys.argv[1])
out_zip = os.path.abspath(sys.argv[2])

skip_dirs = {'node_modules', 'dist', 'build', '.git', 'coverage', '.aistudio', '.vite', '.cache'}
skip_prefixes = ('Paste_', 'image_')

with zipfile.ZipFile(out_zip, 'w', zipfile.ZIP_DEFLATED) as zf:
    for dirpath, dirnames, filenames in os.walk(root):
        dirnames[:] = [d for d in dirnames if d not in skip_dirs and (d == '.github' or not d.startswith('.'))]
        for fname in filenames:
            if fname.startswith('.env') and fname != '.env.example':
                continue
            if fname.endswith(('.zip', '.tar.gz', '.log')) or fname == '.DS_Store':
                continue
            if any(fname.startswith(p) for p in skip_prefixes):
                continue
            full_path = os.path.join(dirpath, fname)
            rel_path = os.path.relpath(full_path, root)
            zf.write(full_path, arcname=os.path.join('lotostudio-hd', rel_path))
`;

    try {
      await execFileAsync('python3', ['-c', pyScript, process.cwd(), zipPath], {
        timeout: 30000,
      });
      const zipBuffer = await fs.readFile(zipPath);
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', 'attachment; filename="lotostudio-hd-github.zip"');
      res.setHeader('Content-Length', String(zipBuffer.length));
      res.send(zipBuffer);
    } catch (err) {
      console.error('Erro ao gerar ZIP para GitHub:', err);
      res.status(500).json({
        ok: false,
        message: 'Não foi possível gerar o pacote ZIP do projeto.',
      });
    } finally {
      await fs.unlink(zipPath).catch(() => undefined);
    }
  });

  // Consulta oficial das Loterias CAIXA (último concurso ou concurso específico)
  app.get('/api/loterias/:modalidade', requireAuth, async (req, res) => {
    const modalidade = String(req.params.modalidade || '');
    const forceRefresh = req.query.refresh === '1';
    const result = await fetchOfficialCaixaLottery(modalidade, undefined, forceRefresh);
    if (!result.ok) {
      const httpStatus = result.status === 400 || result.status === 404 ? result.status : 200;
      res.status(httpStatus).json(result);
      return;
    }
    res.json(result);
  });

  app.get('/api/loterias/:modalidade/:concurso', requireAuth, async (req, res) => {
    const modalidade = String(req.params.modalidade || '');
    const concurso = String(req.params.concurso || '');
    const forceRefresh = req.query.refresh === '1';
    const result = await fetchOfficialCaixaLottery(modalidade, concurso, forceRefresh);
    if (!result.ok) {
      const httpStatus = result.status === 400 || result.status === 404 ? result.status : 200;
      res.status(httpStatus).json(result);
      return;
    }
    res.json(result);
  });

  // Transcodificação garantida para MP4 1080x1920 (9:16), H.264, 30 FPS, Áudio AAC
  app.post(
    '/api/video/transcode',
    requireAuth,
    express.raw({
      type: ['video/*', 'application/octet-stream'],
      limit: '250mb',
    }),
    async (req, res) => {
      const body = req.body;
      if (!Buffer.isBuffer(body) || body.length < 100) {
        res.status(400).json({
          ok: false,
          message: 'Arquivo de vídeo inválido ou vazio para transcodificação.',
        });
        return;
      }

      const workId = crypto.randomUUID();
      const tmpRoot = os.tmpdir();
      const inputPath = path.resolve(tmpRoot, `lotostudio-in-${workId}.tmp`);
      const outputPath = path.resolve(tmpRoot, `lotostudio-out-${workId}.mp4`);

      const normalizedTmp = path.resolve(tmpRoot) + path.sep;
      if (!inputPath.startsWith(normalizedTmp) || !outputPath.startsWith(normalizedTmp)) {
        res.status(500).json({ ok: false, message: 'Caminho temporário inválido.' });
        return;
      }

      try {
        await fs.writeFile(inputPath, body);
        const probe = await probeMediaInfo(inputPath);
        const canRemuxVideo =
          probe.videoCodec === 'h264' && probe.width === 1080 && probe.height === 1920;

        const videoFlags = canRemuxVideo
          ? ['-c:v', 'copy']
          : [
              ...(probe.width === 1080 && probe.height === 1920
                ? []
                : [
                    '-vf',
                    'scale=1080:1920:force_original_aspect_ratio=decrease,pad=1080:1920:(ow-iw)/2:(oh-ih)/2,setsar=1',
                  ]),
              '-r',
              '30',
              '-c:v',
              'libx264',
              '-preset',
              'superfast',
              '-threads',
              '1',
              '-crf',
              '22',
              '-pix_fmt',
              'yuv420p',
            ];

        const ffmpegArgs = probe.hasAudio
          ? [
              '-y',
              '-i',
              inputPath,
              ...videoFlags,
              '-c:a',
              'aac',
              '-b:a',
              '192k',
              '-ar',
              '48000',
              '-ac',
              '2',
              '-max_muxing_queue_size',
              '1024',
              '-movflags',
              '+faststart',
              outputPath,
            ]
          : [
              '-y',
              '-i',
              inputPath,
              '-f',
              'lavfi',
              '-i',
              'anullsrc=channel_layout=stereo:sample_rate=48000',
              '-shortest',
              ...videoFlags,
              '-c:a',
              'aac',
              '-b:a',
              '192k',
              '-ar',
              '48000',
              '-ac',
              '2',
              '-max_muxing_queue_size',
              '1024',
              '-movflags',
              '+faststart',
              outputPath,
            ];

        await execFileAsync('ffmpeg', ffmpegArgs, { timeout: 120000 });
        await fs.unlink(inputPath).catch(() => undefined);

        res.setHeader('Content-Type', 'video/mp4');
        res.sendFile(outputPath, (sendErr) => {
          void fs.unlink(outputPath).catch(() => undefined);
          if (sendErr && !res.headersSent) {
            res.status(500).json({
              ok: false,
              message: 'Falha ao enviar o arquivo MP4 gerado.',
            });
          }
        });
      } catch (err) {
        console.error('Erro na transcodificação FFmpeg:', err);
        await fs.unlink(inputPath).catch(() => undefined);
        await fs.unlink(outputPath).catch(() => undefined);
        if (!res.headersSent) {
          res.status(500).json({
            ok: false,
            message: 'Falha ao converter o vídeo para MP4 (H.264 / AAC).',
          });
        }
      }
    },
  );

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`LotoStudio server listening on http://0.0.0.0:${PORT}`);
  });
}

createApp().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
