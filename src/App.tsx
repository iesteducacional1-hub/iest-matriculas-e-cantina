import React, { useState } from 'react';
import { IestStoreProvider, useIestStore, IEST_LOGO_IMAGE } from './context/IestStoreContext';
import { HomeView } from './components/HomeView';
import { EnrollmentsView } from './components/EnrollmentsView';
import { CanteenView } from './components/CanteenView';
import { GuardianAreaView } from './components/GuardianAreaView';
import { DirectorPortalView } from './components/DirectorPortalView';
import { KitchenPortalView } from './components/KitchenPortalView';
import { PortalPasswordModal } from './components/PortalPasswordModal';
import {
  ShieldCheck,
  ChefHat,
  Lock,
  ArrowLeft,
  ChevronRight,
  Compass,
  CheckCircle2,
} from 'lucide-react';

export type MainTab =
  | 'inicio'
  | 'matriculas'
  | 'cantina'
  | 'responsavel'
  | 'diretor'
  | 'cozinha';

const TAB_GUIDE_METADATA: Record<
  MainTab,
  { title: string; subtitle: string }
> = {
  inicio: {
    title: 'Página Inicial',
    subtitle:
      'Escolha abaixo o que deseja fazer: matricular um aluno, pedir lanche na cantina ou acessar a área da sua família.',
  },
  matriculas: {
    title: 'Matrículas Escolares',
    subtitle:
      'Veja as vagas disponíveis por turma, envie uma nova matrícula em 5 passos simples ou consulte seu protocolo.',
  },
  cantina: {
    title: 'Cantina Online (Sem Filas)',
    subtitle:
      'Adicione os lanches ao carrinho, escolha para qual filho é o pedido e pague com Pix ou Cartão.',
  },
  responsavel: {
    title: 'Área da Família',
    subtitle:
      'Acompanhe seus filhos vinculados, o andamento das matrículas, o preparo dos lanches e os avisos da escola.',
  },
  diretor: {
    title: 'Painel do Diretor (Matrículas e Vagas)',
    subtitle:
      'Ambiente exclusivo da direção para aprovar matrículas, ajustar vagas por turma e consultar relatórios.',
  },
  cozinha: {
    title: 'Painel da Cozinha (Cardápio e Pedidos)',
    subtitle:
      'Ambiente exclusivo das cozinheiras para preparar pedidos pagos, atualizar quantidades do dia e cadastrar alimentos.',
  },
};

