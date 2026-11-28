import React, { useState } from 'react';
import {
  ChefHat,
  ClipboardList,
  BarChart3,
  Download,
  Search,
  Plus,
  PauseCircle,
  PlayCircle,
  CheckCircle2,
  AlertCircle,
  FileSpreadsheet,
  Settings,
  Shield,
  Package,
  RefreshCcw,
  Eye,
  Trash2,
} from 'lucide-react';
import { useIestStore, IMG_SANDUICHE, IMG_SUCO, IMG_SALGADO } from '../context/IestStoreContext';
import {
  formatBRL,
  ShiftType,
  EnrollmentStatus,
  PrepStatus,
  UserRole,
} from '../utils/iestRules';
import { canActorAccessDocument } from '../utils/enrollmentStorage';
import { parseEnrollmentStudentOrigin } from '../utils/enrollmentDraftStorage';
import { OrderLineItem, UploadedDocumentItem, EnrollmentHistoryEntry } from '../types/iest';
import { DocumentPreviewModal } from './DocumentPreviewModal';

export const ManagementWorkspacesView: React.FC = () => {
  const {
    firebaseUser,
    activeRole,
    setActiveRole,
    products,
    orders,
    stockLogs,
    enrollments,
    grades,
    usersList,
    operationalConfig,
    backendStatus,
    getEnrollmentDocumentSignedUrl,
    deleteEnrollmentDocument,
    cleanupOrphanedEnrollmentFiles,
    saveCanteenProduct,
    toggleProductPauseOrActive,
    adjustProductStock,
    advanceOrderPrepStatus,
    confirmOrderPaymentWebhook,
    cancelOrExpireOrder,
    updateEnrollmentStatusBySecretaria,
    updateGradeConfig,
    createNewGradeConfig,
    updateUserRoleByAdmin,
    updateOperationalConfig,
  } = useIestStore();

  const [previewDoc, setPreviewDoc] = useState<{
    title: string;
    fileName: string;
    mimeType?: string;
    signedUrl: string;
    expiresInSeconds?: number;
  } | null>(null);
  const [docBusyKey, setDocBusyKey] = useState<string | null>(null);

  // Determine default active panel based on user role
  const [activePanel, setActivePanel] = useState<'cozinha' | 'secretaria' | 'direcao'>(
    activeRole === 'secretaria'
      ? 'secretaria'
      : activeRole === 'direcao'
        ? 'direcao'
        : 'cozinha'
  );

  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  // ================= KITCHEN STATE =================
  const [kitchenOrderFilter, setKitchenOrderFilter] = useState<'todos' | PrepStatus>('todos');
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
  const [adjType, setAdjType] = useState<'producao' | 'reposicao' | 'perda' | 'ajuste'>(
    'reposicao'
  );
  const [adjQty, setAdjQty] = useState<string>('');
  const [adjReason, setAdjReason] = useState<string>('');

  // ================= SECRETARIAT STATE =================
  const [secSearch, setSecSearch] = useState<string>('');
  const [secStatusFilter, setSecStatusFilter] = useState<'Todos' | EnrollmentStatus>('Todos');
  const [secGradeFilter, setSecGradeFilter] = useState<string>('Todas');
  const [selectedEnrollmentId, setSelectedEnrollmentId] = useState<string>(
    enrollments[0]?.enrollmentId || ''
  );
  const [secNextStatus, setSecNextStatus] = useState<EnrollmentStatus>('Aprovada');
  const [secCorrectionNote, setSecCorrectionNote] = useState<string>('');
  const [secInternalNote, setSecInternalNote] = useState<string>(
    'Documentação conferida e validada pela secretaria.'
  );

  // ================= DIRECTION STATE =================
  const [reportDateFilter, setReportDateFilter] = useState<string>('Todas');
  const [reportShiftFilter, setReportShiftFilter] = useState<'Todos' | ShiftType>('Todos');
  const [newGradeName, setNewGradeName] = useState<string>('');
  const [newGradeSegment, setNewGradeSegment] = useState<string>('Fundamental I');
  const [newGradeShift, setNewGradeShift] = useState<ShiftType>('Manhã');
  const [newGradeVacancies, setNewGradeVacancies] = useState<string>('25');

  // Role Permission Guards
  const canAccessKitchen = activeRole === 'cozinheira' || activeRole === 'direcao';
  const canAccessSecretaria = activeRole === 'secretaria' || activeRole === 'direcao';
  const canAccessDirecao = activeRole === 'direcao';

  // Sync panel when role changes
  React.useEffect(() => {
    if (activeRole === 'cozinheira') setActivePanel('cozinha');
    if (activeRole === 'secretaria') setActivePanel('secretaria');
    if (activeRole === 'direcao') setActivePanel('direcao');
  }, [activeRole]);

  // Handlers: Kitchen Product Form
  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prodName.trim() || Number(prodPrice) <= 0 || Number(prodQty) < 0) {
      setFeedback({
        type: 'error',
        text: 'Preencha nome do alimento, preço válido e quantidade produzida.',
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
    setProdFormId('');
    setProdName('');
    setProdDesc('');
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
  };

  const handleStockAdjustmentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjProductId || Number(adjQty) <= 0 || !adjReason.trim()) {
      setFeedback({
        type: 'error',
        text: 'Selecione o produto, informe uma quantidade positiva e o motivo da movimentação.',
      });
      return;
    }
    const res = await adjustProductStock(adjProductId, adjType, Number(adjQty), adjReason);
    setFeedback({ type: res.ok ? 'success' : 'error', text: res.message });
  };

  // Handlers: Secretariat
  const filteredEnrollments = enrollments.filter((enr) => {
    const q = secSearch.trim().toLowerCase();
    const matchSearch =
      !q ||
      enr.studentName.toLowerCase().includes(q) ||
      enr.guardianName.toLowerCase().includes(q) ||
      enr.guardianCpf.includes(q) ||
      enr.protocol.toLowerCase().includes(q);
    const matchStatus = secStatusFilter === 'Todos' || enr.status === secStatusFilter;
    const matchGrade = secGradeFilter === 'Todas' || enr.gradeId === secGradeFilter;
    return matchSearch && matchStatus && matchGrade;
  });

  const selectedEnrollment =
    enrollments.find((e) => e.enrollmentId === selectedEnrollmentId) || filteredEnrollments[0];

  const handleSecretariaDecision = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedEnrollment) return;
    if (secNextStatus === 'Correção necessária' && !secCorrectionNote.trim()) {
      setFeedback({
        type: 'error',
        text: 'Informe detalhadamente o que o responsável precisa corrigir.',
      });
      return;
    }
    const res = await updateEnrollmentStatusBySecretaria({
      enrollmentId: selectedEnrollment.enrollmentId,
      nextStatus: secNextStatus,
      correctionNote: secCorrectionNote,
      internalNotes: secInternalNote,
    });
    setFeedback({ type: res.ok ? 'success' : 'error', text: res.message });
  };

  const handleExportEnrollmentsCsv = () => {
    const headers = [
      'Protocolo',
      'Status',
      'Aluno',
      'Nascimento',
      'Serie_Turma',
      'Turno',
      'Responsavel',
      'CPF_Responsavel',
      'Telefone',
      'Email',
      'Data_Solicitacao',
    ];
    const rows = filteredEnrollments.map((e) => [
      e.protocol,
      e.status,
      `"${e.studentName}"`,
      e.studentBirthDate,
      `"${e.gradeName}"`,
      e.shift,
      `"${e.guardianName}"`,
      e.guardianCpf,
      `"${e.guardianPhone}"`,
      e.guardianEmail,
      e.createdAt,
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `relatorio_matriculas_iest_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    setFeedback({
      type: 'success',
      text: `Planilha CSV exportada com ${filteredEnrollments.length} solicitações de matrícula.`,
    });
  };

  // Financial & Operational Calculations for Direction
  const filteredReportOrders = orders.filter((o) => {
    const matchDate = reportDateFilter === 'Todas' || o.productionDate === reportDateFilter;
    const matchShift = reportShiftFilter === 'Todos' || o.shift === reportShiftFilter;
    return matchDate && matchShift;
  });

  const paidRevenue = filteredReportOrders
    .filter((o) => o.paymentStatus === 'confirmado')
    .reduce((acc, o) => acc + o.totalAmount, 0);
  const pendingRevenue = filteredReportOrders
    .filter((o) => o.paymentStatus === 'aguardando_pagamento')
    .reduce((acc, o) => acc + o.totalAmount, 0);
  const cancelledRevenue = filteredReportOrders
    .filter((o) => o.paymentStatus === 'cancelado' || o.paymentStatus === 'expirado')
    .reduce((acc, o) => acc + o.totalAmount, 0);
  const refundedRevenue = filteredReportOrders
    .filter((o) => o.paymentStatus === 'estornado')
    .reduce((acc, o) => acc + o.totalAmount, 0);

  const handleExportFinancialCsv = () => {
    const headers = [
      'Numero_Pedido',
      'Data_Producao',
      'Turno',
      'Aluno',
      'Turma',
      'Responsavel',
      'Metodo_Pagamento',
      'Status_Pagamento',
      'Status_Preparo',
      'Transacao_MP',
      'Valor_Total_BRL',
    ];
    const rows = filteredReportOrders.map((o) => [
      o.orderNumber,
      o.productionDate,
      o.shift,
      `"${o.studentName}"`,
      `"${o.className}"`,
      `"${o.guardianName}"`,
      o.paymentMethod,
      o.paymentStatus,
      o.prepStatus,
      o.mpTransactionId,
      o.totalAmount.toFixed(2),
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `relatorio_financeiro_cantina_iest.csv`;
    a.click();
    URL.revokeObjectURL(url);
    setFeedback({
      type: 'success',
      text: 'Relatório financeiro da cantina exportado em formato CSV.',
    });
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      {/* Header & Role/Workspace Selector */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 border-b border-stone-200 pb-6">
        <div className="space-y-1.5">
          <div className="text-xs font-semibold text-burgundy-900">
            Gestão Operacional IEST · Controle de Acesso Baseado em Função (RBAC)
          </div>
          <h1 className="text-2xl sm:text-3xl font-display font-bold text-stone-900 tracking-tight">
            Painéis da Cozinha, Secretaria &amp; Direção
          </h1>
          <p className="text-xs text-stone-600">
            Perfil ativo no momento: <strong className="uppercase">{activeRole}</strong>. Cada
            perfil acessa exclusivamente os recursos autorizados pelas regras de segurança.
          </p>
        </div>

        {/* Workspace Switcher */}
        <div className="flex items-center gap-1.5 p-1 bg-[#f4eeea] rounded-xl overflow-x-auto shrink-0">
          <button
            type="button"
            onClick={() => {
              if (!canAccessKitchen) setActiveRole('cozinheira');
              setActivePanel('cozinha');
            }}
            className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              activePanel === 'cozinha'
                ? 'bg-burgundy-900 text-white shadow-xs'
                : 'text-stone-600 hover:text-stone-900'
            }`}
          >
            <ChefHat className="w-4 h-4 text-emerald-500" />
            <span>Cozinha ({orders.length})</span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (!canAccessSecretaria) setActiveRole('secretaria');
              setActivePanel('secretaria');
            }}
            className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              activePanel === 'secretaria'
                ? 'bg-burgundy-900 text-white shadow-xs'
                : 'text-stone-600 hover:text-stone-900'
            }`}
          >
            <ClipboardList className="w-4 h-4" />
            <span>Secretaria ({enrollments.length})</span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (!canAccessDirecao) setActiveRole('direcao');
              setActivePanel('direcao');
            }}
            className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              activePanel === 'direcao'
                ? 'bg-burgundy-900 text-white shadow-xs'
                : 'text-stone-600 hover:text-stone-900'
            }`}
          >
            <BarChart3 className="w-4 h-4" />
            <span>Direção (Admin)</span>
          </button>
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
            className="underline cursor-pointer shrink-0"
          >
            Fechar
          </button>
        </div>
      )}

      {/* =================================================================== */}
      {/* 1. PAINEL DAS COZINHEIRAS E PEDIDOS DA COZINHA                      */}
      {/* =================================================================== */}
      {activePanel === 'cozinha' && (
        <div className="space-y-10">
          {/* Section A: Real-Time Kitchen Orders Queue */}
          <section className="bg-white border border-stone-200 rounded-2xl p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-stone-100 pb-4">
              <div>
                <h2 className="text-lg font-display font-bold text-stone-900">
                  Fila de Pedidos da Cozinha em Tempo Real
                </h2>
                <p className="text-xs text-stone-500">
                  Pedidos com pagamento pendente ficam bloqueados para preparo até a confirmação do
                  pagamento (salvo exceção presencial autorizada).
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-1 p-1 bg-[#f4eeea] rounded-lg">
                {(
                  [
                    { id: 'todos', label: 'Todos' },
                    { id: 'aguardando_pagamento', label: 'Aguardando Pagto' },
                    { id: 'confirmado', label: 'Pagto Confirmado' },
                    { id: 'em_preparacao', label: 'Em Preparação' },
                    { id: 'pronto_retirada', label: 'Pronto Retirada' },
                    { id: 'entregue', label: 'Entregue' },
                    { id: 'cancelado', label: 'Cancelado' },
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

            {orders.filter((o) =>
              kitchenOrderFilter === 'todos' ? true : o.prepStatus === kitchenOrderFilter
            ).length === 0 ? (
              <div className="py-8 text-center text-xs text-stone-500">
                Nenhum pedido encontrado neste status no momento.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {orders
                  .filter((o) =>
                    kitchenOrderFilter === 'todos' ? true : o.prepStatus === kitchenOrderFilter
                  )
                  .map((ord) => {
                    const items: OrderLineItem[] = JSON.parse(ord.itemsSummary || '[]');
                    const isPaidOrAuth =
                      ord.paymentStatus === 'confirmado' ||
                      ord.paymentMethod === 'presencial_autorizado';

                    return (
                      <div
                        key={ord.orderId}
                        className="p-5 bg-[#faf8f6] border border-stone-200 rounded-xl space-y-3 flex flex-col justify-between"
                      >
                        <div className="space-y-2">
                          <div className="flex items-center justify-between text-xs font-mono text-stone-500">
                            <span>
                              <strong className="text-stone-900">{ord.orderNumber}</strong> ·{' '}
                              {new Date(ord.createdAt).toLocaleTimeString('pt-BR', {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                            <span>
                              Pagto: <strong className="text-stone-900">{ord.paymentStatus}</strong>{' '}
                              ({ord.paymentMethod})
                            </span>
                          </div>

                          <div>
                            <h3 className="text-base font-display font-bold text-stone-900">
                              Aluno(a): {ord.studentName}
                            </h3>
                            <p className="text-xs text-stone-600">
                              Turma: <strong>{ord.className}</strong> · Turno:{' '}
                              <strong>{ord.shift}</strong> · Resp.: {ord.guardianName}
                            </p>
                          </div>

                          <div className="bg-white border border-stone-200 rounded-lg p-3 space-y-1 text-xs">
                            {items.map((it) => (
                              <div
                                key={it.productId}
                                className="flex justify-between font-mono tabular-nums"
                              >
                                <span className="font-semibold text-stone-900">
                                  {it.quantity}x {it.name}
                                </span>
                                <span>{formatBRL(it.subtotal)}</span>
                              </div>
                            ))}
                            <div className="pt-1 border-t border-stone-100 flex justify-between font-bold font-mono">
                              <span>Total</span>
                              <span className="text-burgundy-900">{formatBRL(ord.totalAmount)}</span>
                            </div>
                          </div>

                          {ord.notes && (
                            <div className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-lg p-2">
                              <strong>Observação:</strong> {ord.notes}
                            </div>
                          )}
                        </div>

                        <div className="pt-3 border-t border-stone-200 flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-burgundy-900">
                            Preparo: {ord.prepStatus.toUpperCase()}
                          </span>

                          <div className="flex flex-wrap items-center gap-1.5">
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
                                className="px-2.5 py-1.5 bg-emerald-700 text-white text-xs font-semibold rounded-md hover:bg-emerald-800 cursor-pointer"
                              >
                                Confirmar Pagto
                              </button>
                            )}

                            {ord.prepStatus !== 'entregue' && ord.prepStatus !== 'cancelado' && (
                              <>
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
                                  className={`px-2.5 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                                    isPaidOrAuth
                                      ? 'bg-burgundy-900 text-white hover:bg-burgundy-800'
                                      : 'bg-stone-200 text-stone-600'
                                  }`}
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
                                  className="px-2.5 py-1.5 bg-burgundy-950 text-white text-xs font-semibold rounded-md hover:bg-burgundy-900 cursor-pointer"
                                >
                                  Pronto p/ Retirada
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
                                  className="px-2.5 py-1.5 bg-emerald-800 text-white text-xs font-semibold rounded-md hover:bg-emerald-900 cursor-pointer"
                                >
                                  Entregue
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
              </div>
            )}
          </section>

          {/* Section B: Daily Production & Product Registration + Stock Adjustments */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
            <form
              onSubmit={handleSaveProduct}
              className="lg:col-span-6 bg-white border border-stone-200 rounded-2xl p-6 space-y-4"
            >
              <div className="flex items-center justify-between">
                <h2 className="text-base font-display font-bold text-stone-900">
                  {prodFormId
                    ? 'Editar Lote / Produto da Cantina'
                    : 'Cadastrar Produção Diária / Novo Alimento'}
                </h2>
                {prodFormId && (
                  <button
                    type="button"
                    onClick={() => {
                      setProdFormId('');
                      setProdName('');
                      setProdDesc('');
                    }}
                    className="text-xs text-stone-500 underline cursor-pointer"
                  >
                    Novo Cadastro
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="k-prod-name"
                    className="block text-xs font-semibold text-stone-700 mb-1"
                  >
                    Nome do Alimento *
                  </label>
                  <input
                    id="k-prod-name"
                    type="text"
                    value={prodName}
                    onChange={(e) => setProdName(e.target.value)}
                    placeholder="Ex.: Sanduíche Natural"
                    className="w-full px-3 py-2 text-xs border border-stone-300 rounded-lg"
                  />
                </div>
                <div>
                  <label
                    htmlFor="k-prod-cat"
                    className="block text-xs font-semibold text-stone-700 mb-1"
                  >
                    Categoria
                  </label>
                  <input
                    id="k-prod-cat"
                    type="text"
                    value={prodCategory}
                    onChange={(e) => setProdCategory(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-stone-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label
                    htmlFor="k-prod-date"
                    className="block text-xs font-semibold text-stone-700 mb-1"
                  >
                    Data Produção *
                  </label>
                  <input
                    id="k-prod-date"
                    type="date"
                    value={prodDate}
                    onChange={(e) => setProdDate(e.target.value)}
                    className="w-full px-2.5 py-2 text-xs border border-stone-300 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label
                    htmlFor="k-prod-shift"
                    className="block text-xs font-semibold text-stone-700 mb-1"
                  >
                    Turno *
                  </label>
                  <select
                    id="k-prod-shift"
                    value={prodShift}
                    onChange={(e) => setProdShift(e.target.value as ShiftType)}
                    className="w-full px-2.5 py-2 text-xs border border-stone-300 rounded-lg bg-white"
                  >
                    <option value="Manhã">Manhã</option>
                    <option value="Tarde">Tarde</option>
                    <option value="Integral">Integral</option>
                  </select>
                </div>
                <div>
                  <label
                    htmlFor="k-prod-price"
                    className="block text-xs font-semibold text-stone-700 mb-1"
                  >
                    Preço (R$) *
                  </label>
                  <input
                    id="k-prod-price"
                    type="number"
                    step="0.50"
                    value={prodPrice}
                    onChange={(e) => setProdPrice(e.target.value)}
                    className="w-full px-2.5 py-2 text-xs border border-stone-300 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label
                    htmlFor="k-prod-qty"
                    className="block text-xs font-semibold text-stone-700 mb-1"
                  >
                    Qtd. Produzida *
                  </label>
                  <input
                    id="k-prod-qty"
                    type="number"
                    value={prodQty}
                    onChange={(e) => setProdQty(e.target.value)}
                    className="w-full px-2.5 py-2 text-xs border border-stone-300 rounded-lg font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label
                    htmlFor="k-prod-start"
                    className="block text-xs font-semibold text-stone-700 mb-1"
                  >
                    Abertura Encomendas
                  </label>
                  <input
                    id="k-prod-start"
                    type="time"
                    value={prodStart}
                    onChange={(e) => setProdStart(e.target.value)}
                    className="w-full px-2.5 py-2 text-xs border border-stone-300 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label
                    htmlFor="k-prod-end"
                    className="block text-xs font-semibold text-stone-700 mb-1"
                  >
                    Encerramento
                  </label>
                  <input
                    id="k-prod-end"
                    type="time"
                    value={prodEnd}
                    onChange={(e) => setProdEnd(e.target.value)}
                    className="w-full px-2.5 py-2 text-xs border border-stone-300 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label
                    htmlFor="k-prod-img"
                    className="block text-xs font-semibold text-stone-700 mb-1"
                  >
                    Foto do Alimento
                  </label>
                  <select
                    id="k-prod-img"
                    value={prodImage}
                    onChange={(e) => setProdImage(e.target.value)}
                    className="w-full px-2.5 py-2 text-xs border border-stone-300 rounded-lg bg-white"
                  >
                    <option value={IMG_SANDUICHE}>Sanduíche Natural</option>
                    <option value={IMG_SUCO}>Suco Natural</option>
                    <option value={IMG_SALGADO}>Assado / Pão de Queijo</option>
                  </select>
                </div>
              </div>

              <div>
                <label
                  htmlFor="k-prod-desc"
                  className="block text-xs font-semibold text-stone-700 mb-1"
                >
                  Descrição e Ingredientes
                </label>
                <input
                  id="k-prod-desc"
                  type="text"
                  value={prodDesc}
                  onChange={(e) => setProdDesc(e.target.value)}
                  placeholder="Ingredientes detalhados para conferência dos responsáveis..."
                  className="w-full px-3 py-2 text-xs border border-stone-300 rounded-lg"
                />
              </div>

              <button
                type="submit"
                className="w-full py-2.5 bg-burgundy-900 text-white text-xs font-semibold rounded-lg hover:bg-burgundy-800 cursor-pointer flex items-center justify-center gap-2"
              >
                <Plus className="w-4 h-4" />
                <span>
                  {prodFormId
                    ? 'Salvar Alterações do Produto'
                    : 'Publicar Produção no Cardápio da Cantina'}
                </span>
              </button>
            </form>

            {/* Manual Stock Adjustment & Loss / Restock Control */}
            <form
              onSubmit={handleStockAdjustmentSubmit}
              className="lg:col-span-6 bg-white border border-stone-200 rounded-2xl p-6 space-y-4"
            >
              <div className="flex items-center gap-2">
                <Package className="w-4 h-4 text-emerald-700" />
                <h2 className="text-base font-display font-bold text-stone-900">
                  Ajuste Operacional de Estoque (Reposição, Perda ou Correção)
                </h2>
              </div>
              <p className="text-xs text-stone-600">
                Toda alteração atualiza imediatamente a disponibilidade pública da cantina e grava
                registro auditável no histórico de movimentações.
              </p>

              <div>
                <label
                  htmlFor="adj-prod"
                  className="block text-xs font-semibold text-stone-700 mb-1"
                >
                  Selecionar Lote / Produto
                </label>
                <select
                  id="adj-prod"
                  value={adjProductId}
                  onChange={(e) => setAdjProductId(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-stone-300 rounded-lg bg-white"
                >
                  {products.map((p) => (
                    <option key={p.productId} value={p.productId}>
                      {p.productionDate.split('-').reverse().join('/')} · {p.shift} — {p.name} (Disp:{' '}
                      {p.availableQty} unid.)
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="adj-type"
                    className="block text-xs font-semibold text-stone-700 mb-1"
                  >
                    Tipo de Movimentação
                  </label>
                  <select
                    id="adj-type"
                    value={adjType}
                    onChange={(e) => setAdjType(e.target.value as any)}
                    className="w-full px-3 py-2 text-xs border border-stone-300 rounded-lg bg-white"
                  >
                    <option value="reposicao">Reposição / Nova Fornada (+)</option>
                    <option value="producao">Acréscimo de Produção (+)</option>
                    <option value="perda">Perda / Quebra / Descarte (-)</option>
                    <option value="ajuste">Correção de Inventário (+)</option>
                  </select>
                </div>
                <div>
                  <label
                    htmlFor="adj-qty"
                    className="block text-xs font-semibold text-stone-700 mb-1"
                  >
                    Quantidade de Unidades
                  </label>
                  <input
                    id="adj-qty"
                    type="number"
                    min="1"
                    value={adjQty}
                    onChange={(e) => setAdjQty(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-stone-300 rounded-lg font-mono"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="adj-reason"
                  className="block text-xs font-semibold text-stone-700 mb-1"
                >
                  Justificativa para Auditoria *
                </label>
                <input
                  id="adj-reason"
                  type="text"
                  value={adjReason}
                  onChange={(e) => setAdjReason(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-stone-300 rounded-lg"
                />
              </div>

              <button
                type="submit"
                className="w-full py-2.5 bg-burgundy-950 text-white text-xs font-semibold rounded-lg hover:bg-burgundy-900 cursor-pointer flex items-center justify-center gap-2"
              >
                <RefreshCcw className="w-4 h-4" />
                <span>Aplicar Ajuste e Registrar no Histórico de Estoque</span>
              </button>
            </form>
          </div>

          {/* Section C: Active Products Table (Pause / Close / Edit) */}
          <section className="bg-white border border-stone-200 rounded-2xl p-6 space-y-4">
            <h2 className="text-base font-display font-bold text-stone-900">
              Controle de Lotes Diários (Pausar Vendas, Editar ou Encerrar Disponibilidade)
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-stone-200 text-stone-500">
                    <th className="py-2.5 pr-4">Data / Turno</th>
                    <th className="py-2.5 pr-4">Alimento</th>
                    <th className="py-2.5 pr-4 text-right">Preço</th>
                    <th className="py-2.5 pr-4 text-right">Produzido</th>
                    <th className="py-2.5 pr-4 text-right">Reservado</th>
                    <th className="py-2.5 pr-4 text-right">Vendido</th>
                    <th className="py-2.5 pr-4 text-right">Disponível</th>
                    <th className="py-2.5 pr-4">Janela</th>
                    <th className="py-2.5 text-right">Ações Operacionais</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 font-mono tabular-nums">
                  {products.map((p) => (
                    <tr key={p.productId} className="hover:bg-[#faf8f6]">
                      <td className="py-3 pr-4">
                        {p.productionDate.split('-').reverse().join('/')} · {p.shift}
                      </td>
                      <td className="py-3 pr-4 font-sans font-semibold text-stone-900">{p.name}</td>
                      <td className="py-3 pr-4 text-right">{formatBRL(p.price)}</td>
                      <td className="py-3 pr-4 text-right">{p.producedQty}</td>
                      <td className="py-3 pr-4 text-right">{p.reservedQty}</td>
                      <td className="py-3 pr-4 text-right">{p.soldQty}</td>
                      <td className="py-3 pr-4 text-right font-bold text-emerald-700">
                        {p.availableQty}
                      </td>
                      <td className="py-3 pr-4">
                        {p.orderStartTime}–{p.orderEndTime}
                      </td>
                      <td className="py-3 text-right font-sans space-x-2 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => handleLoadProductForEdit(p.productId)}
                          className="px-2.5 py-1 bg-stone-100 text-stone-800 rounded hover:bg-stone-200 font-medium cursor-pointer"
                        >
                          Editar
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            toggleProductPauseOrActive(p.productId, 'paused', !p.paused)
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1 bg-amber-50 text-amber-900 rounded hover:bg-amber-100 font-medium cursor-pointer"
                        >
                          {p.paused ? (
                            <>
                              <PlayCircle className="w-3 h-3" />
                              <span>Retomar</span>
                            </>
                          ) : (
                            <>
                              <PauseCircle className="w-3 h-3" />
                              <span>Pausar</span>
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            toggleProductPauseOrActive(p.productId, 'active', !p.active)
                          }
                          className="px-2.5 py-1 bg-red-50 text-red-800 rounded hover:bg-red-100 font-medium cursor-pointer"
                        >
                          {p.active ? 'Encerrar' : 'Reativar'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Section D: Audit Log of Stock Movements */}
          <section className="bg-white border border-stone-200 rounded-2xl p-6 space-y-3">
            <h2 className="text-base font-display font-bold text-stone-900">
              Histórico Auditável de Movimentações de Estoque
            </h2>
            <div className="space-y-2 max-h-64 overflow-y-auto">
              {stockLogs.map((log) => (
                <div
                  key={log.logId}
                  className="p-3 bg-[#faf8f6] border border-stone-200 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <span className="font-mono text-stone-500">
                      {new Date(log.createdAt).toLocaleString('pt-BR')}
                    </span>{' '}
                    · <strong>{log.productName}</strong> ({log.productionDate} · {log.shift}) —{' '}
                    <span className="text-stone-700">{log.reason}</span>
                  </div>
                  <div className="font-mono tabular-nums shrink-0">
                    Tipo: <strong>{log.movementType}</strong> · Delta:{' '}
                    <strong className={log.deltaQty >= 0 ? 'text-emerald-700' : 'text-amber-800'}>
                      {log.deltaQty >= 0 ? `+${log.deltaQty}` : log.deltaQty}
                    </strong>{' '}
                    · Saldo disp.: <strong>{log.resultingAvailableQty}</strong>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* =================================================================== */}
      {/* 2. PAINEL DA SECRETARIA ESCOLAR                                     */}
      {/* =================================================================== */}
      {activePanel === 'secretaria' && (
        <div className="space-y-8">
          {/* Search, Filters & Export Bar */}
          <div className="bg-white border border-stone-200 rounded-2xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-lg font-display font-bold text-stone-900">
                  Gerenciamento de Solicitações de Matrícula
                </h2>
                <p className="text-xs text-stone-500">
                  Pesquise por nome, CPF ou protocolo, confira os documentos anexados e aprove ou
                  solicite correções.
                </p>
              </div>
              <button
                type="button"
                onClick={handleExportEnrollmentsCsv}
                className="inline-flex items-center gap-2 px-4 py-2 bg-burgundy-950 text-white text-xs font-semibold rounded-lg hover:bg-burgundy-900 cursor-pointer"
              >
                <FileSpreadsheet className="w-4 h-4" />
                <span>Exportar Planilha CSV ({filteredEnrollments.length})</span>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
              <div className="md:col-span-5 relative">
                <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  aria-label="Pesquisar matrículas por nome, CPF ou protocolo"
                  value={secSearch}
                  onChange={(e) => setSecSearch(e.target.value)}
                  placeholder="Pesquisar por Nome, CPF ou Protocolo..."
                  className="w-full pl-9 pr-3 py-2 text-xs border border-stone-300 rounded-lg"
                />
              </div>

              <div className="md:col-span-4">
                <select
                  aria-label="Filtrar por Série ou Turma"
                  value={secGradeFilter}
                  onChange={(e) => setSecGradeFilter(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-stone-300 rounded-lg bg-white"
                >
                  <option value="Todas">Todas as Séries e Turmas</option>
                  {grades.map((g) => (
                    <option key={g.gradeId} value={g.gradeId}>
                      {g.name} ({g.shift})
                    </option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-3">
                <select
                  aria-label="Filtrar por Situação da Matrícula"
                  value={secStatusFilter}
                  onChange={(e) => setSecStatusFilter(e.target.value as any)}
                  className="w-full px-3 py-2 text-xs border border-stone-300 rounded-lg bg-white"
                >
                  <option value="Todos">Todas as Situações</option>
                  <option value="Recebida">Recebida</option>
                  <option value="Em análise">Em análise</option>
                  <option value="Correção necessária">Correção necessária</option>
                  <option value="Aprovada">Aprovada</option>
                  <option value="Reprovada">Reprovada</option>
                  <option value="Concluída">Concluída</option>
                </select>
              </div>
            </div>
          </div>

          {/* Master-Detail View of Enrollments */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-5 bg-white border border-stone-200 rounded-2xl p-4 space-y-2.5 max-h-[600px] overflow-y-auto">
              <div className="text-xs font-bold text-stone-700 px-2">
                Solicitações Localizadas ({filteredEnrollments.length})
              </div>
              {filteredEnrollments.map((enr) => {
                const isSelected = selectedEnrollment?.enrollmentId === enr.enrollmentId;
                return (
                  <button
                    key={enr.enrollmentId}
                    type="button"
                    onClick={() => {
                      setSelectedEnrollmentId(enr.enrollmentId);
                      setSecNextStatus(enr.status);
                      setSecCorrectionNote(enr.correctionNote || '');
                      setSecInternalNote(enr.internalNotes || '');
                    }}
                    className={`w-full text-left p-3.5 rounded-xl border transition-colors cursor-pointer space-y-1 ${
                      isSelected
                        ? 'bg-burgundy-50/80 border-burgundy-900'
                        : 'bg-[#faf8f6] border-stone-200 hover:bg-stone-100'
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs font-mono text-stone-500">
                      <strong className="text-stone-900">{enr.protocol}</strong>
                      <span>{enr.status}</span>
                    </div>
                    <div className="text-sm font-bold text-stone-900">{enr.studentName}</div>
                    <div className="text-xs text-stone-600">
                      {enr.gradeName} ({enr.shift}) · Resp.: {enr.guardianName}
                    </div>
                  </button>
                );
              })}
            </div>

            {selectedEnrollment && (
              <div className="lg:col-span-7 bg-white border border-stone-200 rounded-2xl p-6 space-y-6">
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-stone-200 pb-4">
                  <div>
                    <div className="text-xs font-mono text-stone-500">
                      Dossiê de Matrícula · Protocolo{' '}
                      <strong className="text-stone-900">{selectedEnrollment.protocol}</strong>
                    </div>
                    <h3 className="text-xl font-display font-bold text-stone-900 mt-0.5">
                      {selectedEnrollment.studentName}
                    </h3>
                    <p className="text-xs text-stone-600">
                      Série pretendida: <strong>{selectedEnrollment.gradeName}</strong> (
                      {selectedEnrollment.shift}) · Nascimento:{' '}
                      {selectedEnrollment.studentBirthDate}
                    </p>
                  </div>
                  <div className="text-xs font-bold text-burgundy-900">
                    Situação Atual: {selectedEnrollment.status}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                  <div className="p-3.5 bg-[#faf8f6] border border-stone-200 rounded-xl space-y-1">
                    <div className="font-bold text-stone-900">Responsável Financeiro / Legal</div>
                    <div>Nome: {selectedEnrollment.guardianName}</div>
                    <div className="font-mono">CPF: {selectedEnrollment.guardianCpf}</div>
                    <div>E-mail: {selectedEnrollment.guardianEmail}</div>
                    <div>Telefone: {selectedEnrollment.guardianPhone}</div>
                  </div>
                  <div className="p-3.5 bg-[#faf8f6] border border-stone-200 rounded-xl space-y-1">
                    <div className="font-bold text-stone-900">Saúde, Emergência &amp; LGPD</div>
                    <div>
                      Vínculo com o IEST:{' '}
                      <strong>{parseEnrollmentStudentOrigin(selectedEnrollment).label}</strong>
                    </div>
                    <div>Emergência: {selectedEnrollment.emergencyContact}</div>
                    <div>Observações Médicas: {selectedEnrollment.medicalNotes}</div>
                    <div className="text-emerald-800 font-semibold">
                      Consentimento LGPD: Assinado Digitalmente
                    </div>
                  </div>
                </div>

                {/* Documents Download & Inspection */}
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-bold text-stone-900">
                      Documentos Anexados pelo Responsável (Bucket Privado)
                    </div>
                    {activeRole === 'direcao' && (
                      <button
                        type="button"
                        onClick={async () => {
                          const res = await cleanupOrphanedEnrollmentFiles(
                            selectedEnrollment.enrollmentId
                          );
                          setFeedback({ type: res.ok ? 'success' : 'error', text: res.message });
                        }}
                        className="text-[11px] font-semibold text-stone-700 bg-stone-100 hover:bg-stone-200 px-2.5 py-1 rounded-lg cursor-pointer"
                      >
                        Verificar Arquivos Órfãos
                      </button>
                    )}
                  </div>
                  <div className="space-y-2">
                    {(() => {
                      const docs = JSON.parse(
                        selectedEnrollment.documentsSummary || '[]'
                      ) as UploadedDocumentItem[];
                      if (docs.length === 0) {
                        return (
                          <div className="text-xs text-stone-600 italic">
                            {parseEnrollmentStudentOrigin(selectedEnrollment).isReturningStudent
                              ? 'Nenhum documento anexado (aluno antigo ou atual — conferência pela secretaria escolar).'
                              : 'Nenhum documento anexado.'}
                          </div>
                        );
                      }
                      return docs.map((docItem, idx) => {
                      const canDeleteDoc = canActorAccessDocument({
                        actorUid: firebaseUser?.id,
                        actorRole: activeRole,
                        enrollmentGuardianUid: selectedEnrollment.guardianUid,
                        action: 'delete',
                        enrollmentStatus: selectedEnrollment.status,
                      }).allowed;
                      const busy = docBusyKey === docItem.storagePath;
                      return (
                        <div
                          key={docItem.docId || idx}
                          className="flex flex-wrap items-center justify-between gap-2 p-3 bg-[#faf8f6] border border-stone-200 rounded-lg text-xs"
                        >
                          <div>
                            <div className="font-semibold text-stone-900">{docItem.docType}</div>
                            <div className="font-mono text-stone-500">
                              {docItem.fileName} · {docItem.fileSizeKb} KB
                              {docItem.sha256 ? ` · SHA256: ${docItem.sha256.slice(0, 10)}...` : ''}
                            </div>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={async () => {
                                setDocBusyKey(docItem.storagePath);
                                const res = await getEnrollmentDocumentSignedUrl({
                                  enrollmentId: selectedEnrollment.enrollmentId,
                                  storagePath: docItem.storagePath,
                                  action: 'view',
                                  displayFileName: docItem.fileName,
                                });
                                setDocBusyKey(null);
                                if (!res.ok || !res.signedUrl) {
                                  setFeedback({
                                    type: 'error',
                                    text: res.error || 'Falha ao gerar link assinado.',
                                  });
                                  return;
                                }
                                setPreviewDoc({
                                  title: docItem.docType,
                                  fileName: docItem.fileName,
                                  mimeType: docItem.mimeType,
                                  signedUrl: res.signedUrl,
                                  expiresInSeconds: res.expiresInSeconds,
                                });
                              }}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-stone-300 rounded-md font-semibold text-stone-800 hover:bg-stone-100 cursor-pointer"
                            >
                              <Eye className="w-3.5 h-3.5 text-burgundy-900" />
                              <span>Visualizar</span>
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={async () => {
                                setDocBusyKey(docItem.storagePath);
                                const res = await getEnrollmentDocumentSignedUrl({
                                  enrollmentId: selectedEnrollment.enrollmentId,
                                  storagePath: docItem.storagePath,
                                  action: 'download',
                                  displayFileName: docItem.fileName,
                                });
                                setDocBusyKey(null);
                                if (!res.ok || !res.signedUrl) {
                                  setFeedback({
                                    type: 'error',
                                    text: res.error || 'Falha ao gerar download assinado.',
                                  });
                                  return;
                                }
                                const a = document.createElement('a');
                                a.href = res.signedUrl;
                                a.download = docItem.fileName;
                                a.rel = 'noopener noreferrer';
                                a.click();
                              }}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-burgundy-900 text-white rounded-md font-semibold hover:bg-burgundy-800 cursor-pointer"
                            >
                              <Download className="w-3.5 h-3.5" />
                              <span>Baixar Documento</span>
                            </button>
                            {canDeleteDoc && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={async () => {
                                  setDocBusyKey(docItem.storagePath);
                                  const res = await deleteEnrollmentDocument({
                                    enrollmentId: selectedEnrollment.enrollmentId,
                                    storagePath: docItem.storagePath,
                                  });
                                  setDocBusyKey(null);
                                  setFeedback({
                                    type: res.ok ? 'success' : 'error',
                                    text: res.message,
                                  });
                                }}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-red-50 border border-red-200 rounded-md font-semibold text-red-800 hover:bg-red-100 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>Excluir</span>
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    });
                    })()}
                  </div>
                </div>

                {/* Secretariat Action Form */}
                <form
                  onSubmit={handleSecretariaDecision}
                  className="pt-4 border-t border-stone-200 space-y-4"
                >
                  <div className="text-xs font-bold text-stone-900">
                    Deliberação da Secretaria &amp; Atualização de Status
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label
                        htmlFor="sec-next-status"
                        className="block text-xs font-semibold text-stone-700 mb-1"
                      >
                        Alterar Status da Matrícula Para:
                      </label>
                      <select
                        id="sec-next-status"
                        value={secNextStatus}
                        onChange={(e) => setSecNextStatus(e.target.value as EnrollmentStatus)}
                        className="w-full px-3 py-2 text-xs border border-stone-300 rounded-lg bg-white font-semibold"
                      >
                        <option value="Recebida">Recebida</option>
                        <option value="Em análise">Em análise</option>
                        <option value="Correção necessária">
                          Correção necessária (Notificar Responsável)
                        </option>
                        <option value="Aprovada">Aprovada (Ocupa 1 vaga na turma)</option>
                        <option value="Concluída">Concluída (Matrícula Efetivada)</option>
                        <option value="Reprovada">Reprovada</option>
                      </select>
                    </div>

                    <div>
                      <label
                        htmlFor="sec-internal-note"
                        className="block text-xs font-semibold text-stone-700 mb-1"
                      >
                        Observações Internas da Secretaria
                      </label>
                      <input
                        id="sec-internal-note"
                        type="text"
                        value={secInternalNote}
                        onChange={(e) => setSecInternalNote(e.target.value)}
                        className="w-full px-3 py-2 text-xs border border-stone-300 rounded-lg"
                      />
                    </div>
                  </div>

                  {secNextStatus === 'Correção necessária' && (
                    <div>
                      <label
                        htmlFor="sec-corr-note"
                        className="block text-xs font-semibold text-amber-900 mb-1"
                      >
                        Mensagem de Solicitação de Correção para o Responsável *
                      </label>
                      <input
                        id="sec-corr-note"
                        type="text"
                        value={secCorrectionNote}
                        onChange={(e) => setSecCorrectionNote(e.target.value)}
                        placeholder="Ex.: Favor reenviar comprovante de residência legível e atualizado."
                        className="w-full px-3 py-2 text-xs border border-amber-400 bg-amber-50/40 rounded-lg"
                      />
                    </div>
                  )}

                  <button
                    type="submit"
                    className="px-5 py-2.5 bg-burgundy-900 text-white text-xs font-semibold rounded-lg hover:bg-burgundy-800 cursor-pointer"
                  >
                    Registrar Deliberação e Atualizar Vagas
                  </button>
                </form>

                {/* Audit History */}
                <div className="pt-4 border-t border-stone-100 space-y-2">
                  <div className="text-xs font-bold text-stone-800">
                    Histórico de Alterações do Protocolo
                  </div>
                  <div className="space-y-1.5 text-xs text-stone-600">
                    {(
                      JSON.parse(
                        selectedEnrollment.historySummary || '[]'
                      ) as EnrollmentHistoryEntry[]
                    ).map((h, i) => (
                      <div key={i} className="p-2 bg-[#faf8f6] rounded-md">
                        <span className="font-mono text-stone-500">
                          {new Date(h.timestamp).toLocaleString('pt-BR')}
                        </span>{' '}
                        · <strong>{h.actorName}</strong> ({h.fromStatus} →{' '}
                        <strong>{h.toStatus}</strong>): {h.note}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* 3. PAINEL ADMINISTRATIVO GERAL (DIREÇÃO)                            */}
      {/* =================================================================== */}
      {activePanel === 'direcao' && (
        <div className="space-y-10">
          {/* Executive KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-stone-200 rounded-xl p-5 space-y-1">
              <div className="text-xs text-stone-500">Matrículas Recebidas / Análise</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-stone-900">
                {enrollments.length} solicitações
              </div>
              <div className="text-xs text-stone-600 font-mono">
                Em análise: {enrollments.filter((e) => e.status === 'Em análise').length} ·
                Aprovadas/Concluídas:{' '}
                {
                  enrollments.filter(
                    (e) => e.status === 'Aprovada' || e.status === 'Concluída'
                  ).length
                }
              </div>
            </div>

            <div className="bg-white border border-stone-200 rounded-xl p-5 space-y-1">
              <div className="text-xs text-stone-500">Vendas Confirmadas (Pagas)</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-emerald-700">
                {formatBRL(paidRevenue)}
              </div>
              <div className="text-xs text-stone-600 font-mono">
                Pendentes: {formatBRL(pendingRevenue)}
              </div>
            </div>

            <div className="bg-white border border-stone-200 rounded-xl p-5 space-y-1">
              <div className="text-xs text-stone-500">Cancelados / Expirados / Estornados</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-stone-900">
                {formatBRL(cancelledRevenue + refundedRevenue)}
              </div>
              <div className="text-xs text-stone-600 font-mono">
                Cancelados: {formatBRL(cancelledRevenue)} · Estornos: {formatBRL(refundedRevenue)}
              </div>
            </div>

            <div className="bg-white border border-stone-200 rounded-xl p-5 space-y-1">
              <div className="text-xs text-stone-500">Estoque Disponível na Cantina</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-burgundy-900">
                {products.reduce((acc, p) => acc + p.availableQty, 0)} unid.
              </div>
              <div className="text-xs text-stone-600 font-mono">
                Vendidos: {products.reduce((acc, p) => acc + p.soldQty, 0)} · Reservados:{' '}
                {products.reduce((acc, p) => acc + p.reservedQty, 0)}
              </div>
            </div>
          </div>

          {/* Financial Reports with Date & Shift Filters */}
          <section className="bg-white border border-stone-200 rounded-2xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-base font-display font-bold text-stone-900">
                  Relatório Financeiro e Operacional por Período e Turno
                </h2>
                <p className="text-xs text-stone-500">
                  Diferenciação estrita entre valores pagos, pendentes, cancelados e estornados.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <select
                  aria-label="Filtrar relatório por data"
                  value={reportDateFilter}
                  onChange={(e) => setReportDateFilter(e.target.value)}
                  className="px-3 py-1.5 text-xs border border-stone-300 rounded-lg bg-white font-mono"
                >
                  <option value="Todas">Todas as Datas</option>
                  {Array.from(new Set(orders.map((o) => o.productionDate)))
                    .sort()
                    .map((d) => (
                      <option key={d} value={d}>
                        {d.split('-').reverse().join('/')}
                      </option>
                    ))}
                </select>
                <select
                  aria-label="Filtrar relatório por turno"
                  value={reportShiftFilter}
                  onChange={(e) => setReportShiftFilter(e.target.value as any)}
                  className="px-3 py-1.5 text-xs border border-stone-300 rounded-lg bg-white"
                >
                  <option value="Todos">Todos os Turnos</option>
                  <option value="Manhã">Manhã</option>
                  <option value="Tarde">Tarde</option>
                  <option value="Integral">Integral</option>
                </select>
                <button
                  type="button"
                  onClick={handleExportFinancialCsv}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-burgundy-950 text-white text-xs font-semibold rounded-lg hover:bg-burgundy-900 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Exportar Financeiro CSV</span>
                </button>
              </div>
            </div>

            {filteredReportOrders.length === 0 ? (
              <div className="p-6 bg-[#faf8f6] rounded-xl text-center text-xs text-stone-500">
                Nenhum pedido registrado para o filtro selecionado.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-stone-200 text-stone-500">
                      <th className="py-2 pr-3">Pedido / Transação</th>
                      <th className="py-2 pr-3">Data / Turno</th>
                      <th className="py-2 pr-3">Aluno / Responsável</th>
                      <th className="py-2 pr-3">Método</th>
                      <th className="py-2 pr-3">Situação Financeira</th>
                      <th className="py-2 pr-3 text-right">Valor</th>
                      <th className="py-2 text-right">Estorno / Ação</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100 font-mono tabular-nums">
                    {filteredReportOrders.map((o) => (
                      <tr key={o.orderId}>
                        <td className="py-2.5 pr-3">
                          <strong>{o.orderNumber}</strong> · {o.mpTransactionId}
                        </td>
                        <td className="py-2.5 pr-3">
                          {o.productionDate.split('-').reverse().join('/')} · {o.shift}
                        </td>
                        <td className="py-2.5 pr-3 font-sans">
                          {o.studentName} ({o.guardianName})
                        </td>
                        <td className="py-2.5 pr-3">{o.paymentMethod}</td>
                        <td className="py-2.5 pr-3 font-bold">{o.paymentStatus}</td>
                        <td className="py-2.5 pr-3 text-right font-bold">
                          {formatBRL(o.totalAmount)}
                        </td>
                        <td className="py-2.5 text-right font-sans">
                          {o.paymentStatus === 'confirmado' && o.prepStatus !== 'entregue' && (
                            <button
                              type="button"
                              onClick={async () => {
                                const res = await cancelOrExpireOrder(o.orderId, 'estornado');
                                setFeedback({
                                  type: res.ok ? 'success' : 'error',
                                  text: res.message,
                                });
                              }}
                              className="px-2.5 py-1 bg-red-50 text-red-800 rounded text-xs font-semibold hover:bg-red-100 cursor-pointer"
                            >
                              Solicitar Estorno
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Configure Grades & Vacancies + Operational Rules */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
            <div className="lg:col-span-7 bg-white border border-stone-200 rounded-2xl p-6 space-y-4">
              <h2 className="text-base font-display font-bold text-stone-900">
                Configuração de Séries, Turmas e Limite de Vagas
              </h2>

              <div className="space-y-2.5">
                {grades.map((g) => (
                  <div
                    key={g.gradeId}
                    className="p-3 bg-[#faf8f6] border border-stone-200 rounded-xl flex flex-wrap items-center justify-between gap-3 text-xs"
                  >
                    <div>
                      <div className="font-bold text-stone-900">
                        {g.name} ({g.shift})
                      </div>
                      <div className="font-mono text-stone-600">
                        Ocupadas: {g.occupiedVacancies} de {g.totalVacancies} vagas
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <label className="text-stone-600 font-medium">
                        Total Vagas:
                        <input
                          type="number"
                          min={g.occupiedVacancies}
                          value={g.totalVacancies}
                          onChange={(e) =>
                            updateGradeConfig(g.gradeId, {
                              totalVacancies: Math.max(
                                g.occupiedVacancies,
                                Number(e.target.value)
                              ),
                            })
                          }
                          className="ml-1.5 w-16 px-2 py-1 border border-stone-300 rounded bg-white font-mono"
                        />
                      </label>
                      <button
                        type="button"
                        onClick={() =>
                          updateGradeConfig(g.gradeId, {
                            enrollmentPeriodOpen: !g.enrollmentPeriodOpen,
                          })
                        }
                        className="px-2.5 py-1 bg-white border border-stone-300 rounded font-semibold cursor-pointer"
                      >
                        {g.enrollmentPeriodOpen ? 'Fechar Período' : 'Reabrir Período'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {/* Add New Grade */}
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!newGradeName.trim()) return;
                  await createNewGradeConfig({
                    name: newGradeName,
                    segment: newGradeSegment,
                    shift: newGradeShift,
                    totalVacancies: Number(newGradeVacancies) || 25,
                  });
                  setNewGradeName('');
                  setFeedback({
                    type: 'success',
                    text: 'Nova série/turma adicionada ao quadro de vagas.',
                  });
                }}
                className="pt-3 border-t border-stone-200 grid grid-cols-1 sm:grid-cols-4 gap-2"
              >
                <input
                  type="text"
                  value={newGradeName}
                  onChange={(e) => setNewGradeName(e.target.value)}
                  placeholder="Nova turma (ex: 2º Ano A)"
                  className="sm:col-span-2 px-3 py-1.5 text-xs border border-stone-300 rounded-lg"
                />
                <input
                  type="number"
                  value={newGradeVacancies}
                  onChange={(e) => setNewGradeVacancies(e.target.value)}
                  placeholder="Vagas"
                  className="px-3 py-1.5 text-xs border border-stone-300 rounded-lg font-mono"
                />
                <button
                  type="submit"
                  className="px-3 py-1.5 bg-burgundy-900 text-white text-xs font-semibold rounded-lg hover:bg-burgundy-800 cursor-pointer"
                >
                  Adicionar Turma
                </button>
              </form>
            </div>

            {/* Staff Permissions RBAC & Operational Parameters */}
            <div className="lg:col-span-5 space-y-6">
              <div className="bg-white border border-stone-200 rounded-2xl p-6 space-y-4">
                <div className="flex items-center gap-2">
                  <Shield className="w-4 h-4 text-burgundy-900" />
                  <h2 className="text-base font-display font-bold text-stone-900">
                    Funcionários &amp; Níveis de Acesso (RBAC)
                  </h2>
                </div>
                <div className="space-y-2.5 text-xs">
                  {usersList.map((u) => (
                    <div
                      key={u.uid}
                      className="p-3 bg-[#faf8f6] border border-stone-200 rounded-xl flex items-center justify-between gap-2"
                    >
                      <div>
                        <div className="font-bold text-stone-900">{u.name}</div>
                        <div className="text-stone-500">{u.email}</div>
                      </div>
                      <select
                        aria-label={`Alterar perfil de acesso de ${u.name}`}
                        value={u.role}
                        onChange={(e) => {
                          updateUserRoleByAdmin(u.uid, e.target.value as UserRole);
                          setFeedback({
                            type: 'success',
                            text: `Permissão de ${u.name} atualizada para ${e.target.value}.`,
                          });
                        }}
                        className="px-2.5 py-1.5 border border-stone-300 rounded-lg bg-white font-semibold"
                      >
                        <option value="responsavel">Responsável</option>
                        <option value="secretaria">Secretaria</option>
                        <option value="cozinheira">Cozinheira</option>
                        <option value="direcao">Direção / Admin</option>
                      </select>
                    </div>
                  ))}
                </div>
              </div>

              <div className="bg-white border border-stone-200 rounded-2xl p-6 space-y-3">
                <div className="flex items-center gap-2">
                  <Settings className="w-4 h-4 text-burgundy-900" />
                  <h2 className="text-base font-display font-bold text-stone-900">
                    Horários e Regras Operacionais Editáveis
                  </h2>
                </div>
                <div className="space-y-2.5 text-xs">
                  <div>
                    <label className="block font-semibold text-stone-700 mb-1">
                      Período Oficial de Matrículas
                    </label>
                    <input
                      type="text"
                      value={operationalConfig.enrollmentPeriodLabel}
                      onChange={(e) =>
                        updateOperationalConfig({ enrollmentPeriodLabel: e.target.value })
                      }
                      className="w-full px-3 py-1.5 border border-stone-300 rounded-lg"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block font-semibold text-stone-700 mb-1">
                        Janela Cantina Manhã
                      </label>
                      <input
                        type="text"
                        value={operationalConfig.morningOrderWindow}
                        onChange={(e) =>
                          updateOperationalConfig({ morningOrderWindow: e.target.value })
                        }
                        className="w-full px-3 py-1.5 border border-stone-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-stone-700 mb-1">
                        Janela Cantina Tarde
                      </label>
                      <input
                        type="text"
                        value={operationalConfig.afternoonOrderWindow}
                        onChange={(e) =>
                          updateOperationalConfig({ afternoonOrderWindow: e.target.value })
                        }
                        className="w-full px-3 py-1.5 border border-stone-300 rounded-lg"
                      />
                    </div>
                  </div>
                  <label className="inline-flex items-center gap-2 pt-1 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={operationalConfig.allowAuthorizedInPersonPayment}
                      onChange={(e) =>
                        updateOperationalConfig({
                          allowAuthorizedInPersonPayment: e.target.checked,
                        })
                      }
                      className="w-4 h-4 rounded border-stone-300 text-burgundy-900"
                    />
                    <span className="font-medium text-stone-800">
                      Permitir exceção de pedidos autorizados com pagamento presencial
                    </span>
                  </label>
                </div>

                <div className="pt-3 border-t border-stone-100 text-[11px] text-stone-500 space-y-1">
                  <div>
                    <strong>Status Mercado Pago:</strong>{' '}
                    {backendStatus.mercadoPagoConfigured
                      ? 'Credencial MERCADOPAGO_ACCESS_TOKEN ativa'
                      : 'Pronto para produção (adicione MERCADOPAGO_ACCESS_TOKEN nos Secrets para cobrança real)'}
                  </div>
                  <div>
                    <strong>Banco de Dados:</strong> Supabase PostgreSQL &amp; Auth Provisionados
                    (RBAC/LGPD)
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      <DocumentPreviewModal
        open={Boolean(previewDoc)}
        onClose={() => setPreviewDoc(null)}
        title={previewDoc?.title || ''}
        fileName={previewDoc?.fileName || ''}
        mimeType={previewDoc?.mimeType}
        signedUrl={previewDoc?.signedUrl || ''}
        expiresInSeconds={previewDoc?.expiresInSeconds}
      />
    </div>
  );
};
