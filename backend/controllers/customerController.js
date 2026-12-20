const Customer = require('../models/Customer');
const Counter = require('../models/Counter');
const Installment = require('../models/Installment');
const InstallmentPlan = require('../models/InstallmentPlan');
const Payment = require('../models/Payment');
const Sale = require('../models/Sale');
const Return = require('../models/Return');
const Product = require('../models/Product');
const StockMovement = require('../models/StockMovement');
const {
  getPaginationParams,
  paginatedResponse,
} = require('../utils/pagination');
const {
  escapeRegex,
} = require('../utils/escapeRegex');

const BIOMETRIC_FIELDS = [
  'fingerprintFmd',
  'fingerprintImage',
  'fingerprintCapturedAt',
  'liveImage',
  'liveImageCapturedAt',
];

// Images are needed by customer and print views. Keep fingerprint templates
// private, but explicitly load the displayable image fields (schema select:false).
const CUSTOMER_MEDIA_SELECT = [
  '+fingerprintImage', '+liveImage', '+fingerprintCapturedAt', '+liveImageCapturedAt',
  '+guarantor1.fingerprintImage', '+guarantor1.liveImage',
  '+guarantor1.fingerprintCapturedAt', '+guarantor1.liveImageCapturedAt',
  '+guarantor2.fingerprintImage', '+guarantor2.liveImage',
  '+guarantor2.fingerprintCapturedAt', '+guarantor2.liveImageCapturedAt',
].join(' ');

const sanitizeCustomer = (customer) => {
  const result = customer?.toObject
    ? customer.toObject()
    : { ...customer };

  // Never expose biometric templates; image data is intentionally returned
  // for authorized customer, invoice, ledger, and payment-slip views.
  delete result.fingerprintFmd;

  ['guarantor1', 'guarantor2'].forEach((key) => {
    if (!result[key]) return;
    result[key] = { ...result[key] };
    delete result[key].fingerprintFmd;
  });

  return result;
};

const preserveStoredBiometrics = (payload) => {
  BIOMETRIC_FIELDS.forEach((field) => {
    if (payload[field] === '' || payload[field] === null) {
      delete payload[field];
    }
  });

  ['guarantor1', 'guarantor2'].forEach((key) => {
    if (!payload[key] || typeof payload[key] !== 'object') return;
    payload[key] = { ...payload[key] };
    BIOMETRIC_FIELDS.forEach((field) => {
      if (payload[key][field] === '' || payload[key][field] === null) {
        delete payload[key][field];
      }
    });
  });

  return payload;
};



// ==========================================
// CUSTOMER ID GENERATOR
// ==========================================

const generateCustomerID = async (shopId) => {
  try {
    const counterId = `customer_${shopId}`;
    const currentCounter = await Counter.findById(counterId)
      .select('seq')
      .lean();

    if (!currentCounter) {
      const existingCustomers = await Customer.find({ shopId })
        .select('customerId')
        .lean();
      const maxCustomerNumber = existingCustomers.reduce((max, customer) => {
        const number = parseInt(
          String(customer.customerId || '').replace(/[^0-9]/g, ''),
          10
        );
        return Number.isFinite(number) ? Math.max(max, number) : max;
      }, 0);

      await Counter.findOneAndUpdate(
        { _id: counterId },
        { $setOnInsert: { seq: maxCustomerNumber } },
        { upsert: true }
      );
    }

    const counter = await Counter.findOneAndUpdate(
      { _id: counterId },
      { $inc: { seq: 1 } },
      { returnDocument: 'after', upsert: true }
    );

    return String(counter.seq).padStart(2, '0');
  } catch (err) {
    console.error(
      'Generate customer ID error:',
      err
    );

    return '01';
  }
};


// =====================================================
// CUSTOMER PAYMENT SCORE
// =====================================================

