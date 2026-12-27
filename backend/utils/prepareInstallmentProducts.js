const mongoose = require('mongoose');
const Product = require('../models/Product');
const Return = require('../models/Return');
const round = (value) => Math.round((Number(value) + Number.EPSILON) * 100) / 100;

module.exports = async function prepareInstallmentProducts(sale, requestedItems, shopId) {
  const fail = (message) => { throw Object.assign(new Error(message), { statusCode: 400 }); };
  if (!Array.isArray(requestedItems) || !requestedItems.length) fail('Add at least one product.');
  const items = requestedItems.map((item) => ({
    product: String(item.product || ''), quantity: Number(item.quantity),
    unitPrice: round(item.unitPrice), discount: round(item.discount || 0),
    purchasePriceAtSale: round(item.purchasePriceAtSale),
  }));
  if (items.some((item) => !mongoose.Types.ObjectId.isValid(item.product) ||
    !Number.isInteger(item.quantity) || item.quantity < 1 ||
    !Number.isFinite(item.unitPrice) || item.unitPrice < 0 ||
    !Number.isFinite(item.purchasePriceAtSale) || item.purchasePriceAtSale < 0 ||
    !Number.isFinite(item.discount) || item.discount < 0 || item.discount > round(item.quantity * item.unitPrice))) {
    fail('Check each product, quantity, price, and discount.');
  }
  const oldItems = sale.items?.length ? sale.items : [{ product: sale.product, quantity: sale.quantity,
    unitPrice: sale.unitPrice, discount: sale.discount, purchasePriceAtSale: sale.purchasePriceAtSale }];
  const unchanged = oldItems.length === items.length && oldItems.every((old, index) => {
    const item = items[index];
    return String(old.product?._id || old.product) === item.product && Number(old.quantity) === item.quantity &&
      Number(old.unitPrice) === item.unitPrice && Number(old.discount || 0) === item.discount &&
      Number(old.purchasePriceAtSale || 0) === item.purchasePriceAtSale;
  });
  if (unchanged) return null;
  if (await Return.exists({ shopId, sale: sale._id })) {
    fail('This invoice has product returns. Resolve its returns before changing products.');
  }
  const deltas = new Map();
  for (const item of oldItems) {
    const id = String(item.product?._id || item.product);
    deltas.set(id, (deltas.get(id) || 0) + Number(item.quantity));
  }
  for (const item of items) deltas.set(item.product, (deltas.get(item.product) || 0) - item.quantity);
  const products = await Product.find({ shopId, _id: { $in: [...deltas.keys()] } });
  const byId = new Map(products.map((product) => [String(product._id), product]));
  for (const [id, delta] of deltas) {
    const product = byId.get(id);
    if (!product) fail('An invoice product was not found in this shop.');
    if (Number(product.quantity) + delta < 0) fail(`Insufficient stock for ${product.name}.`);
  }
  const subtotal = round(items.reduce((sum, item) => sum + item.quantity * item.unitPrice, 0));
  const discount = round(items.reduce((sum, item) => sum + item.discount, 0));
  const quantity = items.reduce((sum, item) => sum + item.quantity, 0);
  return {
    fields: { items, product: items[0].product, quantity, unitPrice: subtotal / quantity,
      purchasePriceAtSale: items[0].purchasePriceAtSale, subtotal, discount, finalTotal: round(subtotal - discount) },
    stockChanges: [...deltas].filter(([, delta]) => delta !== 0).map(([id, delta]) => ({ product: byId.get(id), delta })),
  };
};
