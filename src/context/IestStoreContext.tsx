import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { User as SupabaseUser } from '@supabase/supabase-js';
import { supabase, OperationType, handleSupabaseError } from '../lib/supabase';
import {
  UserProfileDoc,
  StudentRecordDoc,
  EnrollmentRequestDoc,
  GradeConfigDoc,
  CanteenProductDoc,
  CanteenOrderDoc,
  StockMovementLogDoc,
  UserNotificationDoc,
  OperationalConfig,
  UploadedDocumentItem,
  EnrollmentHistoryEntry,
  OrderLineItem,
} from '../types/iest';
import {
  UserRole,
  ShiftType,
  EnrollmentStatus,
  PaymentMethod,
  PaymentStatus,
  PrepStatus,
  StockMovementType,
  calculateStockAfterReservation,
  calculateStockAfterPaymentConfirm,
  calculateStockAfterCancelOrExpire,
  applyManualStockAdjustment,
  calculateGradeVacancyTransition,
  canKitchenAdvancePreparation,
  generateEnrollmentProtocol,
} from '../utils/iestRules';

export const IEST_LOGO_IMAGE = '/assets/aistudio/WhatsApp_Image_2026-11-06_at_11.45.45_38941393.jpeg';
export const HERO_CAMPUS_IMAGE = '/src/assets/images/hero_iest_campus_1793894277750.jpg';
export const IMG_SANDUICHE = '/src/assets/images/food_sanduiche_natural_1793894276484.jpg';
export const IMG_SUCO = '/src/assets/images/food_suco_natural_1793894277807.jpg';
export const IMG_SALGADO = '/src/assets/images/food_salgado_assado_1793894278589.jpg';

const INITIAL_GRADES: GradeConfigDoc[] = [
  {
    gradeId: 'grade-ef1-1ano-manha',
    name: '1º Ano — Ensino Fundamental I',
    segment: 'Fundamental I',
    shift: 'Manhã',
    totalVacancies: 25,
    occupiedVacancies: 19,
    enrollmentPeriodOpen: true,
    updatedAt: '2026-11-05T07:30:00.000Z',
  },
  {
    gradeId: 'grade-ef1-3ano-tarde',
    name: '3º Ano — Ensino Fundamental I',
    segment: 'Fundamental I',
    shift: 'Tarde',
    totalVacancies: 25,
    occupiedVacancies: 22,
    enrollmentPeriodOpen: true,
    updatedAt: '2026-11-05T07:30:00.000Z',
  },
  {
    gradeId: 'grade-ef2-6ano-manha',
    name: '6º Ano — Ensino Fundamental II',
    segment: 'Fundamental II',
    shift: 'Manhã',
    totalVacancies: 30,
    occupiedVacancies: 25,
    enrollmentPeriodOpen: true,
    updatedAt: '2026-11-05T07:30:00.000Z',
  },
  {
    gradeId: 'grade-ef2-8ano-manha',
    name: '8º Ano — Ensino Fundamental II',
    segment: 'Fundamental II',
    shift: 'Manhã',
    totalVacancies: 30,
    occupiedVacancies: 28,
    enrollmentPeriodOpen: true,
    updatedAt: '2026-11-05T07:30:00.000Z',
  },
  {
    gradeId: 'grade-em-1serie-manha',
    name: '1ª Série — Ensino Médio',
    segment: 'Ensino Médio',
    shift: 'Manhã',
    totalVacancies: 35,
    occupiedVacancies: 30,
    enrollmentPeriodOpen: true,
    updatedAt: '2026-11-05T07:30:00.000Z',
  },
  {
    gradeId: 'grade-inf-pre2-integral',
    name: 'Pré II — Educação Infantil Bilíngue',
    segment: 'Educação Infantil',
    shift: 'Integral',
    totalVacancies: 20,
    occupiedVacancies: 18,
    enrollmentPeriodOpen: true,
    updatedAt: '2026-11-05T07:30:00.000Z',
  },
];

const INITIAL_PRODUCTS: CanteenProductDoc[] = [
  {
    productId: 'prod-sanduiche-20261105-manha',
    name: 'Sanduíche Natural',
    description:
      'Pão integral multigrãos, peito de frango desfiado temperado com ervas finas, ricota leve, alface crespa higienizada e tomate fresco.',
    category: 'Lanches Naturais',
    price: 6.0,
    imageUrl: IMG_SANDUICHE,
    productionDate: '2026-11-05',
    shift: 'Manhã',
    producedQty: 10,
    reservedQty: 0,
    soldQty: 0,
    availableQty: 10,
    orderStartTime: '06:30',
    orderEndTime: '10:30',
    active: true,
    paused: false,
    updatedAt: '2026-11-05T07:00:00.000Z',
  },
  {
    productId: 'prod-suco-20261105-manha',
    name: 'Suco Natural',
    description:
      'Suco de laranja espremido na hora (300ml), sem adição de açúcar ou conservantes, preparado na cozinha escolar.',
    category: 'Bebidas Naturais',
    price: 4.0,
    imageUrl: IMG_SUCO,
    productionDate: '2026-11-05',
    shift: 'Manhã',
    producedQty: 5,
    reservedQty: 0,
    soldQty: 0,
    availableQty: 5,
    orderStartTime: '06:30',
    orderEndTime: '10:30',
    active: true,
    paused: false,
    updatedAt: '2026-11-05T07:00:00.000Z',
  },
  {
    productId: 'prod-tortinha-20261105-manha',
    name: 'Tortinha Integral de Frango & Pão de Queijo',
    description:
      'Fatia de torta integral assada com recheio cremoso de frango e milho acompanhada de porção de pão de queijo mineiro assado.',
    category: 'Assados do Dia',
    price: 7.5,
    imageUrl: IMG_SALGADO,
    productionDate: '2026-11-05',
    shift: 'Manhã',
    producedQty: 8,
    reservedQty: 0,
    soldQty: 0,
    availableQty: 8,
    orderStartTime: '06:30',
    orderEndTime: '10:30',
    active: true,
    paused: false,
    updatedAt: '2026-11-05T07:00:00.000Z',
  },
  {
    productId: 'prod-sanduiche-20261105-tarde',
    name: 'Sanduíche Natural (Lote Tarde)',
    description:
      'Pão integral multigrãos, peito de frango desfiado, ricota leve, alface crespa e tomate fresco — fornada vespertina.',
    category: 'Lanches Naturais',
    price: 6.0,
    imageUrl: IMG_SANDUICHE,
    productionDate: '2026-11-05',
    shift: 'Tarde',
    producedQty: 10,
    reservedQty: 0,
    soldQty: 0,
    availableQty: 10,
    orderStartTime: '11:30',
    orderEndTime: '15:45',
    active: true,
    paused: false,
    updatedAt: '2026-11-05T07:00:00.000Z',
  },
  {
    productId: 'prod-suco-20261105-tarde',
    name: 'Suco Natural (Lote Tarde)',
    description:
      'Suco natural de laranja fresca (300ml) preparado para o intervalo do turno da tarde.',
    category: 'Bebidas Naturais',
    price: 4.0,
    imageUrl: IMG_SUCO,
    productionDate: '2026-11-05',
    shift: 'Tarde',
    producedQty: 5,
    reservedQty: 0,
    soldQty: 0,
    availableQty: 5,
    orderStartTime: '11:30',
    orderEndTime: '15:45',
    active: true,
    paused: false,
    updatedAt: '2026-11-05T07:00:00.000Z',
  },
];

