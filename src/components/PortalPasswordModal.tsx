import React, { useState, useEffect } from 'react';
import { Lock, ShieldCheck, ChefHat, Eye, EyeOff, AlertCircle } from 'lucide-react';

interface PortalPasswordModalProps {
  portalType: 'diretor' | 'cozinha';
  onSuccess: (token: string) => void;
  onCancel: () => void;
}

export const PortalPasswordModal: React.FC<PortalPasswordModalProps> = ({
  portalType,
  onSuccess,
  onCancel,
}) => {
  const [passwordInput, setPasswordInput] = useState('');
  const [confirmPasswordInput, setConfirmPasswordInput] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [needsSetup, setNeedsSetup] = useState<boolean>(false);
  const [loadingStatus, setLoadingStatus] = useState<boolean>(true);
  const [submitting, setSubmitting] = useState<boolean>(false);

  const isDirector = portalType === 'diretor';
  const portalTitle = isDirector ? 'Gabinete da Direção' : 'Cozinha & Cantina';
  const portalSubtitle = isDirector
    ? 'Área restrita ao Diretor para análise, aprovação de matrículas e regulação de vagas.'
    : 'Área restrita aos Cozinheiros para atualização de cardápio, produção e preparo de pedidos.';

  useEffect(() => {
    let active = true;
    setLoadingStatus(true);
    fetch('/api/staff/status')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!active || !data) return;
        const info = isDirector ? data.diretor : data.cozinha;
        setNeedsSetup(Boolean(info?.needsSetup));
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoadingStatus(false);
      });
    return () => {
      active = false;
    };
  }, [isDirector]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (needsSetup) {
      if (passwordInput.trim().length < 6) {
        setErrorMsg('A senha inicial deve ter no mínimo 6 caracteres.');
        return;
      }
      if (passwordInput !== confirmPasswordInput) {
        setErrorMsg('A confirmação não coincide com a senha digitada.');
        return;
      }
      setSubmitting(true);
      try {
        const res = await fetch('/api/staff/claim', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ portalType, password: passwordInput.trim() }),
        });
        const data = await res.json();
        if (!res.ok || !data.token) {
          setErrorMsg(data.error || 'Não foi possível definir a senha inicial.');
          if (res.status === 409) {
            setNeedsSetup(false);
          }
          return;
        }
        onSuccess(data.token);
      } catch {
        setErrorMsg('Erro de comunicação com o servidor.');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/staff/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ portalType, password: passwordInput.trim() }),
      });
      const data = await res.json();
      if (!res.ok || !data.token) {
        if (data.needsSetup) {
          setNeedsSetup(true);
        }
        setErrorMsg(data.error || 'Senha incorreta. Verifique e tente novamente.');
        return;
      }
      onSuccess(data.token);
    } catch {
      setErrorMsg('Erro de comunicação com o servidor.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-stone-900/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white border border-stone-200 rounded-2xl max-w-md w-full p-6 sm:p-8 shadow-2xl space-y-6 animate-in fade-in zoom-in-95 duration-150">
        <div className="text-center space-y-3">
          <div className="relative mx-auto w-16 h-16 flex items-center justify-center">
            <div
              className={`w-16 h-16 rounded-2xl flex items-center justify-center ${
                isDirector
                  ? 'bg-burgundy-900 text-white'
                  : 'bg-emerald-100 text-emerald-800'
              }`}
            >
              {isDirector ? (
                <ShieldCheck className="w-8 h-8" />
              ) : (
                <ChefHat className="w-8 h-8" />
              )}
            </div>
            <div className="absolute -bottom-1 -right-1 bg-white rounded-full p-1 border border-stone-200 shadow-xs">
              <Lock className="w-3.5 h-3.5 text-stone-700" />
            </div>
          </div>

          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-burgundy-900">
              {needsSetup ? 'Configuração Inicial Segura' : 'Acesso Protegido por Senha'}
            </div>
            <h2 className="text-xl font-display font-bold text-stone-900 mt-0.5">
              {portalTitle}
            </h2>
            <p className="text-xs text-stone-600 mt-1 leading-relaxed">
              {needsSetup
                ? 'Primeiro acesso detectado: defina uma senha forte exclusiva (mínimo 6 caracteres) para proteger este portal no servidor.'
                : portalSubtitle}
            </p>
          </div>
        </div>

        {errorMsg && (
          <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-900 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-stone-700 mb-1.5">
              {needsSetup
                ? `Nova Senha Inicial ${isDirector ? 'do Diretor' : 'da Cozinha'}`
                : `Senha de Acesso ${isDirector ? 'do Diretor' : 'da Cozinha'}`}
            </label>
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                autoFocus
                required
                disabled={loadingStatus || submitting}
                value={passwordInput}
                onChange={(e) => {
                  setPasswordInput(e.target.value);
                  setErrorMsg(null);
                }}
                placeholder={
                  needsSetup
                    ? 'Mínimo 6 caracteres'
                    : isDirector
                      ? 'Digite a senha do diretor'
                      : 'Digite a senha da cozinha'
                }
                className="w-full px-3.5 py-2.5 text-sm border border-stone-300 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-burgundy-900 focus:border-burgundy-900 pr-10"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-700 cursor-pointer"
                title={showPassword ? 'Ocultar senha' : 'Ver senha'}
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {needsSetup && (
            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1.5">
                Confirmar Senha Inicial
              </label>
              <input
                type={showPassword ? 'text' : 'password'}
                required
                disabled={loadingStatus || submitting}
                value={confirmPasswordInput}
                onChange={(e) => {
                  setConfirmPasswordInput(e.target.value);
                  setErrorMsg(null);
                }}
                placeholder="Repita a senha escolhida"
                className="w-full px-3.5 py-2.5 text-sm border border-stone-300 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-burgundy-900 focus:border-burgundy-900"
              />
            </div>
          )}

          <div className="flex items-center gap-3 pt-2">
            <button
              type="button"
              onClick={onCancel}
              className="flex-1 py-2.5 px-4 text-xs font-semibold text-stone-700 bg-stone-100 hover:bg-stone-200 rounded-xl transition-colors cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={loadingStatus || submitting}
              className="flex-1 py-2.5 px-4 text-xs font-semibold text-white bg-burgundy-900 hover:bg-burgundy-800 rounded-xl transition-colors cursor-pointer shadow-xs disabled:opacity-60"
            >
              {submitting
                ? 'Validando...'
                : needsSetup
                  ? 'Definir Senha e Acessar'
                  : 'Acessar Painel'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
