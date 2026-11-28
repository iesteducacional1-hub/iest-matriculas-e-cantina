import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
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
  DocumentAuditAction,
  DocumentAuditLogDoc,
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
import {
  ENROLLMENT_DOCS_BUCKET,
  ENROLLMENT_SIGNED_URL_TTL_SECONDS,
  validateEnrollmentFileInBrowser,
  buildPiiFreeEnrollmentStoragePath,
  normalizeEnrollmentStoragePath,
  isLegacySimulatedStoragePath,
  canActorAccessDocument,
  validateStoragePathMatchesRlsPolicy,
  formatStorageDiagnosticSummary,
  type StorageUploadDiagnostic,
} from '../utils/enrollmentStorage';
import {
  isValidUploadedDocumentLink,
  filterFilesForEnrollmentSubmission,
  type StudentEnrollmentOrigin,
} from '../utils/enrollmentDraftStorage';
import {
  createRealtimeCoalescer,
  shouldSyncCatalogToServer,
  resolveEffectiveUserRole,
  type SyncTableKey,
} from '../utils/supabaseSync';
import imgSanduicheAsset from '../assets/images/food_sanduiche_natural_1793894276484.jpg';
import imgSucoAsset from '../assets/images/food_suco_natural_1793894277807.jpg';
import imgSalgadoAsset from '../assets/images/food_salgado_assado_1793894278589.jpg';

export const IEST_LOGO_IMAGE = '/assets/aistudio/WhatsApp_Image_2026-11-06_at_11.45.45_38941393.jpeg';
export const HERO_CAMPUS_IMAGE = '/assets/aistudio/images_f84709cb.jpg';
export const IMG_SANDUICHE = imgSanduicheAsset;
export const IMG_SUCO = imgSucoAsset;
export const IMG_SALGADO = imgSalgadoAsset;

function resolveBundledProductImageUrl(rawUrl?: string): string {
  if (!rawUrl) return IMG_SANDUICHE;
  if (rawUrl.includes('food_sanduiche_natural_1793894276484')) return IMG_SANDUICHE;
  if (rawUrl.includes('food_suco_natural_1793894277807')) return IMG_SUCO;
  if (rawUrl.includes('food_salgado_assado_1793894278589')) return IMG_SALGADO;
  return rawUrl;
}

export interface CartItemState {
  product: CanteenProductDoc;
  quantity: number;
}

interface IestStoreContextValue {
  firebaseUser: SupabaseUser | null; // Aliased for component compatibility with Supabase user
  authReady: boolean;
  syncingData: boolean;
  refreshDataFromSupabase: () => Promise<void>;
  loadDocumentAuditLogs: (force?: boolean) => Promise<void>;
  currentUser: UserProfileDoc;
  activeRole: UserRole;
  setActiveRole: (role: UserRole) => void;
  loginWithGoogle: () => Promise<void>;
  loginWithEmailPassword: (email: string, password: string) => Promise<{ ok: boolean; message: string }>;
  registerWithEmailPassword: (
    email: string,
    password: string,
    fullName: string
  ) => Promise<{ ok: boolean; message: string; needsEmailConfirmation?: boolean }>;
  sendMagicLink: (email: string) => Promise<{ ok: boolean; message: string }>;
  logoutUser: () => Promise<void>;
  updateGuardianProfile: (updates: { name: string; cpf: string; phone: string }) => Promise<{ ok: boolean; message: string }>;

  grades: GradeConfigDoc[];
  products: CanteenProductDoc[];
  students: StudentRecordDoc[];
  enrollments: EnrollmentRequestDoc[];
  orders: CanteenOrderDoc[];
  stockLogs: StockMovementLogDoc[];
  notifications: UserNotificationDoc[];
  documentAuditLogs: DocumentAuditLogDoc[];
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
  ) => Promise<{ ok: boolean; message: string }>;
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
  }) => Promise<{ ok: boolean; student?: StudentRecordDoc; message: string }>;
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
    files: Array<{
      docType: string;
      file?: File;
      fileName: string;
      fileSizeKb: number;
      uploadedItem?: UploadedDocumentItem;
    }>;
    contractVersion?: string;
    contractHash?: string;
    contractStatus?: 'pendente_leitura' | 'formalizado_eletronicamente' | 'aguardando_assinatura_presencial';
    guardianDetails?: string;
    contractChoices?: string;
    imageAuthorization?: 'pendente' | 'autorizado' | 'nao_autorizado';
    evidenceSummary?: string;
    studentOrigin?: StudentEnrollmentOrigin;
  }) => Promise<{ ok: boolean; enrollment?: EnrollmentRequestDoc; error?: string; diagnostic?: string }>;
  resubmitEnrollmentCorrection: (
    enrollmentId: string,
    updatedNotes: string,
    additionalFile?: File,
    additionalDocType?: string
  ) => Promise<{ ok: boolean; message: string; diagnostic?: string }>;
  getEnrollmentDocumentSignedUrl: (params: {
    enrollmentId: string;
    storagePath: string;
    action: 'view' | 'download';
    displayFileName?: string;
  }) => Promise<{ ok: boolean; signedUrl?: string; expiresInSeconds?: number; error?: string }>;
  deleteEnrollmentDocument: (params: {
    enrollmentId: string;
    storagePath: string;
  }) => Promise<{ ok: boolean; message: string }>;
  cleanupOrphanedEnrollmentFiles: (
    enrollmentId: string
  ) => Promise<{ ok: boolean; removedCount: number; message: string }>;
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
  ) => Promise<{ ok: boolean; message: string }>;
  createNewGradeConfig: (data: {
    name: string;
    segment: string;
    shift: ShiftType;
    totalVacancies: number;
  }) => Promise<{ ok: boolean; message: string }>;
  updateUserRoleByAdmin: (uid: string, newRole: UserRole) => Promise<{ ok: boolean; message: string }>;
  updateOperationalConfig: (updates: Partial<OperationalConfig>) => Promise<{ ok: boolean; message: string }>;
  markNotificationRead: (notificationId: string) => Promise<{ ok: boolean; message: string }>;
  staffTokens: { diretor: string | null; cozinha: string | null };
  setStaffPortalToken: (portal: 'diretor' | 'cozinha', token: string | null) => void;
  changeStaffPortalPassword: (
    portal: 'diretor' | 'cozinha',
    currentPassword: string,
    newPassword: string
  ) => Promise<{ ok: boolean; message: string }>;
}

const IestStoreContext = createContext<IestStoreContextValue | undefined>(undefined);

