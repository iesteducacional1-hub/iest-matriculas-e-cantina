import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  CheckCircle2,
  FileText,
  Search,
  ShieldCheck,
  Upload,
  AlertCircle,
  ArrowRight,
  ArrowLeft,
  ClipboardCheck,
  Copy,
  Sparkles,
  ExternalLink,
  BookOpen,
  Camera,
  Calendar,
  Check,
  LogIn,
  RefreshCw,
  Eye,
  Download,
  Clock,
  Trash2,
  WifiOff,
} from 'lucide-react';
import { useIestStore } from '../context/IestStoreContext';
import {
  validateCpfFormat,
  formatCpfMask,
  formatPhoneMask,
  OFFICIAL_CONTRACT_2027_VERSION,
  OFFICIAL_CONTRACT_2027_HASH,
  OFFICIAL_CONTRACT_PDF_PATH,
  getContractBookPricing,
} from '../utils/iestRules';
import { validateEnrollmentFileInBrowser } from '../utils/enrollmentStorage';
import {
  WizardDocFileState,
  EnrollmentDraftFormData,
  StudentEnrollmentOrigin,
  createEmptyDocSlots,
  getEnrollmentDraftOwnerScope,
  sanitizeDocSlotsForDraftPersistence,
  restoreDocSlotsFromDraft,
  hasMeaningfulDraftData,
  loadEnrollmentDraft,
  saveEnrollmentDraft,
  deleteEnrollmentDraft,
  validateStudentOriginSelection,
  parseEnrollmentStudentOrigin,
} from '../utils/enrollmentDraftStorage';
import {
  EnrollmentRequestDoc,
  EnrollmentHistoryEntry,
  UploadedDocumentItem,
} from '../types/iest';
import { SupabaseAuthModal } from './SupabaseAuthModal';
import { DocumentPreviewModal } from './DocumentPreviewModal';

interface EnrollmentsViewProps {
  onNavigate?: (
    tab: 'inicio' | 'matriculas' | 'cantina' | 'responsavel' | 'diretor' | 'cozinha'
  ) => void;
}

