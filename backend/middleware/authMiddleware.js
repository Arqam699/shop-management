const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const Admin = require('../models/Admin');
const Shop = require('../models/Shop');

// ========================================================
// CLEAR AUTH COOKIE
// ========================================================

const clearAuthCookie = (res) => {
  res.cookie('token', '', {
    httpOnly: true,

    secure:
      process.env.NODE_ENV === 'production',

    sameSite:
      process.env.NODE_ENV === 'production'
        ? 'none'
        : 'lax',

    expires: new Date(0),

    maxAge: 0,
  });
};

// ========================================================
// PROTECT
// ========================================================

const authenticate = (allowPasswordSetup = false) => async (req, res, next) => {
  const token = req.cookies?.token;

  // ======================================================
  // NO TOKEN
  // ======================================================

  if (!token) {
    return res.status(401).json({
      success: false,
      code: 'AUTH_REQUIRED',
      message:
        'Please log in to continue.',
    });
  }

  try {
    // ====================================================
    // VERIFY JWT
    // ====================================================

    const decoded = jwt.verify(
      token,
      process.env.JWT_SECRET,
      {
        algorithms: ['HS256'],
      }
    );

    // ====================================================
    // FIND ADMIN + SHOP IN PARALLEL
    //
    // The shop lookup starts immediately using the shopId
    // embedded in the JWT. After the admin resolves we confirm
    // which shopId wins (admin.shopId takes precedence, exactly
    // as before) and re-fetch only in the rare case they differ.
    // ====================================================

    const [
      fetchedAdmin,
      shopFromToken,
    ] = await Promise.all([
      Admin.findById(
        decoded.userId
      ).select('_id email shopId sessionVersion'),

      decoded.shopId
        ? Shop.findById(decoded.shopId).select(
            '_id authorizedDevices subscriptionStatus subscriptionExpiresAt suspensionReason authVersion mustChangePassword isDemoAccount subscriptionPlan monthlyCharge'
          )
        : Promise.resolve(null),
    ]);

    req.admin = fetchedAdmin;

    if (!req.admin) {
      clearAuthCookie(res);

      return res.status(401).json({
        success: false,
        code: 'ADMIN_NOT_FOUND',
        message:
          'Admin session expired or record deleted',
      });
    }

    // ====================================================
    // SHOP ID
    // ====================================================

    if (!req.admin.shopId) {
      clearAuthCookie(res);

      return res.status(403).json({
        success: false,
        code: 'SHOP_NOT_ASSIGNED',
        message: 'Shop is not assigned to this account',
      });
    }

    req.shopId = req.admin.shopId;

    if (
      !decoded.shopId ||
      String(req.shopId) !== String(decoded.shopId)
    ) {
      clearAuthCookie(res);

      return res.status(401).json({
        success: false,
        code: 'SESSION_REVOKED',
        message: 'Your session is no longer valid. Please log in again.',
      });
    }

    const tokenSessionVersion =
      Number(decoded.sessionVersion) || 0;
    const currentSessionVersion =
      Number(req.admin.sessionVersion) || 0;

    if (tokenSessionVersion !== currentSessionVersion) {
      clearAuthCookie(res);

      return res.status(401).json({
        success: false,
        code: 'SESSION_REVOKED',
        message: 'Your session has been revoked. Please log in again.',
      });
    }

    // ====================================================
    // FIND SHOP
    // ====================================================

    const shop = shopFromToken;

    if (!shop) {
      clearAuthCookie(res);

      return res.status(403).json({
        success: false,
        code: 'SHOP_NOT_FOUND',
        message:
          'Shop account was not found',
      });
    }

    // JWT sessions are bound to the device entry. Login again after this
    // security upgrade if the cookie predates device-bound session claims.
    const requestDeviceId = String(req.get('X-Device-Id') || '').trim();
    const authorizedDeviceId = decoded.deviceId || requestDeviceId;
    const authorizedDevice = Array.isArray(shop.authorizedDevices)
      ? shop.authorizedDevices.find((device) => device.deviceId === authorizedDeviceId)
      : null;
    const sessionIdHash = typeof decoded.sessionId === 'string'
      ? crypto.createHash('sha256').update(decoded.sessionId).digest('hex')
      : '';
    const storedSessionHash = String(authorizedDevice?.sessionIdHash || '');
    const hasValidSessionHash = /^[a-f0-9]{64}$/i.test(storedSessionHash) &&
      /^[a-f0-9]{64}$/i.test(sessionIdHash) &&
      crypto.timingSafeEqual(Buffer.from(storedSessionHash, 'hex'), Buffer.from(sessionIdHash, 'hex'));

    if (
      !decoded.sessionId ||
      !authorizedDevice ||
      !requestDeviceId ||
      requestDeviceId !== authorizedDeviceId ||
      !hasValidSessionHash
    ) {
      clearAuthCookie(res);
      return res.status(401).json({
        success: false,
        code: 'DEVICE_SESSION_REVOKED',
        message: 'Your device session has expired or been revoked. Please log in again.',
      });
    }

    // ====================================================
    // SUSPENDED
    //
    // IMPORTANT:
    // Check this BEFORE authVersion so frontend gets
    // exact suspension information.
    // ====================================================

    if (
      shop.subscriptionStatus ===
      'Suspended'
    ) {
      clearAuthCookie(res);

      return res.status(403).json({
        success: false,

        code: 'ACCOUNT_SUSPENDED',

        accountSuspended: true,

        message:
          'Your shop account has been suspended. Please contact the administrator.',

        suspensionReason:
          shop.suspensionReason ||
          'No suspension reason was provided.',
      });
    }

    // ====================================================
    // SUBSCRIPTION EXPIRED BY DATE
    // ====================================================

    if (
      shop.subscriptionExpiresAt &&
      new Date() >=
        new Date(
          shop.subscriptionExpiresAt
        )
    ) {
      if (
        shop.subscriptionStatus !==
        'Expired'
      ) {
        shop.subscriptionStatus =
          'Expired';

        await shop.save();
      }

      clearAuthCookie(res);

      return res.status(403).json({
        success: false,

        code:
          'SUBSCRIPTION_EXPIRED',

        message:
          'Your subscription has expired. Please contact the administrator to renew your access.',
      });
    }

    // ====================================================
    // ALREADY EXPIRED
    // ====================================================

    if (
      shop.subscriptionStatus ===
      'Expired'
    ) {
      clearAuthCookie(res);

      return res.status(403).json({
        success: false,

        code:
          'SUBSCRIPTION_EXPIRED',

        message:
          'Your subscription has expired. Please contact the administrator to renew your access.',
      });
    }

    // ====================================================
    // AUTH VERSION CHECK
    //
    // Old JWT = old version
    // Shop = new version
    //
    // Therefore old session is rejected.
    // ====================================================

    const tokenAuthVersion =
      Number(decoded.authVersion) || 0;

    const currentAuthVersion =
      Number(shop.authVersion) || 0;

    if (
      tokenAuthVersion !==
      currentAuthVersion
    ) {
      clearAuthCookie(res);

      return res.status(401).json({
        success: false,

        code: 'SESSION_REVOKED',

        message:
          'Your session has been revoked. Please log in again.',
      });
    }

    // A temporary password grants access only to the setup and session endpoints.
    if (shop.mustChangePassword && !allowPasswordSetup) {
      return res.status(403).json({
        success: false,
        code: 'PASSWORD_CHANGE_REQUIRED',
        message: 'Please change your temporary password before continuing.',
      });
    }

    // ====================================================
    // ATTACH SHOP
    // ====================================================

    req.shop = shop;

    next();
  } catch (error) {
    console.error(
      'Authentication Middleware Error:',
      error
    );

    clearAuthCookie(res);

    // ====================================================
    // TOKEN EXPIRED
    // ====================================================

    if (
      error.name ===
      'TokenExpiredError'
    ) {
      return res.status(401).json({
        success: false,

        code: 'TOKEN_EXPIRED',

        message:
          'Your session has expired. Please log in again.',
      });
    }

    // ====================================================
    // INVALID TOKEN
    // ====================================================

    return res.status(401).json({
      success: false,

      code: 'INVALID_TOKEN',

      message:
        'Not authorized, invalid token',
    });
  }
};

const protect = authenticate();
const protectPasswordSetup = authenticate(true);

module.exports = {
  protect,
  protectPasswordSetup,
};
