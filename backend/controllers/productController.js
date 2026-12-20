
const Product = require('../models/Product');
const Counter = require('../models/Counter');
const {
  getPaginationParams,
  paginatedResponse,
} = require('../utils/pagination');
const StockMovement = require('../models/StockMovement');
const Settings = require('../models/Settings');
const {
  escapeRegex,
} = require('../utils/escapeRegex');


// ============================================================
// DELETION MODE CHECK
// SaaS: Check deletion mode for current shop only
// ============================================================
const checkDeletionMode = async (shopId) => {
  const settings = await Settings.findOne({
    shopId,
  });

  // Deletion Mode OFF
  if (!settings || !settings.allowGlobalDeletion) {
    return {
      allowed: false,
      message:
        'Deletion Mode is disabled. Enable it from Settings first.',
    };
  }

  // Deletion Mode expired
  if (
    settings.deletionModeExpiresAt &&
    new Date() > settings.deletionModeExpiresAt
  ) {
    settings.allowGlobalDeletion = false;
    settings.deletionModeExpiresAt = null;

    await settings.save();

    return {
      allowed: false,
      message:
        'Deletion Mode has expired. Enable it again from Settings.',
    };
  }

  return {
    allowed: true,
  };
};


// ============================================================
// GENERATE A PER-SHOP NUMERIC PRODUCT ID (stored in sku).
// New shops start at 1; existing shops continue after their highest ID.
// ============================================================
const generateSKU = async (shopId) => {
  const counterId = `product_${shopId}`;
  let counter = await Counter.findById(counterId).select('seq').lean();

  if (!counter) {
    const existingSkus = await Product.find({ shopId }).select('sku').lean();
    const maxExistingId = existingSkus.reduce((max, product) => {
      const match = String(product.sku || '').match(/(\d+)$/);
      const value = match ? Number(match[1]) : 0;
      return Number.isSafeInteger(value) ? Math.max(max, value) : max;
    }, 0);

    try {
      await Counter.findOneAndUpdate(
        { _id: counterId },
        { $setOnInsert: { seq: maxExistingId } },
        { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true }
      );
    } catch (error) {
      // Another request may initialize the same shop counter concurrently.
      if (error.code !== 11000) throw error;
    }
  } else if (counter.seq > 0 && !(await Product.exists({ shopId }))) {
    // If every product was deleted, don't let a leftover counter make the
    // next product start at an old number. Compare-and-set keeps concurrent
    // first product requests safe while resetting the empty shop to zero.
    await Counter.updateOne(
      { _id: counterId, seq: counter.seq },
      { $set: { seq: 0 } }
    );
  }

  const nextCounter = await Counter.findOneAndUpdate(
    { _id: counterId },
    { $inc: { seq: 1 } },
    { returnDocument: 'after', upsert: true, setDefaultsOnInsert: true }
  ).select('seq').lean();

  return String(nextCounter.seq);
};


// ============================================================
// GET ALL PRODUCTS
// @route   GET /api/products
// @access  Private
// ============================================================
const getProducts = async (req, res) => {
  try {
    const {
      search: rawSearch,
      category: rawCategory,
      status: rawStatus,
    } = req.query;

    // --------------------------------------------------------
    // INPUT SANITIZATION
    //
    // 1. search  -> escaped so it cannot be used as a ReDoS regex.
    // 2. category/status -> forced to plain strings so a client
    //    cannot inject Mongo operators (e.g. ?category[$ne]=1).
    // --------------------------------------------------------
    const search = escapeRegex(rawSearch);

    const category =
      typeof rawCategory === 'string'
        ? rawCategory.trim()
        : '';

    const status =
      typeof rawStatus === 'string'
        ? rawStatus.trim()
        : '';

    // --------------------------------------------------------
    // IMPORTANT SaaS SECURITY:
    // Always start query with current shopId.
    // --------------------------------------------------------
    const query = {
      shopId: req.shopId,
    };

    if (category) {
      query.category = category;
    }

    if (status) {
      query.status = status;
    }

    if (search) {
      query.$or = [
        {
          name: {
            $regex: search,
            $options: 'i',
          },
        },
        {
          brand: {
            $regex: search,
            $options: 'i',
          },
        },
        {
          model: {
            $regex: search,
            $options: 'i',
          },
        },
        {
          sku: {
            $regex: search,
            $options: 'i',
          },
        },
      ];
    }

    // --------------------------------------------------------
    // OPTIONAL PAGINATION (backward compatible)
    // ?page=1&limit=20 -> { data, pagination }
    // no params       -> plain array (unchanged)
    // --------------------------------------------------------
    const pagination =
      getPaginationParams(req);

    let productsQuery =
      Product.find(query)
        .select('name category brand model sku serialNumber imei chassisNumber engineNumber purchasePrice salePrice quantity minStockLevel supplier warrantyPeriod purchaseDate status createdAt')
        .sort({
          createdAt: 1,
        })
        .lean();

    let totalProducts = 0;

    if (pagination) {
      totalProducts =
        await Product.countDocuments(query);

      productsQuery = productsQuery
        .skip(pagination.skip)
        .limit(pagination.limit);
    }

    const products =
      await productsQuery;

    if (pagination) {
      return paginatedResponse(
        res,
        products,
        totalProducts,
        pagination
      );
    }

    return res.status(200).json({
      success: true,
      data: products,
    });

  } catch (error) {

    console.error(
      'Get Products Error:',
      error
    );

    return res.status(500).json({
      success: false,
      message:
        'Failed to load products',
    });
  }
};