const INITIAL_STUDENTS: StudentRecordDoc[] = [
  {
    studentId: 'stu-lucas-almeida',
    guardianUid: 'usr-responsavel-padrao',
    guardianName: 'Mariana Costa Almeida',
    fullName: 'Lucas Costa Almeida',
    birthDate: '2014-04-12',
    cpf: '412.890.123-45',
    gradeId: 'grade-ef2-6ano-manha',
    className: '6º Ano A — Fundamental II',
    shift: 'Manhã',
    allergies: 'Nenhuma restrição alimentar declarada.',
    createdAt: '2026-11-01T10:00:00.000Z',
  },
  {
    studentId: 'stu-beatriz-almeida',
    guardianUid: 'usr-responsavel-padrao',
    guardianName: 'Mariana Costa Almeida',
    fullName: 'Beatriz Costa Almeida',
    birthDate: '2017-09-23',
    cpf: '519.340.876-12',
    gradeId: 'grade-ef1-3ano-tarde',
    className: '3º Ano B — Fundamental I',
    shift: 'Tarde',
    allergies: 'Intolerância leve a corantes artificiais (apenas sucos naturais).',
    createdAt: '2026-11-01T10:05:00.000Z',
  },
];

const INITIAL_ENROLLMENTS: EnrollmentRequestDoc[] = [
  {
    enrollmentId: 'enr-2026-8491',
    protocol: 'IEST-2026-8491',
    guardianUid: 'usr-responsavel-padrao',
    guardianName: 'Mariana Costa Almeida',
    guardianCpf: '328.451.908-22',
    guardianEmail: 'mariana.almeida@familia.com.br',
    guardianPhone: '(11) 98765-4321',
    studentName: 'Gabriel Costa Almeida',
    studentBirthDate: '2019-06-18',
    studentCpf: '612.887.341-09',
    gradeId: 'grade-ef1-1ano-manha',
    gradeName: '1º Ano — Ensino Fundamental I',
    shift: 'Manhã',
    medicalNotes: 'Carteira de vacinação em dia. Sem alergias medicamentosas.',
    emergencyContact: 'Roberto Almeida (Pai) — (11) 98811-2233',
    lgpdConsent: true,
    documentsSummary: JSON.stringify([
      {
        docType: 'Certidão de Nascimento / RG do Aluno',
        fileName: 'certidao_gabriel_almeida.pdf',
        fileSizeKb: 420,
        storagePath: 'enrollments/IEST-2026-8491/certidao_gabriel_almeida.pdf',
        uploadedAt: '2026-11-04T14:20:00.000Z',
        verified: true,
      },
      {
        docType: 'CPF e RG do Responsável Financeiro',
        fileName: 'cnh_mariana_almeida.pdf',
        fileSizeKb: 315,
        storagePath: 'enrollments/IEST-2026-8491/cnh_mariana_almeida.pdf',
        uploadedAt: '2026-11-04T14:21:00.000Z',
        verified: true,
      },
      {
        docType: 'Comprovante de Residência e Carteira de Vacinação',
        fileName: 'comprovante_vacinacao_2026.pdf',
        fileSizeKb: 510,
        storagePath: 'enrollments/IEST-2026-8491/comprovante_vacinacao_2026.pdf',
        uploadedAt: '2026-11-04T14:22:00.000Z',
        verified: true,
      },
    ] satisfies UploadedDocumentItem[]),
    status: 'Em análise',
    correctionNote: '',
    internalNotes: 'Documentação legível. Conferindo histórico da pré-escola.',
    historySummary: JSON.stringify([
      {
        timestamp: '2026-11-04T14:22:00.000Z',
        actorName: 'Mariana Costa Almeida',
        actorRole: 'responsavel',
        fromStatus: 'Nova',
        toStatus: 'Recebida',
        note: 'Solicitação de matrícula enviada pelo portal online.',
      },
      {
        timestamp: '2026-11-05T07:10:00.000Z',
        actorName: 'Cláudia Mendes (Secretaria)',
        actorRole: 'secretaria',
        fromStatus: 'Recebida',
        toStatus: 'Em análise',
        note: 'Iniciada conferência documental pela secretaria escolar.',
      },
    ] satisfies EnrollmentHistoryEntry[]),
    createdAt: '2026-11-04T14:22:00.000Z',
    updatedAt: '2026-11-05T07:10:00.000Z',
  },
];

const INITIAL_USERS: UserProfileDoc[] = [
  {
    uid: 'usr-responsavel-padrao',
    name: 'Mariana Costa Almeida',
    email: 'mariana.almeida@familia.com.br',
    cpf: '328.451.908-22',
    phone: '(11) 98765-4321',
    role: 'responsavel',
    createdAt: '2026-10-15T12:00:00.000Z',
    updatedAt: '2026-11-05T07:00:00.000Z',
  },
  {
    uid: 'usr-secretaria-claudia',
    name: 'Cláudia Mendes',
    email: 'secretaria@iest.edu.br',
    cpf: '214.789.321-10',
    phone: '(11) 97711-0022',
    role: 'secretaria',
    createdAt: '2026-01-10T08:00:00.000Z',
    updatedAt: '2026-11-05T07:00:00.000Z',
  },
  {
    uid: 'usr-cozinha-helena',
    name: 'Helena Soares (Nutrição & Cantina)',
    email: 'cantina@iest.edu.br',
    cpf: '189.432.654-88',
    phone: '(11) 96622-3344',
    role: 'cozinheira',
    createdAt: '2026-01-10T08:00:00.000Z',
    updatedAt: '2026-11-05T07:00:00.000Z',
  },
  {
    uid: 'usr-direcao-admin',
    name: 'Prof. Henrique Vasconcelos (Direção)',
    email: 'projetosescolaresngam@gmail.com',
    cpf: '102.304.506-77',
    phone: '(11) 99900-1122',
    role: 'direcao',
    createdAt: '2026-01-05T08:00:00.000Z',
    updatedAt: '2026-11-05T07:00:00.000Z',
  },
];

const INITIAL_STOCK_LOGS: StockMovementLogDoc[] = [
  {
    logId: 'log-init-sanduiche-20261105',
    productId: 'prod-sanduiche-20261105-manha',
    productName: 'Sanduíche Natural',
    productionDate: '2026-11-05',
    shift: 'Manhã',
    movementType: 'producao',
    deltaQty: 10,
    resultingAvailableQty: 10,
    actorUid: 'usr-cozinha-helena',
    actorName: 'Helena Soares (Cozinheira)',
    reason: 'Lote de produção diária registrado às 06:30 para o turno da manhã.',
    createdAt: '2026-11-05T06:30:00.000Z',
  },
  {
    logId: 'log-init-suco-20261105',
    productId: 'prod-suco-20261105-manha',
    productName: 'Suco Natural',
    productionDate: '2026-11-05',
    shift: 'Manhã',
    movementType: 'producao',
    deltaQty: 5,
    resultingAvailableQty: 5,
    actorUid: 'usr-cozinha-helena',
    actorName: 'Helena Soares (Cozinheira)',
    reason: 'Lote de produção diária registrado às 06:30 para o turno da manhã.',
    createdAt: '2026-11-05T06:30:00.000Z',
  },
];

