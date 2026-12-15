const mongoose = require('mongoose');
const Payment = require('../models/Payment');
const {
  getPaginationParams,
  paginatedResponse,
} = require('../utils/pagination');
const Installment = require('../models/Installment');
const InstallmentPlan = require('../models/InstallmentPlan');
const Sale = require('../models/Sale');
const Settings = require('../models/Settings');


// ============================================================
// DELETION MODE CHECK
// ============================================================
const checkDeletionMode = async (shopId) => {
  const settings = await Settings.findOne({
    shopId,
  });

  if (!settings || !settings.allowGlobalDeletion) {
    return {
      allowed: false,
      message:
        'Deletion Mode is disabled. Enable it from Settings first.',
    };
  }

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
// HELPER
// Calculate installment status
// ============================================================
const calculateInstallmentStatus = (installment) => {
  const paid = Number(installment.paidAmount || 0);
  const amount = Number(
    installment.originalAmount ||
    installment.amount ||
    0
  );

  const remaining = Math.max(0, amount - paid);

  installment.remainingAmount = remaining;

  if (remaining <= 0) {
    installment.status = 'Paid';

    if (!installment.paidDate) {
      installment.paidDate = new Date();
    }
  } else if (paid > 0) {
    installment.status = 'Partially Paid';
  } else {
    const now = new Date();
    const dueDate = new Date(installment.dueDate);

    if (dueDate < now) {
      installment.status = 'Overdue';
    } else {
      installment.status = 'Pending';
    }

    installment.paidDate = undefined;
  }

  return installment;
};

const roundMoney = (value) => Math.round((Number(value || 0) + Number.EPSILON) * 100) / 100;

const updatePayment = async (req, res) => {
  try {
    const payment = await Payment.findOne({ _id: req.params.id, shopId: req.shopId });
    if (!payment) return res.status(404).json({ success: false, message: 'Payment record not found.' });
    if (payment.cashSalePayment || !payment.installmentPlan) {
      return res.status(400).json({ success: false, message: 'Only installment plan payments can be edited here.' });
    }

    const amount = roundMoney(req.body.amount);
    const paymentDate = new Date(req.body.paymentDate);
    if (!Number.isFinite(amount) || amount <= 0) {
      return res.status(400).json({ success: false, message: 'Payment amount must be greater than zero.' });
    }
    if (!req.body.paymentDate || Number.isNaN(paymentDate.getTime()) || paymentDate > new Date()) {
      return res.status(400).json({ success: false, message: 'Payment date must be valid and cannot be in the future.' });
    }

    const plan = await InstallmentPlan.findOne({ _id: payment.installmentPlan, shopId: req.shopId });
    if (!plan) return res.status(404).json({ success: false, message: 'Installment plan not found.' });
    const revisionNumber = Number(plan.revisionNumber || 0);
    if (Number(payment.planRevision || 0) !== revisionNumber) {
      return res.status(400).json({ success: false, message: 'Payments from an earlier plan revision cannot be edited.' });
    }

    const installments = await Installment.find({
      shopId: req.shopId,
      installmentPlan: plan._id,
      revisionNumber,
      isArchived: { $ne: true },
    }).sort({ installmentNumber: 1 });
    if (!installments.length) return res.status(400).json({ success: false, message: 'No active installments were found for this plan.' });

    const allPayments = await Payment.find({
      shopId: req.shopId,
      installmentPlan: plan._id,
      isArchived: { $ne: true },
      $or: [
        { planRevision: revisionNumber },
        ...(revisionNumber === 0 ? [{ planRevision: { $exists: false } }] : []),
      ],
    });
    const targetPayment = allPayments.find((item) => String(item._id) === String(payment._id));
    if (!targetPayment) return res.status(404).json({ success: false, message: 'Active payment receipt was not found.' });
    targetPayment.amount = amount;
    targetPayment.paymentDate = paymentDate;

    const installmentsById = new Map(installments.map((item) => [String(item._id), item]));
    const baselineAllocations = new Map();
    const allocationRowsFor = (receipt) => Array.isArray(receipt.allocations) ? receipt.allocations : [];
    const getReferenceId = (value) => String(value?._id || value || '');

    for (const receipt of allPayments) {
      const rows = allocationRowsFor(receipt);
      if (rows.length) {
        rows.forEach((row) => {
          const key = getReferenceId(row.installment);
          baselineAllocations.set(key, roundMoney((baselineAllocations.get(key) || 0) + Number(row.amount || 0)));
        });
      } else if (!receipt.balanceReductionOnly && receipt.installment) {
        const key = getReferenceId(receipt.installment);
        const installment = installmentsById.get(key);
        if (installment) {
          const savedPayable = Number(receipt.planPayableAmountAtPayment || 0);
          const payable = savedPayable > 0
            ? savedPayable
            : Number(receipt.originalInstallmentAmount || installment.amount);
          const allocated = Math.min(Number(receipt.amount || 0), Math.max(0, payable));
          baselineAllocations.set(key, roundMoney((baselineAllocations.get(key) || 0) + allocated));
        }
      }
    }

    const runningPaid = new Map();
    for (const installment of installments) {
      const paidBeforeReceipts = roundMoney(Number(installment.paidAmount || 0) - Number(baselineAllocations.get(String(installment._id)) || 0));
      if (paidBeforeReceipts < -0.01) {
        return res.status(409).json({ success: false, message: 'This plan contains legacy payment allocations that cannot be safely recalculated.' });
      }
      runningPaid.set(String(installment._id), Math.min(Number(installment.amount || 0), Math.max(0, paidBeforeReceipts)));
    }

    const recordedReductions = roundMoney(allPayments.reduce((sum, receipt) => sum + Number(receipt.balanceReductionAmount || 0), 0));
    let runningReduction = roundMoney(Number(plan.balanceReduction || 0) - recordedReductions);
    if (runningReduction < -0.01) {
      return res.status(409).json({ success: false, message: 'This plan contains balance changes that cannot be safely recalculated.' });
    }
    runningReduction = Math.max(0, runningReduction);

    allPayments.sort((a, b) => new Date(a.paymentDate || a.createdAt) - new Date(b.paymentDate || b.createdAt) || new Date(a.createdAt || 0) - new Date(b.createdAt || 0));
    const paymentSnapshots = new Map();
    for (const receipt of allPayments) {
      const totalScheduleRemaining = roundMoney(installments.reduce((sum, item) => sum + Number(item.amount || 0) - Number(runningPaid.get(String(item._id)) || 0), 0));
      const planBalanceBefore = Math.max(0, roundMoney(totalScheduleRemaining - runningReduction));
      const receiptAmount = roundMoney(receipt.amount);
      if (receiptAmount - planBalanceBefore > 0.01) {
        return res.status(400).json({
          success: false,
          message: `This edit would make a later receipt exceed the remaining plan balance (${planBalanceBefore.toLocaleString('en-PK')}). Adjust the later receipt first.`,
        });
      }

      let newAllocations = [];
      let amountLeft = receiptAmount;
      let reductionAmount = 0;
      let payableAtPayment = 0;
      if (receipt.balanceReductionOnly) {
        reductionAmount = Math.min(amountLeft, planBalanceBefore);
        amountLeft = roundMoney(amountLeft - reductionAmount);
      } else {
        const oldRows = allocationRowsFor(receipt);
        const targetReferences = oldRows.length
          ? oldRows.map((row) => ({ id: getReferenceId(row.installment), number: Number(row.installmentNumber || 0) }))
          : [{ id: getReferenceId(receipt.installment), number: Number(receipt.installment?.installmentNumber || receipt.installmentNumber || 0) }];
        const uniqueTargets = [...new Map(targetReferences.filter((target) => installmentsById.has(target.id)).map((target) => [target.id, target])).values()];
        if (!uniqueTargets.length) {
          return res.status(409).json({ success: false, message: 'A receipt is missing its installment reference and cannot be safely recalculated.' });
        }
        for (const target of uniqueTargets) {
          const installment = installmentsById.get(target.id);
          const previousRemaining = Math.max(0, roundMoney(Number(installment.amount || 0) - Number(runningPaid.get(target.id) || 0)));
          if (payableAtPayment === 0) payableAtPayment = Math.min(previousRemaining, planBalanceBefore);
          const allocationAmount = Math.min(amountLeft, previousRemaining, planBalanceBefore);
          if (allocationAmount <= 0) continue;
          const nextPaid = roundMoney(Number(runningPaid.get(target.id) || 0) + allocationAmount);
          runningPaid.set(target.id, nextPaid);
          newAllocations.push({
            installment: installment._id,
            installmentNumber: installment.installmentNumber,
            amount: allocationAmount,
            previousRemaining,
            remainingAfterPayment: Math.max(0, roundMoney(Number(installment.amount || 0) - nextPaid)),
          });
          amountLeft = roundMoney(amountLeft - allocationAmount);
          if (amountLeft <= 0) break;
        }
        reductionAmount = Math.min(amountLeft, planBalanceBefore - newAllocations.reduce((sum, row) => sum + Number(row.amount || 0), 0));
        amountLeft = roundMoney(amountLeft - reductionAmount);
      }
      if (amountLeft > 0.01) {
        return res.status(400).json({ success: false, message: 'The edited amount cannot be applied to this plan.' });
      }
      runningReduction = roundMoney(runningReduction + reductionAmount);
      const remainingAfterPayment = Math.max(0, roundMoney(
        installments.reduce((sum, item) => sum + Number(item.amount || 0) - Number(runningPaid.get(String(item._id)) || 0), 0) - runningReduction
      ));
      paymentSnapshots.set(String(receipt._id), {
        allocations: newAllocations,
        balanceReductionAmount: reductionAmount,
        planPayableAmountAtPayment: receipt.balanceReductionOnly ? 0 : payableAtPayment,
        planRemainingBalanceAfterPayment: remainingAfterPayment,
      });
      receipt.allocations = newAllocations;
      receipt.balanceReductionAmount = reductionAmount;
      receipt.carryForwardAmount = 0;
      receipt.planPayableAmountAtPayment = receipt.balanceReductionOnly ? 0 : payableAtPayment;
      receipt.planRemainingBalanceAfterPayment = remainingAfterPayment;
    }

    const scheduleRemaining = roundMoney(installments.reduce((sum, item) => sum + Number(item.amount || 0) - Number(runningPaid.get(String(item._id)) || 0), 0));
    const remainingBalance = Math.max(0, roundMoney(scheduleRemaining - runningReduction));
    const sale = await Sale.findOne({ _id: plan.sale, shopId: req.shopId });
    const initialPaymentDate = sale?.saleDate || plan.createdAt || new Date();
    const paidDates = new Map(installments.map((item) => [String(item._id), Number(runningPaid.get(String(item._id)) || 0) >= Number(item.amount || 0) - 0.005 && Number(item.amount || 0) > 0 ? new Date(initialPaymentDate) : undefined]));
    for (const receipt of allPayments) {
      const snapshots = paymentSnapshots.get(String(receipt._id));
      for (const allocation of snapshots?.allocations || []) {
        const key = String(allocation.installment);
        if (Number(runningPaid.get(key) || 0) >= Number(installmentsById.get(key)?.amount || 0) - 0.005) {
          paidDates.set(key, new Date(receipt.paymentDate || receipt.createdAt));
        }
      }
    }

    for (const installment of installments) {
      const paidAmount = roundMoney(runningPaid.get(String(installment._id)) || 0);
      let installmentRemaining = Math.max(0, roundMoney(Number(installment.amount || 0) - paidAmount));
      if (remainingBalance <= 0.005) installmentRemaining = 0;
      installment.paidAmount = paidAmount;
      installment.remainingAmount = installmentRemaining;
      installment.isSettledByPlanPayment = remainingBalance <= 0.005 && Number(installment.amount || 0) - paidAmount > 0.005;
      installment.status = installmentRemaining <= 0.005 ? 'Paid' : paidAmount > 0 ? (new Date(installment.dueDate) < new Date() ? 'Overdue' : 'Partially Paid') : (new Date(installment.dueDate) < new Date() ? 'Overdue' : 'Pending');
      installment.paidDate = installmentRemaining <= 0.005 ? (paidDates.get(String(installment._id)) || new Date(paymentDate)) : undefined;
    }

    const overdueExists = remainingBalance > 0.005 && installments.some((item) => Number(item.remainingAmount || 0) > 0.005 && new Date(item.dueDate) < new Date());
    plan.balanceReduction = runningReduction;
    plan.remainingBalance = remainingBalance;
    plan.status = remainingBalance <= 0.005 ? 'Completed' : overdueExists ? 'Overdue' : 'Active';

    await Promise.all([...allPayments.map((receipt) => receipt.save()), ...installments.map((item) => item.save())]);
    await plan.save();
    if (sale) {
      sale.remainingBalance = remainingBalance;
      sale.paymentStatus = remainingBalance <= 0.005 ? 'Paid' : 'Unpaid';
      await sale.save();
    }

    return res.status(200).json({ success: true, message: 'Payment updated successfully.', data: { payment: targetPayment, plan, installments, payments: allPayments } });
  } catch (error) {
    console.error('UPDATE PAYMENT ERROR:', error);
    return res.status(500).json({ success: false, message: 'Failed to update payment.', error: error.message });
  }
};


// ============================================================
// GET PAYMENTS
// @route GET /api/payments
// @access Private
// ============================================================
const getPayments = async (req, res) => {
  try {
    // --------------------------------------------------------
    // OPTIONAL PAGINATION (backward compatible)
    // ?page=1&limit=20 -> { data, pagination }
    // no params       -> plain array (unchanged)
    //
    // Populate is restricted to the fields the payments UI
    // actually reads (customer name/phone, sale/plan ids,
    // product names, installment numbers/amounts).
    // --------------------------------------------------------
    const pagination =
      getPaginationParams(req);

    const paymentsFilter = {
      shopId: req.shopId,
      isArchived: { $ne: true },
    };

    const requestedCustomer = String(req.query.customer || '').trim();
    if (requestedCustomer && mongoose.Types.ObjectId.isValid(requestedCustomer)) {
      paymentsFilter.customer = requestedCustomer;
    }

    let paymentsQuery = Payment.find(paymentsFilter)
      .populate(
        'customer',
        requestedCustomer
          ? 'fullName mobileNumber cnic customerId'
          : 'fullName mobileNumber cnic +liveImage +fingerprintImage +liveImageCapturedAt +fingerprintCapturedAt'
      )
      .populate({
        path: 'sale',
        select: 'saleId paymentType finalTotal items product',
        populate: [
          { path: 'product', select: 'name model brand' },
          { path: 'items.product', select: 'name model brand' },
        ],
      })
      .populate({
        path: 'installmentPlan',
        select:
          'planId revisionNumber lastRevisionChange lastRevisionChangedTerms balanceDiscount remainingBalance totalAmount downPayment ' +
          'treatDownPaymentAsFirstInstallment',
        populate: [
          {
            path: 'product',
            select: 'name',
          },
          {
            path: 'sale',
            select: 'saleId paymentType',
            populate: {
              path: 'product',
              select: 'name',
            },
          },
        ],
      })
      .populate(
        'installment',
        'installmentNumber amount originalAmount status dueDate'
      )
      .sort({
        paymentDate: 1,
        createdAt: 1,
      })
      .lean();

    let totalPayments = 0;

    if (pagination) {
      totalPayments =
        await Payment.countDocuments(paymentsFilter);

      paymentsQuery = paymentsQuery
        .skip(pagination.skip)
        .limit(pagination.limit);
    }

    const payments = await paymentsQuery;

    if (pagination) {
      return paginatedResponse(
        res,
        payments,
        totalPayments,
        pagination
      );
    }

    return res.status(200).json({
      success: true,
      // Detailed installment history is fetched only for the receipt opened
      // by the user via GET /payments/:id.
      data: payments,
    });
  } catch (error) {
    console.error('GET PAYMENTS ERROR:', error);

    return res.status(500).json({
      success: false,
      message: 'Failed to load payments history',
    });
  }
};


// ============================================================
// GET PAYMENT BY ID
// @route GET /api/payments/:id
// @access Private
// ============================================================
const getPaymentById = async (req, res) => {
  try {
    const payment = await Payment.findOne({
      _id: req.params.id,
      shopId: req.shopId,
    })
      .populate(
        'customer',
        '+liveImage +fingerprintImage +liveImageCapturedAt +fingerprintCapturedAt'
      )
      .populate({
        path: 'sale',
        populate: [
          { path: 'product' },
          { path: 'items.product' },
        ],
      })
      .populate({
        path: 'installmentPlan',
        populate: [
          {
            path: 'product',
          },
          {
            path: 'sale',
            populate: {
              path: 'product',
            },
          },
        ],
      })
      .populate('installment')
      .populate({
        path: 'allocations.installment',
      })
      .lean();

    if (!payment) {
      return res.status(404).json({
        success: false,
        message: 'Payment record not found',
      });
    }

    // ----------------------------------------------------------
    // Get complete installment history
    // ----------------------------------------------------------
    const installmentHistory = payment.installmentPlan
      ? await Installment.find({
          shopId: req.shopId,
          installmentPlan: payment.installmentPlan._id,
        }).sort({ installmentNumber: 1 }).lean()
      : [];

    return res.status(200).json({
      success: true,
      data: {
        ...payment,
        installmentHistory,
      },
    });
  } catch (error) {
    console.error('GET PAYMENT BY ID ERROR:', error);

    return res.status(500).json({
      success: false,
      message: 'Failed to fetch payment details',
    });
  }
};


// ============================================================
// DELETE PAYMENT
// @route DELETE /api/payments/:id
// @access Private
//
// IMPORTANT:
// Payment delete hone par installment balances bhi reverse honge.
// ============================================================
const deletePayment = async (req, res) => {
  try {
    // ----------------------------------------------------------
    // CHECK DELETION MODE
    // ----------------------------------------------------------
    const deletionCheck = await checkDeletionMode(
      req.shopId
    );

    if (!deletionCheck.allowed) {
      return res.status(403).json({
        success: false,
        message: deletionCheck.message,
      });
    }

    // ----------------------------------------------------------
    // FIND PAYMENT
    // ----------------------------------------------------------
    const payment = await Payment.findOne({
      _id: req.params.id,
      shopId: req.shopId,
    });

    if (!payment) {
      return res.status(404).json({
        success: false,
        message: 'Payment record not found',
      });
    }

    if (payment.cashSalePayment) {
      return res.status(400).json({
        success: false,
        message: 'Cash sale receipt history cannot be deleted from Payments.',
      });
    }

    const paymentPlanId = payment.installmentPlan?._id || payment.installmentPlan;
    const planForRevisionCheck = paymentPlanId
      ? await InstallmentPlan.findOne({ _id: paymentPlanId, shopId: req.shopId })
      : null;
    if (planForRevisionCheck && Number(payment.planRevision || 0) < Number(planForRevisionCheck.revisionNumber || 0)) {
      return res.status(400).json({
        success: false,
        message: 'This receipt belongs to an earlier plan revision and cannot be deleted. Preserve it for the audit trail.',
      });
    }

    // ----------------------------------------------------------
    // REVERSE PAYMENT ALLOCATIONS
    //
    // If payment was overpaid and distributed across multiple
    // installments, every allocation will be reversed.
    // ----------------------------------------------------------
    let allocations = [];

    if (
      Array.isArray(payment.allocations) &&
      payment.allocations.length > 0
    ) {
      allocations = payment.allocations;
    } else if (payment.installment && !payment.balanceReductionOnly) {
      // Backward compatibility with old payment records
      allocations = [
        {
          installment: payment.installment,
          amount: payment.amount,
        },
      ];
    }

    // ----------------------------------------------------------
    // Reverse each installment
    // ----------------------------------------------------------
    for (const allocation of allocations) {
      if (!allocation.installment) continue;

      const installment = await Installment.findOne({
        _id: allocation.installment,
        shopId: req.shopId,
      });

      if (!installment) continue;

      const amountToReverse = Number(
        allocation.amount || 0
      );

      installment.paidAmount = Math.max(
        0,
        Number(installment.paidAmount || 0) -
          amountToReverse
      );

      calculateInstallmentStatus(installment);

      await installment.save();
    }

    // ----------------------------------------------------------
    // Recalculate plan balance
    // ----------------------------------------------------------
    if (payment.installmentPlan) {
      const plan = await InstallmentPlan.findOne({
        _id: payment.installmentPlan,
        shopId: req.shopId,
      });

      if (plan) {
        const allInstallments = await Installment.find({
          shopId: req.shopId,
          installmentPlan: plan._id,
          revisionNumber: Number(plan.revisionNumber || 0),
          isArchived: { $ne: true },
        }).lean();

        const remainingInstallmentBalance =
          allInstallments.reduce(
            (sum, installment) =>
              sum +
              Math.max(
                0,
                Number(
                  installment.remainingAmount || 0
                )
              ),
            0
          );

        plan.balanceReduction = Math.max(
          0,
          Number(plan.balanceReduction || 0) - Number(payment.balanceReductionAmount || 0)
        );
        plan.remainingBalance = Math.max(
          0,
          remainingInstallmentBalance - Number(plan.balanceReduction || 0)
        );

        if (plan.remainingBalance <= 0) {
          plan.status = 'Completed';
        } else {
          const hasOverdue = allInstallments.some(
            (installment) =>
              installment.status === 'Overdue'
          );

          plan.status = hasOverdue
            ? 'Overdue'
            : 'Active';

          // Reopen any installments that were marked Paid only because the
          // plan had previously been fully settled by a balance reduction.
          for (const installment of allInstallments) {
            const installmentDoc = await Installment.findOne({
              _id: installment._id,
              shopId: req.shopId,
              revisionNumber: Number(plan.revisionNumber || 0),
              isArchived: { $ne: true },
            });
            if (!installmentDoc) continue;
            calculateInstallmentStatus(installmentDoc);
            await installmentDoc.save();
          }
        }

        await plan.save();

        const sale = await Sale.findOne({
          _id: payment.sale,
          shopId: req.shopId,
        });

        if (sale) {
          sale.remainingBalance = plan.remainingBalance;
          await sale.save();
        }
      }
    }

    // ----------------------------------------------------------
    // Finally delete payment
    // ----------------------------------------------------------
    await Payment.deleteOne({
      _id: payment._id,
      shopId: req.shopId,
    });

    return res.status(200).json({
      success: true,
      message:
        'Payment removed and installment balance restored successfully!',
    });
  } catch (error) {
    console.error('DELETE PAYMENT ERROR:', error);

    return res.status(500).json({
      success: false,
      message:
        'Failed to remove payment: ' +
        error.message,
    });
  }
};


// ============================================================
// EXPORTS
// ============================================================
module.exports = {
  getPayments,
  getPaymentById,
  deletePayment,
  updatePayment,
};
