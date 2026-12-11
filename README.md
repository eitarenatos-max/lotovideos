# LotoStudio HD — Gerador de Vídeos de Loterias (1080×1920)

Aplicação web full-stack (React, TypeScript, Vite, Express e FFmpeg) para consultar resultados das **Loterias CAIXA**, validar obrigatoriamente todos os dados do concurso e gerar vídeos verticais **MP4 1080×1920 (9:16, H.264, 30 FPS e áudio AAC)** com roteiro informativo próprio e mascote 3D animado.

## Recursos Principais

- **Consulta Oficial das Loterias CAIXA:** Busca resultados da Mega-Sena, Lotofácil e Quina diretamente da API oficial (com fallback para espelho oficial público quando bloqueado por WAF externo e cache no servidor e navegador), importação direta de JSON oficial e entrada manual completa.
- **Sem Dados Fictícios:** Campos ausentes nunca são inventados ou preenchidos automaticamente.
- **Conferência Obrigatória:** Valida modalidade, número do concurso, data válida, quantidade de dezenas sem duplicatas, intervalo permitido e consistência das premiações antes de liberar a exportação MP4.
- **Mascote 3D Animado Padrão:** Personagem robótico 3D com capacete futurista, antena dourada com trevo de quatro folhas verde-esmeralda, visor LED expressivo, cápsula peitoral com bolinhas numeradas do concurso e coreografia completa (apresentação, apontar para cima, aproximação, aceno, joinha e piscadela).
- **Roteiros e Áudio Personalizáveis:** Roteiro informativo editável em 3 estilos, leitura em voz do navegador, upload de locução MP3/WAV com sincronia labial e trilha sonora original em Tone.js.
- **Exportação MP4 Padrão Social:** Conversão via FFmpeg para `1080×1920`, `H.264 (yuv420p)`, `30 FPS`, `AAC 48 kHz` com `-movflags +faststart`.

## Pré-requisitos

- **Node.js 22+**
- **FFmpeg** e **FFprobe** disponíveis no `PATH` do sistema (necessários para a rota `/api/video/transcode`)

## Como Executar Localmente

1. Instale as dependências:
   ```bash
   npm install
   ```

2. Configure as variáveis de ambiente (opcional):
   ```bash
   cp .env.example .env
   ```

3. Inicie o servidor de desenvolvimento:
   ```bash
   npm run dev
   ```
   Acesse `http://localhost:3000`.

4. Build de produção:
   ```bash
   npm run build
   npm start
   ```

## Como Hospedar no GitHub Pages (Gratuito)

O projeto já inclui `base: './'` no Vite, fallback direto para consulta de resultados via CORS no navegador e o workflow `.github/workflows/deploy.yml` para publicação automática:

1. Baixe o pacote pelo botão **Baixar ZIP pronto para GitHub** no rodapé do aplicativo e extraia os arquivos.
2. Crie um repositório no GitHub e envie os arquivos para a branch `main`:
   ```bash
   git init
   git add .
   git commit -m "Deploy LotoStudio HD"
   git branch -M main
   git remote add origin https://github.com/SEU_USUARIO/SEU_REPOSITORIO.git
   git push -u origin main
   ```
3. No repositório do GitHub, abra **Settings → Pages → Build and deployment → Source** e selecione **GitHub Actions**.
4. Aguarde o workflow **Deploy LotoStudio HD to GitHub Pages** concluir e acesse o link gerado (`https://SEU_USUARIO.github.io/SEU_REPOSITORIO/`).

> **Observação sobre exportação MP4 no GitHub Pages:** Como o GitHub Pages hospeda apenas arquivos estáticos (sem servidor Node/FFmpeg), navegadores modernos (Chrome, Edge, Safari) gravam diretamente em **MP4 (H.264 / AAC)** no navegador. Para ter **senha privada no servidor** e **FFmpeg garantido**, hospede com Node.js conforme abaixo.

## Como Hospedar com Node.js + Senha Privada (Render, Railway ou Cloud Run)

O GitHub Pages não executa servidor Node.js, mas você pode conectar o **mesmo repositório do GitHub** a uma plataforma Node.js gratuita como o **Render** (usando o `Dockerfile` e `render.yaml` já incluídos):

1. Crie uma conta em [render.com](https://render.com) conectada ao seu GitHub.
2. Clique em **New + → Web Service** (ou **Blueprint**), escolha o repositório `lotovideos` e selecione o runtime **Docker**.
3. Em **Environment Variables**, adicione:
   - `APP_ACCESS_PASSCODE` = sua senha privada (obrigatória para entrar no site).
   - `NODE_ENV` = `production`
4. Clique em **Deploy Web Service**. O Render instalará Node 22 + FFmpeg automaticamente e publicará seu link privado protegido por senha.
