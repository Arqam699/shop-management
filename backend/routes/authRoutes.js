const express = require('express');

const router = express.Router();
const { adminLoginLimiter, passwordChangeLimiter, demoSignupLimiter, demoOtpSendLimiter, demoOtpVerifyLimiter } = require('../middleware/rateLimiters');

const {
  loginAdmin,
  changeAdminPassword,
  logoutAdmin,
  getAdminProfile,
} = require('../controllers/authController');
const { createDemoShop, sendDemoEmailOtp, verifyDemoEmailOtp } = require('../controllers/demoController');

const {
  protectPasswordSetup,
} = require('../middleware/authMiddleware');

// ========================================================
// LOGIN
// ========================================================

router.post(
  '/login',
  adminLoginLimiter,
  loginAdmin
);

// Public, rate-limited signup for seven-day demo shops.
router.post('/demo/send-otp', demoOtpSendLimiter, sendDemoEmailOtp);
router.post('/demo/verify-otp', demoOtpVerifyLimiter, verifyDemoEmailOtp);
router.post(
  '/demo',
  demoSignupLimiter,
  createDemoShop
);

// ========================================================
// CHANGE PASSWORD
//
// Used when:
// 1. New shop admin logs in for first time
// 2. Super Admin resets admin password
// ========================================================

router.patch(
  '/change-password',
  protectPasswordSetup,
  passwordChangeLimiter,
  changeAdminPassword
);

// ========================================================
// LOGOUT
// ========================================================

router.post(
  '/logout',
  protectPasswordSetup,
  logoutAdmin
);

// ========================================================
// CURRENT ADMIN
// ========================================================

router.get(
  '/me',
  protectPasswordSetup,
  getAdminProfile
);

module.exports = router;
