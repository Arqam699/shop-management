const test = require('node:test');
const assert = require('node:assert/strict');
const Plan = require('../models/InstallmentPlan');
const Sale = require('../models/Sale');
const Customer = require('../models/Customer');
const Book = require('../models/Book');
const Product = require('../models/Product');
const Installment = require('../models/Installment');
const Payment = require('../models/Payment');
const Return = require('../models/Return');
const StockMovement = require('../models/StockMovement');
const { reviseInstallmentPlan } = require('../controllers/installmentController');
const prepareInstallmentProducts = require('../utils/prepareInstallmentProducts');

test('product correction rejects unavailable stock, foreign products and returned invoices before writing', async (t) => {
  const originalFind = Product.find;
  const originalExists = Return.exists;
  t.after(() => { Product.find = originalFind; Return.exists = originalExists; });
  const oldId = '000000000000000000000001';
  const newId = '000000000000000000000002';
  const sale = { _id: 'sale', product: oldId, quantity: 1 };
  const items = [{ product: newId, quantity: 2, unitPrice: 100, purchasePriceAtSale: 50 }];
  Return.exists = async () => false;
  Product.find = async () => [{ _id: oldId, quantity: 0 }, { _id: newId, quantity: 1, name: 'New' }];
  await assert.rejects(prepareInstallmentProducts(sale, items, 'shop'), /Insufficient stock/);
  Product.find = async () => [{ _id: oldId, quantity: 0 }];
  await assert.rejects(prepareInstallmentProducts(sale, items, 'shop'), /not found in this shop/);
  Return.exists = async () => true;
  await assert.rejects(prepareInstallmentProducts(sale, items, 'shop'), /product returns/);
});

