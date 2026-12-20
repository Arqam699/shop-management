// Opt in with SHOP_TEST_MONGO_PORT=<port> pointing at a dedicated local test
// server. A random database name is used; application MONGO_URI is never read.
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const mongoose = require('mongoose');
const Shop = require('../models/Shop');
const Admin = require('../models/Admin');
const { loginAdmin, changeAdminPassword } = require('../controllers/authController');
const { protect, protectPasswordSetup } = require('../middleware/authMiddleware');
const { getNote, saveNote } = require('../controllers/noteController');
const MongoRateLimitStore = require('../utils/mongoRateLimitStore');

function response() {
  return {
    statusCode: 200,
    cookies: {},
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
    cookie(name, value) { this.cookies[name] = value; return this; },
  };
}

test('MongoDB integration: authentication, scoped notes, and atomic rate limit', {
  skip: !process.env.SHOP_TEST_MONGO_PORT && 'Set SHOP_TEST_MONGO_PORT for an isolated loopback MongoDB server',
}, async () => {
  const port = process.env.SHOP_TEST_MONGO_PORT;
  assert.match(port, /^\d{1,5}$/);
  assert.ok(Number(port) > 0 && Number(port) <= 65535);
  const database = `shop_security_test_${crypto.randomBytes(12).toString('hex')}`;
  const originalSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = 'test-only-secret-with-at-least-32-bytes';
  let connected = false;
  try {
    await mongoose.connect(`mongodb://127.0.0.1:${port}/${database}`, { serverSelectionTimeoutMS: 5000 });
    connected = true;
    const shop = await Shop.create({ shopName: 'Test Shop', ownerName: 'Test Owner', email: 'shop@example.invalid', mustChangePassword: true });
    const admin = await Admin.create({ email: 'admin@example.invalid', password: 'temporary-password', shopId: shop._id });
    assert.notEqual(admin.password, 'temporary-password');
    assert.equal(await admin.comparePassword('temporary-password'), true);

    const deviceId = 'integration_test_device';
    const login = response();
    await loginAdmin({ body: { email: admin.email, password: 'temporary-password' }, get: () => deviceId, ip: '127.0.0.1' }, login);
    assert.equal(login.statusCode, 200);
    assert.ok(login.cookies.token);
    const req = { cookies: { token: login.cookies.token }, get: () => deviceId };
    const denied = response();
    await protect(req, denied, () => assert.fail('temporary session must be restricted'));
    assert.equal(denied.body.code, 'PASSWORD_CHANGE_REQUIRED');

    const setupRes = response();
    let authenticated = false;
    await protectPasswordSetup(req, setupRes, () => { authenticated = true; });
    assert.equal(authenticated, true);
    req.body = { newPassword: 'replacement-password', confirmPassword: 'replacement-password' };
    const changed = response();
    await changeAdminPassword(req, changed);
    assert.equal(changed.statusCode, 200);
    assert.ok(changed.cookies.token);
    const persisted = await Admin.findById(admin._id);
    assert.equal(await persisted.comparePassword('replacement-password'), true);

    const authenticatedRequest = { cookies: { token: changed.cookies.token }, get: () => deviceId };
    let allowed = false;
    await protect(authenticatedRequest, response(), () => { allowed = true; });
    assert.equal(allowed, true);
    const otherShop = await Shop.create({ shopName: 'Other Shop', ownerName: 'Other Owner', email: 'other@example.invalid' });
    const saved = response();
    await saveNote({ shopId: shop._id, body: { content: 'private note' } }, saved);
    assert.equal(saved.statusCode, 200);
    const ownNote = response();
    await getNote({ shopId: shop._id }, ownNote);
    assert.equal(ownNote.body.data.content, 'private note');
    const otherNote = response();
    await getNote({ shopId: otherShop._id }, otherNote);
    assert.equal(otherNote.body.data, null);

    const store = new MongoRateLimitStore('integration_rate_limits');
    store.init({ windowMs: 60000 });
    const counts = await Promise.all(Array.from({ length: 10 }, () => store.increment('same-client')));
    assert.deepEqual(counts.map((item) => item.totalHits).sort((a, b) => a - b), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  } finally {
    if (connected) {
      await mongoose.connection.dropDatabase();
      await mongoose.disconnect();
    }
    if (originalSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = originalSecret;
  }
});