const calculatePaymentScore = async ({
  customerId,
  shopId,
  installments = null,
  payments = null,
  plans = null,
}) => {
  const Installment = require('../models/Installment');
  const Payment = require('../models/Payment');
  const InstallmentPlan = require('../models/InstallmentPlan');

  try {
    // ===================================================
    // 1. GET CUSTOMER INSTALLMENT PLANS
    // ===================================================

    let customerPlans = plans;

    if (!customerPlans) {
      customerPlans = await InstallmentPlan.find({
        shopId,
        customer: customerId,
      })
        .sort({ createdAt: 1 })
        .lean();
    }

    const planIds = customerPlans.map(
      (plan) => plan._id
    );

    // ===================================================
    // 2. GET INSTALLMENTS
    // ===================================================

    let customerInstallments = installments;

    if (!customerInstallments) {
      if (planIds.length > 0) {
        customerInstallments = await Installment.find({
          shopId,
          $or: customerPlans.flatMap((plan) => [
            { installmentPlan: plan._id, revisionNumber: Number(plan.revisionNumber || 0), isArchived: { $ne: true } },
            ...(Number(plan.revisionNumber || 0) === 0 ? [{ installmentPlan: plan._id, revisionNumber: { $exists: false }, isArchived: { $ne: true } }] : []),
          ]),
        })
          .sort({
            dueDate: 1,
            installmentNumber: 1,
          })
          .lean();
      } else {
        customerInstallments = [];
      }
    }

    // ===================================================
    // 3. GET PAYMENTS
    // ===================================================

    let customerPayments = payments;

    if (!customerPayments) {
      customerPayments = await Payment.find({
        shopId,
        customer: customerId,
        isArchived: {
          $ne: true,
        },
      })
        .sort({
          paymentDate: 1,
          createdAt: 1,
        })
        .lean();
    }

    // ===================================================
    // NO INSTALLMENT HISTORY
    // ===================================================

    if (
      customerInstallments.length === 0 &&
      customerPayments.length === 0
    ) {
      return {
        score: null,
        rating: 'No History',
        color: 'gray',

        onTimePayments: 0,
        latePayments: 0,
        partialPayments: 0,
        overduePayments: 0,
        missedPayments: 0,

        averageDelayDays: 0,

        totalPaid: 0,

        outstanding: customerPlans.reduce(
          (sum, plan) =>
            sum +
            Number(
              plan.remainingBalance || 0
            ),
          0
        ),

        totalInstallments: 0,
      };
    }

    // ===================================================
    // DATE HELPERS
    // ===================================================

    const now = new Date();

    const startOfToday = new Date(now);
    startOfToday.setHours(0, 0, 0, 0);

    const endOfToday = new Date(now);
    endOfToday.setHours(23, 59, 59, 999);

    const getDateOnly = (date) => {
      if (!date) {
        return null;
      }

      const d = new Date(date);

      if (Number.isNaN(d.getTime())) {
        return null;
      }

      return d;
    };

    // ===================================================
    // 4. NORMALIZE INSTALLMENTS
    // ===================================================

    const normalizedInstallments =
      customerInstallments.map(
        (installment) => {
          const amount = Number(
            installment.amount ??
              installment.originalAmount ??
              0
          );

          const originalAmount = Number(
            installment.originalAmount ??
              installment.amount ??
              0
          );

          const paidAmount = Math.max(
            0,
            Number(
              installment.paidAmount || 0
            )
          );

          const remainingAmount =
            Math.max(
              0,
              Number(
                installment.remainingAmount ??
                  Math.max(
                    amount - paidAmount,
                    0
                  )
              )
            );

          return {
            ...installment,

            amount,
            originalAmount,
            paidAmount,
            remainingAmount,

            dueDate: getDateOnly(
              installment.dueDate
            ),

            paidDate: getDateOnly(
              installment.paidDate
            ),

            settledDate: getDateOnly(
              installment.settledDate
            ),
          };
        }
      );

    // ===================================================
    // 5. PAYMENT ALLOCATIONS
    //
    // Payment.allocations is the primary source for
    // multi-installment payments.
    // ===================================================

    const allocationMap = new Map();

    let totalPaidFromPayments = 0;

    for (const payment of customerPayments) {
      const paymentAmount = Math.max(
        0,
        Number(payment.amount || 0)
      );

      totalPaidFromPayments +=
        paymentAmount;

      const paymentDate = getDateOnly(
        payment.paymentDate
      );

      // -----------------------------------------------
      // NEW PAYMENT STRUCTURE
      // -----------------------------------------------

      if (
        Array.isArray(
          payment.allocations
        ) &&
        payment.allocations.length > 0
      ) {
        for (
          const allocation
          of payment.allocations
        ) {
          if (!allocation.installment) {
            continue;
          }

          const installmentId =
            String(
              allocation.installment
            );

          if (
            !allocationMap.has(
              installmentId
            )
          ) {
            allocationMap.set(
              installmentId,
              []
            );
          }

          allocationMap
            .get(installmentId)
            .push({
              amount: Math.max(
                0,
                Number(
                  allocation.amount || 0
                )
              ),

              paymentDate,

              paymentId:
                payment._id,
            });
        }
      }

      // -----------------------------------------------
      // OLD PAYMENT STRUCTURE
      //
      // Used only when allocations do not exist.
      // -----------------------------------------------

      else if (
        payment.installment &&
        !payment.balanceReductionOnly
      ) {
        const installmentId =
          String(
            payment.installment
          );

        if (
          !allocationMap.has(
            installmentId
          )
        ) {
          allocationMap.set(
            installmentId,
            []
          );
        }

        allocationMap
          .get(installmentId)
          .push({
            amount:
              paymentAmount,

            paymentDate,

            paymentId:
              payment._id,
          });
      }
    }

    // ===================================================
    // 6. SCORE COUNTERS
    // ===================================================

    let onTimePayments = 0;
    let latePayments = 0;
    let partialPayments = 0;
    let overduePayments = 0;
    let missedPayments = 0;

    let totalDelayDays = 0;
    let delayPaymentCount = 0;

    let totalPaidFromInstallments = 0;
    let totalOutstanding = 0;

    // ===================================================
    // 7. EVALUATE EVERY INSTALLMENT
    // ===================================================

    for (
      const installment
      of normalizedInstallments
    ) {
      const amount = Number(
        installment.amount || 0
      );

      const paidAmount = Number(
        installment.paidAmount || 0
      );

      const remainingAmount = Number(
        installment.remainingAmount || 0
      );

      totalPaidFromInstallments +=
        paidAmount;

      totalOutstanding +=
        remainingAmount;

      const dueDate =
        installment.dueDate;

      // -------------------------------------------------
      // FIND PAYMENT DATES FOR THIS INSTALLMENT
      // -------------------------------------------------

      const allocations =
        allocationMap.get(
          String(installment._id)
        ) || [];

      let latestPaymentDate = null;

      for (
        const allocation
        of allocations
      ) {
        if (
          allocation.paymentDate &&
          (
            !latestPaymentDate ||
            allocation.paymentDate >
              latestPaymentDate
          )
        ) {
          latestPaymentDate =
            allocation.paymentDate;
        }
      }

      // -------------------------------------------------
      // DIRECT PAID DATE
      // -------------------------------------------------

      const directPaidDate =
        installment.paidDate;

      if (
        directPaidDate &&
        (
          !latestPaymentDate ||
          directPaidDate >
            latestPaymentDate
        )
      ) {
        latestPaymentDate =
          directPaidDate;
      }

      // -------------------------------------------------
      // SETTLED INSTALLMENT
      // -------------------------------------------------

      const isSettled =
        installment.status ===
          'Settled' ||
        installment.isSettledByPlanPayment ===
          true;

      if (
        isSettled &&
        remainingAmount <= 0
      ) {
        if (
          dueDate &&
          latestPaymentDate
        ) {
          if (
            latestPaymentDate <=
            dueDate
          ) {
            onTimePayments++;
          } else {
            latePayments++;

            const delayMs =
              latestPaymentDate.getTime() -
              dueDate.getTime();

            const delayDays =
              Math.max(
                0,
                Math.ceil(
                  delayMs /
                    (1000 *
                      60 *
                      60 *
                      24)
                )
              );

            totalDelayDays +=
              delayDays;

            delayPaymentCount++;
          }
        }

        continue;
      }

      // -------------------------------------------------
      // FULLY PAID
      // -------------------------------------------------

      if (
        amount > 0 &&
        paidAmount >= amount &&
        remainingAmount <= 0
      ) {
        if (
          dueDate &&
          latestPaymentDate
        ) {
          if (
            latestPaymentDate <=
            dueDate
          ) {
            onTimePayments++;
          } else {
            latePayments++;

            const delayMs =
              latestPaymentDate.getTime() -
              dueDate.getTime();

            const delayDays =
              Math.max(
                0,
                Math.ceil(
                  delayMs /
                    (1000 *
                      60 *
                      60 *
                      24)
                )
              );

            totalDelayDays +=
              delayDays;

            delayPaymentCount++;
          }
        } else {
          // Full payment but no usable date.
          // Treat as on-time rather than risk
          // incorrectly marking it overdue.
          onTimePayments++;
        }

        continue;
      }

      // -------------------------------------------------
      // PARTIAL PAYMENT
      // -------------------------------------------------

      if (
        paidAmount > 0 &&
        paidAmount < amount
      ) {
        if (
          dueDate &&
          dueDate < startOfToday
        ) {
          partialPayments++;
          overduePayments++;
        }

        // A partial allocation to a future installment is an advance
        // payment, not negative payment behavior. Only count it once the
        // installment's due date has passed and a balance remains unpaid.
        continue;
      }

      // -------------------------------------------------
      // NO PAYMENT
      // -------------------------------------------------

      if (
        paidAmount <= 0 &&
        remainingAmount > 0
      ) {
        // Future installment:
        // NO PENALTY.
        if (
          !dueDate ||
          dueDate > endOfToday
        ) {
          continue;
        }

        // Due today:
        // Don't call it missed until the day
        // has actually passed.
        if (
          dueDate >= startOfToday &&
          dueDate <= endOfToday
        ) {
          continue;
        }

        // Past due with no payment.
        missedPayments++;
        overduePayments++;
      }
    }

    // ===================================================
    // 8. TOTAL PAID
    //
    // Installment.paidAmount is the authoritative
    // installment-level value.
    //
    // Payment.amount is used as fallback where needed.
    // ===================================================

    const totalPlanBalanceReductions = customerPlans.reduce(
      (sum, plan) => sum + Number(plan.balanceReduction || 0),
      0
    );

    let totalPaid =
      totalPaidFromInstallments + totalPlanBalanceReductions;

    if (
      totalPaid <= 0 &&
      totalPaidFromPayments > 0
    ) {
      totalPaid =
        totalPaidFromPayments;
    }

    // ===================================================
    // 9. OUTSTANDING
    //
    // Prefer actual installment balances.
    // If no installments exist, use plan balance.
    // ===================================================

    let outstanding = Math.max(
      0,
      totalOutstanding - totalPlanBalanceReductions
    );

    if (
      normalizedInstallments.length ===
      0
    ) {
      outstanding =
        customerPlans.reduce(
          (sum, plan) =>
            sum +
            Number(
              plan.remainingBalance ||
                0
            ),
          0
        );
    }

    // ===================================================
    // 10. AVERAGE DELAY
    // ===================================================

    const averageDelayDays =
      delayPaymentCount > 0
        ? Math.round(
            totalDelayDays /
              delayPaymentCount
          )
        : 0;

    // ===================================================
    // 11. DETERMINE WHETHER THERE IS REAL HISTORY
    // ===================================================

    const hasAnyPayment =
      totalPaid > 0 ||
      customerPayments.length > 0;

    const hasCompletedBehavior =
      onTimePayments > 0 ||
      latePayments > 0 ||
      partialPayments > 0 ||
      missedPayments > 0;

    // ---------------------------------------------------
    // New customer / all installments still future.
    // ---------------------------------------------------

    if (
      !hasAnyPayment &&
      !hasCompletedBehavior
    ) {
      return {
        score: null,
        rating: 'No Payment Yet',
        color: 'gray',

        onTimePayments,
        latePayments,
        partialPayments,
        overduePayments,
        missedPayments,

        averageDelayDays,

        totalPaid,
        outstanding,

        totalInstallments:
          normalizedInstallments.length,
      };
    }

    // ===================================================
    // 12. CALCULATE SCORE
    // ===================================================

    const totalInstallments =
      normalizedInstallments.length;

    const completedInstallments =
      onTimePayments +
      latePayments;

    // ---------------------------------------------------
    // Base score
    // ---------------------------------------------------

    let score = 100;

    // Late payment penalty
    score -= latePayments * 5;

    // Partial payment penalty
    score -= partialPayments * 7;

    // Missed payment penalty
    score -= missedPayments * 12;

    // Overdue additional penalty
    if (overduePayments > 0) {
      score -= Math.min(
        overduePayments * 2,
        15
      );
    }

    // Average delay penalty
    if (averageDelayDays > 0) {
      if (averageDelayDays >= 30) {
        score -= 15;
      } else if (
        averageDelayDays >= 15
      ) {
        score -= 10;
      } else if (
        averageDelayDays >= 7
      ) {
        score -= 5;
      } else if (
        averageDelayDays >= 3
      ) {
        score -= 2;
      }
    }

    // ---------------------------------------------------
    // Reward good payment history
    // ---------------------------------------------------

    if (
      onTimePayments > 0 &&
      latePayments === 0 &&
      partialPayments === 0 &&
      missedPayments === 0
    ) {
      score += 2;
    }

    // ---------------------------------------------------
    // If customer has no completed installments but
    // has a payment record, keep score reasonable.
    // ---------------------------------------------------

    if (
      completedInstallments === 0 &&
      partialPayments === 0 &&
      missedPayments === 0
    ) {
      score = Math.min(
        score,
        80
      );
    }

    // ---------------------------------------------------
    // Clamp score
    // ---------------------------------------------------

    score = Math.max(
      0,
      Math.min(
        100,
        Math.round(score)
      )
    );

    // ===================================================
    // 13. RATING
    // ===================================================

    let rating = 'High Risk';
    let color = 'red';

    if (score >= 90) {
      rating = 'Excellent';
      color = 'green';
    } else if (score >= 75) {
      rating = 'Good';
      color = 'blue';
    } else if (score >= 60) {
      rating = 'Average';
      color = 'yellow';
    } else if (score >= 40) {
      rating = 'Risky';
      color = 'orange';
    } else {
      rating = 'High Risk';
      color = 'red';
    }

    // ===================================================
    // FINAL RESULT
    // ===================================================

    return {
      score,
      rating,
      color,

      onTimePayments,
      latePayments,
      partialPayments,
      overduePayments,
      missedPayments,

      averageDelayDays,

      totalPaid,
      outstanding,

      totalInstallments,
    };
  } catch (error) {
    console.error(
      'PAYMENT SCORE ERROR:',
      error
    );

    return {
      score: null,
      rating: 'Unavailable',
      color: 'gray',

      onTimePayments: 0,
      latePayments: 0,
      partialPayments: 0,
      overduePayments: 0,
      missedPayments: 0,

      averageDelayDays: 0,

      totalPaid: 0,
      outstanding: 0,
      totalInstallments: 0,
    };
  }
};


