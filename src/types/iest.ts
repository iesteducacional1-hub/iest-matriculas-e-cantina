import {
  UserRole,
  ShiftType,
  EnrollmentStatus,
  PaymentMethod,
  PaymentStatus,
  PrepStatus,
  StockMovementType,
} from '../utils/iestRules';

export interface UserProfileDoc {
  uid: string;
  name: string;
  email: string;
  cpf?: string;
  phone?: string;
  role: UserRole;
  createdAt: string;
  updatedAt: string;
}

export interface StudentRecordDoc {
  studentId: string;
  guardianUid: string;
  guardianName: string;
  fullName: string;
  birthDate?: string;
  cpf?: string;
  gradeId?: string;
  className: string;
  shift: ShiftType;
  allergies?: string;
  createdAt: string;
}

export interface UploadedDocumentItem {
  docId?: string;
  docType: string;
  fileName: string;
  fileSizeKb: number;
  sizeBytes?: number;
  mimeType?: string;
  bucket?: string;
  storagePath: string;
  sha256?: string;
  uploadedAt: string;
  verified: boolean;
}

export type DocumentAuditAction =
  | 'upload'
  | 'view_signed_url'
  | 'download_signed_url'
  | 'delete'
  | 'orphan_cleanup'
  | 'upload_failed'
  | 'access_denied';

export interface DocumentAuditLogDoc {
  id: string;
  enrollmentId: string;
  bucket: string;
  storagePath: string;
  action: DocumentAuditAction;
  status: 'success' | 'failed' | 'denied';
  actorUid: string;
  actorRole: string;
  mimeType?: string;
  sizeBytes?: number;
  sha256?: string;
  details?: string;
  createdAt: string;
}

export interface EnrollmentHistoryEntry {
  timestamp: string;
  actorName: string;
  actorRole: string;
  fromStatus: string;
  toStatus: EnrollmentStatus;
  note: string;
}

export interface EnrollmentRequestDoc {
  enrollmentId: string;
  protocol: string;
  guardianUid: string;
  guardianName: string;
  guardianCpf: string;
  guardianEmail: string;
  guardianPhone: string;
  studentName: string;
  studentBirthDate: string;
  studentCpf?: string;
  gradeId: string;
  gradeName: string;
  shift: ShiftType;
  medicalNotes?: string;
  emergencyContact?: string;
  lgpdConsent: boolean;
  documentsSummary: string; // JSON serialized UploadedDocumentItem[] bounded <= 1500 chars
  contractVersion?: string;
  contractHash?: string;
  contractStatus?: 'pendente_leitura' | 'formalizado_eletronicamente' | 'aguardando_assinatura_presencial';
  guardianDetails?: string; // JSON serialized guardian legal details (nationality, civil status, profession, rg, relationship, etc.)
  contractChoices?: string; // JSON serialized financial choices (dueDay, bookOption, installments)
  imageAuthorization?: 'pendente' | 'autorizado' | 'nao_autorizado';
  evidenceSummary?: string; // JSON serialized evidence log (IP, timestamp, declaration, etc.)
  status: EnrollmentStatus;
  correctionNote?: string;
  internalNotes?: string;
  historySummary?: string; // JSON serialized EnrollmentHistoryEntry[] bounded <= 1500 chars
  createdAt: string;
  updatedAt: string;
}

export interface GradeConfigDoc {
  gradeId: string;
  name: string;
  segment: string;
  shift: ShiftType;
  totalVacancies: number;
  occupiedVacancies: number;
  enrollmentPeriodOpen: boolean;
  updatedAt: string;
}

export interface CanteenProductDoc {
  productId: string;
  name: string;
  description: string;
  category: string;
  price: number;
  imageUrl: string;
  productionDate: string; // YYYY-MM-DD (ex: 2026-11-05)
  shift: ShiftType;
  producedQty: number;
  reservedQty: number;
  soldQty: number;
  availableQty: number;
  orderStartTime: string;
  orderEndTime: string;
  active: boolean;
  paused: boolean;
  updatedAt: string;
}

export interface OrderLineItem {
  productId: string;
  name: string;
  unitPrice: number;
  quantity: number;
  subtotal: number;
}

export interface CanteenOrderDoc {
  orderId: string;
  orderNumber: string;
  guardianUid: string;
  guardianName: string;
  studentId: string;
  studentName: string;
  className: string;
  shift: ShiftType;
  productionDate: string;
  itemsSummary: string; // JSON serialized OrderLineItem[] bounded <= 1500 chars
  totalAmount: number;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  prepStatus: PrepStatus;
  mpTransactionId: string;
  pixQrCodeBase64?: string;
  pixCopyPaste?: string;
  reservationExpiresAt: string;
  stockReleased: boolean;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface StockMovementLogDoc {
  logId: string;
  productId: string;
  productName: string;
  productionDate: string;
  shift: string;
  movementType: StockMovementType;
  deltaQty: number;
  resultingAvailableQty: number;
  actorUid: string;
  actorName: string;
  reason: string;
  createdAt: string;
}

export interface UserNotificationDoc {
  notificationId: string;
  targetUid: string;
  title: string;
  message: string;
  category: 'matricula' | 'cantina' | 'financeiro' | 'sistema';
  channelStatus: string;
  read: boolean;
  createdAt: string;
}

export interface OperationalConfig {
  schoolName: string;
  academicYear: string;
  enrollmentPeriodLabel: string;
  morningOrderWindow: string;
  afternoonOrderWindow: string;
  reservationMinutes: number;
  allowAuthorizedInPersonPayment: boolean;
  lgpdDpoContact: string;
  dataRetentionMonths: number;
}
