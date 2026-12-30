module.exports = function revisedUnpaidSchedule(requested, expectedCount, remaining) {
  const fail = (message) => { throw Object.assign(new Error(message), { statusCode: 400 }); };
  if (!Array.isArray(requested) || requested.length !== expectedCount) fail(`Enter exactly ${expectedCount} unpaid installments.`);
  let previousDate = null;
  const rows = requested.map((row) => {
    const amount = Number(row.amount);
    const dueDate = new Date(row.dueDate);
    if (!Number.isFinite(amount) || amount <= 0 || Math.abs(amount * 100 - Math.round(amount * 100)) > 0.001 ||
      !row.dueDate || Number.isNaN(dueDate.getTime()) || (previousDate && dueDate < previousDate)) {
      fail('Each unpaid installment needs a positive amount (up to 2 decimals) and dates in order.');
    }
    previousDate = dueDate;
    return { amount, dueDate };
  });
  if (rows.reduce((sum, row) => sum + Math.round(row.amount * 100), 0) !== Math.round(remaining * 100)) {
    fail('The unpaid installment amounts must add up to the revised remaining balance.');
  }
  return rows;
};
