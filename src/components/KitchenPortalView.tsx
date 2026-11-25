import React, { useState, useEffect } from 'react';
import {
  ChefHat,
  Plus,
  PauseCircle,
  PlayCircle,
  CheckCircle2,
  AlertCircle,
  Clock,
  LogOut,
  KeyRound,
  UtensilsCrossed,
  Layers,
  ArrowRight,
  AlertTriangle,
  HelpCircle,
  Minus,
  RefreshCw,
  LogIn,
} from 'lucide-react';
import {
  useIestStore,
  IMG_SANDUICHE,
  IMG_SUCO,
  IMG_SALGADO,
} from '../context/IestStoreContext';
import {
  formatBRL,
  ShiftType,
  PrepStatus,
  getFriendlyPaymentStatusLabel,
  getFriendlyPrepStatusLabel,
  getFriendlyPaymentMethodLabel,
} from '../utils/iestRules';
import { OrderLineItem } from '../types/iest';
import { SupabaseAuthModal } from './SupabaseAuthModal';

interface KitchenPortalViewProps {
  onLogout: () => void;
  onSwitchToDirector?: () => void;
}

export const KitchenPortalView: React.FC<KitchenPortalViewProps> = ({
  onLogout,
  onSwitchToDirector,
}) => {
  const {
    firebaseUser,
    currentUser,
    syncingData,
    refreshDataFromSupabase,
    products,
    orders,
    students,
    stockLogs,
    saveCanteenProduct,
    toggleProductPauseOrActive,
    adjustProductStock,
    advanceOrderPrepStatus,
    confirmOrderPaymentWebhook,
    changeStaffPortalPassword,
  } = useIestStore();

  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  // Subtabs within Kitchen portal
  const [kitchenTab, setKitchenTab] = useState<'pedidos' | 'cardapio' | 'estoque' | 'seguranca'>(
    'pedidos'
  );

  // Filter for real-time kitchen queue
  const [kitchenOrderFilter, setKitchenOrderFilter] = useState<'todos' | PrepStatus>('todos');

  // Confirmation dialog state before ending sales of an item
  const [confirmEndSaleProductId, setConfirmEndSaleProductId] = useState<string | null>(null);

  // Form State for creating / editing daily products
  const [prodFormId, setProdFormId] = useState<string>('');
  const [prodName, setProdName] = useState<string>('');
  const [prodDesc, setProdDesc] = useState<string>('');
  const [prodCategory, setProdCategory] = useState<string>('Lanches Naturais');
  const [prodPrice, setProdPrice] = useState<string>('');
  const [prodDate, setProdDate] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [prodShift, setProdShift] = useState<ShiftType>('Manhã');
  const [prodQty, setProdQty] = useState<string>('');
  const [prodStart, setProdStart] = useState<string>('06:30');
  const [prodEnd, setProdEnd] = useState<string>('10:30');
  const [prodImage, setProdImage] = useState<string>(IMG_SANDUICHE);

  // Stock Adjustment State
  const [adjProductId, setAdjProductId] = useState<string>(products[0]?.productId || '');
  useEffect(() => {
    if (products.length > 0 && !products.some((p) => p.productId === adjProductId)) {
      setAdjProductId(products[0].productId);
    }
  }, [products, adjProductId]);
  const [adjType, setAdjType] = useState<'producao' | 'reposicao' | 'perda' | 'ajuste'>(
    'reposicao'
  );
  const [adjQty, setAdjQty] = useState<string>('');
  const [adjReason, setAdjReason] = useState<string>('');

  // Password Change State
  const [currentPwdInput, setCurrentPwdInput] = useState<string>('');
  const [newPwdInput, setNewPwdInput] = useState<string>('');
  const [confirmPwdInput, setConfirmPwdInput] = useState<string>('');

  // Quick counters for the cook
  const countWaitingPayment = orders.filter((o) => o.prepStatus === 'aguardando_pagamento').length;
  const countReadyToStart = orders.filter((o) => o.prepStatus === 'confirmado').length;
  const countInPrep = orders.filter((o) => o.prepStatus === 'em_preparacao').length;
  const countReadyPickup = orders.filter((o) => o.prepStatus === 'pronto_retirada').length;
  const countDelivered = orders.filter((o) => o.prepStatus === 'entregue').length;

  // Handle Product Save
  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prodName.trim() || Number(prodPrice) <= 0 || Number(prodQty) < 0) {
      setFeedback({
        type: 'error',
        text: 'Preencha o nome do alimento, um preço válido e a quantidade produzida.',
      });
      return;
    }

    const res = await saveCanteenProduct({
      productId: prodFormId || undefined,
      name: prodName,
      description: prodDesc || 'Preparado diariamente na cozinha escolar do IEST.',
      category: prodCategory,
      price: Number(prodPrice),
      imageUrl: prodImage,
      productionDate: prodDate,
      shift: prodShift,
      producedQty: Number(prodQty),
      orderStartTime: prodStart,
      orderEndTime: prodEnd,
      active: true,
      paused: false,
    });

    setFeedback({ type: res.ok ? 'success' : 'error', text: res.message });
    if (res.ok) {
      setProdFormId('');
      setProdName('');
      setProdDesc('');
    }
  };

  const handleLoadProductForEdit = (pId: string) => {
    const found = products.find((p) => p.productId === pId);
    if (!found) return;
    setProdFormId(found.productId);
    setProdName(found.name);
    setProdDesc(found.description);
    setProdCategory(found.category);
    setProdPrice(String(found.price));
    setProdDate(found.productionDate);
    setProdShift(found.shift);
    setProdQty(String(found.producedQty));
    setProdStart(found.orderStartTime);
    setProdEnd(found.orderEndTime);
    setProdImage(found.imageUrl);
    setKitchenTab('cardapio');
  };

  const handleQuickStockDelta = async (
    productId: string,
    productName: string,
    delta: number
  ) => {
    const type = delta > 0 ? 'reposicao' : 'perda';
    const qty = Math.abs(delta);
    const reason =
      delta > 0
        ? `Reposição rápida (+${qty} unid.) pelo painel do cozinheiro`
        : `Baixa rápida (-${qty} unid.) pelo painel do cozinheiro`;
    const res = await adjustProductStock(productId, type, qty, reason);
    setFeedback({
      type: res.ok ? 'success' : 'error',
      text: res.ok
        ? `Estoque de "${productName}" atualizado (${delta > 0 ? `+${qty}` : `-${qty}`} unid.)!`
        : res.message,
    });
  };

  const handleStockAdjustmentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjProductId || Number(adjQty) <= 0 || !adjReason.trim()) {
      setFeedback({
        type: 'error',
        text: 'Selecione o produto, informe quantidade positiva e o motivo da movimentação.',
      });
      return;
    }
    const res = await adjustProductStock(adjProductId, adjType, Number(adjQty), adjReason);
    setFeedback({ type: res.ok ? 'success' : 'error', text: res.message });
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPwdInput.trim().length < 6) {
      setFeedback({ type: 'error', text: 'A nova senha deve ter no mínimo 6 caracteres.' });
      return;
    }
    if (newPwdInput !== confirmPwdInput) {
      setFeedback({ type: 'error', text: 'A confirmação não coincide com a nova senha.' });
      return;
    }

    const res = await changeStaffPortalPassword(
      'cozinha',
      currentPwdInput.trim(),
      newPwdInput.trim()
    );
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.message });
      return;
    }
    setCurrentPwdInput('');
    setNewPwdInput('');
    setConfirmPwdInput('');
    setFeedback({
      type: 'success',
      text: res.message,
    });
  };

  const filteredOrders = orders.filter((o) =>
    kitchenOrderFilter === 'todos' ? true : o.prepStatus === kitchenOrderFilter
  );

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {/* Top Banner with Dedicated Kitchen Branding and Logout */}
      <div className="bg-white border border-stone-200 rounded-2xl p-6 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-xl bg-emerald-100 flex items-center justify-center text-emerald-800 shrink-0">
            <ChefHat className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded">
                Ambiente Operacional da Cozinha
              </span>
              <span className="text-xs text-stone-500 font-mono">Acesso do Cozinheiro</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-display font-bold text-stone-900 mt-0.5">
              Painel da Cozinha &amp; Cardápio Diário
            </h1>
            <p className="text-xs text-stone-600">
              Prepare os lanches encomendados pelos pais, ajuste a quantidade de comida com 1 clique e avise quando estiver pronto.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start md:self-auto">
          <button
            type="button"
            onClick={() => refreshDataFromSupabase()}
            disabled={syncingData}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-stone-700 bg-stone-100 hover:bg-stone-200 rounded-lg transition-colors cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncingData ? 'animate-spin' : ''}`} />
            <span>Atualizar do Supabase</span>
          </button>

          {onSwitchToDirector && (
            <button
              type="button"
              onClick={onSwitchToDirector}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-stone-700 bg-stone-100 hover:bg-stone-200 rounded-lg transition-colors cursor-pointer"
            >
              <span>Ir para Matrículas (Diretor)</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}

          <button
            type="button"
            onClick={onLogout}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-lg transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>Sair do Painel</span>
          </button>
        </div>
      </div>

      {!firebaseUser ? (
        <div className="p-4 bg-amber-50 border border-amber-200 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs text-amber-950">
          <div className="flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            <div>
              <strong>Autenticação Supabase necessária para ler pedidos e salvar cardápio:</strong> Entre com uma conta autorizada (Cozinha ou Direção) via E-mail/Senha, Link de Acesso ou Google OAuth para que os pedidos dos pais apareçam e suas alterações de estoque sejam gravadas no banco de dados.
            </div>
          </div>
          <button
            type="button"
            onClick={() => setAuthModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-amber-900 text-white font-semibold rounded-xl hover:bg-amber-800 cursor-pointer shrink-0"
          >
            <LogIn className="w-3.5 h-3.5" />
            <span>Entrar na Conta</span>
          </button>
        </div>
      ) : (
        <div className="px-4 py-2.5 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-900 flex flex-wrap items-center justify-between gap-2">
          <span>
            <strong>Sessão Supabase ativa:</strong> {currentUser.email || firebaseUser.email}
          </span>
        </div>
      )}

      {/* Operational Counters Strip (1-Click Filters for the Cook) */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={() => {
            setKitchenTab('pedidos');
            setKitchenOrderFilter('confirmado');
          }}
          className={`p-4 rounded-xl border text-left transition-all cursor-pointer ${
            kitchenTab === 'pedidos' && kitchenOrderFilter === 'confirmado'
              ? 'bg-burgundy-900 text-white border-burgundy-900 shadow-xs'
              : 'bg-white border-stone-200 hover:border-burgundy-800'
          }`}
        >
          <div className="text-[11px] font-bold uppercase tracking-wider opacity-80">
            1. Prontos p/ Iniciar
          </div>
          <div className="text-2xl font-display font-bold mt-1">{countReadyToStart}</div>
          <div className="text-[11px] opacity-80 mt-0.5">
            Pagos · Clique para preparar
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            setKitchenTab('pedidos');
            setKitchenOrderFilter('em_preparacao');
          }}
          className={`p-4 rounded-xl border text-left transition-all cursor-pointer ${
            kitchenTab === 'pedidos' && kitchenOrderFilter === 'em_preparacao'
              ? 'bg-burgundy-900 text-white border-burgundy-900 shadow-xs'
              : 'bg-white border-stone-200 hover:border-burgundy-800'
          }`}
        >
          <div className="text-[11px] font-bold uppercase tracking-wider opacity-80">
            2. Na Bancada (Preparando)
          </div>
          <div className="text-2xl font-display font-bold mt-1">{countInPrep}</div>
          <div className="text-[11px] opacity-80 mt-0.5">
            Sendo embalados agora
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            setKitchenTab('pedidos');
            setKitchenOrderFilter('pronto_retirada');
          }}
          className={`p-4 rounded-xl border text-left transition-all cursor-pointer ${
            kitchenTab === 'pedidos' && kitchenOrderFilter === 'pronto_retirada'
              ? 'bg-emerald-800 text-white border-emerald-900 shadow-xs'
              : 'bg-white border-stone-200 hover:border-emerald-700'
          }`}
        >
          <div className="text-[11px] font-bold uppercase tracking-wider opacity-80">
            3. Prontos no Balcão
          </div>
          <div className="text-2xl font-display font-bold mt-1">{countReadyPickup}</div>
          <div className="text-[11px] opacity-80 mt-0.5">
            Aguardando o aluno retirar
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            setKitchenTab('pedidos');
            setKitchenOrderFilter('entregue');
          }}
          className={`p-4 rounded-xl border text-left transition-all cursor-pointer ${
            kitchenTab === 'pedidos' && kitchenOrderFilter === 'entregue'
              ? 'bg-stone-800 text-white border-stone-900 shadow-xs'
              : 'bg-white border-stone-200 hover:border-stone-400'
          }`}
        >
          <div className="text-[11px] font-bold uppercase tracking-wider opacity-80">
            4. Concluídos e Entregues
          </div>
          <div className="text-2xl font-display font-bold mt-1">{countDelivered}</div>
          <div className="text-[11px] opacity-80 mt-0.5">
            Lanches já entregues hoje
          </div>
        </button>
      </div>

      {/* Internal Navigation Tabs */}
      <div className="flex items-center gap-2 p-1.5 bg-[#f4eeea] rounded-xl overflow-x-auto">
        <button
          type="button"
          onClick={() => setKitchenTab('pedidos')}
          className={`inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
            kitchenTab === 'pedidos'
              ? 'bg-burgundy-900 text-white shadow-xs'
              : 'text-stone-700 hover:text-stone-900'
          }`}
        >
          <UtensilsCrossed className="w-4 h-4 text-emerald-400" />
          <span>1. Fila de Pedidos para Preparar ({orders.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setKitchenTab('cardapio')}
          className={`inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
            kitchenTab === 'cardapio'
              ? 'bg-burgundy-900 text-white shadow-xs'
              : 'text-stone-700 hover:text-stone-900'
          }`}
        >
          <Plus className="w-4 h-4" />
          <span>2. Cardápio do Dia &amp; Quantidades ({products.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setKitchenTab('estoque')}
          className={`inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
            kitchenTab === 'estoque'
              ? 'bg-burgundy-900 text-white shadow-xs'
              : 'text-stone-700 hover:text-stone-900'
          }`}
        >
          <Layers className="w-4 h-4" />
          <span>3. Repor Fornada ou Registrar Perda</span>
        </button>

        <button
          type="button"
          onClick={() => setKitchenTab('seguranca')}
          className={`inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
            kitchenTab === 'seguranca'
              ? 'bg-burgundy-900 text-white shadow-xs'
              : 'text-stone-700 hover:text-stone-900'
          }`}
        >
          <KeyRound className="w-4 h-4 text-amber-500" />
          <span>4. Trocar Senha da Cozinha</span>
        </button>
      </div>

      {feedback && (
        <div
          role="alert"
          className={`p-4 rounded-xl border text-xs font-medium flex items-center justify-between gap-4 ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
              : 'bg-red-50 border-red-200 text-red-950'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-red-700 shrink-0" />
            )}
            <span>{feedback.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="underline cursor-pointer shrink-0 font-semibold"
          >
            Fechar aviso
          </button>
        </div>
      )}

      {/* =================================================================== */}
      {/* 1. FILA DE PEDIDOS EM TEMPO REAL                                    */}
      {/* =================================================================== */}
      {kitchenTab === 'pedidos' && (
        <div className="space-y-6">
          <section className="bg-white border border-stone-200 rounded-2xl p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-stone-100 pb-4">
              <div>
                <h2 className="text-lg font-display font-bold text-stone-900">
                  Pedidos de Lanche dos Alunos
                </h2>
                <p className="text-xs text-stone-600">
                  Siga a ordem dos botões em cada ficha: <strong>1º Iniciar Preparo</strong> &rarr;{' '}
                  <strong>2º Marcar Pronto p/ Retirada</strong> &rarr;{' '}
                  <strong>3º Confirmar Entrega ao Aluno</strong>.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-1 p-1 bg-[#f4eeea] rounded-lg">
                {(
                  [
                    { id: 'todos', label: `Todos (${orders.length})` },
                    {
                      id: 'aguardando_pagamento',
                      label: `Aguardando Pagto (${countWaitingPayment})`,
                    },
                    { id: 'confirmado', label: `Para Iniciar (${countReadyToStart})` },
                    { id: 'em_preparacao', label: `Preparando (${countInPrep})` },
                    { id: 'pronto_retirada', label: `No Balcão (${countReadyPickup})` },
                    { id: 'entregue', label: `Entregues (${countDelivered})` },
                  ] as const
                ).map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => setKitchenOrderFilter(st.id)}
                    className={`px-2.5 py-1.5 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap shrink-0 ${
                      kitchenOrderFilter === st.id
                        ? 'bg-burgundy-900 text-white shadow-xs font-semibold'
                        : 'text-stone-600 hover:text-stone-900'
                    }`}
                  >
                    {st.label}
                  </button>
                ))}
              </div>
            </div>

            {filteredOrders.length === 0 ? (
              <div className="py-12 text-center space-y-3">
                <div className="w-12 h-12 rounded-2xl bg-stone-100 text-stone-500 flex items-center justify-center mx-auto">
                  <UtensilsCrossed className="w-6 h-6" />
                </div>
                <div className="text-sm font-bold text-stone-800">
                  Nenhum pedido de lanche nesta etapa no momento
                </div>
                <p className="text-xs text-stone-500 max-w-md mx-auto">
                  Assim que os pais encomendarem lanches na Cantina Online, os pedidos aparecerão aqui automaticamente com o nome e a turma do aluno.
                </p>
                {kitchenOrderFilter !== 'todos' && (
                  <button
                    type="button"
                    onClick={() => setKitchenOrderFilter('todos')}
                    className="px-4 py-2 bg-stone-100 hover:bg-stone-200 text-stone-800 rounded-lg text-xs font-semibold cursor-pointer"
                  >
                    Mostrar Todos os Pedidos ({orders.length})
                  </button>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {filteredOrders.map((ord) => {
                  const items: OrderLineItem[] = JSON.parse(ord.itemsSummary || '[]');
                  const isPaidOrAuth =
                    ord.paymentStatus === 'confirmado' ||
                    ord.paymentMethod === 'presencial_autorizado';
                  const studentRecord = students.find((s) => s.studentId === ord.studentId);
                  const hasAllergyAlert =
                    studentRecord &&
                    studentRecord.allergies &&
                    !studentRecord.allergies.toLowerCase().includes('nenhuma');

                  return (
                    <div
                      key={ord.orderId}
                      className={`p-5 rounded-xl border space-y-3.5 flex flex-col justify-between ${
                        ord.prepStatus === 'pronto_retirada'
                          ? 'bg-emerald-50/40 border-emerald-300'
                          : ord.prepStatus === 'em_preparacao'
                            ? 'bg-amber-50/30 border-amber-300'
                            : 'bg-[#faf8f6] border-stone-200'
                      }`}
                    >
                      <div className="space-y-3">
                        {/* Order Header */}
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-mono font-bold text-stone-900 bg-white px-2.5 py-1 rounded border border-stone-200">
                            {ord.orderNumber} ·{' '}
                            {new Date(ord.createdAt).toLocaleTimeString('pt-BR', {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                          <span
                            className={`px-2.5 py-1 rounded-full text-[11px] font-bold ${
                              isPaidOrAuth
                                ? 'bg-emerald-100 text-emerald-900'
                                : 'bg-amber-100 text-amber-900'
                            }`}
                          >
                            {getFriendlyPaymentStatusLabel(ord.paymentStatus)} (
                            {getFriendlyPaymentMethodLabel(ord.paymentMethod)})
                          </span>
                        </div>

                        {/* Student & Class Banner */}
                        <div className="p-3 bg-white rounded-xl border border-stone-200">
                          <div className="text-[11px] font-bold uppercase tracking-wider text-stone-400">
                            Entregar no Intervalo para:
                          </div>
                          <h3 className="text-base font-display font-bold text-stone-900">
                            {ord.studentName}
                          </h3>
                          <p className="text-xs text-stone-700 mt-0.5">
                            Turma: <strong>{ord.className}</strong> · Turno:{' '}
                            <strong className="text-burgundy-900">{ord.shift}</strong>
                          </p>
                          <p className="text-[11px] text-stone-500 mt-0.5">
                            Responsável: {ord.guardianName}
                          </p>
                        </div>

                        {/* Allergy / Dietary Restriction Warning directly on Kitchen Card */}
                        {studentRecord && (
                          <div
                            className={`p-2.5 rounded-lg border text-xs flex items-start gap-2 ${
                              hasAllergyAlert
                                ? 'bg-red-50 border-red-200 text-red-950'
                                : 'bg-stone-100 border-stone-200 text-stone-700'
                            }`}
                          >
                            <AlertTriangle
                              className={`w-4 h-4 shrink-0 mt-0.5 ${
                                hasAllergyAlert ? 'text-red-700' : 'text-stone-500'
                              }`}
                            />
                            <div>
                              <span className="font-bold">Ficha Alimentar do Aluno: </span>
                              <span>{studentRecord.allergies}</span>
                            </div>
                          </div>
                        )}

                        {/* Items List */}
                        <div className="bg-white border border-stone-200 rounded-xl p-3 space-y-1.5 text-xs">
                          <div className="text-[11px] font-bold uppercase tracking-wider text-stone-400">
                            Itens para Separar e Embalar:
                          </div>
                          {items.map((it) => (
                            <div
                              key={it.productId}
                              className="flex justify-between items-center font-mono tabular-nums py-1 border-b border-stone-100 last:border-b-0"
                            >
                              <span className="font-bold text-stone-900 text-sm">
                                {it.quantity}x {it.name}
                              </span>
                              <span className="text-stone-600">{formatBRL(it.subtotal)}</span>
                            </div>
                          ))}
                          <div className="pt-1 border-t border-stone-200 flex justify-between font-bold font-mono">
                            <span>Total do Pedido</span>
                            <span className="text-burgundy-900">{formatBRL(ord.totalAmount)}</span>
                          </div>
                        </div>

                        {ord.notes && (
                          <div className="text-xs text-amber-950 bg-amber-50 border border-amber-200 rounded-lg p-2.5">
                            <strong>Recado da Família:</strong> {ord.notes}
                          </div>
                        )}
                      </div>

                      {/* Guided Action Footer for the Cook */}
                      <div className="pt-3 border-t border-stone-200 space-y-2.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-stone-500 font-medium">Etapa Atual:</span>
                          <span className="font-bold text-burgundy-900">
                            {getFriendlyPrepStatusLabel(ord.prepStatus)}
                          </span>
                        </div>

                        {/* Primary Guided Next Action Button */}
                        <div className="flex flex-wrap items-center gap-2">
                          {ord.paymentStatus === 'aguardando_pagamento' && (
                            <button
                              type="button"
                              onClick={async () => {
                                const res = await confirmOrderPaymentWebhook(ord.orderId);
                                setFeedback({
                                  type: res.ok ? 'success' : 'error',
                                  text: res.message,
                                });
                              }}
                              className="w-full py-2.5 px-3 bg-amber-600 text-white text-xs font-bold rounded-lg hover:bg-amber-700 cursor-pointer flex items-center justify-center gap-1.5"
                            >
                              <CheckCircle2 className="w-4 h-4" />
                              <span>1º Confirmar Recebimento do Pagamento</span>
                            </button>
                          )}

                          {isPaidOrAuth && ord.prepStatus === 'confirmado' && (
                            <button
                              type="button"
                              onClick={async () => {
                                const res = await advanceOrderPrepStatus(
                                  ord.orderId,
                                  'em_preparacao'
                                );
                                setFeedback({
                                  type: res.ok ? 'success' : 'error',
                                  text: res.message,
                                });
                              }}
                              className="w-full py-2.5 px-3 bg-burgundy-900 text-white text-xs font-bold rounded-lg hover:bg-burgundy-800 cursor-pointer flex items-center justify-center gap-1.5 shadow-xs"
                            >
                              <ChefHat className="w-4 h-4" />
                              <span>Iniciar Preparo Agora (Colocar na Bancada)</span>
                            </button>
                          )}

                          {ord.prepStatus === 'em_preparacao' && (
                            <button
                              type="button"
                              onClick={async () => {
                                const res = await advanceOrderPrepStatus(
                                  ord.orderId,
                                  'pronto_retirada'
                                );
                                setFeedback({
                                  type: res.ok ? 'success' : 'error',
                                  text: res.message,
                                });
                              }}
                              className="w-full py-2.5 px-3 bg-emerald-700 text-white text-xs font-bold rounded-lg hover:bg-emerald-800 cursor-pointer flex items-center justify-center gap-1.5 shadow-xs"
                            >
                              <CheckCircle2 className="w-4 h-4" />
                              <span>Marcar como Pronto p/ Retirada no Balcão</span>
                            </button>
                          )}

                          {ord.prepStatus === 'pronto_retirada' && (
                            <button
                              type="button"
                              onClick={async () => {
                                const res = await advanceOrderPrepStatus(ord.orderId, 'entregue');
                                setFeedback({
                                  type: res.ok ? 'success' : 'error',
                                  text: res.message,
                                });
                              }}
                              className="w-full py-2.5 px-3 bg-stone-900 text-white text-xs font-bold rounded-lg hover:bg-stone-800 cursor-pointer flex items-center justify-center gap-1.5 shadow-xs"
                            >
                              <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                              <span>Confirmar que o Aluno Retirou o Lanche</span>
                            </button>
                          )}

                          {/* Secondary Direct Jump Buttons if cook wants to change stage directly */}
                          {ord.prepStatus !== 'entregue' && ord.prepStatus !== 'cancelado' && (
                            <div className="w-full flex items-center justify-between gap-1.5 pt-1">
                              <span className="text-[11px] text-stone-400">Atalhos rápidos:</span>
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={async () => {
                                    const res = await advanceOrderPrepStatus(
                                      ord.orderId,
                                      'em_preparacao'
                                    );
                                    setFeedback({
                                      type: res.ok ? 'success' : 'error',
                                      text: res.message,
                                    });
                                  }}
                                  className="px-2 py-1 text-[11px] font-medium bg-white border border-stone-300 text-stone-700 rounded hover:bg-stone-100 cursor-pointer"
                                >
                                  Em Preparação
                                </button>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    const res = await advanceOrderPrepStatus(
                                      ord.orderId,
                                      'pronto_retirada'
                                    );
                                    setFeedback({
                                      type: res.ok ? 'success' : 'error',
                                      text: res.message,
                                    });
                                  }}
                                  className="px-2 py-1 text-[11px] font-medium bg-white border border-stone-300 text-stone-700 rounded hover:bg-stone-100 cursor-pointer"
                                >
                                  Pronto Retirada
                                </button>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    const res = await advanceOrderPrepStatus(
                                      ord.orderId,
                                      'entregue'
                                    );
                                    setFeedback({
                                      type: res.ok ? 'success' : 'error',
                                      text: res.message,
                                    });
                                  }}
                                  className="px-2 py-1 text-[11px] font-medium bg-white border border-stone-300 text-stone-700 rounded hover:bg-stone-100 cursor-pointer"
                                >
                                  Entregue
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {/* =================================================================== */}
      {/* 2. CADASTRAR / EDITAR PRODUTOS E DISPONIBILIDADE DO CARDÁPIO        */}
      {/* =================================================================== */}
      {kitchenTab === 'cardapio' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <section className="lg:col-span-5 bg-white border border-stone-200 rounded-2xl p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-stone-100 pb-3">
              <div>
                <h2 className="text-base font-display font-bold text-stone-900">
                  {prodFormId ? 'Editar Alimento Selecionado' : 'Cadastrar Novo Alimento do Dia'}
                </h2>
                <p className="text-xs text-stone-500">
                  Defina o nome do lanche, preço, turno e quantas unidades a cozinha produziu hoje.
                </p>
              </div>
              {prodFormId && (
                <button
                  type="button"
                  onClick={() => {
                    setProdFormId('');
                    setProdName('');
                    setProdDesc('');
                  }}
                  className="text-xs text-burgundy-900 font-semibold underline cursor-pointer"
                >
                  Limpar / Novo
                </button>
              )}
            </div>

            <form onSubmit={handleSaveProduct} className="space-y-3.5 text-xs">
              <div>
                <label className="block font-semibold text-stone-700 mb-1">
                  Nome do Alimento ou Lanche *
                </label>
                <input
                  type="text"
                  required
                  value={prodName}
                  onChange={(e) => setProdName(e.target.value)}
                  placeholder="Ex.: Sanduíche Natural de Frango"
                  className="w-full px-3 py-2 border border-stone-300 rounded-lg text-xs"
                />
              </div>

              <div>
                <label className="block font-semibold text-stone-700 mb-1">
                  Ingredientes / Descrição Simples
                </label>
                <textarea
                  rows={2}
                  value={prodDesc}
                  onChange={(e) => setProdDesc(e.target.value)}
                  placeholder="Pão integral, frango desfiado com ervas, tomate..."
                  className="w-full px-3 py-2 border border-stone-300 rounded-lg text-xs"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-stone-700 mb-1">Tipo de Lanche</label>
                  <select
                    value={prodCategory}
                    onChange={(e) => setProdCategory(e.target.value)}
                    className="w-full px-3 py-2 border border-stone-300 rounded-lg bg-white text-xs"
                  >
                    <option value="Lanches Naturais">Lanches Naturais</option>
                    <option value="Bebidas Naturais">Bebidas Naturais</option>
                    <option value="Assados do Dia">Assados do Dia</option>
                    <option value="Frutas &amp; Iogurtes">Frutas &amp; Iogurtes</option>
                    <option value="Sobremesas Saudáveis">Sobremesas Saudáveis</option>
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-stone-700 mb-1">Preço Unitário (R$) *</label>
                  <input
                    type="number"
                    step="0.50"
                    min="0.50"
                    required
                    value={prodPrice}
                    onChange={(e) => setProdPrice(e.target.value)}
                    className="w-full px-3 py-2 border border-stone-300 rounded-lg text-xs font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-stone-700 mb-1">Dia do Cardápio</label>
                  <input
                    type="date"
                    required
                    value={prodDate}
                    onChange={(e) => setProdDate(e.target.value)}
                    className="w-full px-3 py-2 border border-stone-300 rounded-lg text-xs font-mono"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-stone-700 mb-1">Turno</label>
                  <select
                    value={prodShift}
                    onChange={(e) => setProdShift(e.target.value as ShiftType)}
                    className="w-full px-3 py-2 border border-stone-300 rounded-lg bg-white text-xs"
                  >
                    <option value="Manhã">Manhã</option>
                    <option value="Tarde">Tarde</option>
                    <option value="Integral">Integral</option>
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-stone-700 mb-1">Qtd. Produzida *</label>
                  <input
                    type="number"
                    min="1"
                    required
                    value={prodQty}
                    onChange={(e) => setProdQty(e.target.value)}
                    className="w-full px-3 py-2 border border-stone-300 rounded-lg text-xs font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-stone-700 mb-1">Início dos Pedidos</label>
                  <input
                    type="text"
                    value={prodStart}
                    onChange={(e) => setProdStart(e.target.value)}
                    placeholder="06:30"
                    className="w-full px-3 py-2 border border-stone-300 rounded-lg text-xs font-mono"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-stone-700 mb-1">Limite de Pedidos</label>
                  <input
                    type="text"
                    value={prodEnd}
                    onChange={(e) => setProdEnd(e.target.value)}
                    placeholder="10:30"
                    className="w-full px-3 py-2 border border-stone-300 rounded-lg text-xs font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-stone-700 mb-1">Foto Ilustrativa do Alimento</label>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { img: IMG_SANDUICHE, label: 'Sanduíche' },
                    { img: IMG_SUCO, label: 'Suco' },
                    { img: IMG_SALGADO, label: 'Torta / Assado' },
                  ].map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => setProdImage(preset.img)}
                      className={`p-1.5 border rounded-lg text-[11px] text-center transition-colors cursor-pointer ${
                        prodImage === preset.img
                          ? 'border-burgundy-900 bg-burgundy-50 font-bold text-burgundy-950'
                          : 'border-stone-200 text-stone-600'
                      }`}
                    >
                      <img
                        src={preset.img}
                        alt={preset.label}
                        className="w-full h-12 object-cover rounded mb-1"
                      />
                      <span>{preset.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="submit"
                className="w-full py-2.5 bg-burgundy-900 text-white font-semibold rounded-lg hover:bg-burgundy-800 transition-colors cursor-pointer mt-2"
              >
                {prodFormId ? 'Salvar Alterações no Alimento' : 'Adicionar ao Cardápio do Dia'}
              </button>
            </form>
          </section>

          {/* List of Products for Cook management with 1-Click Quick Stock Buttons */}
          <section className="lg:col-span-7 bg-white border border-stone-200 rounded-2xl p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-stone-100 pb-3">
              <div>
                <h2 className="text-base font-display font-bold text-stone-900">
                  Cardápio do Dia &amp; Ajuste Rápido de Quantidades
                </h2>
                <p className="text-xs text-stone-500">
                  Saiu uma fornada nova? Clique em <strong>+1 unid.</strong> ou <strong>+5 unid.</strong> para liberar mais vendas na hora.
                </p>
              </div>
              <span className="text-xs font-mono text-stone-500">{products.length} itens</span>
            </div>

            <div className="space-y-3">
              {products.map((p) => (
                <div
                  key={p.productId}
                  className="p-4 bg-[#faf8f6] border border-stone-200 rounded-xl space-y-3 text-xs"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="flex items-center gap-3">
                      <img
                        src={p.imageUrl}
                        alt={p.name}
                        className="w-14 h-14 rounded-lg object-cover border border-stone-200 shrink-0"
                      />
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold text-stone-900 text-sm">{p.name}</span>
                          <span className="font-mono text-burgundy-900 font-bold">
                            {formatBRL(p.price)}
                          </span>
                          {!p.active && (
                            <span className="px-2 py-0.5 rounded bg-red-100 text-red-800 font-bold text-[10px]">
                              Vendas Encerradas
                            </span>
                          )}
                          {p.paused && p.active && (
                            <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-900 font-bold text-[10px]">
                              Vendas Pausadas
                            </span>
                          )}
                        </div>
                        <div className="text-stone-500">
                          Turno: <strong>{p.shift}</strong> · Horário de encomenda:{' '}
                          {p.orderStartTime} às {p.orderEndTime}
                        </div>
                        <div className="font-mono pt-1 flex flex-wrap items-center gap-2">
                          <span className="bg-white border border-stone-200 px-2 py-0.5 rounded">
                            Produzido: <strong>{p.producedQty}</strong>
                          </span>
                          <span className="bg-white border border-stone-200 px-2 py-0.5 rounded">
                            Reservado: <strong>{p.reservedQty}</strong>
                          </span>
                          <span className="bg-white border border-stone-200 px-2 py-0.5 rounded">
                            Vendido: <strong>{p.soldQty}</strong>
                          </span>
                          <span className="bg-emerald-50 border border-emerald-200 text-emerald-800 px-2 py-0.5 rounded font-bold">
                            Disponível p/ Pais: {p.availableQty} unid.
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Quick 1-click stock adjustment buttons */}
                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleQuickStockDelta(p.productId, p.name, 1)}
                        className="px-2.5 py-1.5 bg-emerald-700 text-white rounded-lg hover:bg-emerald-800 font-bold cursor-pointer"
                        title="Adicionar +1 unidade disponível"
                      >
                        +1 unid.
                      </button>
                      <button
                        type="button"
                        onClick={() => handleQuickStockDelta(p.productId, p.name, 5)}
                        className="px-2.5 py-1.5 bg-emerald-100 text-emerald-900 border border-emerald-300 rounded-lg hover:bg-emerald-200 font-bold cursor-pointer"
                        title="Adicionar +5 unidades disponíveis"
                      >
                        +5 unid.
                      </button>
                      <button
                        type="button"
                        disabled={p.availableQty <= 0}
                        onClick={() => handleQuickStockDelta(p.productId, p.name, -1)}
                        className="px-2.5 py-1.5 bg-white border border-stone-300 text-stone-700 rounded-lg hover:bg-stone-100 disabled:opacity-40 font-semibold cursor-pointer"
                        title="Reduzir 1 unidade disponível"
                      >
                        -1 unid.
                      </button>
                    </div>
                  </div>

                  {/* Secondary management row */}
                  <div className="pt-2 border-t border-stone-200/80 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] text-stone-500">
                      Ações do item no aplicativo dos pais:
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleLoadProductForEdit(p.productId)}
                        className="px-2.5 py-1 bg-white border border-stone-300 text-stone-700 rounded hover:bg-stone-50 font-medium cursor-pointer"
                      >
                        Editar Preço / Nome
                      </button>

                      <button
                        type="button"
                        onClick={async () => {
                          const res = await toggleProductPauseOrActive(
                            p.productId,
                            'paused',
                            !p.paused
                          );
                          setFeedback({ type: res.ok ? 'success' : 'error', text: res.message });
                        }}
                        className={`px-2.5 py-1 rounded font-medium cursor-pointer ${
                          p.paused
                            ? 'bg-amber-100 text-amber-900'
                            : 'bg-white border border-stone-300 text-stone-700'
                        }`}
                      >
                        {p.paused ? 'Retomar Vendas' : 'Pausar Temporariamente'}
                      </button>

                      {confirmEndSaleProductId === p.productId ? (
                        <div className="inline-flex items-center gap-1 bg-red-50 border border-red-200 px-2 py-1 rounded">
                          <span className="text-[11px] text-red-900 font-semibold">
                            Confirmar?
                          </span>
                          <button
                            type="button"
                            onClick={async () => {
                              const res = await toggleProductPauseOrActive(
                                p.productId,
                                'active',
                                !p.active
                              );
                              setFeedback({
                                type: res.ok ? 'success' : 'error',
                                text: res.message,
                              });
                              setConfirmEndSaleProductId(null);
                            }}
                            className="px-2 py-0.5 bg-red-700 text-white rounded text-[11px] font-bold cursor-pointer"
                          >
                            Sim
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmEndSaleProductId(null)}
                            className="px-2 py-0.5 bg-white text-stone-700 border border-stone-300 rounded text-[11px] cursor-pointer"
                          >
                            Não
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={async () => {
                            if (p.active) {
                              setConfirmEndSaleProductId(p.productId);
                            } else {
                              const res = await toggleProductPauseOrActive(
                                p.productId,
                                'active',
                                true
                              );
                              setFeedback({
                                type: res.ok ? 'success' : 'error',
                                text: res.message,
                              });
                            }
                          }}
                          className={`px-2.5 py-1 rounded font-medium cursor-pointer ${
                            p.active ? 'bg-red-50 text-red-700' : 'bg-emerald-50 text-emerald-800'
                          }`}
                        >
                          {p.active ? 'Encerrar Hoje' : 'Reativar Item'}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* =================================================================== */}
      {/* 3. CONTROLE DE ESTOQUE, PERDAS E REPOSIÇÕES                         */}
      {/* =================================================================== */}
      {kitchenTab === 'estoque' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <section className="lg:col-span-5 bg-white border border-stone-200 rounded-2xl p-6 space-y-4">
            <div>
              <h2 className="text-base font-display font-bold text-stone-900">
                Registrar Nova Fornada ou Perda com Motivo
              </h2>
              <p className="text-xs text-stone-500">
                Use este formulário quando quiser anotar o motivo detalhado de uma reposição ou descarte.
              </p>
            </div>

            <form onSubmit={handleStockAdjustmentSubmit} className="space-y-3.5 text-xs">
              <div>
                <label className="block font-semibold text-stone-700 mb-1">Qual alimento?</label>
                <select
                  value={adjProductId}
                  onChange={(e) => setAdjProductId(e.target.value)}
                  className="w-full px-3 py-2 border border-stone-300 rounded-lg bg-white text-xs"
                >
                  {products.map((p) => (
                    <option key={p.productId} value={p.productId}>
                      {p.name} ({p.shift}) — Disponível agora: {p.availableQty} unid.
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-stone-700 mb-1">O que aconteceu?</label>
                  <select
                    value={adjType}
                    onChange={(e) => setAdjType(e.target.value as any)}
                    className="w-full px-3 py-2 border border-stone-300 rounded-lg bg-white text-xs"
                  >
                    <option value="reposicao">Nova Fornada / Reposição (+)</option>
                    <option value="producao">Produção Extra (+)</option>
                    <option value="perda">Perda ou Descarte (-)</option>
                    <option value="ajuste">Correção de Contagem</option>
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-stone-700 mb-1">Quantas unidades?</label>
                  <input
                    type="number"
                    min="1"
                    required
                    value={adjQty}
                    onChange={(e) => setAdjQty(e.target.value)}
                    className="w-full px-3 py-2 border border-stone-300 rounded-lg text-xs font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-stone-700 mb-1">Observação / Motivo *</label>
                <input
                  type="text"
                  required
                  value={adjReason}
                  onChange={(e) => setAdjReason(e.target.value)}
                  placeholder="Ex.: Fornada adicional de pão de queijo às 09:15"
                  className="w-full px-3 py-2 border border-stone-300 rounded-lg text-xs"
                />
              </div>

              <button
                type="submit"
                className="w-full py-2.5 bg-burgundy-900 text-white font-semibold rounded-lg hover:bg-burgundy-800 transition-colors cursor-pointer"
              >
                Salvar Atualização de Estoque
              </button>
            </form>
          </section>

          <section className="lg:col-span-7 bg-white border border-stone-200 rounded-2xl p-6 space-y-4">
            <div>
              <h2 className="text-base font-display font-bold text-stone-900">
                Histórico do Dia na Cozinha
              </h2>
              <p className="text-xs text-stone-500">
                Registro automático de todas as fornadas, reservas de pais e baixas realizadas hoje.
              </p>
            </div>

            <div className="space-y-2 max-h-96 overflow-y-auto">
              {stockLogs.length === 0 ? (
                <div className="py-8 text-center text-xs text-stone-500">
                  Nenhuma movimentação de estoque registrada ainda.
                </div>
              ) : (
                stockLogs.map((log) => (
                  <div
                    key={log.logId}
                    className="p-3 bg-[#faf8f6] border border-stone-200 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <span className="font-mono text-stone-500">
                        {new Date(log.createdAt).toLocaleTimeString('pt-BR', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>{' '}
                      · <strong>{log.productName}</strong> ({log.shift}) —{' '}
                      <span className="text-stone-700">{log.reason}</span>
                    </div>
                    <div className="font-mono tabular-nums shrink-0">
                      Variação:{' '}
                      <strong className={log.deltaQty >= 0 ? 'text-emerald-700' : 'text-amber-800'}>
                        {log.deltaQty >= 0 ? `+${log.deltaQty}` : log.deltaQty}
                      </strong>{' '}
                      · Ficou disponível: <strong>{log.resultingAvailableQty} unid.</strong>
                    </div>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>
      )}

      {/* =================================================================== */}
      {/* 4. ALTERAR SENHA DO COZINHEIRO                                      */}
      {/* =================================================================== */}
      {kitchenTab === 'seguranca' && (
        <div className="max-w-xl mx-auto bg-white border border-stone-200 rounded-2xl p-6 space-y-4">
          <div className="flex items-center gap-3 border-b border-stone-100 pb-4">
            <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center shrink-0">
              <KeyRound className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-display font-bold text-stone-900">
                Senha de Acesso da Cozinha
              </h2>
              <p className="text-xs text-stone-500">
                Altere a senha exclusiva usada pelas cozinheiras para entrar neste painel.
              </p>
            </div>
          </div>

          <form onSubmit={handleChangePassword} className="space-y-3.5 text-xs">
            <div>
              <label className="block font-semibold text-stone-700 mb-1">
                Senha Atual da Cozinha *
              </label>
              <input
                type="password"
                required
                value={currentPwdInput}
                onChange={(e) => setCurrentPwdInput(e.target.value)}
                placeholder="Digite a senha atual da cozinha"
                className="w-full px-3 py-2 border border-stone-300 rounded-lg text-xs"
              />
            </div>

            <div>
              <label className="block font-semibold text-stone-700 mb-1">
                Nova Senha da Cozinha *
              </label>
              <input
                type="password"
                required
                value={newPwdInput}
                onChange={(e) => setNewPwdInput(e.target.value)}
                placeholder="Mínimo 6 caracteres"
                className="w-full px-3 py-2 border border-stone-300 rounded-lg text-xs"
              />
            </div>

            <div>
              <label className="block font-semibold text-stone-700 mb-1">
                Repita a Nova Senha *
              </label>
              <input
                type="password"
                required
                value={confirmPwdInput}
                onChange={(e) => setConfirmPwdInput(e.target.value)}
                placeholder="Confirme a nova senha"
                className="w-full px-3 py-2 border border-stone-300 rounded-lg text-xs"
              />
            </div>

            <button
              type="submit"
              className="w-full py-2.5 bg-burgundy-900 text-white font-semibold rounded-lg hover:bg-burgundy-800 transition-colors cursor-pointer"
            >
              Salvar Nova Senha da Cozinha
            </button>
          </form>
        </div>
      )}

      <SupabaseAuthModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        subtitle="Autentique-se com sua conta institucional (E-mail/Senha, Link de Acesso ou Google) para gerenciar a cozinha."
      />
    </div>
  );
};
