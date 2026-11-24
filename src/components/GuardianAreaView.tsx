import React, { useState } from 'react';
import {
  User,
  Users,
  FileText,
  ShoppingBag,
  Bell,
  ShieldCheck,
  CheckCircle2,
  QrCode,
  Plus,
  Download,
  LogIn,
  LogOut,
  Utensils,
  ArrowRight,
  AlertCircle,
} from 'lucide-react';
import { useIestStore } from '../context/IestStoreContext';
import {
  formatBRL,
  ShiftType,
  formatCpfMask,
  formatPhoneMask,
  getFriendlyPaymentStatusLabel,
  getFriendlyPrepStatusLabel,
  getFriendlyPaymentMethodLabel,
} from '../utils/iestRules';
import { OrderLineItem, UploadedDocumentItem } from '../types/iest';

interface GuardianAreaViewProps {
  onNavigate?: (
    tab: 'inicio' | 'matriculas' | 'cantina' | 'responsavel' | 'diretor' | 'cozinha'
  ) => void;
}

export const GuardianAreaView: React.FC<GuardianAreaViewProps> = ({ onNavigate }) => {
  const {
    firebaseUser,
    currentUser,
    loginWithGoogle,
    logoutUser,
    updateGuardianProfile,
    students,
    enrollments,
    orders,
    notifications,
    grades,
    addLinkedStudent,
    resubmitEnrollmentCorrection,
    confirmOrderPaymentWebhook,
    cancelOrExpireOrder,
    markNotificationRead,
    operationalConfig,
  } = useIestStore();

  const [subTab, setSubTab] = useState<
    'alunos' | 'matriculas' | 'pedidos' | 'notificacoes' | 'conta'
  >('alunos');

  const [feedback, setFeedback] = useState<string | null>(null);

  // Add Student Form
  const [stuName, setStuName] = useState('');
  const [stuBirth, setStuBirth] = useState('2015-08-14');
  const [stuCpf, setStuCpf] = useState('');
  const [stuClass, setStuClass] = useState('5º Ano A — Fundamental I');
  const [stuShift, setStuShift] = useState<ShiftType>('Manhã');
  const [stuAllergies, setStuAllergies] = useState('');

  // Account Profile Form
  const [profileName, setProfileName] = useState(currentUser.name);
  const [profileCpf, setProfileCpf] = useState(currentUser.cpf || '');
  const [profilePhone, setProfilePhone] = useState(currentUser.phone || '');

  // Correction Resubmit Form
  const [correctionText, setCorrectionText] = useState<Record<string, string>>({});
  const [correctionFile, setCorrectionFile] = useState<Record<string, string>>({});

  const unreadCount = notifications.filter((n) => !n.read).length;
  const enrollmentsNeedingCorrection = enrollments.filter(
    (e) => e.status === 'Correção necessária'
  ).length;

  const handleCreateStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (stuName.trim().length < 3) {
      setFeedback('Por favor, informe o nome completo do seu filho(a).');
      return;
    }
    const created = await addLinkedStudent({
      fullName: stuName,
      birthDate: stuBirth,
      cpf: stuCpf,
      gradeId: grades[0]?.gradeId || 'grade-ef1-1ano-manha',
      className: stuClass,
      shift: stuShift,
      allergies: stuAllergies,
    });
    setStuName('');
    setStuCpf('');
    setStuAllergies('');
    setFeedback(`Filho(a) ${created.fullName} cadastrado(a) com sucesso na sua conta!`);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    await updateGuardianProfile({
      name: profileName,
      cpf: profileCpf,
      phone: profilePhone,
    });
    setFeedback('Seus dados de contato foram atualizados com sucesso!');
  };

  const handleExportLgpdData = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      legalBasis: 'Art. 18 e Art. 14 da LGPD (Lei nº 13.709/2018)',
      guardianProfile: currentUser,
      linkedStudents: students,
      enrollmentRequests: enrollments,
      canteenOrders: orders,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `dados_familia_iest_${currentUser.uid}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setFeedback('Cópia completa dos dados da sua família baixada com sucesso.');
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      {/* Header & Auth Card */}
      <div className="bg-white border border-stone-200 rounded-2xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div className="space-y-1">
          <div className="text-xs font-semibold text-burgundy-900">
            Área Exclusiva dos Pais e Responsáveis
          </div>
          <h1 className="text-2xl font-display font-bold text-stone-900">
            Olá, {currentUser.name}
          </h1>
          <p className="text-xs text-stone-600">
            Aqui você acompanha os lanches da cantina, seus filhos cadastrados e a situação das
            matrículas.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          {firebaseUser ? (
            <button
              type="button"
              onClick={logoutUser}
              className="inline-flex items-center gap-2 px-4 py-2.5 bg-stone-100 text-stone-800 text-xs font-semibold rounded-xl hover:bg-stone-200 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sair da Conta Google</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() =>
                loginWithGoogle().catch(() =>
                  setFeedback(
                    'A janela de login do Google foi fechada. Você continua conectado normalmente no perfil da família.'
                  )
                )
              }
              className="inline-flex items-center gap-2 px-4 py-2.5 bg-burgundy-900 text-white text-xs font-semibold rounded-xl hover:bg-burgundy-800 cursor-pointer"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>Vincular Conta Google</span>
            </button>
          )}
        </div>
      </div>

      {/* Quick Family Overview Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <button
          type="button"
          onClick={() => setSubTab('alunos')}
          className={`text-left p-4 rounded-xl border transition-colors cursor-pointer ${
            subTab === 'alunos'
              ? 'bg-burgundy-50/70 border-burgundy-900'
              : 'bg-white border-stone-200 hover:border-stone-300'
          }`}
        >
          <div className="text-xs text-stone-500 font-medium">Meus Filhos Cadastrados</div>
          <div className="text-xl font-display font-bold text-stone-900 mt-1">
            {students.length} {students.length === 1 ? 'aluno' : 'alunos'}
          </div>
          <div className="text-[11px] text-burgundy-900 font-semibold mt-1">
            Ver fichas e restrições alimentares →
          </div>
        </button>

        <button
          type="button"
          onClick={() => setSubTab('matriculas')}
          className={`text-left p-4 rounded-xl border transition-colors cursor-pointer ${
            subTab === 'matriculas'
              ? 'bg-burgundy-50/70 border-burgundy-900'
              : 'bg-white border-stone-200 hover:border-stone-300'
          }`}
        >
          <div className="text-xs text-stone-500 font-medium">Solicitações de Matrícula</div>
          <div className="text-xl font-display font-bold text-stone-900 mt-1">
            {enrollments.length} {enrollments.length === 1 ? 'solicitação' : 'solicitações'}
          </div>
          <div className="text-[11px] font-semibold mt-1">
            {enrollmentsNeedingCorrection > 0 ? (
              <span className="text-amber-800">
                ⚠ {enrollmentsNeedingCorrection} aguardando correção →
              </span>
            ) : (
              <span className="text-emerald-700">Consultar situação da matrícula →</span>
            )}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setSubTab('pedidos')}
          className={`text-left p-4 rounded-xl border transition-colors cursor-pointer ${
            subTab === 'pedidos'
              ? 'bg-burgundy-50/70 border-burgundy-900'
              : 'bg-white border-stone-200 hover:border-stone-300'
          }`}
        >
          <div className="text-xs text-stone-500 font-medium">Lanches Encomendados na Cantina</div>
          <div className="text-xl font-display font-bold text-stone-900 mt-1">
            {orders.length} {orders.length === 1 ? 'pedido' : 'pedidos'}
          </div>
          <div className="text-[11px] text-emerald-700 font-semibold mt-1">
            Acompanhar preparo e retirada →
          </div>
        </button>
      </div>

      {feedback && (
        <div
          role="alert"
          className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-950 font-medium flex items-center justify-between"
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>{feedback}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="underline cursor-pointer"
          >
            Fechar
          </button>
        </div>
      )}

      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap items-center gap-1.5 p-1.5 bg-[#f4eeea] rounded-xl w-fit">
        {[
          { id: 'alunos', label: `Meus Filhos (${students.length})`, icon: Users },
          { id: 'matriculas', label: `Minhas Matrículas (${enrollments.length})`, icon: FileText },
          { id: 'pedidos', label: `Pedidos da Cantina (${orders.length})`, icon: ShoppingBag },
          {
            id: 'notificacoes',
            label: unreadCount > 0 ? `Avisos (${unreadCount} novos)` : 'Avisos da Escola',
            icon: Bell,
          },
          { id: 'conta', label: 'Meus Dados & Privacidade', icon: User },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = subTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id as any)}
              className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                active
                  ? 'bg-burgundy-900 text-white shadow-xs'
                  : 'text-stone-700 hover:text-stone-900'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Tab 1: Linked Students */}
      {subTab === 'alunos' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-7 space-y-4">
            <div>
              <h2 className="text-lg font-display font-bold text-stone-900">
                Filhos Vinculados à Sua Conta
              </h2>
              <p className="text-xs text-stone-600">
                As informações de alergia ou restrição alimentar aparecem em destaque para as
                cozinheiras em todos os pedidos da cantina.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {students.map((stu) => (
                <div
                  key={stu.studentId}
                  className="bg-white border border-stone-200 rounded-2xl p-5 flex flex-col justify-between space-y-4"
                >
                  <div className="space-y-2">
                    <div className="text-xs text-stone-500">
                      Turma: <strong className="text-stone-800">{stu.className}</strong> · Turno:{' '}
                      <strong className="text-stone-800">{stu.shift}</strong>
                    </div>
                    <h3 className="text-base font-display font-bold text-stone-900">
                      {stu.fullName}
                    </h3>
                    <div className="text-xs text-stone-600 font-mono">
                      Nascimento:{' '}
                      {stu.birthDate
                        ? stu.birthDate.split('-').reverse().join('/')
                        : 'Não informado'}
                    </div>
                    <div className="p-2.5 bg-[#faf8f6] border border-stone-200 rounded-xl text-xs text-stone-700">
                      <strong className="block text-stone-900 mb-0.5">
                        Cuidados Alimentares / Alergias:
                      </strong>
                      {stu.allergies || 'Nenhuma restrição alimentar informada.'}
                    </div>
                  </div>

                  {onNavigate && (
                    <button
                      type="button"
                      onClick={() => onNavigate('cantina')}
                      className="w-full py-2 px-3 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border border-emerald-200 rounded-xl text-xs font-semibold transition-colors cursor-pointer flex items-center justify-center gap-1.5"
                    >
                      <Utensils className="w-3.5 h-3.5 text-emerald-700" />
                      <span>Pedir Lanche para {stu.fullName.split(' ')[0]}</span>
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>

          <form
            onSubmit={handleCreateStudent}
            className="lg:col-span-5 bg-white border border-stone-200 rounded-2xl p-6 space-y-4"
          >
            <div className="flex items-center gap-2 text-base font-display font-bold text-stone-900">
              <Plus className="w-4 h-4 text-burgundy-900" />
              <span>Cadastrar Outro Filho(a)</span>
            </div>
            <p className="text-xs text-stone-600">
              Tem mais de um filho na escola? Cadastre-o aqui para poder escolher o nome dele na
              hora de comprar o lanche.
            </p>

            <div>
              <label
                htmlFor="guardian-stu-name"
                className="block text-xs font-semibold text-stone-700 mb-1"
              >
                Nome Completo do Filho(a) *
              </label>
              <input
                id="guardian-stu-name"
                type="text"
                required
                value={stuName}
                onChange={(e) => setStuName(e.target.value)}
                placeholder="Ex.: Sofia Costa Almeida"
                className="w-full px-3.5 py-2 text-xs border border-stone-300 rounded-xl"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="guardian-stu-birth"
                  className="block text-xs font-semibold text-stone-700 mb-1"
                >
                  Data de Nascimento
                </label>
                <input
                  id="guardian-stu-birth"
                  type="date"
                  value={stuBirth}
                  onChange={(e) => setStuBirth(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-stone-300 rounded-xl font-mono"
                />
              </div>
              <div>
                <label
                  htmlFor="guardian-stu-shift"
                  className="block text-xs font-semibold text-stone-700 mb-1"
                >
                  Turno em que Estuda
                </label>
                <select
                  id="guardian-stu-shift"
                  value={stuShift}
                  onChange={(e) => setStuShift(e.target.value as ShiftType)}
                  className="w-full px-3 py-2 text-xs border border-stone-300 rounded-xl bg-white"
                >
                  <option value="Manhã">Manhã</option>
                  <option value="Tarde">Tarde</option>
                  <option value="Integral">Integral</option>
                </select>
              </div>
            </div>

            <div>
              <label
                htmlFor="guardian-stu-class"
                className="block text-xs font-semibold text-stone-700 mb-1"
              >
                Série / Turma Atual
              </label>
              <input
                id="guardian-stu-class"
                type="text"
                value={stuClass}
                onChange={(e) => setStuClass(e.target.value)}
                placeholder="Ex.: 5º Ano A — Fundamental I"
                className="w-full px-3.5 py-2 text-xs border border-stone-300 rounded-xl"
              />
            </div>

            <div>
              <label
                htmlFor="guardian-stu-allergies"
                className="block text-xs font-semibold text-stone-700 mb-1"
              >
                Possui alguma alergia ou restrição alimentar? (Opcional)
              </label>
              <input
                id="guardian-stu-allergies"
                type="text"
                value={stuAllergies}
                onChange={(e) => setStuAllergies(e.target.value)}
                placeholder="Ex.: Alergia a amendoim / Intolerância a lactose"
                className="w-full px-3.5 py-2 text-xs border border-stone-300 rounded-xl"
              />
            </div>

            <button
              type="submit"
              className="w-full py-2.5 bg-burgundy-900 text-white text-xs font-semibold rounded-xl hover:bg-burgundy-800 cursor-pointer"
            >
              Salvar Filho(a) na Minha Conta
            </button>
          </form>
        </div>
      )}

      {/* Tab 2: Enrollments Tracking */}
      {subTab === 'matriculas' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-lg font-display font-bold text-stone-900">
                Acompanhamento das Suas Solicitações de Matrícula
              </h2>
              <p className="text-xs text-stone-600">
                Veja em qual etapa está cada pedido de matrícula e se o diretor solicitou algum
                documento complementar.
              </p>
            </div>
            {onNavigate && (
              <button
                type="button"
                onClick={() => onNavigate('matriculas')}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-burgundy-900 text-white text-xs font-semibold rounded-xl hover:bg-burgundy-800 cursor-pointer"
              >
                <span>Nova Solicitação de Matrícula</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {enrollments.map((enr) => {
            const docs: UploadedDocumentItem[] = JSON.parse(enr.documentsSummary || '[]');
            return (
              <div
                key={enr.enrollmentId}
                className="bg-white border border-stone-200 rounded-2xl p-6 space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-4 border-b border-stone-100 pb-4">
                  <div>
                    <div className="text-xs font-mono text-stone-500">
                      Protocolo <strong className="text-stone-900">{enr.protocol}</strong> ·
                      Atualizado em {new Date(enr.updatedAt).toLocaleString('pt-BR')}
                    </div>
                    <h3 className="text-lg font-display font-bold text-stone-900 mt-0.5">
                      {enr.studentName} — {enr.gradeName} (Turno {enr.shift})
                    </h3>
                  </div>

                  <span className="px-3.5 py-1.5 rounded-full bg-burgundy-50 border border-burgundy-200 text-xs font-bold text-burgundy-900">
                    Situação Atual: {enr.status}
                  </span>
                </div>

                {/* Status Steps Progress */}
                <div className="grid grid-cols-2 sm:grid-cols-6 gap-2 text-xs">
                  {(
                    [
                      'Recebida',
                      'Em análise',
                      'Correção necessária',
                      'Aprovada',
                      'Reprovada',
                      'Concluída',
                    ] as const
                  ).map((st) => (
                    <div
                      key={st}
                      className={`px-2.5 py-2 rounded-xl border text-center font-medium ${
                        enr.status === st
                          ? 'bg-burgundy-900 text-white border-burgundy-900 font-bold shadow-2xs'
                          : 'bg-[#faf8f6] text-stone-500 border-stone-200'
                      }`}
                    >
                      {st}
                    </div>
                  ))}
                </div>

                {enr.status === 'Correção necessária' && (
                  <div className="p-4 bg-amber-50 border border-amber-200 rounded-xl space-y-3">
                    <div className="flex items-start gap-2 text-xs font-bold text-amber-950">
                      <AlertCircle className="w-4 h-4 text-amber-800 shrink-0 mt-0.5" />
                      <span>
                        Atenção — O Diretor solicitou uma correção: {enr.correctionNote}
                      </span>
                    </div>
                    <p className="text-xs text-amber-900">
                      Explique abaixo a correção realizada e informe o documento atualizado para
                      reenviar imediatamente para aprovação:
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <input
                        type="text"
                        value={correctionText[enr.enrollmentId] || ''}
                        onChange={(e) =>
                          setCorrectionText((prev) => ({
                            ...prev,
                            [enr.enrollmentId]: e.target.value,
                          }))
                        }
                        placeholder="Ex.: Comprovante de endereço atualizado anexado"
                        className="sm:col-span-2 px-3 py-2 text-xs bg-white border border-amber-300 rounded-xl"
                      />
                      <input
                        type="text"
                        value={correctionFile[enr.enrollmentId] || ''}
                        onChange={(e) =>
                          setCorrectionFile((prev) => ({
                            ...prev,
                            [enr.enrollmentId]: e.target.value,
                          }))
                        }
                        placeholder="Nome do arquivo (ex: comprovante.pdf)"
                        className="px-3 py-2 text-xs bg-white border border-amber-300 rounded-xl font-mono"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        const res = await resubmitEnrollmentCorrection(
                          enr.enrollmentId,
                          correctionText[enr.enrollmentId] || 'Dados e documentos revisados.',
                          correctionFile[enr.enrollmentId] || 'documento_complementar.pdf'
                        );
                        setFeedback(res.message);
                      }}
                      className="px-4 py-2 bg-amber-900 text-white text-xs font-semibold rounded-xl hover:bg-amber-800 cursor-pointer"
                    >
                      Enviar Correção para o Diretor
                    </button>
                  </div>
                )}

                <div className="text-xs text-stone-600">
                  <strong>Documentos anexados ({docs.length}):</strong>{' '}
                  {docs.map((d) => d.fileName).join(' · ')}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Tab 3: Canteen Orders & Payments */}
      {subTab === 'pedidos' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-lg font-display font-bold text-stone-900">
                Meus Pedidos na Cantina &amp; Situação de Preparo
              </h2>
              <p className="text-xs text-stone-600">
                Veja se o pagamento foi confirmado e quando o lanche estiver pronto para seu filho
                retirar no balcão.
              </p>
            </div>
            {onNavigate && (
              <button
                type="button"
                onClick={() => onNavigate('cantina')}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-700 text-white text-xs font-semibold rounded-xl hover:bg-emerald-800 cursor-pointer"
              >
                <Utensils className="w-3.5 h-3.5" />
                <span>Fazer Novo Pedido na Cantina</span>
              </button>
            )}
          </div>

          {orders.length === 0 ? (
            <div className="bg-white border border-stone-200 rounded-2xl p-10 text-center space-y-3">
              <Utensils className="w-8 h-8 text-stone-400 mx-auto" />
              <div className="text-base font-display font-bold text-stone-900">
                Você ainda não fez nenhum pedido na cantina hoje
              </div>
              <p className="text-xs text-stone-500 max-w-md mx-auto">
                Encomende o lanche antecipadamente para que seu filho retire direto no balcão da
                cantina sem pegar fila.
              </p>
              {onNavigate && (
                <button
                  type="button"
                  onClick={() => onNavigate('cantina')}
                  className="px-5 py-2.5 bg-burgundy-900 text-white text-xs font-semibold rounded-xl hover:bg-burgundy-800 cursor-pointer"
                >
                  Abrir Cardápio da Cantina
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              {orders.map((ord) => {
                const items: OrderLineItem[] = JSON.parse(ord.itemsSummary || '[]');
                return (
                  <div
                    key={ord.orderId}
                    className="bg-white border border-stone-200 rounded-2xl p-6 space-y-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-4 border-b border-stone-100 pb-3">
                      <div>
                        <div className="text-xs font-mono text-stone-500">
                          Pedido <strong className="text-stone-900">{ord.orderNumber}</strong> ·
                          Data: {ord.productionDate.split('-').reverse().join('/')} ·{' '}
                          {getFriendlyPaymentMethodLabel(ord.paymentMethod)}
                        </div>
                        <h3 className="text-base font-display font-bold text-stone-900 mt-0.5">
                          Para: {ord.studentName} ({ord.className} · Turno {ord.shift})
                        </h3>
                      </div>

                      <div className="text-right">
                        <div className="text-lg font-bold font-mono text-burgundy-900">
                          {formatBRL(ord.totalAmount)}
                        </div>
                        <div className="text-xs text-stone-600">
                          <strong>{getFriendlyPaymentStatusLabel(ord.paymentStatus)}</strong> ·{' '}
                          <span className="text-emerald-800 font-semibold">
                            {getFriendlyPrepStatusLabel(ord.prepStatus)}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="bg-[#faf8f6] border border-stone-200 rounded-xl p-3.5 text-xs text-stone-700 space-y-1">
                      {items.map((item) => (
                        <div
                          key={item.productId}
                          className="flex justify-between font-mono tabular-nums"
                        >
                          <span className="font-semibold text-stone-900">
                            {item.quantity}x {item.name} ({formatBRL(item.unitPrice)})
                          </span>
                          <span>{formatBRL(item.subtotal)}</span>
                        </div>
                      ))}
                    </div>

                    {ord.paymentStatus === 'aguardando_pagamento' && (
                      <div className="pt-2 flex flex-wrap items-center justify-between gap-4">
                        <div className="flex items-center gap-2 text-xs text-amber-800 font-medium">
                          <QrCode className="w-4 h-4" />
                          <span>
                            Lanche reservado até{' '}
                            {new Date(ord.reservationExpiresAt).toLocaleTimeString('pt-BR', {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={async () => {
                              const res = await confirmOrderPaymentWebhook(ord.orderId);
                              setFeedback(res.message);
                            }}
                            className="px-4 py-2 bg-emerald-700 text-white text-xs font-semibold rounded-xl hover:bg-emerald-800 cursor-pointer"
                          >
                            Confirmar Pagamento
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              const res = await cancelOrExpireOrder(ord.orderId, 'cancelado');
                              setFeedback(res.message);
                            }}
                            className="px-4 py-2 bg-red-50 text-red-800 text-xs font-semibold rounded-xl hover:bg-red-100 cursor-pointer"
                          >
                            Cancelar Pedido
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Tab 4: Notifications */}
      {subTab === 'notificacoes' && (
        <div className="space-y-4">
          <h2 className="text-lg font-display font-bold text-stone-900">
            Avisos da Escola sobre Matrículas e Lanches
          </h2>
          <div className="space-y-3">
            {notifications.map((notif) => (
              <div
                key={notif.notificationId}
                className={`p-4 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                  notif.read
                    ? 'bg-white border-stone-200 text-stone-600'
                    : 'bg-burgundy-50/70 border-burgundy-200 text-stone-900'
                }`}
              >
                <div className="space-y-1">
                  <div className="text-xs text-stone-500 font-mono">
                    {new Date(notif.createdAt).toLocaleString('pt-BR')}
                  </div>
                  <div className="text-sm font-bold text-stone-900">{notif.title}</div>
                  <p className="text-xs text-stone-600">{notif.message}</p>
                </div>
                {!notif.read && (
                  <button
                    type="button"
                    onClick={() => markNotificationRead(notif.notificationId)}
                    className="px-3.5 py-2 bg-white border border-stone-300 text-xs font-semibold rounded-xl hover:bg-stone-50 cursor-pointer shrink-0"
                  >
                    Marcar como lido
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Tab 5: Account & LGPD */}
      {subTab === 'conta' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          <form
            onSubmit={handleSaveProfile}
            className="lg:col-span-6 bg-white border border-stone-200 rounded-2xl p-6 space-y-4"
          >
            <div>
              <h2 className="text-lg font-display font-bold text-stone-900">
                Meus Dados de Contato
              </h2>
              <p className="text-xs text-stone-500">
                Mantenha seu telefone atualizado para receber avisos importantes da secretaria.
              </p>
            </div>
            <div>
              <label
                htmlFor="prof-name"
                className="block text-xs font-semibold text-stone-700 mb-1"
              >
                Nome Completo do Responsável
              </label>
              <input
                id="prof-name"
                type="text"
                value={profileName}
                onChange={(e) => setProfileName(e.target.value)}
                className="w-full px-3.5 py-2.5 text-xs border border-stone-300 rounded-xl"
              />
            </div>
            <div>
              <label
                htmlFor="prof-cpf"
                className="block text-xs font-semibold text-stone-700 mb-1"
              >
                CPF
              </label>
              <input
                id="prof-cpf"
                type="text"
                value={profileCpf}
                onChange={(e) => setProfileCpf(formatCpfMask(e.target.value))}
                className="w-full px-3.5 py-2.5 text-xs border border-stone-300 rounded-xl font-mono"
              />
            </div>
            <div>
              <label
                htmlFor="prof-phone"
                className="block text-xs font-semibold text-stone-700 mb-1"
              >
                Telefone / WhatsApp com DDD
              </label>
              <input
                id="prof-phone"
                type="text"
                value={profilePhone}
                onChange={(e) => setProfilePhone(formatPhoneMask(e.target.value))}
                className="w-full px-3.5 py-2.5 text-xs border border-stone-300 rounded-xl font-mono"
              />
            </div>
            <button
              type="submit"
              className="px-5 py-2.5 bg-burgundy-900 text-white text-xs font-semibold rounded-xl hover:bg-burgundy-800 cursor-pointer"
            >
              Salvar Meus Dados
            </button>
          </form>

          <div className="lg:col-span-6 bg-white border border-stone-200 rounded-2xl p-6 space-y-4">
            <div className="flex items-center gap-2 text-xs font-semibold text-burgundy-900">
              <ShieldCheck className="w-4 h-4" />
              <span>Privacidade e Proteção de Dados (LGPD)</span>
            </div>
            <h2 className="text-lg font-display font-bold text-stone-900">
              Como protegemos os dados da sua família
            </h2>
            <p className="text-xs text-stone-600 leading-relaxed">
              Os documentos de matrícula dos seus filhos são vistos apenas pela direção e
              secretaria escolar. Na cantina, as cozinheiras visualizam apenas o nome do aluno, a
              turma e eventuais alergias alimentares para preparar o lanche com segurança.
            </p>
            <div className="p-3.5 bg-[#faf8f6] border border-stone-200 rounded-xl text-xs space-y-1">
              <div>
                <strong>Contato de Privacidade (DPO):</strong> {operationalConfig.lgpdDpoContact}
              </div>
              <div>
                <strong>Guarda Documental Escolar:</strong> {operationalConfig.dataRetentionMonths}{' '}
                meses.
              </div>
            </div>
            <button
              type="button"
              onClick={handleExportLgpdData}
              className="inline-flex items-center gap-2 px-4 py-2.5 bg-burgundy-950 text-white text-xs font-semibold rounded-xl hover:bg-burgundy-900 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Baixar Cópia dos Dados da Minha Família</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