// ==========================================
// GET ALL CUSTOMERS
// ==========================================

const getCustomers = async (req, res) => {
  try {
    const {
      search: rawSearch
    } = req.query;

    // Escape user input so it cannot be abused as a ReDoS regex.
    const search = escapeRegex(rawSearch);

    // ======================================
    // CURRENT SHOP
    // ======================================

    const query = {
      shopId: req.shopId
    };

    // ======================================
    // SEARCH
    // ======================================

    if (search) {
      query.$or = [
        {
          fullName: {
            $regex: search,
            $options: 'i'
          }
        },

        {
          customerId: {
            $regex: search,
            $options: 'i'
          }
        },

        {
          mobileNumber: {
            $regex: search,
            $options: 'i'
          }
        },

        {
          cnic: {
            $regex: search,
            $options: 'i'
          }
        }
      ];
    }

    // ======================================
    // GET CUSTOMERS
    // ======================================

    // ======================================
    // OPTIONAL PAGINATION (backward compatible)
    // ?page=1&limit=20 -> { data, pagination }
    // no params       -> plain array (unchanged)
    // ======================================

    const pagination =
      getPaginationParams(req);

    const customerListSelect = req.query.includeMedia === 'true'
      ? CUSTOMER_MEDIA_SELECT
      : 'customerId fullName fatherName occupation mobileNumber cnic city address workingAddress referredBy isDefaulter defaulterReason defaulterMarkedAt createdAt';

    let customersQuery =
      Customer
        .find(query)
        // The customer index needs contact/profile fields only. Loading
        // customer and guarantor images here made every list response large.
        .select(customerListSelect)
        .sort({
          createdAt: 1
        })
        .lean();

    let totalCustomers = 0;

    if (pagination) {
      totalCustomers =
        await Customer.countDocuments(query);

      customersQuery = customersQuery
        .skip(pagination.skip)
        .limit(pagination.limit);
    }

    const customers =
      await customersQuery;

    // ======================================
    // PAYMENT SCORES (BATCHED)
    // Avoid 3 separate database reads per customer. Fetch the related
    // records for this result set in batches, then calculate each score
    // from its in-memory group.
    // ======================================

    const customersWithScores = customers.map((customer) =>
      sanitizeCustomer(customer)
    );

    // Most customer selectors (such as the sale form) only need basic
    // contact details. Payment-score history is expensive, so load it only
    // for the customer register that displays score badges.
    if (req.query.includeScores === 'true' && customers.length > 0) {
    const customerIds = customers.map((customer) => customer._id);
    const [customerPlans, customerPayments] = customerIds.length
      ? await Promise.all([
          InstallmentPlan.find({
            shopId: req.shopId,
            customer: { $in: customerIds },
          })
            .select('_id customer remainingBalance revisionNumber')
            .sort({ createdAt: 1 })
            .lean(),
          Payment.find({
            shopId: req.shopId,
            customer: { $in: customerIds },
            isArchived: { $ne: true },
          })
            .select('customer amount paymentDate allocations installment')
            .sort({ paymentDate: 1, createdAt: 1 })
            .lean(),
        ])
      : [[], []];

    const plansByCustomer = new Map();
    const customerIdByPlan = new Map();
    customerPlans.forEach((plan) => {
      const customerKey = String(plan.customer);
      const customerPlansList = plansByCustomer.get(customerKey) || [];
      customerPlansList.push(plan);
      plansByCustomer.set(customerKey, customerPlansList);
      customerIdByPlan.set(String(plan._id), customerKey);
    });

    const installments = customerPlans.length
      ? await Installment.find({
          shopId: req.shopId,
          $or: customerPlans.flatMap((plan) => [
            { installmentPlan: plan._id, revisionNumber: Number(plan.revisionNumber || 0), isArchived: { $ne: true } },
            ...(Number(plan.revisionNumber || 0) === 0 ? [{ installmentPlan: plan._id, revisionNumber: { $exists: false }, isArchived: { $ne: true } }] : []),
          ]),
        })
          .select('installmentPlan installmentNumber amount originalAmount paidAmount remainingAmount dueDate status paidDate settledDate revisionNumber')
          .sort({ dueDate: 1, installmentNumber: 1 })
          .lean()
      : [];

    const installmentsByCustomer = new Map();
    installments.forEach((installment) => {
      const customerKey = customerIdByPlan.get(String(installment.installmentPlan));
      if (!customerKey) return;
      const customerInstallments = installmentsByCustomer.get(customerKey) || [];
      customerInstallments.push(installment);
      installmentsByCustomer.set(customerKey, customerInstallments);
    });

    const paymentsByCustomer = new Map();
    customerPayments.forEach((payment) => {
      const customerKey = String(payment.customer);
      const customerPaymentsList = paymentsByCustomer.get(customerKey) || [];
      customerPaymentsList.push(payment);
      paymentsByCustomer.set(customerKey, customerPaymentsList);
    });

    const scoredCustomers = await Promise.all(
      customers.map(async (customer) => {
        const customerKey = String(customer._id);
        const paymentScore = await calculatePaymentScore({
          customerId: customer._id,
          shopId: req.shopId,
          plans: plansByCustomer.get(customerKey) || [],
          installments: installmentsByCustomer.get(customerKey) || [],
          payments: paymentsByCustomer.get(customerKey) || [],
        });

        return {
          ...sanitizeCustomer(customer),
          paymentScore,
        };
      })
    );

    scoredCustomers.forEach((customer, index) => {
      customersWithScores[index].paymentScore = customer.paymentScore;
    });
    }

    // ======================================
    // RESPONSE
    // ======================================

    if (pagination) {
      return paginatedResponse(
        res,
        customersWithScores,
        totalCustomers,
        pagination
      );
    }

    return res.status(200).json({
      success: true,
      data: customersWithScores
    });

  } catch (error) {
    console.error(
      'Get customers error:',
      error
    );

    return res.status(500).json({
      success: false,

      message:
        'Failed to fetch customers list',

      error:
        error.message
    });
  }
};


