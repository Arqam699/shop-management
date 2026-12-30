const round = (value) => Math.round((Number(value) + Number.EPSILON) * 100) / 100;

module.exports = function prepareInitialPaymentRevision(plan, installments, input) {
  const fail = (message) => { throw Object.assign(new Error(message), { statusCode: 400 }); };
  const oldDownPayment = round(plan.downPayment || 0);
  const downPayment = input.downPayment === undefined ? oldDownPayment : round(input.downPayment);
  const oldInitial = round(plan.initialInstallmentPaidAmount || 0);
  const initialAmount = input.initialInstallmentPaidAmount === undefined ? oldInitial : round(input.initialInstallmentPaidAmount);
  if (![downPayment, initialAmount].every((amount) => Number.isFinite(amount) && amount >= 0)) fail('Initial payment amounts must be zero or more.');
  const downPaymentFirst = plan.treatDownPaymentAsFirstInstallment === true;
  if (downPaymentFirst && downPayment <= 0) fail('The down payment counted as installment 1 must remain greater than zero.');
  const rows = installments.map((row) => row.toObject?.() || { ...row });
  const correctPaidRow = (number, oldAmount, newAmount) => {
    if (Math.abs(oldAmount - newAmount) < 0.005) return;
    const row = rows.find((item) => !item.isRevisionCredit && Number(item.installmentNumber) === number);
    if (!row || Number(row.paidAmount || 0) + 0.005 < oldAmount) {
      fail('This initial payment is spread across multiple installments. Correct its allocations in payment history first.');
    }
    row.paidAmount = round(Number(row.paidAmount || 0) - oldAmount + newAmount);
  };
  if (downPaymentFirst) correctPaidRow(1, oldDownPayment, downPayment);
  if (initialAmount !== oldInitial) {
    if (plan.initialPaymentType !== 'FirstInstallment') fail('This sale has no initial first-installment payment to correct.');
    correctPaidRow(downPaymentFirst ? 2 : 1, oldInitial, initialAmount);
  }
  let initialPaymentDate = plan.initialPaymentDate;
  if (input.initialPaymentDate !== undefined) {
    initialPaymentDate = new Date(input.initialPaymentDate);
    if (!input.initialPaymentDate || Number.isNaN(initialPaymentDate.getTime()) || initialPaymentDate > new Date()) {
      fail('Enter a valid initial payment date that is not in the future.');
    }
    const firstNumber = downPaymentFirst ? 1 : plan.initialPaymentType === 'FirstInstallment' ? 1 : null;
    const first = rows.find((row) => !row.isRevisionCredit && Number(row.installmentNumber) === firstNumber);
    if (first) first.paidDate = initialPaymentDate;
  }
  return { downPayment, initialAmount, initialPaymentDate, rows };
};
