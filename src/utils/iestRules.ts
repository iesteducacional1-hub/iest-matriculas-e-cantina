export type UserRole = 'responsavel' | 'secretaria' | 'cozinheira' | 'direcao';

export type ShiftType = 'Manhã' | 'Tarde' | 'Integral';

export type EnrollmentStatus =
  | 'Recebida'
  | 'Em análise'
  | 'Correção necessária'
  | 'Aprovada'
  | 'Reprovada'
  | 'Concluída';

export type PaymentMethod =
  | 'pix'
  | 'cartao_credito'
  | 'cartao_debito'
  | 'presencial_autorizado';

export type PaymentStatus =
  | 'aguardando_pagamento'
  | 'confirmado'
  | 'recusado'
  | 'cancelado'
  | 'expirado'
  | 'estornado';

export type PrepStatus =
  | 'aguardando_pagamento'
  | 'confirmado'
  | 'em_preparacao'
  | 'pronto_retirada'
  | 'entregue'
  | 'cancelado';

export type StockMovementType =
  | 'producao'
  | 'reserva'
  | 'venda_confirmada'
  | 'liberacao_expiracao'
  | 'cancelamento'
  | 'ajuste'
  | 'perda'
  | 'reposicao';

export interface CanteenProductState {
  productId: string;
  name: string;
  price: number;
  producedQty: number;
  reservedQty: number;
  soldQty: number;
  availableQty: number;
  active: boolean;
  paused: boolean;
}

export interface CartItemInput {
  productId: string;
  quantity: number;
}

export interface StockOperationResult {
  ok: boolean;
  error?: string;
  producedQty: number;
  reservedQty: number;
  soldQty: number;
  availableQty: number;
}

/**
 * Reserva temporariamente unidades de um produto durante a criação do pedido.
 * Impede venda acima da quantidade disponível e respeita pausas/desativações.
 */
export function calculateStockAfterReservation(
  product: CanteenProductState,
  requestedQty: number
): StockOperationResult {
  if (!Number.isInteger(requestedQty) || requestedQty <= 0) {
    return {
      ok: false,
      error: 'A quantidade solicitada deve ser um número inteiro positivo.',
      producedQty: product.producedQty,
      reservedQty: product.reservedQty,
      soldQty: product.soldQty,
      availableQty: product.availableQty,
    };
  }

  if (!product.active || product.paused) {
    return {
      ok: false,
      error: `O produto "${product.name}" está com vendas pausadas ou encerradas.`,
      producedQty: product.producedQty,
      reservedQty: product.reservedQty,
      soldQty: product.soldQty,
      availableQty: product.availableQty,
    };
  }

  if (product.availableQty < requestedQty) {
    return {
      ok: false,
      error: `Estoque insuficiente para "${product.name}". Disponível: ${product.availableQty} unid.`,
      producedQty: product.producedQty,
      reservedQty: product.reservedQty,
      soldQty: product.soldQty,
      availableQty: product.availableQty,
    };
  }

  return {
    ok: true,
    producedQty: product.producedQty,
    reservedQty: product.reservedQty + requestedQty,
    soldQty: product.soldQty,
    availableQty: product.availableQty - requestedQty,
  };
}

/**
 * Converte a reserva temporária em venda definitiva após confirmação oficial do pagamento.
 * Não desconta duas vezes a quantidade disponível (que já foi reduzida na reserva).
 */
export function calculateStockAfterPaymentConfirm(
  product: CanteenProductState,
  orderQty: number
): StockOperationResult {
  const newReserved = Math.max(0, product.reservedQty - orderQty);
  const newSold = product.soldQty + orderQty;

  return {
    ok: true,
    producedQty: product.producedQty,
    reservedQty: newReserved,
    soldQty: newSold,
    availableQty: product.availableQty,
  };
}

/**
 * Libera o estoque reservado quando uma cobrança expira ou o pedido é cancelado.
 * Regra crítica: evita que uma reserva expirada seja liberada se o pagamento já tiver sido confirmado,
 * e impede liberação duplicada do mesmo pedido.
 */