// ==========================================
// GET CUSTOMER BY ID
// ==========================================

const getCustomerById = async (
  req,
  res
) => {
  try {
    // ======================================
    // FIND CUSTOMER
    // ======================================

    const customer =
      await Customer.findOne({
        _id: req.params.id,
        shopId: req.shopId
      }).select(`${CUSTOMER_MEDIA_SELECT} +fingerprintFinger +guarantor1.fingerprintFinger +guarantor2.fingerprintFinger`);

    if (!customer) {
      return res.status(404).json({
        success: false,

        message:
          'Customer record not found'
      });
    }

    const Sale =
      require('../models/Sale');

    const InstallmentPlan =
      require('../models/InstallmentPlan');

    const Installment =
      require('../models/Installment');

    // ======================================
    // SALES + PLANS
    // ======================================

    const [
      sales,
      plans
    ] =
      await Promise.all([
        Sale.find({
          customer:
            customer._id,

          shopId:
            req.shopId
        })
          .populate('product')
          .sort({
            createdAt: 1
          })
          .lean(),

        InstallmentPlan.find({
          customer:
            customer._id,

          shopId:
            req.shopId
        })
          .populate('product')
          .sort({
            createdAt: 1
          })
          .lean()
      ]);

    // ======================================
    // TOTAL PURCHASED
    // ======================================

    const totalPurchased =
      sales.reduce(
        (sum, sale) =>
          sum +
          Number(
            sale.finalTotal || 0
          ),
        0
      );

    // ======================================
    // OUTSTANDING
    // ======================================

    const outstandingBalance =
      plans.reduce(
        (sum, plan) =>
          sum +
          Number(
            plan.remainingBalance ||
              0
          ),
        0
      );

    // ======================================
    // OVERDUE
    // ======================================

    const hasOverdue =
      plans.some(
        (plan) =>
          plan.status === 'Overdue'
      );

    // ======================================
    // PLAN IDS
    // ======================================

    const planIds =
      plans.map(
        (plan) =>
          plan._id
      );

    // ======================================
    // INSTALLMENT COUNTS
    // ======================================

    const installmentCounts =
      planIds.length === 0
        ? []
        : await Installment.aggregate([
            {
              $match: {
                shopId:
                  req.shopId,

                installmentPlan: {
                  $in: planIds
                }
              }
            },

            {
              $group: {
                _id:
                  '$installmentPlan',

                totalInstallmentsCount: {
                  $sum: 1
                },

                unpaidCount: {
                  $sum: {
                    $cond: [
                      {
                        $in: [
                          '$status',

                          [
                            'Paid',
                            'Settled'
                          ]
                        ]
                      },

                      0,

                      1
                    ]
                  }
                }
              }
            }
          ]);

    // ======================================
    // COUNT MAP
    // ======================================

    const countByPlan =
      new Map(
        installmentCounts.map(
          (item) => [
            item._id.toString(),
            item
          ]
        )
      );

    // ======================================
    // PLANS WITH COUNTS
    // ======================================

    const plansWithCount =
      plans.map(
        (plan) => {
          const counts =
            countByPlan.get(
              plan._id.toString()
            );

          return {
            ...plan,

            totalInstallmentsCount:
              counts?.totalInstallmentsCount ||
              0,

            unpaidCount:
              counts?.unpaidCount ||
              0
          };
        }
      );

    // ======================================
    // PAYMENT SCORE
    // ======================================

    const paymentScore =
      await calculatePaymentScore({
        customerId:
          customer._id,

        shopId:
          req.shopId,

        plans
      });

    // ======================================
    // RESPONSE
    // ======================================

    return res.status(200).json({
      success: true,

      data: {
        ...sanitizeCustomer(customer),

        sales,

        installmentPlans:
          plansWithCount,

        totalPurchased,

        outstandingBalance,

        hasOverdue,

        paymentScore
      }
    });

  } catch (error) {
    console.error(
      'Get customer by ID error:',
      error
    );

    return res.status(500).json({
      success: false,

      message:
        error.message
    });
  }
};


