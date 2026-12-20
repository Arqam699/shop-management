const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const Admin = require('../models/Admin');
const SuperAdmin = require('../models/SuperAdmin');
const Product = require('../models/Product');

test('model save hooks hash passwords and set stock status', async (t) => {
  // Exercise real Mongoose save middleware without contacting a database.
  for (const model of [Admin, SuperAdmin, Product]) {
    const original = model.collection.insertOne;
    model.collection.insertOne = async () => ({ acknowledged: true });
    t.after(() => { model.collection.insertOne = original; });
  }

  const password = 'temporary-password';
  const admin = new Admin({ email: 'admin@example.invalid', password });
  await admin.save();
  assert.notEqual(admin.password, password);
  assert.equal(await admin.comparePassword(password), true);

  const superAdmin = new SuperAdmin({ name: 'Test', email: 'super@example.invalid', password });
  await superAdmin.save();
  assert.notEqual(superAdmin.password, password);
  assert.equal(await superAdmin.comparePassword(password), true);

  const product = new Product({
    shopId: new mongoose.Types.ObjectId(), name: 'Test product', category: 'Other',
    brand: 'Test', model: 'Test', purchasePrice: 10, salePrice: 20, quantity: 0,
  });
  await product.save();
  assert.equal(product.status, 'Out of Stock');
});