export function calculateStockAfterCancelOrExpire(
  product: CanteenProductState,
  orderQty: number,
  paymentStatus: PaymentStatus,
  stockAlreadyReleased: boolean,
  isExpiryCheck: boolean = false
): StockOperationResult {
  if (stockAlreadyReleased) {
    return {
      ok: false,
      error: 'O estoque deste pedido já foi liberado anteriormente (idempotência aplicada).',
      producedQty: product.producedQty,
      reservedQty: product.reservedQty,
      soldQty: product.soldQty,
      availableQty: product.availableQty,
    };
  }

  if (isExpiryCheck && paymentStatus === 'confirmado') {
    return {
      ok: false,
      error: 'Pagamento já confirmado. A reserva não pode ser liberada por expiração.',
      producedQty: product.producedQty,
      reservedQty: product.reservedQty,
      soldQty: product.soldQty,
      availableQty: product.availableQty,
    };
  }

  const newReserved =
    paymentStatus === 'confirmado'
      ? product.reservedQty
      : Math.max(0, product.reservedQty - orderQty);
  const newSold =
    paymentStatus === 'confirmado'
      ? Math.max(0, product.soldQty - orderQty)
      : product.soldQty;
  const newAvailable = Math.min(product.producedQty, product.availableQty + orderQty);

  return {
    ok: true,
    producedQty: product.producedQty,
    reservedQty: newReserved,
    soldQty: newSold,
    availableQty: newAvailable,
  };
}

/**
 * Aplica ajustes operacionais da cozinha (produção extra, reposição, perda ou correção).
 */
export function applyManualStockAdjustment(
  product: CanteenProductState,
  movementType: 'producao' | 'reposicao' | 'perda' | 'ajuste',
  deltaQty: number
): StockOperationResult {
  const signedDelta = movementType === 'perda' ? -Math.abs(deltaQty) : deltaQty;
  const nextAvailable = product.availableQty + signedDelta;
  const nextProduced = Math.max(
    product.soldQty + product.reservedQty + Math.max(0, nextAvailable),
    product.producedQty + signedDelta
  );

  if (nextAvailable < 0) {
    return {
      ok: false,
      error: 'O ajuste deixaria a quantidade disponível negativa.',
      producedQty: product.producedQty,
      reservedQty: product.reservedQty,
      soldQty: product.soldQty,
      availableQty: product.availableQty,
    };
  }

  return {
    ok: true,
    producedQty: nextProduced,
    reservedQty: product.reservedQty,
    soldQty: product.soldQty,
    availableQty: nextAvailable,
  };
}

/**
 * Recalcula e valida itens do carrinho no servidor/catálogo antes de fechar o pedido.
 */
export function verifyAndCalculateCart(
  cartItems: CartItemInput[],
  catalog: CanteenProductState[]
): {
  isValid: boolean;
  errors: string[];
  totalAmount: number;
  verifiedItems: Array<{
    productId: string;
    name: string;
    unitPrice: number;
    quantity: number;
    subtotal: number;
  }>;
} {
  const errors: string[] = [];
  const verifiedItems: Array<{
    productId: string;
    name: string;
    unitPrice: number;
    quantity: number;
    subtotal: number;
  }> = [];

  if (!cartItems || cartItems.length === 0) {
    return {
      isValid: false,
      errors: ['O carrinho está vazio.'],
      totalAmount: 0,
      verifiedItems: [],
    };
  }

  let totalAmount = 0;

  for (const item of cartItems) {
    const product = catalog.find((p) => p.productId === item.productId);
    if (!product) {
      errors.push(`Produto ${item.productId} não encontrado no cardápio do dia.`);
      continue;
    }
    const resCheck = calculateStockAfterReservation(product, item.quantity);
    if (!resCheck.ok && resCheck.error) {
      errors.push(resCheck.error);
      continue;
    }
    const subtotal = Number((product.price * item.quantity).toFixed(2));
    totalAmount = Number((totalAmount + subtotal).toFixed(2));
    verifiedItems.push({
      productId: product.productId,
      name: product.name,
      unitPrice: product.price,
      quantity: item.quantity,
      subtotal,
    });
  }

  return {
    isValid: errors.length === 0,
    errors,
    totalAmount,
    verifiedItems,
  };
}