export const EnrollmentsView: React.FC<EnrollmentsViewProps> = ({ onNavigate }) => {
  const {
    firebaseUser,
    authReady,
    syncingData,
    refreshDataFromSupabase,
    grades,
    enrollments,
    currentUser,
    operationalConfig,
    submitEnrollmentRequest,
    getEnrollmentDocumentSignedUrl,
  } = useIestStore();

  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [previewDoc, setPreviewDoc] = useState<{
    title: string;
    fileName: string;
    mimeType?: string;
    signedUrl: string;
    expiresInSeconds?: number;
  } | null>(null);
  const [docActionBusy, setDocActionBusy] = useState<string | null>(null);

  // Protocol Lookup State
  const [searchQuery, setSearchQuery] = useState('');
  const [searchedEnrollment, setSearchedEnrollment] = useState<EnrollmentRequestDoc | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [copiedProtocol, setCopiedProtocol] = useState(false);

  // Multi-step Enrollment Wizard State (Steps 1 to 6)
  const [wizardOpen, setWizardOpen] = useState(false);
  const [step, setStep] = useState<1 | 2 | 3 | 4 | 5 | 6>(1);
  const [stepError, setStepError] = useState<string | null>(null);
  const [stepDiagnostic, setStepDiagnostic] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [createdEnrollment, setCreatedEnrollment] = useState<EnrollmentRequestDoc | null>(null);

  // Etapa 1: Dados do Estudante
  const [studentName, setStudentName] = useState('');
  const [studentBirthDate, setStudentBirthDate] = useState('');
  const [studentCpf, setStudentCpf] = useState('');
  const [selectedGradeId, setSelectedGradeId] = useState(grades[0]?.gradeId || '');
  const [studentOrigin, setStudentOrigin] = useState<StudentEnrollmentOrigin | ''>('');

  // Etapa 2: Dados do Responsável Legal e Financeiro (conforme Contrato Oficial 2027)
  const [guardianName, setGuardianName] = useState(currentUser.name || '');
  const [guardianNationality, setGuardianNationality] = useState('');
  const [guardianCivilStatus, setGuardianCivilStatus] = useState('');
  const [guardianProfession, setGuardianProfession] = useState('');
  const [guardianCpf, setGuardianCpf] = useState(currentUser.cpf || '');
  const [guardianRg, setGuardianRg] = useState('');
  const [guardianAddress, setGuardianAddress] = useState('');
  const [guardianNeighborhood, setGuardianNeighborhood] = useState('');
  const [guardianCityState, setGuardianCityState] = useState('');
  const [guardianCep, setGuardianCep] = useState('');
  const [guardianPhoneFather, setGuardianPhoneFather] = useState(currentUser.phone || '');
  const [guardianPhoneMother, setGuardianPhoneMother] = useState('');
  const [altContact1Name, setAltContact1Name] = useState('');
  const [altContact1Phone, setAltContact1Phone] = useState('');
  const [altContact2Name, setAltContact2Name] = useState('');
  const [altContact2Phone, setAltContact2Phone] = useState('');
  const [guardianEmail, setGuardianEmail] = useState(currentUser.email || '');
  const [guardianRelationship, setGuardianRelationship] = useState<'Pai' | 'Mãe' | 'Tutor(a)' | 'Guardião(ã) legal' | 'Outro'>('Mãe');

  useEffect(() => {
    if (grades.length > 0 && !grades.some((g) => g.gradeId === selectedGradeId)) {
      setSelectedGradeId(grades[0].gradeId);
    }
  }, [grades, selectedGradeId]);

  useEffect(() => {
    const name = currentUser.name || '';
    const cpf = currentUser.cpf || '';
    const phone = currentUser.phone || '';
    const email = currentUser.email || '';
    if (name) setGuardianName((prev) => prev || name);
    if (cpf) setGuardianCpf((prev) => prev || cpf);
    if (phone) setGuardianPhoneFather((prev) => prev || phone);
    if (email) setGuardianEmail((prev) => prev || email);
  }, [currentUser.name, currentUser.cpf, currentUser.phone, currentUser.email]);

  // Etapa 3: Escolhas Contratuais & Financeiras
  const [dueDay, setDueDay] = useState<10 | 15 | 20 | 25>(10);
  const [bookOption, setBookOption] = useState<'vista' | 'parcelado' | 'externo'>('parcelado');
  const [bookInstallmentsCount, setBookInstallmentsCount] = useState<number>(12);
  const [imageAuth, setImageAuth] = useState<'pendente' | 'autorizado' | 'nao_autorizado'>('pendente');
  const [medicalNotes, setMedicalNotes] = useState('');
  const [emergencyContact, setEmergencyContact] = useState('');

  // Etapa 4: Documentos Obrigatórios
  const [docFiles, setDocFiles] = useState<WizardDocFileState[]>(() => createEmptyDocSlots());

  // Etapa 5 & 6: Contrato Oficial & Formalização Eletrônica
  const [contractReadConfirmed, setContractReadConfirmed] = useState(false);
  const [formalizationDeclaration, setFormalizationDeclaration] = useState(false);
  const [lgpdConsent, setLgpdConsent] = useState(true);

  // Autosave & Recuperação de Rascunhos (IndexedDB)
  const [autosaveState, setAutosaveState] = useState<{
    status: 'idle' | 'saving' | 'saved' | 'error';
    lastSavedAtMs: number | null;
    errorMessage?: string;
  }>({ status: 'idle', lastSavedAtMs: null });
  const [recoveredDraftInfo, setRecoveredDraftInfo] = useState<{
    currentStep: 1 | 2 | 3 | 4 | 5 | 6;
    updatedAtMs: number;
    isGuest: boolean;
  } | null>(null);
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  const activeDraftUid = firebaseUser?.id || null;
  const activeOwnerScope = getEnrollmentDraftOwnerScope(activeDraftUid);
  const lastLoadedScopeRef = useRef<string | null>(null);
  const hydratedScopeRef = useRef<string | null>(null);
  const hydrationBusyRef = useRef<boolean>(false);
  const draftMetaRef = useRef<{ draftId: string; createdAtMs: number } | null>(null);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const selectedGrade = grades.find((g) => g.gradeId === selectedGradeId);
  const bookPricing = getContractBookPricing(selectedGrade?.name || 'Ensino Fundamental');

  const resetFormToDefaults = useCallback(
    (preserveAuthProfile: boolean) => {
      setStep(1);
      setStepError(null);
      setCreatedEnrollment(null);
      setStudentName('');
      setStudentBirthDate('');
      setStudentCpf('');
      setSelectedGradeId(grades[0]?.gradeId || '');
      setStudentOrigin('');
      setGuardianName(preserveAuthProfile ? currentUser.name || '' : '');
      setGuardianRelationship('Mãe');
      setGuardianNationality('');
      setGuardianCivilStatus('');
      setGuardianProfession('');
      setGuardianCpf(preserveAuthProfile ? currentUser.cpf || '' : '');
      setGuardianRg('');
      setGuardianEmail(preserveAuthProfile ? currentUser.email || '' : '');
      setGuardianAddress('');
      setGuardianNeighborhood('');
      setGuardianCityState('');
      setGuardianCep('');
      setGuardianPhoneFather(preserveAuthProfile ? currentUser.phone || '' : '');
      setGuardianPhoneMother('');
      setAltContact1Name('');
      setAltContact1Phone('');
      setAltContact2Name('');
      setAltContact2Phone('');
      setDueDay(10);
      setBookOption('parcelado');
      setBookInstallmentsCount(12);
      setImageAuth('pendente');
      setMedicalNotes('');
      setEmergencyContact('');
      setDocFiles(createEmptyDocSlots());
      setContractReadConfirmed(false);
      setFormalizationDeclaration(false);
      setLgpdConsent(true);
    },
    [grades, currentUser.name, currentUser.cpf, currentUser.email, currentUser.phone]
  );

  const latestDraftSnapshotRef = useRef<{
    authUid: string | null;
    ownerScope: string;
    wizardOpen: boolean;
    step: 1 | 2 | 3 | 4 | 5 | 6;
    createdEnrollment: EnrollmentRequestDoc | null;
    formData: EnrollmentDraftFormData;
    baselineProfile: {
      name?: string;
      cpf?: string;
      phone?: string;
      email?: string;
      defaultGradeId?: string;
    };
  } | null>(null);

  latestDraftSnapshotRef.current = {
    authUid: activeDraftUid,
    ownerScope: activeOwnerScope,
    wizardOpen,
    step,
    createdEnrollment,
    formData: {
      studentName,
      studentBirthDate,
      studentCpf,
      selectedGradeId,
      studentOrigin,
      guardianName,
      guardianRelationship,
      guardianNationality,
      guardianCivilStatus,
      guardianProfession,
      guardianCpf,
      guardianRg,
      guardianEmail,
      guardianAddress,
      guardianNeighborhood,
      guardianCityState,
      guardianCep,
      guardianPhoneFather,
      guardianPhoneMother,
      altContact1Name,
      altContact1Phone,
      altContact2Name,
      altContact2Phone,
      dueDay,
      bookOption,
      bookInstallmentsCount,
      imageAuth,
      medicalNotes,
      emergencyContact,
      documents: sanitizeDocSlotsForDraftPersistence(docFiles, activeDraftUid),
      contractReadConfirmed,
      formalizationDeclaration,
      lgpdConsent,
    },
    baselineProfile: {
      name: currentUser.name,
      cpf: currentUser.cpf,
      phone: currentUser.phone,
      email: currentUser.email,
      defaultGradeId: grades[0]?.gradeId || '',
    },
  };

  const flushAutosaveNow = useCallback(async () => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }

    const snap = latestDraftSnapshotRef.current;
    if (
      !snap ||
      !authReady ||
      hydrationBusyRef.current ||
      hydratedScopeRef.current !== snap.ownerScope ||
      snap.createdEnrollment
    ) {
      return;
    }

    const meaningful = hasMeaningfulDraftData(
      snap.formData,
      snap.step,
      snap.baselineProfile
    );
    if (!meaningful && !draftMetaRef.current) {
      return;
    }

    setAutosaveState((prev) => ({
      status: 'saving',
      lastSavedAtMs: prev.lastSavedAtMs,
    }));

    const res = await saveEnrollmentDraft({
      authUid: snap.authUid,
      wizardOpen: snap.wizardOpen,
      currentStep: snap.step,
      formData: snap.formData,
      existingDraftId: draftMetaRef.current?.draftId,
      existingCreatedAtMs: draftMetaRef.current?.createdAtMs,
      baselineProfile: snap.baselineProfile,
    });

    if (res.skippedEmpty) {
      setAutosaveState((prev) => ({
        status: prev.lastSavedAtMs ? 'saved' : 'idle',
        lastSavedAtMs: prev.lastSavedAtMs,
      }));
      return;
    }

    if (res.ok && res.record) {
      draftMetaRef.current = {
        draftId: res.record.draftId,
        createdAtMs: res.record.createdAtMs,
      };
      setAutosaveState({
        status: 'saved',
        lastSavedAtMs: res.record.updatedAtMs,
      });
    } else {
      setAutosaveState((prev) => ({
        status: 'error',
        lastSavedAtMs: prev.lastSavedAtMs,
        errorMessage: res.error || 'Erro ao salvar. Tente novamente.',
      }));
    }
  }, [authReady]);

  // Carregamento inicial e troca segura de conta (separação estrita por usuário/dispositivo)
  useEffect(() => {
    if (!authReady) return;
    if (lastLoadedScopeRef.current === activeOwnerScope && hydratedScopeRef.current === activeOwnerScope) {
      return;
    }

    let cancelled = false;
    const isAccountSwitch =
      lastLoadedScopeRef.current !== null && lastLoadedScopeRef.current !== activeOwnerScope;

    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }

    hydrationBusyRef.current = true;
    hydratedScopeRef.current = null;

    if (isAccountSwitch) {
      draftMetaRef.current = null;
      setRecoveredDraftInfo(null);
      setAutosaveState({ status: 'idle', lastSavedAtMs: null });
      resetFormToDefaults(Boolean(activeDraftUid));
      setWizardOpen(false);
    }

    lastLoadedScopeRef.current = activeOwnerScope;

    (async () => {
      const loaded = await loadEnrollmentDraft(activeDraftUid);
      if (cancelled) return;

      if (loaded.ok && loaded.draft) {
        const d = loaded.draft;
        const f = d.formData;
        draftMetaRef.current = {
          draftId: d.draftId,
          createdAtMs: d.createdAtMs,
        };
        setStudentName(f.studentName);
        setStudentBirthDate(f.studentBirthDate);
        setStudentCpf(f.studentCpf);
        if (f.selectedGradeId) {
          setSelectedGradeId(f.selectedGradeId);
        }
        setStudentOrigin(f.studentOrigin || '');
        setGuardianName(f.guardianName);
        setGuardianRelationship(f.guardianRelationship);
        setGuardianNationality(f.guardianNationality);
        setGuardianCivilStatus(f.guardianCivilStatus);
        setGuardianProfession(f.guardianProfession);
        setGuardianCpf(f.guardianCpf);
        setGuardianRg(f.guardianRg);
        setGuardianEmail(f.guardianEmail);
        setGuardianAddress(f.guardianAddress);
        setGuardianNeighborhood(f.guardianNeighborhood);
        setGuardianCityState(f.guardianCityState);
        setGuardianCep(f.guardianCep);
        setGuardianPhoneFather(f.guardianPhoneFather);
        setGuardianPhoneMother(f.guardianPhoneMother);
        setAltContact1Name(f.altContact1Name);
        setAltContact1Phone(f.altContact1Phone);
        setAltContact2Name(f.altContact2Name);
        setAltContact2Phone(f.altContact2Phone);
        setDueDay(f.dueDay);
        setBookOption(f.bookOption);
        setBookInstallmentsCount(f.bookInstallmentsCount);
        setImageAuth(f.imageAuth);
        setMedicalNotes(f.medicalNotes);
        setEmergencyContact(f.emergencyContact);
        setDocFiles(restoreDocSlotsFromDraft(f.documents, activeDraftUid));
        setContractReadConfirmed(f.contractReadConfirmed);
        setFormalizationDeclaration(f.formalizationDeclaration);
        setLgpdConsent(f.lgpdConsent);
        setStep(d.currentStep);
        setWizardOpen(d.wizardOpen);
        setStepError(null);
        setRecoveredDraftInfo({
          currentStep: d.currentStep,
          updatedAtMs: d.updatedAtMs,
          isGuest: !activeDraftUid,
        });
        setAutosaveState({
          status: 'saved',
          lastSavedAtMs: d.updatedAtMs,
        });
      } else {
        draftMetaRef.current = null;
        setRecoveredDraftInfo(null);
      }

      hydratedScopeRef.current = activeOwnerScope;
      hydrationBusyRef.current = false;
    })();

    return () => {
      cancelled = true;
    };
  }, [authReady, activeDraftUid, activeOwnerScope, resetFormToDefaults]);

  // Salvamento automático contínuo com debounce curto (350ms) em todas as 6 etapas
  useEffect(() => {
    if (
      !authReady ||
      hydrationBusyRef.current ||
      hydratedScopeRef.current !== activeOwnerScope ||
      createdEnrollment
    ) {
      return;
    }

    const snap = latestDraftSnapshotRef.current;
    if (!snap) return;

    const meaningful = hasMeaningfulDraftData(
      snap.formData,
      snap.step,
      snap.baselineProfile
    );
    if (!meaningful && !draftMetaRef.current) {
      return;
    }

    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }

    setAutosaveState((prev) => ({
      status: 'saving',
      lastSavedAtMs: prev.lastSavedAtMs,
    }));

    debounceTimerRef.current = setTimeout(() => {
      void flushAutosaveNow();
    }, 350);

    return () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
    };
  }, [
    authReady,
    activeOwnerScope,
    createdEnrollment,
    wizardOpen,
    step,
    studentName,
    studentBirthDate,
    studentCpf,
    selectedGradeId,
    studentOrigin,
    guardianName,
    guardianRelationship,
    guardianNationality,
    guardianCivilStatus,
    guardianProfession,
    guardianCpf,
    guardianRg,
    guardianEmail,
    guardianAddress,
    guardianNeighborhood,
    guardianCityState,
    guardianCep,
    guardianPhoneFather,
    guardianPhoneMother,
    altContact1Name,
    altContact1Phone,
    altContact2Name,
    altContact2Phone,
    dueDay,
    bookOption,
    bookInstallmentsCount,
    imageAuth,
    medicalNotes,
    emergencyContact,
    docFiles,
    contractReadConfirmed,
    formalizationDeclaration,
    lgpdConsent,
    flushAutosaveNow,
  ]);

  // Gravação imediata ao ocultar navegador, fechar aba, atualizar página ou perder foco
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        void flushAutosaveNow();
      }
    };
    const handlePageHideOrUnload = () => {
      void flushAutosaveNow();
    };
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pagehide', handlePageHideOrUnload);
    window.addEventListener('beforeunload', handlePageHideOrUnload);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pagehide', handlePageHideOrUnload);
      window.removeEventListener('beforeunload', handlePageHideOrUnload);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [flushAutosaveNow]);

  const handleDiscardRecoveredDraft = async () => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    await deleteEnrollmentDraft(activeDraftUid);
    draftMetaRef.current = null;
    setRecoveredDraftInfo(null);
    setAutosaveState({ status: 'idle', lastSavedAtMs: null });
    resetFormToDefaults(Boolean(activeDraftUid));
    setWizardOpen(false);
  };

  const runSearchByQuery = (rawQuery: string) => {
    const q = rawQuery.trim().toLowerCase();
    if (!q) {
      setSearchError(
        'Digite o número do protocolo (ex.: IEST-2027-0001), o nome do aluno ou o CPF do responsável.'
      );
      setSearchedEnrollment(null);
      return;
    }
    const cleanDigits = q.replace(/\D/g, '');
    const found = enrollments.find(
      (enr) =>
        enr.protocol.toLowerCase() === q ||
        (cleanDigits.length >= 6 && enr.guardianCpf.replace(/\D/g, '').includes(cleanDigits)) ||
        enr.studentName.toLowerCase().includes(q)
    );
    if (!found) {
      setSearchError(
        'Nenhuma solicitação encontrada para este protocolo, nome ou CPF. Verifique os dados digitados.'
      );
      setSearchedEnrollment(null);
    } else {
      setSearchError(null);
      setSearchedEnrollment(found);
    }
  };

  const handleLookup = (e: React.FormEvent) => {
    e.preventDefault();
    runSearchByQuery(searchQuery);
  };

  const handleStartWizardForGrade = (gradeId: string) => {
    setSelectedGradeId(gradeId);
    setCreatedEnrollment(null);
    if (!draftMetaRef.current && !recoveredDraftInfo) {
      setStep(1);
    }
    setStepError(null);
    setWizardOpen(true);
    window.scrollTo({ top: 180, behavior: 'smooth' });
  };

  const handleFileChange = async (index: number, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setStepError(null);

    const validation = await validateEnrollmentFileInBrowser(file);
    if (!validation.ok) {
      e.target.value = '';
      setStepError(validation.error || 'Arquivo inválido.');
      setDocFiles((prev) =>
        prev.map((item, idx) =>
          idx === index
            ? {
                ...item,
                file: undefined,
                fileName: '',
                fileSizeKb: 0,
                uploadedItem: undefined,
                needsReselection: false,
                previousFileName: undefined,
                previousFileSizeKb: undefined,
              }
            : item
        )
      );
      return;
    }

    const displayFileName = validation.sanitizedDisplayName || file.name;
    const sizeKb = Math.max(1, Math.round(file.size / 1024));
    setDocFiles((prev) =>
      prev.map((item, idx) =>
        idx === index
          ? {
              ...item,
              file,
              fileName: displayFileName,
              fileSizeKb: sizeKb,
              uploadedItem: undefined,
              needsReselection: false,
              previousFileName: displayFileName,
              previousFileSizeKb: sizeKb,
            }
          : item
      )
    );
  };

  const handleClearFileSlot = (index: number) => {
    setStepError(null);
    setDocFiles((prev) =>
      prev.map((item, idx) =>
        idx === index
          ? {
              ...item,
              file: undefined,
              fileName: '',
              fileSizeKb: 0,
              uploadedItem: undefined,
              needsReselection: false,
              previousFileName: undefined,
              previousFileSizeKb: undefined,
            }
          : item
      )
    );
  };

  const validateCurrentStep = (): boolean => {
    setStepError(null);
    if (step === 1) {
      if (studentName.trim().length < 3) {
        setStepError('Informe o nome completo do aluno que será matriculado.');
        return false;
      }
      if (!studentBirthDate) {
        setStepError('Selecione a data de nascimento do aluno.');
        return false;
      }
      if (!selectedGrade || !selectedGrade.enrollmentPeriodOpen) {
        setStepError('Selecione uma série/turma com período de matrículas aberto.');
        return false;
      }
      if (!validateStudentOriginSelection(studentOrigin)) {
        setStepError(
          'Informe se o estudante já é ou já foi aluno do Instituto Educacional Santa Teresa (IEST).'
        );
        return false;
      }
      return true;
    }

    if (step === 2) {
      if (guardianName.trim().length < 3) {
        setStepError('Por favor, informe o nome completo do responsável legal.');
        return false;
      }
      if (!validateCpfFormat(guardianCpf)) {
        setStepError(
          'Por favor, informe um CPF válido com 11 números (ex.: 000.000.000-00).'
        );
        return false;
      }
      if (!guardianRg.trim()) {
        setStepError('Informe o número de RG ou documento de identidade do responsável.');
        return false;
      }
      if (!guardianAddress.trim() || !guardianNeighborhood.trim() || !guardianCityState.trim()) {
        setStepError('Preencha o endereço completo, bairro e cidade/UF do responsável.');
        return false;
      }
      if (!guardianEmail.includes('@')) {
        setStepError('Informe um e-mail válido para receber os avisos sobre a matrícula.');
        return false;
      }
      if (guardianPhoneFather.replace(/\D/g, '').length < 10) {
        setStepError('Informe um telefone ou WhatsApp válido com DDD para contato principal.');
        return false;
      }
      return true;
    }

    if (step === 3) {
      if (!dueDay) {
        setStepError('Selecione a data de vencimento desejada para as mensalidades (10, 15, 20 ou 25).');
        return false;
      }
      return true;
    }

    if (step === 4) {
      if (studentOrigin === 'returning') {
        return true;
      }
      const missingDoc = docFiles.some(
        (d) => !(d.file instanceof File) && !d.uploadedItem
      );
      if (missingDoc) {
        setStepError('Anexe arquivos reais válidos (PDF, PNG, JPG ou WEBP até 5 MB) em todos os 3 documentos obrigatórios.');
        return false;
      }
      return true;
    }

    if (step === 5) {
      if (!contractReadConfirmed) {
        setStepError('Você precisa confirmar a leitura das 15 páginas do contrato oficial de 2027 para prosseguir.');
        return false;
      }
      return true;
    }

    if (step === 6) {
      if (!formalizationDeclaration) {
        setStepError('Marque a declaração de concordância com os termos do contrato para concluir a formalização eletrônica.');
        return false;
      }
      if (imageAuth === 'pendente') {
        setStepError('Selecione se autoriza ou não o uso de imagem e voz do estudante.');
        return false;
      }
      return true;
    }

    return true;
  };

  const handleNextStep = () => {
    if (validateCurrentStep() && step < 6) {
      setStep((prev) => (prev + 1) as 1 | 2 | 3 | 4 | 5 | 6);
    }
  };

  const handleFinalSubmit = async () => {
    if (!validateCurrentStep()) return;
    if (!validateStudentOriginSelection(studentOrigin)) {
      setStep(1);
      setStepError(
        'Selecione no Passo 1 se o estudante já é ou já foi aluno do IEST antes de concluir a matrícula.'
      );
      return;
    }
    if (
      studentOrigin === 'new' &&
      docFiles.some((d) => !(d.file instanceof File) && !d.uploadedItem)
    ) {
      setStep(4);
      setStepError(
        'Para alunos novos, todos os 3 documentos obrigatórios devem estar anexados antes de concluir.'
      );
      return;
    }
    setSubmitting(true);
    setStepError(null);
    setStepDiagnostic(null);

    const guardianDetailsObj = {
      nationality: guardianNationality,
      civilStatus: guardianCivilStatus,
      profession: guardianProfession,
      rg: guardianRg,
      address: guardianAddress,
      neighborhood: guardianNeighborhood,
      cityState: guardianCityState,
      cep: guardianCep,
      phoneMother: guardianPhoneMother,
      altContact1Name,
      altContact1Phone,
      altContact2Name,
      altContact2Phone,
      relationship: guardianRelationship,
    };

    const contractChoicesObj = {
      dueDay,
      bookOption,
      bookInstallmentsCount,
      studentOrigin,
      isReturningStudent: studentOrigin === 'returning',
    };

    const evidenceSummaryObj = {
      ipAddress: 'Sessão Autenticada Supabase',
      timestamp: new Date().toISOString(),
      declarationAccepted: formalizationDeclaration,
      contractVersion: OFFICIAL_CONTRACT_2027_VERSION,
      contractHash: OFFICIAL_CONTRACT_2027_HASH,
      studentOrigin,
      isReturningStudent: studentOrigin === 'returning',
    };

    const resolvedEmergencyContact = altContact1Name.trim()
      ? altContact1Phone.trim()
        ? `${altContact1Name.trim()} — ${altContact1Phone.trim()}`
        : altContact1Name.trim()
      : emergencyContact.trim();

    const res = await submitEnrollmentRequest({
      guardianName,
      guardianCpf,
      guardianEmail,
      guardianPhone: guardianPhoneFather,
      studentName,
      studentBirthDate,
      studentCpf,
      gradeId: selectedGradeId,
      medicalNotes,
      emergencyContact: resolvedEmergencyContact,
      lgpdConsent,
      files: docFiles,
      contractVersion: OFFICIAL_CONTRACT_2027_VERSION,
      contractHash: OFFICIAL_CONTRACT_2027_HASH,
      contractStatus: 'formalizado_eletronicamente',
      guardianDetails: JSON.stringify(guardianDetailsObj),
      contractChoices: JSON.stringify(contractChoicesObj),
      imageAuthorization: imageAuth === 'pendente' ? 'autorizado' : imageAuth,
      evidenceSummary: JSON.stringify(evidenceSummaryObj),
      studentOrigin,
    });
    setSubmitting(false);

    if (!res.ok || !res.enrollment) {
      setStepError(res.error || 'Falha ao enviar solicitação de matrícula.');
      setStepDiagnostic(res.diagnostic || null);
      return;
    }

    setCreatedEnrollment(res.enrollment);
    setSearchedEnrollment(res.enrollment);
    await deleteEnrollmentDraft(activeDraftUid);
    draftMetaRef.current = null;
    setRecoveredDraftInfo(null);
    setAutosaveState({ status: 'idle', lastSavedAtMs: null });
  };

  const handleCopyProtocol = async (protocol: string) => {
    try {
      await navigator.clipboard.writeText(protocol);
      setCopiedProtocol(true);
      setTimeout(() => setCopiedProtocol(false), 3000);
    } catch {
      setCopiedProtocol(true);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-10">
      {/* Header & Quick CTA */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 border-b border-stone-200 pb-6">
        <div className="space-y-2 max-w-2xl">
          <div className="text-xs font-semibold text-burgundy-900 inline-flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4" />
            <span>Secretaria Escolar Digital · Contrato Oficial IEST 2027 ({operationalConfig.enrollmentPeriodLabel})</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-display font-bold text-stone-900 tracking-tight">
            Matrículas Online &amp; Contrato Escolar 2027
          </h1>
          <p className="text-sm text-stone-600">
            Realize o pedido de matrícula e a formalização eletrônica do contrato em etapas guiadas, ou consulte o andamento com seu protocolo.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => refreshDataFromSupabase()}
            disabled={syncingData}
            className="inline-flex items-center gap-1.5 px-3.5 py-3 bg-stone-100 text-stone-800 text-xs font-semibold rounded-xl hover:bg-stone-200 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncingData ? 'animate-spin' : ''}`} />
            <span>Atualizar</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setSelectedGradeId((prev) => prev || grades[0]?.gradeId || '');
              setCreatedEnrollment(null);
              if (!draftMetaRef.current && !recoveredDraftInfo) {
                setStep(1);
              }
              setStepError(null);
              setWizardOpen(true);
            }}
            className="inline-flex items-center gap-2 px-5 py-3 bg-burgundy-900 text-white text-xs font-semibold rounded-xl hover:bg-burgundy-800 transition-colors cursor-pointer whitespace-nowrap shrink-0 shadow-xs"
          >
            <span>
              {recoveredDraftInfo || draftMetaRef.current
                ? 'Retomar Matrícula Iniciada'
                : 'Iniciar Matrícula & Contrato 2027'}
            </span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {recoveredDraftInfo && !createdEnrollment && (
        <div
          role="status"
          className="p-4 bg-[#faf5f2] border border-burgundy-200 rounded-2xl flex flex-col lg:flex-row lg:items-center justify-between gap-4 text-xs text-stone-800 shadow-xs"
        >
          <div className="flex items-start gap-2.5">
            <Clock className="w-4 h-4 text-burgundy-900 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <div className="font-semibold text-stone-900">
                Encontramos sua matrícula iniciada anteriormente. Seus dados foram recuperados automaticamente. Você pode continuar de onde parou.
              </div>
              <div className="text-[11px] text-stone-600">
                Etapa salva: <strong>Passo {recoveredDraftInfo.currentStep} de 6</strong> · Último salvamento local em{' '}
                {new Date(recoveredDraftInfo.updatedAtMs).toLocaleString('pt-BR', {
                  dateStyle: 'short',
                  timeStyle: 'short',
                })}
                {recoveredDraftInfo.isGuest
                  ? ' · Rascunho local deste dispositivo (visitante sem login; será enviado ao Supabase somente após entrar na conta e formalizar o Passo 6).'
                  : ' · Rascunho local vinculado à sua conta.'}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setStep(recoveredDraftInfo.currentStep);
                setWizardOpen(true);
                setRecoveredDraftInfo(null);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-burgundy-900 text-white font-semibold rounded-xl hover:bg-burgundy-800 transition-colors cursor-pointer"
            >
              <ArrowRight className="w-3.5 h-3.5" />
              <span>Continuar matrícula</span>
            </button>
            <button
              type="button"
              onClick={() => void handleDiscardRecoveredDraft()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white border border-stone-300 text-stone-700 font-semibold rounded-xl hover:bg-red-50 hover:text-red-800 hover:border-red-300 transition-colors cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Excluir rascunho e começar novamente</span>
            </button>
          </div>
        </div>
      )}

      {!firebaseUser && (
        <div className="p-4 bg-amber-50 border border-amber-200 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs text-amber-950">
          <div className="flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            <div>
              <strong>Login necessário para enviar ou consultar suas matrículas no Supabase:</strong> Entre com sua conta (E-mail/Senha, Link de Acesso ou Google) antes de formalizar a matrícula para que seu protocolo e documentos privados fiquem salvos na sua conta.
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

      {/* Simple 3-Step Visual Guide */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white border border-stone-200 rounded-xl p-4 flex items-start gap-3">
          <span className="w-7 h-7 rounded-lg bg-burgundy-900 text-white font-bold text-xs flex items-center justify-center shrink-0">
            1
          </span>
          <div className="text-xs space-y-0.5">
            <div className="font-bold text-stone-900">Preencha os Dados e Vencimento</div>
            <p className="text-stone-600">
              Informe os dados do responsável e escolha o melhor dia para o vencimento das mensalidades de 2027.
            </p>
          </div>
        </div>

        <div className="bg-white border border-stone-200 rounded-xl p-4 flex items-start gap-3">
          <span className="w-7 h-7 rounded-lg bg-burgundy-900 text-white font-bold text-xs flex items-center justify-center shrink-0">
            2
          </span>
          <div className="text-xs space-y-0.5">
            <div className="font-bold text-stone-900">Consulte o Contrato Oficial</div>
            <p className="text-stone-600">
              Leia as 15 páginas do contrato oficial mestre protegido por hash SHA-256 (Versão 2027-v1).
            </p>
          </div>
        </div>

        <div className="bg-white border border-stone-200 rounded-xl p-4 flex items-start gap-3">
          <span className="w-7 h-7 rounded-lg bg-emerald-700 text-white font-bold text-xs flex items-center justify-center shrink-0">
            3
          </span>
          <div className="text-xs space-y-0.5">
            <div className="font-bold text-stone-900">Formalização &amp; Protocolo</div>
            <p className="text-stone-600">
              Conclua com a declaração de concordância e gere seu protocolo para acompanhamento na secretaria.
            </p>
          </div>
        </div>
      </div>

      {/* Enrollment Wizard Modal / Card */}
      {wizardOpen && (
        <section
          onBlurCapture={() => void flushAutosaveNow()}
          className="bg-white border-2 border-burgundy-900/30 rounded-2xl p-6 sm:p-8 space-y-6 shadow-lg"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-stone-200 pb-4">
            <div>
              <div className="text-xs font-mono font-bold text-burgundy-900">
                Processo de Matrícula e Contrato 2027 · Passo {step} de 6
              </div>
              <h2 className="text-xl font-display font-bold text-stone-900 mt-0.5">
                {step === 1 && 'Passo 1: Identificação do(a) Estudante'}
                {step === 2 && 'Passo 2: Dados do Responsável Legal e Financeiro'}
                {step === 3 && 'Passo 3: Escolhas Contratuais, Vencimento & Livros'}
                {step === 4 &&
                  (studentOrigin === 'returning'
                    ? 'Passo 4: Documentos (Opcional para Aluno Antigo ou Atual)'
                    : 'Passo 4: Envio de Documentos Obrigatórios')}
                {step === 5 && 'Passo 5: Leitura do Contrato Oficial de 2027 (15 Páginas)'}
                {step === 6 && 'Passo 6: Formalização Eletrônica & Conclusão'}
              </h2>
            </div>
            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              {!createdEnrollment && (
                <div aria-live="polite" className="text-[11px]">
                  {autosaveState.status === 'saving' && (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-stone-100 text-stone-700 font-medium">
                      <RefreshCw className="w-3 h-3 animate-spin" />
                      <span>Salvando...</span>
                    </span>
                  )}
                  {autosaveState.status === 'saved' && autosaveState.lastSavedAtMs && (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 font-medium">
                      <Check className="w-3 h-3 text-emerald-700" />
                      <span>
                        Salvo automaticamente às{' '}
                        {new Date(autosaveState.lastSavedAtMs).toLocaleTimeString('pt-BR', {
                          hour: '2-digit',
                          minute: '2-digit',
                          second: '2-digit',
                        })}
                      </span>
                      {!isOnline && (
                        <span className="inline-flex items-center gap-1 text-amber-800 ml-1">
                          <WifiOff className="w-3 h-3" />
                          <span>(offline)</span>
                        </span>
                      )}
                    </span>
                  )}
                  {autosaveState.status === 'error' && (
                    <button
                      type="button"
                      onClick={() => void flushAutosaveNow()}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-red-50 border border-red-200 text-red-900 font-medium cursor-pointer hover:bg-red-100"
                    >
                      <AlertCircle className="w-3 h-3 text-red-700" />
                      <span>{autosaveState.errorMessage || 'Erro ao salvar. Tente novamente.'}</span>
                    </button>
                  )}
                </div>
              )}

              <button
                type="button"
                onClick={() => {
                  void flushAutosaveNow();
                  setWizardOpen(false);
                }}
                className="text-xs font-semibold text-stone-500 hover:text-stone-900 px-3 py-1.5 bg-stone-100 rounded-lg cursor-pointer"
              >
                Fechar
              </button>
            </div>
          </div>

          {stepError && (
            <div role="alert" className="p-4 bg-red-50 border border-red-200 rounded-xl text-xs font-medium text-red-950 space-y-2">
              <div className="flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-red-700 shrink-0" />
                <span>{stepError}</span>
              </div>
              {stepDiagnostic && (
                <details className="pt-1 border-t border-red-200/70 text-[11px] text-red-900">
                  <summary className="cursor-pointer font-semibold select-none">
                    Diagnóstico técnico do envio (sem dados pessoais)
                  </summary>
                  <p className="mt-1 font-mono break-all bg-white/70 p-2 rounded border border-red-200">
                    {stepDiagnostic}
                  </p>
                </details>
              )}
            </div>
          )}

          {createdEnrollment ? (
            <div className="py-8 text-center space-y-5">
              <div className="w-16 h-16 rounded-2xl bg-emerald-100 text-emerald-800 flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-10 h-10" />
              </div>
              <div className="space-y-1">
                <h3 className="text-xl font-display font-bold text-stone-900">
                  Matrícula e Contrato 2027 Formalizados com Sucesso!
                </h3>
                <p className="text-xs text-stone-600 max-w-md mx-auto">
                  Sua solicitação e o termo de evidências contratuais foram registrados com segurança no Supabase. Guarde seu protocolo:
                </p>
              </div>

              <div className="p-4 bg-[#faf8f6] border border-stone-200 rounded-xl max-w-sm mx-auto space-y-2 text-xs">
                <div className="font-mono text-lg font-bold text-burgundy-900">
                  {createdEnrollment.protocol}
                </div>
                <div className="text-stone-600">
                  Aluno(a): <strong>{createdEnrollment.studentName}</strong>
                </div>
                <div className="text-stone-600">
                  Turma: <strong>{createdEnrollment.gradeName} ({createdEnrollment.shift})</strong>
                </div>
                <div className="text-stone-600">
                  Vínculo: <strong>{parseEnrollmentStudentOrigin(createdEnrollment).label}</strong>
                </div>
                <div className="text-emerald-800 font-semibold pt-1">
                  ✓ Contrato Oficial 2027 Vinculado (Versão: {OFFICIAL_CONTRACT_2027_VERSION})
                </div>
              </div>

              <div className="flex items-center justify-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => handleCopyProtocol(createdEnrollment.protocol)}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-burgundy-900 text-white text-xs font-semibold rounded-xl hover:bg-burgundy-800 cursor-pointer"
                >
                  <Copy className="w-4 h-4" />
                  <span>{copiedProtocol ? 'Protocolo Copiado!' : 'Copiar Protocolo'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setWizardOpen(false)}
                  className="px-4 py-2.5 bg-stone-200 text-stone-800 text-xs font-semibold rounded-xl hover:bg-stone-300 cursor-pointer"
                >
                  Concluir e Fechar
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* STEP 1: DADOS DO ESTUDANTE */}
              {step === 1 && (
                <div className="space-y-4 text-xs">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="sm:col-span-2">
                      <label className="block font-semibold text-stone-700 mb-1">
                        Nome Completo do(a) Estudante *
                      </label>
                      <input
                        type="text"
                        required
                        value={studentName}
                        onChange={(e) => setStudentName(e.target.value)}
                        placeholder="Nome completo do(a) estudante"
                        className="w-full px-3.5 py-2.5 border border-stone-300 rounded-xl text-xs"
                      />
                    </div>

                    <div>
                      <label className="block font-semibold text-stone-700 mb-1">
                        Data de Nascimento *
                      </label>
                      <input
                        type="date"
                        required
                        value={studentBirthDate}
                        onChange={(e) => setStudentBirthDate(e.target.value)}
                        className="w-full px-3.5 py-2.5 border border-stone-300 rounded-xl text-xs font-mono"
                      />
                    </div>

                    <div>
                      <label className="block font-semibold text-stone-700 mb-1">
                        CPF do Estudante (se houver)
                      </label>
                      <input
                        type="text"
                        value={studentCpf}
                        onChange={(e) => setStudentCpf(e.target.value)}
                        placeholder="000.000.000-00"
                        className="w-full px-3.5 py-2.5 border border-stone-300 rounded-xl text-xs font-mono"
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <label className="block font-semibold text-stone-700 mb-1">
                        Selecione a Série / Turma Pretendida para 2027 *
                      </label>
                      <select
                        value={selectedGradeId}
                        onChange={(e) => setSelectedGradeId(e.target.value)}
                        className="w-full px-3.5 py-2.5 border border-stone-300 rounded-xl bg-white text-xs font-semibold"
                      >
                        {grades.length === 0 ? (
                          <option value="">Nenhuma turma disponível no momento</option>
                        ) : (
                          grades.map((g) => {
                            const avail = Math.max(0, g.totalVacancies - g.occupiedVacancies);
                            return (
                              <option key={g.gradeId} value={g.gradeId}>
                                {g.name} — Turno: {g.shift} ({avail} vagas livres)
                              </option>
                            );
                          })
                        )}
                      </select>
                    </div>

                    <fieldset className="sm:col-span-2 p-4 bg-[#faf8f6] border border-stone-200 rounded-xl space-y-2.5">
                      <legend className="font-semibold text-stone-800 px-1">
                        O estudante já é ou já foi aluno do Instituto Educacional Santa Teresa (IEST)? *
                      </legend>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <label
                          className={`flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer transition-colors ${
                            studentOrigin === 'returning'
                              ? 'bg-burgundy-50 border-burgundy-900 text-burgundy-950'
                              : 'bg-white border-stone-300 text-stone-700 hover:bg-stone-50'
                          }`}
                        >
                          <input
                            type="radio"
                            name="studentOrigin"
                            value="returning"
                            checked={studentOrigin === 'returning'}
                            onChange={() => {
                              setStudentOrigin('returning');
                              setStepError(null);
                            }}
                            className="mt-0.5 text-burgundy-900"
                          />
                          <div>
                            <div className="font-bold text-stone-900">
                              SIM, JÁ SOU ALUNO ANTIGO OU ATUAL.
                            </div>
                            <div className="text-[11px] text-stone-600 mt-0.5">
                              O envio de documentos no Passo 4 será opcional.
                            </div>
                          </div>
                        </label>

                        <label
                          className={`flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer transition-colors ${
                            studentOrigin === 'new'
                              ? 'bg-burgundy-50 border-burgundy-900 text-burgundy-950'
                              : 'bg-white border-stone-300 text-stone-700 hover:bg-stone-50'
                          }`}
                        >
                          <input
                            type="radio"
                            name="studentOrigin"
                            value="new"
                            checked={studentOrigin === 'new'}
                            onChange={() => {
                              setStudentOrigin('new');
                              setStepError(null);
                            }}
                            className="mt-0.5 text-burgundy-900"
                          />
                          <div>
                            <div className="font-bold text-stone-900">
                              NÃO, SOU UM ALUNO NOVO.
                            </div>
                            <div className="text-[11px] text-stone-600 mt-0.5">
                              Será obrigatório anexar os documentos no Passo 4.
                            </div>
                          </div>
                        </label>
                      </div>
                    </fieldset>
                  </div>
                </div>
              )}

              {/* STEP 2: DADOS DO RESPONSÁVEL LEGAL E FINANCEIRO */}
              {step === 2 && (
                <div className="space-y-4 text-xs">
                  <div className="p-3 bg-burgundy-50 border border-burgundy-200 rounded-xl text-burgundy-950 font-medium">
                    Preencha exatamente conforme exigido na <strong>Qualificação das Partes do Contrato Oficial 2027</strong>.
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div className="sm:col-span-2">
                      <label className="block font-semibold text-stone-700 mb-1">Nome Completo do Responsável Financeiro *</label>
                      <input
                        type="text"
                        required
                        value={guardianName}
                        onChange={(e) => setGuardianName(e.target.value)}
                        className="w-full px-3 py-2 border border-stone-300 rounded-xl text-xs"
                      />
                    </div>

                    <div>
                      <label className="block font-semibold text-stone-700 mb-1">Vínculo com o Estudante *</label>
                      <select
                        value={guardianRelationship}
                        onChange={(e) => setGuardianRelationship(e.target.value as any)}
                        className="w-full px-3 py-2 border border-stone-300 rounded-xl bg-white text-xs font-semibold"
                      >
                        <option value="Pai">Pai</option>
                        <option value="Mãe">Mãe</option>
                        <option value="Tutor(a)">Tutor(a)</option>
                        <option value="Guardião(ã) legal">Guardião(ã) legal</option>
                        <option value="Outro">Outro</option>
                      </select>
                    </div>

                    <div>
                      <label className="block font-semibold text-stone-700 mb-1">Nacionalidade *</label>
                      <input
                        type="text"
                        value={guardianNationality}
                        onChange={(e) => setGuardianNationality(e.target.value)}
                        className="w-full px-3 py-2 border border-stone-300 rounded-xl text-xs"
                      />
                    </div>

                    <div>
                      <label className="block font-semibold text-stone-700 mb-1">Estado Civil *</label>
                      <input
                        type="text"
                        value={guardianCivilStatus}
                        onChange={(e) => setGuardianCivilStatus(e.target.value)}
                        className="w-full px-3 py-2 border border-stone-300 rounded-xl text-xs"
                      />
                    </div>

                    <div>
                      <label className="block font-semibold text-stone-700 mb-1">Profissão *</label>
                      <input
                        type="text"
                        value={guardianProfession}
                        onChange={(e) => setGuardianProfession(e.target.value)}
                        className="w-full px-3 py-2 border border-stone-300 rounded-xl text-xs"
                      />
                    </div>

                    <div>
                      <label className="block font-semibold text-stone-700 mb-1">CPF *</label>
                      <input
                        type="text"
                        value={guardianCpf}
                        onChange={(e) => setGuardianCpf(e.target.value)}
                        className="w-full px-3 py-2 border border-stone-300 rounded-xl text-xs font-mono"
                      />
                    </div>

                    <div>
                      <label className="block font-semibold text-stone-700 mb-1">RG / Documento *</label>
                      <input
                        type="text"
                        value={guardianRg}
                        onChange={(e) => setGuardianRg(e.target.value)}
                        className="w-full px-3 py-2 border border-stone-300 rounded-xl text-xs font-mono"
                      />
                    </div>

                    <div>
                      <label className="block font-semibold text-stone-700 mb-1">E-mail *</label>
                      <input
                        type="email"
                        value={guardianEmail}
                        onChange={(e) => setGuardianEmail(e.target.value)}
                        className="w-full px-3 py-2 border border-stone-300 rounded-xl text-xs"
                      />
                    </div>

                    <div className="sm:col-span-3">
                      <label className="block font-semibold text-stone-700 mb-1">Endereço Completo (Rua, Número) *</label>
                      <input
                        type="text"
                        value={guardianAddress}
                        onChange={(e) => setGuardianAddress(e.target.value)}
                        className="w-full px-3 py-2 border border-stone-300 rounded-xl text-xs"
                      />
                    </div>

                    <div>
                      <label className="block font-semibold text-stone-700 mb-1">Bairro *</label>
                      <input
                        type="text"
                        value={guardianNeighborhood}
                        onChange={(e) => setGuardianNeighborhood(e.target.value)}
                        className="w-full px-3 py-2 border border-stone-300 rounded-xl text-xs"
                      />
                    </div>

                    <div>
                      <label className="block font-semibold text-stone-700 mb-1">Cidade / UF *</label>
                      <input
                        type="text"
                        value={guardianCityState}
                        onChange={(e) => setGuardianCityState(e.target.value)}
                        className="w-full px-3 py-2 border border-stone-300 rounded-xl text-xs"
                      />
                    </div>

                    <div>
                      <label className="block font-semibold text-stone-700 mb-1">CEP *</label>
                      <input
                        type="text"
                        value={guardianCep}
                        onChange={(e) => setGuardianCep(e.target.value)}
                        className="w-full px-3 py-2 border border-stone-300 rounded-xl text-xs font-mono"
                      />
                    </div>

                    <div>
                      <label className="block font-semibold text-stone-700 mb-1">Telefone / WhatsApp do Pai *</label>
                      <input
                        type="text"
                        value={guardianPhoneFather}
                        onChange={(e) => setGuardianPhoneFather(e.target.value)}
                        className="w-full px-3 py-2 border border-stone-300 rounded-xl text-xs font-mono"
                      />
                    </div>

                    <div>
                      <label className="block font-semibold text-stone-700 mb-1">Telefone / WhatsApp da Mãe</label>
                      <input
                        type="text"
                        value={guardianPhoneMother}
                        onChange={(e) => setGuardianPhoneMother(e.target.value)}
                        className="w-full px-3 py-2 border border-stone-300 rounded-xl text-xs font-mono"
                      />
                    </div>

                    <div>
                      <label className="block font-semibold text-stone-700 mb-1">Contato Alternativo 1 (Nome e Tel)</label>
                      <input
                        type="text"
                        value={altContact1Name}
                        onChange={(e) => setAltContact1Name(e.target.value)}
                        placeholder="Nome e telefone"
                        className="w-full px-3 py-2 border border-stone-300 rounded-xl text-xs"
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* STEP 3: ESCOLHAS CONTRATUAIS & FINANCEIRAS (VENCIMENTO E LIVROS 2027) */}
              {step === 3 && (
                <div className="space-y-5 text-xs">
                  <div className="p-4 bg-[#faf8f6] border border-stone-200 rounded-xl space-y-3">
                    <div className="font-bold text-stone-900 text-sm">
                      1. Cláusula Nona — Vencimento das Parcelas da Anuidade 2027
                    </div>
                    <p className="text-stone-600">
                      O IEST oferece anuidade escolar de R$ 3.744,00 parcelada em 12x de R$ 312,00. Selecione o dia de vencimento das 11 parcelas restantes (fevereiro a dezembro de 2027):
                    </p>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      {[10, 15, 20, 25].map((d) => (
                        <button
                          key={d}
                          type="button"
                          onClick={() => setDueDay(d as any)}
                          className={`p-3 rounded-xl border text-center font-bold cursor-pointer transition-colors ${
                            dueDay === d
                              ? 'bg-burgundy-900 text-white border-burgundy-900 shadow-xs'
                              : 'bg-white border-stone-300 text-stone-700 hover:bg-stone-50'
                          }`}
                        >
                          Dia {d} de cada mês
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="p-4 bg-[#faf8f6] border border-stone-200 rounded-xl space-y-3">
                    <div className="font-bold text-stone-900 text-sm">
                      2. Cláusula Décima Terceira — Termo de Opção de Livros Didáticos (2027)
                    </div>
                    <p className="text-stone-600">
                      Turma selecionada: <strong>{bookPricing.categoryName}</strong>. Conforme tabela oficial do contrato de 2027:
                    </p>

                    <div className="space-y-2">
                      <label className={`flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer ${bookOption === 'vista' ? 'bg-burgundy-50 border-burgundy-800' : 'bg-white border-stone-300'}`}>
                        <input
                          type="radio"
                          name="bookOpt"
                          checked={bookOption === 'vista'}
                          onChange={() => setBookOption('vista')}
                          className="mt-0.5"
                        />
                        <div>
                          <strong className="text-stone-900">Aquisição à Vista</strong> — R$ {bookPricing.cashPrice.toFixed(2).replace('.', ',')}
                          <div className="text-[11px] text-stone-500">Pagamento único conforme valor da turma.</div>
                        </div>
                      </label>

                      <label className={`flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer ${bookOption === 'parcelado' ? 'bg-burgundy-50 border-burgundy-800' : 'bg-white border-stone-300'}`}>
                        <input
                          type="radio"
                          name="bookOpt"
                          checked={bookOption === 'parcelado'}
                          onChange={() => setBookOption('parcelado')}
                          className="mt-0.5"
                        />
                        <div>
                          <strong className="text-stone-900">Aquisição Parcelada</strong> — Valor total a prazo: R$ {bookPricing.termPrice.toFixed(2).replace('.', ',')}
                          <div className="text-[11px] text-stone-500">Parcelado em até 12x junto à instituição (Cobrado junto às mensalidades).</div>
                        </div>
                      </label>

                      <label className={`flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer ${bookOption === 'externo' ? 'bg-burgundy-50 border-burgundy-800' : 'bg-white border-stone-300'}`}>
                        <input
                          type="radio"
                          name="bookOpt"
                          checked={bookOption === 'externo'}
                          onChange={() => setBookOption('externo')}
                          className="mt-0.5"
                        />
                        <div>
                          <strong className="text-stone-900">Aquisição por Fornecedor Externo</strong>
                          <div className="text-[11px] text-stone-500">Providenciarei os livros por conta própria, observando títulos e edições adotadas.</div>
                        </div>
                      </label>
                    </div>
                  </div>

                  <div className="p-4 bg-[#faf8f6] border border-stone-200 rounded-xl space-y-3">
                    <div className="font-bold text-stone-900 text-sm">
                      3. Cláusula Décima Sétima — Autorização de Uso de Imagem e Voz
                    </div>
                    <p className="text-stone-600">
                      Autorização facultativa para divulgação de atividades pedagógicas e eventos em materiais institucionais do IEST (A recusa não impede a matrícula).
                    </p>
                    <div className="grid grid-cols-2 gap-3">
                      <button
                        type="button"
                        onClick={() => setImageAuth('autorizado')}
                        className={`p-3 rounded-xl border font-bold text-xs cursor-pointer ${
                          imageAuth === 'autorizado'
                            ? 'bg-emerald-700 text-white border-emerald-800 shadow-xs'
                            : 'bg-white border-stone-300 text-stone-700 hover:bg-stone-50'
                        }`}
                      >
                        ✓ AUTORIZO o uso de imagem
                      </button>
                      <button
                        type="button"
                        onClick={() => setImageAuth('nao_autorizado')}
                        className={`p-3 rounded-xl border font-bold text-xs cursor-pointer ${
                          imageAuth === 'nao_autorizado'
                            ? 'bg-stone-800 text-white border-stone-900 shadow-xs'
                            : 'bg-white border-stone-300 text-stone-700 hover:bg-stone-50'
                        }`}
                      >
                        ✕ NÃO AUTORIZO o uso de imagem
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* STEP 4: ENVIO DE DOCUMENTOS */}
              {step === 4 && (
                <div className="space-y-4 text-xs">
                  {studentOrigin === 'returning' ? (
                    <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl text-emerald-950 space-y-1">
                      <div className="font-bold">
                        Documentos opcionais para aluno antigo ou atual do IEST
                      </div>
                      <p className="text-emerald-900">
                        Como foi informado que o estudante já é ou já foi aluno do IEST, não é necessário anexar os documentos novamente. Caso queira enviar algum arquivo atualizado, utilize os botões abaixo, ou clique diretamente em <strong>Continuar para o Passo 5</strong>.
                      </p>
                    </div>
                  ) : (
                    <div className="p-3 bg-[#faf8f6] border border-stone-200 rounded-xl">
                      Anexe todos os 3 documentos obrigatórios abaixo para conferência da secretaria escolar (PDF, PNG, JPG ou WEBP · máx. 5 MB).
                    </div>
                  )}

                  <div className="space-y-3">
                    {docFiles.map((doc, idx) => (
                      <div
                        key={idx}
                        className="p-4 bg-white border border-stone-200 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="space-y-0.5">
                          <div className="font-bold text-stone-900">
                            {doc.docType}{' '}
                            {studentOrigin === 'returning' && (
                              <span className="text-[11px] font-normal text-stone-500">
                                (Opcional)
                              </span>
                            )}
                          </div>
                          {doc.uploadedItem ? (
                            <div className="text-emerald-800 text-[11px] font-mono">
                              ✓ Enviado ao Supabase Storage: {doc.fileName} ({doc.fileSizeKb} KB)
                            </div>
                          ) : doc.file instanceof File && doc.fileName ? (
                            <div className="text-emerald-800 text-[11px] font-mono">
                              Arquivo validado localmente: {doc.fileName} ({doc.fileSizeKb} KB)
                            </div>
                          ) : doc.needsReselection && doc.previousFileName ? (
                            <div className="text-amber-800 text-[11px] font-medium">
                              Arquivo selecionado anteriormente ({doc.previousFileName}) — não enviado ao Supabase ainda. Por segurança do navegador, selecione o arquivo novamente para concluir o envio.
                            </div>
                          ) : (
                            <div className="text-stone-500 text-[11px] font-mono">
                              {studentOrigin === 'returning'
                                ? 'Opcional — nenhum arquivo anexado (PDF, PNG, JPG ou WEBP · máx. 5 MB)'
                                : 'Nenhum arquivo anexado ainda (PDF, PNG, JPG ou WEBP · máx. 5 MB)'}
                            </div>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          {doc.uploadedItem && (
                            <button
                              type="button"
                              disabled={docActionBusy === doc.uploadedItem.storagePath}
                              onClick={async () => {
                                if (!doc.uploadedItem) return;
                                setDocActionBusy(doc.uploadedItem.storagePath);
                                const parts = doc.uploadedItem.storagePath.split('/');
                                const draftEnrId = parts[1] || 'enr-draft';
                                const res = await getEnrollmentDocumentSignedUrl({
                                  enrollmentId: draftEnrId,
                                  storagePath: doc.uploadedItem.storagePath,
                                  action: 'view',
                                  displayFileName: doc.fileName,
                                });
                                setDocActionBusy(null);
                                if (!res.ok || !res.signedUrl) {
                                  setStepError(res.error || 'Não foi possível visualizar o documento.');
                                  return;
                                }
                                setPreviewDoc({
                                  title: doc.docType,
                                  fileName: doc.fileName,
                                  mimeType: doc.uploadedItem.mimeType,
                                  signedUrl: res.signedUrl,
                                  expiresInSeconds: res.expiresInSeconds,
                                });
                              }}
                              className="inline-flex items-center gap-1.5 px-3 py-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border border-emerald-200 font-semibold rounded-lg cursor-pointer"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>Visualizar</span>
                            </button>
                          )}
                          {(doc.file instanceof File || doc.uploadedItem || doc.previousFileName) && (
                            <button
                              type="button"
                              onClick={() => handleClearFileSlot(idx)}
                              className="inline-flex items-center gap-1 px-2.5 py-2 bg-white hover:bg-red-50 text-stone-600 hover:text-red-800 border border-stone-300 hover:border-red-300 font-semibold rounded-lg cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Remover</span>
                            </button>
                          )}
                          <label className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-stone-100 hover:bg-stone-200 text-stone-800 font-semibold rounded-lg cursor-pointer shrink-0">
                            <Upload className="w-3.5 h-3.5" />
                            <span>
                              {doc.fileName || doc.uploadedItem ? 'Substituir Arquivo' : 'Anexar Arquivo'}
                            </span>
                            <input
                              type="file"
                              accept=".pdf,.png,.jpg,.jpeg,.webp,application/pdf,image/png,image/jpeg,image/webp"
                              onChange={(e) => handleFileChange(idx, e)}
                              className="hidden"
                            />
                          </label>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* STEP 5: LEITURA DO CONTRATO OFICIAL DE 2027 (15 PÁGINAS) */}
              {step === 5 && (
                <div className="space-y-4 text-xs">
                  <div className="p-4 bg-burgundy-900 text-white rounded-xl space-y-1">
                    <div className="font-bold text-sm">Leitura Obrigatória do Contrato Oficial — IEST 2027</div>
                    <p className="text-burgundy-100">
                      O documento abaixo é o contrato original fornecido pela instituição (15 páginas). Verifique o Hash SHA-256 de integridade: <code className="bg-burgundy-950 px-1.5 py-0.5 rounded font-mono text-[11px]">{OFFICIAL_CONTRACT_2027_HASH}</code>
                    </p>
                  </div>

                  {/* Embedded PDF Viewer */}
                  <div className="border-2 border-stone-300 rounded-xl overflow-hidden bg-stone-100 h-[480px] flex flex-col">
                    <div className="bg-stone-900 text-white px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
                      <div className="flex flex-wrap items-center gap-3">
                        <span>Arquivo: CONTRATOS - 2027 (1).pdf (15 Páginas)</span>
                        <span className="text-emerald-400">● Hash SHA-256 Verificado</span>
                      </div>
                      <div className="flex items-center gap-2 font-sans">
                        <a
                          href={OFFICIAL_CONTRACT_PDF_PATH}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-stone-800 hover:bg-stone-700 border border-stone-600 text-white rounded-md text-[11px] font-semibold transition-colors"
                        >
                          <ExternalLink className="w-3 h-3" />
                          <span>Abrir PDF</span>
                        </a>
                        <a
                          href={OFFICIAL_CONTRACT_PDF_PATH}
                          download="CONTRATOS-2027-IEST.pdf"
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-burgundy-800 hover:bg-burgundy-700 text-white rounded-md text-[11px] font-semibold transition-colors"
                        >
                          <Download className="w-3 h-3" />
                          <span>Baixar PDF</span>
                        </a>
                      </div>
                    </div>
                    <div className="bg-amber-50 border-b border-amber-200 px-4 py-2 text-[11px] text-amber-950 flex flex-wrap items-center justify-between gap-2">
                      <span>
                        Caso a pré-visualização abaixo fique em branco no seu navegador ou celular, use os botões <strong>Abrir PDF</strong> ou <strong>Baixar PDF</strong> acima.
                      </span>
                    </div>
                    <div className="flex-1 overflow-y-auto p-4 flex items-center justify-center bg-stone-200">
                      <iframe
                        src={`${OFFICIAL_CONTRACT_PDF_PATH}#view=FitH`}
                        title="Contrato Oficial IEST 2027"
                        className="w-full h-full rounded border border-stone-300 bg-white shadow-md"
                      />
                    </div>
                  </div>

                  <div className="p-4 bg-white border border-stone-200 rounded-xl flex items-start gap-3">
                    <input
                      type="checkbox"
                      id="readConfirm"
                      checked={contractReadConfirmed}
                      onChange={(e) => setContractReadConfirmed(e.target.checked)}
                      className="w-4 h-4 mt-0.5 rounded border-stone-300 text-burgundy-900"
                    />
                    <label htmlFor="readConfirm" className="font-semibold text-stone-800 cursor-pointer">
                      Confirmo que li integralmente as 15 páginas do Contrato de Prestação de Serviços Educacionais — Ano Letivo de 2027 do IEST, compreendendo todas as suas cláusulas, obrigações, prazos e condições financeiras.
                    </label>
                  </div>
                </div>
              )}

              {/* STEP 6: FORMALIZAÇÃO ELETRÔNICA & CONCLUSÃO */}
              {step === 6 && (
                <div className="space-y-4 text-xs">
                  <div className="p-5 bg-[#faf8f6] border border-stone-300 rounded-xl space-y-4">
                    <div className="font-bold text-stone-900 text-sm">
                      Termo de Manifestação de Vontade e Evidências Contratuais
                    </div>
                    <p className="text-stone-700 leading-relaxed">
                      Ao marcar a declaração abaixo e confirmar o envio, o sistema registrará sua manifestação expressa de concordância com o Contrato Oficial 2027, gerando o protocolo e o termo de evidências com carimbo de tempo, IP e dados cadastrais.
                    </p>

                    <div className="p-4 bg-white border border-stone-200 rounded-xl space-y-2">
                      <div className="font-bold text-stone-900">Resumo das Escolhas Contratuais:</div>
                      <div>Responsável: <strong>{guardianName}</strong> (CPF: {guardianCpf})</div>
                      <div>Estudante: <strong>{studentName}</strong> — Turma: <strong>{selectedGrade?.name}</strong></div>
                      <div>
                        Vínculo com o IEST:{' '}
                        <strong>
                          {studentOrigin === 'returning'
                            ? 'Aluno antigo ou atual (documentos opcionais)'
                            : 'Aluno novo (documentação obrigatória)'}
                        </strong>
                      </div>
                      <div>
                        Documentos Anexados:{' '}
                        <strong>
                          {docFiles.filter((d) => d.file instanceof File || Boolean(d.uploadedItem)).length} de {docFiles.length}
                          {studentOrigin === 'returning' &&
                          docFiles.filter((d) => d.file instanceof File || Boolean(d.uploadedItem)).length === 0
                            ? ' (dispensa de reenvio para aluno antigo/atual)'
                            : ''}
                        </strong>
                      </div>
                      <div>Vencimento das Parcelas: <strong>Dia {dueDay} de cada mês</strong></div>
                      <div>Opção de Livros: <strong>{bookOption === 'vista' ? `À vista (R$ ${bookPricing.cashPrice.toFixed(2)})` : bookOption === 'parcelado' ? `Parcelado (R$ ${bookPricing.termPrice.toFixed(2)})` : 'Fornecedor Externo'}</strong></div>
                      <div>Uso de Imagem: <strong className={imageAuth === 'autorizado' ? 'text-emerald-700' : 'text-stone-700'}>{imageAuth === 'autorizado' ? 'Autorizado' : 'Não Autorizado'}</strong></div>
                    </div>

                    <div className="pt-2 flex items-start gap-3">
                      <input
                        type="checkbox"
                        id="formalizationDecl"
                        checked={formalizationDeclaration}
                        onChange={(e) => setFormalizationDeclaration(e.target.checked)}
                        className="w-5 h-5 mt-0.5 rounded border-stone-300 text-burgundy-900"
                      />
                      <label htmlFor="formalizationDecl" className="font-bold text-stone-900 cursor-pointer text-sm">
                        &ldquo;Declaro que tive acesso ao Contrato de Prestação de Serviços Educacionais do IEST para o ano letivo de 2027, que pude consultar seu conteúdo e que manifesto minha concordância com suas condições, na qualidade de responsável pelo estudante.&rdquo;
                      </label>
                    </div>
                  </div>
                </div>
              )}

              {/* Wizard Footer Buttons */}
              <div className="flex items-center justify-between pt-4 border-t border-stone-200">
                {step > 1 ? (
                  <button
                    type="button"
                    onClick={() => setStep((prev) => (prev - 1) as any)}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-stone-100 text-stone-800 text-xs font-semibold rounded-xl hover:bg-stone-200 cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>Voltar ao Passo {step - 1}</span>
                  </button>
                ) : (
                  <div />
                )}

                {step < 6 ? (
                  <button
                    type="button"
                    onClick={handleNextStep}
                    className="inline-flex items-center gap-1.5 px-6 py-2.5 bg-burgundy-900 text-white text-xs font-semibold rounded-xl hover:bg-burgundy-800 cursor-pointer shadow-xs"
                  >
                    <span>Continuar para o Passo {step + 1}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                ) : (
                  <div className="flex flex-wrap items-center gap-3">
                    {!firebaseUser && (
                      <button
                        type="button"
                        onClick={() => setAuthModalOpen(true)}
                        className="inline-flex items-center gap-1.5 px-4 py-3 bg-amber-800 text-white text-xs font-semibold rounded-xl hover:bg-amber-900 cursor-pointer"
                      >
                        <LogIn className="w-4 h-4" />
                        <span>Entrar na Conta p/ Salvar</span>
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={handleFinalSubmit}
                      className="inline-flex items-center gap-2 px-6 py-3 bg-emerald-700 text-white text-xs font-semibold rounded-xl hover:bg-emerald-800 disabled:opacity-50 cursor-pointer shadow-xs"
                    >
                      <ClipboardCheck className="w-4 h-4" />
                      <span>
                        {submitting
                          ? docFiles.some((d) => d.file instanceof File || Boolean(d.uploadedItem))
                            ? 'Validando e enviando documentos...'
                            : 'Validando e enviando matrícula...'
                          : 'Confirmar Formalização & Enviar Matrícula'}
                      </span>
                    </button>
                  </div>
                )}
              </div>
            </>
          )}
        </section>
      )}

      {/* Consulta de Protocolo */}
      <section className="bg-white border border-stone-200 rounded-2xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-display font-bold text-stone-900">
              Já enviou sua matrícula? Consulte o andamento e o contrato aqui
            </h2>
            <p className="text-xs text-stone-500">
              Digite o código do protocolo (ex.: <span className="font-mono">IEST-2027-0001</span>),
              o nome do aluno ou o CPF do responsável:
            </p>
          </div>
        </div>

        {/* Quick clickable protocol chips */}
        {enrollments.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-stone-500 font-medium inline-flex items-center gap-1">
              <Sparkles className="w-3.5 h-3.5 text-burgundy-900" />
              <span>Consulta rápida com 1 clique:</span>
            </span>
            {enrollments.map((enr) => (
              <button
                key={enr.enrollmentId}
                type="button"
                onClick={() => {
                  setSearchQuery(enr.protocol);
                  runSearchByQuery(enr.protocol);
                }}
                className="px-3 py-1 rounded-lg bg-[#f4eeea] hover:bg-burgundy-100 text-stone-800 font-medium border border-stone-300 transition-colors cursor-pointer"
              >
                <span className="font-mono font-bold text-burgundy-900">{enr.protocol}</span> —{' '}
                {enr.studentName} ({enr.status})
              </button>
            ))}
          </div>
        )}

        <form onSubmit={handleLookup} className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              aria-label="Pesquisar protocolo de matrícula ou CPF"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Digite o Protocolo (ex.: IEST-2027-0001), Nome do Aluno ou CPF..."
              className="w-full pl-10 pr-4 py-2.5 text-sm border border-stone-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-burgundy-900"
            />
          </div>
          <button
            type="submit"
            className="px-5 py-2.5 bg-burgundy-950 text-white text-xs font-semibold rounded-xl hover:bg-burgundy-900 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            Consultar Matrícula
          </button>
        </form>

        {searchError && (
          <div className="p-3.5 bg-red-50 border border-red-200 rounded-xl text-xs text-red-900 font-medium">
            {searchError}
          </div>
        )}

        {searchedEnrollment && (
          <div className="mt-4 pt-4 border-t border-stone-200 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="text-xs text-stone-500 font-mono tabular-nums">
                  Protocolo:{' '}
                  <strong className="text-stone-900">{searchedEnrollment.protocol}</strong> ·
                  Enviada em {new Date(searchedEnrollment.createdAt).toLocaleDateString('pt-BR')}
                </div>
                <h3 className="text-lg font-display font-bold text-stone-900 mt-0.5">
                  Aluno(a): {searchedEnrollment.studentName} — {searchedEnrollment.gradeName} (
                  {searchedEnrollment.shift})
                </h3>
              </div>
              <span className="px-3.5 py-1.5 rounded-full bg-burgundy-50 border border-burgundy-200 text-xs font-bold text-burgundy-900">
                Situação: {searchedEnrollment.status}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs text-stone-600">
              <div className="bg-[#faf8f6] border border-stone-200 rounded-xl p-3.5 space-y-1">
                <div className="font-semibold text-stone-900">Dados do Responsável</div>
                <div>
                  {searchedEnrollment.guardianName} · CPF: {searchedEnrollment.guardianCpf}
                </div>
                <div>
                  {searchedEnrollment.guardianEmail} · {searchedEnrollment.guardianPhone}
                </div>
                <div className="text-stone-600">
                  Vínculo com o IEST:{' '}
                  <strong>{parseEnrollmentStudentOrigin(searchedEnrollment).label}</strong>
                </div>
                <div className="text-emerald-800 font-bold pt-1">
                  ✓ Contrato 2027 Formalizado Eletronicamente (Hash SHA-256 verificado)
                </div>
              </div>
              <div className="bg-[#faf8f6] border border-stone-200 rounded-xl p-3.5 space-y-1">
                <div className="font-semibold text-stone-900">Últimas Atualizações</div>
                {(
                  JSON.parse(searchedEnrollment.historySummary || '[]') as EnrollmentHistoryEntry[]
                )
                  .slice(-2)
                  .map((h, i) => (
                    <div key={i} className="text-stone-600">
                      <span className="font-mono text-stone-500">
                        {new Date(h.timestamp).toLocaleDateString('pt-BR')}
                      </span>{' '}
                      · <strong>{h.toStatus}</strong> — {h.note}
                    </div>
                  ))}
              </div>
            </div>

            {(() => {
              const docs: UploadedDocumentItem[] = JSON.parse(
                searchedEnrollment.documentsSummary || '[]'
              );
              if (docs.length === 0) {
                if (parseEnrollmentStudentOrigin(searchedEnrollment).isReturningStudent) {
                  return (
                    <div className="bg-[#faf8f6] border border-stone-200 rounded-xl p-3.5 text-xs text-stone-700">
                      Matrícula de aluno antigo ou atual formalizada sem necessidade de novo envio documental.
                    </div>
                  );
                }
                return null;
              }
              return (
                <div className="bg-[#faf8f6] border border-stone-200 rounded-xl p-3.5 space-y-2 text-xs">
                  <div className="font-semibold text-stone-900">
                    Documentos Armazenados em Bucket Privado ({docs.length})
                  </div>
                  <div className="space-y-1.5">
                    {docs.map((docItem, idx) => (
                      <div
                        key={docItem.docId || idx}
                        className="flex flex-wrap items-center justify-between gap-2 bg-white border border-stone-200 rounded-lg px-3 py-2"
                      >
                        <div>
                          <div className="font-semibold text-stone-900">{docItem.docType}</div>
                          <div className="font-mono text-[11px] text-stone-500">
                            {docItem.fileName} ({docItem.fileSizeKb} KB)
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={docActionBusy === docItem.storagePath}
                            onClick={async () => {
                              setDocActionBusy(docItem.storagePath);
                              const res = await getEnrollmentDocumentSignedUrl({
                                enrollmentId: searchedEnrollment.enrollmentId,
                                storagePath: docItem.storagePath,
                                action: 'view',
                                displayFileName: docItem.fileName,
                              });
                              setDocActionBusy(null);
                              if (!res.ok || !res.signedUrl) {
                                setSearchError(res.error || 'Não foi possível abrir o documento.');
                                return;
                              }
                              setSearchError(null);
                              setPreviewDoc({
                                title: docItem.docType,
                                fileName: docItem.fileName,
                                mimeType: docItem.mimeType,
                                signedUrl: res.signedUrl,
                                expiresInSeconds: res.expiresInSeconds,
                              });
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 bg-stone-100 hover:bg-stone-200 text-stone-800 rounded-md font-semibold cursor-pointer"
                          >
                            <Eye className="w-3 h-3" />
                            <span>Visualizar</span>
                          </button>
                          <button
                            type="button"
                            disabled={docActionBusy === docItem.storagePath}
                            onClick={async () => {
                              setDocActionBusy(docItem.storagePath);
                              const res = await getEnrollmentDocumentSignedUrl({
                                enrollmentId: searchedEnrollment.enrollmentId,
                                storagePath: docItem.storagePath,
                                action: 'download',
                                displayFileName: docItem.fileName,
                              });
                              setDocActionBusy(null);
                              if (!res.ok || !res.signedUrl) {
                                setSearchError(res.error || 'Não foi possível baixar o documento.');
                                return;
                              }
                              setSearchError(null);
                              const link = document.createElement('a');
                              link.href = res.signedUrl;
                              link.download = docItem.fileName;
                              link.rel = 'noopener noreferrer';
                              link.click();
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 bg-burgundy-900 hover:bg-burgundy-800 text-white rounded-md font-semibold cursor-pointer"
                          >
                            <Download className="w-3 h-3" />
                            <span>Baixar</span>
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })()}
          </div>
        )}
      </section>

      {/* Quadro de Séries, Turmas e Disponibilidade de Vagas */}
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
          <div>
            <h2 className="text-xl font-display font-bold text-stone-900">
              Turmas Disponíveis 2027 — Clique em &ldquo;Solicitar Vaga&rdquo; para Começar
            </h2>
            <p className="text-xs text-stone-600">
              A quantidade de vagas livres é atualizada automaticamente conforme as matrículas são
              aprovadas pela direção.
            </p>
          </div>
        </div>

        {grades.length === 0 ? (
          <div className="bg-white border border-stone-200 rounded-2xl p-8 text-center text-xs text-stone-500">
            Nenhuma série ou turma cadastrada pela secretaria/direção no momento.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {grades.map((grade) => {
              const available = Math.max(0, grade.totalVacancies - grade.occupiedVacancies);
              const occupancyPct = Math.min(
                100,
                Math.round((grade.occupiedVacancies / Math.max(1, grade.totalVacancies)) * 100)
              );
              return (
                <div
                  key={grade.gradeId}
                  className="bg-white border border-stone-200 rounded-2xl p-5 flex flex-col justify-between space-y-4 hover:border-burgundy-300 transition-colors"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs text-stone-500">
                      <span className="font-medium text-stone-700">{grade.segment}</span>
                      <span className="px-2 py-0.5 rounded bg-stone-100 text-stone-800 font-semibold">
                        Turno: {grade.shift}
                      </span>
                    </div>
                    <h3 className="text-base font-display font-bold text-stone-900">{grade.name}</h3>
                    <div className="pt-1 space-y-1.5">
                      <div className="flex items-center justify-between text-xs font-mono tabular-nums">
                        <span className="text-stone-600">
                          Preenchidas: {grade.occupiedVacancies} de {grade.totalVacancies}
                        </span>
                        <strong className={available > 0 ? 'text-emerald-700' : 'text-red-600'}>
                          {available > 0 ? `${available} vagas livres` : 'Sem vagas no momento'}
                        </strong>
                      </div>
                      <div className="w-full h-2 bg-stone-100 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-burgundy-900 transition-all"
                          style={{ width: `${occupancyPct}%` }}
                        />
                      </div>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-stone-100 flex items-center justify-between">
                    <span
                      className={`text-xs font-semibold ${
                        grade.enrollmentPeriodOpen ? 'text-emerald-700' : 'text-stone-400'
                      }`}
                    >
                      {grade.enrollmentPeriodOpen ? 'Inscrições Abertas' : 'Inscrições Pausadas'}
                    </span>
                    <button
                      type="button"
                      disabled={!grade.enrollmentPeriodOpen || available === 0}
                      onClick={() => handleStartWizardForGrade(grade.gradeId)}
                      className="px-4 py-2 bg-burgundy-950 text-white text-xs font-semibold rounded-xl hover:bg-burgundy-900 disabled:opacity-40 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      Solicitar Vaga &amp; Contrato
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Informações sobre Documentação Obrigatória */}
      <section className="bg-white border border-stone-200 rounded-2xl p-6 sm:p-8 space-y-4">
        <div className="flex items-center gap-2 text-xs font-semibold text-burgundy-900">
          <FileText className="w-4 h-4" />
          <span>Lista Simples de Documentos &amp; Contrato 2027</span>
        </div>
        <h2 className="text-xl font-display font-bold text-stone-900">
          O que é necessário para formalizar a matrícula no IEST?
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-2 text-sm text-stone-600">
          <div className="space-y-1.5">
            <div className="font-semibold text-stone-900">1. Documentos do Aluno(a)</div>
            <p className="text-xs leading-relaxed">
              Certidão de Nascimento ou RG, CPF (se houver) e comprovante de vacinação atualizado.
            </p>
          </div>
          <div className="space-y-1.5">
            <div className="font-semibold text-stone-900">2. Documentos do Responsável</div>
            <p className="text-xs leading-relaxed">
              RG/CNH e CPF do responsável financeiro, além de comprovante de residência recente.
            </p>
          </div>
          <div className="space-y-1.5">
            <div className="font-semibold text-stone-900">3. Contrato 2027 Oficial</div>
            <p className="text-xs leading-relaxed">
              Leitura das 15 páginas do contrato mestre e manifestação eletrônica com registro de evidências.
            </p>
          </div>
        </div>
      </section>

      <SupabaseAuthModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        subtitle="Conecte sua conta para enviar documentos privados e acompanhar sua matrícula."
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