// ==========================================
// GET FINGERPRINT TEMPLATES
// ==========================================

const getFingerprintTemplates = async (
  req,
  res
) => {
  try {
    const customers =
      await Customer.find(
        {
          shopId:
            req.shopId,

          $or: [
            {
              fingerprintFmd: {
                $exists: true,

                $nin: [
                  null,
                  ''
                ]
              }
            },

            {
              'guarantor1.fingerprintFmd': {
                $exists: true,

                $nin: [
                  null,
                  ''
                ]
              }
            },

            {
              'guarantor2.fingerprintFmd': {
                $exists: true,

                $nin: [
                  null,
                  ''
                ]
              }
            }
          ]
        },

        {
          _id: 1,

          fingerprintFmd: 1,

          'guarantor1.fingerprintFmd': 1,

          'guarantor2.fingerprintFmd': 1
        }
      );

    // ======================================
    // TEMPLATE ARRAY
    // ======================================

    const templates = [];

    customers.forEach(
      (customer) => {
        // ====================================
        // CUSTOMER
        // ====================================

        if (
          customer.fingerprintFmd
        ) {
          templates.push({
            id:
              customer._id.toString(),

            type:
              'customer',

            fmd:
              customer.fingerprintFmd
          });
        }

        // ====================================
        // GUARANTOR 1
        // ====================================

        if (
          customer.guarantor1 &&
          customer.guarantor1.fingerprintFmd
        ) {
          templates.push({
            id:
              customer._id.toString(),

            type:
              'guarantor1',

            fmd:
              customer.guarantor1.fingerprintFmd
          });
        }

        // ====================================
        // GUARANTOR 2
        // ====================================

        if (
          customer.guarantor2 &&
          customer.guarantor2.fingerprintFmd
        ) {
          templates.push({
            id:
              customer._id.toString(),

            type:
              'guarantor2',

            fmd:
              customer.guarantor2.fingerprintFmd
          });
        }
      }
    );

    // ======================================
    // RESPONSE
    // ======================================

    return res.status(200).json({
      success: true,
      templates: templates.map(t => ({
        id: t.id,
        type: t.type,
        fmd: 'PROTECTED_DATA'
      }))
    });

  } catch (error) {
    console.error(
      'Get fingerprint templates error:',
      error
    );

    return res.status(500).json({
      success: false,

      message:
        'Failed to fetch fingerprint templates',

      error:
        error.message
    });
  }
};


