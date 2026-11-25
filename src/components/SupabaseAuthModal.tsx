import React, { useState } from 'react';
import { X, Mail, Lock, User, LogIn, Sparkles, AlertCircle, CheckCircle2 } from 'lucide-react';
import { useIestStore } from '../context/IestStoreContext';

interface SupabaseAuthModalProps {
  open: boolean;
  onClose: () => void;
  subtitle?: string;
}

export const SupabaseAuthModal: React.FC<SupabaseAuthModalProps> = ({
  open,
  onClose,
  subtitle,
}) => {
  const {
    loginWithEmailPassword,
    registerWithEmailPassword,
    sendMagicLink,
    loginWithGoogle,
  } = useIestStore();

  const [mode, setMode] = useState<'signin' | 'signup' | 'magic'>('signin');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setFeedback(null);

    if (mode === 'signin') {
      const res = await loginWithEmailPassword(email, password);
      setLoading(false);
      if (res.ok) {
        onClose();
      } else {
        setFeedback({ type: 'error', text: res.message });
      }
      return;
    }

    if (mode === 'signup') {
      const res = await registerWithEmailPassword(email, password, fullName);
      setLoading(false);
      if (res.ok && !res.needsEmailConfirmation) {
        onClose();
      } else {
        setFeedback({ type: res.ok ? 'success' : 'error', text: res.message });
      }
      return;
    }

    const res = await sendMagicLink(email);
    setLoading(false);
    setFeedback({ type: res.ok ? 'success' : 'error', text: res.message });
  };

  const handleGoogleLogin = async () => {
    setLoading(true);
    setFeedback(null);
    try {
      await loginWithGoogle();
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text:
          err?.message?.toLowerCase().includes('provider') ||
          err?.message?.toLowerCase().includes('not enabled')
            ? 'O login via Google OAuth não está habilitado neste projeto Supabase. Utilize E-mail e Senha ou Link de Acesso.'
            : err?.message || 'Não foi possível iniciar o login com Google.',
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Autenticação Supabase IEST"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
    >
      <div className="bg-white border border-stone-200 rounded-2xl max-w-md w-full p-6 space-y-5 shadow-xl">
        <div className="flex items-start justify-between gap-4 border-b border-stone-100 pb-3">
          <div>
            <h2 className="text-lg font-display font-bold text-stone-900">
              Acessar Conta — IEST Digital
            </h2>
            <p className="text-xs text-stone-600 mt-0.5">
              {subtitle ||
                'Entre com seu e-mail e senha cadastrados, solicite um link de acesso ou utilize sua conta Google (se habilitada).'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar janela de login"
            className="p-1.5 rounded-lg text-stone-500 hover:bg-stone-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-3 gap-1 p-1 bg-[#f4eeea] rounded-xl text-xs font-semibold">
          <button
            type="button"
            onClick={() => {
              setMode('signin');
              setFeedback(null);
            }}
            className={`py-1.5 rounded-lg cursor-pointer ${
              mode === 'signin' ? 'bg-burgundy-900 text-white' : 'text-stone-700'
            }`}
          >
            Entrar
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('signup');
              setFeedback(null);
            }}
            className={`py-1.5 rounded-lg cursor-pointer ${
              mode === 'signup' ? 'bg-burgundy-900 text-white' : 'text-stone-700'
            }`}
          >
            Criar Conta
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('magic');
              setFeedback(null);
            }}
            className={`py-1.5 rounded-lg cursor-pointer ${
              mode === 'magic' ? 'bg-burgundy-900 text-white' : 'text-stone-700'
            }`}
          >
            Link por E-mail
          </button>
        </div>

        {feedback && (
          <div
            role="alert"
            className={`p-3 rounded-xl border text-xs flex items-start gap-2 ${
              feedback.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                : 'bg-red-50 border-red-200 text-red-950'
            }`}
          >
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
            )}
            <span>{feedback.text}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3 text-xs">
          {mode === 'signup' && (
            <div>
              <label className="block font-semibold text-stone-700 mb-1">Nome Completo</label>
              <div className="relative">
                <User className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Seu nome completo"
                  className="w-full pl-9 pr-3 py-2 border border-stone-300 rounded-xl"
                />
              </div>
            </div>
          )}

          <div>
            <label className="block font-semibold text-stone-700 mb-1">E-mail *</label>
            <div className="relative">
              <Mail className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="nome@exemplo.com"
                className="w-full pl-9 pr-3 py-2 border border-stone-300 rounded-xl"
              />
            </div>
          </div>

          {mode !== 'magic' && (
            <div>
              <label className="block font-semibold text-stone-700 mb-1">Senha *</label>
              <div className="relative">
                <Lock className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Mínimo 6 caracteres"
                  className="w-full pl-9 pr-3 py-2 border border-stone-300 rounded-xl"
                />
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 bg-burgundy-900 text-white font-semibold rounded-xl hover:bg-burgundy-800 disabled:opacity-50 cursor-pointer flex items-center justify-center gap-1.5"
          >
            {mode === 'magic' ? <Sparkles className="w-3.5 h-3.5" /> : <LogIn className="w-3.5 h-3.5" />}
            <span>
              {loading
                ? 'Processando...'
                : mode === 'signin'
                  ? 'Entrar com E-mail e Senha'
                  : mode === 'signup'
                    ? 'Criar Conta no Supabase'
                    : 'Enviar Link de Acesso'}
            </span>
          </button>
        </form>

        <div className="relative flex items-center py-1">
          <div className="flex-grow border-t border-stone-200" />
          <span className="shrink mx-3 text-[11px] text-stone-400 uppercase font-semibold">ou</span>
          <div className="flex-grow border-t border-stone-200" />
        </div>

        <button
          type="button"
          disabled={loading}
          onClick={handleGoogleLogin}
          className="w-full py-2.5 bg-stone-100 hover:bg-stone-200 text-stone-800 text-xs font-semibold rounded-xl border border-stone-300 cursor-pointer"
        >
          Continuar com Google OAuth
        </button>
      </div>
    </div>
  );
};
