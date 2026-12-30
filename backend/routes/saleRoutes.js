const express = require('express');

const router = express.Router();

const {
  checkInvoiceNumberAvailability,
  getSales,
  getSaleById,
  receiveCashSalePayment,
  updateCashSaleBalance,
  updateSaleBook,
  bulkUpdateSalesBook,
  createSale,
  updateSale,
  deleteSale
} = require('../controllers/saleController');

const { protect } = require('../middleware/authMiddleware');

router.route('/')
  .get(protect, getSales)
  .post(protect, createSale);

router.get('/invoice-number-availability', protect, checkInvoiceNumberAvailability);
router.put('/bulk-book', protect, bulkUpdateSalesBook);
router.put('/:id/book', protect, updateSaleBook);
router.post('/:id/cash-payments', protect, receiveCashSalePayment);
router.put('/:id/cash-balance', protect, updateCashSaleBalance);

router.route('/:id')
  .get(protect, getSaleById)
  .put(protect, updateSale)
  .delete(protect, deleteSale);

module.exports = router;