// ==========================================
// CREATE CUSTOMER
// ==========================================

const createCustomer = async (
  req,
  res
) => {
  try {
    const cnic =
      typeof req.body?.cnic === 'string'
        ? req.body.cnic.trim()
        : '';

    if (!cnic) {
      return res.status(400).json({
        success: false,
        message: 'Please provide a valid CNIC number.',
      });
    }

    // Only the validated string is used in this MongoDB filter.
    const existingCnic =
      await Customer.findOne({
        cnic,
        shopId: req.shopId,
      });

    if (existingCnic) {
      return res.status(400).json({
        success: false,

        message:
          'A customer with this CNIC number is already registered'
      });
    }

    // ======================================
    // CUSTOMER ID
    // ======================================

    const customerId =
      await generateCustomerID(
        req.shopId
      );

    // ======================================
    // CREATE
    // ======================================

    const customer =
      new Customer({
        ...req.body,
        cnic,
        shopId:
          req.shopId,

        customerId
      });

    await customer.save();

    // ======================================
    // RESPONSE
    // ======================================

    return res.status(201).json({
      success: true,

      message:
        'Customer registered successfully',

      data:
        sanitizeCustomer(customer)
    });

  } catch (error) {
    console.error(
      'Create customer error:',
      error
    );

    return res.status(400).json({
      success: false,

      message:
        error.message ||
        'Registration failed'
    });
  }
};


