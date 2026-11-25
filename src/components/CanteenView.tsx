import React, { useState, useEffect } from 'react';
import {
  ShoppingBag,
  Plus,
  Minus,
  Trash2,
  QrCode,
  CreditCard,
  Copy,
  CheckCircle2,
  AlertCircle,
  Clock,
  Utensils,
  RefreshCw,
  UserPlus,
  ArrowRight,
  Sparkles,
  LogIn,
} from 'lucide-react';
import { useIestStore } from '../context/IestStoreContext';
import {
  formatBRL,
  PaymentMethod,
  ShiftType,
  getFriendlyPaymentStatusLabel,
  getFriendlyPrepStatusLabel,
} from '../utils/iestRules';
import { CanteenOrderDoc, CanteenProductDoc } from '../types/iest';
import { SupabaseAuthModal } from './SupabaseAuthModal';

interface CanteenViewProps {
  onNavigate?: (
    tab: 'inicio' | 'matriculas' | 'cantina' | 'responsavel' | 'diretor' | 'cozinha'
  ) => void;
}

export const CanteenView: React.FC<CanteenViewProps> = ({ onNavigate }) => {
  const {
    firebaseUser,
    syncingData,
    refreshDataFromSupabase,
    products,
    students,
    grades,
    cart,
    addToCart,
    updateCartQuantity,
    removeFromCart,
    clearCart,
    createCanteenOrder,
    confirmOrderPaymentWebhook,
    cancelOrExpireOrder,
    addLinkedStudent,
    operationalConfig,
  } = useIestStore();

  const todayIso = new Date().toISOString().slice(0, 10);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [selectedDate, setSelectedDate] = useState<string>(todayIso);
  const [selectedShift, setSelectedShift] = useState<'Todos' | ShiftType>('Todos');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );
  const [imgErrors, setImgErrors] = useState<Record<string, boolean>>({});

  // Checkout Form State
  const [selectedStudentId, setSelectedStudentId] = useState<string>(
    students[0]?.studentId || ''
  );

  useEffect(() => {
    if (students.length > 0 && !students.some((s) => s.studentId === selectedStudentId)) {
      setSelectedStudentId(students[0].studentId);
    }
  }, [students, selectedStudentId]);

  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('pix');
  const [orderNotes, setOrderNotes] = useState<string>('');
  const [processingOrder, setProcessingOrder] = useState<boolean>(false);
  const [activeCreatedOrder, setActiveCreatedOrder] = useState<CanteenOrderDoc | null>(null);
  const [copiedPix, setCopiedPix] = useState<boolean>(false);
  const [checkingProviderStatus, setCheckingProviderStatus] = useState<boolean>(false);

  // Quick Add Student Modal inside Checkout
  const [showAddStudent, setShowAddStudent] = useState<boolean>(false);
  const [newStudentName, setNewStudentName] = useState<string>('');
  const [newStudentClass, setNewStudentClass] = useState<string>('');
  const [newStudentShift, setNewStudentShift] = useState<ShiftType>('Manhã');
  const [newStudentAllergies, setNewStudentAllergies] = useState<string>('');

  const availableDates = Array.from(
    new Set([todayIso, ...products.map((p) => p.productionDate)])
  ).sort();

  const filteredProducts = products.filter((p) => {
    const matchDate = p.productionDate === selectedDate;
    const matchShift = selectedShift === 'Todos' || p.shift === selectedShift;
    return matchDate && matchShift && p.active;
  });

  const cartTotal = cart.reduce(
    (acc, item) => Number((acc + item.product.price * item.quantity).toFixed(2)),
    0
  );
  const cartTotalUnits = cart.reduce((acc, item) => acc + item.quantity, 0);

  const selectedStudentObj = students.find((s) => s.studentId === selectedStudentId);

  const handleAddProduct = (prod: CanteenProductDoc) => {
    const res = addToCart(prod, 1);
    setFeedback({ type: res.ok ? 'success' : 'error', text: res.message });
  };

  const handleQuickAddStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newStudentName.trim().length < 3) {
      setFeedback({ type: 'error', text: 'Informe o nome completo do aluno para vincular.' });
      return;
    }
    const res = await addLinkedStudent({
      fullName: newStudentName,
      birthDate: '',
      cpf: '',
      gradeId: grades[0]?.gradeId || '',
      className: newStudentClass,
      shift: newStudentShift,
      allergies: newStudentAllergies,
    });
    if (!res.ok || !res.student) {
      setFeedback({ type: 'error', text: res.message });
      return;
    }
    setSelectedStudentId(res.student.studentId);
    setNewStudentName('');
    setNewStudentClass('');
    setNewStudentAllergies('');
    setShowAddStudent(false);
    setFeedback({
      type: 'success',
      text: `Aluno(a) ${res.student.fullName} salvo(a) no Supabase e selecionado(a) para o lanche!`,
    });
  };

  const handleCheckoutSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    if (cart.length === 0) {
      setFeedback({
        type: 'error',
        text: 'Seu carrinho está vazio. Escolha pelo menos 1 lanche ao lado.',
      });
      return;
    }
    if (!selectedStudentId) {
      setFeedback({ type: 'error', text: 'Selecione para qual filho é este lanche.' });
      return;
    }

    setProcessingOrder(true);
    const res = await createCanteenOrder({
      studentId: selectedStudentId,
      paymentMethod,
      notes: orderNotes,
    });
    setProcessingOrder(false);

    if (!res.ok || !res.order) {
      setFeedback({
        type: 'error',
        text: res.error || 'Não foi possível reservar o lanche. Verifique a quantidade disponível.',
      });
      return;
    }

    setActiveCreatedOrder(res.order);
    setOrderNotes('');
    setFeedback({
      type: 'success',
      text: `Pedido ${res.order.orderNumber} reservado com sucesso! Conclua o pagamento abaixo para enviar para a cozinha.`,
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleCopyPixCode = async () => {
    if (!activeCreatedOrder?.pixCopyPaste) return;
    try {
      await navigator.clipboard.writeText(activeCreatedOrder.pixCopyPaste);
      setCopiedPix(true);
      setTimeout(() => setCopiedPix(false), 3000);
    } catch {
      setCopiedPix(true);
    }
  };

  const handleQueryRealProviderStatus = async () => {
    if (!activeCreatedOrder) return;
    setCheckingProviderStatus(true);
    try {
      const res = await fetch(`/api/payments/status/${activeCreatedOrder.mpTransactionId}`);
      if (res.ok) {
        const data = await res.json();
        setFeedback({
          type: 'success',
          text: `Situação do pagamento verificada (${activeCreatedOrder.mpTransactionId}): ${getFriendlyPaymentStatusLabel(data.status)}.`,
        });
      }
    } finally {
      setCheckingProviderStatus(false);
    }
  };

  const handleConfirmWebhookAction = async () => {
    if (!activeCreatedOrder) return;
    const res = await confirmOrderPaymentWebhook(activeCreatedOrder.orderId);
    setFeedback({ type: res.ok ? 'success' : 'error', text: res.message });
    if (res.ok) {
      setActiveCreatedOrder((prev) =>
        prev
          ? {
              ...prev,
              paymentStatus: 'confirmado',
              prepStatus: 'confirmado',
            }
          : null
      );
    }
  };

  const handleExpireReservationAction = async () => {
    if (!activeCreatedOrder) return;
    const res = await cancelOrExpireOrder(activeCreatedOrder.orderId, 'expirado');
    setFeedback({ type: res.ok ? 'success' : 'error', text: res.message });
    if (res.ok) {
      setActiveCreatedOrder((prev) =>
        prev
          ? {
              ...prev,
              paymentStatus: 'expirado',
              prepStatus: 'cancelado',
              stockReleased: true,
            }
          : null
      );
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 border-b border-stone-200 pb-6">
        <div className="space-y-2 max-w-2xl">
          <div className="text-xs font-semibold text-emerald-800">
            Cantina Escolar sem Filas · Produção Fresca do Dia
          </div>
          <h1 className="text-2xl sm:text-3xl font-display font-bold text-stone-900 tracking-tight">
            Cardápio do Dia &amp; Encomenda de Lanches
          </h1>
          <p className="text-sm text-stone-600">
            Escolha os alimentos abaixo, indique para qual filho é o pedido e pague por Pix ou
            Cartão. O lanche fica separado para o aluno retirar no recreio sem fila.
          </p>
        </div>

        <div className="flex flex-wrap items-end gap-3">
          <button
            type="button"
            onClick={() => refreshDataFromSupabase()}
            disabled={syncingData}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-stone-100 text-stone-800 text-xs font-semibold rounded-xl hover:bg-stone-200 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncingData ? 'animate-spin' : ''}`} />
            <span>Atualizar Cardápio</span>
          </button>

          <div>
            <label
              htmlFor="canteen-date"
              className="block text-xs font-semibold text-stone-600 mb-1"
            >
              Dia do Cardápio
            </label>
            <select
              id="canteen-date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="px-3.5 py-2 text-xs font-mono font-semibold border border-stone-300 rounded-xl bg-white"
            >
              {availableDates.map((d) => (
                <option key={d} value={d}>
                  {d.split('-').reverse().join('/')}
                </option>
              ))}
            </select>
          </div>

          <div>
            <span className="block text-xs font-semibold text-stone-600 mb-1">
              Filtrar por Turno do Aluno
            </span>
            <div className="flex items-center gap-1 p-1 bg-[#f4eeea] rounded-xl">
              {(['Todos', 'Manhã', 'Tarde', 'Integral'] as const).map((shiftOpt) => (
                <button
                  key={shiftOpt}
                  type="button"
                  onClick={() => setSelectedShift(shiftOpt)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    selectedShift === shiftOpt
                      ? 'bg-burgundy-900 text-white shadow-xs font-semibold'
                      : 'text-stone-600 hover:text-stone-900'
                  }`}
                >
                  {shiftOpt}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {!firebaseUser && (
        <div className="p-4 bg-amber-50 border border-amber-200 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs text-amber-950">
          <div className="flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            <div>
              <strong>Entre com sua conta para finalizar pedidos:</strong> O cardápio é público, mas para vincular seu filho(a) e salvar o pedido na cozinha pelo Supabase é necessário estar conectado (E-mail e Senha, Link de Acesso ou Google OAuth).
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
      )}

      {/* 3-Step Visual Guide */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white border border-stone-200 rounded-xl p-4 flex items-start gap-3">
          <span className="w-7 h-7 rounded-lg bg-burgundy-900 text-white font-bold text-xs flex items-center justify-center shrink-0">
            1
          </span>
          <div className="text-xs space-y-0.5">
            <div className="font-bold text-stone-900">Adicione os Lanches</div>
            <p className="text-stone-600">
              Clique em &ldquo;Adicionar ao Pedido&rdquo; nos alimentos desejados ao lado.
            </p>
          </div>
        </div>

        <div className="bg-white border border-stone-200 rounded-xl p-4 flex items-start gap-3">
          <span className="w-7 h-7 rounded-lg bg-burgundy-900 text-white font-bold text-xs flex items-center justify-center shrink-0">
            2
          </span>
          <div className="text-xs space-y-0.5">
            <div className="font-bold text-stone-900">Identifique o Aluno</div>
            <p className="text-stone-600">
              No carrinho à direita, escolha qual filho vai retirar o lanche e a forma de pagamento.
            </p>
          </div>
        </div>

        <div className="bg-white border border-stone-200 rounded-xl p-4 flex items-start gap-3">
          <span className="w-7 h-7 rounded-lg bg-emerald-700 text-white font-bold text-xs flex items-center justify-center shrink-0">
            3
          </span>
          <div className="text-xs space-y-0.5">
            <div className="font-bold text-stone-900">Retirada Rápida no Recreio</div>
            <p className="text-stone-600">
              Assim que pago, a cozinha prepara o pedido com o nome e a turma da criança.
            </p>
          </div>
        </div>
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
            className="text-xs underline cursor-pointer shrink-0"
          >
            Fechar
          </button>
        </div>
      )}

      {/* Active Order Payment Modal / Card (Pix QR Code & Checkout Pro) */}
      {activeCreatedOrder && (
        <section
          aria-label="Pagamento do Pedido da Cantina"
          className="bg-white border-2 border-burgundy-900 rounded-2xl p-6 sm:p-8 space-y-6 shadow-md"
        >
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-stone-200 pb-4">
            <div className="space-y-1">
              <div className="text-xs font-mono text-stone-500">
                Pedido <strong className="text-stone-900">{activeCreatedOrder.orderNumber}</strong>{' '}
                · Código de Pagamento:{' '}
                <span className="text-stone-900">{activeCreatedOrder.mpTransactionId}</span>
              </div>
              <h2 className="text-xl font-display font-bold text-stone-900">
                {activeCreatedOrder.paymentStatus === 'confirmado'
                  ? '✓ Pagamento Confirmado! O lanche já está na fila da cozinha'
                  : activeCreatedOrder.paymentStatus === 'expirado'
                    ? 'Prazo de Reserva Encerrado — Estoque Liberado'
                    : 'Falta só um passo: conclua o pagamento para enviar à cozinha'}
              </h2>
              <p className="text-xs text-stone-600">
                Para o aluno(a): <strong>{activeCreatedOrder.studentName}</strong> (
                {activeCreatedOrder.className} · Turno {activeCreatedOrder.shift}) · Total:{' '}
                <strong className="font-mono text-burgundy-900">
                  {formatBRL(activeCreatedOrder.totalAmount)}
                </strong>
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleQueryRealProviderStatus}
                disabled={checkingProviderStatus}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-stone-100 text-stone-800 text-xs font-semibold rounded-xl hover:bg-stone-200 cursor-pointer"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${checkingProviderStatus ? 'animate-spin' : ''}`}
                />
                <span>Atualizar Situação</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveCreatedOrder(null)}
                className="px-3.5 py-2 text-xs text-stone-500 hover:text-stone-900 font-medium cursor-pointer"
              >
                Fechar Aviso
              </button>
            </div>
          </div>

          {/* Visual 4-Step Order Progress */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
            {[
              {
                label: '1. Lanche Reservado',
                done: true,
              },
              {
                label: '2. Pagamento Confirmado',
                done: activeCreatedOrder.paymentStatus === 'confirmado',
              },
              {
                label: '3. Na Fila da Cozinha',
                done: activeCreatedOrder.paymentStatus === 'confirmado',
              },
              {
                label: '4. Retirada no Recreio',
                done: activeCreatedOrder.prepStatus === 'pronto_retirada' || activeCreatedOrder.prepStatus === 'entregue',
              },
            ].map((st, i) => (
              <div
                key={i}
                className={`p-2.5 rounded-xl border text-center font-semibold ${
                  st.done
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : 'bg-[#faf8f6] border-stone-200 text-stone-400'
                }`}
              >
                {st.done ? `✓ ${st.label}` : st.label}
              </div>
            ))}
          </div>

          {activeCreatedOrder.paymentMethod === 'pix' &&
            activeCreatedOrder.paymentStatus === 'aguardando_pagamento' && (
              <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
                <div className="md:col-span-4 flex flex-col items-center justify-center p-4 bg-[#faf8f6] border border-stone-200 rounded-xl">
                  {activeCreatedOrder.pixQrCodeBase64 ? (
                    <img
                      src={activeCreatedOrder.pixQrCodeBase64}
                      alt={`QR Code Pix do pedido ${activeCreatedOrder.orderNumber}`}
                      referrerPolicy="no-referrer"
                      className="w-44 h-48 object-contain"
                    />
                  ) : (
                    <QrCode className="w-32 h-32 text-stone-800" />
                  )}
                  <span className="text-xs text-stone-600 mt-2 font-medium">
                    Aponte a câmera do app do seu banco
                  </span>
                </div>

                <div className="md:col-span-8 space-y-4">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="pix-copy-paste-input"
                      className="block text-xs font-semibold text-stone-800"
                    >
                      Ou copie o código Pix abaixo para colar no aplicativo do seu banco:
                    </label>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        id="pix-copy-paste-input"
                        type="text"
                        readOnly
                        value={activeCreatedOrder.pixCopyPaste || ''}
                        className="flex-1 px-3 py-2.5 text-xs font-mono bg-[#faf8f6] border border-stone-300 rounded-xl text-stone-700"
                      />
                      <button
                        type="button"
                        onClick={handleCopyPixCode}
                        className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 bg-burgundy-950 text-white text-xs font-semibold rounded-xl hover:bg-burgundy-900 cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        <span>{copiedPix ? '✓ Código Pix Copiado!' : 'Copiar Código Pix'}</span>
                      </button>
                    </div>
                  </div>

                  <div className="p-3.5 bg-[#faf8f6] border border-stone-200 rounded-xl text-xs text-stone-600 space-y-1.5">
                    <div className="flex items-center gap-2 font-semibold text-stone-900">
                      <Clock className="w-4 h-4 text-burgundy-900" />
                      <span>
                        Seu lanche está reservado até às{' '}
                        {new Date(activeCreatedOrder.reservationExpiresAt).toLocaleTimeString(
                          'pt-BR',
                          { hour: '2-digit', minute: '2-digit' }
                        )}
                      </span>
                    </div>
                    <p>
                      Assim que o pagamento é confirmado, o pedido entra imediatamente na tela das
                      cozinheiras.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    <button
                      type="button"
                      onClick={handleConfirmWebhookAction}
                      className="px-5 py-2.5 bg-emerald-700 text-white text-xs font-semibold rounded-xl hover:bg-emerald-800 transition-colors cursor-pointer shadow-xs"
                    >
                      Já Paguei — Confirmar Pagamento Agora
                    </button>
                    <button
                      type="button"
                      onClick={handleExpireReservationAction}
                      className="px-4 py-2.5 bg-stone-100 text-stone-700 text-xs font-semibold rounded-xl hover:bg-stone-200 transition-colors cursor-pointer"
                    >
                      Cancelar Reserva e Devolver ao Cardápio
                    </button>
                  </div>
                </div>
              </div>
            )}

          {activeCreatedOrder.paymentMethod !== 'pix' &&
            activeCreatedOrder.paymentStatus === 'aguardando_pagamento' && (
              <div className="space-y-4">
                <p className="text-sm text-stone-700">
                  Forma de pagamento escolhida:{' '}
                  <strong>
                    {activeCreatedOrder.paymentMethod === 'cartao_credito'
                      ? 'Cartão de Crédito (Mercado Pago)'
                      : activeCreatedOrder.paymentMethod === 'cartao_debito'
                        ? 'Cartão de Débito (Mercado Pago)'
                        : 'Pagamento Presencial Autorizado'}
                  </strong>
                  .
                </p>
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={handleConfirmWebhookAction}
                    className="px-5 py-2.5 bg-emerald-700 text-white text-xs font-semibold rounded-xl hover:bg-emerald-800 transition-colors cursor-pointer"
                  >
                    Confirmar Pagamento Aprovado
                  </button>
                  <button
                    type="button"
                    onClick={handleExpireReservationAction}
                    className="px-4 py-2.5 bg-stone-100 text-stone-800 text-xs font-semibold rounded-xl hover:bg-stone-200 transition-colors cursor-pointer"
                  >
                    Cancelar Pedido e Liberar Estoque
                  </button>
                </div>
              </div>
            )}

          {activeCreatedOrder.paymentStatus === 'confirmado' && (
            <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs text-emerald-950">
              <div className="space-y-0.5">
                <div className="font-bold text-sm">
                  Tudo certo! O pedido já foi enviado para a equipe da cozinha.
                </div>
                <p>
                  Situação na cozinha:{' '}
                  <strong>{getFriendlyPrepStatusLabel(activeCreatedOrder.prepStatus)}</strong>. O
                  aluno {activeCreatedOrder.studentName} poderá retirar o lanche no recreio sem
                  fila.
                </p>
              </div>
              {onNavigate && (
                <button
                  type="button"
                  onClick={() => onNavigate('responsavel')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-800 text-white font-semibold rounded-xl hover:bg-emerald-900 cursor-pointer shrink-0"
                >
                  <span>Acompanhar Preparo na Área da Família</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}
        </section>
      )}

      {/* Main Grid: Product Catalog (Left 8 cols) + Shopping Cart & Checkout (Right 4 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Daily Products Catalog */}
        <div className="lg:col-span-8 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-stone-600 bg-white border border-stone-200 rounded-xl px-4 py-3">
            <span>
              Mostrando <strong>{filteredProducts.length}</strong> opções de lanche para{' '}
              <strong className="font-mono text-stone-900">
                {selectedDate.split('-').reverse().join('/')}
              </strong>
            </span>
            <span>
              <strong>Horários de pedido:</strong> Manhã ({operationalConfig.morningOrderWindow}) ·
              Tarde ({operationalConfig.afternoonOrderWindow})
            </span>
          </div>

          {filteredProducts.length === 0 ? (
            <div className="bg-white border border-stone-200 rounded-2xl p-10 text-center space-y-3">
              <Utensils className="w-8 h-8 text-stone-400 mx-auto" />
              <div className="text-base font-display font-bold text-stone-900">
                Nenhum alimento encontrado para este turno/data
              </div>
              <p className="text-xs text-stone-500 max-w-md mx-auto">
                Experimente clicar no botão <strong>&ldquo;Todos&rdquo;</strong> no filtro de turno
                acima para ver todo o cardápio do dia.
              </p>
              {selectedShift !== 'Todos' && (
                <button
                  type="button"
                  onClick={() => setSelectedShift('Todos')}
                  className="px-4 py-2 bg-burgundy-900 text-white text-xs font-semibold rounded-xl hover:bg-burgundy-800 cursor-pointer"
                >
                  Mostrar Todos os Turnos
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
              {filteredProducts.map((product) => {
                const isSoldOut = product.availableQty <= 0;
                const isUnavailable = isSoldOut || product.paused || !product.active;
                const cartEntry = cart.find((c) => c.product.productId === product.productId);
                const qtyInCart = cartEntry?.quantity || 0;

                return (
                  <article
                    key={product.productId}
                    data-testid={`product-card-${product.productId}`}
                    className={`bg-white border rounded-2xl overflow-hidden flex flex-col justify-between transition-colors ${
                      qtyInCart > 0
                        ? 'border-burgundy-900 ring-1 ring-burgundy-900/20'
                        : 'border-stone-200 hover:border-stone-300'
                    }`}
                  >
                    <div>
                      <div className="relative h-48 bg-stone-100 overflow-hidden">
                        {!imgErrors[product.productId] ? (
                          <img
                            src={product.imageUrl}
                            alt={product.name}
                            referrerPolicy="no-referrer"
                            onError={() =>
                              setImgErrors((prev) => ({ ...prev, [product.productId]: true }))
                            }
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="w-full h-full flex flex-col items-center justify-center bg-stone-100 text-stone-500 p-4">
                            <Utensils className="w-8 h-8 mb-1 text-stone-400" />
                            <span className="text-xs font-medium">{product.name}</span>
                          </div>
                        )}

                        {/* Shift Pill on Image */}
                        <div className="absolute top-3 left-3 px-2.5 py-1 rounded-lg bg-white/95 backdrop-blur-xs text-[11px] font-bold text-stone-900 shadow-xs">
                          Turno: {product.shift} ({product.orderStartTime}–{product.orderEndTime})
                        </div>

                        {qtyInCart > 0 && (
                          <div className="absolute top-3 right-3 px-2.5 py-1 rounded-lg bg-burgundy-900 text-white text-[11px] font-bold shadow-xs">
                            {qtyInCart} no carrinho
                          </div>
                        )}
                      </div>

                      <div className="p-5 space-y-2.5">
                        <div className="text-xs font-medium text-stone-500">{product.category}</div>

                        <div className="flex items-baseline justify-between gap-2">
                          <h3 className="text-lg font-display font-bold text-stone-900">
                            {product.name}
                          </h3>
                          <span className="text-lg font-bold font-mono tabular-nums text-burgundy-900 shrink-0">
                            {formatBRL(product.price)}
                          </span>
                        </div>

                        <p className="text-xs text-stone-600 leading-relaxed">
                          {product.description}
                        </p>
                      </div>
                    </div>

                    <div className="px-5 pb-5 pt-3 border-t border-stone-100 space-y-3">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="text-stone-500">Disponibilidade hoje:</span>
                        <strong
                          className={`font-mono tabular-nums ${
                            product.paused
                              ? 'text-amber-700'
                              : isSoldOut
                                ? 'text-red-600'
                                : product.availableQty <= 3
                                  ? 'text-amber-700'
                                  : 'text-emerald-700'
                          }`}
                        >
                          {product.paused
                            ? 'Vendas Pausadas pela Cozinha'
                            : isSoldOut
                              ? 'Esgotado hoje'
                              : product.availableQty <= 3
                                ? `Últimas ${product.availableQty} unidades!`
                                : `${product.availableQty} unidades disponíveis`}
                        </strong>
                      </div>

                      {qtyInCart > 0 && !isUnavailable ? (
                        <div className="flex items-center justify-between gap-2 bg-burgundy-50/70 border border-burgundy-200 rounded-xl p-1.5">
                          <button
                            type="button"
                            onClick={() => updateCartQuantity(product.productId, qtyInCart - 1)}
                            className="w-9 h-9 rounded-lg bg-white border border-stone-300 flex items-center justify-center text-stone-800 hover:bg-stone-100 cursor-pointer"
                            aria-label={`Diminuir quantidade de ${product.name}`}
                          >
                            <Minus className="w-4 h-4" />
                          </button>
                          <div className="text-xs font-bold text-burgundy-950 font-mono">
                            {qtyInCart} {qtyInCart === 1 ? 'unidade' : 'unidades'} (
                            {formatBRL(product.price * qtyInCart)})
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              const res = updateCartQuantity(product.productId, qtyInCart + 1);
                              if (!res.ok) {
                                setFeedback({ type: 'error', text: res.message });
                              }
                            }}
                            className="w-9 h-9 rounded-lg bg-burgundy-900 text-white flex items-center justify-center hover:bg-burgundy-800 cursor-pointer"
                            aria-label={`Aumentar quantidade de ${product.name}`}
                          >
                            <Plus className="w-4 h-4" />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={isUnavailable}
                          onClick={() => handleAddProduct(product)}
                          className="w-full py-2.5 px-4 bg-burgundy-900 text-white text-xs font-semibold rounded-xl hover:bg-burgundy-800 disabled:bg-stone-200 disabled:text-stone-500 transition-colors cursor-pointer flex items-center justify-center gap-2"
                        >
                          <Plus className="w-4 h-4" />
                          <span>
                            {product.paused
                              ? 'Vendas Pausadas Temporariamente'
                              : isSoldOut
                                ? 'Alimento Esgotado para este Turno'
                                : `Adicionar ao Pedido (${formatBRL(product.price)})`}
                          </span>
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>

        {/* Shopping Cart & Checkout Sidebar */}
        <aside className="lg:col-span-4 bg-white border border-stone-200 rounded-2xl p-6 space-y-6 lg:sticky lg:top-20">
          <div className="flex items-center justify-between border-b border-stone-200 pb-4">
            <div className="flex items-center gap-2">
              <ShoppingBag className="w-5 h-5 text-burgundy-900" />
              <h2 className="text-lg font-display font-bold text-stone-900">
                Seu Pedido da Cantina
              </h2>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-mono tabular-nums font-semibold text-burgundy-900 bg-burgundy-50 px-2.5 py-1 rounded-lg">
                {cartTotalUnits} {cartTotalUnits === 1 ? 'item' : 'itens'}
              </span>
              {cart.length > 0 && (
                <button
                  type="button"
                  onClick={clearCart}
                  className="text-[11px] text-stone-400 hover:text-red-600 underline cursor-pointer"
                >
                  Limpar
                </button>
              )}
            </div>
          </div>

          {cart.length === 0 ? (
            <div className="py-8 text-center space-y-2.5">
              <div className="w-12 h-12 rounded-2xl bg-stone-100 text-stone-400 flex items-center justify-center mx-auto">
                <ShoppingBag className="w-6 h-6" />
              </div>
              <p className="text-sm font-bold text-stone-800">Nenhum lanche selecionado ainda</p>
              <p className="text-xs text-stone-500 leading-relaxed">
                Clique no botão <strong>&ldquo;Adicionar ao Pedido&rdquo;</strong> em qualquer
                alimento do cardápio ao lado para montar o lanche do seu filho(a).
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1">
                {cart.map((item) => {
                  const itemSubtotal = item.product.price * item.quantity;
                  return (
                    <div
                      key={item.product.productId}
                      className="p-3 bg-[#faf8f6] border border-stone-200 rounded-xl space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="text-xs font-bold text-stone-900">
                            {item.product.name}
                          </div>
                          <div className="text-[11px] text-stone-500 font-mono tabular-nums">
                            {formatBRL(item.product.price)} cada · Turno {item.product.shift}
                          </div>
                        </div>
                        <button
                          type="button"
                          aria-label={`Remover ${item.product.name} do carrinho`}
                          onClick={() => removeFromCart(item.product.productId)}
                          className="text-stone-400 hover:text-red-600 p-1 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <div className="flex items-center justify-between pt-1">
                        <div className="inline-flex items-center gap-2 bg-white border border-stone-300 rounded-lg px-2 py-1">
                          <button
                            type="button"
                            aria-label={`Diminuir quantidade de ${item.product.name}`}
                            onClick={() =>
                              updateCartQuantity(item.product.productId, item.quantity - 1)
                            }
                            className="text-stone-700 hover:text-stone-900 cursor-pointer"
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                          <span className="text-xs font-mono font-bold px-1.5 tabular-nums">
                            {item.quantity}
                          </span>
                          <button
                            type="button"
                            aria-label={`Aumentar quantidade de ${item.product.name}`}
                            onClick={() => {
                              const res = updateCartQuantity(
                                item.product.productId,
                                item.quantity + 1
                              );
                              if (!res.ok) {
                                setFeedback({ type: 'error', text: res.message });
                              }
                            }}
                            className="text-stone-700 hover:text-stone-900 cursor-pointer"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                        </div>

                        <div className="text-xs font-mono font-bold text-stone-900 tabular-nums">
                          {formatBRL(itemSubtotal)}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Subtotal & Total Summary */}
              <div className="p-3.5 bg-[#faf8f6] border border-stone-200 rounded-xl space-y-1.5 text-xs">
                <div className="flex justify-between text-stone-600 font-mono tabular-nums">
                  <span>Soma dos lanches</span>
                  <span>{formatBRL(cartTotal)}</span>
                </div>
                <div className="flex justify-between text-stone-600 font-mono tabular-nums">
                  <span>Taxa de serviço</span>
                  <span className="text-emerald-700 font-semibold">Grátis</span>
                </div>
                <div className="flex justify-between text-base font-bold text-stone-900 pt-1.5 border-t border-stone-200 font-mono tabular-nums">
                  <span>Total a Pagar</span>
                  <span className="text-burgundy-900">{formatBRL(cartTotal)}</span>
                </div>
              </div>

              {/* Checkout Form */}
              <form
                onSubmit={handleCheckoutSubmit}
                className="space-y-4 pt-2 border-t border-stone-200"
              >
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label
                      htmlFor="checkout-student-select"
                      className="block text-xs font-semibold text-stone-800"
                    >
                      1. Qual filho(a) vai retirar o lanche? *
                    </label>
                    <button
                      type="button"
                      onClick={() => setShowAddStudent((prev) => !prev)}
                      className="inline-flex items-center gap-1 text-xs text-burgundy-900 font-semibold hover:underline cursor-pointer"
                    >
                      <UserPlus className="w-3 h-3" />
                      <span>{showAddStudent ? 'Fechar' : '+ Cadastrar outro filho'}</span>
                    </button>
                  </div>
                  <select
                    id="checkout-student-select"
                    value={selectedStudentId}
                    onChange={(e) => setSelectedStudentId(e.target.value)}
                    className="w-full px-3 py-2.5 text-xs border border-stone-300 rounded-xl bg-white font-medium"
                  >
                    {students.map((stu) => (
                      <option key={stu.studentId} value={stu.studentId}>
                        {stu.fullName} — {stu.className} ({stu.shift})
                      </option>
                    ))}
                  </select>

                  {selectedStudentObj?.allergies && (
                    <div className="mt-1.5 text-[11px] text-stone-600 bg-amber-50/80 border border-amber-200 rounded-lg px-2.5 py-1.5">
                      <strong>Ficha de Alergia avisada à cozinha:</strong>{' '}
                      {selectedStudentObj.allergies}
                    </div>
                  )}
                </div>

                {showAddStudent && (
                  <div className="p-3.5 bg-[#faf8f6] border border-stone-300 rounded-xl space-y-2.5">
                    <div className="text-xs font-bold text-stone-900">
                      Cadastrar Filho(a) Rapidamente
                    </div>
                    <input
                      type="text"
                      value={newStudentName}
                      onChange={(e) => setNewStudentName(e.target.value)}
                      placeholder="Nome completo do aluno(a)"
                      className="w-full px-3 py-2 text-xs border border-stone-300 rounded-lg bg-white"
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={newStudentClass}
                        onChange={(e) => setNewStudentClass(e.target.value)}
                        placeholder="Turma (ex: 4º Ano A)"
                        className="w-full px-3 py-2 text-xs border border-stone-300 rounded-lg bg-white"
                      />
                      <select
                        value={newStudentShift}
                        onChange={(e) => setNewStudentShift(e.target.value as ShiftType)}
                        className="w-full px-3 py-2 text-xs border border-stone-300 rounded-lg bg-white"
                      >
                        <option value="Manhã">Manhã</option>
                        <option value="Tarde">Tarde</option>
                        <option value="Integral">Integral</option>
                      </select>
                    </div>
                    <input
                      type="text"
                      value={newStudentAllergies}
                      onChange={(e) => setNewStudentAllergies(e.target.value)}
                      placeholder="Possui alergia alimentar? (Opcional)"
                      className="w-full px-3 py-2 text-xs border border-stone-300 rounded-lg bg-white"
                    />
                    <button
                      type="button"
                      onClick={handleQuickAddStudent}
                      className="w-full py-2 bg-burgundy-950 text-white text-xs font-semibold rounded-lg hover:bg-burgundy-900 cursor-pointer"
                    >
                      Salvar e Selecionar Aluno
                    </button>
                  </div>
                )}

                <div>
                  <label
                    htmlFor="checkout-payment-method"
                    className="block text-xs font-semibold text-stone-800 mb-1"
                  >
                    2. Como prefere pagar? *
                  </label>
                  <select
                    id="checkout-payment-method"
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                    className="w-full px-3 py-2.5 text-xs border border-stone-300 rounded-xl bg-white font-medium"
                  >
                    <option value="pix">Pix — QR Code e Copia e Cola na Hora</option>
                    <option value="cartao_credito">Cartão de Crédito — Mercado Pago</option>
                    <option value="cartao_debito">Cartão de Débito — Mercado Pago</option>
                    {operationalConfig.allowAuthorizedInPersonPayment && (
                      <option value="presencial_autorizado">
                        Pagar Presencialmente na Secretaria
                      </option>
                    )}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="checkout-notes"
                    className="block text-xs font-semibold text-stone-800 mb-1"
                  >
                    3. Algum recado para as cozinheiras? (Opcional)
                  </label>
                  <input
                    id="checkout-notes"
                    type="text"
                    value={orderNotes}
                    onChange={(e) => setOrderNotes(e.target.value)}
                    placeholder="Ex.: Suco sem gelo, aquecer pouco"
                    className="w-full px-3 py-2 text-xs border border-stone-300 rounded-xl"
                  />
                </div>

                <button
                  type="submit"
                  disabled={processingOrder}
                  className="w-full py-3.5 px-4 bg-emerald-700 text-white text-xs font-semibold rounded-xl hover:bg-emerald-800 disabled:opacity-50 transition-colors cursor-pointer flex items-center justify-center gap-2 shadow-xs"
                >
                  {paymentMethod === 'pix' ? (
                    <QrCode className="w-4 h-4" />
                  ) : (
                    <CreditCard className="w-4 h-4" />
                  )}
                  <span>
                    {processingOrder
                      ? 'Reservando seu Lanche...'
                      : `Confirmar e Gerar Pagamento (${formatBRL(cartTotal)})`}
                  </span>
                </button>
              </form>
            </div>
          )}
        </aside>
      </div>

      <SupabaseAuthModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        subtitle="Acesse sua conta da família para vincular o aluno e enviar o pedido para a cozinha."
      />
    </div>
  );
};
