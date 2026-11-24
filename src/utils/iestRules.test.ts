import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateStockAfterReservation,
  calculateStockAfterPaymentConfirm,
  calculateStockAfterCancelOrExpire,
  applyManualStockAdjustment,
  verifyAndCalculateCart,
  doesEnrollmentOccupyVacancy,
  calculateGradeVacancyTransition,
  canKitchenAdvancePreparation,
  validateCpfFormat,
  formatCpfMask,
  formatPhoneMask,
  getFriendlyPaymentStatusLabel,
  getFriendlyPrepStatusLabel,
  CanteenProductState,
} from './iestRules';

const baseSanduiche: CanteenProductState = {
  productId: 'prod-sanduiche-20261105-manha',
  name: 'Sanduíche Natural',
  price: 6.0,
  producedQty: 10,
  reservedQty: 0,
  soldQty: 0,
  availableQty: 10,
  active: true,
  paused: false,
};

const baseSuco: CanteenProductState = {
  productId: 'prod-suco-20261105-manha',
  name: 'Suco Natural',
  price: 4.0,
  producedQty: 5,
  reservedQty: 0,
  soldQty: 0,
  availableQty: 5,
  active: true,
  paused: false,
};

test('Cantina: reserva de 2 sanduíches reduz disponibilidade de 10 para 8', () => {
  const result = calculateStockAfterReservation(baseSanduiche, 2);
  assert.equal(result.ok, true);
  assert.equal(result.availableQty, 8);
  assert.equal(result.reservedQty, 2);
  assert.equal(result.soldQty, 0);
});

test('Cantina: compras simultâneas do último produto bloqueiam venda acima do disponível', () => {
  const lastUnitProduct: CanteenProductState = {
    ...baseSuco,
    reservedQty: 4,
    availableQty: 1,
  };

  // Responsável A compra a última unidade
  const firstPurchase = calculateStockAfterReservation(lastUnitProduct, 1);
  assert.equal(firstPurchase.ok, true);
  assert.equal(firstPurchase.availableQty, 0);

  // Responsável B tenta comprar simultaneamente após estoque zerar
  const updatedProduct: CanteenProductState = {
    ...lastUnitProduct,
    reservedQty: firstPurchase.reservedQty,
    availableQty: firstPurchase.availableQty,
  };
  const secondPurchase = calculateStockAfterReservation(updatedProduct, 1);
  assert.equal(secondPurchase.ok, false);
  assert.match(secondPurchase.error || '', /Estoque insuficiente/);
});

test('Cantina: confirmação de pagamento não desconta duas vezes a quantidade disponível', () => {
  const reservedState = calculateStockAfterReservation(baseSanduiche, 2);
  const afterReservation: CanteenProductState = {
    ...baseSanduiche,
    reservedQty: reservedState.reservedQty,
    availableQty: reservedState.availableQty,
  };

  const confirmedState = calculateStockAfterPaymentConfirm(afterReservation, 2);
  assert.equal(confirmedState.ok, true);
  assert.equal(confirmedState.availableQty, 8); // Permanece 8, sem descontar novamente
  assert.equal(confirmedState.reservedQty, 0);
  assert.equal(confirmedState.soldQty, 2);
});

test('Cantina: expiração de reserva libera estoque, mas bloqueia se pagamento já foi confirmado ou se já liberado', () => {
  const reservedProduct: CanteenProductState = {
    ...baseSanduiche,
    reservedQty: 2,
    availableQty: 8,
  };

  // Caso 1: Pagamento já confirmado não pode ter reserva expirada
  const blockedByPayment = calculateStockAfterCancelOrExpire(
    reservedProduct,
    2,
    'confirmado',
    false,
    true
  );
  assert.equal(blockedByPayment.ok, false);
  assert.equal(blockedByPayment.availableQty, 8);

  // Caso 2: Reserva pendente expira e devolve 2 unidades ao estoque disponível (volta para 10)
  const released = calculateStockAfterCancelOrExpire(
    reservedProduct,
    2,
    'aguardando_pagamento',
    false,
    true
  );
  assert.equal(released.ok, true);
  assert.equal(released.availableQty, 10);
  assert.equal(released.reservedQty, 0);

  // Caso 3: Idempotência impede liberar duas vezes o mesmo pedido
  const duplicateRelease = calculateStockAfterCancelOrExpire(
    reservedProduct,
    2,
    'expirado',
    true,
    true
  );
  assert.equal(duplicateRelease.ok, false);
});

