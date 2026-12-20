const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const jwt = require('jsonwebtoken');
const Admin = require('../models/Admin');
const Shop = require('../models/Shop');
const { protect, protectPasswordSetup } = require('../middleware/authMiddleware');
const { changeAdminPassword } = require('../controllers/authController');

process.env.JWT_SECRET = 'test-secret-long-enough-for-unit-tests-only';

function response() {
  return { statusCode: 200, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; }, cookie() {} };
}

test('temporary-password sessions are restricted at the API and setup remains available', async (t) => {
  const originalAdminFind = Admin.findById;
  const originalShopFind = Shop.findById;
  t.after(() => { Admin.findById = originalAdminFind; Shop.findById = originalShopFind; });
  const sessionId = 'session-id';
  const admin = { _id: 'admin', shopId: 'shop', sessionVersion: 0 };
  const shop = { mustChangePassword: true, authVersion: 0, subscriptionStatus: 'Active', authorizedDevices: [{ deviceId: 'device', sessionIdHash: crypto.createHash('sha256').update(sessionId).digest('hex') }] };
  Admin.findById = () => ({ select: async () => admin });
  Shop.findById = () => ({ select: async () => shop });
  const token = jwt.sign({ userId: 'admin', shopId: 'shop', deviceId: 'device', sessionId }, process.env.JWT_SECRET);
  const req = () => ({ cookies: { token }, get: () => 'device' });
  let nextCalled = false;
  const denied = response();
  await protect(req(), denied, () => { nextCalled = true; });
  assert.equal(denied.statusCode, 403);
  assert.equal(denied.body.code, 'PASSWORD_CHANGE_REQUIRED');
  assert.equal(nextCalled, false);
  const allowed = response();
  await protectPasswordSetup(req(), allowed, () => { nextCalled = true; });
  assert.equal(nextCalled, true);
  shop.mustChangePassword = false;
  nextCalled = false;
  await protect(req(), response(), () => { nextCalled = true; });
  assert.equal(nextCalled, true);
});

test('authentication projections preserve device, session, suspension and expiry checks', async (t) => {
  const originalAdminFind = Admin.findById;
  const originalShopFind = Shop.findById;
  t.after(() => { Admin.findById = originalAdminFind; Shop.findById = originalShopFind; });
  const sessionId = 'session-id';
  const admin = { _id: 'admin', email: 'admin@example.com', shopId: 'shop', sessionVersion: 0 };
  const shop = {
    mustChangePassword: false, authVersion: 0, subscriptionStatus: 'Active',
    authorizedDevices: [{ deviceId: 'device', sessionIdHash: crypto.createHash('sha256').update(sessionId).digest('hex') }],
    async save() { this.saved = true; },
  };
  Admin.findById = () => ({ select: async (fields) => {
    for (const field of ['shopId', 'sessionVersion', 'email']) assert.ok(fields.split(' ').includes(field));
    return admin;
  } });
  Shop.findById = () => ({ select: async (fields) => {
    for (const field of ['authorizedDevices', 'subscriptionStatus', 'subscriptionExpiresAt', 'authVersion', 'mustChangePassword', 'isDemoAccount', 'subscriptionPlan', 'monthlyCharge']) {
      assert.ok(fields.split(' ').includes(field));
    }
    return shop;
  } });
  const token = jwt.sign({ userId: 'admin', shopId: 'shop', deviceId: 'device', sessionId }, process.env.JWT_SECRET);
  const req = () => ({ cookies: { token }, get: () => 'device' });
  const denied = async (code) => {
    const res = response();
    await protect(req(), res, () => assert.fail('expected access to be denied'));
    assert.equal(res.body.code, code);
  };

  shop.authorizedDevices[0].sessionIdHash = '0'.repeat(64);
  await denied('DEVICE_SESSION_REVOKED');
  shop.authorizedDevices[0].sessionIdHash = crypto.createHash('sha256').update(sessionId).digest('hex');
  admin.sessionVersion = 1;
  await denied('SESSION_REVOKED');
  admin.sessionVersion = 0;
  shop.authVersion = 1;
  await denied('SESSION_REVOKED');
  shop.authVersion = 0;
  shop.subscriptionStatus = 'Suspended';
  await denied('ACCOUNT_SUSPENDED');
  shop.subscriptionStatus = 'Active';
  shop.subscriptionExpiresAt = new Date(Date.now() - 1000);
  await denied('SUBSCRIPTION_EXPIRED');
  assert.equal(shop.subscriptionStatus, 'Expired');
  assert.equal(shop.saved, true);
});

test('normal password changes require the correct current password, while setup still works', async (t) => {
  const originalAdminFind = Admin.findById;
  const originalShopFind = Shop.findById;
  t.after(() => { Admin.findById = originalAdminFind; Shop.findById = originalShopFind; });
  const admin = { _id: 'admin', shopId: 'shop', sessionVersion: 0, comparePassword: async (password) => password === 'correct-password', save: async () => {} };
  const shop = { _id: 'shop', mustChangePassword: false, authVersion: 0, passwordChangeHistory: [], authorizedDevices: [{ deviceId: 'device' }], save: async () => {} };
  Admin.findById = async () => admin;
  Shop.findById = async () => shop;
  const req = (currentPassword) => ({ admin, shopId: 'shop', body: { currentPassword, newPassword: 'new-secure-password', confirmPassword: 'new-secure-password' }, get: () => 'device' });
  for (const password of [undefined, 'wrong-password']) {
    const denied = response();
    await changeAdminPassword(req(password), denied);
    assert.equal(denied.statusCode, 400);
    assert.equal(denied.body.code, 'CURRENT_PASSWORD_INVALID');
    assert.equal(admin.sessionVersion, 0);
  }
  const accepted = response();
  await changeAdminPassword(req('correct-password'), accepted);
  assert.equal(accepted.statusCode, 200);
  assert.equal(accepted.body.success, true);
  assert.equal(admin.sessionVersion, 1);
  shop.mustChangePassword = true;
  const setup = response();
  await changeAdminPassword(req(undefined), setup);
  assert.equal(setup.statusCode, 200);
  assert.equal(shop.mustChangePassword, false);
});
