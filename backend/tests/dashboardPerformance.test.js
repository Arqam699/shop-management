const test = require('node:test');
const assert = require('node:assert/strict');
const Product = require('../models/Product');
const Customer = require('../models/Customer');
const Sale = require('../models/Sale');
const InstallmentPlan = require('../models/InstallmentPlan');
const Payment = require('../models/Payment');
const Expense = require('../models/Expense');
const Installment = require('../models/Installment');
const { getDashboardStats } = require('../controllers/reportController');

test('dashboard starts independent queries together and returns empty-shop totals', async (t) => {
  const originals = [
    [Product, 'find'], [Customer, 'countDocuments'], [Sale, 'find'],
    [InstallmentPlan, 'find'], [InstallmentPlan, 'countDocuments'],
    [Payment, 'find'], [Expense, 'find'], [Installment, 'find'],
  ].map(([model, method]) => [model, method, model[method]]);
  t.after(() => originals.forEach(([model, method, value]) => { model[method] = value; }));
  const started = [];
  let releaseProducts;
  const products = new Promise((resolve) => { releaseProducts = resolve; });
  let releaseUrgent;
  const urgent = new Promise((resolve) => { releaseUrgent = resolve; });
  const query = (result) => ({
    select() { return this; }, populate() { return this; }, sort() { return this; },
    limit() { return this; }, lean() { return result; },
  });
  Product.find = () => { started.push('products'); return query(products); };
  Customer.countDocuments = async () => { started.push('customers'); return 0; };
  Sale.find = () => { started.push('sales'); return query(Promise.resolve([])); };
  InstallmentPlan.find = () => { started.push('plans'); return query(Promise.resolve([])); };
  Payment.find = () => { started.push('payments'); return query(Promise.resolve([])); };
  Expense.find = () => { started.push('expenses'); return query(Promise.resolve([])); };
  Installment.find = () => { started.push('urgent'); return query(urgent); };
  InstallmentPlan.countDocuments = async ({ status }) => { started.push(status); return 0; };
  const res = { statusCode: 200, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } };
  const request = getDashboardStats({ shopId: 'shop' }, res);
  assert.deepEqual(started, ['products', 'customers', 'sales', 'plans', 'payments', 'expenses']);
  releaseProducts([]);
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(started.slice(-3), ['urgent', 'Active', 'Overdue']);
  releaseUrgent([]);
  await request;
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.success, true);
  assert.equal(res.body.data.installments.activePlans, 0);
});