test('Cantina: validação do carrinho no servidor soma valores e valida estoque', () => {
  const check = verifyAndCalculateCart(
    [
      { productId: baseSanduiche.productId, quantity: 2 },
      { productId: baseSuco.productId, quantity: 1 },
    ],
    [baseSanduiche, baseSuco]
  );
  assert.equal(check.isValid, true);
  assert.equal(check.totalAmount, 16.0);
  assert.equal(check.verifiedItems.length, 2);
});

test('Cantina: ajustes manuais de perda e reposição atualizam disponibilidade corretamente', () => {
  const afterLoss = applyManualStockAdjustment(baseSanduiche, 'perda', 3);
  assert.equal(afterLoss.ok, true);
  assert.equal(afterLoss.availableQty, 7);

  const afterRestock = applyManualStockAdjustment(baseSanduiche, 'reposicao', 5);
  assert.equal(afterRestock.ok, true);
  assert.equal(afterRestock.availableQty, 15);
});

test('Matrículas: solicitação enviada não ocupa vaga até aprovação/conclusão', () => {
  assert.equal(doesEnrollmentOccupyVacancy('Recebida'), false);
  assert.equal(doesEnrollmentOccupyVacancy('Em análise'), false);
  assert.equal(doesEnrollmentOccupyVacancy('Correção necessária'), false);
  assert.equal(doesEnrollmentOccupyVacancy('Aprovada'), true);
  assert.equal(doesEnrollmentOccupyVacancy('Concluída'), true);

  const step1 = calculateGradeVacancyTransition(24, 25, null, 'Recebida');
  assert.equal(step1.ok, true);
  assert.equal(step1.nextOccupied, 24);

  const step2 = calculateGradeVacancyTransition(24, 25, 'Em análise', 'Aprovada');
  assert.equal(step2.ok, true);
  assert.equal(step2.nextOccupied, 25);

  // Turma lotada impede nova aprovação
  const fullCheck = calculateGradeVacancyTransition(25, 25, 'Recebida', 'Aprovada');
  assert.equal(fullCheck.ok, false);
});

test('Cozinha: pedidos pendentes não entram em preparação salvo exceção presencial autorizada', () => {
  const blocked = canKitchenAdvancePreparation('aguardando_pagamento', 'pix', 'em_preparacao');
  assert.equal(blocked.allowed, false);

  const allowedPaid = canKitchenAdvancePreparation('confirmado', 'pix', 'em_preparacao');
  assert.equal(allowedPaid.allowed, true);

  const allowedPresencial = canKitchenAdvancePreparation(
    'aguardando_pagamento',
    'presencial_autorizado',
    'em_preparacao'
  );
  assert.equal(allowedPresencial.allowed, true);
});

test('Validação de CPF: aceita 11 dígitos válidos e rejeita sequências repetidas', () => {
  assert.equal(validateCpfFormat('123.456.789-01'), true);
  assert.equal(validateCpfFormat('111.111.111-11'), false);
  assert.equal(validateCpfFormat('12345'), false);
});

test('UX Helpers: formata máscaras de CPF e Telefone e traduz status para linguagem simples', () => {
  assert.equal(formatCpfMask('12345678901'), '123.456.789-01');
  assert.equal(formatPhoneMask('11987654321'), '(11) 98765-4321');
  assert.equal(getFriendlyPaymentStatusLabel('confirmado'), 'Pagamento Confirmado');
  assert.equal(getFriendlyPrepStatusLabel('pronto_retirada'), 'Pronto para Retirada no Balcão');
});