// ==========================================
// UPDATE CUSTOMER
// ==========================================

const updateCustomer = async (
  req,
  res
) => {
  try {
    // ======================================
    // FIND CUSTOMER
    // ======================================

    const customer =
      await Customer.findOne({
        _id:
          req.params.id,

        shopId:
          req.shopId
      }).select(CUSTOMER_MEDIA_SELECT);

    if (!customer) {
      return res.status(404).json({
        success: false,

        message:
          'Customer not found'
      });
    }

    // ======================================
    // DUPLICATE CNIC
    // ======================================

    if (
      req.body.cnic &&
      req.body.cnic !==
        customer.cnic
    ) {
      const duplicateCnic =
        await Customer.findOne({
          cnic:
            req.body.cnic,

          shopId:
            req.shopId,

          _id: {
            $ne:
              customer._id
          }
        });

      if (duplicateCnic) {
        return res.status(400).json({
          success: false,

          message:
            'This CNIC is already assigned to another customer'
        });
      }
    }

    // ======================================
    // UPDATE
    // ======================================

    // ======================================
    // MASS-ASSIGNMENT PROTECTION
    // Never let the client overwrite protected/internal fields.
    // ======================================

    const updatePayload = preserveStoredBiometrics({
      ...req.body,
    });

    [
      '_id',
      'id',
      'shopId',
      'customerId',
      'createdAt',
      'updatedAt',
      '__proto__',
      'constructor',
      'prototype',
    ].forEach((field) => {
      delete updatePayload[field];
    });

    Object.assign(
      customer,
      updatePayload
    );

    // ======================================
    // PROTECT SHOP
    // ======================================

    customer.shopId =
      req.shopId;

    await customer.save();

    // ======================================
    // RESPONSE
    // ======================================

    return res.status(200).json({
      success: true,

      message:
        'Profile details updated',

      data:
        sanitizeCustomer(customer)
    });

  } catch (error) {
    console.error(
      'Update customer error:',
      error
    );

    return res.status(500).json({
      success: false,

      message:
        'Failed to update profile'
    });
  }
};


// ==========================================
// DELETE CUSTOMER
// ==========================================