export const IestStoreProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [firebaseUser, setFirebaseUser] = useState<SupabaseUser | null>(null);
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [syncingData, setSyncingData] = useState<boolean>(false);
  const [activeRole, setActiveRoleState] = useState<UserRole>('responsavel');

  const [usersList, setUsersList] = useState<UserProfileDoc[]>([]);
  const [grades, setGrades] = useState<GradeConfigDoc[]>([]);
  const [products, setProducts] = useState<CanteenProductDoc[]>([]);
  const [students, setStudents] = useState<StudentRecordDoc[]>([]);
  const [enrollments, setEnrollments] = useState<EnrollmentRequestDoc[]>([]);
  const [orders, setOrders] = useState<CanteenOrderDoc[]>([]);
  const [stockLogs, setStockLogs] = useState<StockMovementLogDoc[]>([]);
  const [notifications, setNotifications] = useState<UserNotificationDoc[]>([]);
  const [documentAuditLogs, setDocumentAuditLogs] = useState<DocumentAuditLogDoc[]>([]);
  const [cart, setCart] = useState<CartItemState[]>([]);

  const firebaseUserRef = useRef<SupabaseUser | null>(null);
  firebaseUserRef.current = firebaseUser;
  const authoritativeRoleRef = useRef<UserRole>('responsavel');
  const lastCatalogSyncSigRef = useRef<string>('');
  const syncedProfileUidRef = useRef<string | null>(null);
  const profileSyncPromiseRef = useRef<{ uid: string; promise: Promise<void> } | null>(null);
  const cachedSelfProfileRef = useRef<{
    uid: string;
    role: UserRole;
    profile?: UserProfileDoc;
    fetchedAt: number;
  } | null>(null);
  const fullRefreshPromiseRef = useRef<Promise<void> | null>(null);
  const fullRefreshTargetUidRef = useRef<string | null>(null);
  const lastAuditLogsLoadAtRef = useRef<number>(0);
  const lastAuditLogsScopeRef = useRef<string>('');

  const [staffTokens, setStaffTokens] = useState<{
    diretor: string | null;
    cozinha: string | null;
  }>({
    diretor: null,
    cozinha: null,
  });

  const setStaffPortalToken = useCallback(
    (portal: 'diretor' | 'cozinha', token: string | null) => {
      setStaffTokens((prev) => ({ ...prev, [portal]: token }));
    },
    []
  );

  const changeStaffPortalPassword = useCallback(
    async (
      portal: 'diretor' | 'cozinha',
      currentPassword: string,
      newPassword: string
    ): Promise<{ ok: boolean; message: string }> => {
      const token = staffTokens[portal];
      if (!token) {
        return { ok: false, message: 'Sessão do portal expirada. Faça login novamente.' };
      }
      try {
        const res = await fetch('/api/staff/change-password', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ portalType: portal, currentPassword, newPassword }),
        });
        const data = await res.json();
        if (!res.ok) {
          return { ok: false, message: data.error || 'Falha ao alterar senha.' };
        }
        return { ok: true, message: data.message || 'Senha alterada com sucesso no servidor!' };
      } catch {
        return { ok: false, message: 'Erro de comunicação ao alterar a senha.' };
      }
    },
    [staffTokens]
  );

  const [operationalConfig, setOperationalConfig] = useState<OperationalConfig>({
    schoolName: 'Instituto Educacional Santa Teresinha (IEST)',
    academicYear: '2027',
    enrollmentPeriodLabel: 'A definir pela Direção',
    morningOrderWindow: '06:30 às 10:30',
    afternoonOrderWindow: '11:30 às 15:45',
    reservationMinutes: 15,
    allowAuthorizedInPersonPayment: true,
    lgpdDpoContact: '',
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
      return {
        uid: firebaseUser.id,
        name: firebaseUser.user_metadata?.full_name || firebaseUser.email || '',
        email: firebaseUser.email || '',
        cpf: '',
        phone: '',
        role: activeRole,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
    }

    return {
      uid: '',
      name: '',
      email: '',
      cpf: '',
      phone: '',
      role: activeRole,
      createdAt: '',
      updatedAt: '',
    };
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
    const activeToken = staffTokens.cozinha || staffTokens.diretor;
    const syncCheck = shouldSyncCatalogToServer({
      staffToken: activeToken,
      products,
      lastSyncedSignature: lastCatalogSyncSigRef.current,
    });
    if (!syncCheck.shouldSync || !activeToken) {
      return;
    }
    lastCatalogSyncSigRef.current = syncCheck.nextSignature;
    fetch('/api/stock/sync', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${activeToken}`,
      },
      body: JSON.stringify({ products }),
    }).catch(() => {});
  }, [products, staffTokens.cozinha, staffTokens.diretor]);

  // Supabase Auth state listener (deduplicated per user UID)
  useEffect(() => {
    let active = true;

    const syncUserProfileOnce = async (user: SupabaseUser | null) => {
      if (!user) {
        syncedProfileUidRef.current = null;
        profileSyncPromiseRef.current = null;
        cachedSelfProfileRef.current = null;
        authoritativeRoleRef.current = 'responsavel';
        setActiveRoleState('responsavel');
        setStudents([]);
        setEnrollments([]);
        setOrders([]);
        setUsersList([]);
        setStockLogs([]);
        setNotifications([]);
        setDocumentAuditLogs([]);
        lastAuditLogsLoadAtRef.current = 0;
        lastAuditLogsScopeRef.current = '';
        return;
      }

      if (syncedProfileUidRef.current === user.id && cachedSelfProfileRef.current?.uid === user.id) {
        return;
      }
      if (profileSyncPromiseRef.current?.uid === user.id) {
        return profileSyncPromiseRef.current.promise;
      }

      syncedProfileUidRef.current = user.id;
      const defaultRole = resolveEffectiveUserRole({ email: user.email });
      // Ensure authoritativeRoleRef immediately reflects at least the resolved email role while profile loads
      if (authoritativeRoleRef.current === 'responsavel' && defaultRole !== 'responsavel') {
        authoritativeRoleRef.current = defaultRole;
      }

      const task = (async () => {
        try {
          const { data: existingProfile, error: fetchErr } = await supabase
            .from('users')
            .select('*')
            .eq('uid', user.id)
            .maybeSingle();

          if (!active) return;

          if (fetchErr) {
            if (
              fetchErr.code === '42501' ||
              fetchErr.message?.toLowerCase().includes('permission denied')
            ) {
              console.warn('Supabase users permission warning:', fetchErr.message);
            } else {
              console.error('Supabase user fetch error:', fetchErr.message);
            }
          }

          if (existingProfile) {
            const resolvedRole = resolveEffectiveUserRole({
              email: user.email,
              profileRole: existingProfile.role,
            });
            const normalizedProfile = { ...existingProfile, role: resolvedRole };
            cachedSelfProfileRef.current = {
              uid: user.id,
              role: resolvedRole,
              profile: normalizedProfile,
              fetchedAt: Date.now(),
            };
            authoritativeRoleRef.current = resolvedRole;
            setActiveRoleState(resolvedRole);
            setUsersList((prev) => {
              const others = prev.filter((u) => u.uid !== existingProfile.uid);
              return [normalizedProfile, ...others];
            });
          } else if (!fetchErr) {
            authoritativeRoleRef.current = defaultRole;
            setActiveRoleState(defaultRole);
            const now = new Date().toISOString();
            const userDoc: UserProfileDoc = {
              uid: user.id,
              name: (user.user_metadata?.full_name || user.email || '').slice(0, 120),
              email: (user.email || '').slice(0, 160),
              cpf: '',
              phone: '',
              role: defaultRole,
              createdAt: now,
              updatedAt: now,
            };

            const { error: insertErr } = await supabase.from('users').upsert([userDoc]);
            if (!active) return;
            if (insertErr) {
              if (
                insertErr.code === '42501' ||
                insertErr.message?.toLowerCase().includes('permission denied')
              ) {
                console.warn('Supabase user upsert permission warning:', insertErr.message);
              } else {
                console.error('Supabase user upsert error:', insertErr.message);
              }
            } else {
              cachedSelfProfileRef.current = {
                uid: user.id,
                role: defaultRole,
                profile: userDoc,
                fetchedAt: Date.now(),
              };
              setUsersList((prev) => {
                const others = prev.filter((u) => u.uid !== userDoc.uid);
                return [userDoc, ...others];
              });
            }
          } else {
            authoritativeRoleRef.current = defaultRole;
            setActiveRoleState(defaultRole);
          }
        } catch (error) {
          console.error('Supabase auth profile sync error:', error);
        } finally {
          if (profileSyncPromiseRef.current?.uid === user.id) {
            profileSyncPromiseRef.current = null;
          }
        }
      })();

      profileSyncPromiseRef.current = { uid: user.id, promise: task };
      return task;
    };

    supabase.auth.getSession().then(({ data: { session } }) => {
      if (!active) return;
      const sessionUser = session?.user ?? null;
      setFirebaseUser((prev) =>
        prev?.id === sessionUser?.id ? prev : sessionUser
      );
      setAuthReady(true);
      void syncUserProfileOnce(sessionUser);
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange(async (event, session) => {
      if (!active) return;
      const user = session?.user ?? null;
      setFirebaseUser((prev) => {
        if (prev?.id === user?.id && event !== 'USER_UPDATED') {
          return prev;
        }
        return user;
      });
      setAuthReady(true);
      await syncUserProfileOnce(user);
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  const formatSupabaseActionError = (err: { message?: string; code?: string } | null | undefined, action: string): string => {
    const raw = err?.message || '';
    if (
      raw.toLowerCase().includes('row-level security') ||
      raw.toLowerCase().includes('permission denied') ||
      err?.code === '42501'
    ) {
      return `Permissão negada no Supabase (RLS) para ${action}. Verifique se sua conta autenticada possui o perfil autorizado (${activeRole}).`;
    }
    return raw ? `Erro ao ${action} no Supabase: ${raw}` : `Não foi possível ${action} no Supabase.`;
  };

  const isPermDeniedErr = (err?: { code?: string; message?: string } | null) =>
    err?.code === '42501' || Boolean(err?.message?.toLowerCase().includes('permission denied'));

  const fetchGradesTable = useCallback(async () => {
    try {
      const { data, error } = await supabase
        .from('grades')
        .select('*')
        .order('name', { ascending: true });
      if (error) {
        console.error('Supabase grades load error:', error.message);
      } else if (data) {
        setGrades(data);
      }
    } catch {}
  }, []);

  const fetchProductsTable = useCallback(async () => {
    try {
      const { data, error } = await supabase
        .from('products')
        .select('*')
        .order('name', { ascending: true });
      if (error) {
        console.error('Supabase products load error:', error.message);
      } else if (data) {
        setProducts(
          data.map((p: CanteenProductDoc) => ({
            ...p,
            imageUrl: resolveBundledProductImageUrl(p.imageUrl),
          }))
        );
      }
    } catch {}
  }, []);

  const fetchOperationalConfigTable = useCallback(async () => {
    try {
      const { data, error } = await supabase
        .from('operational_config')
        .select('*')
        .eq('id', 'default')
        .maybeSingle();
      if (!error && data) {
        setOperationalConfig((prev) => ({
          ...prev,
          schoolName: data.schoolName || prev.schoolName,
          academicYear: data.academicYear || prev.academicYear,
          enrollmentPeriodLabel: data.enrollmentPeriodLabel || prev.enrollmentPeriodLabel,
          morningOrderWindow: data.morningOrderWindow || prev.morningOrderWindow,
          afternoonOrderWindow: data.afternoonOrderWindow || prev.afternoonOrderWindow,
          reservationMinutes:
            typeof data.reservationMinutes === 'number'
              ? data.reservationMinutes
              : prev.reservationMinutes,
          allowAuthorizedInPersonPayment:
            typeof data.allowAuthorizedInPersonPayment === 'boolean'
              ? data.allowAuthorizedInPersonPayment
              : prev.allowAuthorizedInPersonPayment,
          lgpdDpoContact: data.lgpdDpoContact ?? prev.lgpdDpoContact,
          dataRetentionMonths:
            typeof data.dataRetentionMonths === 'number'
              ? data.dataRetentionMonths
              : prev.dataRetentionMonths,
        }));
      }
    } catch {}
  }, []);

  const fetchStockLogsTable = useCallback(async (role: UserRole) => {
    if (role !== 'direcao' && role !== 'secretaria' && role !== 'cozinheira') return;
    try {
      const { data, error } = await supabase
        .from('stock_logs')
        .select('*')
        .order('createdAt', { ascending: false });
      if (error) {
        if (isPermDeniedErr(error)) {
          console.warn('Supabase stock_logs permission warning:', error.message);
        } else {
          console.error('Supabase stock_logs load error:', error.message);
        }
      } else if (data) {
        setStockLogs(data);
      }
    } catch {}
  }, []);

  const fetchStudentsTable = useCallback(async (userId: string, role: UserRole) => {
    const isStaff = role === 'direcao' || role === 'secretaria' || role === 'cozinheira';
    try {
      let query = supabase.from('students').select('*').order('createdAt', { ascending: false });
      if (!isStaff) {
        query = query.eq('guardianUid', userId);
      }
      const { data, error } = await query;
      if (error) {
        if (isPermDeniedErr(error)) {
          console.warn('Supabase students permission warning:', error.message);
        } else {
          console.error('Supabase students load error:', error.message);
        }
      } else if (data) {
        setStudents(data);
      }
    } catch {}
  }, []);

  const fetchEnrollmentsTable = useCallback(async (userId: string, role: UserRole) => {
    if (role === 'cozinheira') return;
    try {
      let query = supabase.from('enrollments').select('*').order('createdAt', { ascending: false });
      if (role === 'responsavel') {
        query = query.eq('guardianUid', userId);
      }
      const { data, error } = await query;
      if (error) {
        if (isPermDeniedErr(error)) {
          console.warn('Supabase enrollments permission warning:', error.message);
        } else {
          console.error('Supabase enrollments load error:', error.message);
        }
      } else if (data) {
        setEnrollments(data);
      }
    } catch {}
  }, []);

  const fetchOrdersTable = useCallback(async (userId: string, role: UserRole) => {
    try {
      let query = supabase.from('orders').select('*').order('createdAt', { ascending: false });
      if (role !== 'direcao' && role !== 'cozinheira') {
        query = query.eq('guardianUid', userId);
      }
      const { data, error } = await query;
      if (error) {
        if (isPermDeniedErr(error)) {
          console.warn(
            'Supabase orders permission warning (execute supabase_fix_permissions.sql no SQL Editor):',
            error.message
          );
        } else {
          console.error('Supabase orders load error:', error.message);
        }
      } else if (data) {
        setOrders(data);
      }
    } catch {}
  }, []);

  const fetchUsersTable = useCallback(
    async (userId: string, role: UserRole, email?: string | null) => {
      try {
        let query = supabase.from('users').select('*').order('name', { ascending: true });
        if (role !== 'direcao' && role !== 'secretaria') {
          query = query.eq('uid', userId);
        }
        const { data, error } = await query;
        if (error) {
          if (isPermDeniedErr(error)) {
            console.warn(
              'Supabase users permission warning (execute supabase_fix_permissions.sql no SQL Editor):',
              error.message
            );
          } else {
            console.error('Supabase users load error:', error.message);
          }
        } else if (data) {
          setUsersList(data);
          const selfRow = data.find((u: UserProfileDoc) => u.uid === userId);
          if (selfRow) {
            const resolvedRole = resolveEffectiveUserRole({
              email,
              profileRole: selfRow.role,
            });
            cachedSelfProfileRef.current = {
              uid: userId,
              role: resolvedRole,
              profile: { ...selfRow, role: resolvedRole },
              fetchedAt: Date.now(),
            };
            authoritativeRoleRef.current = resolvedRole;
            setActiveRoleState(resolvedRole);
          }
        }
      } catch {}
    },
    []
  );

  const fetchNotificationsTable = useCallback(async (userId: string) => {
    try {
      const { data, error } = await supabase
        .from('notifications')
        .select('*')
        .eq('targetUid', userId)
        .order('createdAt', { ascending: false });
      if (!error && data) {
        setNotifications(data);
      }
    } catch {}
  }, []);

  // On-demand loader for document_audit_logs (used in Director Portal without penalizing every refresh)
  const loadDocumentAuditLogs = useCallback(async (force = false) => {
    const user = firebaseUserRef.current;
    if (!user) {
      setDocumentAuditLogs([]);
      lastAuditLogsScopeRef.current = '';
      return;
    }
    if (profileSyncPromiseRef.current?.uid === user.id) {
      await profileSyncPromiseRef.current.promise;
    }
    const role = authoritativeRoleRef.current;
    if (role === 'cozinheira') {
      setDocumentAuditLogs([]);
      return;
    }
    const scopeKey = `${user.id}:${role}`;
    const now = Date.now();
    if (
      !force &&
      lastAuditLogsScopeRef.current === scopeKey &&
      lastAuditLogsLoadAtRef.current > 0 &&
      now - lastAuditLogsLoadAtRef.current < 15_000
    ) {
      return;
    }
    try {
      const { data: auditData, error: auditErr } = await supabase
        .from('document_audit_logs')
        .select('*')
        .order('createdAt', { ascending: false })
        .limit(100);
      if (!auditErr && auditData) {
        lastAuditLogsLoadAtRef.current = Date.now();
        lastAuditLogsScopeRef.current = scopeKey;
        setDocumentAuditLogs(auditData as DocumentAuditLogDoc[]);
      }
    } catch {}
  }, []);

  // Fetch all authorized tables from Supabase (parallelized & deduplicated per target UID)
  const executeFullRefresh = useCallback(
    async (options?: { useRecentRoleCache?: boolean }): Promise<void> => {
      const useRecentRoleCache = options?.useRecentRoleCache ?? false;
      const targetUid = firebaseUserRef.current?.id || null;

      if (fullRefreshPromiseRef.current) {
        if (fullRefreshTargetUidRef.current === targetUid && useRecentRoleCache) {
          return fullRefreshPromiseRef.current;
        }
        try {
          await fullRefreshPromiseRef.current;
        } catch {}
      }

      const run = async () => {
        setSyncingData(true);
        try {
          const user = firebaseUserRef.current;
          const publicLoads = Promise.allSettled([
            fetchGradesTable(),
            fetchProductsTable(),
            fetchOperationalConfigTable(),
          ]);

          if (!user) {
            setStockLogs([]);
            setStudents([]);
            setEnrollments([]);
            setOrders([]);
            setUsersList([]);
            setNotifications([]);
            setDocumentAuditLogs([]);
            await publicLoads;
            return;
          }

          if (profileSyncPromiseRef.current?.uid === user.id) {
            await profileSyncPromiseRef.current.promise;
          }

          let effectiveRole = resolveEffectiveUserRole({ email: user.email });
          const cached = cachedSelfProfileRef.current;
          const cacheFresh = Boolean(
            useRecentRoleCache &&
              cached &&
              cached.uid === user.id &&
              Date.now() - cached.fetchedAt < 10_000
          );

          if (cacheFresh && cached) {
            effectiveRole = cached.role;
          } else {
            try {
              const { data: selfProfile } = await supabase
                .from('users')
                .select('*')
                .eq('uid', user.id)
                .maybeSingle();
              effectiveRole = resolveEffectiveUserRole({
                email: user.email,
                profileRole: selfProfile?.role,
              });
              if (selfProfile) {
                const normalized = { ...selfProfile, role: effectiveRole };
                cachedSelfProfileRef.current = {
                  uid: user.id,
                  role: effectiveRole,
                  profile: normalized,
                  fetchedAt: Date.now(),
                };
                if (effectiveRole !== 'direcao' && effectiveRole !== 'secretaria') {
                  setUsersList([normalized]);
                }
              }
            } catch {}
          }

          authoritativeRoleRef.current = effectiveRole;
          setActiveRoleState(effectiveRole);

          const needFullUsersFetch =
            effectiveRole === 'direcao' ||
            effectiveRole === 'secretaria' ||
            !cachedSelfProfileRef.current?.profile;

          const userLoads: Promise<unknown>[] = [
            publicLoads,
            fetchStudentsTable(user.id, effectiveRole),
            fetchOrdersTable(user.id, effectiveRole),
            fetchNotificationsTable(user.id),
          ];

          if (effectiveRole !== 'cozinheira') {
            userLoads.push(fetchEnrollmentsTable(user.id, effectiveRole));
          }
          if (
            effectiveRole === 'direcao' ||
            effectiveRole === 'secretaria' ||
            effectiveRole === 'cozinheira'
          ) {
            userLoads.push(fetchStockLogsTable(effectiveRole));
          }
          if (needFullUsersFetch) {
            userLoads.push(fetchUsersTable(user.id, effectiveRole, user.email));
          }

          await Promise.allSettled(userLoads);
        } finally {
          setSyncingData(false);
          fullRefreshPromiseRef.current = null;
          fullRefreshTargetUidRef.current = null;
        }
      };

      const promise = run();
      fullRefreshTargetUidRef.current = targetUid;
      fullRefreshPromiseRef.current = promise;
      return promise;
    },
    [
      fetchGradesTable,
      fetchProductsTable,
      fetchOperationalConfigTable,
      fetchStudentsTable,
      fetchOrdersTable,
      fetchNotificationsTable,
      fetchEnrollmentsTable,
      fetchStockLogsTable,
      fetchUsersTable,
    ]
  );

  // Manual full refresh always bypasses short-lived role cache to ensure fresh data & permissions
  const refreshDataFromSupabase = useCallback(async () => {
    await executeFullRefresh({ useRecentRoleCache: false });
  }, [executeFullRefresh]);

  const activeAuthUid = firebaseUser?.id || null;

  // Initial load + selective, debounced Supabase Realtime synchronization (paused when tab hidden)
  useEffect(() => {
    if (!authReady) return;
    void executeFullRefresh({ useRecentRoleCache: true });

    const coalescer = createRealtimeCoalescer({
      debounceMs: 300,
      isHidden: () =>
        typeof document !== 'undefined' && document.visibilityState === 'hidden',
      onFlush: async (dirtyTables: SyncTableKey[]) => {
        const user = firebaseUserRef.current;
        const role = authoritativeRoleRef.current;
        const tasks: Promise<unknown>[] = [];

        for (const table of dirtyTables) {
          switch (table) {
            case 'grades':
              tasks.push(fetchGradesTable());
              break;
            case 'products':
              tasks.push(fetchProductsTable());
              break;
            case 'operational_config':
              tasks.push(fetchOperationalConfigTable());
              break;
            case 'students':
              if (user) tasks.push(fetchStudentsTable(user.id, role));
              break;
            case 'enrollments':
              if (user) tasks.push(fetchEnrollmentsTable(user.id, role));
              break;
            case 'orders':
              if (user) tasks.push(fetchOrdersTable(user.id, role));
              break;
            case 'stock_logs':
              if (user) tasks.push(fetchStockLogsTable(role));
              break;
            case 'notifications':
              if (user) tasks.push(fetchNotificationsTable(user.id));
              break;
            case 'users':
              if (user) tasks.push(fetchUsersTable(user.id, role, user.email));
              break;
          }
        }

        if (tasks.length > 0) {
          await Promise.allSettled(tasks);
        }
      },
    });

    const handleVisibilityChange = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        void coalescer.flushIfVisible();
      }
    };

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityChange);
    }

    const channel = supabase
      .channel(`iest-realtime-${activeAuthUid || 'anon'}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'grades' }, () => {
        coalescer.enqueue('grades');
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'products' }, () => {
        coalescer.enqueue('products');
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'operational_config' }, () => {
        coalescer.enqueue('operational_config');
      });

    if (activeAuthUid) {
      channel
        .on('postgres_changes', { event: '*', schema: 'public', table: 'students' }, () => {
          coalescer.enqueue('students');
        })
        .on('postgres_changes', { event: '*', schema: 'public', table: 'enrollments' }, () => {
          coalescer.enqueue('enrollments');
        })
        .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, () => {
          coalescer.enqueue('orders');
        })
        .on('postgres_changes', { event: '*', schema: 'public', table: 'stock_logs' }, () => {
          coalescer.enqueue('stock_logs');
        })
        .on('postgres_changes', { event: '*', schema: 'public', table: 'notifications' }, () => {
          coalescer.enqueue('notifications');
        })
        .on('postgres_changes', { event: '*', schema: 'public', table: 'users' }, () => {
          coalescer.enqueue('users');
        });
    }

    channel.subscribe();

    return () => {
      coalescer.dispose();
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityChange);
      }
      supabase.removeChannel(channel);
    };
  }, [
    authReady,
    activeAuthUid,
    executeFullRefresh,
    fetchGradesTable,
    fetchProductsTable,
    fetchOperationalConfigTable,
    fetchStudentsTable,
    fetchEnrollmentsTable,
    fetchOrdersTable,
    fetchStockLogsTable,
    fetchNotificationsTable,
    fetchUsersTable,
  ]);

  const loginWithGoogle = async () => {
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: window.location.origin,
      },
    });
    if (error) {
      console.error('Supabase Google login error:', error.message);
      throw error;
    }
  };

  const loginWithEmailPassword = async (
    email: string,
    password: string
  ): Promise<{ ok: boolean; message: string }> => {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !password) {
      return { ok: false, message: 'Informe seu e-mail e sua senha para entrar.' };
    }
    const { data, error } = await supabase.auth.signInWithPassword({
      email: cleanEmail,
      password,
    });
    if (error) {
      const msg = error.message.toLowerCase();
      if (msg.includes('invalid login credentials')) {
        return { ok: false, message: 'E-mail ou senha inválidos. Verifique seus dados.' };
      }
      if (msg.includes('email not confirmed')) {
        return {
          ok: false,
          message: 'Confirme seu e-mail pelo link enviado antes de acessar sua conta.',
        };
      }
      return { ok: false, message: `Não foi possível entrar: ${error.message}` };
    }
    if (data.user) {
      setFirebaseUser(data.user);
    }
    return { ok: true, message: 'Sessão conectada com sucesso no Supabase!' };
  };

  const registerWithEmailPassword = async (
    email: string,
    password: string,
    fullName: string
  ): Promise<{ ok: boolean; message: string; needsEmailConfirmation?: boolean }> => {
    const cleanEmail = email.trim().toLowerCase();
    const cleanName = fullName.trim();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      return { ok: false, message: 'Informe um endereço de e-mail válido.' };
    }
    if (password.length < 6) {
      return { ok: false, message: 'A senha deve ter no mínimo 6 caracteres.' };
    }
    const { data, error } = await supabase.auth.signUp({
      email: cleanEmail,
      password,
      options: {
        emailRedirectTo: window.location.origin,
        data: { full_name: cleanName || cleanEmail },
      },
    });
    if (error) {
      return { ok: false, message: `Não foi possível criar a conta: ${error.message}` };
    }
    if (data.user && !data.session) {
      return {
        ok: true,
        needsEmailConfirmation: true,
        message:
          'Conta cadastrada! Enviamos um link de confirmação para o seu e-mail. Confirme-o antes de fazer login.',
      };
    }
    if (data.user) {
      setFirebaseUser(data.user);
    }
    return { ok: true, message: 'Conta criada e conectada com sucesso!' };
  };

  const sendMagicLink = async (email: string): Promise<{ ok: boolean; message: string }> => {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      return { ok: false, message: 'Informe um e-mail válido para receber o link de acesso.' };
    }
    const { error } = await supabase.auth.signInWithOtp({
      email: cleanEmail,
      options: {
        emailRedirectTo: window.location.origin,
      },
    });
    if (error) {
      return { ok: false, message: `Erro ao enviar link de acesso: ${error.message}` };
    }
    return {
      ok: true,
      message: `Link de acesso enviado para ${cleanEmail}. Verifique sua caixa de entrada ou spam.`,
    };
  };

  const logoutUser = async () => {
    await supabase.auth.signOut({ scope: 'global' });
    syncedProfileUidRef.current = null;
    profileSyncPromiseRef.current = null;
    cachedSelfProfileRef.current = null;
    authoritativeRoleRef.current = 'responsavel';
    lastAuditLogsLoadAtRef.current = 0;
    lastAuditLogsScopeRef.current = '';
    setFirebaseUser(null);
    setActiveRoleState('responsavel');
    setStudents([]);
    setEnrollments([]);
    setOrders([]);
    setUsersList([]);
    setStockLogs([]);
    setNotifications([]);
    setDocumentAuditLogs([]);
  };

  const updateGuardianProfile = async (updates: {
    name: string;
    cpf: string;
    phone: string;
  }): Promise<{ ok: boolean; message: string }> => {
    if (!firebaseUser) {
      return {
        ok: false,
        message: 'Conecte sua conta antes de salvar seus dados no Supabase.',
      };
    }

    const now = new Date().toISOString();
    const updatedUser: UserProfileDoc = {
      ...currentUser,
      uid: firebaseUser.id,
      email: currentUser.email || firebaseUser.email || '',
      name: updates.name.trim().slice(0, 120),
      cpf: updates.cpf.trim().slice(0, 20),
      phone: updates.phone.trim().slice(0, 30),
      updatedAt: now,
    };

    const { error } = await supabase
      .from('users')
      .upsert([updatedUser], { onConflict: 'uid' });

    if (error) {
      return { ok: false, message: formatSupabaseActionError(error, 'atualizar perfil') };
    }

    setUsersList((prev) => {
      const exists = prev.some((u) => u.uid === firebaseUser.id);
      if (!exists) return [updatedUser, ...prev];
      return prev.map((u) => (u.uid === firebaseUser.id ? updatedUser : u));
    });

    return { ok: true, message: 'Seus dados de contato foram salvos no Supabase com sucesso!' };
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
    if (!firebaseUser) {
      return {
        ok: false,
        error: 'Entre na sua conta antes de finalizar o pedido para salvar no Supabase.',
      };
    }

    if (cart.length === 0) {
      return { ok: false, error: 'Adicione pelo menos um alimento ao carrinho antes de finalizar.' };
    }

    const student = students.find((s) => s.studentId === params.studentId);
    if (!student) {
      return { ok: false, error: 'Selecione um aluno válido vinculado à sua conta.' };
    }

    const orderSeq = String(1000 + orders.length + 1);
    const orderNumber = `PED-${new Date().getFullYear()}-${orderSeq}`;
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

      const productionDate = cart[0].product.productionDate || new Date().toISOString().slice(0, 10);
      const newOrder: CanteenOrderDoc = {
        orderId,
        orderNumber,
        guardianUid: firebaseUser.id,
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
          actorUid: firebaseUser.id,
          actorName: currentUser.name.slice(0, 120),
          reason: `Reserva temporária do pedido ${orderNumber} para ${student.fullName}.`.slice(
            0,
            300
          ),
          createdAt: now,
        };
      });

      const notif: UserNotificationDoc = {
        notificationId: `notif-ord-${Date.now()}`,
        targetUid: firebaseUser.id,
        title: `Pedido ${orderNumber} registrado — Aguardando confirmação`,
        message: `Estoque reservado por 15 minutos para ${student.fullName}. Conclua o pagamento via ${
          params.paymentMethod === 'pix'
            ? 'Pix'
            : params.paymentMethod === 'presencial_autorizado'
              ? 'Caixa Presencial Autorizado'
              : 'Cartão (Checkout Pro)'
        }.`,
        category: 'cantina',
        channelStatus: 'Supabase Realtime',
        read: false,
        createdAt: now,
      };

      const { error: orderErr } = await supabase.from('orders').upsert([newOrder]);
      if (orderErr) {
        return {
          ok: false,
          error: formatSupabaseActionError(orderErr, 'registrar pedido'),
        };
      }

      const updatedProductsList = Array.from(updatedMap.values());
      if (updatedProductsList.length > 0) {
        const { error: prodErr } = await supabase.from('products').upsert(updatedProductsList);
        if (prodErr) {
          console.error('Supabase product stock sync error:', prodErr.message);
        }
      }
      if (newLogs.length > 0) {
        const { error: logsErr } = await supabase.from('stock_logs').upsert(newLogs);
        if (logsErr) {
          console.error('Supabase order stock_logs error:', logsErr.message);
        }
      }
      const { error: notifErr } = await supabase.from('notifications').upsert([notif]);
      if (notifErr) {
        console.error('Supabase notification insert error:', notifErr.message);
      }

      setProducts((prev) =>
        prev.map((p) => (updatedMap.has(p.productId) ? updatedMap.get(p.productId)! : p))
      );
      setOrders((prev) => [newOrder, ...prev]);
      setStockLogs((prev) => [...newLogs, ...prev]);
      setNotifications((prev) => [notif, ...prev]);
      setCart([]);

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
    if (!firebaseUser) {
      return {
        ok: false,
        message: 'Conecte sua conta (Supabase Auth) para confirmar pagamentos.',
      };
    }

    const targetOrder = orders.find((o) => o.orderId === orderId);
    if (!targetOrder) {
      return { ok: false, message: 'Pedido não localizado.' };
    }
    if (targetOrder.paymentStatus === 'confirmado') {
      return { ok: false, message: 'Este pagamento já foi confirmado anteriormente.' };
    }

    const activeStaffToken = staffTokens.cozinha || staffTokens.diretor;
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (activeStaffToken) {
        headers.Authorization = `Bearer ${activeStaffToken}`;
      }
      const confirmRes = await fetch('/api/payments/confirm-manual', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          transactionId: targetOrder.mpTransactionId,
        }),
      });
      if (!confirmRes.ok) {
        const errBody = await confirmRes.json().catch(() => ({}));
        return {
          ok: false,
          message:
            errBody.error ||
            'Confirmação manual bloqueada. Utilize o painel autenticado da Cozinha/Direção ou aguarde o Webhook oficial.',
        };
      }
    } catch {
      return { ok: false, message: 'Erro de comunicação ao confirmar pagamento.' };
    }

    const now = new Date().toISOString();
    const items: OrderLineItem[] = JSON.parse(targetOrder.itemsSummary || '[]');
    const confirmLogs: StockMovementLogDoc[] = [];

    const updatedConfirmProducts: CanteenProductDoc[] = [];
    const nextProductsConfirm = products.map((prod) => {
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
      updatedConfirmProducts.push(updated);
      confirmLogs.push({
        logId: `log-paid-${Date.now()}-${prod.productId}`,
        productId: prod.productId,
        productName: prod.name,
        productionDate: prod.productionDate,
        shift: prod.shift,
        movementType: 'venda_confirmada',
        deltaQty: 0,
        resultingAvailableQty: updated.availableQty,
        actorUid: firebaseUser.id,
        actorName: currentUser.name || 'Equipe Cantina',
        reason: `Pagamento confirmado do pedido ${targetOrder.orderNumber}.`,
        createdAt: now,
      });
      return updated;
    });

    const { error } = await supabase
      .from('orders')
      .update({ paymentStatus: 'confirmado', prepStatus: 'confirmado', updatedAt: now })
      .eq('orderId', orderId);

    if (error) {
      return {
        ok: false,
        message: formatSupabaseActionError(error, 'confirmar pagamento do pedido'),
      };
    }

    if (updatedConfirmProducts.length > 0) {
      const { error: prodErr } = await supabase.from('products').upsert(updatedConfirmProducts);
      if (prodErr) {
        console.error('Supabase confirm product stock error:', prodErr.message);
      }
    }
    if (confirmLogs.length > 0) {
      const { error: logErr } = await supabase.from('stock_logs').upsert(confirmLogs);
      if (logErr) {
        console.error('Supabase confirm stock_logs error:', logErr.message);
      }
    }

    if (targetOrder.guardianUid) {
      const paidNotif: UserNotificationDoc = {
        notificationId: `notif-paid-${Date.now()}`,
        targetUid: targetOrder.guardianUid,
        title: `Pagamento do pedido ${targetOrder.orderNumber} confirmado!`,
        message: `O pedido para ${targetOrder.studentName} entrou na fila da cozinha.`,
        category: 'cantina',
        channelStatus: 'Supabase Realtime',
        read: false,
        createdAt: now,
      };
      await supabase.from('notifications').upsert([paidNotif]);
    }

    setProducts(nextProductsConfirm);
    const updatedOrder: CanteenOrderDoc = {
      ...targetOrder,
      paymentStatus: 'confirmado',
      prepStatus: 'confirmado',
      updatedAt: now,
    };
    setOrders((prev) => prev.map((o) => (o.orderId === orderId ? updatedOrder : o)));
    setStockLogs((prev) => [...confirmLogs, ...prev]);

    return {
      ok: true,
      message: `Pagamento do pedido ${targetOrder.orderNumber} confirmado e salvo no Supabase!`,
    };
  };

  const cancelOrExpireOrder = async (
    orderId: string,
    reasonType: 'cancelado' | 'expirado' | 'estornado'
  ): Promise<{ ok: boolean; message: string }> => {
    if (!firebaseUser) {
      return {
        ok: false,
        message: 'Conecte sua conta (Supabase Auth) para cancelar ou estornar pedidos no Supabase.',
      };
    }

    const targetOrder = orders.find((o) => o.orderId === orderId);
    if (!targetOrder) {
      return { ok: false, message: 'Pedido não encontrado.' };
    }

    const now = new Date().toISOString();
    const items: OrderLineItem[] = JSON.parse(targetOrder.itemsSummary || '[]');
    const releaseLogs: StockMovementLogDoc[] = [];
    const updatedReleaseProducts: CanteenProductDoc[] = [];

    const nextProductsCancel = products.map((prod) => {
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
      updatedReleaseProducts.push(nextProd);

      releaseLogs.push({
        logId: `log-rel-${Date.now()}-${prod.productId}`,
        productId: prod.productId,
        productName: prod.name,
        productionDate: prod.productionDate,
        shift: prod.shift,
        movementType: reasonType === 'expirado' ? 'liberacao_expiracao' : 'cancelamento',
        deltaQty: item.quantity,
        resultingAvailableQty: nextProd.availableQty,
        actorUid: firebaseUser.id,
        actorName: currentUser.name,
        reason: `Estoque recomposto por ${reasonType} do pedido ${targetOrder.orderNumber}.`,
        createdAt: now,
      });

      return nextProd;
    });

    const { error } = await supabase
      .from('orders')
      .update({ paymentStatus: reasonType, prepStatus: 'cancelado', stockReleased: true, updatedAt: now })
      .eq('orderId', orderId);

    if (error) {
      return {
        ok: false,
        message: formatSupabaseActionError(error, 'cancelar pedido'),
      };
    }

    if (updatedReleaseProducts.length > 0) {
      const { error: prodErr } = await supabase.from('products').upsert(updatedReleaseProducts);
      if (prodErr) {
        console.error('Supabase release product stock error:', prodErr.message);
      }
    }
    if (releaseLogs.length > 0) {
      const { error: logErr } = await supabase.from('stock_logs').upsert(releaseLogs);
      if (logErr) {
        console.error('Supabase release stock_logs error:', logErr.message);
      }
    }

    setProducts(nextProductsCancel);
    const updatedOrder: CanteenOrderDoc = {
      ...targetOrder,
      paymentStatus: reasonType,
      prepStatus: 'cancelado',
      stockReleased: true,
      updatedAt: now,
    };
    setOrders((prev) => prev.map((o) => (o.orderId === orderId ? updatedOrder : o)));
    setStockLogs((prev) => [...releaseLogs, ...prev]);

    return {
      ok: true,
      message: `Pedido ${targetOrder.orderNumber} marcado como ${reasonType} no Supabase.`,
    };
  };

  const advanceOrderPrepStatus = async (
    orderId: string,
    nextPrepStatus: PrepStatus
  ): Promise<{ ok: boolean; message: string }> => {
    if (!firebaseUser) {
      return {
        ok: false,
        message: 'Conecte sua conta (Supabase Auth) (perfil Cozinha/Direção) para atualizar pedidos no Supabase.',
      };
    }

    const targetOrder = orders.find((o) => o.orderId === orderId);
    if (!targetOrder) {
      return { ok: false, message: 'Pedido não encontrado.' };
    }

    const now = new Date().toISOString();
    const { error } = await supabase
      .from('orders')
      .update({ prepStatus: nextPrepStatus, updatedAt: now })
      .eq('orderId', orderId);

    if (error) {
      return {
        ok: false,
        message: formatSupabaseActionError(error, 'atualizar preparo do pedido'),
      };
    }

    if (nextPrepStatus === 'pronto_retirada' && targetOrder.guardianUid) {
      const readyNotif: UserNotificationDoc = {
        notificationId: `notif-ready-${Date.now()}`,
        targetUid: targetOrder.guardianUid,
        title: `Lanche pronto para retirada — Pedido ${targetOrder.orderNumber}`,
        message: `O lanche de ${targetOrder.studentName} já está pronto no balcão da cantina!`,
        category: 'cantina',
        channelStatus: 'Supabase Realtime',
        read: false,
        createdAt: now,
      };
      await supabase.from('notifications').upsert([readyNotif]);
    }

    const updatedOrder: CanteenOrderDoc = {
      ...targetOrder,
      prepStatus: nextPrepStatus,
      updatedAt: now,
    };
    setOrders((prev) => prev.map((o) => (o.orderId === orderId ? updatedOrder : o)));

    return {
      ok: true,
      message: `Pedido ${targetOrder.orderNumber} salvo no Supabase como: ${nextPrepStatus}.`,
    };
  };

  const saveCanteenProduct = async (
    productData: Omit<
      CanteenProductDoc,
      'productId' | 'reservedQty' | 'soldQty' | 'availableQty' | 'updatedAt'
    > & { productId?: string }
  ): Promise<{ ok: boolean; message: string }> => {
    if (!firebaseUser) {
      return {
        ok: false,
        message: 'Conecte sua conta (Supabase Auth) (perfil Cozinha/Direção) para salvar no Supabase.',
      };
    }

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

    const { error } = await supabase.from('products').upsert([savedProd]);
    if (error) {
      return { ok: false, message: formatSupabaseActionError(error, 'salvar alimento no cardápio') };
    }

    setProducts((prev) => {
      const idx = prev.findIndex((p) => p.productId === productId);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = savedProd;
        return copy;
      }
      return [savedProd, ...prev];
    });

    return { ok: true, message: `Alimento "${savedProd.name}" salvo no Supabase com sucesso!` };
  };

  const toggleProductPauseOrActive = async (
    productId: string,
    field: 'paused' | 'active',
    value: boolean
  ): Promise<{ ok: boolean; message: string }> => {
    if (!firebaseUser) {
      return {
        ok: false,
        message: 'Conecte sua conta (Supabase Auth) (perfil Cozinha/Direção) para alterar o cardápio.',
      };
    }

    const now = new Date().toISOString();
    const { data: updatedProductRow, error } = await supabase
      .from('products')
      .update({ [field]: value, updatedAt: now })
      .eq('productId', productId)
      .select('productId')
      .maybeSingle();

    if (error) {
      return { ok: false, message: formatSupabaseActionError(error, 'atualizar disponibilidade do item') };
    }
    if (!updatedProductRow) {
      return {
        ok: false,
        message: 'Produto não encontrado no Supabase ou sem permissão RLS para atualização.',
      };
    }

    setProducts((prev) =>
      prev.map((p) => (p.productId === productId ? { ...p, [field]: value, updatedAt: now } : p))
    );
    return { ok: true, message: 'Disponibilidade do alimento atualizada no Supabase.' };
  };

  const adjustProductStock = async (
    productId: string,
    movementType: 'producao' | 'reposicao' | 'perda' | 'ajuste',
    deltaQty: number,
    reason: string
  ): Promise<{ ok: boolean; message: string }> => {
    if (!firebaseUser) {
      return {
        ok: false,
        message: 'Conecte sua conta (Supabase Auth) (perfil Cozinha/Direção) para salvar ajustes de estoque.',
      };
    }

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
      actorUid: firebaseUser.id,
      actorName: currentUser.name || 'Equipe Cozinha',
      reason,
      createdAt: now,
    };

    const { data: updatedProdRow, error: prodErr } = await supabase
      .from('products')
      .update({
        producedQty: calc.producedQty,
        availableQty: calc.availableQty,
        updatedAt: now,
      })
      .eq('productId', productId)
      .select('productId')
      .maybeSingle();
    if (prodErr) {
      return { ok: false, message: formatSupabaseActionError(prodErr, 'atualizar estoque do produto') };
    }
    if (!updatedProdRow) {
      return {
        ok: false,
        message: 'Produto não encontrado no Supabase ou sem permissão RLS para ajustar o estoque.',
      };
    }

    const { error: logErr } = await supabase.from('stock_logs').upsert([newLog]);
    if (logErr) {
      return { ok: false, message: formatSupabaseActionError(logErr, 'registrar movimentação de estoque') };
    }

    setProducts((prev) => prev.map((p) => (p.productId === productId ? updatedProd : p)));
    setStockLogs((prev) => [newLog, ...prev]);

    return { ok: true, message: `Estoque de "${target.name}" salvo no Supabase com sucesso.` };
  };

  const addLinkedStudent = async (studentData: {
    fullName: string;
    birthDate: string;
    cpf: string;
    gradeId: string;
    className: string;
    shift: ShiftType;
    allergies: string;
  }): Promise<{ ok: boolean; student?: StudentRecordDoc; message: string }> => {
    if (!firebaseUser) {
      return {
        ok: false,
        message: 'Conecte sua conta (Supabase Auth) antes de cadastrar seu filho(a) no Supabase.',
      };
    }

    const studentId = `stu-${Date.now()}`;
    const now = new Date().toISOString();
    const newStudent: StudentRecordDoc = {
      studentId,
      guardianUid: firebaseUser.id,
      guardianName: currentUser.name || firebaseUser.email || 'Responsável',
      fullName: studentData.fullName,
      birthDate: studentData.birthDate,
      cpf: studentData.cpf,
      gradeId: studentData.gradeId,
      className: studentData.className,
      shift: studentData.shift,
      allergies: studentData.allergies || 'Nenhuma restrição declarada.',
      createdAt: now,
    };

    const { error } = await supabase.from('students').upsert([newStudent]);
    if (error) {
      return {
        ok: false,
        message: formatSupabaseActionError(error, 'cadastrar aluno'),
      };
    }

    setStudents((prev) => [newStudent, ...prev]);
    return {
      ok: true,
      student: newStudent,
      message: `Filho(a) ${newStudent.fullName} salvo(a) no Supabase com sucesso!`,
    };
  };

  const recordDocumentAuditEvent = useCallback(
    async (params: {
      enrollmentId: string;
      storagePath: string;
      action: DocumentAuditAction;
      status: 'success' | 'failed' | 'denied';
      mimeType?: string;
      sizeBytes?: number;
      sha256?: string;
      details?: string;
    }) => {
      const now = new Date().toISOString();
      const logEntry: DocumentAuditLogDoc = {
        id: `doclog-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        enrollmentId: params.enrollmentId,
        bucket: ENROLLMENT_DOCS_BUCKET,
        storagePath: params.storagePath,
        action: params.action,
        status: params.status,
        actorUid: firebaseUser?.id || 'anonymous',
        actorRole: activeRole,
        mimeType: params.mimeType,
        sizeBytes: params.sizeBytes,
        sha256: params.sha256,
        details: params.details?.slice(0, 1000),
        createdAt: now,
      };
      setDocumentAuditLogs((prev) => [logEntry, ...prev].slice(0, 120));
      if (!firebaseUser) return;
      try {
        await supabase.from('document_audit_logs').insert([logEntry]);
      } catch {
        // Table may not exist yet if SQL migration hasn't been executed
      }
    },
    [firebaseUser, activeRole]
  );

  const validateAndUploadSingleDocument = useCallback(
    async (params: {
      file: File;
      docType: string;
      enrollmentId: string;
      ownerUid: string;
    }): Promise<
      | { ok: true; item: UploadedDocumentItem; storageKey: string; diagnostic?: StorageUploadDiagnostic }
      | { ok: false; error: string; diagnostic?: StorageUploadDiagnostic }
    > => {
      const clientCheck = await validateEnrollmentFileInBrowser(params.file);
      if (!clientCheck.ok || !clientCheck.extension || !clientCheck.normalizedMime) {
        return {
          ok: false,
          error: clientCheck.error || `Arquivo inválido para "${params.docType}".`,
        };
      }

      let tokenRefreshed = false;
      let { data: sessionData } = await supabase.auth.getSession();
      let activeSession = sessionData.session;

      if (
        activeSession &&
        typeof activeSession.expires_at === 'number' &&
        activeSession.expires_at * 1000 - Date.now() < 30_000
      ) {
        const { data: refreshed } = await supabase.auth.refreshSession();
        if (refreshed.session) {
          activeSession = refreshed.session;
          tokenRefreshed = true;
        }
      }

      const accessToken = activeSession?.access_token;
      const sessionUserId = activeSession?.user?.id || null;
      if (!accessToken || !sessionUserId) {
        return {
          ok: false,
          error: 'Sua sessão expirou. Entre novamente na sua conta para enviar documentos.',
        };
      }

      const { data: userData, error: userErr } = await supabase.auth.getUser(accessToken);
      const getUserUid = userData.user?.id || null;
      const getUserMatchesSession = Boolean(getUserUid) && getUserUid === sessionUserId;
      if (userErr || !getUserUid || !getUserMatchesSession) {
        console.warn('[IEST Storage Session Diagnostic]', {
          hasSession: Boolean(accessToken),
          sessionUserId,
          getUserUid,
          getUserMatchesSession,
          tokenRefreshed,
          errorMessage: userErr?.message || 'Divergência entre getSession() e getUser().',
        });
        return {
          ok: false,
          error:
            'Sessão Supabase inválida ou expirada durante o envio. Saia e entre novamente na sua conta.',
        };
      }

      // Server-side validation (MIME, extension, size <= 5 MB, magic bytes, SHA-256, authenticated JWT)
      let serverSha256 = clientCheck.sha256;
      let serverMime = clientCheck.normalizedMime;
      let serverExtension = clientCheck.extension;
      let sanitizedDisplayName = clientCheck.sanitizedDisplayName || params.file.name;
      let serverVerifiedUid: string | null = null;

      try {
        const valRes = await fetch('/api/enrollments/validate-document', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': params.file.type || clientCheck.normalizedMime,
            'X-File-Name': encodeURIComponent(params.file.name),
            'X-File-Mime': params.file.type || clientCheck.normalizedMime,
            'X-Enrollment-Id': params.enrollmentId,
          },
          body: params.file,
        });
        const valData = await valRes.json().catch(() => ({}));
        if (!valRes.ok || !valData.ok) {
          return {
            ok: false,
            error:
              valData.error ||
              `Validação no servidor recusou o arquivo "${sanitizedDisplayName}".`,
          };
        }
        serverSha256 = valData.sha256 || serverSha256;
        serverMime = valData.mimeType || serverMime;
        serverExtension = valData.extension || serverExtension;
        sanitizedDisplayName = valData.sanitizedDisplayName || sanitizedDisplayName;
        serverVerifiedUid = typeof valData.uid === 'string' ? valData.uid : null;
      } catch {
        return {
          ok: false,
          error:
            'Falha de comunicação ao validar o documento no servidor. Nenhum arquivo foi confirmado.',
        };
      }

      const serverJwtMatchesSession =
        !serverVerifiedUid || serverVerifiedUid === getUserUid;
      if (!serverJwtMatchesSession) {
        return {
          ok: false,
          error:
            'Divergência detectada entre o usuário validado no servidor e a sessão ativa. Entre novamente na sua conta.',
        };
      }

      const docId =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `${Date.now().toString(16).padStart(8, '0')}-0000-4000-8000-${Math.random()
              .toString(16)
              .slice(2, 14)
              .padEnd(12, '0')}`;

      const authoritativeOwnerUid = getUserUid;
      let storageKey = '';
      try {
        storageKey = buildPiiFreeEnrollmentStoragePath({
          ownerUid: authoritativeOwnerUid,
          enrollmentId: params.enrollmentId,
          extension: serverExtension,
          docUuid: docId,
        });
      } catch (pathBuildErr: any) {
        const candidatePath = `${authoritativeOwnerUid}/${params.enrollmentId}/${docId}.${serverExtension}`;
        const failedPathValidation = validateStoragePathMatchesRlsPolicy(
          candidatePath,
          authoritativeOwnerUid
        );
        const buildDiag: StorageUploadDiagnostic = {
          bucket: ENROLLMENT_DOCS_BUCKET,
          authenticatedUserId: authoritativeOwnerUid,
          firstFolder: failedPathValidation.firstFolder,
          maskedPath: failedPathValidation.maskedPath,
          pathValidation: failedPathValidation,
          sessionValidation: {
            hasSession: true,
            sessionUserId,
            getUserMatchesSession,
            serverJwtMatchesSession,
            tokenRefreshed,
          },
          errorDetails: {
            message: pathBuildErr?.message || failedPathValidation.reason,
          },
        };
        console.warn('[IEST Storage Upload Diagnostic]', buildDiag);
        return {
          ok: false,
          error:
            pathBuildErr?.message ||
            failedPathValidation.reason ||
            'Caminho do documento inválido para as regras RLS.',
          diagnostic: buildDiag,
        };
      }

      const pathValidation = validateStoragePathMatchesRlsPolicy(
        storageKey,
        authoritativeOwnerUid
      );
      const sessionValidation = {
        hasSession: true,
        sessionUserId,
        getUserMatchesSession,
        serverJwtMatchesSession,
        tokenRefreshed,
      };

      if (!pathValidation.valid) {
        const pathDiag: StorageUploadDiagnostic = {
          bucket: ENROLLMENT_DOCS_BUCKET,
          authenticatedUserId: authoritativeOwnerUid,
          firstFolder: pathValidation.firstFolder,
          maskedPath: pathValidation.maskedPath,
          pathValidation,
          sessionValidation,
          errorDetails: {
            message: pathValidation.reason,
          },
        };
        console.warn('[IEST Storage Upload Diagnostic]', pathDiag);
        return {
          ok: false,
          error: pathValidation.reason || 'Caminho do documento inválido para as regras RLS.',
          diagnostic: pathDiag,
        };
      }

      const { data: upData, error: upErr } = await supabase.storage
        .from(ENROLLMENT_DOCS_BUCKET)
        .upload(storageKey, params.file, {
          contentType: serverMime,
          cacheControl: '300',
          upsert: false,
          headers: {
            Authorization: `Bearer ${accessToken}`,
          },
        });

      if (upErr || !upData?.path) {
        const rawErr = upErr as unknown as {
          message?: string;
          status?: number;
          statusCode?: string;
          error?: string;
          code?: string;
        } | null;
        const errMsg = rawErr?.message || 'Erro desconhecido no envio para o Storage.';
        const diagnostic: StorageUploadDiagnostic = {
          bucket: ENROLLMENT_DOCS_BUCKET,
          authenticatedUserId: authoritativeOwnerUid,
          firstFolder: pathValidation.firstFolder,
          maskedPath: pathValidation.maskedPath,
          pathValidation,
          sessionValidation,
          errorDetails: {
            message: rawErr?.message,
            status: rawErr?.status,
            statusCode: rawErr?.statusCode,
            error: rawErr?.error || rawErr?.code,
          },
        };
        console.warn('[IEST Storage Upload Diagnostic]', diagnostic);
        return {
          ok: false,
          error: `Não foi possível enviar "${params.docType}" para o Supabase Storage (${errMsg}${rawErr?.statusCode ? ` · código ${rawErr.statusCode}` : ''}).`,
          diagnostic,
        };
      }

      const nowIso = new Date().toISOString();
      const item: UploadedDocumentItem = {
        docId,
        docType: params.docType,
        fileName: sanitizedDisplayName,
        fileSizeKb: Math.max(1, Math.round(params.file.size / 1024)),
        sizeBytes: params.file.size,
        mimeType: serverMime,
        bucket: ENROLLMENT_DOCS_BUCKET,
        storagePath: upData.path,
        sha256: serverSha256,
        uploadedAt: nowIso,
        verified: true,
      };

      return { ok: true, item, storageKey: upData.path };
    },
    []
  );

  const rollbackOrphanedStorageFiles = useCallback(
    async (enrollmentId: string, storageKeys: string[], reason: string) => {
      if (storageKeys.length === 0) return;
      try {
        await supabase.storage.from(ENROLLMENT_DOCS_BUCKET).remove(storageKeys);
        for (const key of storageKeys) {
          await recordDocumentAuditEvent({
            enrollmentId,
            storagePath: key,
            action: 'orphan_cleanup',
            status: 'success',
            details: reason,
          });
        }
      } catch (err: any) {
        for (const key of storageKeys) {
          await recordDocumentAuditEvent({
            enrollmentId,
            storagePath: key,
            action: 'orphan_cleanup',
            status: 'failed',
            details: `${reason} — erro ao remover órfão: ${err?.message || 'falha'}`,
          });
        }
      }
    },
    [recordDocumentAuditEvent]
  );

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
    files: Array<{
      docType: string;
      file?: File;
      fileName: string;
      fileSizeKb: number;
      uploadedItem?: UploadedDocumentItem;
    }>;
    contractVersion?: string;
    contractHash?: string;
    contractStatus?: 'pendente_leitura' | 'formalizado_eletronicamente' | 'aguardando_assinatura_presencial';
    guardianDetails?: string;
    contractChoices?: string;
    imageAuthorization?: 'pendente' | 'autorizado' | 'nao_autorizado';
    evidenceSummary?: string;
    studentOrigin?: StudentEnrollmentOrigin;
  }): Promise<{ ok: boolean; enrollment?: EnrollmentRequestDoc; error?: string; diagnostic?: string }> => {
    if (!firebaseUser) {
      return {
        ok: false,
        error:
          'Entre com sua conta autenticada (E-mail/Senha ou Google) antes de formalizar a matrícula para salvar documentos com segurança no Supabase.',
      };
    }

    if (activeRole === 'cozinheira') {
      return {
        ok: false,
        error: 'O perfil da cozinha não está autorizado a enviar documentos de matrícula.',
      };
    }

    const grade = grades.find((g) => g.gradeId === payload.gradeId);
    if (!grade) {
      return { ok: false, error: 'Selecione uma série/turma válida.' };
    }

    const resolvedOrigin: StudentEnrollmentOrigin =
      payload.studentOrigin === 'returning' ? 'returning' : 'new';
    const isReturningStudent = resolvedOrigin === 'returning';

    const filesCheck = filterFilesForEnrollmentSubmission({
      studentOrigin: resolvedOrigin,
      files: payload.files,
      authUid: firebaseUser.id,
    });
    if (!filesCheck.ok) {
      return {
        ok: false,
        error: filesCheck.error,
      };
    }

    const enrollmentId = `enr-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`;
    const randSuffix = String(Math.floor(1000 + Math.random() * 9000));
    const protocol = generateEnrollmentProtocol(2027, randSuffix);
    const now = new Date().toISOString();

    const uploadedItems: UploadedDocumentItem[] = [];
    const uploadedKeys: string[] = [];

    for (const f of filesCheck.filesToProcess) {
      if (!f.file && isValidUploadedDocumentLink(f.uploadedItem, firebaseUser.id)) {
        uploadedItems.push(f.uploadedItem);
        continue;
      }

      if (!(f.file instanceof File)) {
        await rollbackOrphanedStorageFiles(
          enrollmentId,
          uploadedKeys,
          'Rollback automático: documento obrigatório ausente no envio.'
        );
        return {
          ok: false,
          error: `O documento obrigatório "${f.docType}" não possui arquivo anexado. A matrícula NÃO foi concluída.`,
        };
      }

      const uploadRes = await validateAndUploadSingleDocument({
        file: f.file,
        docType: f.docType,
        enrollmentId,
        ownerUid: firebaseUser.id,
      });

      if (!uploadRes.ok) {
        const diagSummary = uploadRes.diagnostic
          ? formatStorageDiagnosticSummary(uploadRes.diagnostic)
          : undefined;
        await recordDocumentAuditEvent({
          enrollmentId,
          storagePath: uploadRes.diagnostic?.maskedPath || `${firebaseUser.id}/${enrollmentId}/failed`,
          action: 'upload_failed',
          status: 'failed',
          mimeType: f.file.type,
          sizeBytes: f.file.size,
          details: diagSummary || uploadRes.error,
        });
        await rollbackOrphanedStorageFiles(
          enrollmentId,
          uploadedKeys,
          `Rollback automático após falha no envio de "${f.docType}".`
        );
        return {
          ok: false,
          error: `${uploadRes.error} Nenhum documento parcial foi mantido e a matrícula NÃO foi confirmada.`,
          diagnostic: diagSummary,
        };
      }

      uploadedItems.push(uploadRes.item);
      uploadedKeys.push(uploadRes.storageKey);
    }

    const documentsSummary = uploadedItems;

    const mergeStudentOriginJson = (rawJson?: string): string => {
      try {
        const parsed = rawJson ? (JSON.parse(rawJson) as Record<string, unknown>) : {};
        return JSON.stringify({
          ...parsed,
          studentOrigin: resolvedOrigin,
          isReturningStudent,
        });
      } catch {
        return JSON.stringify({
          studentOrigin: resolvedOrigin,
          isReturningStudent,
        });
      }
    };

    const originSummaryText = isReturningStudent
      ? 'Aluno antigo ou atual (documentos opcionais)'
      : 'Aluno novo (documentação obrigatória)';
    const docsCountText =
      documentsSummary.length === 0
        ? 'sem novos anexos documentais (dispensa aluno antigo/atual)'
        : `${documentsSummary.length} documento(s) no Storage privado`;

    const historySummary: EnrollmentHistoryEntry[] = [
      {
        timestamp: now,
        actorName: payload.guardianName,
        actorRole: activeRole,
        fromStatus: 'Nova',
        toStatus: 'Recebida',
        note: `Solicitação de matrícula (${originSummaryText}), ${docsCountText} e contrato 2027 registrados.`,
      },
    ];

    const newEnrollment: EnrollmentRequestDoc = {
      enrollmentId,
      protocol,
      guardianUid: firebaseUser.id,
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
      contractVersion: payload.contractVersion,
      contractHash: payload.contractHash,
      contractStatus: payload.contractStatus,
      guardianDetails: payload.guardianDetails,
      contractChoices: mergeStudentOriginJson(payload.contractChoices),
      imageAuthorization: payload.imageAuthorization,
      evidenceSummary: mergeStudentOriginJson(payload.evidenceSummary),
      status: 'Recebida',
      correctionNote: '',
      internalNotes: isReturningStudent
        ? `Aluno antigo ou atual — conferência pela secretaria${documentsSummary.length === 0 ? ' (sem novos anexos)' : ''}.`
        : 'Aguardando conferência da secretaria.',
      historySummary: JSON.stringify(historySummary),
      createdAt: now,
      updatedAt: now,
    };

    const { error } = await supabase.from('enrollments').upsert([newEnrollment]);
    if (error) {
      await rollbackOrphanedStorageFiles(
        enrollmentId,
        uploadedKeys,
        `Rollback automático após falha ao gravar matrícula ${protocol} no banco.`
      );
      return {
        ok: false,
        error: `${formatSupabaseActionError(error, 'enviar solicitação de matrícula')} Os arquivos enviados foram removidos automaticamente para evitar órfãos e a matrícula NÃO foi concluída.`,
      };
    }

    for (const docItem of documentsSummary) {
      await recordDocumentAuditEvent({
        enrollmentId,
        storagePath: docItem.storagePath,
        action: 'upload',
        status: 'success',
        mimeType: docItem.mimeType,
        sizeBytes: docItem.sizeBytes,
        sha256: docItem.sha256,
        details: `Upload concluído (${docItem.docType}).`,
      });
    }

    const enrNotif: UserNotificationDoc = {
      notificationId: `notif-enr-${Date.now()}`,
      targetUid: firebaseUser.id,
      title: `Matrícula ${protocol} recebida pela Secretaria`,
      message:
        isReturningStudent && documentsSummary.length === 0
          ? `A solicitação de matrícula de ${payload.studentName} (${grade.name} · Aluno antigo ou atual) foi registrada sem necessidade de reenvio de documentos.`
          : `A solicitação de matrícula de ${payload.studentName} (${grade.name}) foi registrada com ${documentsSummary.length} documento(s) seguro(s).`,
      category: 'matricula',
      channelStatus: 'Supabase Realtime',
      read: false,
      createdAt: now,
    };
    await supabase.from('notifications').upsert([enrNotif]);

    setEnrollments((prev) => [newEnrollment, ...prev]);
    setNotifications((prev) => [enrNotif, ...prev]);

    return { ok: true, enrollment: newEnrollment };
  };

  const resubmitEnrollmentCorrection = async (
    enrollmentId: string,
    updatedNotes: string,
    additionalFile?: File,
    additionalDocType?: string
  ): Promise<{ ok: boolean; message: string; diagnostic?: string }> => {
    if (!firebaseUser) {
      return {
        ok: false,
        message: 'Entre na sua conta antes de reenviar correções de matrícula ao Supabase.',
      };
    }

    const target = enrollments.find((e) => e.enrollmentId === enrollmentId);
    if (!target) {
      return { ok: false, message: 'Matrícula não encontrada.' };
    }

    const perm = canActorAccessDocument({
      actorUid: firebaseUser.id,
      actorRole: activeRole,
      enrollmentGuardianUid: target.guardianUid,
      action: 'upload',
      enrollmentStatus: target.status,
    });
    if (!perm.allowed) {
      await recordDocumentAuditEvent({
        enrollmentId,
        storagePath: `${firebaseUser.id}/${enrollmentId}/denied`,
        action: 'access_denied',
        status: 'denied',
        details: perm.reason,
      });
      return { ok: false, message: perm.reason || 'Acesso negado.' };
    }

    const existingDocs: UploadedDocumentItem[] = JSON.parse(target.documentsSummary || '[]');
    let nextDocs = [...existingDocs];
    let uploadedKeyForRollback: string | null = null;
    let uploadedDocItem: UploadedDocumentItem | null = null;

    if (additionalFile) {
      const uploadRes = await validateAndUploadSingleDocument({
        file: additionalFile,
        docType: additionalDocType || 'Documento Complementar (Correção)',
        enrollmentId,
        ownerUid: firebaseUser.id,
      });
      if (!uploadRes.ok) {
        const diagSummary = uploadRes.diagnostic
          ? formatStorageDiagnosticSummary(uploadRes.diagnostic)
          : undefined;
        await recordDocumentAuditEvent({
          enrollmentId,
          storagePath:
            uploadRes.diagnostic?.maskedPath || `${firebaseUser.id}/${enrollmentId}/correction-failed`,
          action: 'upload_failed',
          status: 'failed',
          mimeType: additionalFile.type,
          sizeBytes: additionalFile.size,
          details: diagSummary || uploadRes.error,
        });
        return { ok: false, message: uploadRes.error, diagnostic: diagSummary };
      }
      uploadedKeyForRollback = uploadRes.storageKey;
      uploadedDocItem = uploadRes.item;
      nextDocs = [...existingDocs, uploadRes.item];
    } else if (!updatedNotes.trim()) {
      return {
        ok: false,
        message: 'Informe uma justificativa ou anexe o documento solicitado para reenviar.',
      };
    }

    const now = new Date().toISOString();
    const history: EnrollmentHistoryEntry[] = JSON.parse(target.historySummary || '[]');
    history.push({
      timestamp: now,
      actorName: currentUser.name || firebaseUser.email || 'Responsável',
      actorRole: activeRole,
      fromStatus: target.status,
      toStatus: 'Em análise',
      note: uploadedDocItem
        ? `Correção enviada com novo arquivo armazenado no Storage (${uploadedDocItem.fileName}).`
        : `Correção enviada: ${updatedNotes}`,
    });

    const updatedMedicalNotes = updatedNotes.trim()
      ? `${target.medicalNotes ? `${target.medicalNotes} | ` : ''}Correção: ${updatedNotes.trim()}`
      : target.medicalNotes;

    const { error } = await supabase
      .from('enrollments')
      .update({
        status: 'Em análise',
        correctionNote: '',
        medicalNotes: updatedMedicalNotes,
        documentsSummary: JSON.stringify(nextDocs),
        historySummary: JSON.stringify(history),
        updatedAt: now,
      })
      .eq('enrollmentId', enrollmentId);

    if (error) {
      if (uploadedKeyForRollback) {
        await rollbackOrphanedStorageFiles(
          enrollmentId,
          [uploadedKeyForRollback],
          'Rollback automático após falha ao salvar correção da matrícula no banco.'
        );
      }
      return {
        ok: false,
        message: formatSupabaseActionError(error, 'reenviar correção de matrícula'),
      };
    }

    if (uploadedDocItem) {
      await recordDocumentAuditEvent({
        enrollmentId,
        storagePath: uploadedDocItem.storagePath,
        action: 'upload',
        status: 'success',
        mimeType: uploadedDocItem.mimeType,
        sizeBytes: uploadedDocItem.sizeBytes,
        sha256: uploadedDocItem.sha256,
        details: 'Documento complementar de correção enviado ao Storage privado.',
      });
    }

    const updated: EnrollmentRequestDoc = {
      ...target,
      status: 'Em análise',
      correctionNote: '',
      medicalNotes: updatedMedicalNotes,
      documentsSummary: JSON.stringify(nextDocs),
      historySummary: JSON.stringify(history),
      updatedAt: now,
    };

    setEnrollments((prev) => prev.map((e) => (e.enrollmentId === enrollmentId ? updated : e)));

    return {
      ok: true,
      message: uploadedDocItem
        ? 'Documento validado, salvo no Storage privado e correção enviada para a direção!'
        : 'Correção salva no Supabase e enviada para a secretaria!',
    };
  };

  const getEnrollmentDocumentSignedUrl = async (params: {
    enrollmentId: string;
    storagePath: string;
    action: 'view' | 'download';
    displayFileName?: string;
  }): Promise<{ ok: boolean; signedUrl?: string; expiresInSeconds?: number; error?: string }> => {
    if (!firebaseUser) {
      return {
        ok: false,
        error: 'Faça login na sua conta para gerar link assinado de acesso ao documento.',
      };
    }

    const normalizedPath = normalizeEnrollmentStoragePath(params.storagePath);
    const target = enrollments.find((e) => e.enrollmentId === params.enrollmentId);
    const isDraftOwnerPath = normalizedPath.startsWith(`${firebaseUser.id}/`);
    if (!target && !isDraftOwnerPath) {
      return { ok: false, error: 'Matrícula não encontrada.' };
    }

    const perm = canActorAccessDocument({
      actorUid: firebaseUser.id,
      actorRole: activeRole,
      enrollmentGuardianUid: target ? target.guardianUid : firebaseUser.id,
      action: params.action,
      enrollmentStatus: target?.status,
    });
    if (!perm.allowed) {
      await recordDocumentAuditEvent({
        enrollmentId: params.enrollmentId,
        storagePath: params.storagePath,
        action: 'access_denied',
        status: 'denied',
        details: perm.reason,
      });
      return { ok: false, error: perm.reason };
    }

    if (isLegacySimulatedStoragePath(normalizedPath)) {
      return {
        ok: false,
        error:
          'Este registro antigo possui apenas metadados sem binário armazenado no bucket privado enrollment-docs.',
      };
    }

    const { data, error } = await supabase.storage
      .from(ENROLLMENT_DOCS_BUCKET)
      .createSignedUrl(
        normalizedPath,
        ENROLLMENT_SIGNED_URL_TTL_SECONDS,
        params.action === 'download' && params.displayFileName
          ? { download: params.displayFileName }
          : undefined
      );

    if (error || !data?.signedUrl) {
      await recordDocumentAuditEvent({
        enrollmentId: params.enrollmentId,
        storagePath: normalizedPath,
        action: 'access_denied',
        status: 'denied',
        details: error?.message || 'Falha ao gerar URL assinada no Supabase Storage.',
      });
      return {
        ok: false,
        error: `Acesso bloqueado ou objeto não encontrado no Storage (${error?.message || 'RLS'}).`,
      };
    }

    await recordDocumentAuditEvent({
      enrollmentId: params.enrollmentId,
      storagePath: normalizedPath,
      action: params.action === 'download' ? 'download_signed_url' : 'view_signed_url',
      status: 'success',
      details: `Link assinado gerado com validade de ${ENROLLMENT_SIGNED_URL_TTL_SECONDS}s.`,
    });

    return {
      ok: true,
      signedUrl: data.signedUrl,
      expiresInSeconds: ENROLLMENT_SIGNED_URL_TTL_SECONDS,
    };
  };

  const deleteEnrollmentDocument = async (params: {
    enrollmentId: string;
    storagePath: string;
  }): Promise<{ ok: boolean; message: string }> => {
    if (!firebaseUser) {
      return { ok: false, message: 'Autenticação obrigatória para excluir documentos.' };
    }

    const target = enrollments.find((e) => e.enrollmentId === params.enrollmentId);
    if (!target) {
      return { ok: false, message: 'Matrícula não encontrada.' };
    }

    const perm = canActorAccessDocument({
      actorUid: firebaseUser.id,
      actorRole: activeRole,
      enrollmentGuardianUid: target.guardianUid,
      action: 'delete',
      enrollmentStatus: target.status,
    });
    if (!perm.allowed) {
      await recordDocumentAuditEvent({
        enrollmentId: params.enrollmentId,
        storagePath: params.storagePath,
        action: 'access_denied',
        status: 'denied',
        details: perm.reason,
      });
      return { ok: false, message: perm.reason || 'Exclusão não autorizada.' };
    }

    const normalizedPath = normalizeEnrollmentStoragePath(params.storagePath);
    if (!isLegacySimulatedStoragePath(normalizedPath)) {
      const { error: rmErr } = await supabase.storage
        .from(ENROLLMENT_DOCS_BUCKET)
        .remove([normalizedPath]);
      if (rmErr) {
        await recordDocumentAuditEvent({
          enrollmentId: params.enrollmentId,
          storagePath: normalizedPath,
          action: 'access_denied',
          status: 'denied',
          details: `Storage recusou exclusão: ${rmErr.message}`,
        });
        return {
          ok: false,
          message: `Não foi possível excluir o arquivo no Storage: ${rmErr.message}`,
        };
      }
    }

    const existingDocs: UploadedDocumentItem[] = JSON.parse(target.documentsSummary || '[]');
    const removedDoc = existingDocs.find(
      (d) => normalizeEnrollmentStoragePath(d.storagePath) === normalizedPath
    );
    const nextDocs = existingDocs.filter(
      (d) => normalizeEnrollmentStoragePath(d.storagePath) !== normalizedPath
    );

    const now = new Date().toISOString();
    const history: EnrollmentHistoryEntry[] = JSON.parse(target.historySummary || '[]');
    history.push({
      timestamp: now,
      actorName: currentUser.name || firebaseUser.email || 'Usuário',
      actorRole: activeRole,
      fromStatus: target.status,
      toStatus: target.status,
      note: `Documento "${removedDoc?.fileName || normalizedPath}" excluído com auditoria.`,
    });

    const { error: dbErr } = await supabase
      .from('enrollments')
      .update({
        documentsSummary: JSON.stringify(nextDocs),
        historySummary: JSON.stringify(history),
        updatedAt: now,
      })
      .eq('enrollmentId', params.enrollmentId);

    if (dbErr) {
      return { ok: false, message: formatSupabaseActionError(dbErr, 'atualizar metadados após exclusão') };
    }

    await recordDocumentAuditEvent({
      enrollmentId: params.enrollmentId,
      storagePath: normalizedPath,
      action: 'delete',
      status: 'success',
      mimeType: removedDoc?.mimeType,
      sizeBytes: removedDoc?.sizeBytes,
      sha256: removedDoc?.sha256,
      details: `Documento removido (${removedDoc?.docType || 'anexo'}).`,
    });

    setEnrollments((prev) =>
      prev.map((e) =>
        e.enrollmentId === params.enrollmentId
          ? {
              ...e,
              documentsSummary: JSON.stringify(nextDocs),
              historySummary: JSON.stringify(history),
              updatedAt: now,
            }
          : e
      )
    );

    return { ok: true, message: 'Documento excluído do Storage e dos metadados com registro de auditoria.' };
  };

  const cleanupOrphanedEnrollmentFiles = async (
    enrollmentId: string
  ): Promise<{ ok: boolean; removedCount: number; message: string }> => {
    if (!firebaseUser) {
      return { ok: false, removedCount: 0, message: 'Autenticação obrigatória.' };
    }
    const target = enrollments.find((e) => e.enrollmentId === enrollmentId);
    if (!target) {
      return { ok: false, removedCount: 0, message: 'Matrícula não encontrada.' };
    }
    const perm = canActorAccessDocument({
      actorUid: firebaseUser.id,
      actorRole: activeRole,
      enrollmentGuardianUid: target.guardianUid,
      action: 'delete',
      enrollmentStatus: target.status,
    });
    if (!perm.allowed) {
      return { ok: false, removedCount: 0, message: perm.reason || 'Acesso negado.' };
    }

    const prefix = `${target.guardianUid}/${enrollmentId}`;
    const { data: listed, error: listErr } = await supabase.storage
      .from(ENROLLMENT_DOCS_BUCKET)
      .list(prefix, { limit: 100 });

    if (listErr) {
      return {
        ok: false,
        removedCount: 0,
        message: `Não foi possível listar arquivos desta matrícula (${listErr.message}).`,
      };
    }

    const docs: UploadedDocumentItem[] = JSON.parse(target.documentsSummary || '[]');
    const referencedPaths = new Set(docs.map((d) => normalizeEnrollmentStoragePath(d.storagePath)));
    const orphanPaths = (listed || [])
      .filter((obj) => obj.name && !obj.name.startsWith('.'))
      .map((obj) => `${prefix}/${obj.name}`)
      .filter((fullPath) => !referencedPaths.has(fullPath));

    if (orphanPaths.length === 0) {
      return {
        ok: true,
        removedCount: 0,
        message: 'Nenhum arquivo órfão encontrado no Storage para esta matrícula.',
      };
    }

    const { error: rmErr } = await supabase.storage.from(ENROLLMENT_DOCS_BUCKET).remove(orphanPaths);
    if (rmErr) {
      return {
        ok: false,
        removedCount: 0,
        message: `Falha ao remover arquivos órfãos: ${rmErr.message}`,
      };
    }

    for (const p of orphanPaths) {
      await recordDocumentAuditEvent({
        enrollmentId,
        storagePath: p,
        action: 'orphan_cleanup',
        status: 'success',
        details: 'Limpeza de arquivo órfão sem vínculo nos metadados da matrícula.',
      });
    }

    return {
      ok: true,
      removedCount: orphanPaths.length,
      message: `${orphanPaths.length} arquivo(s) órfão(s) removido(s) com registro de auditoria.`,
    };
  };

  const updateEnrollmentStatusBySecretaria = async (params: {
    enrollmentId: string;
    nextStatus: EnrollmentStatus;
    correctionNote: string;
    internalNotes: string;
  }): Promise<{ ok: boolean; message: string }> => {
    if (!firebaseUser) {
      return {
        ok: false,
        message: 'Conecte sua conta (Supabase Auth) (perfil Direção/Secretaria) para salvar pareceres no Supabase.',
      };
    }

    const target = enrollments.find((e) => e.enrollmentId === params.enrollmentId);
    if (!target) {
      return { ok: false, message: 'Solicitação de matrícula não encontrada.' };
    }

    const now = new Date().toISOString();
    const currentGrade = grades.find((g) => g.gradeId === target.gradeId);
    let nextUpdatedGrade: GradeConfigDoc | null = null;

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
        nextUpdatedGrade = {
          ...currentGrade,
          occupiedVacancies: transition.nextOccupied,
          updatedAt: now,
        };
      }
    }

    const history: EnrollmentHistoryEntry[] = JSON.parse(target.historySummary || '[]');
    history.push({
      timestamp: now,
      actorName: currentUser.name || 'Direção Escolar',
      actorRole: currentUser.role,
      fromStatus: target.status,
      toStatus: params.nextStatus,
      note: params.nextStatus === 'Correção necessária' ? params.correctionNote : params.internalNotes,
    });

    const { error } = await supabase
      .from('enrollments')
      .update({
        status: params.nextStatus,
        correctionNote: params.correctionNote,
        internalNotes: params.internalNotes,
        historySummary: JSON.stringify(history),
        updatedAt: now,
      })
      .eq('enrollmentId', params.enrollmentId);

    if (error) {
      return {
        ok: false,
        message: formatSupabaseActionError(error, 'atualizar situação da matrícula'),
      };
    }

    if (nextUpdatedGrade) {
      const { error: gradeErr } = await supabase.from('grades').upsert([nextUpdatedGrade]);
      if (gradeErr) {
        console.error('Supabase grade vacancy sync error:', gradeErr.message);
      } else {
        setGrades((prev) =>
          prev.map((g) => (g.gradeId === nextUpdatedGrade!.gradeId ? nextUpdatedGrade! : g))
        );
      }
    }

    if (target.guardianUid) {
      const decisionNotif: UserNotificationDoc = {
        notificationId: `notif-sec-${Date.now()}`,
        targetUid: target.guardianUid,
        title: `Matrícula ${target.protocol}: ${params.nextStatus}`,
        message:
          params.nextStatus === 'Correção necessária'
            ? `A direção solicitou ajuste para ${target.studentName}: ${params.correctionNote}`
            : `Situação da matrícula de ${target.studentName} atualizada para ${params.nextStatus}.`,
        category: 'matricula',
        channelStatus: 'Supabase Realtime',
        read: false,
        createdAt: now,
      };
      await supabase.from('notifications').upsert([decisionNotif]);
    }

    const updated: EnrollmentRequestDoc = {
      ...target,
      status: params.nextStatus,
      correctionNote: params.correctionNote,
      internalNotes: params.internalNotes,
      historySummary: JSON.stringify(history),
      updatedAt: now,
    };

    setEnrollments((prev) => prev.map((e) => (e.enrollmentId === params.enrollmentId ? updated : e)));

    return { ok: true, message: `Matrícula ${target.protocol} salva no Supabase como: ${params.nextStatus}.` };
  };

  const updateGradeConfig = async (
    gradeId: string,
    updates: Partial<Pick<GradeConfigDoc, 'totalVacancies' | 'enrollmentPeriodOpen' | 'name' | 'shift'>>
  ): Promise<{ ok: boolean; message: string }> => {
    if (!firebaseUser) {
      return {
        ok: false,
        message: 'Conecte sua conta (Supabase Auth) (perfil Direção/Secretaria) para alterar vagas no Supabase.',
      };
    }

    const target = grades.find((g) => g.gradeId === gradeId);
    if (!target) {
      return { ok: false, message: 'Turma não localizada.' };
    }

    const now = new Date().toISOString();
    const updated = { ...target, ...updates, updatedAt: now };

    const { data: updatedGradeRow, error } = await supabase
      .from('grades')
      .update({ ...updates, updatedAt: now })
      .eq('gradeId', gradeId)
      .select('gradeId')
      .maybeSingle();
    if (error) {
      return { ok: false, message: formatSupabaseActionError(error, 'atualizar turma/vagas') };
    }
    if (!updatedGradeRow) {
      return {
        ok: false,
        message: 'Turma não encontrada no Supabase ou sem permissão RLS para atualização.',
      };
    }

    setGrades((prev) => prev.map((g) => (g.gradeId === gradeId ? updated : g)));
    return { ok: true, message: `Turma "${updated.name}" atualizada no Supabase.` };
  };

  const createNewGradeConfig = async (data: {
    name: string;
    segment: string;
    shift: ShiftType;
    totalVacancies: number;
  }): Promise<{ ok: boolean; message: string }> => {
    if (!firebaseUser) {
      return {
        ok: false,
        message: 'Conecte sua conta (Supabase Auth) (perfil Direção/Secretaria) para criar turmas no Supabase.',
      };
    }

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

    const { error } = await supabase.from('grades').upsert([newGrade]);
    if (error) {
      return { ok: false, message: formatSupabaseActionError(error, 'criar nova turma') };
    }

    setGrades((prev) => [...prev, newGrade]);
    return { ok: true, message: `Turma "${newGrade.name}" salva no Supabase com sucesso!` };
  };

  const updateUserRoleByAdmin = async (
    uid: string,
    newRole: UserRole
  ): Promise<{ ok: boolean; message: string }> => {
    if (!firebaseUser) {
      return {
        ok: false,
        message: 'Conecte sua conta (Supabase Auth) (perfil Direção) para alterar permissões no Supabase.',
      };
    }

    const now = new Date().toISOString();
    const { data: updatedUserRow, error } = await supabase
      .from('users')
      .update({ role: newRole, updatedAt: now })
      .eq('uid', uid)
      .select('uid')
      .maybeSingle();

    if (error) {
      return { ok: false, message: formatSupabaseActionError(error, 'alterar perfil do usuário') };
    }
    if (!updatedUserRow) {
      return {
        ok: false,
        message: 'Usuário não encontrado no Supabase ou sem permissão RLS para alterar o perfil.',
      };
    }

    if (uid === firebaseUser.id) {
      const effectiveSelfRole = resolveEffectiveUserRole({
        email: firebaseUser.email,
        profileRole: newRole,
      });
      authoritativeRoleRef.current = effectiveSelfRole;
      setActiveRoleState(effectiveSelfRole);
      if (cachedSelfProfileRef.current?.uid === uid) {
        cachedSelfProfileRef.current = {
          ...cachedSelfProfileRef.current,
          role: effectiveSelfRole,
          profile: cachedSelfProfileRef.current.profile
            ? { ...cachedSelfProfileRef.current.profile, role: effectiveSelfRole, updatedAt: now }
            : undefined,
          fetchedAt: Date.now(),
        };
      }
    }

    setUsersList((prev) =>
      prev.map((u) => (u.uid === uid ? { ...u, role: newRole, updatedAt: now } : u))
    );
    return { ok: true, message: 'Perfil de acesso atualizado no Supabase!' };
  };

  const updateOperationalConfig = async (
    updates: Partial<OperationalConfig>
  ): Promise<{ ok: boolean; message: string }> => {
    if (!firebaseUser) {
      return {
        ok: false,
        message: 'Conecte sua conta (Supabase Auth) (perfil Direção/Secretaria) para salvar configurações no Supabase.',
      };
    }

    const next = { ...operationalConfig, ...updates };
    const { error } = await supabase
      .from('operational_config')
      .upsert([{ id: 'default', ...next, updatedAt: new Date().toISOString() }]);

    if (error) {
      return { ok: false, message: formatSupabaseActionError(error, 'salvar configurações operacionais') };
    }

    setOperationalConfig(next);
    return { ok: true, message: 'Configurações da escola salvas no Supabase com sucesso!' };
  };

  const markNotificationRead = async (
    notificationId: string
  ): Promise<{ ok: boolean; message: string }> => {
    if (!firebaseUser) {
      return { ok: false, message: 'Sessão não autenticada.' };
    }

    const { error } = await supabase
      .from('notifications')
      .update({ read: true })
      .eq('notificationId', notificationId);

    if (error) {
      return { ok: false, message: formatSupabaseActionError(error, 'marcar aviso como lido') };
    }

    setNotifications((prev) =>
      prev.map((n) => (n.notificationId === notificationId ? { ...n, read: true } : n))
    );
    return { ok: true, message: 'Aviso marcado como lido.' };
  };

  return (
    <IestStoreContext.Provider
      value={{
        firebaseUser,
        authReady,
        syncingData,
        refreshDataFromSupabase,
        loadDocumentAuditLogs,
        currentUser,
        activeRole,
        setActiveRole,
        loginWithGoogle,
        loginWithEmailPassword,
        registerWithEmailPassword,
        sendMagicLink,
        logoutUser,
        updateGuardianProfile,
        grades,
        products,
        students,
        enrollments,
        orders,
        stockLogs,
        notifications,
        documentAuditLogs,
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
        getEnrollmentDocumentSignedUrl,
        deleteEnrollmentDocument,
        cleanupOrphanedEnrollmentFiles,
        updateEnrollmentStatusBySecretaria,
        updateGradeConfig,
        createNewGradeConfig,
        updateUserRoleByAdmin,
        updateOperationalConfig,
        markNotificationRead,
        staffTokens,
        setStaffPortalToken,
        changeStaffPortalPassword,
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