test('product corrections preserve collections and revise stock, invoice and unpaid schedule', async (t) => {
  const originals = [];
  const mock = (model, key, value) => { originals.push([model, key, model[key]]); model[key] = value; };
  t.after(() => originals.forEach(([model, key, value]) => { model[key] = value; }));
  const oldId = '000000000000000000000001';
  const newId = '000000000000000000000002';
  let writes = 0;
  const sale = { _id: 'sale', saleId: 'INV1', product: oldId, quantity: 1, unitPrice: 100,
    finalTotal: 100, subtotal: 100, discount: 0, markupPercentage: 20, markupAmount: 20,
    downPayment: 20, saleDate: new Date('2026-01-01'), items: [], async save() { writes++; } };
  const plan = { _id: 'plan', sale: 'sale', status: 'Active', remainingBalance: 70,
    totalAmount: 120, downPayment: 20, selectedDuration: 3, duration: 3, revisions: [],
    markModified() {}, async save() { writes++; } };
  const products = [{ _id: oldId, quantity: 4, name: 'Old', async save() { writes++; } },
    { _id: newId, quantity: 5, name: 'New', async save() { writes++; } }];
  const oldRows = [{ installmentNumber: 1, amount: 30, paidAmount: 30, remainingAmount: 0, status: 'Paid', dueDate: new Date('2026-01-01') },
    { installmentNumber: 2, amount: 35, paidAmount: 0, remainingAmount: 35, status: 'Pending', dueDate: new Date('2026-02-01') },
    { installmentNumber: 3, amount: 35, paidAmount: 0, remainingAmount: 35, status: 'Pending', dueDate: new Date('2026-03-01') }];
  const query = (value) => ({ populate() { return this; }, then(resolve, reject) { return Promise.resolve(value).then(resolve, reject); } });
  mock(Plan, 'findOne', () => query(plan));
  mock(Sale, 'findOne', async () => sale);
  mock(Return, 'exists', async () => false);
  mock(Product, 'find', async (filter) => { assert.equal(filter.shopId, 'shop'); return products; });
  mock(Installment, 'find', () => ({ sort: async () => oldRows }));
  mock(Installment, 'deleteMany', async () => { writes++; });
  let schedule;
  mock(Installment, 'insertMany', async (rows) => { schedule = rows; writes++; });
  mock(Installment, 'updateMany', async () => { writes++; });
  const customerUpdates = [];
  mock(Payment, 'updateMany', async (filter, update) => {
    if (update.$set.customer) customerUpdates.push({ model: 'payment', filter, update });
    else assert.deepEqual(Object.keys(update.$set), ['planRemainingBalanceAfterPayment']);
  });
  mock(Return, 'updateMany', async (filter, update) => customerUpdates.push({ model: 'return', filter, update }));
  const movements = [];
  mock(StockMovement, 'create', async (row) => { movements.push(row); });
  const response = () => ({ status(code) { this.code = code; return this; }, json(body) { this.body = body; return this; } });
  const request = (price) => ({ shopId: 'shop', params: { id: 'plan' }, body: { duration: 3,
    items: [{ product: newId, quantity: 1, unitPrice: price, purchasePriceAtSale: 60, discount: 0 }] } });
  const rejected = response();
  await reviseInstallmentPlan(request(30), rejected);
  assert.equal(rejected.code, 400);
  assert.equal(writes, 0);
  const accepted = response();
  await reviseInstallmentPlan(request(150), accepted);
  assert.equal(accepted.code, 200);
  assert.equal(sale.product, newId);
  assert.equal(plan.product, newId);
  assert.equal(sale.finalTotal, 150);
  assert.equal(sale.totalWithMarkup, 180);
  assert.equal(sale.downPayment, 20);
  assert.equal(plan.remainingBalance, 130); // 180 - 20 down payment - 30 received installment
  assert.equal(schedule.reduce((sum, row) => sum + row.paidAmount, 0), 30);
  assert.equal(schedule.reduce((sum, row) => sum + row.remainingAmount, 0), 130);
  assert.deepEqual(products.map((product) => product.quantity), [5, 4]);
  assert.deepEqual(movements.map((row) => row.quantity), [1, -1]);
  assert.equal(plan.revisions[0].product, oldId);

  // Correct only the customer after payments and a product revision exist.
  sale.customer = oldId;
  plan.customer = oldId;
  mock(Customer, 'findOne', async (filter) => {
    assert.deepEqual(filter, { _id: newId, shopId: 'shop' });
    return null;
  });
  const writesBefore = writes;
  const missing = response();
  await reviseInstallmentPlan({ shopId: 'shop', params: { id: 'plan' }, body: { duration: 3, customer: newId } }, missing);
  assert.equal(missing.code, 404);
  assert.equal(writes, writesBefore);
  Customer.findOne = async () => ({ _id: newId });
  const corrected = response();
  await reviseInstallmentPlan({ shopId: 'shop', params: { id: 'plan' }, body: { duration: 3, customer: newId } }, corrected);
  assert.equal(corrected.code, 200);
  assert.equal(sale.customer, newId);
  assert.equal(plan.customer, newId);
  assert.equal(plan.remainingBalance, 130);
  assert.equal(sale.totalWithMarkup, 180);
  assert.equal(sale.downPayment, 20);
  assert.equal(schedule.reduce((sum, row) => sum + row.paidAmount, 0), 30);
  assert.equal(plan.revisions.at(-1).customer, oldId);
  assert.equal(customerUpdates.length, 2);
  for (const update of customerUpdates) {
    assert.deepEqual(update.filter, { shopId: 'shop', sale: 'sale' });
    assert.deepEqual(update.update, { $set: { customer: newId } });
  }
  assert.deepEqual(products.map((product) => product.quantity), [5, 4]);
  mock(Book, 'exists', async (filter) => {
    assert.deepEqual(filter, { _id: newId, shopId: 'shop' }); return true;
  });
  const combinedRequest = { shopId: 'shop', params: { id: 'plan' }, body: {
    duration: 4, markupPercentage: 10, downPayment: 25, totalBalanceDiscount: 5,
    bookId: newId, firstDueDate: '2027-02-15',
    unpaidSchedule: [
      { amount: 30, dueDate: '2027-02-15' },
      { amount: 35, dueDate: '2027-03-15' },
      { amount: 40, dueDate: '2027-04-15' },
    ],
  } };
  const wrongTotal = response();
  const priorWrites = writes;
  await reviseInstallmentPlan({ ...combinedRequest, body: { ...combinedRequest.body, unpaidSchedule: [{ amount: 1, dueDate: '2027-01-01' }] } }, wrongTotal);
  assert.equal(wrongTotal.code, 400);
  assert.equal(writes, priorWrites);
  const combined = response();
  await reviseInstallmentPlan(combinedRequest, combined);
  assert.equal(combined.code, 200);
  assert.equal(sale.downPayment, 25);
  assert.equal(plan.downPayment, 25);
  assert.equal(sale.totalWithMarkup, 165);
  assert.equal(plan.balanceDiscount, 5);
  assert.equal(plan.remainingBalance, 105);
  assert.equal(sale.book, newId);
  assert.deepEqual(schedule.filter((row) => !row.paidAmount).map((row) => row.amount), [30, 35, 40]);
  assert.equal(schedule.filter((row) => !row.paidAmount)[0].dueDate.toISOString().slice(0, 10), '2027-02-15');
  assert.equal(plan.revisions.at(-1).downPayment, 20);
});