const INITIAL_NOTIFICATIONS: UserNotificationDoc[] = [
  {
    notificationId: 'notif-welcome-8491',
    targetUid: 'usr-responsavel-padrao',
    title: 'Solicitação de Matrícula IEST-2026-8491 em Análise',
    message:
      'A secretaria escolar iniciou a conferência dos documentos do aluno Gabriel Costa Almeida para o 1º Ano (Manhã).',
    category: 'matricula',
    channelStatus: 'Registrada no Portal (Canal Interno Ativo)',
    read: false,
    createdAt: '2026-11-05T07:10:00.000Z',
  },
];

export interface CartItemState {
  product: CanteenProductDoc;
  quantity: number;
}

interface IestStoreContextValue {
  firebaseUser: SupabaseUser | null; // Aliased for component compatibility with Supabase user
  authReady: boolean;
  currentUser: UserProfileDoc;
  activeRole: UserRole;
  setActiveRole: (role: UserRole) => void;
  loginWithGoogle: () => Promise<void>;
  logoutUser: () => Promise<void>;
  updateGuardianProfile: (updates: { name: string; cpf: string; phone: string }) => Promise<void>;

  grades: GradeConfigDoc[];
  products: CanteenProductDoc[];
  students: StudentRecordDoc[];
  enrollments: EnrollmentRequestDoc[];
  orders: CanteenOrderDoc[];
  stockLogs: StockMovementLogDoc[];
  notifications: UserNotificationDoc[];
  usersList: UserProfileDoc[];
  operationalConfig: OperationalConfig;
  backendStatus: {
    mercadoPagoConfigured: boolean;
    webhookSecretConfigured: boolean;
    providerMode: string;
  };

  // Cart & Checkout
  cart: CartItemState[];
  addToCart: (product: CanteenProductDoc, qty?: number) => { ok: boolean; message: string };
  updateCartQuantity: (productId: string, quantity: number) => { ok: boolean; message: string };
  removeFromCart: (productId: string) => void;
  clearCart: () => void;
  createCanteenOrder: (params: {
    studentId: string;
    paymentMethod: PaymentMethod;
    notes: string;
  }) => Promise<{ ok: boolean; order?: CanteenOrderDoc; error?: string }>;

  // Order & Payment Lifecycle
  confirmOrderPaymentWebhook: (orderId: string) => Promise<{ ok: boolean; message: string }>;
  cancelOrExpireOrder: (
    orderId: string,
    reasonType: 'cancelado' | 'expirado' | 'estornado'
  ) => Promise<{ ok: boolean; message: string }>;
  advanceOrderPrepStatus: (
    orderId: string,
    nextPrepStatus: PrepStatus
  ) => Promise<{ ok: boolean; message: string }>;

  // Kitchen Inventory & Product Management
  saveCanteenProduct: (
    productData: Omit<
      CanteenProductDoc,
      'productId' | 'reservedQty' | 'soldQty' | 'availableQty' | 'updatedAt'
    > & { productId?: string }
  ) => Promise<{ ok: boolean; message: string }>;
  toggleProductPauseOrActive: (
    productId: string,
    field: 'paused' | 'active',
    value: boolean
  ) => Promise<void>;
  adjustProductStock: (
    productId: string,
    movementType: 'producao' | 'reposicao' | 'perda' | 'ajuste',
    deltaQty: number,
    reason: string
  ) => Promise<{ ok: boolean; message: string }>;

  // Student & Enrollment Management
  addLinkedStudent: (studentData: {
    fullName: string;
    birthDate: string;
    cpf: string;
    gradeId: string;
    className: string;
    shift: ShiftType;
    allergies: string;
  }) => Promise<StudentRecordDoc>;
  submitEnrollmentRequest: (payload: {
    guardianName: string;
    guardianCpf: string;
    guardianEmail: string;
    guardianPhone: string;
    studentName: string;
    studentBirthDate: string;
    studentCpf: string;
    gradeId: string;
    medicalNotes: string;
    emergencyContact: string;
    lgpdConsent: boolean;
    files: Array<{ docType: string; file?: File; fileName: string; fileSizeKb: number }>;
  }) => Promise<{ ok: boolean; enrollment?: EnrollmentRequestDoc; error?: string }>;
  resubmitEnrollmentCorrection: (
    enrollmentId: string,
    updatedNotes: string,
    additionalDocName?: string
  ) => Promise<{ ok: boolean; message: string }>;
  updateEnrollmentStatusBySecretaria: (params: {
    enrollmentId: string;
    nextStatus: EnrollmentStatus;
    correctionNote: string;
    internalNotes: string;
  }) => Promise<{ ok: boolean; message: string }>;

  // Admin & Direction Configurations
  updateGradeConfig: (
    gradeId: string,
    updates: Partial<Pick<GradeConfigDoc, 'totalVacancies' | 'enrollmentPeriodOpen' | 'name' | 'shift'>>
  ) => Promise<void>;
  createNewGradeConfig: (data: {
    name: string;
    segment: string;
    shift: ShiftType;
    totalVacancies: number;
  }) => Promise<void>;
  updateUserRoleByAdmin: (uid: string, newRole: UserRole) => Promise<void>;
  updateOperationalConfig: (updates: Partial<OperationalConfig>) => void;
  markNotificationRead: (notificationId: string) => Promise<void>;
  directorPassword: string;
  setDirectorPassword: (pwd: string) => void;
  canteenPassword: string;
  setCanteenPassword: (pwd: string) => void;
}

const IestStoreContext = createContext<IestStoreContextValue | undefined>(undefined);

