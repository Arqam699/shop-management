const test = require('node:test');
const assert = require('node:assert/strict');
const Sale = require('../models/Sale');
const { updateCashSaleBalance } = require('../controllers/saleController');

test('cash balance edits synchronize invoice prices without changing receipts or cost', async (t) => {
  const original = Sale.findOne;
  t.after(() => { Sale.findOne = original; });
  const cases = [
    { quantity: 2, unitPrice: 100, discount: 0, items: [], remaining: 200 },
    { quantity: 3, unitPrice: 100, discount: 20, items: [
      { quantity: 2, unitPrice: 100, discount: 20, purchasePriceAtSale: 50 },
      { quantity: 1, unitPrice: 100, discount: 0, purchasePriceAtSale: 60 },
    ], remaining: 123.45 },
    { quantity: 3, unitPrice: 0, discount: 0, items: [
      { quantity: 3, unitPrice: 0, discount: 0, purchasePriceAtSale: 0 },
    ], remaining: 0.01 },
    { quantity: 1, unitPrice: 100, discount: 0, items: [
      { quantity: 1, unitPrice: 100, discount: 0, purchasePriceAtSale: 50 },
    ], remaining: 0 },
  ];
  for (const fixture of cases) {
    const sale = { ...fixture, downPayment: 50, cashPayments: [{ amount: 50 }], async save() {} };
    const costs = sale.items.map((item) => item.purchasePriceAtSale);
    Sale.findOne = async (filter) => {
      assert.deepEqual(filter, { _id: 'invoice', shopId: 'shop', paymentType: 'Cash' });
      return sale;
    };
    const res = { status(code) { this.code = code; return this; }, json(body) { this.body = body; return this; } };
    await updateCashSaleBalance({ params: { id: 'invoice' }, shopId: 'shop', body: { remainingBalance: fixture.remaining } }, res);
    assert.equal(res.code, 200);
    assert.equal(sale.finalTotal, 50 + fixture.remaining);
    assert.equal(sale.remainingBalance, fixture.remaining);
    assert.equal(sale.paymentStatus, fixture.remaining === 0 ? 'Paid' : 'Unpaid');
    assert.ok(Math.abs(sale.quantity * sale.unitPrice - sale.subtotal) < 0.000001);
    if (sale.items.length) {
      const gross = sale.items.reduce((sum, item) => sum + item.quantity * item.unitPrice, 0);
      assert.ok(Math.abs(gross - sale.subtotal) < 0.000001);
      assert.deepEqual(sale.items.map((item) => item.purchasePriceAtSale), costs);
    }
    assert.deepEqual(sale.cashPayments, [{ amount: 50 }]);
    assert.equal(sale.downPayment, 50);
  }
});
