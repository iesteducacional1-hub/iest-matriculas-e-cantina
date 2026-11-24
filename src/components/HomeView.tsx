import React, { useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  FileCheck2,
  MapPin,
  Phone,
  ShieldCheck,
  Utensils,
  Users,
  ChefHat,
  Sparkles,
  Clock,
  HelpCircle,
} from 'lucide-react';
import { useIestStore, HERO_CAMPUS_IMAGE, IEST_LOGO_IMAGE } from '../context/IestStoreContext';
import { formatBRL, formatPhoneMask } from '../utils/iestRules';

interface HomeViewProps {
  onNavigate: (
    tab: 'inicio' | 'matriculas' | 'cantina' | 'responsavel' | 'diretor' | 'cozinha'
  ) => void;
}

export const HomeView: React.FC<HomeViewProps> = ({ onNavigate }) => {
  const { grades, products, enrollments, orders, operationalConfig } = useIestStore();
  const [imgError, setImgError] = useState(false);

  const [contactName, setContactName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [contactSubject, setContactSubject] = useState('Agendamento de Visita Pedagógica');
  const [contactMessage, setContactMessage] = useState('');
  const [contactFeedback, setContactFeedback] = useState<string | null>(null);
  const [contactError, setContactError] = useState<string | null>(null);

  const totalVacancies = grades.reduce((acc, g) => acc + g.totalVacancies, 0);
  const occupiedVacancies = grades.reduce((acc, g) => acc + g.occupiedVacancies, 0);
  const availableVacancies = Math.max(0, totalVacancies - occupiedVacancies);

  const todayMorningProducts = products.filter(
    (p) => p.productionDate === '2026-11-05' && p.shift === 'Manhã' && p.active
  );
  const totalAvailableMeals = products
    .filter((p) => p.productionDate === '2026-11-05' && p.active)
    .reduce((acc, p) => acc + p.availableQty, 0);

  const handleContactSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setContactError(null);
    if (contactName.trim().length < 3) {
      setContactError('Por favor, informe seu nome completo para que possamos identificá-lo.');
      return;
    }
    if (!contactEmail.includes('@')) {
      setContactError('Por favor, informe um e-mail válido para receber nosso retorno.');
      return;
    }
    if (contactPhone.replace(/\D/g, '').length < 10) {
      setContactError('Informe um telefone ou WhatsApp com DDD (ex.: (11) 98765-4321).');
      return;
    }

    const ticketCode = `ATD-${Date.now().toString().slice(-5)}`;
    setContactFeedback(
      `Atendimento ${ticketCode} registrado com sucesso! Nossa secretaria entrará em contato com ${contactName} pelo telefone ${contactPhone} ou e-mail ${contactEmail} em até 1 dia útil.`
    );
    setContactName('');
    setContactEmail('');
    setContactPhone('');
    setContactMessage('');
  };

  return (
    <div className="space-y-14 pb-16">
      {/* Hero Section */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 sm:pt-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch bg-white border border-stone-200 rounded-2xl overflow-hidden shadow-xs">
          <div className="lg:col-span-7 p-6 sm:p-10 lg:p-12 flex flex-col justify-between space-y-6">
            <div className="space-y-4">
              <div className="flex items-center gap-3">
                <img
                  src={IEST_LOGO_IMAGE}
                  alt="Brasão Oficial do IEST"
                  referrerPolicy="no-referrer"
                  className="w-12 h-12 rounded-full object-contain border border-burgundy-200 shadow-2xs shrink-0"
                />
                <div className="text-xs font-semibold tracking-wide text-burgundy-900">
                  {operationalConfig.schoolName} · Ano Letivo {operationalConfig.academicYear}
                </div>
              </div>

              <h1
                className="font-display font-bold text-stone-900 tracking-tight"
                style={{ fontSize: 'clamp(1.85rem, 3.2vw, 2.75rem)', lineHeight: 1.12 }}
              >
                Matrículas online simples e cantina escolar sem filas.
              </h1>

              <p className="text-stone-600 text-base leading-relaxed max-w-2xl">
                Bem-vindo ao portal oficial do <strong>IEST</strong>. Aqui você realiza a matrícula
                do seu filho em poucos passos pelo celular e encomenda o lanche do intervalo com
                antecedência para evitar aglomerações nos horários de entrada e saída.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => onNavigate('matriculas')}
                className="inline-flex items-center gap-2 px-6 py-3.5 bg-burgundy-900 text-white text-sm font-semibold rounded-xl hover:bg-burgundy-800 transition-colors cursor-pointer whitespace-nowrap shrink-0 shadow-xs"
              >
                <span>Fazer Matrícula ou Consultar Vagas</span>
                <ArrowRight className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={() => onNavigate('cantina')}
                className="inline-flex items-center gap-2 px-6 py-3.5 bg-emerald-50 text-emerald-950 border border-emerald-200 text-sm font-semibold rounded-xl hover:bg-emerald-100 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Utensils className="w-4 h-4 text-emerald-700" />
                <span>Pedir Lanche na Cantina</span>
              </button>
            </div>

            <div className="pt-4 border-t border-stone-100 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-stone-600">
              <span className="inline-flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-burgundy-900" />
                <span>
                  <strong>Matrículas abertas:</strong> {operationalConfig.enrollmentPeriodLabel}
                </span>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                <strong>Lanches Manhã:</strong> {operationalConfig.morningOrderWindow}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                <strong>Lanches Tarde:</strong> {operationalConfig.afternoonOrderWindow}
              </span>
            </div>
          </div>

          <div className="lg:col-span-5 relative min-h-[280px] lg:min-h-full bg-burgundy-950">
            {!imgError ? (
              <img
                src={HERO_CAMPUS_IMAGE}
                alt="Campus moderno do IEST com pátio arborizado e arquitetura contemporânea"
                referrerPolicy="no-referrer"
                onError={() => setImgError(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center p-8 text-center bg-gradient-to-br from-burgundy-950 to-burgundy-900 text-white">
                <BookOpen className="w-12 h-12 text-burgundy-200 mb-3" />
                <p className="font-display font-semibold text-lg">Campus IEST</p>
                <p className="text-xs text-burgundy-100 mt-1">
                  Da Educação Infantil ao Ensino Médio
                </p>
              </div>
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-burgundy-950/90 via-burgundy-950/30 to-transparent flex items-end p-6">
              <div className="text-white space-y-1">
                <p className="text-xs font-medium text-burgundy-200">
                  Atendimento Rápido para Pais e Alunos
                </p>
                <p className="text-sm font-semibold">
                  Tudo pelo celular: envie documentos de matrícula e garanta o lanche do recreio sem
                  espera no balcão.
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Guided Quick-Start Strip: "O que você precisa fazer hoje?" */}
        <div className="mt-8 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-display font-bold text-stone-900 flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-burgundy-900" />
              <span>Acesso Rápido Guiado — Escolha o que você deseja fazer agora:</span>
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {/* Option 1 */}
            <div className="bg-white border border-stone-200 rounded-2xl p-5 flex flex-col justify-between space-y-4 hover:border-burgundy-300 transition-colors">
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="px-2.5 py-1 rounded-md bg-burgundy-50 text-burgundy-900 text-xs font-bold">
                    1. Matricular Aluno
                  </span>
                  <span className="text-xs font-mono font-semibold text-emerald-700">
                    {availableVacancies} vagas livres
                  </span>
                </div>
                <h3 className="text-base font-display font-bold text-stone-900">
                  Solicitar Vaga ou Consultar Protocolo
                </h3>
                <p className="text-xs text-stone-600 leading-relaxed">
                  Para novos alunos ou renovação. Preencha os dados em 5 passos simples, anexe os
                  documentos e receba o número de protocolo na hora.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('matriculas')}
                className="w-full py-2.5 px-4 bg-burgundy-900 text-white text-xs font-semibold rounded-xl hover:bg-burgundy-800 transition-colors cursor-pointer flex items-center justify-center gap-1.5"
              >
                <span>Ir para Matrículas</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Option 2 */}
            <div className="bg-white border border-stone-200 rounded-2xl p-5 flex flex-col justify-between space-y-4 hover:border-emerald-300 transition-colors">
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="px-2.5 py-1 rounded-md bg-emerald-50 text-emerald-800 text-xs font-bold">
                    2. Cantina sem Filas
                  </span>
                  <span className="text-xs font-mono font-semibold text-emerald-700">
                    {totalAvailableMeals} lanches hoje
                  </span>
                </div>
                <h3 className="text-base font-display font-bold text-stone-900">
                  Encomendar o Lanche do Recreio
                </h3>
                <p className="text-xs text-stone-600 leading-relaxed">
                  Veja o cardápio preparado hoje pelas cozinheiras, escolha para qual filho é o
                  lanche e pague por Pix ou Cartão.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('cantina')}
                className="w-full py-2.5 px-4 bg-emerald-700 text-white text-xs font-semibold rounded-xl hover:bg-emerald-800 transition-colors cursor-pointer flex items-center justify-center gap-1.5"
              >
                <span>Abrir Cardápio da Cantina</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Option 3 */}
            <div className="bg-white border border-stone-200 rounded-2xl p-5 flex flex-col justify-between space-y-4 hover:border-stone-400 transition-colors">
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="px-2.5 py-1 rounded-md bg-stone-100 text-stone-800 text-xs font-bold">
                    3. Área da Família
                  </span>
                  <span className="text-xs font-mono text-stone-600">
                    {enrollments.length} matrícula(s) · {orders.length} pedido(s)
                  </span>
                </div>
                <h3 className="text-base font-display font-bold text-stone-900">
                  Acompanhar Filhos, Pedidos e Avisos
                </h3>
                <p className="text-xs text-stone-600 leading-relaxed">
                  Cadastre seus filhos (incluindo alergias alimentares), veja se o lanche já está
                  pronto para retirada e acompanhe suas matrículas.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('responsavel')}
                className="w-full py-2.5 px-4 bg-stone-900 text-white text-xs font-semibold rounded-xl hover:bg-stone-800 transition-colors cursor-pointer flex items-center justify-center gap-1.5"
              >
                <span>Acessar Área da Família</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Core Modules Detailed Explanation */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
        <div className="max-w-2xl space-y-1.5">
          <h2 className="text-2xl font-display font-bold text-stone-900 tracking-tight">
            Como Funcionam os Serviços Online da Escola
          </h2>
          <p className="text-sm text-stone-600">
            Criamos um passo a passo simples para você resolver tudo pelo celular ou computador, sem
            precisar enfrentar filas na secretaria ou na cantina.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Matrículas Card */}
          <div className="lg:col-span-6 bg-white border border-stone-200 rounded-2xl p-6 sm:p-8 flex flex-col justify-between space-y-6">
            <div className="space-y-4">
              <div className="text-xs text-burgundy-900 font-semibold">
                Passo a Passo · Matrículas Online
              </div>
              <h3 className="text-xl font-display font-bold text-stone-900">
                Como fazer a matrícula sem sair de casa
              </h3>
              <p className="text-sm text-stone-600 leading-relaxed">
                O sistema orienta você em cada etapa e mostra exatamente quantas vagas estão
                disponíveis em cada série e turno.
              </p>

              <div className="space-y-3 pt-1">
                <div className="flex items-start gap-2.5 text-sm text-stone-700">
                  <FileCheck2 className="w-4 h-4 text-burgundy-900 shrink-0 mt-0.5" />
                  <span>
                    <strong>Passo 1:</strong> Escolha a série e turno desejados e preencha os dados
                    do responsável e do aluno.
                  </span>
                </div>
                <div className="flex items-start gap-2.5 text-sm text-stone-700">
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                  <span>
                    <strong>Passo 2:</strong> Envie fotos ou PDFs dos documentos pelo próprio site
                    com total segurança e privacidade.
                  </span>
                </div>
                <div className="flex items-start gap-2.5 text-sm text-stone-700">
                  <Users className="w-4 h-4 text-burgundy-900 shrink-0 mt-0.5" />
                  <span>
                    <strong>Passo 3:</strong> Receba seu número de protocolo imediato e acompanhe a
                    aprovação pela direção.
                  </span>
                </div>
              </div>
            </div>

            <div className="pt-4 border-t border-stone-100 flex items-center justify-between gap-4">
              <span className="text-xs text-stone-600 font-medium">
                {grades.filter((g) => g.enrollmentPeriodOpen).length} turmas com inscrições abertas
              </span>
              <button
                type="button"
                onClick={() => onNavigate('matriculas')}
                className="px-4 py-2.5 bg-burgundy-950 text-white text-xs font-semibold rounded-xl hover:bg-burgundy-900 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                Ver Vagas e Iniciar Matrícula
              </button>
            </div>
          </div>

          {/* Cantina Card */}
          <div className="lg:col-span-6 bg-white border border-stone-200 rounded-2xl p-6 sm:p-8 flex flex-col justify-between space-y-6">
            <div className="space-y-4">
              <div className="text-xs text-emerald-800 font-semibold">
                Passo a Passo · Cantina sem Filas
              </div>
              <h3 className="text-xl font-display font-bold text-stone-900">
                Como encomendar o lanche do seu filho(a)
              </h3>
              <p className="text-sm text-stone-600 leading-relaxed">
                As cozinheiras cadastram a quantidade real produzida a cada dia. Quando você faz o
                pedido, o lanche fica reservado para o seu filho retirar direto no balcão.
              </p>

              {/* Live preview of today's products */}
              <div className="bg-[#faf8f6] border border-stone-200 rounded-xl p-4 space-y-2.5">
                <div className="flex items-center justify-between text-xs font-semibold text-stone-700">
                  <span>Cardápio de Hoje (Turno da Manhã)</span>
                  <span className="text-emerald-700">Pronta Entrega no Intervalo</span>
                </div>
                {todayMorningProducts.map((prod) => (
                  <div
                    key={prod.productId}
                    className="flex items-center justify-between text-xs py-1 border-b border-stone-200/70 last:border-b-0"
                  >
                    <span className="font-medium text-stone-800">{prod.name}</span>
                    <span className="font-mono tabular-nums text-stone-600">
                      {formatBRL(prod.price)} ·{' '}
                      <strong className="text-emerald-700">
                        {prod.availableQty} disponíveis
                      </strong>
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="pt-4 border-t border-stone-100 flex items-center justify-between gap-4">
              <span className="text-xs text-stone-600 font-medium">
                Pagamento rápido via Pix ou Cartão
              </span>
              <button
                type="button"
                onClick={() => onNavigate('cantina')}
                className="px-4 py-2.5 bg-emerald-700 text-white text-xs font-semibold rounded-xl hover:bg-emerald-800 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                Escolher Lanches na Cantina
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Dedicated Staff Shortcut Banner (Director & Kitchen) */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="bg-[#f4eeea] border border-stone-300 rounded-2xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-1">
            <div className="text-xs font-bold uppercase tracking-wider text-burgundy-900">
              Área Exclusiva de Funcionários do IEST
            </div>
            <h2 className="text-lg font-display font-bold text-stone-900">
              Você faz parte da Direção ou da Cozinha da Escola?
            </h2>
            <p className="text-xs text-stone-600">
              Cada setor possui seu próprio painel simplificado e protegido por uma senha exclusiva.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('diretor')}
              className="inline-flex items-center gap-2 px-4 py-2.5 bg-burgundy-950 text-white text-xs font-semibold rounded-xl hover:bg-burgundy-900 transition-colors cursor-pointer"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>Acessar Painel do Diretor (Matrículas)</span>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('cozinha')}
              className="inline-flex items-center gap-2 px-4 py-2.5 bg-emerald-800 text-white text-xs font-semibold rounded-xl hover:bg-emerald-900 transition-colors cursor-pointer"
            >
              <ChefHat className="w-4 h-4" />
              <span>Acessar Painel da Cozinha (Cantina)</span>
            </button>
          </div>
        </div>
      </section>

      {/* Institutional Notices */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-5">
        <div>
          <h2 className="text-2xl font-display font-bold text-stone-900 tracking-tight">
            Avisos Importantes e Dúvidas Frequentes
          </h2>
          <p className="text-sm text-stone-600 mt-1">
            Orientações rápidas para ajudar sua família a utilizar todos os recursos da escola.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <article className="bg-white border border-stone-200 rounded-xl p-6 space-y-2.5">
            <div className="flex items-center gap-2 text-xs text-burgundy-900 font-semibold">
              <HelpCircle className="w-4 h-4" />
              <span>Sobre as Vagas de Matrícula</span>
            </div>
            <h3 className="text-base font-display font-bold text-stone-900">
              Quando a vaga do meu filho está garantida?
            </h3>
            <p className="text-xs text-stone-600 leading-relaxed">
              Ao enviar o formulário online, você recebe um número de protocolo imediato. A vaga é
              reservada oficialmente assim que o diretor confere os documentos e aprova a matrícula.
            </p>
          </article>

          <article className="bg-white border border-stone-200 rounded-xl p-6 space-y-2.5">
            <div className="flex items-center gap-2 text-xs text-emerald-800 font-semibold">
              <Utensils className="w-4 h-4" />
              <span>Sobre a Retirada do Lanche</span>
            </div>
            <h3 className="text-base font-display font-bold text-stone-900">
              Como meu filho retira o lanche no recreio?
            </h3>
            <p className="text-xs text-stone-600 leading-relaxed">
              Assim que você paga por Pix ou Cartão, o pedido aparece na tela das cozinheiras com o
              nome e a turma do aluno. No intervalo, ele retira o lanche pronto sem precisar levar
              dinheiro ou ficar na fila do caixa.
            </p>
          </article>

          <article className="bg-white border border-stone-200 rounded-xl p-6 space-y-2.5">
            <div className="flex items-center gap-2 text-xs text-stone-700 font-semibold">
              <ShieldCheck className="w-4 h-4 text-burgundy-900" />
              <span>Segurança &amp; Alergias Alimentares</span>
            </div>
            <h3 className="text-base font-display font-bold text-stone-900">
              Meu filho possui restrição alimentar. Como avisar?
            </h3>
            <p className="text-xs text-stone-600 leading-relaxed">
              Na <strong>Área da Família</strong>, você informa qualquer alergia ou restrição no
              cadastro do aluno. Esse aviso aparece automaticamente em destaque para as cozinheiras
              em todos os pedidos dele.
            </p>
          </article>
        </div>
      </section>

      {/* Contact & Pedagogical Visit Section */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="bg-white border border-stone-200 rounded-2xl p-6 sm:p-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-5 space-y-5">
            <div className="space-y-2">
              <div className="flex items-center gap-2.5">
                <img
                  src={IEST_LOGO_IMAGE}
                  alt="Brasão IEST"
                  referrerPolicy="no-referrer"
                  className="w-8 h-8 rounded-full object-contain"
                />
                <div className="text-xs font-semibold text-burgundy-900">
                  Fale Conosco · Atendimento às Famílias
                </div>
              </div>
              <h2 className="text-2xl font-display font-bold text-stone-900">
                Precisa de ajuda ou quer agendar uma visita?
              </h2>
              <p className="text-sm text-stone-600 leading-relaxed">
                Envie sua dúvida sobre matrículas, transferência escolar ou cardápio da cantina.
                Nossa equipe responde rapidamente por WhatsApp ou e-mail.
              </p>
            </div>

            <div className="space-y-3 text-xs text-stone-700 pt-2">
              <div className="flex items-start gap-3">
                <MapPin className="w-4 h-4 text-burgundy-900 shrink-0 mt-0.5" />
                <div>
                  <div className="font-semibold text-stone-900">Atendimento Presencial</div>
                  <div className="text-stone-600">
                    Segunda a Sexta, das 07h00 às 18h00 na Secretaria do IEST.
                  </div>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <Phone className="w-4 h-4 text-burgundy-900 shrink-0 mt-0.5" />
                <div>
                  <div className="font-semibold text-stone-900">Telefone e Privacidade (LGPD)</div>
                  <div className="text-stone-600">
                    Secretaria: (11) 3456-7890 · E-mail: {operationalConfig.lgpdDpoContact}
                  </div>
                </div>
              </div>
            </div>
          </div>

          <form onSubmit={handleContactSubmit} className="lg:col-span-7 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-display font-bold text-stone-900">
                Formulário de Contato ou Agendamento de Visita
              </h3>
              <span className="text-[11px] text-stone-500">* Campos obrigatórios</span>
            </div>

            {contactError && (
              <div
                role="alert"
                className="p-3.5 bg-red-50 border border-red-200 text-red-900 text-xs rounded-xl font-medium"
              >
                {contactError}
              </div>
            )}

            {contactFeedback && (
              <div
                role="status"
                className="p-4 bg-emerald-50 border border-emerald-200 text-emerald-950 text-xs rounded-xl space-y-1"
              >
                <div className="font-bold flex items-center gap-1.5 text-emerald-800">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Mensagem enviada com sucesso!</span>
                </div>
                <p>{contactFeedback}</p>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="home-contact-name"
                  className="block text-xs font-semibold text-stone-700 mb-1"
                >
                  Seu Nome Completo *
                </label>
                <input
                  id="home-contact-name"
                  type="text"
                  required
                  value={contactName}
                  onChange={(e) => setContactName(e.target.value)}
                  placeholder="Ex.: Mariana Costa Almeida"
                  className="w-full px-3.5 py-2.5 text-sm border border-stone-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-burgundy-900"
                />
              </div>

              <div>
                <label
                  htmlFor="home-contact-email"
                  className="block text-xs font-semibold text-stone-700 mb-1"
                >
                  Seu Melhor E-mail *
                </label>
                <input
                  id="home-contact-email"
                  type="email"
                  required
                  value={contactEmail}
                  onChange={(e) => setContactEmail(e.target.value)}
                  placeholder="exemplo@email.com.br"
                  className="w-full px-3.5 py-2.5 text-sm border border-stone-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-burgundy-900"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="home-contact-phone"
                  className="block text-xs font-semibold text-stone-700 mb-1"
                >
                  Telefone / WhatsApp com DDD *
                </label>
                <input
                  id="home-contact-phone"
                  type="tel"
                  required
                  value={contactPhone}
                  onChange={(e) => setContactPhone(formatPhoneMask(e.target.value))}
                  placeholder="(11) 98765-4321"
                  className="w-full px-3.5 py-2.5 text-sm border border-stone-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-burgundy-900 font-mono"
                />
              </div>

              <div>
                <label
                  htmlFor="home-contact-subject"
                  className="block text-xs font-semibold text-stone-700 mb-1"
                >
                  Sobre qual assunto deseja falar?
                </label>
                <select
                  id="home-contact-subject"
                  value={contactSubject}
                  onChange={(e) => setContactSubject(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm border border-stone-300 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-burgundy-900"
                >
                  <option value="Agendamento de Visita Pedagógica">
                    Agendamento de Visita à Escola
                  </option>
                  <option value="Dúvida sobre Documentação de Matrícula">
                    Dúvida sobre Documentos de Matrícula
                  </option>
                  <option value="Nutrição e Restrições Alimentares na Cantina">
                    Cardápio e Alergias Alimentares na Cantina
                  </option>
                  <option value="Financeiro / Pagamentos Mercado Pago">
                    Pagamentos Pix / Cartão da Cantina
                  </option>
                </select>
              </div>
            </div>

            <div>
              <label
                htmlFor="home-contact-msg"
                className="block text-xs font-semibold text-stone-700 mb-1"
              >
                Mensagem ou Série de Interesse (Opcional)
              </label>
              <textarea
                id="home-contact-msg"
                rows={2}
                value={contactMessage}
                onChange={(e) => setContactMessage(e.target.value)}
                placeholder="Conte-nos a idade do aluno, série pretendida ou sua dúvida..."
                className="w-full px-3.5 py-2.5 text-sm border border-stone-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-burgundy-900"
              />
            </div>

            <button
              type="submit"
              className="px-6 py-3 bg-burgundy-900 text-white text-xs font-semibold rounded-xl hover:bg-burgundy-800 transition-colors cursor-pointer"
            >
              Enviar Mensagem para a Escola
            </button>
          </form>
        </div>
      </section>
    </div>
  );
};