export const IestStoreProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [firebaseUser, setFirebaseUser] = useState<SupabaseUser | null>(null);
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [activeRole, setActiveRoleState] = useState<UserRole>('responsavel');

  const [usersList, setUsersList] = useState<UserProfileDoc[]>(INITIAL_USERS);
  const [grades, setGrades] = useState<GradeConfigDoc[]>(INITIAL_GRADES);
  const [products, setProducts] = useState<CanteenProductDoc[]>(INITIAL_PRODUCTS);
  const [students, setStudents] = useState<StudentRecordDoc[]>(INITIAL_STUDENTS);
  const [enrollments, setEnrollments] = useState<EnrollmentRequestDoc[]>(INITIAL_ENROLLMENTS);
  const [orders, setOrders] = useState<CanteenOrderDoc[]>([]);
  const [stockLogs, setStockLogs] = useState<StockMovementLogDoc[]>(INITIAL_STOCK_LOGS);
  const [notifications, setNotifications] = useState<UserNotificationDoc[]>(INITIAL_NOTIFICATIONS);
  const [cart, setCart] = useState<CartItemState[]>([]);

  const [directorPassword, setDirectorPasswordState] = useState<string>(() => {
    try {
      return localStorage.getItem('iest_director_pwd') || 'diretor123';
    } catch {
      return 'diretor123';
    }
  });

  const [canteenPassword, setCanteenPasswordState] = useState<string>(() => {
    try {
      return localStorage.getItem('iest_canteen_pwd') || 'cozinha123';
    } catch {
      return 'cozinha123';
    }
  });

  const setDirectorPassword = useCallback((pwd: string) => {
    setDirectorPasswordState(pwd);
    try {
      localStorage.setItem('iest_director_pwd', pwd);
    } catch {}
  }, []);

  const setCanteenPassword = useCallback((pwd: string) => {
    setCanteenPasswordState(pwd);
    try {
      localStorage.setItem('iest_canteen_pwd', pwd);
    } catch {}
  }, []);

  const [operationalConfig, setOperationalConfig] = useState<OperationalConfig>({
    schoolName: 'IEST — Instituto de Educação Superior e Básica',
    academicYear: '2026 / 2027',
    enrollmentPeriodLabel: '01/11/2026 a 20/01/2027',
    morningOrderWindow: '06:30 às 10:30',
    afternoonOrderWindow: '11:30 às 15:45',
    reservationMinutes: 15,
    allowAuthorizedInPersonPayment: true,
    lgpdDpoContact: 'dpo.privacidade@iest.edu.br',
    dataRetentionMonths: 60,
  });

  const [backendStatus, setBackendStatus] = useState({
    mercadoPagoConfigured: false,
    webhookSecretConfigured: false,
    providerMode: 'homologacao_aguardando_credencial',
  });

  const currentUser: UserProfileDoc = React.useMemo(() => {
    if (firebaseUser) {
      const existing = usersList.find((u) => u.uid === firebaseUser.id);
      if (existing) {
        return { ...existing, role: activeRole };
      }
      const isBootstrapAdmin = firebaseUser.email === 'projetosescolaresngam@gmail.com';
      return {
        uid: firebaseUser.id,
        name: firebaseUser.user_metadata?.full_name || firebaseUser.email || 'Usuário Supabase IEST',
        email: firebaseUser.email || '',
        cpf: '328.451.908-22',
        phone: '(11) 98765-4321',
        role: isBootstrapAdmin ? activeRole : activeRole,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
    }

    const matchByRole = usersList.find((u) => u.role === activeRole);
    return matchByRole || usersList[0];
  }, [firebaseUser, usersList, activeRole]);

  const setActiveRole = useCallback((role: UserRole) => {
    setActiveRoleState(role);
  }, []);

  // Sync catalog with backend server on mount
  useEffect(() => {
    fetch('/api/config/status')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data) {
          setBackendStatus({
            mercadoPagoConfigured: Boolean(data.mercadoPagoConfigured),
            webhookSecretConfigured: Boolean(data.webhookSecretConfigured),
            providerMode: data.providerMode || 'homologacao_aguardando_credencial',
          });
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    fetch('/api/stock/sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ products }),
    }).catch(() => {});
  }, [products]);

  // Supabase Auth state listener
  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setFirebaseUser(session?.user ?? null);
      setAuthReady(true);
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange(async (_event, session) => {
      const user = session?.user ?? null;
      setFirebaseUser(user);
      setAuthReady(true);

      if (user) {
        const isBootstrap = user.email === 'projetosescolaresngam@gmail.com';
        const defaultRole: UserRole = isBootstrap ? 'direcao' : 'responsavel';
        setActiveRoleState(defaultRole);

        const now = new Date().toISOString();
        const userDoc: UserProfileDoc = {
          uid: user.id,
          name: (user.user_metadata?.full_name || 'Usuário IEST').slice(0, 120),
          email: (user.email || 'usuario@iest.edu.br').slice(0, 160),
          cpf: '328.451.908-22',
          phone: '(11) 98765-4321',
          role: defaultRole,
          createdAt: now,
          updatedAt: now,
        };

        try {
          await supabase.from('users').upsert([userDoc]);
        } catch (error) {
          console.error('Supabase user upsert error:', error);
        }
      }
    });

    return () => subscription.unsubscribe();
  }, []);

  // Fetch Supabase data on mount / auth ready
  useEffect(() => {
    if (!authReady) return;

    const loadData = async () => {
      try {
        const { data: gradesData, error: gradesErr } = await supabase.from('grades').select('*');
        if (!gradesErr && gradesData && gradesData.length > 0) {
          setGrades(gradesData);
        }
      } catch {}

      try {
        const { data: prodData, error: prodErr } = await supabase.from('products').select('*');
        if (!prodErr && prodData && prodData.length > 0) {
          setProducts(prodData);
        }
      } catch {}

      if (firebaseUser) {
        const isBootstrapAdmin = firebaseUser.email === 'projetosescolaresngam@gmail.com';
        try {
          let enrQuery = supabase.from('enrollments').select('*');
          if (!isBootstrapAdmin) {
            enrQuery = enrQuery.eq('guardianUid', firebaseUser.id);
          }
          const { data: enrData, error: enrErr } = await enrQuery;
          if (!enrErr && enrData && enrData.length > 0) {
            setEnrollments(enrData);
          }
        } catch {}

        try {
          let ordQuery = supabase.from('orders').select('*');
          if (!isBootstrapAdmin) {
            ordQuery = ordQuery.eq('guardianUid', firebaseUser.id);
          }
          const { data: ordData, error: ordErr } = await ordQuery;
          if (!ordErr && ordData && ordData.length > 0) {
            setOrders(ordData);
          }
        } catch {}
      }
    };

    loadData();
  }, [authReady, firebaseUser]);

  const loginWithGoogle = async () => {
    await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: window.location.origin,
      },
    });
  };

  const logoutUser = async () => {
    await supabase.auth.signOut({ scope: 'global' });
    setFirebaseUser(null);
    setActiveRoleState('responsavel');
  };

  const updateGuardianProfile = async (updates: { name: string; cpf: string; phone: string }) => {
    const now = new Date().toISOString();
    const updatedUser: UserProfileDoc = {
      ...currentUser,
      name: updates.name.trim().slice(0, 120),
      cpf: updates.cpf.trim().slice(0, 20),
      phone: updates.phone.trim().slice(0, 30),
      updatedAt: now,
    };

    setUsersList((prev) =>
      prev.map((u) => (u.uid === currentUser.uid ? updatedUser : u))
    );

    if (firebaseUser) {
      try {
        await supabase
          .from('users')
          .update({
            name: updatedUser.name,
            cpf: updatedUser.cpf,
            phone: updatedUser.phone,
            updatedAt: now,
          })
          .eq('uid', firebaseUser.id);
      } catch (error) {
        console.error('Supabase user update error:', error);
      }
    }
  };

  // Cart Functions
  const addToCart = (product: CanteenProductDoc, qty: number = 1) => {
    if (!product.active || product.paused) {
      return { ok: false, message: 'Este produto está com vendas pausadas no momento.' };
    }
    const existing = cart.find((c) => c.product.productId === product.productId);
    const nextQty = (existing ? existing.quantity : 0) + qty;

    if (nextQty > product.availableQty) {
      return {
        ok: false,
        message: `Quantidade indisponível. Há apenas ${product.availableQty} unid. disponíveis de ${product.name}.`,
      };
    }

    setCart((prev) => {
      const found = prev.find((c) => c.product.productId === product.productId);
      if (found) {
        return prev.map((c) =>
          c.product.productId === product.productId
            ? { product, quantity: c.quantity + qty }
            : c
        );
      }
      return [...prev, { product, quantity: qty }];
    });

    return { ok: true, message: `${product.name} adicionado ao carrinho.` };
  };

  const updateCartQuantity = (productId: string, quantity: number) => {
    const liveProd = products.find((p) => p.productId === productId);
    if (!liveProd) {
      return { ok: false, message: 'Produto não encontrado.' };
    }
    if (quantity <= 0) {
      removeFromCart(productId);
      return { ok: true, message: 'Item removido do carrinho.' };
    }
    if (quantity > liveProd.availableQty) {
      return {
        ok: false,
        message: `Limite de estoque atingido (${liveProd.availableQty} unid. disponíveis).`,
      };
    }
    setCart((prev) =>
      prev.map((c) =>
        c.product.productId === productId ? { product: liveProd, quantity } : c
      )
    );
    return { ok: true, message: 'Quantidade atualizada.' };
  };

  const removeFromCart = (productId: string) => {
    setCart((prev) => prev.filter((c) => c.product.productId !== productId));
  };

  const clearCart = () => setCart([]);

  // Create Order with Backend Atomic Reservation + Supabase Sync
  const createCanteenOrder = async (params: {
    studentId: string;
    paymentMethod: PaymentMethod;
    notes: string;
  }): Promise<{ ok: boolean; order?: CanteenOrderDoc; error?: string }> => {
    if (cart.length === 0) {
      return { ok: false, error: 'Adicione pelo menos um alimento ao carrinho antes de finalizar.' };
    }

    const student = students.find((s) => s.studentId === params.studentId);
    if (!student) {
      return { ok: false, error: 'Selecione um aluno válido vinculado à sua conta.' };
    }

    const orderSeq = String(1000 + orders.length + 1);
    const orderNumber = `PED-2026-${orderSeq}`;
    const orderId = `ord-${Date.now()}-${orderSeq}`;

    try {
      const apiRes = await fetch('/api/payments/create', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Idempotency-Key': orderId,
        },
        body: JSON.stringify({
          orderId,
          orderNumber,
          guardianEmail: currentUser.email,
          guardianName: currentUser.name,
          guardianCpf: currentUser.cpf,
          paymentMethod: params.paymentMethod,
          items: cart.map((c) => ({
            productId: c.product.productId,
            quantity: c.quantity,
          })),
          catalogSnapshot: products,
        }),
      });

      const apiData = await apiRes.json();
      if (!apiRes.ok || !apiData.ok) {
        return {
          ok: false,
          error: apiData.error || 'Não foi possível reservar o estoque para este pedido.',
        };
      }

      const now = new Date().toISOString();
      const lineItems: OrderLineItem[] = cart.map((c) => ({
        productId: c.product.productId,
        name: c.product.name,
        unitPrice: c.product.price,
        quantity: c.quantity,
        subtotal: Number((c.product.price * c.quantity).toFixed(2)),
      }));

      const productionDate = cart[0].product.productionDate || '2026-11-05';
      const newOrder: CanteenOrderDoc = {
        orderId,
        orderNumber,
        guardianUid: currentUser.uid,
        guardianName: currentUser.name.slice(0, 120),
        studentId: student.studentId,
        studentName: student.fullName.slice(0, 120),
        className: student.className.slice(0, 80),
        shift: student.shift,
        productionDate,
        itemsSummary: JSON.stringify(lineItems).slice(0, 1500),
        totalAmount: apiData.totalAmount,
        paymentMethod: params.paymentMethod,
        paymentStatus: 'aguardando_pagamento',
        prepStatus: 'aguardando_pagamento',
        mpTransactionId: String(apiData.transactionId).slice(0, 120),
        pixQrCodeBase64: String(apiData.pixQrCodeBase64 || '').slice(0, 5000),
        pixCopyPaste: String(apiData.pixCopyPaste || '').slice(0, 600),
        reservationExpiresAt: apiData.reservationExpiresAt,
        stockReleased: false,
        notes: (params.notes || '').trim().slice(0, 300),
        createdAt: now,
        updatedAt: now,
      };

      const updatedMap = new Map<string, CanteenProductDoc>();
      for (const up of apiData.updatedProducts || []) {
        const existingProd = products.find((p) => p.productId === up.productId);
        if (existingProd) {
          updatedMap.set(up.productId, {
            ...existingProd,
            producedQty: up.producedQty,
            reservedQty: up.reservedQty,
            soldQty: up.soldQty,
            availableQty: up.availableQty,
            updatedAt: now,
          });
        }
      }

      const newLogs: StockMovementLogDoc[] = lineItems.map((li, idx) => {
        const upProd = updatedMap.get(li.productId);
        return {
          logId: `log-res-${Date.now()}-${idx}`,
          productId: li.productId,
          productName: li.name.slice(0, 100),
          productionDate,
          shift: student.shift,
          movementType: 'reserva',
          deltaQty: -li.quantity,
          resultingAvailableQty: upProd ? upProd.availableQty : 0,
          actorUid: currentUser.uid,
          actorName: currentUser.name.slice(0, 120),
          reason: `Reserva temporária do pedido ${orderNumber} para ${student.fullName}.`.slice(
            0,
            300
          ),
          createdAt: now,
        };
      });

      setProducts((prev) =>
        prev.map((p) => (updatedMap.has(p.productId) ? updatedMap.get(p.productId)! : p))
      );
      setOrders((prev) => [newOrder, ...prev]);
      setStockLogs((prev) => [...newLogs, ...prev]);
      setCart([]);

      const notif: UserNotificationDoc = {
        notificationId: `notif-ord-${Date.now()}`,
        targetUid: currentUser.uid,
        title: `Pedido ${orderNumber} registrado — Aguardando confirmação`,
        message: `Estoque reservado por 15 minutos para ${student.fullName}. Conclua o pagamento via ${
          params.paymentMethod === 'pix'
            ? 'Pix'
            : params.paymentMethod === 'presencial_autorizado'
              ? 'Caixa Presencial Autorizado'
              : 'Cartão (Checkout Pro)'
        }.`,
        category: 'cantina',
        channelStatus: 'Portal Supabase em Tempo Real',
        read: false,
        createdAt: now,
      };
      setNotifications((prev) => [notif, ...prev]);

      try {
        await supabase.from('orders').upsert([newOrder]);
        for (const [, upProd] of updatedMap.entries()) {
          await supabase.from('products').upsert([upProd]);
        }
      } catch (err) {
        console.error('Supabase order create error:', err);
      }

      return { ok: true, order: newOrder };
    } catch (error: any) {
      return {
        ok: false,
        error: error?.message || 'Erro de comunicação ao registrar pedido.',
      };
    }
  };

  const confirmOrderPaymentWebhook = async (
    orderId: string
  ): Promise<{ ok: boolean; message: string }> => {
    const targetOrder = orders.find((o) => o.orderId === orderId);
    if (!targetOrder) {
      return { ok: false, message: 'Pedido não localizado.' };
    }
    if (targetOrder.paymentStatus === 'confirmado') {
      return { ok: false, message: 'Este pagamento já foi confirmado anteriormente.' };
    }

    try {
      await fetch('/api/webhooks/mercadopago', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: `evt-confirm-${orderId}`,
          action: 'payment.updated',
          source: 'homologacao_panel',
          transactionId: targetOrder.mpTransactionId,
          status: 'confirmado',
        }),
      });
    } catch {}

    const now = new Date().toISOString();
    const items: OrderLineItem[] = JSON.parse(targetOrder.itemsSummary || '[]');
    const confirmLogs: StockMovementLogDoc[] = [];

    setProducts((prev) =>
      prev.map((prod) => {
        const item = items.find((i) => i.productId === prod.productId);
        if (!item) return prod;
        const calc = calculateStockAfterPaymentConfirm(prod, item.quantity);
        const updated: CanteenProductDoc = {
          ...prod,
          reservedQty: calc.reservedQty,
          soldQty: calc.soldQty,
          availableQty: calc.availableQty,
          updatedAt: now,
        };
        confirmLogs.push({
          logId: `log-paid-${Date.now()}-${prod.productId}`,
          productId: prod.productId,
          productName: prod.name,
          productionDate: prod.productionDate,
          shift: prod.shift,
          movementType: 'venda_confirmada',
          deltaQty: 0,
          resultingAvailableQty: updated.availableQty,
          actorUid: currentUser.uid,
          actorName: 'Webhook Mercado Pago',
          reason: `Pagamento confirmado do pedido ${targetOrder.orderNumber}.`,
          createdAt: now,
        });
        return updated;
      })
    );

    const updatedOrder: CanteenOrderDoc = {
      ...targetOrder,
      paymentStatus: 'confirmado',
      prepStatus: 'confirmado',
      updatedAt: now,
    };

    setOrders((prev) => prev.map((o) => (o.orderId === orderId ? updatedOrder : o)));
    setStockLogs((prev) => [...confirmLogs, ...prev]);

    try {
      await supabase
        .from('orders')
        .update({ paymentStatus: 'confirmado', prepStatus: 'confirmado', updatedAt: now })
        .eq('orderId', orderId);
    } catch (err) {
      console.error('Supabase payment confirm error:', err);
    }

    return {
      ok: true,
      message: `Pagamento do pedido ${targetOrder.orderNumber} confirmado com sucesso!`,
    };
  };

  const cancelOrExpireOrder = async (
    orderId: string,
    reasonType: 'cancelado' | 'expirado' | 'estornado'
  ): Promise<{ ok: boolean; message: string }> => {
    const targetOrder = orders.find((o) => o.orderId === orderId);
    if (!targetOrder) {
      return { ok: false, message: 'Pedido não encontrado.' };
    }

    const now = new Date().toISOString();
    const items: OrderLineItem[] = JSON.parse(targetOrder.itemsSummary || '[]');
    const releaseLogs: StockMovementLogDoc[] = [];

    setProducts((prev) =>
      prev.map((prod) => {
        const item = items.find((i) => i.productId === prod.productId);
        if (!item) return prod;
        const calc = calculateStockAfterCancelOrExpire(
          prod,
          item.quantity,
          targetOrder.paymentStatus,
          targetOrder.stockReleased,
          reasonType === 'expirado'
        );
        if (!calc.ok) return prod;

        const nextProd: CanteenProductDoc = {
          ...prod,
          reservedQty: calc.reservedQty,
          soldQty: calc.soldQty,
          availableQty: calc.availableQty,
          updatedAt: now,
        };

        releaseLogs.push({
          logId: `log-rel-${Date.now()}-${prod.productId}`,
          productId: prod.productId,
          productName: prod.name,
          productionDate: prod.productionDate,
          shift: prod.shift,
          movementType: reasonType === 'expirado' ? 'liberacao_expiracao' : 'cancelamento',
          deltaQty: item.quantity,
          resultingAvailableQty: nextProd.availableQty,
          actorUid: currentUser.uid,
          actorName: currentUser.name,
          reason: `Estoque recomposto por ${reasonType} do pedido ${targetOrder.orderNumber}.`,
          createdAt: now,
        });

        return nextProd;
      })
    );

    const updatedOrder: CanteenOrderDoc = {
      ...targetOrder,
      paymentStatus: reasonType,
      prepStatus: 'cancelado',
      stockReleased: true,
      updatedAt: now,
    };

    setOrders((prev) => prev.map((o) => (o.orderId === orderId ? updatedOrder : o)));
    setStockLogs((prev) => [...releaseLogs, ...prev]);

    try {
      await supabase
        .from('orders')
        .update({ paymentStatus: reasonType, prepStatus: 'cancelado', stockReleased: true, updatedAt: now })
        .eq('orderId', orderId);
    } catch (err) {
      console.error('Supabase cancel order error:', err);
    }

    return {
      ok: true,
      message: `Pedido ${targetOrder.orderNumber} marcado como ${reasonType}.`,
    };
  };

  const advanceOrderPrepStatus = async (
    orderId: string,
    nextPrepStatus: PrepStatus
  ): Promise<{ ok: boolean; message: string }> => {
    const targetOrder = orders.find((o) => o.orderId === orderId);
    if (!targetOrder) {
      return { ok: false, message: 'Pedido não encontrado.' };
    }

    const now = new Date().toISOString();
    const updatedOrder: CanteenOrderDoc = {
      ...targetOrder,
      prepStatus: nextPrepStatus,
      updatedAt: now,
    };

    setOrders((prev) => prev.map((o) => (o.orderId === orderId ? updatedOrder : o)));

    try {
      await supabase
        .from('orders')
        .update({ prepStatus: nextPrepStatus, updatedAt: now })
        .eq('orderId', orderId);
    } catch (err) {
      console.error('Supabase prep status error:', err);
    }

    return { ok: true, message: `Pedido ${targetOrder.orderNumber} atualizado para: ${nextPrepStatus}.` };
  };

  const saveCanteenProduct = async (
    productData: Omit<
      CanteenProductDoc,
      'productId' | 'reservedQty' | 'soldQty' | 'availableQty' | 'updatedAt'
    > & { productId?: string }
  ): Promise<{ ok: boolean; message: string }> => {
    const now = new Date().toISOString();
    const productId = productData.productId || `prod-${Date.now()}`;
    const existing = products.find((p) => p.productId === productId);

    const producedQty = productData.producedQty;
    const reservedQty = existing ? existing.reservedQty : 0;
    const soldQty = existing ? existing.soldQty : 0;
    const availableQty = Math.max(0, producedQty - reservedQty - soldQty);

    const savedProd: CanteenProductDoc = {
      ...productData,
      productId,
      producedQty,
      reservedQty,
      soldQty,
      availableQty,
      updatedAt: now,
    };

    setProducts((prev) => {
      const idx = prev.findIndex((p) => p.productId === productId);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = savedProd;
        return copy;
      }
      return [savedProd, ...prev];
    });

    try {
      await supabase.from('products').upsert([savedProd]);
    } catch (err) {
      console.error('Supabase save product error:', err);
    }

    return { ok: true, message: `Alimento "${savedProd.name}" salvo com sucesso no cardápio!` };
  };

  const toggleProductPauseOrActive = async (
    productId: string,
    field: 'paused' | 'active',
    value: boolean
  ) => {
    setProducts((prev) =>
      prev.map((p) => (p.productId === productId ? { ...p, [field]: value, updatedAt: new Date().toISOString() } : p))
    );
    const target = products.find((p) => p.productId === productId);
    if (target) {
      try {
        await supabase
          .from('products')
          .update({ [field]: value, updatedAt: new Date().toISOString() })
          .eq('productId', productId);
      } catch (err) {
        console.error('Supabase toggle product error:', err);
      }
    }
  };

  const adjustProductStock = async (
    productId: string,
    movementType: 'producao' | 'reposicao' | 'perda' | 'ajuste',
    deltaQty: number,
    reason: string
  ): Promise<{ ok: boolean; message: string }> => {
    const target = products.find((p) => p.productId === productId);
    if (!target) {
      return { ok: false, message: 'Produto não encontrado.' };
    }

    const calc = applyManualStockAdjustment(target, movementType, deltaQty);
    if (!calc.ok) {
      return { ok: false, message: calc.error || 'Erro no ajuste de estoque.' };
    }

    const now = new Date().toISOString();
    const updatedProd: CanteenProductDoc = {
      ...target,
      producedQty: calc.producedQty,
      availableQty: calc.availableQty,
      updatedAt: now,
    };

    const newLog: StockMovementLogDoc = {
      logId: `log-adj-${Date.now()}`,
      productId,
      productName: target.name,
      productionDate: target.productionDate,
      shift: target.shift,
      movementType,
      deltaQty: movementType === 'perda' ? -deltaQty : deltaQty,
      resultingAvailableQty: calc.availableQty,
      actorUid: currentUser.uid,
      actorName: currentUser.name,
      reason,
      createdAt: now,
    };

    setProducts((prev) => prev.map((p) => (p.productId === productId ? updatedProd : p)));
    setStockLogs((prev) => [newLog, ...prev]);

    try {
      await supabase.from('products').upsert([updatedProd]);
      await supabase.from('stock_logs').upsert([newLog]);
    } catch (err) {
      console.error('Supabase adjust stock error:', err);
    }

    return { ok: true, message: `Estoque de "${target.name}" ajustado com sucesso.` };
  };

  const addLinkedStudent = async (studentData: {
    fullName: string;
    birthDate: string;
    cpf: string;
    gradeId: string;
    className: string;
    shift: ShiftType;
    allergies: string;
  }): Promise<StudentRecordDoc> => {
    const studentId = `stu-${Date.now()}`;
    const now = new Date().toISOString();
    const newStudent: StudentRecordDoc = {
      studentId,
      guardianUid: currentUser.uid,
      guardianName: currentUser.name,
      fullName: studentData.fullName,
      birthDate: studentData.birthDate,
      cpf: studentData.cpf,
      gradeId: studentData.gradeId,
      className: studentData.className,
      shift: studentData.shift,
      allergies: studentData.allergies || 'Nenhuma restrição declarada.',
      createdAt: now,
    };

    setStudents((prev) => [newStudent, ...prev]);

    try {
      await supabase.from('students').upsert([newStudent]);
    } catch (err) {
      console.error('Supabase add student error:', err);
    }

    return newStudent;
  };

  const submitEnrollmentRequest = async (payload: {
    guardianName: string;
    guardianCpf: string;
    guardianEmail: string;
    guardianPhone: string;
    studentName: string;
    studentBirthDate: string;
    studentCpf: string;
    gradeId: string;
    medicalNotes: string;
    emergencyContact: string;
    lgpdConsent: boolean;
    files: Array<{ docType: string; file?: File; fileName: string; fileSizeKb: number }>;
  }): Promise<{ ok: boolean; enrollment?: EnrollmentRequestDoc; error?: string }> => {
    const grade = grades.find((g) => g.gradeId === payload.gradeId);
    if (!grade) {
      return { ok: false, error: 'Selecione uma série/turma válida.' };
    }

    const enrollmentId = `enr-${Date.now()}`;
    const randSuffix = String(Math.floor(1000 + Math.random() * 9000));
    const protocol = generateEnrollmentProtocol(2027, randSuffix);
    const now = new Date().toISOString();

    const documentsSummary: UploadedDocumentItem[] = payload.files.map((f) => ({
      docType: f.docType,
      fileName: f.fileName,
      fileSizeKb: f.fileSizeKb,
      storagePath: `enrollments/${protocol}/${f.fileName}`,
      uploadedAt: now,
      verified: true,
    }));

    const historySummary: EnrollmentHistoryEntry[] = [
      {
        timestamp: now,
        actorName: payload.guardianName,
        actorRole: 'responsavel',
        fromStatus: 'Nova',
        toStatus: 'Recebida',
        note: 'Solicitação de matrícula enviada pelo portal Supabase.',
      },
    ];

    const newEnrollment: EnrollmentRequestDoc = {
      enrollmentId,
      protocol,
      guardianUid: currentUser.uid,
      guardianName: payload.guardianName,
      guardianCpf: payload.guardianCpf,
      guardianEmail: payload.guardianEmail,
      guardianPhone: payload.guardianPhone,
      studentName: payload.studentName,
      studentBirthDate: payload.studentBirthDate,
      studentCpf: payload.studentCpf,
      gradeId: payload.gradeId,
      gradeName: grade.name,
      shift: grade.shift,
      medicalNotes: payload.medicalNotes,
      emergencyContact: payload.emergencyContact,
      lgpdConsent: payload.lgpdConsent,
      documentsSummary: JSON.stringify(documentsSummary),
      status: 'Recebida',
      correctionNote: '',
      internalNotes: 'Aguardando conferência da secretaria.',
      historySummary: JSON.stringify(historySummary),
      createdAt: now,
      updatedAt: now,
    };

    setEnrollments((prev) => [newEnrollment, ...prev]);

    try {
      await supabase.from('enrollments').upsert([newEnrollment]);
    } catch (err) {
      console.error('Supabase submit enrollment error:', err);
    }

    return { ok: true, enrollment: newEnrollment };
  };

  const resubmitEnrollmentCorrection = async (
    enrollmentId: string,
    updatedNotes: string,
    additionalDocName?: string
  ): Promise<{ ok: boolean; message: string }> => {
    const target = enrollments.find((e) => e.enrollmentId === enrollmentId);
    if (!target) {
      return { ok: false, message: 'Matrícula não encontrada.' };
    }

    const now = new Date().toISOString();
    const history: EnrollmentHistoryEntry[] = JSON.parse(target.historySummary || '[]');
    history.push({
      timestamp: now,
      actorName: currentUser.name,
      actorRole: 'responsavel',
      fromStatus: target.status,
      toStatus: 'Em análise',
      note: additionalDocName
        ? `Correção enviada com documento adicional: ${additionalDocName}.`
        : `Correção enviada: ${updatedNotes}`,
    });

    const updated: EnrollmentRequestDoc = {
      ...target,
      status: 'Em análise',
      correctionNote: '',
      medicalNotes: updatedNotes ? `${target.medicalNotes} | Correção: ${updatedNotes}` : target.medicalNotes,
      historySummary: JSON.stringify(history),
      updatedAt: now,
    };

    setEnrollments((prev) => prev.map((e) => (e.enrollmentId === enrollmentId ? updated : e)));

    try {
      await supabase
        .from('enrollments')
        .update({ status: 'Em análise', correctionNote: '', medicalNotes: updated.medicalNotes, historySummary: updated.historySummary, updatedAt: now })
        .eq('enrollmentId', enrollmentId);
    } catch (err) {
      console.error('Supabase resubmit error:', err);
    }

    return { ok: true, message: 'Correção enviada com sucesso para a secretaria!' };
  };

  const updateEnrollmentStatusBySecretaria = async (params: {
    enrollmentId: string;
    nextStatus: EnrollmentStatus;
    correctionNote: string;
    internalNotes: string;
  }): Promise<{ ok: boolean; message: string }> => {
    const target = enrollments.find((e) => e.enrollmentId === params.enrollmentId);
    if (!target) {
      return { ok: false, message: 'Solicitação de matrícula não encontrada.' };
    }

    const currentGrade = grades.find((g) => g.gradeId === target.gradeId);
    if (currentGrade) {
      const transition = calculateGradeVacancyTransition(
        currentGrade.occupiedVacancies,
        currentGrade.totalVacancies,
        target.status,
        params.nextStatus
      );
      if (!transition.ok) {
        return { ok: false, message: transition.error || 'Erro na alocação de vagas.' };
      }

      if (transition.nextOccupied !== currentGrade.occupiedVacancies) {
        const updatedGrade = { ...currentGrade, occupiedVacancies: transition.nextOccupied, updatedAt: new Date().toISOString() };
        setGrades((prev) => prev.map((g) => (g.gradeId === currentGrade.gradeId ? updatedGrade : g)));
        try {
          await supabase.from('grades').upsert([updatedGrade]);
        } catch {}
      }
    }

    const now = new Date().toISOString();
    const history: EnrollmentHistoryEntry[] = JSON.parse(target.historySummary || '[]');
    history.push({
      timestamp: now,
      actorName: currentUser.name,
      actorRole: currentUser.role,
      fromStatus: target.status,
      toStatus: params.nextStatus,
      note: params.nextStatus === 'Correção necessária' ? params.correctionNote : params.internalNotes,
    });

    const updated: EnrollmentRequestDoc = {
      ...target,
      status: params.nextStatus,
      correctionNote: params.correctionNote,
      internalNotes: params.internalNotes,
      historySummary: JSON.stringify(history),
      updatedAt: now,
    };

    setEnrollments((prev) => prev.map((e) => (e.enrollmentId === params.enrollmentId ? updated : e)));

    try {
      await supabase
        .from('enrollments')
        .update({
          status: params.nextStatus,
          correctionNote: params.correctionNote,
          internalNotes: params.internalNotes,
          historySummary: updated.historySummary,
          updatedAt: now,
        })
        .eq('enrollmentId', params.enrollmentId);
    } catch (err) {
      console.error('Supabase update enrollment status error:', err);
    }

    return { ok: true, message: `Matrícula ${target.protocol} atualizada para: ${params.nextStatus}.` };
  };

  const updateGradeConfig = async (
    gradeId: string,
    updates: Partial<Pick<GradeConfigDoc, 'totalVacancies' | 'enrollmentPeriodOpen' | 'name' | 'shift'>>
  ) => {
    const now = new Date().toISOString();
    setGrades((prev) =>
      prev.map((g) => (g.gradeId === gradeId ? { ...g, ...updates, updatedAt: now } : g))
    );
    const target = grades.find((g) => g.gradeId === gradeId);
    if (target) {
      const updated = { ...target, ...updates, updatedAt: now };
      try {
        await supabase.from('grades').upsert([updated]);
      } catch (err) {
        console.error('Supabase update grade error:', err);
      }
    }
  };

  const createNewGradeConfig = async (data: {
    name: string;
    segment: string;
    shift: ShiftType;
    totalVacancies: number;
  }) => {
    const gradeId = `grade-${Date.now()}`;
    const now = new Date().toISOString();
    const newGrade: GradeConfigDoc = {
      gradeId,
      name: data.name,
      segment: data.segment,
      shift: data.shift,
      totalVacancies: data.totalVacancies,
      occupiedVacancies: 0,
      enrollmentPeriodOpen: true,
      updatedAt: now,
    };

    setGrades((prev) => [...prev, newGrade]);
    try {
      await supabase.from('grades').upsert([newGrade]);
    } catch (err) {
      console.error('Supabase create grade error:', err);
    }
  };

  const updateUserRoleByAdmin = async (uid: string, newRole: UserRole) => {
    setUsersList((prev) =>
      prev.map((u) => (u.uid === uid ? { ...u, role: newRole, updatedAt: new Date().toISOString() } : u))
    );
    try {
      await supabase
        .from('users')
        .update({ role: newRole, updatedAt: new Date().toISOString() })
        .eq('uid', uid);
    } catch (err) {
      console.error('Supabase update role error:', err);
    }
  };

  const updateOperationalConfig = (updates: Partial<OperationalConfig>) => {
    setOperationalConfig((prev) => ({ ...prev, ...updates }));
  };

  const markNotificationRead = async (notificationId: string) => {
    setNotifications((prev) =>
      prev.map((n) => (n.notificationId === notificationId ? { ...n, read: true } : n))
    );
  };

  return (
    <IestStoreContext.Provider
      value={{
        firebaseUser,
        authReady,
        currentUser,
        activeRole,
        setActiveRole,
        loginWithGoogle,
        logoutUser,
        updateGuardianProfile,
        grades,
        products,
        students,
        enrollments,
        orders,
        stockLogs,
        notifications,
        usersList,
        operationalConfig,
        backendStatus,
        cart,
        addToCart,
        updateCartQuantity,
        removeFromCart,
        clearCart,
        createCanteenOrder,
        confirmOrderPaymentWebhook,
        cancelOrExpireOrder,
        advanceOrderPrepStatus,
        saveCanteenProduct,
        toggleProductPauseOrActive,
        adjustProductStock,
        addLinkedStudent,
        submitEnrollmentRequest,
        resubmitEnrollmentCorrection,
        updateEnrollmentStatusBySecretaria,
        updateGradeConfig,
        createNewGradeConfig,
        updateUserRoleByAdmin,
        updateOperationalConfig,
        markNotificationRead,
        directorPassword,
        setDirectorPassword,
        canteenPassword,
        setCanteenPassword,
      }}
    >
      {children}
    </IestStoreContext.Provider>
  );
};

export const useIestStore = () => {
  const context = useContext(IestStoreContext);
  if (!context) {
    throw new Error('useIestStore must be used within an IestStoreProvider');
  }
  return context;
};