/**
 * Define se um status de matrícula ocupa efetivamente uma vaga da turma.
 * Regra: "Não confunda solicitação enviada com vaga definitivamente ocupada."
 */
export function doesEnrollmentOccupyVacancy(status: EnrollmentStatus): boolean {
  return status === 'Aprovada' || status === 'Concluída';
}

/**
 * Calcula a atualização de vagas ocupadas quando uma matrícula muda de status.
 */
export function calculateGradeVacancyTransition(
  currentOccupied: number,
  totalVacancies: number,
  previousStatus: EnrollmentStatus | null,
  nextStatus: EnrollmentStatus
): { ok: boolean; nextOccupied: number; error?: string } {
  const occupiedBefore = previousStatus ? doesEnrollmentOccupyVacancy(previousStatus) : false;
  const occupiedAfter = doesEnrollmentOccupyVacancy(nextStatus);

  if (!occupiedBefore && occupiedAfter) {
    if (currentOccupied >= totalVacancies) {
      return {
        ok: false,
        nextOccupied: currentOccupied,
        error: 'Não há vagas disponíveis nesta série/turma para aprovar ou concluir a matrícula.',
      };
    }
    return { ok: true, nextOccupied: currentOccupied + 1 };
  }

  if (occupiedBefore && !occupiedAfter) {
    return { ok: true, nextOccupied: Math.max(0, currentOccupied - 1) };
  }

  return { ok: true, nextOccupied: currentOccupied };
}

/**
 * Regra da cozinha: Pedidos com pagamento pendente não podem ir para preparação
 * como se estivessem pagos, salvo exceção autorizada com pagamento presencial.
 */
export function canKitchenAdvancePreparation(
  paymentStatus: PaymentStatus,
  paymentMethod: PaymentMethod,
  targetPrepStatus: PrepStatus
): { allowed: boolean; reason?: string } {
  if (targetPrepStatus === 'cancelado' || targetPrepStatus === 'aguardando_pagamento') {
    return { allowed: true };
  }

  const isPaidOrAuthorizedException =
    paymentStatus === 'confirmado' || paymentMethod === 'presencial_autorizado';

  if (
    !isPaidOrAuthorizedException &&
    (targetPrepStatus === 'em_preparacao' ||
      targetPrepStatus === 'pronto_retirada' ||
      targetPrepStatus === 'entregue')
  ) {
    return {
      allowed: false,
      reason:
        'Pedidos com pagamento pendente não podem entrar em preparação antes da confirmação do pagamento (exceto pedidos autorizados para pagamento presencial).',
    };
  }

  return { allowed: true };
}

export function validateCpfFormat(cpf: string): boolean {
  const digits = cpf.replace(/\D/g, '');
  return digits.length === 11 && !/^(\d)\1{10}$/.test(digits);
}

export function formatBRL(value: number): string {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(value);
}

export function generateEnrollmentProtocol(year: number, suffix: string): string {
  return `IEST-${year}-${suffix.toUpperCase()}`;
}

export function formatCpfMask(value: string): string {
  const digits = value.replace(/\D/g, '').slice(0, 11);
  if (digits.length <= 3) return digits;
  if (digits.length <= 6) return `${digits.slice(0, 3)}.${digits.slice(3)}`;
  if (digits.length <= 9) return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6)}`;
  return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6, 9)}-${digits.slice(9, 11)}`;
}