function AppShell() {
  const {
    setActiveRole,
    cart,
    notifications,
    operationalConfig,
    directorPassword,
    canteenPassword,
  } = useIestStore();

  const [activeTab, setActiveTab] = useState<MainTab>('inicio');

  // Password-authenticated session flags
  const [isDirectorUnlocked, setIsDirectorUnlocked] = useState<boolean>(false);
  const [isKitchenUnlocked, setIsKitchenUnlocked] = useState<boolean>(false);

  // Password modal trigger state
  const [pendingPortalModal, setPendingPortalModal] = useState<'diretor' | 'cozinha' | null>(null);

  const cartUnits = cart.reduce((acc, c) => acc + c.quantity, 0);
  const unreadNotifs = notifications.filter((n) => !n.read).length;

  // Intercept navigation to Director or Kitchen to enforce separate passwords
  const handleNavigateToTab = (tab: MainTab) => {
    if (tab === 'diretor') {
      if (!isDirectorUnlocked) {
        setPendingPortalModal('diretor');
        return;
      }
      setActiveRole('direcao');
    } else if (tab === 'cozinha') {
      if (!isKitchenUnlocked) {
        setPendingPortalModal('cozinha');
        return;
      }
      setActiveRole('cozinheira');
    } else {
      setActiveRole('responsavel');
    }
    setActiveTab(tab);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handlePasswordSuccess = () => {
    if (pendingPortalModal === 'diretor') {
      setIsDirectorUnlocked(true);
      setActiveRole('direcao');
      setActiveTab('diretor');
    } else if (pendingPortalModal === 'cozinha') {
      setIsKitchenUnlocked(true);
      setActiveRole('cozinheira');
      setActiveTab('cozinha');
    }
    setPendingPortalModal(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleLogoutDirector = () => {
    setIsDirectorUnlocked(false);
    setActiveRole('responsavel');
    setActiveTab('inicio');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleLogoutKitchen = () => {
    setIsKitchenUnlocked(false);
    setActiveRole('responsavel');
    setActiveTab('inicio');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const currentGuide = TAB_GUIDE_METADATA[activeTab];

  return (
    <div className="min-h-screen flex flex-col bg-[#faf8f6] text-stone-900">
      {/* Password Modal when attempting to access Director or Kitchen without password */}
      {pendingPortalModal && (
        <PortalPasswordModal
          portalType={pendingPortalModal}
          expectedPassword={
            pendingPortalModal === 'diretor' ? directorPassword : canteenPassword
          }
          onSuccess={handlePasswordSuccess}
          onCancel={() => setPendingPortalModal(null)}
        />
      )}

      {/* Strict 3-Zone Top Bar Contract on Desktop + Full Tappable Nav on Mobile */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-stone-200">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-4 md:gap-8 px-4 sm:px-6 lg:px-8 py-3">
          {/* Zone 1: Brand mark with official IEST crest */}
          <button
            type="button"
            onClick={() => handleNavigateToTab('inicio')}
            className="inline-flex items-center gap-3 text-lg font-display font-bold tracking-tight text-burgundy-950 whitespace-nowrap shrink-0 cursor-pointer text-left"
          >
            <img
              src={IEST_LOGO_IMAGE}
              alt="Brasão Oficial IEST"
              referrerPolicy="no-referrer"
              className="w-10 h-10 rounded-full object-contain shrink-0"
            />
            <div>
              <span className="block leading-none">IEST Educação</span>
              <span className="block text-[11px] font-sans font-normal text-stone-500 mt-0.5">
                Portal das Famílias &amp; Cantina
              </span>
            </div>
          </button>

          {/* Zone 2: 4 clean single-line text navigation links for Families */}
          <nav
            aria-label="Navegação Principal"
            className="hidden md:flex items-center gap-7 text-sm font-medium text-stone-600"
          >
            {(
              [
                { id: 'inicio', label: 'Início' },
                { id: 'matriculas', label: 'Matrículas' },
                {
                  id: 'cantina',
                  label: cartUnits > 0 ? `Cantina Online (${cartUnits})` : 'Cantina Online',
                },
                {
                  id: 'responsavel',
                  label:
                    unreadNotifs > 0
                      ? `Área da Família (${unreadNotifs})`
                      : 'Área da Família',
                },
              ] as const
            ).map((navItem) => {
              const isCurrent = activeTab === navItem.id;
              return (
                <button
                  key={navItem.id}
                  type="button"
                  onClick={() => handleNavigateToTab(navItem.id)}
                  className={`py-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 ${
                    isCurrent
                      ? 'text-burgundy-900 border-burgundy-900 font-bold'
                      : 'text-stone-600 border-transparent hover:text-burgundy-950 hover:border-burgundy-200'
                  }`}
                >
                  {navItem.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 Contextual Primary Action */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => handleNavigateToTab(cartUnits > 0 ? 'cantina' : 'matriculas')}
              className="px-4 py-2.5 text-xs font-semibold text-white bg-burgundy-900 rounded-xl hover:bg-burgundy-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-xs"
            >
              {cartUnits > 0 ? `Ver Carrinho (${cartUnits})` : 'Fazer Matrícula'}
            </button>
          </div>
        </div>

        {/* Mobile Quick Navigation Bar (<768px) */}
        <nav
          aria-label="Navegação Mobile"
          className="md:hidden flex items-center justify-between gap-1.5 px-3 py-2 bg-[#f5f0eb] border-t border-stone-200 overflow-x-auto"
        >
          {(
            [
              { id: 'inicio', label: 'Início' },
              { id: 'matriculas', label: 'Matrículas' },
              {
                id: 'cantina',
                label: cartUnits > 0 ? `Cantina (${cartUnits})` : 'Cantina',
              },
              {
                id: 'responsavel',
                label: unreadNotifs > 0 ? `Família (${unreadNotifs})` : 'Família',
              },
              { id: 'diretor', label: 'Diretor 🔒' },
              { id: 'cozinha', label: 'Cozinha 🔒' },
            ] as const
          ).map((navItem) => {
            const isCurrent = activeTab === navItem.id;
            return (
              <button
                key={navItem.id}
                type="button"
                onClick={() => handleNavigateToTab(navItem.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                  isCurrent
                    ? 'bg-burgundy-900 text-white font-semibold'
                    : 'text-stone-700 bg-white/80 border border-stone-200/80 hover:bg-burgundy-100/60'
                }`}
              >
                {navItem.label}
              </button>
            );
          })}
        </nav>
      </header>

      {/* Guided Orientation Bar & Staff Portals Switcher */}
      <div className="bg-[#f4eeea] border-b border-stone-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-2.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3 text-xs">
          {/* Left: Interactive Breadcrumb + Back button + Contextual Guidance */}
          <div className="flex flex-wrap items-center gap-2 text-stone-700">
            {activeTab !== 'inicio' && (
              <button
                type="button"
                onClick={() => handleNavigateToTab('inicio')}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-stone-300 text-stone-800 font-semibold hover:bg-stone-100 transition-colors cursor-pointer shrink-0"
              >
                <ArrowLeft className="w-3.5 h-3.5 text-burgundy-900" />
                <span>Voltar ao Início</span>
              </button>
            )}

            <div className="inline-flex items-center gap-1.5 font-medium text-stone-600">
              <Compass className="w-3.5 h-3.5 text-burgundy-900 shrink-0" />
              <span>Você está em:</span>
              {activeTab !== 'inicio' && (
                <>
                  <button
                    type="button"
                    onClick={() => handleNavigateToTab('inicio')}
                    className="hover:underline text-stone-600 cursor-pointer"
                  >
                    Início
                  </button>
                  <ChevronRight className="w-3.5 h-3.5 text-stone-400" />
                </>
              )}
              <strong className="text-burgundy-950 font-semibold">{currentGuide.title}</strong>
            </div>

            <span className="hidden xl:inline text-stone-400" aria-hidden="true">
              —
            </span>
            <span className="text-stone-600 hidden sm:inline">{currentGuide.subtitle}</span>
          </div>

          {/* Right: Dedicated Staff Management Buttons (Protected by Separate Passwords) */}
          <div className="flex items-center gap-2 overflow-x-auto shrink-0">
            <span className="text-stone-500 font-medium hidden sm:inline">
              Acesso da Equipe:
            </span>

            <button
              type="button"
              onClick={() => handleNavigateToTab('diretor')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                activeTab === 'diretor'
                  ? 'bg-burgundy-950 text-white shadow-xs'
                  : 'bg-white text-stone-800 border border-stone-300 hover:bg-burgundy-50 hover:border-burgundy-200'
              }`}
            >
              <ShieldCheck
                className={`w-3.5 h-3.5 ${
                  activeTab === 'diretor' ? 'text-white' : 'text-burgundy-900'
                }`}
              />
              <span>Painel Diretor</span>
              {isDirectorUnlocked ? (
                <CheckCircle2 className="w-3 h-3 text-emerald-500" />
              ) : (
                <Lock className="w-3 h-3 text-stone-400" />
              )}
            </button>

            <button
              type="button"
              onClick={() => handleNavigateToTab('cozinha')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                activeTab === 'cozinha'
                  ? 'bg-emerald-900 text-white shadow-xs'
                  : 'bg-white text-stone-800 border border-stone-300 hover:bg-emerald-50 hover:border-emerald-200'
              }`}
            >
              <ChefHat
                className={`w-3.5 h-3.5 ${
                  activeTab === 'cozinha' ? 'text-white' : 'text-emerald-700'
                }`}
              />
              <span>Painel Cozinha</span>
              {isKitchenUnlocked ? (
                <CheckCircle2 className="w-3 h-3 text-emerald-500" />
              ) : (
                <Lock className="w-3 h-3 text-stone-400" />
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Main Content Area */}
      <main className="flex-1">
        {activeTab === 'inicio' && <HomeView onNavigate={handleNavigateToTab} />}
        {activeTab === 'matriculas' && <EnrollmentsView onNavigate={handleNavigateToTab} />}
        {activeTab === 'cantina' && <CanteenView onNavigate={handleNavigateToTab} />}
        {activeTab === 'responsavel' && <GuardianAreaView onNavigate={handleNavigateToTab} />}
        {activeTab === 'diretor' && (
          <DirectorPortalView
            onLogout={handleLogoutDirector}
            onSwitchToKitchen={() => handleNavigateToTab('cozinha')}
          />
        )}
        {activeTab === 'cozinha' && (
          <KitchenPortalView
            onLogout={handleLogoutKitchen}
            onSwitchToDirector={() => handleNavigateToTab('diretor')}
          />
        )}
      </main>

      {/* Quiet Institutional Footer */}
      <footer className="bg-white border-t border-stone-200 mt-14">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6 text-xs text-stone-600">
          <div className="flex items-center gap-3.5">
            <img
              src={IEST_LOGO_IMAGE}
              alt="Brasão IEST"
              referrerPolicy="no-referrer"
              className="w-11 h-11 rounded-full object-contain shrink-0"
            />
            <div className="space-y-1">
              <div className="font-display font-bold text-burgundy-950 text-sm">
                {operationalConfig.schoolName}
              </div>
              <div>
                Plataforma Escolar de Matrículas Online e Cantina sem Filas · Proteção de Dados
                LGPD ({operationalConfig.lgpdDpoContact})
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4 font-medium">
            <button
              type="button"
              onClick={() => handleNavigateToTab('inicio')}
              className="hover:text-burgundy-900 cursor-pointer"
            >
              Início
            </button>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={() => handleNavigateToTab('matriculas')}
              className="hover:text-burgundy-900 cursor-pointer"
            >
              Matrículas {operationalConfig.academicYear}
            </button>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={() => handleNavigateToTab('cantina')}
              className="hover:text-burgundy-900 cursor-pointer"
            >
              Cantina Online
            </button>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={() => handleNavigateToTab('responsavel')}
              className="hover:text-burgundy-900 cursor-pointer"
            >
              Área da Família
            </button>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={() => handleNavigateToTab('diretor')}
              className="hover:text-burgundy-900 cursor-pointer text-stone-700"
            >
              Painel Diretor 🔒
            </button>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={() => handleNavigateToTab('cozinha')}
              className="hover:text-emerald-800 cursor-pointer text-stone-700"
            >
              Painel Cozinha 🔒
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}

export default function App() {
  return (
    <IestStoreProvider>
      <AppShell />
    </IestStoreProvider>
  );
}