// ============================================================
// GET SINGLE PRODUCT
// @route   GET /api/products/:id
// @access  Private
// ============================================================
const getProductById = async (req, res) => {
  try {

    // --------------------------------------------------------
    // IMPORTANT SaaS SECURITY:
    // Product must belong to current shop.
    // --------------------------------------------------------
    const product =
      await Product.findOne({
        _id: req.params.id,
        shopId: req.shopId,
      });

    if (!product) {
      return res.status(404).json({
        success: false,
        message:
          'Product not found',
      });
    }

    return res.status(200).json({
      success: true,
      data: product,
    });

  } catch (error) {

    console.error(
      'Get Product By ID Error:',
      error
    );

    return res.status(500).json({
      success: false,
      message:
        'Failed to fetch product details',
    });
  }
};


// ============================================================
// CREATE PRODUCT
// @route   POST /api/products
// @access  Private
// ============================================================
const createProduct = async (req, res) => {
  try {

    if (String(req.body.category || '').trim() === 'Motorbikes') {
      if (!String(req.body.chassisNumber || '').trim()) {
        return res.status(400).json({ success: false, message: 'Chassis Number is required for Motorbikes.' });
      }
      if (!String(req.body.engineNumber || '').trim()) {
        return res.status(400).json({ success: false, message: 'Engine Number is required for Motorbikes.' });
      }
    }

    const {
      purchasePrice,
      salePrice,
      quantity,
      minStockLevel,
    } = req.body;

    const pPrice =
      Number(purchasePrice);

    const sPrice =
      Number(salePrice);

    const qty =
      Number(quantity);

    const mStock =
      Number(minStockLevel);

    if (
      isNaN(pPrice) ||
      isNaN(sPrice) ||
      isNaN(qty)
    ) {
      return res.status(400).json({
        success: false,
        message:
          'Pricing and Quantity values must be valid numbers',
      });
    }

    // --------------------------------------------------------
    // Generate SKU from current shop only
    // --------------------------------------------------------
    const sku =
      await generateSKU(
        req.shopId
      );

    // --------------------------------------------------------
    // IMPORTANT SaaS SECURITY:
    // Never trust shopId coming from frontend.
    // Backend always assigns authenticated shopId.
    // --------------------------------------------------------
    const productData = {
      ...req.body,

      shopId:
        req.shopId,

      sku,

      purchasePrice:
        pPrice,

      salePrice:
        sPrice,

      quantity:
        qty,

      minStockLevel:
        isNaN(mStock)
          ? 5
          : mStock,
    };

    const product =
      new Product(
        productData
      );

    await product.save();


    // ========================================================
    // CREATE INITIAL STOCK MOVEMENT
    // ========================================================
    const initialMovement =
      new StockMovement({
        shopId:
          req.shopId,

        product:
          product._id,

        type:
          'Stock Added',

        quantity:
          qty,

        previousQuantity:
          0,

        newQuantity:
          qty,

        reason:
          'Initial setup purchase',

        reference:
          sku,
      });

    await initialMovement.save();


    return res.status(201).json({
      success: true,
      message:
        'Product added successfully',
      data:
        product,
    });

  } catch (error) {

    console.error(
      'Create Product Error:',
      error
    );

    return res.status(400).json({
      success: false,
      message:
        error.message ||
        'Failed to create product',
    });
  }
};