export function formatPhoneMask(value: string): string {
  const digits = value.replace(/\D/g, '').slice(0, 11);
  if (digits.length === 0) return '';
  if (digits.length <= 2) return `(${digits}`;
  if (digits.length <= 6) return `(${digits.slice(0, 2)}) ${digits.slice(2)}`;
  if (digits.length <= 10) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
  }
  return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7, 11)}`;
}

export function getFriendlyPaymentStatusLabel(status: PaymentStatus): string {
  switch (status) {
    case 'aguardando_pagamento':
      return 'Aguardando Pagamento';
    case 'confirmado':
      return 'Pagamento Confirmado';
    case 'recusado':
      return 'Pagamento Recusado';
    case 'cancelado':
      return 'Pedido Cancelado';
    case 'expirado':
      return 'Prazo Expirado';
    case 'estornado':
      return 'Valor Estornado';
    default:
      return status;
  }
}

export function getFriendlyPrepStatusLabel(status: PrepStatus): string {
  switch (status) {
    case 'aguardando_pagamento':
      return 'Aguardando Pagamento';
    case 'confirmado':
      return 'Na Fila da Cozinha';
    case 'em_preparacao':
      return 'Sendo Preparado';
    case 'pronto_retirada':
      return 'Pronto para Retirada no Balcão';
    case 'entregue':
      return 'Entregue ao Aluno';
    case 'cancelado':
      return 'Cancelado';
    default:
      return status;
  }
}

export function getFriendlyPaymentMethodLabel(method: PaymentMethod): string {
  switch (method) {
    case 'pix':
      return 'Pix Imediato';
    case 'cartao_credito':
      return 'Cartão de Crédito';
    case 'cartao_debito':
      return 'Cartão de Débito';
    case 'presencial_autorizado':
      return 'Pagamento Presencial (Autorizado)';
    default:
      return method;
  }
}

export const OFFICIAL_CONTRACT_2027_VERSION = '2027-v1';
export const OFFICIAL_CONTRACT_2027_HASH = 'e40d838dc225366d3fda70a40bd962a0c8a629ff9d34d82d1702d2eba6246e1a';
export const OFFICIAL_CONTRACT_PDF_PATH = '/assets/aistudio/CONTRATOS_-_2027__1__e40d838d.pdf';

export interface BookPricingOption {
  categoryName: string;
  cashPrice: number;
  termPrice: number;
  installments: number[];
}

export function getContractBookPricing(gradeName: string): BookPricingOption {
  const name = gradeName.toLowerCase();
  if (name.includes('infantil ii') || name.includes('infantil 2')) {
    return {
      categoryName: 'Educação Infantil – Infantil II',
      cashPrice: 432.00,
      termPrice: 540.00,
      installments: [540.00, 270.00, 180.00, 135.00, 108.00, 90.00, 77.14, 67.50, 60.00, 54.00, 49.09, 45.00],
    };
  }
  if (name.includes('infantil iii') || name.includes('infantil iv') || name.includes('infantil 3') || name.includes('infantil 4')) {
    return {
      categoryName: 'Educação Infantil – Infantil III e IV',
      cashPrice: 685.00,
      termPrice: 856.20,
      installments: [856.20, 428.10, 285.40, 214.05, 171.24, 142.70, 122.31, 107.03, 95.13, 85.62, 77.84, 71.35],
    };
  }
  if (name.includes('infantil v') || name.includes('1º ano') || name.includes('2º ano') || name.includes('3º ano') || name.includes('4º ano')) {
    return {
      categoryName: 'Educação Infantil – Infantil V e Ensino Fundamental (1º ao 4º Ano)',
      cashPrice: 900.00,
      termPrice: 1125.00,
      installments: [1125.00, 562.50, 375.00, 281.25, 225.00, 187.50, 160.71, 140.63, 125.00, 112.50, 102.27, 93.75],
    };
  }
  return {
    categoryName: 'Ensino Fundamental – 5º ao 9º Ano',
    cashPrice: 1100.00,
    termPrice: 1374.96,
    installments: [1374.96, 687.48, 458.32, 343.74, 274.99, 229.16, 196.42, 171.87, 152.77, 137.50, 125.00, 114.58],
  };
}