const deleteCustomer = async (
  req,
  res
) => {
  try {
    const Settings =
      require('../models/Settings');

    // ======================================
    // SETTINGS
    // ======================================

    const settings =
      await Settings.findOne({
        shopId:
          req.shopId
      });

    // ======================================
    // DELETION MODE
    // ======================================

    if (
      !settings ||
      !settings.allowGlobalDeletion
    ) {
      return res.status(403).json({
        success: false,

        message:
          'Deletion Mode is disabled. Enable it from Settings first.'
      });
    }

    // ======================================
    // EXPIRATION
    // ======================================

    if (
      settings.deletionModeExpiresAt &&
      new Date() >
        settings.deletionModeExpiresAt
    ) {
      settings.allowGlobalDeletion =
        false;

      settings.deletionModeExpiresAt =
        null;

      await settings.save();

      return res.status(403).json({
        success: false,

        message:
          'Deletion Mode has expired. Enable it again from Settings.'
      });
    }

    const customer = await Customer.findOne({
      _id: req.params.id,
      shopId: req.shopId,
    });

    if (!customer) {
      return res.status(404).json({
        success: false,

        message:
          'Customer not found'
      });
    }

    // Remove the complete customer transaction history in this shop.
    const sales = await Sale.find({
      shopId: req.shopId,
      customer: customer._id,
    })
      .select('_id saleId product items quantity')
      .lean();
    const saleIds = sales.map((sale) => sale._id);
    const plans = await InstallmentPlan.find({
      shopId: req.shopId,
      $or: [
        { customer: customer._id },
        ...(saleIds.length ? [{ sale: { $in: saleIds } }] : []),
      ],
    })
      .select('_id sale')
      .lean();
    const planIds = plans.map((plan) => plan._id);
    const returns = saleIds.length
      ? await Return.find({ shopId: req.shopId, sale: { $in: saleIds } })
          .select('sale product quantity')
          .lean()
      : [];

    const returnsBySaleAndProduct = new Map();
    returns.forEach((returnRow) => {
      const key = `${String(returnRow.sale)}:${String(returnRow.product)}`;
      returnsBySaleAndProduct.set(
        key,
        (returnsBySaleAndProduct.get(key) || 0) + Number(returnRow.quantity || 0)
      );
    });

    const stockRestores = new Map();
    sales.forEach((sale) => {
      const hasItemSnapshot = Array.isArray(sale.items) && sale.items.length > 0;
      const soldItems = hasItemSnapshot
        ? sale.items
        : [{ product: sale.product, quantity: sale.quantity }];

      const soldQuantityByProduct = new Map();
      soldItems.forEach((item) => {
        const productId = String(item.product?._id || item.product || '');
        if (!productId) return;
        soldQuantityByProduct.set(
          productId,
          (soldQuantityByProduct.get(productId) || 0) + Number(item.quantity || 0)
        );
      });

      soldQuantityByProduct.forEach((lineQuantity, productId) => {
        const returnedQuantity = hasItemSnapshot
          ? Number(returnsBySaleAndProduct.get(`${String(sale._id)}:${productId}`) || 0)
          : 0; // Legacy sale.quantity is already reduced when a return is processed.
        const quantityToRestore = Math.max(0, lineQuantity - returnedQuantity);
        if (quantityToRestore <= 0) return;
        const existing = stockRestores.get(productId) || { quantity: 0, saleIds: [] };
        existing.quantity += quantityToRestore;
        existing.saleIds.push(sale.saleId);
        stockRestores.set(productId, existing);
      });
    });

    const saleReferences = [...new Set(sales.map((sale) => sale.saleId).filter(Boolean))];
    if (saleReferences.length) {
      await StockMovement.deleteMany({
        shopId: req.shopId,
        reference: { $in: saleReferences },
      });
    }

    for (const [productId, restore] of stockRestores) {
      const product = await Product.findOne({ _id: productId, shopId: req.shopId });
      if (!product) continue;
      const previousQuantity = Number(product.quantity || 0);
      product.quantity = previousQuantity + restore.quantity;
      await product.save();

      const references = [...new Set(restore.saleIds.filter(Boolean))];
      await StockMovement.create({
        shopId: req.shopId,
        product: product._id,
        type: 'Return',
        quantity: restore.quantity,
        previousQuantity,
        newQuantity: product.quantity,
        reason: `Customer ${customer.customerId || customer._id} and related sales deleted`,
        reference: references.join(', '),
      });
    }

    if (saleIds.length || planIds.length) {
      await Payment.deleteMany({
        shopId: req.shopId,
        $or: [
          { customer: customer._id },
          ...(saleIds.length ? [{ sale: { $in: saleIds } }] : []),
          ...(planIds.length ? [{ installmentPlan: { $in: planIds } }] : []),
        ],
      });
    } else {
      await Payment.deleteMany({ shopId: req.shopId, customer: customer._id });
    }

    if (planIds.length) {
      await Installment.deleteMany({
        shopId: req.shopId,
        installmentPlan: { $in: planIds },
      });
      await InstallmentPlan.deleteMany({
        shopId: req.shopId,
        _id: { $in: planIds },
      });
    }

    await Return.deleteMany({ shopId: req.shopId, customer: customer._id });
    if (saleIds.length) {
      await Return.deleteMany({ shopId: req.shopId, sale: { $in: saleIds } });
      await Sale.deleteMany({ shopId: req.shopId, _id: { $in: saleIds } });
    }

    await Customer.deleteOne({ _id: customer._id, shopId: req.shopId });

    // ======================================
    // RESPONSE
    // ======================================

    return res.status(200).json({
      success: true,

      message: 'Customer and related sales deleted successfully',
      deletedSales: saleIds.length,
    });

  } catch (error) {
    console.error(
      'Delete customer error:',
      error
    );

    return res.status(500).json({
      success: false,

      message:
        'Deletion failed',

      error:
        error.message
    });
  }
};


// ==========================================
// EXPORTS
// ==========================================

module.exports = {
  getCustomers,
  getCustomerById,
  getFingerprintTemplates,
  createCustomer,
  updateCustomer,
  deleteCustomer
};
