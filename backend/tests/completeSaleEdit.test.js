const test = require('node:test');
const assert = require('node:assert/strict');
const prepareInitial = require('../utils/prepareInitialPaymentRevision');
const prepareSchedule = require('../utils/revisedUnpaidSchedule');

test('initial down payment correction preserves later receipts and the old revision rows', () => {
  const rows = [{ installmentNumber: 1, paidAmount: 30 }, { installmentNumber: 2, paidAmount: 15 }];
  const result = prepareInitial({ downPayment: 20, treatDownPaymentAsFirstInstallment: true }, rows, { downPayment: 25 });
  assert.equal(result.downPayment, 25);
  assert.deepEqual(result.rows.map((row) => row.paidAmount), [35, 15]);
  assert.deepEqual(rows.map((row) => row.paidAmount), [30, 15]);
});

test('initial first-payment correction preserves subsequent allocations', () => {
  const plan = { downPayment: 10, initialPaymentType: 'FirstInstallment', initialInstallmentPaidAmount: 30 };
  const result = prepareInitial(plan, [{ installmentNumber: 1, paidAmount: 45 }], { initialInstallmentPaidAmount: 20 });
  assert.equal(result.rows[0].paidAmount, 35);
  assert.equal(result.downPayment, 10);
  assert.throws(() => prepareInitial(plan, [{ installmentNumber: 1, paidAmount: 10 }], { initialInstallmentPaidAmount: 20 }), /multiple installments/);
  assert.throws(() => prepareInitial(plan, [], { downPayment: -1 }), /zero or more/);
});

test('custom schedule validates count, sum, dates and money precision', () => {
  assert.equal(prepareSchedule([{ amount: 0.01, dueDate: '2027-01-01' }, { amount: 0.02, dueDate: '2027-02-01' }], 2, 0.03).length, 2);
  assert.throws(() => prepareSchedule([{ amount: 1, dueDate: '2027-01-01' }], 2, 1), /exactly/);
  assert.throws(() => prepareSchedule([{ amount: 1, dueDate: '2027-01-01' }], 1, 2), /add up/);
  assert.throws(() => prepareSchedule([{ amount: 1, dueDate: 'bad' }], 1, 1), /dates in order/);
  assert.throws(() => prepareSchedule([{ amount: 1.001, dueDate: '2027-01-01' }], 1, 1), /2 decimals/);
});
