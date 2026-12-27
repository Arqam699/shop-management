const InstallmentPlan = require('../models/InstallmentPlan');

// Sale.paymentStatus is not updated by every installment payment path.
// Use the plan's completion state for book-wise audit eligibility.
const getBookAuditFilter = async (shopId) => {
  const completedSaleIds = await InstallmentPlan.distinct('sale', {
    shopId,
    status: 'Completed',
    remainingBalance: { $lte: 0.005 },
  });
  return {
    $or: [
      { paymentType: 'Cash', paymentStatus: 'Paid', remainingBalance: { $lte: 0.005 } },
      { paymentType: 'Installment', _id: { $in: completedSaleIds } },
    ],
  };
};

module.exports = { getBookAuditFilter };
