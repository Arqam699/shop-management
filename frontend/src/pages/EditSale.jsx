import DateInput from '../components/DateInput';
import SalePlanEditor from '../components/SalePlanEditor';
import SaleProductPicker from '../components/SaleProductPicker';
import SaleEditDialogs from '../components/SaleEditDialogs';
import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate, useParams, Link } from 'react-router-dom';
import api from '../utils/api';
import toast from 'react-hot-toast';
import { useSettings } from '../context/SettingsContext';
import {
  ArrowLeft,
  Calculator,
  AlertCircle,
  Save,
  Loader2,
  Package,
  User,
  CreditCard,
  Banknote,
  Sparkles,
  Receipt,
  Tag,
  ShieldCheck,
  CircleDollarSign,
  ArrowRight,
  Plus,
  Trash2,
} from 'lucide-react';

const EditSale = () => {
  const { id } = useParams();
  const { settings } = useSettings();
  const navigate = useNavigate();

  const [products, setProducts] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [customerSearch, setCustomerSearch] = useState('');
  const [invoiceAvailability, setInvoiceAvailability] = useState('');
  const [customerDetails, setCustomerDetails] = useState(null);
  const [loadingCustomerDetails, setLoadingCustomerDetails] = useState(false);
  const [cashItems, setCashItems] = useState([]);
  const [installmentPlan, setInstallmentPlan] = useState(null);
  const [originalSale, setOriginalSale] = useState(null);
  const [planRows, setPlanRows] = useState([]);
  const [payments, setPayments] = useState([]);
  const [books, setBooks] = useState([]);
  const [bookId, setBookId] = useState('');
  const [planDiscount, setPlanDiscount] = useState(0);
  const [initialAmount, setInitialAmount] = useState(0);
  const [unpaidSchedule, setUnpaidSchedule] = useState(null);
  const [reviewing, setReviewing] = useState(false);
  const [editingReceipt, setEditingReceipt] = useState(null);
  const [savingReceipt, setSavingReceipt] = useState(false);
  const [hasInstallmentPaymentHistory, setHasInstallmentPaymentHistory] = useState(false);
  const [originalSaleDateTime, setOriginalSaleDateTime] = useState('');
  const [formData, setFormData] = useState({
    invoiceNumber: '',
    customerName: '',
    customerId: '',
    customerRef: '',
    saleDate: '',
    product: '',
    quantity: 1,
    unitPrice: 0,
    purchasePriceAtSale: 0,
    discount: 0,
    paymentType: 'Cash',
    downPayment: 0,
    installmentDuration: 3,
    markupPercentage: 0,
    treatDownPaymentAsFirstInstallment: false,
  });

  const [fetching, setFetching] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // =====================================================
  // LOAD TRANSACTION DATA
  // =====================================================
  useEffect(() => {
    const loadData = async () => {
      try {
        setFetching(true);
        const [prodRes, customerRes, saleRes, booksRes] = await Promise.all([
          api.get('/api/products'),
          api.get('/customers'),
          api.get(`/api/sales/${id}`),
          api.get('/api/books'),
        ]);
        setBooks(booksRes.data?.data || []);

        if (prodRes.data && prodRes.data.success) {
          setProducts(prodRes.data.data);
        }
        const customerData = customerRes?.data?.customers || customerRes?.data?.data?.customers || customerRes?.data?.results || customerRes?.data?.data || customerRes?.data || [];
        setCustomers(Array.isArray(customerData) ? customerData : []);

        if (saleRes.data && saleRes.data.success) {
          const saleResponse = saleRes.data.data;
          const s = saleResponse.sale || saleResponse;
          setOriginalSale(s);
          setBookId(s.book?._id || s.book || '');
          setOriginalSaleDateTime(s.saleDate || s.createdAt || '');
          if (s.paymentType === 'Installment' && saleResponse.plan?._id) {
            let planData = {};
            try {
              const planResponse = await api.get(`/api/installments/${saleResponse.plan._id}`);
              planData = planResponse.data?.data || {};
            } catch {
              // Keep the sale edit usable with the plan snapshot from its invoice response.
            }
            const currentPlan = planData.plan || saleResponse.plan;
            setInstallmentPlan(currentPlan);
            const rows = planData.installments || saleResponse.installments || [];
            setPlanRows(rows);
            setPayments(planData.payments || []);
            setPlanDiscount(Number(currentPlan.balanceDiscount || 0));
            setInitialAmount(Number(currentPlan.initialInstallmentPaidAmount || 0));
            setHasInstallmentPaymentHistory(
              (Array.isArray(planData.payments) && planData.payments.length > 0) ||
              (Array.isArray(saleResponse.installments) && saleResponse.installments.some((item) => Number(item.paidAmount || 0) > 0)) ||
              Number(currentPlan.downPayment || 0) > 0 ||
              Number(currentPlan.totalPaid || 0) > 0
            );
          }
          const initialCashItems = Array.isArray(s.items) && s.items.length > 0
            ? s.items
            : [{
                product: s.product,
                quantity: s.quantity,
                unitPrice: s.unitPrice,
                discount: s.discount,
                purchasePriceAtSale: s.purchasePriceAtSale,
              }];
          setCashItems(initialCashItems.map((item) => ({
            product: item.product?._id || item.product || '',
            quantity: Number(item.quantity || 1),
            unitPrice: Number(item.unitPrice || 0),
            discount: Number(item.discount || 0),
            purchasePriceAtSale: Number(item.purchasePriceAtSale ?? item.product?.purchasePrice ?? 0),
          })));
          setFormData({
            invoiceNumber: s.saleId || '',
            customerName: s.customer?.fullName || '',
            customerId: s.customer?.customerId || '',
            customerRef: s.customer?._id || '',
            saleDate: s.saleDate
              ? new Date(new Date(s.saleDate).getTime() - new Date(s.saleDate).getTimezoneOffset() * 60000).toISOString().slice(0, 10)
              : '',
            product: s.product?._id || '',
            quantity: s.quantity,
            unitPrice: s.unitPrice,
            purchasePriceAtSale: Number(s.purchasePriceAtSale ?? s.product?.purchasePrice ?? 0),
            discount: s.discount,
            paymentType: s.paymentType,
            downPayment: s.downPayment,
            installmentDuration: s.selectedInstallmentDuration || s.installmentDuration || 3,
            markupPercentage: Number(s.markupPercentage || 0),
            treatDownPaymentAsFirstInstallment: Boolean(s.treatDownPaymentAsFirstInstallment),
          });
        }
      } catch (err) {
        setErrorMsg('Failed to load transaction details.');
      } finally {
        setFetching(false);
      }
    };
    loadData();
  }, [id]);

  useEffect(() => {
    let cancelled = false;
    setCustomerDetails(null);
    if (!formData.customerRef) { setLoadingCustomerDetails(false); return; }
    setLoadingCustomerDetails(true);
    api.get(`/customers/${formData.customerRef}`).then((response) => {
      if (!cancelled) setCustomerDetails(response.data?.data || null);
    }).catch(() => {
      if (!cancelled) toast.error('Could not load full customer details.');
    }).finally(() => { if (!cancelled) setLoadingCustomerDetails(false); });
    return () => { cancelled = true; };
  }, [formData.customerRef]);

  useEffect(() => {
    const invoiceNumber = formData.invoiceNumber.trim();
    if (!invoiceNumber) {
      setInvoiceAvailability('');
      return undefined;
    }
    setInvoiceAvailability('checking');
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const response = await api.get('/api/sales/invoice-number-availability', {
          params: { invoiceNumber, excludeSaleId: id },
        });
        if (!cancelled) setInvoiceAvailability(response.data?.available ? 'available' : 'taken');
      } catch {
        if (!cancelled) setInvoiceAvailability('error');
      }
    }, 350);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [formData.invoiceNumber, id]);

  // =====================================================
  // FORM HANDLERS
  // =====================================================
  const handleChange = (e) => {
    const { name, value } = e.target;
    if (name === 'saleDate') setUnpaidSchedule(null);
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleCustomerChange = (e) => {
    const customerRef = e.target.value;
    const selected = customers.find((customer) => String(customer._id) === customerRef);
    setFormData((prev) => ({
      ...prev,
      customerRef,
      customerName: selected?.fullName || '',
      customerId: selected?.customerId || '',
    }));
    setCustomerSearch('');
  };

  const selectedCustomer = (String(customerDetails?._id) === String(formData.customerRef) ? customerDetails : null)
    || customers.find((customer) => String(customer._id) === String(formData.customerRef));
  const normalizeCustomerSearch = (value) => String(value || '').toLowerCase().replace(/[\s-]+/g, '');
  const matchingCustomers = customerSearch.trim() ? customers.filter((customer) => [
    customer.customerId, customer.fullName, customer.fatherName, customer.mobileNumber,
    customer.alternateMobileNumber, customer.cnic, customer.address, customer.city,
  ].some((value) => normalizeCustomerSearch(value).includes(normalizeCustomerSearch(customerSearch)))) : [];

  const handleProductChange = (e) => {
    const prodId = e.target.value;
    const found = products.find((p) => p._id === prodId);
    setFormData((prev) => ({
      ...prev,
      product: prodId,
      unitPrice: found ? found.salePrice : 0,
      purchasePriceAtSale: found ? found.purchasePrice : 0,
      quantity: 1,
    }));
  };

  const getEditedSaleDateTime = useCallback(() => {
    if (!formData.saleDate) return null;
    const originalDate = originalSaleDateTime ? new Date(originalSaleDateTime) : null;
    const timePart = originalDate && !Number.isNaN(originalDate.getTime())
      ? `${String(originalDate.getHours()).padStart(2, '0')}:${String(originalDate.getMinutes()).padStart(2, '0')}:${String(originalDate.getSeconds()).padStart(2, '0')}`
      : '12:00:00';
    const editedDate = new Date(`${formData.saleDate}T${timePart}`);
    return Number.isNaN(editedDate.getTime()) ? null : editedDate.toISOString();
  }, [formData.saleDate, originalSaleDateTime]);

  const updateCashItem = (index, field, value) => {
    setCashItems((currentItems) => currentItems.map((item, itemIndex) =>
      itemIndex === index ? { ...item, [field]: value } : item
    ));
  };

  const selectCashItemProduct = (index, productId) => {
    const selectedProduct = products.find((product) => product._id === productId);
    setCashItems((currentItems) => currentItems.map((item, itemIndex) =>
      itemIndex === index
        ? {
            ...item,
            product: productId,
            unitPrice: selectedProduct?.salePrice || 0,
            purchasePriceAtSale: selectedProduct?.purchasePrice || 0,
          }
        : item
    ));
  };

  const cashSubtotal = cashItems.reduce(
    (sum, item) => sum + Number(item.quantity || 0) * Number(item.unitPrice || 0),
    0
  );
  const cashDiscount = cashItems.reduce(
    (sum, item) => sum + Number(item.discount || 0),
    0
  );
  const cashFinalTotal = Math.max(0, cashSubtotal - cashDiscount);
  const subtotal = cashSubtotal;
  const finalTotal = cashFinalTotal;
  const installmentMarkupBase = formData.treatDownPaymentAsFirstInstallment
    ? Math.max(0, finalTotal - Number(formData.downPayment || 0))
    : finalTotal;
  const installmentMarkup = Math.round(installmentMarkupBase * Number(formData.markupPercentage || 0)) / 100;
  const installmentFinancedBalance = formData.treatDownPaymentAsFirstInstallment
    ? installmentMarkupBase + installmentMarkup
    : Math.max(0, finalTotal + installmentMarkup - Number(formData.downPayment || 0));
  const installmentTotalPayable = Number(formData.downPayment || 0) + installmentFinancedBalance;
  const remaining =
    formData.paymentType === 'Installment'
      ? installmentFinancedBalance
      : 0;
  const existingPlanDiscount = Number(installmentPlan?.balanceDiscount || 0);
  const amountReceivedBeforeRevision = Math.max(
    0,
    Number(installmentPlan?.totalAmount || 0) -
      existingPlanDiscount -
      Number(installmentPlan?.remainingBalance || 0)
  );
  const netInstallmentTotal = Math.round(Math.max(
    0,
    installmentTotalPayable - Number(planDiscount || 0)
  ) * 100) / 100;

  const receivedAfterEdit = amountReceivedBeforeRevision
    + Number(formData.downPayment || 0) - Number(installmentPlan?.downPayment || 0)
    + Number(initialAmount || 0) - Number(installmentPlan?.initialInstallmentPaidAmount || 0);
  const revisedBalance = Math.round((netInstallmentTotal - receivedAfterEdit) * 100) / 100;
  const paymentEntriesByInstallment = new Map();
  payments.filter((payment) => Number(payment.planRevision || 0) === Number(installmentPlan?.revisionNumber || 0))
    .forEach((payment) => {
      const paymentInstallmentNumber = Number(
        payment.installment?.installmentNumber || payment.currentInstallmentNumber || payment.installmentNumber || 0
      );
      const addEntry = (installmentNumber, amount) => {
        if (!Number.isFinite(installmentNumber) || installmentNumber <= 0 || Number(amount || 0) <= 0) return;
        const entries = paymentEntriesByInstallment.get(installmentNumber) || [];
        entries.push(Number(amount));
        paymentEntriesByInstallment.set(installmentNumber, entries);
      };
      const allocations = Array.isArray(payment.allocations) ? payment.allocations : [];
      if (payment.balanceReductionOnly) {
        addEntry(paymentInstallmentNumber, payment.balanceReductionAmount || payment.amount);
      } else if (allocations.length > 0) {
        allocations.forEach((allocation) => addEntry(
          Number(allocation.installmentNumber ?? allocation.installment?.installmentNumber), allocation.amount
        ));
        const extraAmount = Number(payment.balanceReductionAmount || 0);
        if (extraAmount > 0) addEntry(paymentInstallmentNumber || Number(allocations[0]?.installmentNumber || 0), extraAmount);
      } else {
        addEntry(paymentInstallmentNumber, payment.amount);
      }
    });
  const paidInstallments = planRows.filter((row) => !row.isRevisionCredit).map((row) => {
    const installmentNumber = Number(row.installmentNumber);
    const paymentEntries = paymentEntriesByInstallment.get(installmentNumber) || [];
    const initialPayment = formData.treatDownPaymentAsFirstInstallment
      ? Number(formData.downPayment || 0)
      : Number(initialAmount || 0);
    const canIncludeInitialPayment = installmentNumber === 1 && initialPayment > 0 &&
      (formData.treatDownPaymentAsFirstInstallment || installmentPlan?.initialPaymentType === 'FirstInstallment');
    const displayPaidAmount = paymentEntries.length > 0
      ? paymentEntries.reduce((sum, amount) => sum + amount, canIncludeInitialPayment ? initialPayment : 0)
      : Number(row.paidAmount || 0);
    return { ...row, displayPaidAmount: Math.round(displayPaidAmount * 100) / 100 };
  }).filter((row) => row.paidAmount > 0.005 || ['Paid', 'Settled'].includes(String(row.status || '')));
  const unpaidInstallments = planRows.filter((row) => !row.isRevisionCredit &&
    Number(row.remainingAmount ?? row.amount ?? 0) > 0.005 && !['Paid', 'Settled'].includes(row.status));
  const paidRowCount = paidInstallments.length;
  const paidNumbersKey = paidInstallments.map((row) => Number(row.installmentNumber)).join(',');
  const unpaidCount = revisedBalance > 0 ? Math.max(1, Number(formData.installmentDuration || 0) - paidRowCount) : 0;
  const makeSchedule = useCallback(() => {
    if (!installmentPlan) return;
    const monthlyRows = [...planRows].filter((row) => !row.isRevisionCredit &&
      (!formData.treatDownPaymentAsFirstInstallment || Number(row.installmentNumber) > 1))
      .sort((a, b) => Number(a.installmentNumber) - Number(b.installmentNumber));
    const nextUnpaid = monthlyRows.find((row) => Number(row.remainingAmount || 0) > 0.005 && !['Paid', 'Settled'].includes(row.status));
    const lastMonthly = monthlyRows[monthlyRows.length - 1];
    const start = new Date(nextUnpaid?.dueDate || lastMonthly?.dueDate || installmentPlan?.firstDueDate || originalSaleDateTime);
    if (!nextUnpaid && lastMonthly?.dueDate) {
      const day = start.getDate();
      start.setDate(1); start.setMonth(start.getMonth() + 1);
      start.setDate(Math.min(day, new Date(start.getFullYear(), start.getMonth() + 1, 0).getDate()));
    }
    const editedSaleDate = new Date(getEditedSaleDateTime());
    start.setTime(start.getTime() + editedSaleDate.getTime() - new Date(originalSaleDateTime).getTime());
    if (Number.isNaN(start.getTime()) || revisedBalance < 0 || !Number.isInteger(unpaidCount) || unpaidCount > 36) {
      setUnpaidSchedule(null); return;
    }
    const cents = Math.round(revisedBalance * 100);
    const share = unpaidCount ? Math.floor(cents / unpaidCount) : 0;
    const usedNumbers = new Set(paidNumbersKey.split(',').filter(Boolean).map(Number));
    let nextNumber = 1;
    setUnpaidSchedule(Array.from({ length: unpaidCount }, (_, index) => {
      while (usedNumbers.has(nextNumber)) nextNumber += 1;
      const installmentNumber = nextNumber++;
      usedNumbers.add(installmentNumber);
      const date = new Date(start);
      date.setDate(1); date.setMonth(date.getMonth() + index);
      const lastDay = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
      date.setDate(Math.min(start.getDate(), lastDay));
      return { installmentNumber, amount: (index === unpaidCount - 1 ? cents - share * index : share) / 100,
        dueDate: `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}` };
    }));
  }, [installmentPlan, planRows, formData.treatDownPaymentAsFirstInstallment, originalSaleDateTime,
    getEditedSaleDateTime, revisedBalance, unpaidCount, paidNumbersKey]);

  useEffect(() => { makeSchedule(); }, [makeSchedule]);

  const saveReceipt = async () => {
    try {
      setSavingReceipt(true);
      await api.put(`/api/payments/${editingReceipt._id}`, { amount: Number(editingReceipt.amount), paymentDate: editingReceipt.paymentDate });
      const response = await api.get(`/api/installments/${installmentPlan._id}`);
      const data = response.data.data;
      setInstallmentPlan(data.plan); setPlanRows(data.installments || []); setPayments(data.payments || []);
      setEditingReceipt(null); setUnpaidSchedule(null);
      toast.success('Payment corrected. Balance preview updated.');
    } catch (error) { toast.error(error.response?.data?.message || 'Could not edit this payment.'); }
    finally { setSavingReceipt(false); }
  };

  const handleSubmit = async (e, confirmed = false) => {
    e.preventDefault();
    setErrorMsg('');
    setIsSaving(true);

    if (formData.paymentType === 'Installment' && !formData.customerRef) {
      setErrorMsg('Select a customer for this installment sale.');
      setIsSaving(false);
      return;
    }

    if (cashItems.length === 0) {
      setErrorMsg('Add at least one product to this sale.');
      setIsSaving(false);
      return;
    }

    if (cashItems.some((item) =>
      !item.product ||
      !Number.isInteger(Number(item.quantity)) ||
      Number(item.quantity) < 1 ||
      !Number.isFinite(Number(item.unitPrice)) ||
      Number(item.unitPrice) < 0 ||
      !Number.isFinite(Number(item.purchasePriceAtSale)) ||
      Number(item.purchasePriceAtSale) < 0 ||
      Number(item.discount) < 0 ||
      Number(item.discount) > Number(item.quantity) * Number(item.unitPrice)
    )) {
      setErrorMsg('Check each product, quantity, price, and discount before saving.');
      setIsSaving(false);
      return;
    }

    try {
      if (formData.paymentType === 'Installment' && installmentPlan?._id) {
        const duration = Number(formData.installmentDuration);
        if (!Number.isInteger(duration) || duration < 1 || duration > 36) {
          throw new Error('Plan duration must be a whole number from 1 to 36 months.');
        }
        const saleDate = getEditedSaleDateTime();
        if (!saleDate) {
          throw new Error('Enter a valid sale date.');
        }
        if (revisedBalance < 0) throw new Error('Received payments exceed the revised deal. Resolve the excess payment before saving.');
        if (Number(formData.downPayment) > finalTotal) throw new Error('Down payment cannot exceed the product total.');
        if (unpaidSchedule && (unpaidSchedule.length !== unpaidCount ||
          unpaidSchedule.reduce((sum, row) => sum + Math.round(Number(row.amount) * 100), 0) !== Math.round(revisedBalance * 100))) {
          throw new Error('Recalculate the schedule or adjust its amounts to match the remaining balance.');
        }
        if (!confirmed) { setReviewing(true); setIsSaving(false); return; }

        const response = await api.put(`/api/installments/${installmentPlan._id}/revise`, {
          invoiceNumber: formData.invoiceNumber.trim(),
          duration,
          saleDate,
          customer: formData.customerRef,
          bookId: bookId || null,
          downPayment: Number(formData.downPayment || 0),
          initialInstallmentPaidAmount: Number(initialAmount || 0),
          totalBalanceDiscount: Number(planDiscount || 0),
          ...(unpaidSchedule ? { unpaidSchedule } : {}),
          markupPercentage: Number(formData.markupPercentage || 0),
          items: cashItems.map((item) => ({
            product: item.product,
            quantity: Number(item.quantity),
            unitPrice: Number(item.unitPrice),
            purchasePriceAtSale: Number(item.purchasePriceAtSale),
            discount: Number(item.discount || 0),
          })),
        });
        toast.success(response.data?.message || 'Installment plan updated; payment history preserved.');
        navigate(`/invoices/${id}`);
        return;
      }

      const payload = formData.paymentType === 'Cash'
        ? {
            invoiceNumber: formData.invoiceNumber.trim(),
            paymentType: 'Cash',
            customer: formData.customerRef || null,
            saleDate: formData.saleDate ? new Date(`${formData.saleDate}T12:00:00`).toISOString() : null,
            items: cashItems.map((item) => ({
              product: item.product,
              quantity: Number(item.quantity),
              unitPrice: Number(item.unitPrice),
              purchasePriceAtSale: Number(item.purchasePriceAtSale),
              discount: Number(item.discount || 0),
            })),
          }
        : {
        invoiceNumber: formData.invoiceNumber.trim(),
        product: cashItems[0].product,
        quantity: Number(cashItems[0].quantity),
        unitPrice: Number(cashItems[0].unitPrice),
        purchasePriceAtSale: Number(cashItems[0].purchasePriceAtSale),
        discount: cashDiscount,
        items: cashItems.map((item) => ({
          product: item.product,
          quantity: Number(item.quantity),
          unitPrice: Number(item.unitPrice),
          purchasePriceAtSale: Number(item.purchasePriceAtSale),
          discount: Number(item.discount || 0),
        })),
        paymentType: formData.paymentType,
        customer: formData.customerRef || null,
        saleDate: formData.saleDate ? new Date(`${formData.saleDate}T12:00:00`).toISOString() : null,
        downPayment:
          formData.paymentType === 'Installment'
            ? Number(formData.downPayment)
            : 0,
        installmentDuration:
          formData.paymentType === 'Installment'
            ? Number(formData.installmentDuration)
            : 0,
        markupPercentage:
          formData.paymentType === 'Installment'
            ? Number(formData.markupPercentage || 0)
            : 0,
        treatDownPaymentAsFirstInstallment:
          formData.paymentType === 'Installment' && formData.treatDownPaymentAsFirstInstallment,
          };

      await api.put(`/api/sales/${id}`, payload);

      toast.success('Sale updated successfully.');

      navigate('/sales');
    } catch (err) {
      const message =
        err.response?.data?.message || err.message || 'Failed to update transaction.';
      setErrorMsg(message);
      toast.error(message);
    } finally {
      setIsSaving(false);
    }
  };

  // =====================================================
  // LOADING STATE
  // =====================================================
  if (fetching) {
    return (
      <div className="min-h-[75vh] flex items-center justify-center px-4">
        <div className="text-center">
          <div className="relative mx-auto w-16 h-16">
            <div className="absolute inset-0 rounded-2xl bg-gradient-to-r from-blue-600 via-indigo-600 to-violet-600 animate-pulse opacity-25" />
            <div className="relative w-16 h-16 rounded-2xl bg-slate-950 border border-white/10 shadow-2xl flex items-center justify-center">
              <Loader2 className="w-7 h-7 text-blue-400 animate-spin" />
            </div>
          </div>
          <h3 className="mt-5 text-sm font-black uppercase tracking-[0.16em] text-slate-800">
            Loading Invoice Record
          </h3>
          <p className="mt-1 text-xs font-semibold text-slate-400">
            Fetching deal parameters and product specifications...
          </p>
        </div>
      </div>
    );
  }

  // =====================================================
  // RENDER EDIT SALE
  // =====================================================
  return (
    <div className="max-w-5xl mx-auto space-y-6 animate-[pageEnter_0.45s_cubic-bezier(0.16,1,0.3,1)]">
      
      {/* =====================================================
          DARK HERO HEADER
      ====================================================== */}
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-b from-[#080d1b] via-[#0b1020] to-[#060913] border border-white/[0.08] shadow-2xl shadow-blue-950/20 text-white">
        <div className="pointer-events-none absolute -top-32 -left-20 w-80 h-80 rounded-full bg-blue-600/20 blur-3xl animate-pulse" />
        <div className="pointer-events-none absolute -bottom-32 right-10 w-96 h-96 rounded-full bg-violet-600/20 blur-3xl" />

        <div className="relative z-10 p-5 sm:p-7">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            
            <div className="flex items-center gap-3.5">
              <Link
                to="/sales"
                className="w-11 h-11 rounded-2xl bg-white/[0.08] hover:bg-white/[0.14] border border-white/[0.1] text-white flex items-center justify-center transition-all hover:scale-105 active:scale-95 shrink-0"
                title="Back to Sales History"
              >
                <ArrowLeft className="w-5 h-5" />
              </Link>

              <div>
                <div className="flex items-center gap-2 mb-1">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-blue-500/10 border border-blue-400/20 text-[9px] font-black uppercase tracking-[0.16em] text-blue-300">
                    <Sparkles className="w-2.5 h-2.5 text-blue-400" />
                    Sale Adjustment
                  </span>
                  <span className="text-slate-600">•</span>
                  <span className="text-[9px] font-bold text-slate-400">
                    Invoice Correction Mode
                  </span>
                </div>

                <h1 className="text-xl sm:text-2xl lg:text-3xl font-black tracking-tight text-white">
                  Edit Complete Sale
                </h1>
              </div>
            </div>

            <span className="px-3.5 py-1.5 rounded-xl bg-white/[0.06] border border-white/[0.08] text-xs font-bold text-slate-300 self-start sm:self-auto">
              Customer: <strong className="text-blue-400">{formData.customerName || 'Customer'}</strong>
            </span>

          </div>
        </div>
      </section>

      {/* =====================================================
          ERROR ALERT MESSAGE
      ====================================================== */}
      {errorMsg && (
        <div className="bg-rose-50 border border-rose-200 p-4 rounded-2xl flex items-start gap-3 text-rose-800 animate-[pageEnter_0.3s_ease-out]">
          <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
          <div>
            <p className="text-xs font-black uppercase tracking-wider text-rose-600">Transaction Warning</p>
            <p className="text-xs font-bold mt-0.5">{errorMsg}</p>
          </div>
        </div>
      )}

      {/* =====================================================
          EDIT FORM & LIVE CALCULATOR
      ====================================================== */}
      <form
        onSubmit={handleSubmit}
        className="grid grid-cols-1 gap-6 lg:grid-cols-3"
      >
        {/* LEFT COLUMN: SALE INPUTS */}
        <div className="lg:col-span-2 space-y-6">
          <div className="bg-white border border-slate-200/80 rounded-3xl p-5 sm:p-7 shadow-sm space-y-5">

            <div className="space-y-2">
              <label htmlFor="edit-invoice-number" className="block text-xs font-black text-slate-700">Invoice number</label>
              <input id="edit-invoice-number" name="invoiceNumber" type="text" required maxLength={100} value={formData.invoiceNumber} onChange={handleChange} className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm outline-none focus:border-blue-500 sm:max-w-md" />
              <p className="text-[11px] text-slate-500">Invoice number must be unique within this shop.</p>
              {invoiceAvailability === 'checking' && <p role="status" className="text-xs font-semibold text-slate-500">Checking invoice number…</p>}
              {invoiceAvailability === 'available' && <p role="status" className="text-xs font-bold text-emerald-700">Invoice number is available.</p>}
              {invoiceAvailability === 'taken' && <p role="alert" className="text-xs font-bold text-rose-700">This invoice number is already in use. Choose another number.</p>}
              {invoiceAvailability === 'error' && <p role="status" className="text-xs font-semibold text-amber-700">Could not check right now. The server will still check before saving.</p>}
            </div>

            {/* Search and verify the customer before changing the invoice. */}
            <div className="relative z-30 space-y-3 rounded-2xl border border-blue-200 bg-blue-50/50 p-4">
              <label htmlFor="edit-customer-search" className="block text-xs font-black text-slate-700">Search customer by name, ID, CNIC, phone or address</label>
              <input id="edit-customer-search" type="search" autoComplete="off" value={customerSearch} onChange={(event) => setCustomerSearch(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') event.preventDefault(); }} placeholder="Type to find the correct customer..." className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm outline-none focus:border-blue-500" />
              {customerSearch.trim() && (
                <div className="absolute left-4 right-4 top-[4.5rem] z-40 max-h-72 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-2 shadow-2xl" aria-label="Customer search results">
                  <p role="status" className="text-xs text-slate-500">{matchingCustomers.length} customer(s) found</p>
                  {matchingCustomers.map((customer) => (
                    <button key={customer._id} type="button" onClick={() => handleCustomerChange({ target: { value: String(customer._id) } })} className="block w-full rounded-xl border border-slate-200 bg-white p-3 text-left hover:border-blue-500 focus-visible:outline-blue-500">
                      <p className="text-sm font-black text-slate-900">{customer.fullName} <span className="text-xs text-blue-700">{customer.customerId}</span></p>
                      <p className="mt-1 text-xs text-slate-600">Father: {customer.fatherName || '?'} ? CNIC: {customer.cnic || '?'}</p>
                      <p className="mt-1 text-xs text-slate-600">Phone: {customer.mobileNumber || '?'} ? City: {customer.city || '?'}</p>
                      <p className="mt-1 break-words text-xs text-slate-500">{customer.address || 'Address unavailable'}</p>
                    </button>
                  ))}
                </div>
              )}
              {selectedCustomer ? (
                <div className="rounded-xl border border-blue-100 bg-white p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-black text-blue-900">Selected: {selectedCustomer.fullName}</h3>
                    {formData.paymentType === 'Cash' && <button type="button" onClick={() => handleCustomerChange({ target: { value: '' } })} className="text-xs font-bold text-rose-600">Remove customer</button>}
                  </div>
                  <dl className="mt-3 grid gap-3 sm:grid-cols-2">
                    {[
                      ['Customer ID', selectedCustomer.customerId], ['Father name', selectedCustomer.fatherName],
                      ['CNIC', selectedCustomer.cnic], ['Mobile', selectedCustomer.mobileNumber],
                      ['Alternate mobile', selectedCustomer.alternateMobileNumber], ['City', selectedCustomer.city],
                      ['Address', selectedCustomer.address], ['Working address', selectedCustomer.workingAddress],
                      ['Occupation', selectedCustomer.occupation], ['Email', selectedCustomer.email],
                      ['Referred by', selectedCustomer.referredBy], ['Notes', selectedCustomer.notes],
                    ].map(([label, value]) => <div key={label} className="min-w-0"><dt className="text-[10px] font-bold uppercase text-slate-400">{label}</dt><dd className="mt-1 break-words text-xs font-semibold text-slate-800">{value || '?'}</dd></div>)}
                  </dl>
                  {selectedCustomer.isDefaulter && <p className="mt-3 text-xs font-bold text-rose-600">Marked defaulter: {selectedCustomer.defaulterReason || 'Yes'}</p>}
                  {[selectedCustomer.guarantor1, selectedCustomer.guarantor2].map((person, index) => person?.name && (
                    <div key={index} className="mt-3 border-t border-slate-100 pt-3 text-xs text-slate-600">
                      <p className="font-black text-slate-800">Zamanatdaar {index + 1}: {person.name}</p>
                      <p className="mt-1">Father: {person.fatherName || '?'} ? CNIC: {person.cnic || '?'}</p>
                      <p className="mt-1">Phone: {person.mobileNumber || '?'} ? Relation: {person.relation || '?'}</p>
                      <p className="mt-1">Occupation: {person.occupation || '?'} ? City: {person.city || '?'}</p>
                      <p className="mt-1 break-words">Address: {person.address || '?'}</p>
                      <p className="mt-1 break-words">Working address: {person.workingAddress || '?'}</p>
                    </div>
                  ))}
                  {loadingCustomerDetails && <p role="status" className="mt-3 text-xs text-slate-500">Loading full customer details...</p>}
                </div>
              ) : <p className="text-xs text-slate-500">{formData.paymentType === 'Cash' ? 'No customer selected / Walk-in' : 'Search and select a customer for this invoice.'}</p>}
            </div>
            {formData.paymentType === 'Cash' && <div>
              <label htmlFor="saleDate" className="mb-2 block text-xs font-bold text-slate-500">Sale date</label>
              <DateInput id="saleDate" name="saleDate" type="date" required value={formData.saleDate} onChange={handleChange} className="h-11 w-full rounded-xl border border-slate-200 px-3 sm:max-w-xs" />
            </div>}

            {hasInstallmentPaymentHistory && (
              <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4">
                <p className="text-xs font-black text-amber-900">Payments already received</p>
                <p className="mt-1 text-xs font-semibold leading-relaxed text-amber-800">
                  You can correct the customer or products. Existing receipts follow this invoice to the selected customer; received amounts stay credited against the deal.
                </p>

              </div>
            )}

            {(formData.paymentType === 'Cash' || formData.paymentType === 'Installment') && (
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500">Products in this {formData.paymentType.toLowerCase()} sale</label>
                    <p className="mt-1 text-[11px] font-medium text-slate-400">Remove products or add another product to the invoice.</p>
                  </div>
                  <button type="button" onClick={() => setCashItems((current) => [...current, { product: '', quantity: 1, unitPrice: 0, purchasePriceAtSale: 0, discount: 0 }])} className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-blue-600 px-3 py-2 text-xs font-black text-white shadow-sm hover:bg-blue-700">
                    <Plus className="h-4 w-4" /> Add Product
                  </button>
                </div>
                {cashItems.length === 0 && <div className="rounded-xl border border-dashed border-slate-300 p-5 text-center text-xs font-semibold text-slate-500">No products added. Use “Add Product” to start this invoice.</div>}
                {cashItems.map((item, index) => (
                  <div key={`${item.product || 'new'}-${index}`} className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-[10px] font-black uppercase tracking-wider text-slate-500">Product {index + 1}</span>
                      <button type="button" onClick={() => setCashItems((current) => current.filter((_, itemIndex) => itemIndex !== index))} className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold text-rose-600 hover:bg-rose-50" aria-label={`Remove product ${index + 1}`}>
                        <Trash2 className="h-3.5 w-3.5" /> Remove
                      </button>
                    </div>
                    <SaleProductPicker products={products} productId={item.product} selectedProductIds={cashItems.map((selectedItem) => selectedItem.product)}
                      onSelect={(productId) => selectCashItemProduct(index, productId)} currency={settings?.currency || 'PKR'} />
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
                      <label className="text-[10px] font-black uppercase tracking-wider text-slate-500">Quantity<input type="number" min="1" required value={item.quantity} onChange={(event) => updateCashItem(index, 'quantity', event.target.value)} className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm font-bold text-slate-800 outline-none focus:border-blue-500" /></label>
                      <label className="text-[10px] font-black uppercase tracking-wider text-slate-500">Unit Cost<input type="number" min="0" step="0.01" required value={item.purchasePriceAtSale} onChange={(event) => updateCashItem(index, 'purchasePriceAtSale', event.target.value)} className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm font-bold text-slate-800 outline-none focus:border-emerald-500" /></label>
                      <label className="text-[10px] font-black uppercase tracking-wider text-slate-500">Unit Selling Price<input type="number" min="0" step="0.01" required value={item.unitPrice} onChange={(event) => updateCashItem(index, 'unitPrice', event.target.value)} className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm font-bold text-slate-800 outline-none focus:border-blue-500" /></label>
                      <label className="text-[10px] font-black uppercase tracking-wider text-slate-500">Product Discount<input type="number" min="0" step="0.01" value={item.discount} onChange={(event) => updateCashItem(index, 'discount', event.target.value)} className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm font-bold text-rose-600 outline-none focus:border-blue-500" /></label>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Payment Method Selector */}
            {installmentPlan ? (
              <div className="rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-3 text-xs font-black text-indigo-900">
                Existing installment sale · {installmentPlan?.planId || 'Plan'}
              </div>
            ) : (
            <div>
              <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 mb-2">
                Payment Terms <span className="text-rose-500">*</span>
              </label>

              <div className="grid grid-cols-2 gap-3.5">
                <button
                  type="button"
                  onClick={() =>
                    setFormData((prev) => ({
                      ...prev,
                      paymentType: 'Cash',
                    }))
                  }
                  className={`flex items-center justify-center gap-2 py-3 px-4 rounded-2xl text-xs font-black transition-all ${
                    formData.paymentType === 'Cash'
                      ? 'bg-emerald-50 border-2 border-emerald-500 text-emerald-800 shadow-sm scale-[1.01]'
                      : 'border border-slate-200 bg-slate-50/70 text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  <Banknote className="w-4 h-4 text-emerald-600" />
                  <span>Cash Sale</span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    setFormData((prev) => ({
                      ...prev,
                      paymentType: 'Installment',
                    }))
                  }
                  className={`flex items-center justify-center gap-2 py-3 px-4 rounded-2xl text-xs font-black transition-all ${
                    formData.paymentType === 'Installment'
                      ? 'bg-indigo-50 border-2 border-indigo-500 text-indigo-800 shadow-sm scale-[1.01]'
                      : 'border border-slate-200 bg-slate-50/70 text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  <CreditCard className="w-4 h-4 text-indigo-600" />
                  <span>Installments Deal</span>
                </button>
              </div>
            </div>
            )}

            {/* Installment Parameters (Conditional) */}
            {formData.paymentType === 'Installment' && (
              <div className="space-y-4 animate-[pageEnter_0.25s_ease-out]">
                <div className="rounded-2xl border border-blue-500/15 bg-blue-500/5 p-4">
                  {hasInstallmentPaymentHistory ? (
                    <>
                      <label htmlFor="saleDate" className="mb-2 block text-[10px] font-black uppercase tracking-wider text-slate-500">Sale date (editable)</label>
                      <DateInput id="saleDate" name="saleDate" type="date" required value={formData.saleDate} onChange={handleChange} className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-800 outline-none focus:border-blue-500 sm:max-w-xs" />
                      <p className="mt-1.5 text-[10px] font-semibold text-slate-500">Installment due dates are calculated automatically from the sale date. Receipt dates change only when you edit that payment.</p>
                    </>
                  ) : (
                    <>
                      <label htmlFor="saleDate" className="mb-2 block text-[10px] font-black uppercase tracking-wider text-slate-500">Sale date</label>
                      <DateInput id="saleDate" name="saleDate" type="date" required value={formData.saleDate} onChange={handleChange} className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-800 outline-none focus:border-blue-500 sm:max-w-xs" />
                    </>
                  )}
                </div>
                <SalePlanEditor plan={installmentPlan} formData={formData} onChange={handleChange}
                  planDiscount={planDiscount} setPlanDiscount={setPlanDiscount} initialAmount={initialAmount} setInitialAmount={setInitialAmount}
                  books={books} bookId={bookId} setBookId={setBookId} unpaidCount={unpaidCount} revisedBalance={revisedBalance}
                  unpaidSchedule={unpaidSchedule} setUnpaidSchedule={setUnpaidSchedule} paidInstallments={paidInstallments}
                  unpaidInstallments={unpaidInstallments}
                  payments={payments} editReceipt={setEditingReceipt} />
              </div>
            )}

          </div>
        </div>

        {/* RIGHT COLUMN: STICKY SUMMARY & CALCULATOR */}
        <div className="space-y-6">
          <div className="bg-gradient-to-b from-[#080d1b] via-[#0b1020] to-[#060913] border border-white/[0.08] rounded-3xl p-6 text-white shadow-2xl shadow-blue-950/30 space-y-6 sticky top-8 lg:max-h-[calc(100vh-10rem)] lg:overflow-y-auto">
            
            <div className="flex items-center justify-between border-b border-white/[0.08] pb-4">
              <div className="flex items-center gap-2">
                <Calculator className="w-4 h-4 text-blue-400" />
                <h3 className="font-black text-xs uppercase tracking-[0.16em] text-white">
                  Invoice Deal Ledger
                </h3>
              </div>
              <span className="px-2 py-0.5 rounded-full bg-white/10 text-[9px] font-bold text-blue-300">
                Live Calc
              </span>
            </div>

            <div className="space-y-3.5 text-xs font-semibold text-slate-300">
              <div className="flex justify-between items-center">
                <span className="text-slate-400">Products subtotal</span>
                <span className="font-bold text-white text-sm">
                  {settings?.currency || 'PKR'} {subtotal.toLocaleString()}
                </span>
              </div>

              <div className="flex justify-between items-center">
                <span className="text-slate-400">Discount ({settings?.currency || 'PKR'})</span>
                <input
                  type="number"
                  name="discount"
                  value={cashDiscount}
                  readOnly
                  placeholder="0"
                  className="w-28 h-9 bg-white/[0.06] border border-white/[0.1] rounded-xl px-2.5 text-right text-xs font-black text-rose-400 outline-none focus:border-blue-500 focus:bg-white/[0.1] transition-all"
                  min="0"
                />
              </div>

              <div className="border-t border-white/[0.08] pt-4 flex justify-between items-center">
                <span className="text-sm font-black text-white">Net Total Payable</span>
                <span className="text-lg font-black bg-gradient-to-r from-blue-400 to-violet-400 bg-clip-text text-transparent">
                  {settings?.currency || 'PKR'} {(installmentPlan ? netInstallmentTotal : formData.paymentType === 'Installment' ? installmentTotalPayable : finalTotal).toLocaleString()}
                </span>
              </div>

              {formData.paymentType === 'Installment' && (
                <div className="space-y-2 border-t border-white/[0.08] pt-3.5 text-xs text-slate-400">
                  {installmentPlan && Number(planDiscount) > 0 && (
                    <div className="flex justify-between">
                      <span>Previously applied plan discount</span>
                      <span className="font-bold text-emerald-400">- {settings?.currency || 'PKR'} {Number(planDiscount).toLocaleString()}</span>
                    </div>
                  )}
                  <div className="flex justify-between">
                    <span>Down Payment {formData.treatDownPaymentAsFirstInstallment ? '(Installment #1)' : ''}</span>
                    <span className="text-emerald-400 font-bold">
                      - {settings?.currency || 'PKR'} {Number(formData.downPayment || 0).toLocaleString()}
                    </span>
                  </div>
                  <div className="flex justify-between text-sm font-black text-white pt-1">
                    <span>{installmentPlan ? 'Revised Remaining Balance' : 'Financed Balance'}</span>
                    <span className="text-indigo-400 font-black">
                      {settings?.currency || 'PKR'} {(installmentPlan ? Math.max(0, revisedBalance) : remaining).toLocaleString()}
                    </span>
                  </div>
                  {hasInstallmentPaymentHistory && (
                    <>
                      <div className="flex justify-between">
                        <span>Already received</span>
                        <span className="font-bold text-amber-300">{settings?.currency || 'PKR'} {amountReceivedBeforeRevision.toLocaleString()}</span>
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={isSaving}
              className="fixed bottom-4 right-4 z-50 inline-flex items-center justify-center gap-2 py-3.5 px-6 rounded-2xl bg-gradient-to-r from-blue-600 via-indigo-600 to-violet-600 text-white font-black text-xs shadow-lg shadow-blue-950/40 transition-shadow duration-200 hover:shadow-xl active:scale-95 disabled:opacity-60"
            >
              {isSaving ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Saving Corrections...</span>
                </>
              ) : (
                <>
                  <Save className="w-4 h-4" />
                  <span>{installmentPlan ? 'Review & Save Complete Sale' : 'Update & Save Invoice'}</span>
                </>
              )}
            </button>

          </div>
        </div>
      </form>
      <SaleEditDialogs reviewing={reviewing} closeReview={() => setReviewing(false)} isSaving={isSaving}
        confirm={(event) => handleSubmit(event, true)} customerName={formData.customerName} unpaidCount={unpaidCount}
        comparison={[
          ['Deal after discount', Number(installmentPlan?.totalAmount || 0) - existingPlanDiscount, netInstallmentTotal],
          ['Received', amountReceivedBeforeRevision, receivedAfterEdit],
          ['Remaining', Number(installmentPlan?.remainingBalance || 0), revisedBalance],
          ['Duration', Number(installmentPlan?.selectedDuration || installmentPlan?.duration || 0), Number(formData.installmentDuration)],
        ]}
        editingReceipt={editingReceipt} setEditingReceipt={setEditingReceipt} savingReceipt={savingReceipt} saveReceipt={saveReceipt} />

    </div>
  );
};

export default EditSale;
