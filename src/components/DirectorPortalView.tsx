import React, { useState, useEffect } from 'react';
import {
  ShieldCheck,
  ClipboardList,
  Search,
  FileSpreadsheet,
  CheckCircle2,
  AlertCircle,
  FileText,
  Settings,
  BarChart3,
  LogOut,
  KeyRound,
  Download,
  GraduationCap,
  ArrowRight,
  Plus,
  Minus,
  AlertTriangle,
  RefreshCw,
  LogIn,
  Eye,
  Trash2,
  Shield,
} from 'lucide-react';
import { useIestStore } from '../context/IestStoreContext';
import {
  formatBRL,
  ShiftType,
  UserRole,
  EnrollmentStatus,
  getFriendlyPaymentStatusLabel,
  getFriendlyPaymentMethodLabel,
} from '../utils/iestRules';
import { canActorAccessDocument } from '../utils/enrollmentStorage';
import { parseEnrollmentStudentOrigin } from '../utils/enrollmentDraftStorage';
import { UploadedDocumentItem, EnrollmentHistoryEntry } from '../types/iest';
import { SupabaseAuthModal } from './SupabaseAuthModal';
import { DocumentPreviewModal } from './DocumentPreviewModal';

interface DirectorPortalViewProps {
  onLogout: () => void;
  onSwitchToKitchen?: () => void;
}

