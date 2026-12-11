import React, { useState } from 'react';
import { Eye, EyeOff, KeyRound, Lock, ShieldCheck } from 'lucide-react';

interface AuthGateProps {
  configured: boolean;
  onAuthenticated: (token: string) => void;
}

export const AuthGate: React.FC<AuthGateProps> = ({ configured, onAuthenticated }) => {
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!configured) {
      if (password.length < 6) {
        setError('A senha deve ter pelo menos 6 caracteres.');
        return;
      }
      if (password !== confirmPassword) {
        setError('As senhas digitadas não coincidem.');
        return;
      }
    } else if (!password) {
      setError('Digite sua senha de acesso.');
      return;
    }

    setSubmitting(true);
    try {
      const endpoint = configured ? './api/auth/login' : './api/auth/setup';
      const resp = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });

      const payload = (await resp.json().catch(() => null)) as {
        ok?: boolean;
        token?: string;
        message?: string;
      } | null;

      if (!resp.ok || !payload?.ok || !payload.token) {
        setError(payload?.message || 'Não foi possível validar a senha.');
        return;
      }

      setPassword('');
      setConfirmPassword('');
      onAuthenticated(payload.token);
    } catch {
      setError('Falha de conexão com o servidor ao verificar a senha.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl p-6 sm:p-8 shadow-2xl space-y-6">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-amber-500/15 border border-amber-400/30 flex items-center justify-center shrink-0">
            {configured ? (
              <Lock className="w-5 h-5 text-amber-400" />
            ) : (
              <KeyRound className="w-5 h-5 text-emerald-400" />
            )}
          </div>
          <div>
            <h1 className="text-lg font-bold text-white font-display">LotoStudio HD</h1>
            <p className="text-xs text-slate-400">
              {configured
                ? 'Acesso privado protegido por senha'
                : 'Primeiro acesso · Defina sua senha privada'}
            </p>
          </div>
        </div>

        <p className="text-sm text-slate-300 leading-relaxed">
          {configured
            ? 'Digite sua senha para desbloquear as consultas oficiais da CAIXA e a geração de vídeos.'
            : 'Crie uma senha pessoal (mínimo de 6 caracteres) para proteger o acesso ao aplicativo no servidor.'}
        </p>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="auth-password" className="block text-xs font-semibold text-slate-300">
              {configured ? 'Senha de acesso' : 'Nova senha'}
            </label>
            <div className="relative">
              <input
                id="auth-password"
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete={configured ? 'current-password' : 'new-password'}
                placeholder="Digite sua senha"
                className="w-full min-h-[44px] bg-slate-950 border border-slate-700 focus:border-amber-400 rounded-xl px-3.5 pr-11 text-sm text-white outline-none transition"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                className="absolute right-2 top-1/2 -translate-y-1/2 p-2 text-slate-400 hover:text-slate-200 cursor-pointer"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {!configured && (
            <div className="space-y-1.5">
              <label
                htmlFor="auth-password-confirm"
                className="block text-xs font-semibold text-slate-300"
              >
                Confirme a senha
              </label>
              <input
                id="auth-password-confirm"
                type={showPassword ? 'text' : 'password'}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                autoComplete="new-password"
                placeholder="Repita a senha"
                className="w-full min-h-[44px] bg-slate-950 border border-slate-700 focus:border-amber-400 rounded-xl px-3.5 text-sm text-white outline-none transition"
              />
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="rounded-xl bg-red-950/60 border border-red-700/60 px-3.5 py-2.5 text-xs text-red-200"
            >
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full min-h-[44px] rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-60 text-slate-950 font-bold text-sm inline-flex items-center justify-center gap-2 transition cursor-pointer"
          >
            <ShieldCheck className="w-4 h-4" />
            <span>
              {submitting
                ? 'Verificando...'
                : configured
                  ? 'Entrar no LotoStudio HD'
                  : 'Salvar Senha e Entrar'}
            </span>
          </button>
        </form>
      </div>
    </div>
  );
};
