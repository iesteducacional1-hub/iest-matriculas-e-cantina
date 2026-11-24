import React, { useState } from 'react';
import { Lock, ShieldCheck, ChefHat, Eye, EyeOff, AlertCircle } from 'lucide-react';
import { IEST_LOGO_IMAGE } from '../context/IestStoreContext';

interface PortalPasswordModalProps {
  portalType: 'diretor' | 'cozinha';
  onSuccess: () => void;
  onCancel: () => void;
  expectedPassword: string;
}

export const PortalPasswordModal: React.FC<PortalPasswordModalProps> = ({
  portalType,
  onSuccess,
  onCancel,
  expectedPassword,
}) => {
  const [passwordInput, setPasswordInput] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const isDirector = portalType === 'diretor';
  const portalTitle = isDirector ? 'Gabinete da Direção' : 'Cozinha & Cantina';
  const portalSubtitle = isDirector
    ? 'Área restrita ao Diretor para análise, aprovação de matrículas e regulação de vagas.'
    : 'Área restrita aos Cozinheiros para atualização de cardápio, produção e preparo de pedidos.';

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (passwordInput === expectedPassword) {
      setErrorMsg(null);
      onSuccess();
    } else {
      setErrorMsg(
        isDirector
          ? 'Senha do Diretor incorreta. Digite a senha cadastrada (padrão inicial: diretor123).'
          : 'Senha da Cozinha incorreta. Digite a senha cadastrada (padrão inicial: cozinha123).'
      );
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
              Acesso Protegido por Senha
            </div>
            <h2 className="text-xl font-display font-bold text-stone-900 mt-0.5">
              {portalTitle}
            </h2>
            <p className="text-xs text-stone-600 mt-1 leading-relaxed">
              {portalSubtitle}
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
              Senha de Acesso {isDirector ? 'do Diretor' : 'da Cozinha'}
            </label>
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                autoFocus
                required
                value={passwordInput}
                onChange={(e) => {
                  setPasswordInput(e.target.value);
                  setErrorMsg(null);
                }}
                placeholder={isDirector ? 'Digite a senha do diretor' : 'Digite a senha da cozinha'}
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
            <div className="text-[11px] text-stone-400 mt-1 flex justify-between">
              <span>Senha padrão inicial: {isDirector ? 'diretor123' : 'cozinha123'}</span>
            </div>
          </div>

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
              className="flex-1 py-2.5 px-4 text-xs font-semibold text-white bg-burgundy-900 hover:bg-burgundy-800 rounded-xl transition-colors cursor-pointer shadow-xs"
            >
              Acessar Painel
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
