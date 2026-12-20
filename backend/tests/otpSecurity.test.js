const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const SuperAdmin = require('../models/SuperAdmin');
const { verifyDemoEmailOtp } = require('../controllers/demoController');
const { verifySuperAdminLoginOtp } = require('../controllers/superAdminController');

const secret = 'test-only-secret-with-at-least-32-bytes';
const originalSecret = process.env.JWT_SECRET;
const originalCollection = mongoose.connection.collection;

const response = () => ({
  statusCode: 200,
  status(code) { this.statusCode = code; return this; },
  json(body) { this.body = body; return this; },
  cookie() { return this; },
});

// Model the atomic MongoDB operations used to reserve and consume an OTP.
const collectionFor = (initial) => {
  let record = { _id: 'challenge', attempts: 0, expiresAt: new Date(Date.now() + 60000), ...initial };
  return {
    get attempts() { return record?.attempts; },
    async findOneAndUpdate(filter) {
      if (!record || record.attempts >= filter.attempts.$lt || record.expiresAt <= filter.expiresAt.$gt) return null;
      record.attempts += 1;
      return { ...record };
    },
    async deleteOne(filter) {
      if (!record || record._id !== filter._id || record.codeHash !== filter.codeHash) return { deletedCount: 0 };
      record = null;
      return { deletedCount: 1 };
    },
  };
};

test.after(() => {
  mongoose.connection.collection = originalCollection;
  if (originalSecret === undefined) delete process.env.JWT_SECRET;
  else process.env.JWT_SECRET = originalSecret;
});

test('demo OTP permits only five concurrent attempts', async () => {
  process.env.JWT_SECRET = secret;
  const email = 'shop@example.com';
  const codeHash = crypto.createHash('sha256').update(`${email}:123456:${secret}`).digest('hex');
  const collection = collectionFor({ email, codeHash });
  mongoose.connection.collection = () => collection;
  const responses = Array.from({ length: 12 }, response);
  await Promise.all(responses.map((res) => verifyDemoEmailOtp({ body: { email, otp: '000000' } }, res)));
  assert.equal(collection.attempts, 5);
  assert.ok(responses.every((res) => res.statusCode === 400));
  const res = response();
  await verifyDemoEmailOtp({ body: { email, otp: '123456' } }, res);
  assert.equal(res.statusCode, 400);
});

test('a demo OTP can issue only one token under concurrent verification', async () => {
  process.env.JWT_SECRET = secret;
  const email = 'shop@example.com';
  const codeHash = crypto.createHash('sha256').update(`${email}:123456:${secret}`).digest('hex');
  const collectionForInstance = collectionFor({ email, codeHash });
  mongoose.connection.collection = () => collectionForInstance;
  const responses = Array.from({ length: 5 }, response);
  await Promise.all(responses.map((res) => verifyDemoEmailOtp({ body: { email, otp: '123456' } }, res)));
  assert.equal(responses.filter((res) => res.statusCode === 200 && res.body.verificationToken).length, 1);
});

test('super admin OTP permits only five concurrent attempts', async () => {
  process.env.JWT_SECRET = secret;
  const id = '507f1f77bcf86cd799439011';
  const codeHash = crypto.createHash('sha256').update(`${id}:123456:${secret}`).digest('hex');
  const collection = collectionFor({ superAdminId: id, codeHash });
  mongoose.connection.collection = () => collection;
  const challengeToken = jwt.sign({ purpose: 'super-admin-2fa', userId: id }, secret);
  const responses = Array.from({ length: 12 }, response);
  await Promise.all(responses.map((res) => verifySuperAdminLoginOtp({ body: { challengeToken, otp: '000000' } }, res)));
  assert.equal(collection.attempts, 5);
  assert.ok(responses.every((res) => res.statusCode === 401));
});

test('a super admin OTP creates at most one session under concurrent verification', async (t) => {
  process.env.JWT_SECRET = secret;
  const id = '507f1f77bcf86cd799439011';
  const codeHash = crypto.createHash('sha256').update(`${id}:123456:${secret}`).digest('hex');
  const collection = collectionFor({ superAdminId: id, codeHash });
  mongoose.connection.collection = () => collection;
  const originalFindById = SuperAdmin.findById;
  t.after(() => { SuperAdmin.findById = originalFindById; });
  SuperAdmin.findById = async () => ({ _id: id, sessionVersion: 0 });
  const challengeToken = jwt.sign({ purpose: 'super-admin-2fa', userId: id, sessionVersion: 0 }, secret);
  const responses = Array.from({ length: 5 }, response);
  await Promise.all(responses.map((res) => verifySuperAdminLoginOtp({ body: { challengeToken, otp: '123456' } }, res)));
  assert.equal(responses.filter((res) => res.statusCode === 200 && res.body.success).length, 1);
});