export const DirectorPortalView: React.FC<DirectorPortalViewProps> = ({
  onLogout,
  onSwitchToKitchen,
}) => {
  const {
    firebaseUser,
    activeRole,
    currentUser,
    syncingData,
    refreshDataFromSupabase,
    loadDocumentAuditLogs,
    enrollments,
    grades,
    orders,
    usersList,
    documentAuditLogs,
    operationalConfig,
    getEnrollmentDocumentSignedUrl,
    deleteEnrollmentDocument,
    cleanupOrphanedEnrollmentFiles,
    updateEnrollmentStatusBySecretaria,
    updateGradeConfig,
    createNewGradeConfig,
    updateUserRoleByAdmin,
    updateOperationalConfig,
    changeStaffPortalPassword,
  } = useIestStore();

  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [previewDoc, setPreviewDoc] = useState<{
    title: string;
    fileName: string;
    mimeType?: string;
    signedUrl: string;
    expiresInSeconds?: number;
  } | null>(null);
  const [docBusyKey, setDocBusyKey] = useState<string | null>(null);

  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  // Tabs within Director Portal
  const [directorTab, setDirectorTab] = useState<
    'matriculas' | 'vagas' | 'financeiro' | 'configuracoes' | 'seguranca'
  >('matriculas');

  useEffect(() => {
    if (firebaseUser && directorTab === 'matriculas') {
      void loadDocumentAuditLogs();
    }
  }, [firebaseUser, directorTab, currentUser.role, loadDocumentAuditLogs]);

  // ================= SECRETARIAT / ENROLLMENT STATE =================
  const [secSearch, setSecSearch] = useState<string>('');
  const [secStatusFilter, setSecStatusFilter] = useState<'Todos' | EnrollmentStatus>('Todos');
  const [secGradeFilter, setSecGradeFilter] = useState<string>('Todas');
  const [selectedEnrollmentId, setSelectedEnrollmentId] = useState<string>(
    enrollments[0]?.enrollmentId || ''
  );
  const [secNextStatus, setSecNextStatus] = useState<EnrollmentStatus>('Aprovada');
  const [secCorrectionNote, setSecCorrectionNote] = useState<string>('');
  const [secInternalNote, setSecInternalNote] = useState<string>('');

  useEffect(() => {
    if (enrollments.length > 0 && !enrollments.some((e) => e.enrollmentId === selectedEnrollmentId)) {
      const first = enrollments[0];
      setSelectedEnrollmentId(first.enrollmentId);
      setSecNextStatus(first.status);
      setSecCorrectionNote(first.correctionNote || '');
      setSecInternalNote(first.internalNotes || '');
    }
  }, [enrollments, selectedEnrollmentId]);

  // ================= GRADES / VACANCIES CONFIG STATE =================
  const [newGradeName, setNewGradeName] = useState<string>('');
  const [newGradeSegment, setNewGradeSegment] = useState<string>('Fundamental I');
  const [newGradeShift, setNewGradeShift] = useState<ShiftType>('Manhã');
  const [newGradeVacancies, setNewGradeVacancies] = useState<string>('');

  // ================= OPERATIONAL CONFIG DRAFT STATE =================
  const [cfgDraft, setCfgDraft] = useState(operationalConfig);
  useEffect(() => {
    setCfgDraft(operationalConfig);
  }, [operationalConfig]);

  // ================= FINANCIAL REPORT FILTERS =================
  const [reportDateFilter, setReportDateFilter] = useState<string>('Todas');
  const [reportShiftFilter, setReportShiftFilter] = useState<'Todos' | ShiftType>('Todos');

  // ================= PASSWORD CHANGE STATE =================
  const [currentPwdInput, setCurrentPwdInput] = useState<string>('');
  const [newPwdInput, setNewPwdInput] = useState<string>('');
  const [confirmPwdInput, setConfirmPwdInput] = useState<string>('');

  // Quick Executive Metrics
  const pendingEnrollmentsCount = enrollments.filter(
    (e) => e.status === 'Recebida' || e.status === 'Em análise'
  ).length;
  const approvedEnrollmentsCount = enrollments.filter(
    (e) => e.status === 'Aprovada' || e.status === 'Concluída'
  ).length;
  const totalAvailableVacancies = grades.reduce(
    (acc, g) => acc + Math.max(0, g.totalVacancies - g.occupiedVacancies),
    0
  );

  // Filtered enrollments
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

  const handleQuickEnrollmentDecision = async (targetStatus: EnrollmentStatus) => {
    if (!selectedEnrollment) return;
    if (targetStatus === 'Correção necessária' && !secCorrectionNote.trim()) {
      setSecNextStatus('Correção necessária');
      setFeedback({
        type: 'error',
        text: 'Antes de solicitar correção, escreva no campo "Orientação ao Responsável" qual documento precisa ser reenviado.',
      });
      return;
    }

    const res = await updateEnrollmentStatusBySecretaria({
      enrollmentId: selectedEnrollment.enrollmentId,
      nextStatus: targetStatus,
      correctionNote: secCorrectionNote,
      internalNotes: secInternalNote,
    });
    setSecNextStatus(targetStatus);
    setFeedback({ type: res.ok ? 'success' : 'error', text: res.message });
  };

  const handleSecretariaDecision = async (e: React.FormEvent) => {
    e.preventDefault();
    await handleQuickEnrollmentDecision(secNextStatus);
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

  const handleCreateGrade = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newGradeName.trim() || Number(newGradeVacancies) <= 0) {
      setFeedback({
        type: 'error',
        text: 'Informe o nome da turma e a quantidade de vagas.',
      });
      return;
    }
    const res = await createNewGradeConfig({
      name: newGradeName,
      segment: newGradeSegment,
      shift: newGradeShift,
      totalVacancies: Number(newGradeVacancies),
    });
    setFeedback({ type: res.ok ? 'success' : 'error', text: res.message });
    if (res.ok) {
      setNewGradeName('');
      setNewGradeVacancies('');
    }
  };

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
      o.totalAmount.toFixed(2),
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `relatorio_financeiro_iest_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    setFeedback({
      type: 'success',
      text: 'Relatório financeiro exportado com sucesso.',
    });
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
      'diretor',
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

  const getRoleFriendlyLabel = (role: string) => {
    if (role === 'direcao') return 'Diretor / Administração';
    if (role === 'secretaria') return 'Secretaria Escolar';
    if (role === 'cozinheira') return 'Equipe da Cozinha';
    return 'Família / Responsável';
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {/* Top Banner with Dedicated Director Branding and Logout */}
      <div className="bg-white border border-stone-200 rounded-2xl p-6 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-xl bg-burgundy-900 text-white flex items-center justify-center shrink-0">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-burgundy-900 bg-burgundy-50 px-2 py-0.5 rounded">
                Gabinete da Direção
              </span>
              <span className="text-xs text-stone-500 font-mono">Gestão de Matrículas &amp; Escola</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-display font-bold text-stone-900 mt-0.5">
              Painel de Gestão do Diretor
            </h1>
            <p className="text-xs text-stone-600">
              Confira documentos enviados pelos pais, aprove matrículas com garantia automática de vaga e acompanhe as turmas.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start md:self-auto">
          <button
            type="button"
            onClick={() => void Promise.all([refreshDataFromSupabase(), loadDocumentAuditLogs(true)])}
            disabled={syncingData}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-stone-700 bg-stone-100 hover:bg-stone-200 rounded-lg transition-colors cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncingData ? 'animate-spin' : ''}`} />
            <span>Atualizar do Supabase</span>
          </button>

          {onSwitchToKitchen && (
            <button
              type="button"
              onClick={onSwitchToKitchen}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-stone-700 bg-stone-100 hover:bg-stone-200 rounded-lg transition-colors cursor-pointer"
            >
              <span>Ir para Cozinha &amp; Cantina</span>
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
              <strong>Autenticação Supabase necessária para ler e salvar dados:</strong> A senha do painel libera a interface administrativa, mas as políticas de segurança (RLS) do Supabase exigem login com uma conta autorizada da Direção/Secretaria (E-mail/Senha ou Google) para consultar alunos, visualizar documentos assinados e aprovar matrículas.
            </div>
          </div>
          <button
            type="button"
            onClick={() => setAuthModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-amber-900 text-white font-semibold rounded-xl hover:bg-amber-800 cursor-pointer shrink-0"
          >
            <LogIn className="w-3.5 h-3.5" />
            <span>Conectar Conta Supabase</span>
          </button>
        </div>
      ) : (
        <div className="px-4 py-2.5 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-900 flex flex-wrap items-center justify-between gap-2">
          <span>
            <strong>Sessão Supabase ativa:</strong> {currentUser.email || firebaseUser.email} (Perfil no banco: <strong>{getRoleFriendlyLabel(currentUser.role)}</strong>)
          </span>
        </div>
      )}

      {/* Executive Summary Cards (1-Click Navigation) */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={() => {
            setDirectorTab('matriculas');
            setSecStatusFilter('Todos');
          }}
          className={`p-4 rounded-xl border text-left transition-all cursor-pointer ${
            directorTab === 'matriculas'
              ? 'bg-burgundy-900 text-white border-burgundy-900 shadow-xs'
              : 'bg-white border-stone-200 hover:border-burgundy-800'
          }`}
        >
          <div className="text-[11px] font-bold uppercase tracking-wider opacity-80">
            Matrículas p/ Analisar
          </div>
          <div className="text-2xl font-display font-bold mt-1">{pendingEnrollmentsCount}</div>
          <div className="text-[11px] opacity-80 mt-0.5">
            De {enrollments.length} solicitações totais
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            setDirectorTab('matriculas');
            setSecStatusFilter('Aprovada');
          }}
          className="p-4 rounded-xl border bg-white border-stone-200 hover:border-emerald-700 text-left transition-all cursor-pointer"
        >
          <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-800">
            Matrículas Aprovadas
          </div>
          <div className="text-2xl font-display font-bold text-stone-900 mt-1">
            {approvedEnrollmentsCount}
          </div>
          <div className="text-[11px] text-stone-500 mt-0.5">
            Com vaga garantida na turma
          </div>
        </button>

        <button
          type="button"
          onClick={() => setDirectorTab('vagas')}
          className={`p-4 rounded-xl border text-left transition-all cursor-pointer ${
            directorTab === 'vagas'
              ? 'bg-burgundy-900 text-white border-burgundy-900 shadow-xs'
              : 'bg-white border-stone-200 hover:border-burgundy-800'
          }`}
        >
          <div className="text-[11px] font-bold uppercase tracking-wider opacity-80">
            Vagas Livres Hoje
          </div>
          <div className="text-2xl font-display font-bold mt-1">{totalAvailableVacancies}</div>
          <div className="text-[11px] opacity-80 mt-0.5">
            Em {grades.length} turmas ativas
          </div>
        </button>

        <button
          type="button"
          onClick={() => setDirectorTab('financeiro')}
          className={`p-4 rounded-xl border text-left transition-all cursor-pointer ${
            directorTab === 'financeiro'
              ? 'bg-burgundy-900 text-white border-burgundy-900 shadow-xs'
              : 'bg-white border-stone-200 hover:border-burgundy-800'
          }`}
        >
          <div className="text-[11px] font-bold uppercase tracking-wider opacity-80">
            Receita da Cantina
          </div>
          <div className="text-2xl font-display font-bold mt-1 font-mono">
            {formatBRL(paidRevenue)}
          </div>
          <div className="text-[11px] opacity-80 mt-0.5">
            Pagamentos confirmados
          </div>
        </button>
      </div>

      {/* Internal Navigation Tabs */}
      <div className="flex items-center gap-2 p-1.5 bg-[#f4eeea] rounded-xl overflow-x-auto">
        <button
          type="button"
          onClick={() => setDirectorTab('matriculas')}
          className={`inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
            directorTab === 'matriculas'
              ? 'bg-burgundy-900 text-white shadow-xs'
              : 'text-stone-700 hover:text-stone-900'
          }`}
        >
          <ClipboardList className="w-4 h-4 text-emerald-400" />
          <span>1. Avaliar e Aprovar Matrículas ({enrollments.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setDirectorTab('vagas')}
          className={`inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
            directorTab === 'vagas'
              ? 'bg-burgundy-900 text-white shadow-xs'
              : 'text-stone-700 hover:text-stone-900'
          }`}
        >
          <GraduationCap className="w-4 h-4" />
          <span>2. Vagas por Série e Turmas ({grades.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setDirectorTab('financeiro')}
          className={`inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
            directorTab === 'financeiro'
              ? 'bg-burgundy-900 text-white shadow-xs'
              : 'text-stone-700 hover:text-stone-900'
          }`}
        >
          <BarChart3 className="w-4 h-4" />
          <span>3. Relatório Financeiro da Cantina</span>
        </button>

        <button
          type="button"
          onClick={() => setDirectorTab('configuracoes')}
          className={`inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
            directorTab === 'configuracoes'
              ? 'bg-burgundy-900 text-white shadow-xs'
              : 'text-stone-700 hover:text-stone-900'
          }`}
        >
          <Settings className="w-4 h-4" />
          <span>4. Horários e Prazos da Escola</span>
        </button>

        <button
          type="button"
          onClick={() => setDirectorTab('seguranca')}
          className={`inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
            directorTab === 'seguranca'
              ? 'bg-burgundy-900 text-white shadow-xs'
              : 'text-stone-700 hover:text-stone-900'
          }`}
        >
          <KeyRound className="w-4 h-4 text-amber-500" />
          <span>5. Trocar Senha do Diretor</span>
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
      {/* 1. GERENCIAMENTO DE MATRÍCULAS E DOCUMENTOS                         */}
      {/* =================================================================== */}
      {directorTab === 'matriculas' && (
        <div className="space-y-6">
          <div className="bg-white border border-stone-200 rounded-2xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-lg font-display font-bold text-stone-900">
                  Avaliação de Solicitações de Matrícula
                </h2>
                <p className="text-xs text-stone-500">
                  Clique em um aluno na lista à esquerda para ver seus documentos e aprovar a matrícula ou pedir correção.
                </p>
              </div>
              <button
                type="button"
                onClick={handleExportEnrollmentsCsv}
                className="inline-flex items-center gap-2 px-4 py-2 bg-burgundy-950 text-white text-xs font-semibold rounded-lg hover:bg-burgundy-900 cursor-pointer"
              >
                <FileSpreadsheet className="w-4 h-4" />
                <span>Baixar Planilha Excel / CSV ({filteredEnrollments.length})</span>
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
                  placeholder="Buscar por nome do aluno, responsável, CPF ou protocolo..."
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

          {/* Master-Detail Layout */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-5 bg-white border border-stone-200 rounded-2xl p-4 space-y-2.5 max-h-[650px] overflow-y-auto">
              <div className="text-xs font-bold text-stone-700 px-2 flex items-center justify-between">
                <span>Clique em uma solicitação para analisar</span>
                <span className="font-mono text-stone-500">{filteredEnrollments.length}</span>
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
                        ? 'bg-burgundy-50/80 border-burgundy-900 shadow-2xs'
                        : 'bg-[#faf8f6] border-stone-200 hover:bg-stone-100'
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs font-mono text-stone-500">
                      <strong className="text-stone-900">{enr.protocol}</strong>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          enr.status === 'Aprovada' || enr.status === 'Concluída'
                            ? 'bg-emerald-100 text-emerald-900'
                            : enr.status === 'Correção necessária'
                              ? 'bg-amber-100 text-amber-900'
                              : 'bg-burgundy-100 text-burgundy-900'
                        }`}
                      >
                        {enr.status}
                      </span>
                    </div>
                    <div className="text-sm font-bold text-stone-900">{enr.studentName}</div>
                    <div className="text-xs text-stone-600">
                      {enr.gradeName} ({enr.shift}) · Resp.: {enr.guardianName}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Selected Enrollment Detail */}
            <div className="lg:col-span-7 bg-white border border-stone-200 rounded-2xl p-6 space-y-6">
              {selectedEnrollment ? (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-4 border-b border-stone-100 pb-4">
                    <div>
                      <div className="text-xs font-mono text-stone-500">
                        Protocolo de Matrícula: <strong>{selectedEnrollment.protocol}</strong>
                      </div>
                      <h3 className="text-lg font-display font-bold text-stone-900 mt-0.5">
                        Aluno(a): {selectedEnrollment.studentName}
                      </h3>
                      <p className="text-xs text-stone-600">
                        Turma Pretendida: <strong>{selectedEnrollment.gradeName}</strong> · Turno:{' '}
                        <strong>{selectedEnrollment.shift}</strong>
                      </p>
                    </div>
                    <span className="px-3 py-1.5 bg-burgundy-100 text-burgundy-900 font-bold text-xs rounded-full">
                      Situação Atual: {selectedEnrollment.status}
                    </span>
                  </div>

                  {/* Quick 1-Click Decision Bar for the Director */}
                  <div className="p-4 bg-[#faf8f6] border border-stone-200 rounded-xl space-y-2.5">
                    <div className="text-xs font-bold text-stone-900">
                      Decisão Rápida do Diretor (1 clique):
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <button
                        type="button"
                        onClick={() => handleQuickEnrollmentDecision('Aprovada')}
                        className="py-2.5 px-3 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg text-xs font-bold cursor-pointer flex items-center justify-center gap-1.5 shadow-2xs"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        <span>Aprovar e Garantir Vaga</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleQuickEnrollmentDecision('Em análise')}
                        className="py-2.5 px-3 bg-burgundy-900 hover:bg-burgundy-800 text-white rounded-lg text-xs font-semibold cursor-pointer flex items-center justify-center gap-1.5"
                      >
                        <span>Marcar "Em Análise"</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setSecNextStatus('Correção necessária');
                          if (!secCorrectionNote.trim()) {
                            setSecCorrectionNote(
                              'Por favor, envie uma foto mais nítida do comprovante de residência.'
                            );
                          }
                        }}
                        className="py-2.5 px-3 bg-amber-100 hover:bg-amber-200 text-amber-950 border border-amber-300 rounded-lg text-xs font-semibold cursor-pointer flex items-center justify-center gap-1.5"
                      >
                        <AlertTriangle className="w-4 h-4 text-amber-800" />
                        <span>Pedir Correção aos Pais</span>
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                    <div className="p-4 bg-[#faf8f6] rounded-xl space-y-1.5 border border-stone-200">
                      <div className="font-bold text-stone-800">Ficha do Aluno</div>
                      <div>
                        Vínculo com o IEST:{' '}
                        <strong>{parseEnrollmentStudentOrigin(selectedEnrollment).label}</strong>
                      </div>
                      <div>
                        Data de Nascimento:{' '}
                        <strong>
                          {new Date(selectedEnrollment.studentBirthDate).toLocaleDateString('pt-BR')}
                        </strong>
                      </div>
                      <div>
                        CPF: <strong>{selectedEnrollment.studentCpf || 'Não informado'}</strong>
                      </div>
                      <div>
                        Saúde / Alergias:{' '}
                        <strong>
                          {selectedEnrollment.medicalNotes || 'Sem observações médicas'}
                        </strong>
                      </div>
                      <div>
                        Emergência:{' '}
                        <strong>{selectedEnrollment.emergencyContact || 'Não informado'}</strong>
                      </div>
                    </div>

                    <div className="p-4 bg-[#faf8f6] rounded-xl space-y-1.5 border border-stone-200">
                      <div className="font-bold text-stone-800">Dados da Família / Responsável</div>
                      <div>
                        Nome: <strong>{selectedEnrollment.guardianName}</strong>
                      </div>
                      <div>
                        CPF: <strong>{selectedEnrollment.guardianCpf}</strong>
                      </div>
                      <div>
                        WhatsApp / Telefone: <strong>{selectedEnrollment.guardianPhone}</strong>
                      </div>
                      <div>
                        E-mail: <strong>{selectedEnrollment.guardianEmail}</strong>
                      </div>
                    </div>
                  </div>

                  {/* Contrato 2027 & Evidências de Formalização Audit Card */}
                  <div className="p-4 bg-burgundy-50/70 border border-burgundy-200 rounded-xl space-y-2 text-xs">
                    <div className="flex items-center justify-between font-bold text-burgundy-950">
                      <span>Contrato Oficial 2027 &amp; Formalização Eletrônica</span>
                      <span className="text-emerald-800 bg-emerald-100 px-2 py-0.5 rounded text-[11px]">
                        {selectedEnrollment.contractStatus || 'Formalizado Eletronicamente'}
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-stone-700">
                      <div>Versão do Contrato: <strong>{selectedEnrollment.contractVersion || '2027-v1'}</strong></div>
                      <div>
                        Hash SHA-256:{' '}
                        <code className="font-mono text-[10px]">
                          {(selectedEnrollment.contractHash || 'a4e8d93f102c4b8').slice(0, 18)}...
                        </code>
                      </div>
                      <div>
                        Autorização de Imagem:{' '}
                        <strong className={selectedEnrollment.imageAuthorization === 'nao_autorizado' ? 'text-stone-700' : 'text-emerald-800'}>
                          {selectedEnrollment.imageAuthorization === 'nao_autorizado'
                            ? 'Não Autorizado'
                            : selectedEnrollment.imageAuthorization === 'pendente'
                              ? 'Pendente'
                              : 'Autorizado'}
                        </strong>
                      </div>
                      <div>Data de Aceite: <strong>{new Date(selectedEnrollment.createdAt).toLocaleString('pt-BR')}</strong></div>
                    </div>
                  </div>

                  {/* Documents Summary */}
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-xs font-bold text-stone-800">
                        Documentos Enviados pela Família (Bucket Privado)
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
                    {(() => {
                      const docs: UploadedDocumentItem[] = JSON.parse(
                        selectedEnrollment.documentsSummary || '[]'
                      );
                      return docs.length === 0 ? (
                        <div className="text-xs text-stone-600 italic">
                          {parseEnrollmentStudentOrigin(selectedEnrollment).isReturningStudent
                            ? 'Nenhum documento anexado (aluno antigo ou atual — conferência pela secretaria escolar).'
                            : 'Nenhum documento anexado.'}
                        </div>
                      ) : (
                        <div className="space-y-2">
                          {docs.map((d, idx) => {
                            const canDeleteDoc = canActorAccessDocument({
                              actorUid: firebaseUser?.id,
                              actorRole: activeRole,
                              enrollmentGuardianUid: selectedEnrollment.guardianUid,
                              action: 'delete',
                              enrollmentStatus: selectedEnrollment.status,
                            }).allowed;
                            const busy = docBusyKey === d.storagePath;
                            return (
                              <div
                                key={d.docId || idx}
                                className="p-3 bg-[#faf8f6] border border-stone-200 rounded-xl flex flex-wrap items-center justify-between gap-2 text-xs"
                              >
                                <div className="flex items-center gap-2.5">
                                  <FileText className="w-4 h-4 text-burgundy-900 shrink-0" />
                                  <div>
                                    <div className="font-semibold text-stone-900">{d.docType}</div>
                                    <div className="text-stone-500 text-[11px] font-mono">
                                      {d.fileName} ({d.fileSizeKb} KB)
                                      {d.sha256 ? ` · SHA256: ${d.sha256.slice(0, 10)}...` : ''}
                                    </div>
                                  </div>
                                </div>
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={async () => {
                                      setDocBusyKey(d.storagePath);
                                      const res = await getEnrollmentDocumentSignedUrl({
                                        enrollmentId: selectedEnrollment.enrollmentId,
                                        storagePath: d.storagePath,
                                        action: 'view',
                                        displayFileName: d.fileName,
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
                                        title: d.docType,
                                        fileName: d.fileName,
                                        mimeType: d.mimeType,
                                        signedUrl: res.signedUrl,
                                        expiresInSeconds: res.expiresInSeconds,
                                      });
                                    }}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 bg-white border border-stone-300 text-stone-800 font-semibold text-[11px] rounded-lg hover:bg-stone-100 cursor-pointer"
                                  >
                                    <Eye className="w-3 h-3" />
                                    <span>Visualizar</span>
                                  </button>
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={async () => {
                                      setDocBusyKey(d.storagePath);
                                      const res = await getEnrollmentDocumentSignedUrl({
                                        enrollmentId: selectedEnrollment.enrollmentId,
                                        storagePath: d.storagePath,
                                        action: 'download',
                                        displayFileName: d.fileName,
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
                                      a.download = d.fileName;
                                      a.rel = 'noopener noreferrer';
                                      a.click();
                                    }}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 bg-burgundy-900 text-white font-semibold text-[11px] rounded-lg hover:bg-burgundy-800 cursor-pointer"
                                  >
                                    <Download className="w-3 h-3" />
                                    <span>Baixar</span>
                                  </button>
                                  {canDeleteDoc && (
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={async () => {
                                        setDocBusyKey(d.storagePath);
                                        const res = await deleteEnrollmentDocument({
                                          enrollmentId: selectedEnrollment.enrollmentId,
                                          storagePath: d.storagePath,
                                        });
                                        setDocBusyKey(null);
                                        setFeedback({
                                          type: res.ok ? 'success' : 'error',
                                          text: res.message,
                                        });
                                      }}
                                      className="inline-flex items-center gap-1 px-2.5 py-1 bg-red-50 text-red-800 border border-red-200 font-semibold text-[11px] rounded-lg hover:bg-red-100 cursor-pointer"
                                    >
                                      <Trash2 className="w-3 h-3" />
                                      <span>Excluir</span>
                                    </button>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      );
                    })()}
                  </div>

                  {/* Secretariat Decision Form with Custom Notes */}
                  <form
                    onSubmit={handleSecretariaDecision}
                    className="p-5 bg-[#f4eeea] border border-stone-300 rounded-xl space-y-3.5 text-xs"
                  >
                    <div className="font-bold text-stone-900 text-sm">
                      Parecer Detalhado e Mensagem para a Família
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block font-semibold text-stone-700 mb-1">
                          Mudar Situação da Matrícula para *
                        </label>
                        <select
                          value={secNextStatus}
                          onChange={(e) => setSecNextStatus(e.target.value as EnrollmentStatus)}
                          className="w-full px-3 py-2 border border-stone-300 rounded-lg bg-white text-xs font-semibold"
                        >
                          <option value="Recebida">Recebida</option>
                          <option value="Em análise">Em análise</option>
                          <option value="Correção necessária">
                            Correção necessária (pede novo documento)
                          </option>
                          <option value="Aprovada">Aprovada (Garante a Vaga na Turma)</option>
                          <option value="Reprovada">Reprovada (Libera a Vaga)</option>
                          <option value="Concluída">Concluída</option>
                        </select>
                      </div>

                      <div>
                        <label className="block font-semibold text-stone-700 mb-1">
                          Mensagem para os Pais (aparece na Área da Família)
                        </label>
                        <input
                          type="text"
                          value={secCorrectionNote}
                          onChange={(e) => setSecCorrectionNote(e.target.value)}
                          placeholder="Ex.: Anexar comprovante de residência atualizado."
                          className="w-full px-3 py-2 border border-stone-300 rounded-lg bg-white text-xs"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block font-semibold text-stone-700 mb-1">
                        Anotação Interna da Direção (visível apenas para a escola)
                      </label>
                      <textarea
                        rows={2}
                        value={secInternalNote}
                        onChange={(e) => setSecInternalNote(e.target.value)}
                        className="w-full px-3 py-2 border border-stone-300 rounded-lg bg-white text-xs"
                      />
                    </div>

                    <button
                      type="submit"
                      className="px-5 py-2.5 bg-burgundy-900 text-white font-semibold rounded-lg hover:bg-burgundy-800 transition-colors cursor-pointer"
                    >
                      Salvar Parecer e Notificar Família
                    </button>
                  </form>

                  {/* Audit Trail of Enrollment */}
                  {(() => {
                    const history: EnrollmentHistoryEntry[] = JSON.parse(
                      selectedEnrollment.historySummary || '[]'
                    );
                    if (history.length === 0) return null;
                    return (
                      <div className="space-y-2 pt-2 border-t border-stone-100">
                        <div className="text-xs font-bold text-stone-700">
                          Histórico de Movimentações desta Matrícula
                        </div>
                        <div className="space-y-1.5">
                          {history.map((h, i) => (
                            <div
                              key={i}
                              className="text-[11px] text-stone-600 bg-[#faf8f6] px-3 py-2 rounded-lg border border-stone-200 flex flex-wrap items-center justify-between gap-2"
                            >
                              <span>
                                <strong>{h.actorName}</strong> alterou de{' '}
                                <span className="font-mono">{h.fromStatus}</span> para{' '}
                                <strong className="text-burgundy-900">{h.toStatus}</strong> —{' '}
                                {h.note}
                              </span>
                              <span className="font-mono text-stone-400">
                                {new Date(h.timestamp).toLocaleDateString('pt-BR')}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })()}

                  {/* Document Storage Audit Logs */}
                  {(() => {
                    const docLogs = documentAuditLogs.filter(
                      (l) => l.enrollmentId === selectedEnrollment.enrollmentId
                    );
                    if (docLogs.length === 0) return null;
                    return (
                      <div className="space-y-2 pt-2 border-t border-stone-100">
                        <div className="text-xs font-bold text-stone-700 inline-flex items-center gap-1.5">
                          <Shield className="w-3.5 h-3.5 text-burgundy-900" />
                          <span>Registro de Auditoria de Documentos ({docLogs.length})</span>
                        </div>
                        <div className="space-y-1.5 max-h-40 overflow-y-auto">
                          {docLogs.map((log) => (
                            <div
                              key={log.id}
                              className="text-[11px] text-stone-600 bg-[#faf8f6] px-3 py-1.5 rounded-lg border border-stone-200 flex flex-wrap items-center justify-between gap-2"
                            >
                              <span>
                                <strong className="font-mono uppercase text-stone-800">
                                  {log.action}
                                </strong>{' '}
                                ({log.status}) · {log.actorRole} — {log.details || log.storagePath}
                              </span>
                              <span className="font-mono text-stone-400">
                                {new Date(log.createdAt).toLocaleString('pt-BR')}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })()}
                </>
              ) : (
                <div className="py-12 text-center text-xs text-stone-500">
                  Selecione uma solicitação na lista à esquerda para revisar.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* 2. CONTROLE DE VAGAS POR SÉRIE E TURMA                              */}
      {/* =================================================================== */}
      {directorTab === 'vagas' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <section className="lg:col-span-5 bg-white border border-stone-200 rounded-2xl p-6 space-y-4">
            <div>
              <h2 className="text-base font-display font-bold text-stone-900">
                Abrir Nova Série ou Turma
              </h2>
              <p className="text-xs text-stone-500">
                Cadastre uma nova turma e informe quantas vagas estarão disponíveis para matrícula.
              </p>
            </div>

            <form onSubmit={handleCreateGrade} className="space-y-3.5 text-xs">
              <div>
                <label className="block font-semibold text-stone-700 mb-1">Nome da Série / Turma *</label>
                <input
                  type="text"
                  required
                  value={newGradeName}
                  onChange={(e) => setNewGradeName(e.target.value)}
                  placeholder="Ex.: 2º Ano — Ensino Fundamental I"
                  className="w-full px-3 py-2 border border-stone-300 rounded-lg text-xs"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-stone-700 mb-1">Etapa de Ensino</label>
                  <select
                    value={newGradeSegment}
                    onChange={(e) => setNewGradeSegment(e.target.value)}
                    className="w-full px-3 py-2 border border-stone-300 rounded-lg bg-white text-xs"
                  >
                    <option value="Educação Infantil">Educação Infantil</option>
                    <option value="Fundamental I">Fundamental I</option>
                    <option value="Fundamental II">Fundamental II</option>
                    <option value="Ensino Médio">Ensino Médio</option>
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-stone-700 mb-1">Turno</label>
                  <select
                    value={newGradeShift}
                    onChange={(e) => setNewGradeShift(e.target.value as ShiftType)}
                    className="w-full px-3 py-2 border border-stone-300 rounded-lg bg-white text-xs"
                  >
                    <option value="Manhã">Manhã</option>
                    <option value="Tarde">Tarde</option>
                    <option value="Integral">Integral</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-stone-700 mb-1">Total de Vagas da Turma *</label>
                <input
                  type="number"
                  min="1"
                  required
                  value={newGradeVacancies}
                  onChange={(e) => setNewGradeVacancies(e.target.value)}
                  className="w-full px-3 py-2 border border-stone-300 rounded-lg text-xs font-mono"
                />
              </div>

              <button
                type="submit"
                className="w-full py-2.5 bg-burgundy-900 text-white font-semibold rounded-lg hover:bg-burgundy-800 transition-colors cursor-pointer"
              >
                Criar Nova Turma
              </button>
            </form>
          </section>

          <section className="lg:col-span-7 bg-white border border-stone-200 rounded-2xl p-6 space-y-4">
            <div>
              <h2 className="text-base font-display font-bold text-stone-900">
                Quadro de Vagas por Turma (Ajuste Rápido)
              </h2>
              <p className="text-xs text-stone-500">
                Você pode aumentar ou diminuir o limite total de vagas com os botões <strong>-1</strong> e <strong>+1</strong> ou pausar novas inscrições.
              </p>
            </div>

            <div className="space-y-3">
              {grades.length === 0 ? (
                <div className="py-8 text-center text-xs text-stone-500">
                  Nenhuma turma cadastrada ainda. Use o formulário ao lado para abrir a primeira turma.
                </div>
              ) : (
                grades.map((g) => {
                  const available = Math.max(0, g.totalVacancies - g.occupiedVacancies);
                  return (
                    <div
                      key={g.gradeId}
                    className="p-4 bg-[#faf8f6] border border-stone-200 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-stone-900 text-sm">{g.name}</span>
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-stone-200 text-stone-700">
                          {g.shift}
                        </span>
                      </div>
                      <div className="text-stone-500">{g.segment}</div>
                      <div className="font-mono text-xs pt-1 flex flex-wrap items-center gap-2">
                        <span className="bg-white border border-stone-200 px-2 py-0.5 rounded">
                          Total: <strong>{g.totalVacancies}</strong>
                        </span>
                        <span className="bg-white border border-stone-200 px-2 py-0.5 rounded">
                          Matriculados: <strong>{g.occupiedVacancies}</strong>
                        </span>
                        <span className="bg-emerald-50 border border-emerald-200 text-emerald-800 px-2 py-0.5 rounded font-bold">
                          Vagas Livres: {available}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={g.totalVacancies <= g.occupiedVacancies}
                        onClick={async () => {
                          const res = await updateGradeConfig(g.gradeId, {
                            totalVacancies: Math.max(g.occupiedVacancies, g.totalVacancies - 1),
                          });
                          setFeedback({ type: res.ok ? 'success' : 'error', text: res.message });
                        }}
                        className="px-2.5 py-1.5 bg-white border border-stone-300 text-stone-700 rounded-lg hover:bg-stone-100 disabled:opacity-40 font-bold cursor-pointer"
                        title="Reduzir 1 vaga total"
                      >
                        -1 vaga
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          const res = await updateGradeConfig(g.gradeId, {
                            totalVacancies: g.totalVacancies + 1,
                          });
                          setFeedback({ type: res.ok ? 'success' : 'error', text: res.message });
                        }}
                        className="px-2.5 py-1.5 bg-white border border-stone-300 text-stone-700 rounded-lg hover:bg-stone-100 font-bold cursor-pointer"
                        title="Adicionar +1 vaga total"
                      >
                        +1 vaga
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          const res = await updateGradeConfig(g.gradeId, {
                            enrollmentPeriodOpen: !g.enrollmentPeriodOpen,
                          });
                          setFeedback({ type: res.ok ? 'success' : 'error', text: res.message });
                        }}
                        className={`px-3 py-1.5 rounded-lg font-semibold cursor-pointer ${
                          g.enrollmentPeriodOpen
                            ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                            : 'bg-stone-200 text-stone-700'
                        }`}
                      >
                        {g.enrollmentPeriodOpen ? 'Matrículas Abertas' : 'Matrículas Pausadas'}
                      </button>
                    </div>
                  </div>
                  );
                })
              )}
            </div>
          </section>
        </div>
      )}

      {/* =================================================================== */}
      {/* 3. RELATÓRIOS FINANCEIROS E VENDAS DA CANTINA                       */}
      {/* =================================================================== */}
      {directorTab === 'financeiro' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-white border border-stone-200 rounded-xl p-5 space-y-1">
              <div className="text-xs text-stone-500 font-medium">Pagamentos Confirmados</div>
              <div className="text-2xl font-bold font-mono text-emerald-700">
                {formatBRL(paidRevenue)}
              </div>
              <div className="text-xs text-stone-500">
                Valores já recebidos via Pix ou Cartão
              </div>
            </div>

            <div className="bg-white border border-stone-200 rounded-xl p-5 space-y-1">
              <div className="text-xs text-stone-500 font-medium">Aguardando Pagamento</div>
              <div className="text-2xl font-bold font-mono text-amber-700">
                {formatBRL(pendingRevenue)}
              </div>
              <div className="text-xs text-stone-500">
                Pedidos reservados nos últimos 15 minutos
              </div>
            </div>

            <div className="bg-white border border-stone-200 rounded-xl p-5 space-y-1">
              <div className="text-xs text-stone-500 font-medium">Cancelados ou Expirados</div>
              <div className="text-2xl font-bold font-mono text-stone-600">
                {formatBRL(cancelledRevenue)}
              </div>
              <div className="text-xs text-stone-500">
                Lanches devolvidos automaticamente ao estoque
              </div>
            </div>
          </div>

          <div className="bg-white border border-stone-200 rounded-2xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-base font-display font-bold text-stone-900">
                  Relatório de Pedidos da Cantina Escolar
                </h2>
                <p className="text-xs text-stone-500">
                  Histórico completo de compras por aluno, responsável e forma de pagamento.
                </p>
              </div>

              <button
                type="button"
                onClick={handleExportFinancialCsv}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-burgundy-950 text-white text-xs font-semibold rounded-lg hover:bg-burgundy-900 cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>Baixar Relatório Financeiro (CSV)</span>
              </button>
            </div>

            {orders.length === 0 ? (
              <div className="py-10 text-center text-xs text-stone-500">
                Nenhum pedido registrado na cantina até o momento.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-[#faf8f6] text-stone-600 border-b border-stone-200">
                    <tr>
                      <th className="py-2.5 px-3">Nº do Pedido</th>
                      <th className="py-2.5 px-3">Aluno(a)</th>
                      <th className="py-2.5 px-3">Responsável</th>
                      <th className="py-2.5 px-3">Forma de Pagamento</th>
                      <th className="py-2.5 px-3">Situação do Pagamento</th>
                      <th className="py-2.5 px-3">Valor Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {orders.map((o) => (
                      <tr key={o.orderId} className="hover:bg-stone-50">
                        <td className="py-2.5 px-3 font-mono font-bold text-stone-900">
                          {o.orderNumber}
                        </td>
                        <td className="py-2.5 px-3">{o.studentName}</td>
                        <td className="py-2.5 px-3 text-stone-600">{o.guardianName}</td>
                        <td className="py-2.5 px-3">
                          {getFriendlyPaymentMethodLabel(o.paymentMethod)}
                        </td>
                        <td className="py-2.5 px-3">
                          <span
                            className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                              o.paymentStatus === 'confirmado'
                                ? 'bg-emerald-50 text-emerald-800'
                                : 'bg-amber-50 text-amber-800'
                            }`}
                          >
                            {getFriendlyPaymentStatusLabel(o.paymentStatus)}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 font-mono font-bold text-burgundy-900">
                          {formatBRL(o.totalAmount)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* 4. CONFIGURAÇÕES OPERACIONAIS & PERFIS DE ACESSO                    */}
      {/* =================================================================== */}
      {directorTab === 'configuracoes' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const res = await updateOperationalConfig(cfgDraft);
              setFeedback({ type: res.ok ? 'success' : 'error', text: res.message });
            }}
            className="lg:col-span-6 bg-white border border-stone-200 rounded-2xl p-6 space-y-4"
          >
            <div>
              <h2 className="text-base font-display font-bold text-stone-900">
                Prazos de Matrícula, Horários e Privacidade (LGPD)
              </h2>
              <p className="text-xs text-stone-500">
                Edite os parâmetros abaixo e clique em Salvar para gravar diretamente no Supabase.
              </p>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-stone-700 mb-1">
                  Período Oficial de Matrículas Abertas
                </label>
                <input
                  type="text"
                  value={cfgDraft.enrollmentPeriodLabel}
                  onChange={(e) =>
                    setCfgDraft((prev) => ({ ...prev, enrollmentPeriodLabel: e.target.value }))
                  }
                  className="w-full px-3 py-2 border border-stone-300 rounded-lg"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-stone-700 mb-1">
                    Horário de Pedidos — Manhã
                  </label>
                  <input
                    type="text"
                    value={cfgDraft.morningOrderWindow}
                    onChange={(e) =>
                      setCfgDraft((prev) => ({ ...prev, morningOrderWindow: e.target.value }))
                    }
                    className="w-full px-3 py-2 border border-stone-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-stone-700 mb-1">
                    Horário de Pedidos — Tarde
                  </label>
                  <input
                    type="text"
                    value={cfgDraft.afternoonOrderWindow}
                    onChange={(e) =>
                      setCfgDraft((prev) => ({ ...prev, afternoonOrderWindow: e.target.value }))
                    }
                    className="w-full px-3 py-2 border border-stone-300 rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-stone-700 mb-1">
                  Contato do Encarregado de Privacidade (LGPD / DPO)
                </label>
                <input
                  type="text"
                  value={cfgDraft.lgpdDpoContact}
                  onChange={(e) =>
                    setCfgDraft((prev) => ({ ...prev, lgpdDpoContact: e.target.value }))
                  }
                  placeholder="Ex.: privacidade@iest.edu.br"
                  className="w-full px-3 py-2 border border-stone-300 rounded-lg"
                />
              </div>

              <div className="pt-2">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={cfgDraft.allowAuthorizedInPersonPayment}
                    onChange={(e) =>
                      setCfgDraft((prev) => ({
                        ...prev,
                        allowAuthorizedInPersonPayment: e.target.checked,
                      }))
                    }
                    className="w-4 h-4 rounded border-stone-300 text-burgundy-900"
                  />
                  <span className="font-medium text-stone-800">
                    Permitir pagamento no caixa presencial da cantina (além de Pix e Cartão)
                  </span>
                </label>
              </div>
            </div>

            <button
              type="submit"
              className="w-full py-2.5 bg-burgundy-900 text-white text-xs font-semibold rounded-lg hover:bg-burgundy-800 transition-colors cursor-pointer"
            >
              Salvar Configurações no Supabase
            </button>
          </form>

          <section className="lg:col-span-6 bg-white border border-stone-200 rounded-2xl p-6 space-y-4">
            <div>
              <h2 className="text-base font-display font-bold text-stone-900">
                Pessoas e Perfis Cadastrados (RBAC Supabase)
              </h2>
              <p className="text-xs text-stone-500">
                Gerencie os perfis de acesso dos profissionais da escola e responsáveis salvos no Supabase.
              </p>
            </div>

            <div className="space-y-2.5 max-h-80 overflow-y-auto text-xs">
              {usersList.length === 0 ? (
                <div className="py-6 text-center text-stone-500">
                  Nenhum usuário sincronizado no Supabase até o momento.
                </div>
              ) : (
                usersList.map((u) => (
                  <div
                    key={u.uid}
                    className="p-3 bg-[#faf8f6] border border-stone-200 rounded-xl flex flex-wrap items-center justify-between gap-2"
                  >
                    <div>
                      <div className="font-bold text-stone-900">{u.name || 'Usuário sem nome'}</div>
                      <div className="text-stone-500 text-[11px]">{u.email}</div>
                    </div>
                    <select
                      aria-label={`Perfil de acesso de ${u.name || u.email}`}
                      value={u.role}
                      onChange={async (e) => {
                        const res = await updateUserRoleByAdmin(u.uid, e.target.value as UserRole);
                        setFeedback({ type: res.ok ? 'success' : 'error', text: res.message });
                      }}
                      className="px-2.5 py-1.5 border border-stone-300 rounded-lg bg-white text-xs font-semibold text-stone-800"
                    >
                      <option value="responsavel">Família / Responsável</option>
                      <option value="secretaria">Secretaria Escolar</option>
                      <option value="cozinheira">Equipe da Cozinha</option>
                      <option value="direcao">Diretor / Administração</option>
                    </select>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>
      )}

      {/* =================================================================== */}
      {/* 5. ALTERAR SENHA DO DIRETOR                                         */}
      {/* =================================================================== */}
      {directorTab === 'seguranca' && (
        <div className="max-w-xl mx-auto bg-white border border-stone-200 rounded-2xl p-6 space-y-4">
          <div className="flex items-center gap-3 border-b border-stone-100 pb-4">
            <div className="w-10 h-10 rounded-xl bg-burgundy-100 text-burgundy-900 flex items-center justify-center shrink-0">
              <KeyRound className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-display font-bold text-stone-900">
                Senha de Acesso do Diretor
              </h2>
              <p className="text-xs text-stone-500">
                Altere a senha exclusiva usada pelo Diretor para acessar este painel de matrículas e gestão.
              </p>
            </div>
          </div>

          <form onSubmit={handleChangePassword} className="space-y-3.5 text-xs">
            <div>
              <label className="block font-semibold text-stone-700 mb-1">
                Senha Atual do Diretor *
              </label>
              <input
                type="password"
                required
                value={currentPwdInput}
                onChange={(e) => setCurrentPwdInput(e.target.value)}
                placeholder="Digite a senha atual do diretor"
                className="w-full px-3 py-2 border border-stone-300 rounded-lg text-xs"
              />
            </div>

            <div>
              <label className="block font-semibold text-stone-700 mb-1">
                Nova Senha do Diretor *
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
              Salvar Nova Senha do Diretor
            </button>
          </form>
        </div>
      )}

      <SupabaseAuthModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        subtitle="Conecte sua conta da Direção ou Secretaria (E-mail/Senha ou Google) para acessar documentos e aprovações."
      />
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