// ============================================================
// UPDATE PRODUCT
// @route   PUT /api/products/:id
// @access  Private
// ============================================================
const updateProduct = async (req, res) => {
  try {

    // --------------------------------------------------------
    // IMPORTANT SaaS SECURITY:
    // Find product by BOTH id and current shopId.
    // --------------------------------------------------------
    const product =
      await Product.findOne({
        _id:
          req.params.id,

        shopId:
          req.shopId,
      });

    if (!product) {
      return res.status(404).json({
        success: false,
        message:
          'Product not found',
      });
    }

    const updatedCategory = String(req.body.category ?? product.category).trim();
    const updatedChassisNumber = req.body.chassisNumber ?? product.chassisNumber;
    const updatedEngineNumber = req.body.engineNumber ?? product.engineNumber;
    if (updatedCategory === 'Motorbikes') {
      if (!String(updatedChassisNumber || '').trim()) {
        return res.status(400).json({ success: false, message: 'Chassis Number is required for Motorbikes.' });
      }
      if (!String(updatedEngineNumber || '').trim()) {
        return res.status(400).json({ success: false, message: 'Engine Number is required for Motorbikes.' });
      }
    }


    const previousQty =
      product.quantity;


    const newQty =
      req.body.quantity !== undefined
        ? Number(
            req.body.quantity
          )
        : previousQty;


    // --------------------------------------------------------
    // Convert numeric fields
    // --------------------------------------------------------
    if (
      req.body.purchasePrice !==
      undefined
    ) {
      req.body.purchasePrice =
        Number(
          req.body.purchasePrice
        );
    }


    if (
      req.body.salePrice !==
      undefined
    ) {
      req.body.salePrice =
        Number(
          req.body.salePrice
        );
    }


    if (
      req.body.quantity !==
      undefined
    ) {
      req.body.quantity =
        Number(
          req.body.quantity
        );
    }


    if (
      req.body.minStockLevel !==
      undefined
    ) {
      req.body.minStockLevel =
        Number(
          req.body.minStockLevel
        );
    }


    // --------------------------------------------------------
    // Update product fields
    // --------------------------------------------------------
    // --------------------------------------------------------
    // MASS-ASSIGNMENT PROTECTION
    // Never let the client overwrite protected/internal fields.
    // --------------------------------------------------------
    const updatePayload = {
      ...req.body,
    };

    [
      '_id',
      'id',
      'shopId',
      'productId',
      'createdAt',
      'updatedAt',
      '__proto__',
      'constructor',
      'prototype',
    ].forEach((field) => {
      delete updatePayload[field];
    });

    Object.assign(
      product,
      updatePayload
    );


    // --------------------------------------------------------
    // IMPORTANT SaaS SECURITY:
    // Never allow frontend to change ownership.
    // --------------------------------------------------------
    product.shopId =
      req.shopId;


    await product.save();


    // ========================================================
    // CREATE STOCK ADJUSTMENT MOVEMENT
    // ========================================================
    if (
      previousQty !==
      newQty
    ) {

      const adjustmentMovement =
        new StockMovement({
          shopId:
            req.shopId,

          product:
            product._id,

          type:
            'Adjustment',

          quantity:
            Math.abs(
              newQty -
              previousQty
            ),

          previousQuantity:
            previousQty,

          newQuantity:
            newQty,

          reason:
            req.body.adjustmentReason ||
            'Manual stock override',

          reference:
            product.sku,
        });

      await adjustmentMovement.save();
    }


    return res.status(200).json({
      success: true,
      message:
        'Product updated successfully',
      data:
        product,
    });

  } catch (error) {

    console.error(
      'Update Product Error:',
      error
    );

    return res.status(500).json({
      success: false,
      message:
        'Failed to update product',
    });
  }
};


// ============================================================
// DELETE PRODUCT
// @route   DELETE /api/products/:id
// @access  Private
// ============================================================
const deleteProduct = async (req, res) => {
  try {

    // --------------------------------------------------------
    // CHECK DELETION MODE
    // --------------------------------------------------------
    const deletionCheck =
      await checkDeletionMode(
        req.shopId
      );

    if (!deletionCheck.allowed) {
      return res.status(403).json({
        success: false,
        message:
          deletionCheck.message,
      });
    }


    // --------------------------------------------------------
    // DELETE PRODUCT
    // IMPORTANT SaaS SECURITY:
    // Only delete product belonging to current shop.
    // --------------------------------------------------------
    const product =
      await Product.findOneAndDelete({
        _id:
          req.params.id,

        shopId:
          req.shopId,
      });

    if (!product) {
      return res.status(404).json({
        success: false,
        message:
          'Product not found',
      });
    }


    // ========================================================
    // DELETE RELATED STOCK MOVEMENTS
    // Only current shop's movements
    // ========================================================
    await StockMovement.deleteMany({
      product:
        req.params.id,

      shopId:
        req.shopId,
    });


    return res.status(200).json({
      success: true,
      message:
        'Product removed from database',
    });

  } catch (error) {

    console.error(
      'Delete Product Error:',
      error
    );

    return res.status(500).json({
      success: false,
      message:
        'Failed to delete product',
    });
  }
};


// ============================================================
// GET STOCK MOVEMENTS
// @route   GET /api/products/:id/movements
// @access  Private
// ============================================================
const getStockMovements = async (req, res) => {
  try {

    // --------------------------------------------------------
    // FIRST VERIFY PRODUCT BELONGS TO CURRENT SHOP
    // --------------------------------------------------------
    const product =
      await Product.findOne({
        _id:
          req.params.id,

        shopId:
          req.shopId,
      });

    if (!product) {
      return res.status(404).json({
        success: false,
        message:
          'Product not found',
      });
    }


    // ========================================================
    // GET STOCK MOVEMENTS
    // Only current shop's movements
    // ========================================================
    const movements =
      await StockMovement.find({
        product:
          req.params.id,

        shopId:
          req.shopId,
      }).sort({
        createdAt: 1,
      });


    return res.status(200).json({
      success: true,
      data:
        movements,
    });

  } catch (error) {

    console.error(
      'Get Stock Movements Error:',
      error
    );

    return res.status(500).json({
      success: false,
      message:
        'Failed to load stock movements',
    });
  }
};


// ============================================================
// EXPORTS
// ============================================================
module.exports = {
  getProducts,
  getProductById,
  createProduct,
  updateProduct,
  deleteProduct,
  getStockMovements,
};
