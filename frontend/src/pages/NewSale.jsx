import DateInput from '../components/DateInput';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import api from '../utils/api';
import {
  formatCnicSearchInput,
  matchesCnicSearch,
} from '../utils/cnicSearch';
import { useSettings } from '../context/SettingsContext';
import ExistingPrintPopup from '../components/ExistingPrintPopup';

import {
  ArrowLeft,
  Search,
  User,
  Package,
  CreditCard,
  CalendarDays,
  Percent,
  Calculator,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  ChevronDown,
  X,
  Receipt,
  Hash,
  Minus,
  Plus,
  RotateCcw,
  Sparkles,
  ArrowRight,
} from 'lucide-react';

/* =========================================================
   HELPERS
========================================================= */

const roundMoney = (value) =>
  Math.round((Number(value) + Number.EPSILON) * 100) / 100;

const formatMoney = (value) =>
  Number(value || 0).toLocaleString(undefined, {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  });

const formatDateInput = (date) => {
  const d = new Date(date);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');

  return `${year}-${month}-${day}`;
};

const formatDateTimeLocal = (date) => {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Karachi',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const part = (type) => parts.find((item) => item.type === type)?.value || '';
  return `${part('year')}-${part('month')}-${part('day')}T${part('hour')}:${part('minute')}`;
};


const pakistanDateTimeToIso = (value) => {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value || '')) return null;
  const [year, month, day, hour, minute] = value.split(/[-T:]/).map(Number);
  const check = new Date(Date.UTC(year, month - 1, day, hour, minute));
  if (year < 100 || check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 ||
      check.getUTCDate() !== day || check.getUTCHours() !== hour || check.getUTCMinutes() !== minute) return null;
  const date = new Date(`${value}:00+05:00`);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
};

/* =========================================================
   COMPONENT
========================================================= */

const NewSale = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();

  const { settings } = useSettings();

  /* =========================================================
     SALE TYPE
  ========================================================= */

  const requestedType = (searchParams.get('type') || '')
    .trim()
    .toLowerCase();

  const isInstallmentPath = location.pathname.startsWith('/installments');
  const isSalesPath = location.pathname.startsWith('/sales');

  const checkoutMode =
    isInstallmentPath
      ? 'Installment'
      : requestedType === 'installment'
      ? 'Installment'
      : 'Cash';

  const isCashSale = checkoutMode === 'Cash';
  const isInstallmentSale = checkoutMode === 'Installment';
  const paymentType = checkoutMode;

  /* =========================================================
     BASIC STATE
  ========================================================= */

  const [manualInvoiceNumber, setManualInvoiceNumber] = useState('');
  const [printPopup, setPrintPopup] = useState(null);

  const [customers, setCustomers] = useState([]);
  const [products, setProducts] = useState([]);
  const [books, setBooks] = useState([]);

  const [customerSearch, setCustomerSearch] = useState('');
  const [productSearch, setProductSearch] = useState('');
  const productSearchInputRef = useRef(null);

  const [showCustomerDropdown, setShowCustomerDropdown] = useState(false);
  const [showProductDropdown, setShowProductDropdown] = useState(false);
  const [productDropdownPlacement, setProductDropdownPlacement] = useState('below');
  const [productDropdownMaxHeight, setProductDropdownMaxHeight] = useState(288);
  const [activeCustomerIndex, setActiveCustomerIndex] = useState(0);
  const [activeProductIndex, setActiveProductIndex] = useState(0);

  const [selectedCustomer, setSelectedCustomer] = useState(null);
  const [selectedBookId, setSelectedBookId] = useState('');
  const [isNewSale, setIsNewSale] = useState(true);
  const [showNewCashCustomerForm, setShowNewCashCustomerForm] = useState(false);
  const [newCashCustomer, setNewCashCustomer] = useState({ fullName: '', fatherName: '', mobileNumber: '', cnic: '', address: '', city: 'Sangla Hill', referredBy: '' });
  const [savingCashCustomer, setSavingCashCustomer] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState(null);
  const [cashItems, setCashItems] = useState([]);

  /* =========================================================
     SALE VALUES
  ========================================================= */

  const [quantity, setQuantity] = useState(1);
  const [unitPrice, setUnitPrice] = useState('');
  const [purchasePriceAtSale, setPurchasePriceAtSale] = useState('');
  const [stockAdjustment, setStockAdjustment] = useState('');
  const [discount, setDiscount] = useState('');
  const [cashPaymentStatus, setCashPaymentStatus] = useState('Paid');
  const [cashDownPayment, setCashDownPayment] = useState('');
  const [initialSaleDateTime] = useState(() => formatDateTimeLocal(new Date()));
  const [saleDateInput, setSaleDateInput] = useState(() => initialSaleDateTime.slice(0, 10));
  const initialHour = Number(initialSaleDateTime.slice(11, 13));
  const saleTimeDisplay = `${String(initialHour % 12 || 12).padStart(2, '0')}:${initialSaleDateTime.slice(14, 16)} ${initialHour >= 12 ? 'PM' : 'AM'}`;
  const cashSaleDate = saleDateInput ? `${saleDateInput}T${initialSaleDateTime.slice(11)}` : '';

  /* =========================================================
     INSTALLMENT VALUES
  ========================================================= */

  const [downPayment, setDownPayment] = useState('');
  const [installmentDuration, setInstallmentDuration] = useState(12);
  const [markupPercentage, setMarkupPercentage] = useState('');
  const initialPaymentMode = 'FirstInstallment';
  const [initialInstallmentPaidAmount, setInitialInstallmentPaidAmount] = useState('');
  const treatDownPaymentAsFirstInstallment = Number(downPayment || 0) > 0;

  /* =========================================================
     SCHEDULE
  ========================================================= */

  const [installmentSchedule, setInstallmentSchedule] = useState([]);

  /*
    auto:
      Automatically generated monthly schedule.

    manual:
      User can manually edit installment dates and amounts.
  */
  const [scheduleMode, setScheduleMode] = useState('auto');

  const [manualFinancedBalance, setManualFinancedBalance] = useState(null);

  /* =========================================================
     SUBMIT / ERROR
  ========================================================= */

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (errorMsg) toast.error(errorMsg, { id: 'api-error' });
  }, [errorMsg]);

  /* =========================================================
     LOAD DATA
  ========================================================= */

  useEffect(() => {
    const loadData = async () => {
      try {
        const [customersResponse, productsResponse, booksResponse] = await Promise.all([
          api.get('/customers'),
          api.get('/products'),
          api.get('/api/books'),
        ]);

        const customerData =
          customersResponse?.data?.customers ||
          customersResponse?.data?.data?.customers ||
          customersResponse?.data?.results ||
          customersResponse?.data?.data ||
          customersResponse?.data ||
          [];

        const productData =
          productsResponse?.data?.products ||
          productsResponse?.data?.data?.products ||
          productsResponse?.data?.results ||
          productsResponse?.data?.data ||
          productsResponse?.data ||
          [];

        setCustomers(Array.isArray(customerData) ? customerData : []);
        setProducts(Array.isArray(productData) ? productData : []);
        const bookData = booksResponse?.data?.data || [];
        setBooks(Array.isArray(bookData) ? bookData : []);
      } catch (error) {
        console.error('New Sale load error:', error);

        const message =
          error?.response?.data?.message ||
          'Unable to load customers and products.';

        setErrorMsg(message);
      }
    };

    loadData();
  }, []);

  /* =========================================================
     FILTER CUSTOMERS
  ========================================================= */

  const filteredCustomers = useMemo(() => {
    const search = String(customerSearch || '')
      .trim()
      .toLowerCase()
      .replace(/\s+/g, ' ');

    // Keep the picker closed until the user starts searching. Showing the
    // first customers on focus makes the sale form unnecessarily crowded.
    if (!search) return [];

    return customers
      .map((customer) => {
        const fields = [
          customer?.name,
          customer?.fullName,
          customer?.customerName,
          customer?.customerId,
          customer?.customerCode,
          customer?.code,
          customer?.phone,
          customer?.mobile,
          customer?.mobileNumber,
          customer?.cnic,
          customer?.cnicNumber,
          customer?.email,
          customer?._id,
          customer?.id,
        ]
          .filter((value) => value !== null && value !== undefined)
          .map((value) =>
            String(value).toLowerCase().replace(/\s+/g, ' ')
          );
        const matched = fields.some((value) => value.includes(search)) ||
          matchesCnicSearch(customer?.cnic || customer?.cnicNumber, customerSearch);
        if (!matched) return null;
        const normalizedCnic = String(customer?.cnic || customer?.cnicNumber || '').toLowerCase().replace(/\s+/g, '');
        const normalizedSearch = search.replace(/\s+/g, '');
        const score = normalizedCnic === normalizedSearch ? 0
          : fields.some((value) => value === search) ? 1
          : fields.some((value) => value.startsWith(search)) ? 2
          : fields.some((value) => value.includes(search)) ? 3
          : 4;
        return { customer, score };
      })
      .filter(Boolean)
      .sort((a, b) => a.score - b.score)
      .map(({ customer }) => customer)
      .slice(0, 20);
  }, [customers, customerSearch]);

  /* =========================================================
     FILTER PRODUCTS
  ========================================================= */

  const filteredProducts = useMemo(() => {
    const search = String(productSearch || '')
      .trim()
      .toLowerCase()
      .replace(/\s+/g, ' ');

    // Products are shown only after a search term is entered.
    if (!search) return [];

    return products
      .map((product) => {
        const fields = [
          product?.name,
          product?.productName,
          product?.title,
          product?.sku,
          product?.productCode,
          product?.code,
          product?.category,
          product?.brand,
          product?.model,
          product?.serialNumber,
          product?.imei,
          product?.chassisNumber,
          product?._id,
          product?.id,
        ]
          .filter((value) => value !== null && value !== undefined)
          .map((value) =>
            String(value).toLowerCase().replace(/\s+/g, ' ')
          );
        if (!fields.some((value) => value.includes(search))) return null;
        const identifiers = [product?.sku, product?.productCode, product?.code, product?.imei, product?.serialNumber, product?.chassisNumber]
          .filter(Boolean).map((value) => String(value).toLowerCase().replace(/\s+/g, ' '));
        const score = identifiers.some((value) => value === search) ? 0
          : fields.some((value) => value === search) ? 1
          : identifiers.some((value) => value.startsWith(search)) ? 2
          : fields.some((value) => value.startsWith(search)) ? 3
          : identifiers.some((value) => value.includes(search)) ? 4
          : 5;
        return { product, score };
      })
      .filter(Boolean)
      .sort((a, b) => a.score - b.score)
      .map(({ product }) => product)
      .slice(0, 20);
  }, [products, productSearch]);

  /* =========================================================
     SELECT HANDLERS
  ========================================================= */

  const handleSelectCustomer = (customer) => {
    setSelectedCustomer(customer);

    setCustomerSearch(
      customer?.name ||
        customer?.fullName ||
        customer?.customerName ||
        ''
    );

    setShowCustomerDropdown(false);
    setErrorMsg('');
  };

  const handleCreateCashCustomer = async () => {
    const payload = Object.fromEntries(Object.entries(newCashCustomer).map(([key, value]) => [key, value.trim()]));
    const cnicDigits = payload.cnic.replace(/\D/g, '');
    const mobileDigits = payload.mobileNumber.replace(/\D/g, '');
    if (!payload.fullName || !payload.fatherName || !payload.address || !payload.city || cnicDigits.length !== 13 || mobileDigits.length !== 11 || !mobileDigits.startsWith('03')) {
      toast.error('Enter the required details, a 13 digit CNIC, and a Pakistani mobile number with 11 digits.');
      return;
    }
    try {
      setSavingCashCustomer(true);
      const response = await api.post('/customers', { ...payload, cnic: `${cnicDigits.slice(0, 5)}-${cnicDigits.slice(5, 12)}-${cnicDigits.slice(12)}`, mobileNumber: `${mobileDigits.slice(0, 4)}-${mobileDigits.slice(4)}` });
      const createdCustomer = response?.data?.data || response?.data?.customer || response?.data;
      setCustomers((current) => [createdCustomer, ...current.filter((item) => String(item._id || item.id) !== String(createdCustomer._id || createdCustomer.id))]);
      handleSelectCustomer(createdCustomer);
      setShowNewCashCustomerForm(false);
      setNewCashCustomer({ fullName: '', fatherName: '', mobileNumber: '', cnic: '', address: '', city: 'Sangla Hill', referredBy: '' });
      toast.success('Customer saved and selected for this sale.');
    } catch (error) {
      toast.error(error?.response?.data?.message || 'Could not save the customer.');
    } finally {
      setSavingCashCustomer(false);
    }
  };

  const handleSelectProduct = (product) => {
    if (isCashSale || isInstallmentSale) {
      const id = String(product?._id || product?.id);
      const price = Number(product?.salePrice ?? product?.sellingPrice ?? product?.price ?? 0) || 0;
      setCashItems((current) => {
        const existing = current.find((item) => String(item.product._id || item.product.id) === id);
        if (existing) return current.map((item) => String(item.product._id || item.product.id) === id
          ? { ...item, quantity: Math.min(Number(item.quantity) + 1, Math.max(1, Number(product?.quantity || 0) + Number(item.stockAdjustment || 0))) }
          : item);
        return [...current, { product, quantity: 1, unitPrice: price || '', purchasePriceAtSale: product?.purchasePrice ? Number(product.purchasePrice) : '', stockAdjustment: '' }];
      });
      setSelectedProduct(null);
      setProductSearch('');
      setShowProductDropdown(false);
      setUnitPrice('');
      setQuantity(1);
      if (isInstallmentSale) {
        setManualFinancedBalance(null);
        setScheduleMode('auto');
        setInstallmentSchedule([]);
      }
      setErrorMsg('');
      requestAnimationFrame(() => {
        const input = productSearchInputRef.current;
        if (!input) return;
        const bounds = input.getBoundingClientRect();
        if (bounds.top < 12 || bounds.bottom > window.innerHeight - 12) {
          input.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
        input.focus({ preventScroll: true });
      });
      return;
    }

    setSelectedProduct(product);

    const price =
      product?.salePrice ??
      product?.sellingPrice ??
      product?.price ??
      0;

    setUnitPrice(Number(price) || '');
    setPurchasePriceAtSale(product?.purchasePrice ? Number(product.purchasePrice) : '');
    setStockAdjustment('');
    setQuantity(1);

    setProductSearch(
      product?.name ||
        product?.productName ||
        product?.title ||
        ''
    );

    setShowProductDropdown(false);

    setManualFinancedBalance(null);
    setScheduleMode('auto');
    setInstallmentSchedule([]);

    setErrorMsg('');
  };

  const positionProductDropdown = () => {
    const bounds = productSearchInputRef.current?.getBoundingClientRect();
    if (!bounds) return;
    const below = window.innerHeight - bounds.bottom - 16;
    const above = bounds.top - 16;
    const placeAbove = below < 220 && above > below;
    setProductDropdownPlacement(placeAbove ? 'above' : 'below');
    const available = Math.max(80, (placeAbove ? above : below) - 8);
    setProductDropdownMaxHeight(Math.min(288, available));
  };

  const handlePickerKeyDown = (event, items, activeIndex, setActiveIndex, onSelect) => {
    if (event.key === 'Escape') {
      setShowCustomerDropdown(false);
      setShowProductDropdown(false);
      return;
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (!items.length) return;
      event.preventDefault();
      const direction = event.key === 'ArrowDown' ? 1 : -1;
      let nextIndex = activeIndex;
      for (let attempt = 0; attempt < items.length; attempt += 1) {
        nextIndex = (nextIndex + direction + items.length) % items.length;
        if (isCashSale || isInstallmentSale || Number(items[nextIndex]?.quantity ?? 1) > 0 || !('quantity' in (items[nextIndex] || {}))) break;
      }
      setActiveIndex(nextIndex);
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      if (!items.length) return;
      const item = items[activeIndex] || items[0];
      if (item && (!('quantity' in item) || Number(item.quantity ?? 0) > 0)) {
        onSelect(item);
      }
    }

  };

  const clearCustomer = () => {
    setSelectedCustomer(null);
    setCustomerSearch('');
    setShowCustomerDropdown(false);
    setErrorMsg('');
  };

  const clearProduct = () => {
    setSelectedProduct(null);
    setProductSearch('');
    setUnitPrice('');
    setPurchasePriceAtSale('');
    setStockAdjustment('');
    setQuantity(1);
    setManualFinancedBalance(null);
    setInstallmentSchedule([]);
    setScheduleMode('auto');
  };

  const resetInstallmentScheduleForItemChange = () => {
    if (!isInstallmentSale) return;
    setManualFinancedBalance(null);
    setScheduleMode('auto');
  };

  /* =========================================================
     CORE SALE CALCULATIONS
  ========================================================= */

  const subtotal = useMemo(() => {
    if (isCashSale || isInstallmentSale) return cashItems.reduce((sum, item) => sum + Number(item.quantity || 0) * Number(item.unitPrice || 0), 0);
    return Math.max(
      0,
      Number(quantity || 0) * Number(unitPrice || 0)
    );
  }, [isCashSale, isInstallmentSale, cashItems, quantity, unitPrice]);

  const finalTotal = useMemo(() => {
    const appliedDiscount = Math.min(Math.max(0, Number(discount || 0)), subtotal);
    return Math.max(
      0,
      subtotal - appliedDiscount
    );
  }, [subtotal, discount]);

  const appliedDiscount = Math.min(Math.max(0, Number(discount || 0)), subtotal);

  /* =========================================================
     INSTALLMENT CALCULATIONS
  ========================================================= */

  const calculationBaseAfterDownPayment = useMemo(() => {
    if (!isInstallmentSale) return 0;

    return Math.max(
      0,
      finalTotal - Number(downPayment || 0)
    );
  }, [
    isInstallmentSale,
    finalTotal,
    downPayment,
  ]);

  const markupAmount = useMemo(() => {
    if (!isInstallmentSale) return 0;

    const markupRate =
      Number(markupPercentage || 0) / 100;

    return Math.max(
      0,
      calculationBaseAfterDownPayment * markupRate
    );
  }, [
    isInstallmentSale,
    treatDownPaymentAsFirstInstallment,
    calculationBaseAfterDownPayment,
    finalTotal,
    markupPercentage,
  ]);

  const totalWithMarkup = useMemo(() => {
    if (!isInstallmentSale) {
      return finalTotal;
    }

    return Math.max(
      0,
      calculationBaseAfterDownPayment + Number(downPayment || 0) + markupAmount
    );
  }, [
    isInstallmentSale,
    treatDownPaymentAsFirstInstallment,
    calculationBaseAfterDownPayment,
    downPayment,
    finalTotal,
    markupAmount,
  ]);

  const calculatedFinancedBalance = useMemo(() => {
    if (!isInstallmentSale) return 0;

    return Math.max(
      0,
      totalWithMarkup - Number(downPayment || 0)
    );
  }, [
    isInstallmentSale,
    treatDownPaymentAsFirstInstallment,
    totalWithMarkup,
    downPayment,
  ]);

  const financedBalance = useMemo(() => {
    if (!isInstallmentSale) return 0;

    if (
      manualFinancedBalance !== null &&
      Number.isFinite(Number(manualFinancedBalance))
    ) {
      return Math.max(
        0,
        Number(manualFinancedBalance)
      );
    }

    return calculatedFinancedBalance;
  }, [
    isInstallmentSale,
    manualFinancedBalance,
    calculatedFinancedBalance,
  ]);

  const effectiveDownPayment = Math.max(0, Number(downPayment || 0));

  const ledgerCurrency = settings?.currency || 'PKR';
  const markupFormulaText = `(${formatMoney(finalTotal)} - ${formatMoney(downPayment)}) x ${markupPercentage}%`;
  const dealTotalFormulaText = `${formatMoney(downPayment)} + ${formatMoney(calculationBaseAfterDownPayment)} + ${formatMoney(markupAmount)}`;
  const downPaymentFormulaText = `Entered amount: ${formatMoney(effectiveDownPayment)}`;
  const financedBalanceFormulaText = manualFinancedBalance !== null
    ? 'Manually entered financed balance'
    : `${formatMoney(totalWithMarkup)} - ${formatMoney(effectiveDownPayment)}`;
  const averageInstallmentAmount = installmentSchedule.length ? financedBalance / installmentSchedule.length : 0;
  const totalPayableAfterMarkup = effectiveDownPayment + financedBalance;
  const totalPayableFormulaText = manualFinancedBalance !== null
    ? `${formatMoney(effectiveDownPayment)} + ${formatMoney(financedBalance)}`
    : `${formatMoney(finalTotal)} + ${formatMoney(markupAmount)}`;

  /* =========================================================
     INSTALLMENT COUNT
  ========================================================= */

  const getActualInstallmentCount = () => {
    const selectedCount = Math.max(
      1,
      Math.floor(
        Number(installmentDuration || 1)
      )
    );

    /*
      If Down Payment is installment #1,
      selected duration includes the down payment.

      Example:
      Selected = 12
      DP = #1
      Remaining schedule = 11
    */
    if (treatDownPaymentAsFirstInstallment) {
      return Math.max(
        0,
        selectedCount - 1
      );
    }

    return selectedCount;
  };

  /* =========================================================
     SCHEDULE BUILDER
  ========================================================= */

  const buildInstallmentSchedule = (
    financedAmount,
    count,
    saleDateValue = cashSaleDate
  ) => {
    const total = roundMoney(
      financedAmount
    );

    const installmentCount = Math.max(
      0,
      Number(count || 0)
    );

    if (
      installmentCount === 0 ||
      total <= 0
    ) {
      return [];
    }

    const baseAmount = roundMoney(
      total / installmentCount
    );

    const schedule = [];

    let distributed = 0;

    // Use the selected sale date as the schedule anchor. Construct from the
    // date parts so the browser timezone cannot shift the calendar day.
    const [saleDatePart] = String(saleDateValue || '').split('T');
    const [saleYear, saleMonth, saleDay] = saleDatePart
      .split('-')
      .map(Number);
    const anchorDate = saleYear && saleMonth && saleDay
      ? new Date(saleYear, saleMonth - 1, saleDay)
      : new Date();

    for (
      let index = 0;
      index < installmentCount;
      index++
    ) {
      /*
        Backend expects:

        DP first = schedule starts at #2
        DP not first = schedule starts at #1
      */
      const installmentNumber =
        treatDownPaymentAsFirstInstallment
          ? index + 2
          : index + 1;

      let amount;

      if (
        index === installmentCount - 1
      ) {
        amount = roundMoney(
          total - distributed
        );
      } else {
        amount = baseAmount;
      }

      distributed = roundMoney(
        distributed + amount
      );

      // Clamp end-of-month dates (e.g. Jan 31 -> Feb 28/29) instead of
      // allowing JavaScript to roll into the following month.
      const monthOffset = index + (treatDownPaymentAsFirstInstallment ? 1 : 0);
      const targetMonth = anchorDate.getMonth() + monthOffset;
      const targetYear = anchorDate.getFullYear() + Math.floor(targetMonth / 12);
      const normalizedMonth = targetMonth % 12;
      const lastDayOfMonth = new Date(targetYear, normalizedMonth + 1, 0).getDate();
      const dueDate = new Date(
        targetYear,
        normalizedMonth,
        Math.min(anchorDate.getDate(), lastDayOfMonth)
      );

      schedule.push({
        installmentNumber,
        amount,
        dueDate: formatDateInput(
          dueDate
        ),
      });
    }

    return schedule;
  };

  /* =========================================================
     AUTOMATIC SCHEDULE EFFECT
  ========================================================= */

  useEffect(() => {
    if (!isInstallmentSale) {
      setInstallmentSchedule([]);
      return;
    }

    if (scheduleMode !== 'auto') {
      return;
    }

    const count =
      getActualInstallmentCount();

    const newSchedule =
      buildInstallmentSchedule(
        financedBalance,
        count
      );

    setInstallmentSchedule(
      newSchedule
    );
  }, [
    isInstallmentSale,
    financedBalance,
    installmentDuration,
    treatDownPaymentAsFirstInstallment,
    scheduleMode,
    cashSaleDate,
  ]);

  /* =========================================================
     SCHEDULE TOTAL
  ========================================================= */

  const initialInstallmentNumber = treatDownPaymentAsFirstInstallment ? 2 : 1;
  const firstInstallmentAmount = Number(installmentSchedule.find((item) => Number(item.installmentNumber) === initialInstallmentNumber)?.amount || 0);
  const effectiveInitialInstallmentPaidAmount = Math.max(0, Number(initialInstallmentPaidAmount || 0));
  const hasInitialFirstInstallmentPayment = effectiveInitialInstallmentPaidAmount > 0;
  const firstInstallmentRemainingAfterInitialPayment = Math.max(0, roundMoney(firstInstallmentAmount - effectiveInitialInstallmentPaidAmount));
  const firstInstallmentOverpayment = Math.max(0, roundMoney(effectiveInitialInstallmentPaidAmount - firstInstallmentAmount));

  const effectiveInstallmentSchedule = useMemo(() => {
    const schedule = installmentSchedule.map((item) => ({ ...item }));
    if (!hasInitialFirstInstallmentPayment) return schedule;

    const firstIndex = schedule.findIndex((item) => Number(item.installmentNumber) === initialInstallmentNumber);
    const laterInstallments = schedule.filter((item) => Number(item.installmentNumber) > initialInstallmentNumber);
    if (firstIndex < 0 || laterInstallments.length === 0) return schedule;

    schedule[firstIndex].amount = roundMoney(effectiveInitialInstallmentPaidAmount);
    const targets = laterInstallments
      .map((item) => schedule.findIndex((scheduleItem) => Number(scheduleItem.installmentNumber) === Number(item.installmentNumber)))
      .filter((index) => index >= 0);

    if (firstInstallmentRemainingAfterInitialPayment > 0) {
      const centsToAdd = Math.round(firstInstallmentRemainingAfterInitialPayment * 100);
      const shareCents = Math.floor(centsToAdd / targets.length);
      const extraCents = centsToAdd % targets.length;
      targets.forEach((targetIndex, index) => {
        const increaseCents = shareCents + (index < extraCents ? 1 : 0);
        schedule[targetIndex].amount = roundMoney(Number(schedule[targetIndex].amount || 0) + increaseCents / 100);
      });
    } else if (firstInstallmentOverpayment > 0) {
      const remainingBalance = Math.max(0, roundMoney(financedBalance - effectiveInitialInstallmentPaidAmount));
      const remainingCents = Math.round(remainingBalance * 100);
      const shareCents = Math.floor(remainingCents / targets.length);
      const extraCents = remainingCents % targets.length;
      targets.forEach((targetIndex, index) => {
        schedule[targetIndex].amount = roundMoney((shareCents + (index < extraCents ? 1 : 0)) / 100);
      });
    }

    return schedule;
  }, [
    installmentSchedule,
    hasInitialFirstInstallmentPayment,
    firstInstallmentRemainingAfterInitialPayment,
    firstInstallmentOverpayment,
    effectiveInitialInstallmentPaidAmount,
    initialInstallmentNumber,
  ]);

  const paymentAdjustedRemainingInstallments =
    hasInitialFirstInstallmentPayment &&
    (firstInstallmentRemainingAfterInitialPayment > 0 || firstInstallmentOverpayment > 0) &&
    effectiveInstallmentSchedule.some((item) =>
      Number(item.installmentNumber) > initialInstallmentNumber
    );

  const scheduleTotal = useMemo(() => roundMoney(
    effectiveInstallmentSchedule.reduce((sum, item) => sum + Number(item?.amount || 0), 0)
  ), [effectiveInstallmentSchedule]);

  const scheduleDifference = useMemo(() => {
    return roundMoney(
      financedBalance -
        scheduleTotal
    );
  }, [
    financedBalance,
    scheduleTotal,
  ]);

  const scheduleIsBalanced =
    !isInstallmentSale ||
    Math.abs(scheduleDifference) < 0.01;

  /* =========================================================
     FINANCED BALANCE
  ========================================================= */

  const updateFinancedBalance = (value) => {
    const numericValue = Math.max(
      0,
      Number(value || 0)
    );

    if (
      numericValue >
      totalWithMarkup
    ) {
      setErrorMsg(
        'Financed balance cannot be greater than Total With Markup.'
      );
      return;
    }

    setErrorMsg('');
    setManualFinancedBalance(
      numericValue
    );
    setScheduleMode('manual');
  };

  const useAutomaticFinancedBalance = () => {
    setManualFinancedBalance(null);
    setErrorMsg('');
    setScheduleMode('auto');
  };

  /* =========================================================
     SCHEDULE EDITING
  ========================================================= */

  const updateInstallmentAmount = (
    index,
    value
  ) => {
    setScheduleMode('manual');

    setInstallmentSchedule(
      (previous) =>
        previous.map(
          (item, itemIndex) =>
            itemIndex === index
              ? {
                  ...item,
                  amount:
                    value === ''
                      ? ''
                      : Number(value),
                }
              : item
        )
    );
  };

  const updateInstallmentDate = (
    index,
    value
  ) => {
    setScheduleMode('manual');

    setInstallmentSchedule(
      (previous) =>
        previous.map(
          (item, itemIndex) =>
            itemIndex === index
              ? {
                  ...item,
                  dueDate: value,
                }
              : item
        )
    );

    setErrorMsg('');
  };

  /* =========================================================
     AUTOMATIC / MANUAL MODE
  ========================================================= */

  const switchToAutomaticSchedule = () => {
    setScheduleMode('auto');
    setManualFinancedBalance(null);
    setErrorMsg('');

    const count =
      getActualInstallmentCount();

    const newSchedule =
      buildInstallmentSchedule(
        calculatedFinancedBalance,
        count,
        cashSaleDate
      );

    setInstallmentSchedule(
      newSchedule
    );
  };

  const switchToManualSchedule = () => {
    setScheduleMode('manual');
    setErrorMsg('');

    /*
      Keep currently generated schedule.
      User can now change dates and amounts.
    */
    setInstallmentSchedule(
      (previous) => {
        if (previous.length > 0) {
          return previous;
        }

        const count =
          getActualInstallmentCount();

        return buildInstallmentSchedule(
          financedBalance,
          count,
          cashSaleDate
        );
      }
    );
  };

  const resetSchedule = () => {
    const count =
      getActualInstallmentCount();

    const newSchedule =
      buildInstallmentSchedule(
        calculatedFinancedBalance,
        count,
        cashSaleDate
      );

    setManualFinancedBalance(null);
    setScheduleMode('auto');
    setInstallmentSchedule(
      newSchedule
    );
    setErrorMsg('');
  };

  /* =========================================================
     BASIC VALUE HANDLERS
  ========================================================= */

  const handleUnitPriceChange = (
    value
  ) => {
    if (value === '') {
      setUnitPrice('');
      setManualFinancedBalance(null);
      setScheduleMode('auto');
      return;
    }
    setUnitPrice(
      Math.max(
        0,
        Number(value || 0)
      )
    );

    setManualFinancedBalance(null);
    setScheduleMode('auto');
  };

  const handleQuantityChange = (
    value
  ) => {
    if (value === '') {
      setQuantity('');
      setManualFinancedBalance(null);
      setScheduleMode('auto');
      return;
    }
    const stockLimit = Math.max(1, Number(selectedProduct?.quantity ?? 1) + Number(stockAdjustment || 0));
    setQuantity(
      Math.max(
        1,
        Math.min(stockLimit, Math.floor(Number(value || 1)))
      )
    );

    setManualFinancedBalance(null);
    setScheduleMode('auto');
  };

  const handleDiscountChange = (
    value
  ) => {
    if (value === '') {
      setDiscount('');
      setManualFinancedBalance(null);
      setScheduleMode('auto');
      return;
    }
    setDiscount(
      Math.max(
        0,
        Number(value || 0)
      )
    );

    setManualFinancedBalance(null);
    setScheduleMode('auto');
  };

  const handleDownPaymentChange = (value) => {
    setDownPayment(value === '' ? '' : Math.max(0, Number(value || 0)));
    setManualFinancedBalance(null);
    setScheduleMode('auto');
    setErrorMsg('');
  };

  const handleMarkupChange = (
    value
  ) => {
    if (value === '') {
      setMarkupPercentage('');
      setManualFinancedBalance(null);
      setScheduleMode('auto');
      return;
    }
    setMarkupPercentage(
      Math.max(
        0,
        Number(value || 0)
      )
    );

    setManualFinancedBalance(null);
    setScheduleMode('auto');
  };

  const handleInstallmentDurationChange = (
    value
  ) => {
    if (value === '') {
      setInstallmentDuration('');
      setScheduleMode('auto');
      return;
    }
    const numericValue =
      Math.max(
        1,
        Math.floor(
          Number(value || 1)
        )
      );

    setInstallmentDuration(
      numericValue
    );

    setScheduleMode('auto');
    setManualFinancedBalance(null);
    setErrorMsg('');
  };

  /* =========================================================
     SUBMIT
  ========================================================= */

  const handleSubmit = async (
    event
  ) => {
    event.preventDefault();

    setErrorMsg('');

    if (!isNewSale && !selectedBookId) {
      setErrorMsg('Select a book for an audit sale, or keep New Sale checked.');
      return;
    }

    const saleDateIso = pakistanDateTimeToIso(cashSaleDate);
    if (!saleDateIso) {
      setErrorMsg('Please enter a valid sale date and time.');
      return;
    }

    /* -------------------------------------------------------
       BASIC VALIDATION
    ------------------------------------------------------- */

    if (isInstallmentSale && !selectedCustomer) {
      setErrorMsg(
        'Please select a customer.'
      );
      return;
    }

    if ((isCashSale || isInstallmentSale) ? cashItems.length === 0 : !selectedProduct) {
      setErrorMsg(
        'Please select a product.'
      );
      return;
    }

    if (isCashSale || isInstallmentSale) {
      const invalidItem = cashItems.find((item) => {
        const itemQuantity = Number(item.quantity);
        const itemUnitPrice = Number(item.unitPrice);
        const itemStockAdjustment = Number(item.stockAdjustment || 0);
        return !Number.isInteger(itemQuantity) || itemQuantity <= 0 ||
          !Number.isFinite(itemUnitPrice) || itemUnitPrice < 0 ||
          !Number.isInteger(itemStockAdjustment);
      });
      if (invalidItem) {
        setErrorMsg('Check each product quantity, price, and stock change.');
        return;
      }
    }

    if (isCashSale && cashPaymentStatus === 'Partial') {
      const partialAmount = Number(cashDownPayment);
      if (!Number.isFinite(partialAmount) || partialAmount <= 0 || partialAmount > finalTotal) {
        setErrorMsg('Down payment must be greater than zero and cannot exceed the cash sale total.');
        return;
      }
    }

    if (
      Number(quantity || 0) <= 0
    ) {
      setErrorMsg(
        'Quantity must be greater than zero.'
      );
      return;
    }

    if (
      Number(unitPrice || 0) < 0
    ) {
      setErrorMsg(
        'Unit price cannot be negative.'
      );
      return;
    }

    if (
      Number(discount || 0) < 0
    ) {
      setErrorMsg(
        'Discount cannot be negative.'
      );
      return;
    }

    if (Number(discount || 0) > subtotal) {
      setErrorMsg('Overall discount cannot be greater than the sale subtotal.');
      return;
    }

    /* -------------------------------------------------------
       INSTALLMENT VALIDATION
    ------------------------------------------------------- */

    if (isInstallmentSale) {
      if (
        Number(installmentDuration || 0) <
        1
      ) {
        setErrorMsg(
          'Installment count must be at least 1.'
        );
        return;
      }

      if (
        Number(markupPercentage || 0) <
        0
      ) {
        setErrorMsg(
          'Markup percentage cannot be negative.'
        );
        return;
      }

      const dp =
        Number(
          effectiveDownPayment || 0
        );

      if (dp < 0) {
        setErrorMsg(
          'Down payment cannot be negative.'
        );
        return;
      }

      if (
        dp >
        Number(
          totalWithMarkup || 0
        )
      ) {
        setErrorMsg(
          'Down payment cannot be greater than Total With Markup.'
        );
        return;
      }

      if (initialPaymentMode === 'FirstInstallment' && effectiveInitialInstallmentPaidAmount > financedBalance) {
        setErrorMsg('First-installment payment cannot be greater than the financed balance.');
        return;
      }

      if (
        Number(financedBalance || 0) <
        0
      ) {
        setErrorMsg(
          'Financed balance cannot be negative.'
        );
        return;
      }

      if (
        Number(financedBalance || 0) >
        Number(totalWithMarkup || 0)
      ) {
        setErrorMsg(
          'Financed balance cannot be greater than Total With Markup.'
        );
        return;
      }

      /*
        If financed balance exists,
        schedule cannot be empty.
      */
      if (
        Number(financedBalance || 0) >
          0 &&
        effectiveInstallmentSchedule.length === 0
      ) {
        setErrorMsg(
          'Installment schedule is empty.'
        );
        return;
      }

      /* -----------------------------------------------------
         EXPECTED COUNT
      ----------------------------------------------------- */

      const expectedCount =
        getActualInstallmentCount();

      if (
        effectiveInstallmentSchedule.length !==
        expectedCount
      ) {
        setErrorMsg(
          `Installment schedule must contain exactly ${expectedCount} installments.`
        );
        return;
      }

      /* -----------------------------------------------------
         TOTAL BALANCE
      ----------------------------------------------------- */

      if (!scheduleIsBalanced) {
        setErrorMsg(
          `Installment schedule is not balanced. Difference: ${
            settings?.currency || 'PKR'
          } ${formatMoney(
            scheduleDifference
          )}`
        );
        return;
      }

      /* -----------------------------------------------------
         AMOUNT / DATE VALIDATION
      ----------------------------------------------------- */

      const invalidInstallment =
        effectiveInstallmentSchedule.find(
          (item) =>
            Number(item?.amount || 0) <
              0 ||
            !item?.dueDate ||
            !Number.isFinite(
              Number(item?.amount)
            )
        );

      if (invalidInstallment) {
        setErrorMsg(
          'Please check all installment amounts and due dates.'
        );
        return;
      }

      /* -----------------------------------------------------
         INSTALLMENT NUMBER VALIDATION
      ----------------------------------------------------- */

      const expectedStartingNumber =
        treatDownPaymentAsFirstInstallment
          ? 2
          : 1;

      const invalidInstallmentNumber =
        effectiveInstallmentSchedule.some(
          (item, index) =>
            Number(
              item?.installmentNumber
            ) !==
            expectedStartingNumber +
              index
        );

      if (
        invalidInstallmentNumber
      ) {
        setErrorMsg(
          'Installment numbers are invalid. Please reset the schedule.'
        );
        return;
      }

      /* -----------------------------------------------------
         DATE VALIDATION

         IMPORTANT:
         We intentionally do NOT force dates to be ascending.
         Same date / same month / gaps are allowed.
      ----------------------------------------------------- */

  const invalidDate =
  effectiveInstallmentSchedule.some((item) => {
    const value = String(
      item?.dueDate || ''
    ).trim();

    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
      return true;
    }

    const [year, month, day] =
      value.split('-').map(Number);

    const testDate = new Date(
      year,
      month - 1,
      day
    );

    return (
      testDate.getFullYear() !== year ||
      testDate.getMonth() !== month - 1 ||
      testDate.getDate() !== day
    );
  });

if (invalidDate) {
  setErrorMsg(
    'One or more installment dates are invalid.'
  );
  return;
}
    }

    /* =====================================================
       PAYLOAD
    ====================================================== */

    const cashReceivedAmount = !isCashSale
      ? 0
      : cashPaymentStatus === 'Paid'
        ? roundMoney(finalTotal)
        : cashPaymentStatus === 'Partial'
          ? roundMoney(cashDownPayment)
          : 0;

    const payload = {
      manualInvoiceNumber:
        manualInvoiceNumber
          ? manualInvoiceNumber.trim()
          : undefined,

      customer:
        selectedCustomer,

      product: isCashSale || isInstallmentSale ? cashItems[0]?.product : selectedProduct,
      ...((isCashSale || isInstallmentSale) ? { items: cashItems.map((item) => ({ product: item.product, quantity: Number(item.quantity), unitPrice: Number(item.unitPrice), purchasePriceAtSale: Number(item.purchasePriceAtSale ?? item.product.purchasePrice ?? 0), discount: 0, stockAdjustment: Math.trunc(Number(item.stockAdjustment || 0)) })) } : {}),

      quantity: isCashSale || isInstallmentSale ? cashItems.reduce((sum, item) => sum + Number(item.quantity), 0) : Number(quantity),

      unitPrice: isCashSale ? 0 : isInstallmentSale
        ? cashItems.reduce((sum, item) => sum + Number(item.quantity) * Number(item.unitPrice), 0) /
          Math.max(1, cashItems.reduce((sum, item) => sum + Number(item.quantity), 0))
        : Number(unitPrice),

      discount: Number(appliedDiscount),

      paymentType:
        paymentType,

      bookId: isNewSale ? undefined : selectedBookId,

      saleDate: saleDateIso,
      ...(isInstallmentSale ? { purchasePriceAtSale: Number(cashItems[0]?.purchasePriceAtSale ?? cashItems[0]?.product?.purchasePrice ?? 0) } : {}),

      paymentStatus: isCashSale
        ? cashReceivedAmount >= finalTotal ? 'Paid' : 'Unpaid'
        : (Number(effectiveDownPayment || 0) + (initialPaymentMode === 'FirstInstallment' ? effectiveInitialInstallmentPaidAmount : 0) >= Number(totalWithMarkup || 0) ? 'Paid' : 'Unpaid'),

      downPayment:
        isCashSale
          ? cashReceivedAmount
          : isInstallmentSale
          ? roundMoney(
              effectiveDownPayment
            )
          : 0,

      markupPercentage:
        isInstallmentSale
          ? roundMoney(
              markupPercentage
            )
          : 0,

      markupAmount:
        isInstallmentSale
          ? roundMoney(
              markupAmount
            )
          : 0,

      totalWithMarkup:
        isInstallmentSale
          ? roundMoney(
              totalWithMarkup
            )
          : roundMoney(
              finalTotal
            ),

      selectedInstallmentDuration:
        isInstallmentSale
          ? Number(
              installmentDuration
            )
          : 0,

      installmentDuration:
        isInstallmentSale
          ? Number(
              installmentDuration
            )
          : 0,

      treatDownPaymentAsFirstInstallment:
        isInstallmentSale
          ? Boolean(
              treatDownPaymentAsFirstInstallment
            )
          : false,

      initialPaymentType: isInstallmentSale
        ? (initialPaymentMode === 'FirstInstallment' ? 'FirstInstallment' : 'DownPayment')
        : 'None',

      initialInstallmentPaidAmount: isInstallmentSale && initialPaymentMode === 'FirstInstallment'
        ? roundMoney(effectiveInitialInstallmentPaidAmount)
        : 0,

      installmentSchedule:
        isInstallmentSale
          ? effectiveInstallmentSchedule.map(
              (item) => ({
                installmentNumber:
                  Number(
                    item.installmentNumber
                  ),

                amount:
                  roundMoney(
                    item.amount
                  ),

                dueDate:
  item.dueDate
    ? `${item.dueDate}T00:00:00.000Z`
    : null,
              })
            )
          : [],
    };

    /* =====================================================
       CREATE SALE
    ====================================================== */

    try {
      setIsSubmitting(true);

      const response = await api.post(
        '/sales',
        payload
      );

      const createdSale = response.data?.data?.sale || response.data?.sale || response.data?.data || {};
      const createdSaleId = createdSale._id || createdSale.id;
      if (createdSaleId) {
        setPrintPopup({ kind: 'invoice', recordId: createdSaleId });
      } else {
        toast.error('Sale was saved, but the invoice preview could not be opened.');
      }

      toast.success(
        isInstallmentSale
          ? 'Installment sale created successfully.'
          : 'Cash sale created successfully.'
      );


    } catch (error) {
      console.error(
        'Create sale error:',
        error
      );

      const message =
        error?.response?.data
          ?.message ||
        error?.response?.data
          ?.error ||
        'Unable to create sale.';

      setErrorMsg(message);
    } finally {
      setIsSubmitting(false);
    }
  };

  /* =========================================================
     DISPLAY VALUES
  ========================================================= */

  const customerName =
    selectedCustomer?.name ||
    selectedCustomer?.fullName ||
    selectedCustomer?.customerName ||
    'Customer';

  const customerPhone =
    selectedCustomer?.phone ||
    selectedCustomer?.mobile ||
    selectedCustomer?.mobileNumber ||
    '';

  const productName =
    selectedProduct?.name ||
    selectedProduct?.productName ||
    selectedProduct?.title ||
    'Product';

  /* =========================================================
     RENDER
  ========================================================= */

  return (
    <div className={`space-y-4 xl:space-y-3 animate-[pageEnter_0.45s_cubic-bezier(0.16,1,0.3,1)]`}>

      {/* =====================================================
          DARK HERO HEADER
      ====================================================== */}

      <section className={`relative shrink-0 overflow-hidden rounded-3xl bg-gradient-to-b from-[#080d1b] via-[#0b1020] to-[#060913] border border-white/[0.08] shadow-2xl shadow-blue-950/20 text-white no-print ${isInstallmentSale ? 'xl:rounded-2xl' : ''}`}>

        <div className="pointer-events-none absolute -top-32 -left-20 w-80 h-80 rounded-full bg-blue-600/20 blur-3xl animate-pulse" />

        <div className="pointer-events-none absolute -bottom-32 right-10 w-96 h-96 rounded-full bg-violet-600/20 blur-3xl" />

        <div className="relative z-10 p-5 sm:p-7">

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">

            <div className="flex items-center gap-3.5">

              <button
                type="button"
                onClick={() =>
                  navigate(
                    isInstallmentSale
                      ? '/installments'
                      : '/sales'
                  )
                }
                className="w-11 h-11 rounded-2xl bg-white/[0.08] hover:bg-white/[0.14] border border-white/[0.1] text-white flex items-center justify-center transition-all hover:scale-105 active:scale-95 shrink-0"
                title="Back"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>

              <div>

                <div className="flex items-center gap-2 mb-1">

                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-blue-500/10 border border-blue-400/20 text-[9px] font-black uppercase tracking-[0.16em] text-blue-300">

                    <Sparkles className="w-2.5 h-2.5 text-blue-400" />

                    Point of Sale

                  </span>

                  <span className="text-slate-600">
                    •
                  </span>

                  <span className="text-[9px] font-bold text-slate-400">
                    {checkoutMode} Checkout
                  </span>

                </div>

                <h1 className="text-xl sm:text-2xl lg:text-3xl font-black tracking-tight text-white">
                  New {checkoutMode} Sale Checkout
                </h1>

              </div>

            </div>

            <div className="flex items-center gap-3 self-start sm:self-auto">

              <div className="px-4 py-2 rounded-2xl bg-white/[0.06] border border-white/[0.08] text-right">

                <span className="text-[9px] uppercase font-black text-slate-400 block">
                  Net Total Payable
                </span>

                <p className="text-lg font-black text-emerald-400">
                  {settings?.currency || 'PKR'}{' '}
                  {formatMoney(finalTotal)}
                </p>

              </div>

            </div>

          </div>

        </div>

      </section>

      {/* =====================================================
          ERROR ALERT
      ====================================================== */}

      {errorMsg && (
        <div className="flex items-start gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs font-bold text-rose-800 animate-[pageEnter_0.2s_ease-out]">

          <AlertCircle
            size={18}
            className="text-rose-600 shrink-0 mt-0.5"
          />

          <div className="flex-1">
            {errorMsg}
          </div>

          <button
            type="button"
            onClick={() =>
              setErrorMsg('')
            }
            className="text-rose-500 hover:text-rose-700"
          >
            <X size={16} />
          </button>

        </div>
      )}

      {/* =====================================================
          MAIN CHECKOUT FORM
      ====================================================== */}

      <form
        onSubmit={handleSubmit}
        className={`grid min-w-0 grid-cols-1 gap-4 sm:gap-6 ${isInstallmentSale ? 'xl:grid-cols-[minmax(0,1fr)_minmax(300px,340px)] xl:items-start xl:gap-5' : 'xl:grid-cols-[minmax(0,1fr)_400px]'}`}
      >

        {/* ===================================================
            LEFT COLUMN
        ==================================================== */}

        <div className={`min-w-0 space-y-6 ${isInstallmentSale ? 'xl:space-y-5' : ''}`}>

          {/* =================================================
              INVOICE NUMBER
          ================================================== */}

          <section className="premium-card p-5 sm:p-6 space-y-3">

            <div className="flex items-center gap-2.5 pb-3 border-b border-slate-100">

              <div className="w-8 h-8 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
                <Receipt className="w-4 h-4" />
              </div>

              <h2 className="text-sm font-black text-slate-900">
                Custom Invoice Number
              </h2>

            </div>

            <div>

              <div className="relative">

                <Hash className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />

                <input
                  type="text"
                  value={manualInvoiceNumber}
                  onChange={(e) =>
                    setManualInvoiceNumber(
                      e.target.value
                    )
                  }
                  placeholder="Leave empty for automatic sequential generation..."
                  className="w-full h-11 border border-slate-200 rounded-xl pl-10 pr-4 text-xs sm:text-sm font-medium bg-slate-50 focus:bg-white focus:outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 transition-all"
                />

              </div>

            </div>

          </section>

          {/* =================================================
              BOOK SELECTION
          ================================================== */}

          <section className="premium-card p-4 sm:p-5 space-y-3">
            <div>
              <h2 className="text-sm font-black text-slate-900">Sale type</h2>
              <p className="mt-1 text-[10px] text-slate-400">Keep New Sale checked for live Dashboard data. For a completed old record, untick it and choose a book for Book Wise Audit.</p>
            </div>
            <label className="inline-flex items-center gap-2 text-xs font-black text-slate-800">
              <input
                type="checkbox"
                checked={isNewSale}
                onChange={(event) => {
                  const checked = event.target.checked;
                  setIsNewSale(checked);
                  if (checked) setSelectedBookId('');
                }}
                className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
              />
              New Sale (Live Dashboard)
            </label>
            {books.length > 0 ? (
              <select value={selectedBookId} disabled={isNewSale} required={!isNewSale} onChange={(event) => setSelectedBookId(event.target.value)} className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm font-semibold text-slate-800 outline-none focus:border-blue-500 disabled:cursor-not-allowed disabled:opacity-50 sm:max-w-md">
                <option value="">{isNewSale ? 'Book assignment disabled for new sale' : 'Select audit book'}</option>
                {books.map((book) => <option key={book._id} value={book._id}>{book.name}</option>)}
              </select>
            ) : (
              <div className="flex flex-wrap items-center gap-3 rounded-xl bg-slate-50 p-3 text-xs text-slate-600">
                <span>{isNewSale ? 'Book assignment is disabled for new sales.' : 'Create a book to save this as an audit sale.'}</span>
                <button type="button" onClick={() => navigate('/book-audit')} className="font-black text-indigo-700 underline underline-offset-2">Create a book</button>
              </div>
            )}
          </section>

          {/* =================================================
              CUSTOMER SEARCH
          ================================================== */}

          <section className="premium-card p-5 sm:p-6 space-y-3">

            <div className="flex items-center justify-between pb-3 border-b border-slate-100">

              <div className="flex items-center gap-2.5">

                <div className="w-8 h-8 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
                  <User className="w-4 h-4" />
                </div>

                <div>

                  <h2 className="text-sm font-black text-slate-900">
                    {isInstallmentSale ? 'Step 1 · Customer' : 'Customer Selection (Optional)'}{' '}
                    {isInstallmentSale && <span className="text-rose-500">*</span>}
                  </h2>

                  <p className="text-[10px] text-slate-400">
                    {isInstallmentSale ? 'Select a customer for this installment sale.' : 'Optional: select a customer, or leave blank for a walk-in cash sale.'}
                  </p>

                </div>

              </div>

              <div className="flex shrink-0 items-center gap-3">
                <button type="button" onClick={() => setShowNewCashCustomerForm((open) => !open)} className="rounded-lg bg-indigo-50 px-3 py-2 text-xs font-black text-indigo-700 hover:bg-indigo-100">{showNewCashCustomerForm ? 'Cancel' : '+ Add Customer'}</button>
                {selectedCustomer && <button type="button" onClick={clearCustomer} className="text-xs font-black text-rose-500 hover:text-rose-700">Clear Selection</button>}
              </div>

            </div>

            {showNewCashCustomerForm && (
              <div className="rounded-2xl border border-indigo-200 bg-indigo-50/40 p-4 space-y-3">
                <div><h3 className="text-sm font-black text-slate-900">Add customer to this sale</h3><p className="mt-1 text-[10px] text-slate-500">The customer will be saved to your customer list and selected for this sale.</p></div>
                <div className="grid gap-3 sm:grid-cols-2">
                  {[
                    ['fullName', 'Customer name'],
                    ['fatherName', 'Father name'],
                    ['mobileNumber', 'Mobile number'],
                    ['cnic', 'CNIC'],
                    ['address', 'Address'],
                    ['city', 'City'],
                    ['referredBy', 'Customer reference / referred by'],
                  ].map(([key, label]) => (
                    <label key={key} className={`block text-[10px] font-bold text-slate-600 ${key === 'address' || key === 'referredBy' ? 'sm:col-span-2' : ''}`}>{label}
                      <input type="text" inputMode={key === 'mobileNumber' || key === 'cnic' ? 'numeric' : undefined} maxLength={key === 'cnic' ? 15 : key === 'mobileNumber' ? 12 : undefined} placeholder={key === 'cnic' ? '12345-1234567-1' : key === 'mobileNumber' ? '0300-1234567' : ''} value={newCashCustomer[key]} onChange={(event) => setNewCashCustomer((current) => {
                        let value = event.target.value;
                        if (key === 'cnic') value = formatCnicSearchInput(value);
                        if (key === 'mobileNumber') {
                          const digits = value.replace(/\D/g, '').slice(0, 11);
                          value = digits.length > 4 ? `${digits.slice(0, 4)}-${digits.slice(4)}` : digits;
                        }
                        return { ...current, [key]: value };
                      })} className="mt-1 h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-800 outline-none focus:border-indigo-500" />
                    </label>
                  ))}
                </div>
                <button type="button" disabled={savingCashCustomer} onClick={handleCreateCashCustomer} className="rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-black text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60">{savingCashCustomer ? 'Saving customer…' : 'Save & Select Customer'}</button>
              </div>
            )}

            <div className="relative z-30">

              <div className="relative">

                <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />

                <input
                  type="text"
                  value={customerSearch}
                  onChange={(e) => {
                    setSelectedCustomer(null);
                    setCustomerSearch(
                      formatCnicSearchInput(
                        e.target.value
                      )
                    );
                    setActiveCustomerIndex(0);

                    setShowCustomerDropdown(
                      Boolean(e.target.value.trim())
                    );
                  }}
                  onFocus={() => setShowCustomerDropdown(Boolean(customerSearch.trim()))}
                  autoComplete="off"
                  aria-label="Search customers by name, phone, CNIC, or customer ID"
                  onKeyDown={(e) => handlePickerKeyDown(e, filteredCustomers, activeCustomerIndex, setActiveCustomerIndex, handleSelectCustomer)}
                  placeholder="Search by name, phone or CNIC (dashes auto)..."
                  className="w-full h-11 border border-slate-200 rounded-xl pl-10 pr-10 text-xs sm:text-sm font-medium bg-slate-50 focus:bg-white focus:outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 transition-all"
                />

                <ChevronDown className="absolute right-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />

              </div>

              {showCustomerDropdown && customerSearch.trim() && (
                <>

                  <div
                    className="fixed inset-0 z-20"
                    onMouseDown={() =>
                      setShowCustomerDropdown(
                        false
                      )
                    }
                  />

                  <div className="absolute left-0 right-0 top-full z-40 mt-2 max-h-72 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-2 shadow-2xl custom-scrollbar animate-[pageEnter_0.2s_ease-out]">

                    {filteredCustomers.length === 0 ? (

                      <div className="p-5 text-center text-xs text-slate-400 font-bold">
                        No customer found matching criteria.
                      </div>

                    ) : (

                      filteredCustomers.map(
                        (customer, index) => (
                          <button
                            key={
                              customer?._id ||
                              customer?.id
                            }
                            type="button"
                            onMouseDown={(e) =>
                              e.preventDefault()
                            }
                            onClick={() =>
                              handleSelectCustomer(
                                customer
                              )
                            }
                            className={`flex w-full items-start gap-3 rounded-xl p-3 text-left transition border ${index === activeCustomerIndex ? 'bg-indigo-50 border-indigo-200' : 'border-transparent hover:bg-slate-50 hover:border-slate-200'}`}
                          >

                            <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
                              <User className="w-4 h-4" />
                            </div>

                            <div className="min-w-0 flex-1">

                              <p className="font-black text-xs text-slate-900 truncate">
                                {customer?.name ||
                                  customer?.fullName ||
                                  customer?.customerName ||
                                  'Unnamed Customer'}
                              </p>

                              <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[10px] text-slate-500">
                                <span>Mobile: {customer?.phone || customer?.mobile || customer?.mobileNumber || '—'}</span>
                                <span>CNIC: {customer?.cnic || customer?.cnicNumber || '—'}</span>
                                {customer?.fatherName && <span>Father: {customer.fatherName}</span>}
                                {customer?.customerId && <span>ID: {customer.customerId}</span>}
                                {customer?.city && <span>City: {customer.city}</span>}
                              </div>

                            </div>

                          </button>
                        )
                      )

                    )}

                  </div>

                </>
              )}

            </div>

            {selectedCustomer && (
              <div className="mt-3 min-w-0 p-3.5 rounded-2xl bg-indigo-50/60 border border-indigo-100 flex flex-wrap items-start justify-between gap-3">

                <div className="min-w-0 flex-1">

                  <span className="text-[9px] uppercase font-black tracking-wider text-indigo-500">
                    Selected Customer
                  </span>

                  <p className="break-words font-black text-xs text-slate-900 mt-0.5">
                    {customerName}
                  </p>
                  <p className="break-all text-[10px] text-slate-500 mt-1">
                    CNIC: {selectedCustomer?.cnic || selectedCustomer?.cnicNumber || '—'}
                    {selectedCustomer?.fatherName ? ` · Father: ${selectedCustomer.fatherName}` : ''}
                  </p>

                </div>

                <div className="min-w-0 max-w-full shrink text-left sm:text-right">

                  <span className="text-[9px] uppercase font-black tracking-wider text-slate-400">
                    Mobile
                  </span>

                  <p className="break-all font-bold text-xs text-slate-700 mt-0.5">
                    {customerPhone || '—'}
                  </p>

                </div>

              </div>
            )}

          </section>

          {/* =================================================
              PRODUCT SEARCH
          ================================================== */}

          <section className="premium-card p-5 sm:p-6 space-y-3">

            <div className="flex items-center justify-between pb-3 border-b border-slate-100">

              <div className="flex items-center gap-2.5">

                <div className="w-8 h-8 rounded-xl bg-violet-50 text-violet-600 flex items-center justify-center">
                  <Package className="w-4 h-4" />
                </div>

                <div>

                  <h2 className="text-sm font-black text-slate-900">
                    {isInstallmentSale ? 'Step 2 · Products and prices' : 'Inventory Product'}{' '}
                    <span className="text-rose-500">
                      *
                    </span>
                  </h2>

                  <p className="text-[10px] text-slate-400">
                    {isInstallmentSale ? 'Add one or more products to this installment sale.' : 'Select product item from shop warehouse'}
                  </p>

                </div>

              </div>

              {selectedProduct && (
                <button
                  type="button"
                  onClick={clearProduct}
                  className="text-xs font-black text-rose-500 hover:text-rose-700"
                >
                  Clear Selection
                </button>
              )}

            </div>

            <div className="relative z-30">

              <div className="relative">

                <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />

                <input
                  ref={productSearchInputRef}
                  type="text"
                  value={productSearch}
                  onChange={(e) => {
                    positionProductDropdown();
                    setProductSearch(
                      e.target.value
                    );
                    setActiveProductIndex(0);

                    setShowProductDropdown(
                      Boolean(e.target.value.trim())
                    );
                  }}
                  onFocus={() => {
                    positionProductDropdown();
                    setShowProductDropdown(Boolean(productSearch.trim()));
                  }}
                  autoComplete="off"
                  aria-label="Search products by name, brand, model, SKU, or serial number"
                  onKeyDown={(e) => handlePickerKeyDown(e, filteredProducts, activeProductIndex, setActiveProductIndex, handleSelectProduct)}
                  placeholder="Search by product, brand, model, SKU, IMEI or serial..."
                  className="w-full h-11 border border-slate-200 rounded-xl pl-10 pr-10 text-xs sm:text-sm font-medium bg-slate-50 focus:bg-white focus:outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 transition-all"
                />

                <ChevronDown className="absolute right-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />

              </div>

              {showProductDropdown && productSearch.trim() && (
                <>

                  <div
                    className="fixed inset-0 z-20"
                    onMouseDown={() =>
                      setShowProductDropdown(
                        false
                      )
                    }
                  />

                  <div style={{ maxHeight: `${productDropdownMaxHeight}px` }} className={`absolute left-0 right-0 z-40 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-2 shadow-2xl custom-scrollbar animate-[pageEnter_0.2s_ease-out] ${productDropdownPlacement === 'above' ? 'bottom-full mb-2' : 'top-full mt-2'}`}>

                    {filteredProducts.length === 0 ? (

                      <div className="p-5 text-center text-xs text-slate-400 font-bold">
                        No product found in stock.
                      </div>

                    ) : (

                      filteredProducts.map(
                        (product, index) => (
                          <button
                            key={
                              product?._id ||
                              product?.id
                            }
                            type="button"
                            onMouseDown={(e) =>
                              e.preventDefault()
                            }
                            onClick={() =>
                              handleSelectProduct(
                                product
                              )
                            }
                            className={`flex w-full items-start gap-3 rounded-xl p-3 text-left transition border disabled:cursor-not-allowed disabled:opacity-60 ${index === activeProductIndex ? 'bg-violet-50 border-violet-200' : 'border-transparent hover:bg-slate-50 hover:border-slate-200'}`}
                          >

                            <div className="w-8 h-8 rounded-lg bg-violet-50 text-violet-600 flex items-center justify-center shrink-0">
                              <Package className="w-4 h-4" />
                            </div>

                            <div className="min-w-0 flex-1">

                              <p className="font-black text-xs text-slate-900 truncate">
                                {product?.name ||
                                  product?.productName ||
                                  product?.title ||
                                  'Unnamed Item'}
                              </p>
                              {(isCashSale || isInstallmentSale) && cashItems.some((item) => String(item.product?._id || item.product?.id) === String(product?._id || product?.id)) && (
                                <span className="mt-1 inline-flex rounded-full bg-emerald-100 px-2 py-0.5 text-[9px] font-black uppercase tracking-wide text-emerald-700">Selected · select again to add one</span>
                              )}
                              <p className="text-[10px] font-semibold text-slate-600 mt-0.5 truncate">
                                {[product?.brand, product?.model, product?.category].filter(Boolean).join(' · ')}
                              </p>

                              <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-[10px] text-slate-500">
                                <span>Brand: {product?.brand || '—'}</span>
                                <span>Model: {product?.model || '—'}</span>
                                <span>SKU: {product?.sku || product?.productCode || product?.code || '—'}</span>
                                <span className={`rounded-full px-2 py-0.5 font-bold ${Number(product?.quantity ?? 0) <= 0 ? 'bg-rose-100 text-rose-700' : Number(product?.quantity ?? 0) <= Number(product?.minStockLevel ?? 5) ? 'bg-amber-100 text-amber-700' : 'bg-emerald-100 text-emerald-700'}`}>
                                  {Number(product?.quantity ?? 0) <= 0 ? 'Out of stock' : Number(product?.quantity ?? 0) <= Number(product?.minStockLevel ?? 5) ? `Low stock · ${Number(product.quantity)} left` : `In stock · ${Number(product.quantity)} available`}
                                </span>
                                {product?.imei && <span>IMEI: {product.imei}</span>}
                                {product?.serialNumber && <span>Serial: {product.serialNumber}</span>}
                                {product?.chassisNumber && <span>Chassis: {product.chassisNumber}</span>}
                                <span className="font-bold text-violet-700">
                                  Price: {settings?.currency || 'PKR'} {formatMoney(product?.salePrice ?? product?.sellingPrice ?? 0)}
                                </span>
                                {product?.warrantyPeriod && <span>Warranty: {product.warrantyPeriod}</span>}
                              </div>

                            </div>

                          </button>
                        )
                      )

                    )}

                  </div>

                </>
              )}

            </div>

            {selectedProduct && (
              <div className="mt-3 min-w-0 p-3.5 rounded-2xl bg-violet-50/60 border border-violet-100 flex flex-wrap items-start justify-between gap-3">

                <div className="min-w-0 flex-1">

                  <span className="text-[9px] uppercase font-black tracking-wider text-violet-600">
                    Selected Product
                  </span>

                  <p className="break-words font-black text-xs text-slate-900 mt-0.5">
                    {productName}
                  </p>
                  <p className="break-words text-[10px] text-slate-500 mt-1">
                    {[selectedProduct?.brand, selectedProduct?.model, selectedProduct?.category, selectedProduct?.sku ? `SKU ${selectedProduct.sku}` : ''].filter(Boolean).join(' · ')}
                  </p>
                  <p className="break-words text-[10px] text-slate-500 mt-0.5">
                    Available stock: {Number(selectedProduct?.quantity ?? 0)}
                    {selectedProduct?.warrantyPeriod ? ` · Warranty: ${selectedProduct.warrantyPeriod}` : ''}
                  </p>
                  {isInstallmentSale && <label className="mt-2 block text-[10px] font-bold text-slate-600">Stock change (+ add / - remove)
                    <input type="number" min={-Number(selectedProduct?.quantity || 0)} step="1" value={stockAdjustment} onChange={(event) => {
                      if (event.target.value === '') {
                        setStockAdjustment('');
                        return;
                      }
                      const nextAdjustment = Math.trunc(Number(event.target.value) || 0);
                      setStockAdjustment(nextAdjustment);
                      const maxQuantity = Math.max(1, Number(selectedProduct?.quantity || 0) + nextAdjustment);
                      setQuantity((current) => Math.min(Number(current || 1), maxQuantity));
                      setManualFinancedBalance(null);
                      setScheduleMode('auto');
                    }} className="mt-1 h-9 w-full max-w-xs rounded-lg border border-slate-200 bg-white px-3 text-xs font-bold text-slate-800 outline-none focus:border-blue-500" />
                  </label>}
                  <p className="break-all text-[10px] text-slate-500 mt-0.5">
                    {selectedProduct?.imei ? `IMEI: ${selectedProduct.imei}` : ''}
                    {selectedProduct?.serialNumber ? `${selectedProduct?.imei ? ' · ' : ''}Serial: ${selectedProduct.serialNumber}` : ''}
                    {selectedProduct?.chassisNumber ? `${selectedProduct?.imei || selectedProduct?.serialNumber ? ' · ' : ''}Chassis: ${selectedProduct.chassisNumber}` : ''}
                  </p>

                </div>

                <div className="min-w-0 max-w-full shrink text-left sm:text-right">

                  <span className="text-[9px] uppercase font-black tracking-wider text-slate-400">
                    Unit Price
                  </span>

                  <p className="break-words font-black text-xs text-slate-900 mt-0.5">
                    {settings?.currency ||
                      'PKR'}{' '}
                    {formatMoney(
                      unitPrice
                    )}
                  </p>

                </div>

              </div>
            )}



            {(isCashSale || isInstallmentSale) && cashItems.length > 0 && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <h3 className="text-xs font-black text-emerald-800">Selected products</h3>
                  <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-bold text-emerald-700">{cashItems.length} item{cashItems.length === 1 ? '' : 's'}</span>
                </div>
                <div className="space-y-2">
                  {cashItems.map((item) => (
                    <div key={String(item.product._id || item.product.id)} className="flex min-w-0 items-center justify-between gap-3 rounded-lg bg-white px-3 py-2">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-bold text-slate-800">{item.product.name || item.product.productName}</p>
                        <p className="mt-0.5 truncate text-[10px] text-slate-500">{[item.product.brand, item.product.model, item.product.category].filter(Boolean).join(' · ') || 'Product'}</p>
                        {[item.product.sku, item.product.imei, item.product.serialNumber, item.product.chassisNumber].some(Boolean) && <p className="mt-0.5 break-all text-[10px] text-slate-500">{[item.product.sku && `SKU: ${item.product.sku}`, item.product.imei && `IMEI: ${item.product.imei}`, item.product.serialNumber && `Serial: ${item.product.serialNumber}`, item.product.chassisNumber && `Chassis: ${item.product.chassisNumber}`].filter(Boolean).join(' · ')}</p>}
                        <p className="mt-1 text-[10px] font-bold text-slate-600">Current inventory stock: {Number(item.product.quantity ?? 0)}</p>
                        <label className="mt-2 block text-[10px] font-bold text-slate-600">Stock change (+ add / - remove)
                          <input type="number" min={-Number(item.product.quantity || 0)} step="1" value={item.stockAdjustment ?? ''} onChange={(event) => {
                            if (event.target.value === '') {
                              setCashItems((items) => items.map((entry) => String(entry.product._id || entry.product.id) === String(item.product._id || item.product.id) ? { ...entry, stockAdjustment: '' } : entry));
                              return;
                            }
                            const stockAdjustment = Math.trunc(Number(event.target.value) || 0);
                            const maxSaleQuantity = Math.max(1, Number(item.product.quantity || 0) + stockAdjustment);
                            setCashItems((items) => items.map((entry) => String(entry.product._id || entry.product.id) === String(item.product._id || item.product.id)
                              ? { ...entry, stockAdjustment, quantity: Math.min(Number(entry.quantity || 1), maxSaleQuantity) }
                              : entry));
                          }} className="mt-1 h-9 w-full max-w-xs rounded-lg border border-slate-200 bg-white px-3 text-xs font-bold text-slate-800 outline-none focus:border-blue-500" />
                        </label>
                        <label className="mt-2 block text-[10px] font-bold text-slate-600">Purchase price ({settings?.currency || 'PKR'})
                          <input type="number" min="0" step="0.01" value={item.purchasePriceAtSale ?? ''} onChange={(event) => {
                            const purchasePriceAtSale = event.target.value === '' ? '' : Math.max(0, Number(event.target.value));
                            setCashItems((items) => items.map((entry) => String(entry.product._id || entry.product.id) === String(item.product._id || item.product.id)
                              ? { ...entry, purchasePriceAtSale }
                              : entry));
                          }} className="mt-1 h-9 w-full max-w-xs rounded-lg border border-slate-200 bg-white px-3 text-xs font-bold text-slate-800 outline-none focus:border-blue-500" />
                        </label>
                        <label className="mt-2 block text-[10px] font-bold text-slate-600">Selling price per unit ({settings?.currency || 'PKR'})
                          <input type="number" min="0" step="0.01" value={item.unitPrice} onChange={(event) => {
                            resetInstallmentScheduleForItemChange();
                            const unitPrice = event.target.value === '' ? '' : Math.max(0, Number(event.target.value));
                            setCashItems((items) => items.map((entry) => String(entry.product._id || entry.product.id) === String(item.product._id || item.product.id)
                              ? { ...entry, unitPrice }
                              : entry));
                          }} className="mt-1 h-9 w-full max-w-xs rounded-lg border border-slate-200 bg-white px-3 text-xs font-bold text-slate-800 outline-none focus:border-blue-500" />
                        </label>
                        <p className="mt-1 text-[10px] font-black text-emerald-700">
                          Line total: {settings?.currency || 'PKR'} {formatMoney(Number(item.quantity || 0) * Number(item.unitPrice || 0))}
                        </p>
                      </div>
                      <button type="button" onClick={() => { resetInstallmentScheduleForItemChange(); setCashItems((items) => items.filter((entry) => String(entry.product._id || entry.product.id) !== String(item.product._id || item.product.id))); }} className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-rose-500 hover:bg-rose-50 hover:text-rose-700" aria-label={`Remove ${item.product.name || item.product.productName}`} title="Remove product">
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>

          {(isCashSale || isInstallmentSale) && (
            <section className="premium-card min-w-0 p-4 sm:p-6 space-y-4 animate-[pageEnter_0.3s_ease-out]">
              <div className="flex items-center gap-2.5 border-b border-slate-100 pb-3">
                <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600"><Calculator className="h-4 w-4" /></div>
                <h2 className="text-sm font-black text-slate-900">Quantity &amp; Overall Discount</h2>
              </div>
              {cashItems.length === 0 ? <p className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-4 text-center text-xs font-semibold text-slate-400">Select a product above to set its quantity.</p> : (
                <div className="space-y-3">
                  {cashItems.map((item) => {
                    const id = String(item.product._id || item.product.id);
                    const maxQuantity = Math.max(1, Number(item.product.quantity || 0) + Number(item.stockAdjustment || 0));
                    return <div key={id} className="grid min-w-0 grid-cols-1 gap-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-3 sm:grid-cols-[1fr_auto] sm:items-end sm:p-4">
                      <label className="block text-[10px] font-bold text-slate-500">Quantity<input type="number" min="1" max={maxQuantity} step="1" value={item.quantity} onChange={(event) => { resetInstallmentScheduleForItemChange(); const rawValue = event.target.value; const quantity = rawValue === '' ? '' : Math.max(1, Math.min(maxQuantity, Math.floor(Number(rawValue) || 1))); setCashItems((items) => items.map((entry) => String(entry.product._id || entry.product.id) === id ? { ...entry, quantity } : entry)); }} className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm font-bold text-slate-800 outline-none focus:border-blue-500" /></label>
                      <button type="button" onClick={() => { resetInstallmentScheduleForItemChange(); setCashItems((items) => items.filter((entry) => String(entry.product._id || entry.product.id) !== id)); }} className="inline-flex h-10 items-center justify-center gap-1 rounded-xl px-3 text-xs font-bold text-rose-600 hover:bg-rose-50" aria-label="Remove product"><X className="h-4 w-4" /><span className="sm:hidden">Remove</span></button>
                    </div>;
                  })}
                </div>
              )}
              <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] sm:items-end">
                <label className="block text-xs font-bold text-slate-700">Overall Discount ({settings?.currency || 'PKR'})
                  <input type="number" min="0" max={subtotal} step="0.01" value={discount} onChange={(event) => handleDiscountChange(event.target.value)} placeholder="Enter sale discount" className="mt-1.5 h-11 w-full rounded-xl border border-rose-200 bg-white px-4 text-sm font-bold text-rose-600 outline-none focus:border-rose-400" />
                </label>
                <p className="rounded-xl bg-rose-50 px-4 py-3 text-xs font-black text-slate-700">Overall discount: <span className="text-rose-600">-{settings?.currency || 'PKR'} {formatMoney(appliedDiscount)}</span> · Net sale total: <span className="text-slate-900">{settings?.currency || 'PKR'} {formatMoney(finalTotal)}</span></p>
              </div>
            </section>
          )}
          <section className="premium-card p-4 sm:p-5 space-y-3">
            <div>
              <h2 className="text-sm font-black text-slate-900">Sale date &amp; time</h2>
              <p className="mt-1 text-xs text-slate-500">Time is set automatically when this form opens. You can change the date.</p>
            </div>
            <div className="flex flex-wrap gap-3">
              <label className="text-xs font-bold text-slate-700">Date (DD-MMM-YYYY)
                <DateInput required value={saleDateInput} onChange={(event) => setSaleDateInput(event.target.value)} className="mt-1 flex h-11 w-40 rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm font-semibold text-slate-800 focus-within:border-blue-500" />
              </label>
              <div className="text-xs font-bold text-slate-700">Time (automatic)
                <div className="mt-1 flex h-11 items-center rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm font-semibold text-slate-800">{saleTimeDisplay}</div>
              </div>
            </div>
            <p className="mt-1 text-[10px] text-slate-400">Date and time use Pakistan Standard Time (PKT, UTC+5).</p>
          </section>

          {isCashSale && (
            <section className="premium-card p-4 sm:p-5 space-y-3">
              <div>
                <h2 className="text-sm font-black text-slate-900">Cash Payment</h2>
                <p className="mt-1 text-xs text-slate-500">Record full payment, a down payment, or leave the sale fully unpaid.</p>
              </div>
              <div className="grid grid-cols-1 gap-2 min-[420px]:grid-cols-3 sm:gap-3">
                {[
                  { value: 'Paid', label: 'Paid in Full' },
                  { value: 'Partial', label: 'Down Payment' },
                  { value: 'Unpaid', label: 'Unpaid' },
                ].map(({ value, label }) => (
                  <button key={value} type="button" aria-pressed={cashPaymentStatus === value} onClick={() => setCashPaymentStatus(value)} className={`rounded-xl border px-3 py-3 text-sm font-black transition ${cashPaymentStatus === value ? value === 'Paid' ? 'border-emerald-500 bg-emerald-50 text-emerald-700 ring-2 ring-emerald-500/20' : value === 'Partial' ? 'border-indigo-500 bg-indigo-50 text-indigo-700 ring-2 ring-indigo-500/20' : 'border-rose-500 bg-rose-50 text-rose-700 ring-2 ring-rose-500/20' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'}`}>
                    {label}
                  </button>
                ))}
              </div>
              {cashPaymentStatus === 'Partial' && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="block text-xs font-bold text-slate-600">
                    Down payment received now ({settings?.currency || 'PKR'})
                    <input type="number" min="0.01" max={finalTotal} step="0.01" value={cashDownPayment} onChange={(event) => setCashDownPayment(event.target.value)} placeholder="Enter amount received" className="mt-1.5 h-11 w-full rounded-xl border border-indigo-200 bg-white px-3 text-sm font-black text-slate-800 outline-none focus:border-indigo-500" />
                  </label>
                  <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs font-bold text-amber-800">
                    Remaining cash: {formatMoney(Math.max(0, finalTotal - Number(cashDownPayment || 0)))}. It will appear in Remaining Cash until collected.
                  </div>
                </div>
              )}
            </section>
          )}

          {/* =================================================
              PRICING & QUANTITY
          ================================================== */}

          {!isCashSale && selectedProduct && <section className={`premium-card min-w-0 p-4 sm:p-6 shadow-sm space-y-4 ${isInstallmentSale ? 'overflow-hidden' : ''}`}>

            <div className="flex items-center gap-2.5 pb-3 border-b border-slate-100">

              <div className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
                <Calculator className="w-4 h-4" />
              </div>

              <h2 className="text-sm font-black text-slate-900">
                Pricing & Quantities
              </h2>

            </div>

            <div className={`grid min-w-0 grid-cols-1 gap-4 ${isInstallmentSale ? 'md:grid-cols-2 2xl:grid-cols-3' : 'sm:grid-cols-3'}`}>

              {/* UNIT PRICE */}

              <div>

                <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 mb-1.5">
                  Unit Price (
                  {settings?.currency ||
                    'PKR'}
                  )
                </label>

                <input
                  type="number"
                  min="0"
                  value={unitPrice}
                  onChange={(e) =>
                    handleUnitPriceChange(
                      e.target.value
                    )
                  }
                  className="w-full h-11 border border-slate-200 rounded-xl px-4 text-xs sm:text-sm font-bold bg-slate-50 focus:bg-white focus:outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 transition-all"
                />

              </div>

              {/* PURCHASE PRICE SNAPSHOT */}

              <div>
                <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 mb-1.5">
                  Purchase Price ({settings?.currency || 'PKR'})
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={purchasePriceAtSale}
                  onChange={(event) => setPurchasePriceAtSale(event.target.value === '' ? '' : Math.max(0, Number(event.target.value)))}
                  className="w-full h-11 border border-slate-200 rounded-xl px-4 text-xs sm:text-sm font-bold bg-slate-50 focus:bg-white focus:outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 transition-all"
                />
                <p className="mt-1 text-[9px] text-slate-400">Saved for this sale and Book-wise Audit only.</p>
              </div>

              {/* QUANTITY */}

              <div>

                <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 mb-1.5">
                  Quantity
                </label>

                <div className="flex items-center h-11 border border-slate-200 rounded-xl overflow-hidden bg-slate-50">

                  <button
                    type="button"
                    onClick={() =>
                      handleQuantityChange(
                        Math.max(
                          1,
                          Number(quantity) -
                            1
                        )
                      )
                    }
                    className="w-10 h-full flex items-center justify-center hover:bg-slate-200/70 transition-colors text-slate-600"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>

                  <input
                    type="number"
                    min="1"
                    max={Math.max(1, Number(selectedProduct?.quantity ?? 1) + Number(stockAdjustment || 0))}
                    value={quantity}
                    onChange={(e) =>
                      handleQuantityChange(
                        e.target.value
                      )
                    }
                    className="flex-1 h-full text-center bg-transparent text-xs sm:text-sm font-black text-slate-800 outline-none"
                  />

                  <button
                    type="button"
                    onClick={() =>
                      handleQuantityChange(
                        Number(quantity) +
                          1
                      )
                    }
                    disabled={Number(quantity) >= Number(selectedProduct?.quantity ?? 1) + Number(stockAdjustment || 0)}
                    className="w-10 h-full flex items-center justify-center hover:bg-slate-200/70 transition-colors text-slate-600 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>

                </div>

              </div>

            </div>

          </section>}

          {/* =================================================
              INSTALLMENT CONFIGURATION
          ================================================== */}

          {isInstallmentSale && (

            <section className="premium-card min-w-0 overflow-hidden p-4 sm:p-6 space-y-5 border-l-4 border-l-amber-400 animate-[pageEnter_0.3s_ease-out]">

              {/* HEADER */}

              <div className="flex min-w-0 flex-col sm:flex-row sm:items-start justify-between gap-3 pb-3 border-b border-slate-100">

                <div className="flex min-w-0 items-start gap-2.5">

                  <div className="w-8 h-8 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
                    <CreditCard className="w-4 h-4" />
                  </div>

                  <div className="min-w-0 flex-1">

                    <h2 className="text-sm font-black text-slate-900">
                      Step 3 · Financing terms
                    </h2>

                    <p className="text-xs text-slate-500 mt-1">
                      Set the amount paid today, financing rate, and repayment plan.
                    </p>

                  </div>

                </div>

                <span
                  className={`max-w-full self-start whitespace-normal break-words px-3 py-1 rounded-full text-[10px] font-black border ${
                    scheduleMode === 'manual'
                      ? 'bg-blue-50 border-blue-200 text-blue-700'
                      : 'bg-emerald-50 border-emerald-200 text-emerald-700'
                  }`}
                >
                  {scheduleMode === 'manual'
                    ? 'Manual Schedule'
                    : 'Automatic Schedule'}
                </span>

              </div>

              {/* =================================================
                  CONFIG INPUTS
              ================================================== */}

              <div className="grid min-w-0 grid-cols-1 sm:grid-cols-2 2xl:grid-cols-3 gap-4 rounded-2xl bg-slate-50/80 p-3 sm:p-4 border border-slate-100">

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">Down payment ({settings?.currency || 'PKR'})</label>
                  <input type="number" min="0" step="0.01" value={downPayment} onChange={(e) => handleDownPaymentChange(e.target.value)} className="w-full h-11 border border-slate-200 rounded-xl px-4 text-xs sm:text-sm font-bold bg-white focus:outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 transition-all" />
                </div>

                {/* TOTAL INSTALLMENTS */}

                <div>

                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    Number of installments
                  </label>

                  <input
                    type="number"
                    min="1"
                    step="1"
                    value={installmentDuration}
                    onChange={(e) =>
                      handleInstallmentDurationChange(
                        e.target.value
                      )
                    }
                    className="w-full h-11 border border-slate-200 rounded-xl px-4 text-xs sm:text-sm font-bold bg-slate-50 focus:bg-white focus:outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 transition-all"
                  />

                  <p className="text-[9px] text-slate-400 mt-1">
                    {hasInitialFirstInstallmentPayment && firstInstallmentAmount > 0 && effectiveInitialInstallmentPaidAmount >= firstInstallmentAmount
                      ? `${Math.max(0, getActualInstallmentCount() - 1)} remaining after installment #${initialInstallmentNumber}`
                      : treatDownPaymentAsFirstInstallment
                      ? `${getActualInstallmentCount()} remaining after initial down payment`
                      : initialPaymentMode === 'FirstInstallment'
                      ? `${getActualInstallmentCount()} scheduled installments; installment #${initialInstallmentNumber} is not fully paid`
                      : `${getActualInstallmentCount()} scheduled installments`}
                  </p>

                </div>

                {/* MARKUP */}

                <div>

                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    Financing markup (%)
                  </label>

                  <div className="relative">

                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={markupPercentage}
                      onChange={(e) =>
                        handleMarkupChange(
                          e.target.value
                        )
                      }
                      className="w-full h-11 border border-slate-200 rounded-xl pl-4 pr-10 text-xs sm:text-sm font-bold bg-slate-50 focus:bg-white focus:outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 transition-all"
                    />

                    <Percent className="absolute right-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />

                  </div>

                </div>

              </div>

              <div className="rounded-xl bg-amber-50/60 border border-amber-100 p-3 space-y-3">
                <label className="block text-xs font-bold text-slate-700 mb-1">{treatDownPaymentAsFirstInstallment ? 'Installment #2 payment' : '1st installment payment'} ({settings?.currency || 'PKR'})</label>
                <input type="number" min="0" step="0.01" value={initialInstallmentPaidAmount} onChange={(e) => setInitialInstallmentPaidAmount(e.target.value)} className="w-full h-10 border border-slate-200 rounded-lg px-3 text-sm font-bold bg-white" />
                <p className="text-[11px] text-slate-600 mt-1">Enter the amount received for the first installment. Any extra is shared equally across the remaining installments. Leave blank if nothing is received. No separate receipt is created.</p>
              </div>

              {/* =================================================
                  SCHEDULE HEADER
              ================================================== */}

              <div className="space-y-3 pt-1">

                <div className="flex min-w-0 flex-col xl:flex-row xl:items-center justify-between gap-3">

                  <div>

                    <h3 className="text-sm font-black text-slate-900">
                      Step 4 · Payment schedule
                    </h3>

                    <p className="text-xs text-slate-500 mt-1">
                      Set payment dates and amounts.
                    </p>

                  </div>

                  {/* MODE BUTTONS */}

                  <div className="flex w-fit max-w-full items-center gap-1 p-1 rounded-lg bg-slate-100 border border-slate-200 self-start">

                    <button
                      type="button"
                      onClick={
                        switchToAutomaticSchedule
                      }
                      className={`px-3 py-1.5 rounded-md text-xs font-bold transition-all ${
                        scheduleMode ===
                        'auto'
                          ? 'bg-white text-emerald-700 shadow-sm border border-slate-200'
                          : 'text-slate-500 hover:text-slate-800'
                      }`}
                    >
                      Automatic
                    </button>

                    <button
                      type="button"
                      onClick={
                        switchToManualSchedule
                      }
                      className={`px-3 py-1.5 rounded-md text-xs font-bold transition-all ${
                        scheduleMode ===
                        'manual'
                          ? 'bg-white text-blue-700 shadow-sm border border-slate-200'
                          : 'text-slate-500 hover:text-slate-800'
                      }`}
                    >
                      Manual
                    </button>

                  </div>

                </div>

                {/* MANUAL DESCRIPTION */}

                {scheduleMode ===
                  'manual' && (

                  <div className="flex items-center gap-2 p-2.5 rounded-lg bg-blue-50 border border-blue-100">

                    <CalendarDays className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />

                    <div>

                      <p className="text-[11px] text-blue-800 leading-snug">
                        Choose a separate due date for each payment. Dates can be in the same month or have gaps.
                      </p>

                    </div>

                  </div>

                )}

                {/* RESET */}

                {scheduleMode ===
                  'manual' && (

                  <div className="flex justify-end">

                    <button
                      type="button"
                      onClick={
                        resetSchedule
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 transition-colors"
                    >

                      <RotateCcw className="w-3.5 h-3.5" />

                      <span>
                        Reset dates
                      </span>

                    </button>

                  </div>

                )}

              </div>

              {/* =================================================
                  SCHEDULE ROWS
              ================================================== */}

              <div className="space-y-1.5 rounded-xl">

                {hasInitialFirstInstallmentPayment && (
                  <div className="rounded-lg border border-indigo-100 bg-indigo-50 px-3 py-2 text-[11px] font-semibold text-indigo-800">
                    Installment #{initialInstallmentNumber} received: {settings?.currency || 'PKR'} {formatMoney(effectiveInitialInstallmentPaidAmount)}.
                    {paymentAdjustedRemainingInstallments && firstInstallmentRemainingAfterInitialPayment > 0
                      ? ` The ${settings?.currency || 'PKR'} ${formatMoney(firstInstallmentRemainingAfterInitialPayment)} shortfall is spread evenly across the remaining installments.`
                      : paymentAdjustedRemainingInstallments && firstInstallmentOverpayment > 0
                        ? ` The remaining balance is divided equally across the ${effectiveInstallmentSchedule.filter((item) => Number(item.installmentNumber) > initialInstallmentNumber && Number(item.amount) > 0).length} remaining installments.`
                        : firstInstallmentRemainingAfterInitialPayment > 0
                          ? ` Still due on #${initialInstallmentNumber}: ${settings?.currency || 'PKR'} ${formatMoney(firstInstallmentRemainingAfterInitialPayment)}.`
                          : ''}
                    {' '}The schedule below shows the received amount and the adjusted remaining installments.
                  </div>
                )}

                {effectiveInstallmentSchedule.length ===
                0 ? (

                  <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center">

                    <CalendarDays className="w-6 h-6 mx-auto text-slate-400 mb-2" />

                    <p className="text-xs font-black text-slate-600">
                      No installment schedule required
                    </p>

                    <p className="text-[10px] text-slate-400 mt-1">
                      Financed balance is currently zero.
                    </p>

                  </div>

                ) : (

                  effectiveInstallmentSchedule
                    .map(
                    (item, index) => (

                      <div
                        key={`${item.installmentNumber}-${index}`}
                      className={`grid min-w-0 grid-cols-1 2xl:grid-cols-[minmax(8rem,1fr)_minmax(11rem,0.8fr)_minmax(11rem,0.8fr)] 2xl:items-center gap-3 px-3 py-2 rounded-lg border ${
                          scheduleMode ===
                          'manual'
                            ? 'border-blue-200 bg-blue-50/40'
                            : 'border-slate-200 bg-white'
                        }`}
                      >

                        {/* INSTALLMENT NUMBER */}

                        <div className="flex items-center gap-2">

                          <span className={`w-7 h-7 rounded-md text-xs font-bold flex items-center justify-center ${scheduleMode === 'manual' ? 'bg-blue-100 text-blue-700' : 'bg-slate-100 text-slate-700'}`}>
                            #
                            {
                              item.installmentNumber
                            }
                          </span>

                          <p className="text-sm font-semibold text-slate-800">
                            Installment {item.installmentNumber}
                          </p>

                        </div>

                        {/* AMOUNT + DATE */}

                        <label className="block text-[11px] font-semibold text-slate-600">
                          Amount ({settings?.currency || 'PKR'})

                          {/* AMOUNT */}

                            <input
                              type="number"
                              min="0"
                              step="0.01"
                              value={
                                item.amount
                              }
                              onChange={(
                                e
                              ) =>
                                updateInstallmentAmount(
                                  index,
                                  e.target
                                    .value
                                )
                              }
                              className="mt-1 w-full h-9 border border-slate-200 rounded-lg px-3 text-sm font-semibold text-slate-900 bg-white outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/10"
                            />
                        </label>

                        <label className="block text-[11px] font-semibold text-slate-600">
                          Due date
                            <DateInput
                              type="date"
                              value={
                                item.dueDate ||
                                ''
                              }
                              onChange={(
                                e
                              ) =>
                                updateInstallmentDate(
                                  index,
                                  e.target
                                    .value
                                )
                              }
                              className={`mt-1 w-full h-9 border rounded-lg px-3 text-sm font-semibold bg-white outline-none transition-all ${
                                scheduleMode ===
                                'manual'
                                  ? 'border-blue-200 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/10'
                                  : 'border-slate-200 focus:border-blue-500'
                              }`}
                            />

                        </label>

                      </div>

                    )
                  )

                )}

              </div>

              {/* =================================================
                  SCHEDULE SUMMARY
              ================================================== */}

              {isInstallmentSale &&
                installmentSchedule.length >
                  0 && (

                  <div
                    className={`flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-lg border px-3 py-2.5 mt-2 ${
                        scheduleIsBalanced
                          ? 'bg-emerald-50 border-emerald-200'
                          : 'bg-rose-50 border-rose-200'
                      }`}
                  >
                    <p className="text-xs font-semibold text-slate-700">
                      {installmentSchedule.length} installments
                      <span className="mx-2 text-slate-300">·</span>
                      Total {settings?.currency || 'PKR'} {formatMoney(scheduleTotal)}
                    </p>
                    <p
                      className={`text-xs font-bold ${
                          scheduleIsBalanced
                            ? 'text-emerald-700'
                            : 'text-rose-700'
                        }`}
                    >
                        {scheduleIsBalanced
                          ? 'Balanced'
                          : scheduleDifference > 0
                            ? `Short by ${settings?.currency || 'PKR'} ${formatMoney(scheduleDifference)} — add this amount across payments.`
                            : `Over by ${settings?.currency || 'PKR'} ${formatMoney(Math.abs(scheduleDifference))} — reduce payments by this amount.`}
                    </p>
                  </div>

                )}

            </section>

          )}

        </div>

        {/* =====================================================
            RIGHT COLUMN
        ====================================================== */}

        <div className={`min-w-0 space-y-6 ${isInstallmentSale ? 'xl:sticky xl:top-4' : ''}`}>

          <div className={`min-w-0 bg-gradient-to-b from-[#080d1b] via-[#0b1020] to-[#060913] border border-white/[0.08] rounded-3xl p-4 sm:p-6 text-white shadow-2xl shadow-blue-950/30 space-y-5 ${isInstallmentSale ? 'flex h-[calc(100vh-8rem)] max-h-[calc(100vh-8rem)] min-h-0 flex-col overflow-hidden xl:rounded-2xl xl:p-5 xl:space-y-4' : 'overflow-hidden sticky top-24'}`}>

            {/* HEADER */}

            <div className="flex items-center justify-between border-b border-white/[0.08] pb-4">

              <div className="flex items-center gap-2">

                <Receipt className="w-4 h-4 text-blue-400" />

                <h3 className="font-black text-xs uppercase tracking-[0.16em] text-white">
                  Checkout Ledger
                </h3>

              </div>

              <span className="px-2.5 py-0.5 rounded-full bg-white/10 text-[9px] font-black uppercase tracking-wider text-blue-300">
                {checkoutMode} Mode
              </span>

            </div>

            {/* =================================================
                PRICE CALCULATIONS
            ================================================== */}

            <div className={`space-y-3 pb-2 text-xs font-semibold text-slate-300 ${isInstallmentSale ? 'installment-ledger-scroll min-h-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain pr-3' : ''}`}>

              <div className="flex min-w-0 flex-wrap justify-between items-center gap-x-3 gap-y-1">

                <span className="text-slate-400">
                  {isCashSale || isInstallmentSale ? 'Products Subtotal' : `Subtotal (${quantity} × Price)`}
                </span>

                <span className={`font-bold text-white text-sm ${isInstallmentSale ? 'shrink-0 whitespace-nowrap text-right' : ''}`}>
                  {settings?.currency ||
                    'PKR'}{' '}
                  {formatMoney(
                    subtotal
                  )}
                </span>

              </div>

              {isInstallmentSale && cashItems.length > 0 && (
                <div className="-mt-1 space-y-1 rounded-xl bg-white/[0.04] p-2.5">
                  {cashItems.map((item) => {
                    const itemId = String(item.product?._id || item.product?.id || item.product?.name);
                    const itemLineTotal = Number(item.quantity || 0) * Number(item.unitPrice || 0);
                    return (
                      <div key={itemId} className="flex min-w-0 justify-between gap-3 text-[9px] leading-relaxed text-slate-400">
                        <span className="min-w-0 truncate">{item.product?.name || item.product?.productName || 'Product'} · {item.quantity} × {ledgerCurrency} {formatMoney(item.unitPrice)}</span>
                        <span className="shrink-0 font-bold text-slate-200">{ledgerCurrency} {formatMoney(itemLineTotal)}</span>
                      </div>
                    );
                  })}
                  <div className="flex justify-between gap-3 border-t border-white/10 pt-1.5 text-[9px] font-black text-emerald-300">
                    <span>Sum of product prices</span>
                    <span>{ledgerCurrency} {formatMoney(subtotal)}</span>
                  </div>
                </div>
              )}

              <div className="flex min-w-0 flex-wrap justify-between items-center gap-x-3 gap-y-1">

                <span className="text-slate-400">
                  Overall Discount
                </span>

                <span className={`font-bold text-rose-400 ${isInstallmentSale ? 'shrink-0 whitespace-nowrap text-right' : ''}`}>
                  - {settings?.currency ||
                    'PKR'}{' '}
                  {formatMoney(
                    appliedDiscount
                  )}
                </span>

              </div>

              {isInstallmentSale && (
                <p className="-mt-2 text-[9px] leading-relaxed text-slate-500">
                  Formula: overall discount entered = {ledgerCurrency} {formatMoney(appliedDiscount)}
                </p>
              )}

              <div className="border-t border-white/[0.08] pt-3 flex min-w-0 flex-wrap justify-between items-center gap-x-3 gap-y-1 text-sm font-black text-white">

                <span>
                  Net Total Payable
                </span>

                <span className={`text-base text-emerald-400 ${isInstallmentSale ? 'shrink-0 whitespace-nowrap text-right' : ''}`}>
                  {settings?.currency ||
                    'PKR'}{' '}
                  {formatMoney(
                    finalTotal
                  )}
                </span>

              </div>

              {isInstallmentSale && (
                <p className="-mt-2 text-[9px] leading-relaxed text-slate-500">
                  Formula: subtotal - discount = {ledgerCurrency} {formatMoney(subtotal)} - {ledgerCurrency} {formatMoney(appliedDiscount)} = {ledgerCurrency} {formatMoney(finalTotal)}
                </p>
              )}

              {isInstallmentSale && (

                <div className="space-y-2.5 border-t border-white/[0.08] pt-3.5 text-xs text-slate-400">

                  <div className="flex min-w-0 flex-wrap justify-between items-center gap-x-3 gap-y-1">

                    <span>
                      Financing Markup (
                      {markupPercentage}
                      %)
                    </span>

                    <span className={`text-amber-400 font-bold ${isInstallmentSale ? 'shrink-0 whitespace-nowrap text-right' : ''}`}>
                      +
                      {settings?.currency ||
                        'PKR'}{' '}
                      {formatMoney(
                        markupAmount
                      )}
                    </span>

                  </div>

                  <p className="-mt-2 text-[9px] leading-relaxed text-slate-500">
                    Formula: {markupFormulaText} = {ledgerCurrency} {formatMoney(markupAmount)}
                  </p>

                  <div className="flex min-w-0 flex-wrap justify-between items-center gap-x-3 gap-y-1">

                    <span>
                      Total Deal With Markup
                    </span>

                    <span className={`text-white font-bold ${isInstallmentSale ? 'shrink-0 whitespace-nowrap text-right' : ''}`}>
                      {settings?.currency ||
                        'PKR'}{' '}
                      {formatMoney(
                        totalWithMarkup
                      )}
                    </span>

                  </div>

                  <p className="-mt-2 text-[9px] leading-relaxed text-slate-500">
                    Formula: {dealTotalFormulaText} = {ledgerCurrency} {formatMoney(totalWithMarkup)}
                  </p>

                  <div className="flex min-w-0 flex-wrap justify-between items-center gap-x-3 gap-y-1 border-t border-white/[0.08] pt-2 font-black text-white">

                    <span>Down Payment Received</span>
                    <span className="text-emerald-400 font-bold">-{settings?.currency || 'PKR'} {formatMoney(effectiveDownPayment)}</span>

                  </div>
                  <p className="-mt-2 text-[9px] leading-relaxed text-slate-500">Formula: {downPaymentFormulaText} = {ledgerCurrency} {formatMoney(effectiveDownPayment)}</p>

                  <div className="flex min-w-0 flex-wrap justify-between items-center gap-x-3 gap-y-1">

                    <span>
                      Financed Balance Dues
                    </span>

                    <span className={`text-indigo-400 text-sm ${isInstallmentSale ? 'shrink-0 whitespace-nowrap text-right' : ''}`}>
                      {settings?.currency ||
                        'PKR'}{' '}
                      {formatMoney(
                        financedBalance
                      )}
                    </span>

                  </div>

                  <p className="-mt-2 text-[9px] leading-relaxed text-slate-500">
                    Formula: {financedBalanceFormulaText} = {ledgerCurrency} {formatMoney(financedBalance)}
                  </p>

                  <div className="flex min-w-0 flex-wrap justify-between items-center gap-x-3 gap-y-1">

                    <span>
                      Scheduled Installments
                    </span>

                    <span className={`text-blue-300 font-bold ${isInstallmentSale ? 'shrink-0 whitespace-nowrap text-right' : ''}`}>
                      {
                        installmentSchedule.length
                      }
                    </span>

                  </div>

                  {installmentSchedule.length > 0 && (
                    <p className="-mt-2 text-[9px] leading-relaxed text-slate-500">
                      Formula: financed balance / {installmentSchedule.length} = about {ledgerCurrency} {formatMoney(averageInstallmentAmount)} per installment; final payment adjusts for rounding.
                    </p>
                  )}

                  <div className="mt-2 flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-white/15 pt-3 font-black text-white">
                    <span>Total Payable After Markup</span>
                    <span className="shrink-0 whitespace-nowrap text-right text-lg text-emerald-300">
                      {ledgerCurrency} {formatMoney(totalPayableAfterMarkup)}
                    </span>
                  </div>

                  <p className="-mt-2 text-[9px] leading-relaxed text-slate-400">
                    Formula: {totalPayableFormulaText} = {ledgerCurrency} {formatMoney(totalPayableAfterMarkup)}
                  </p>

                </div>

              )}

            </div>

            {/* =================================================
                FINALIZE BUTTON
            ================================================== */}

            <div className={`${isInstallmentSale ? 'z-40 shrink-0' : 'sticky bottom-3 z-40'} rounded-2xl bg-slate-950/95 p-2 shadow-xl shadow-slate-950/20 backdrop-blur-md`}>
              <button
                type="submit"
                disabled={
                  isSubmitting
                }
                className="w-full inline-flex items-center justify-center gap-2 py-3.5 px-4 rounded-2xl bg-gradient-to-r from-blue-600 via-indigo-600 to-violet-600 hover:opacity-95 text-white font-black text-xs shadow-lg shadow-blue-950/40 transition-all duration-300 hover:scale-[1.02] active:scale-95 disabled:opacity-60 disabled:cursor-not-allowed"
              >

              {isSubmitting ? (

                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />

                  <span>
                    Processing Checkout...
                  </span>
                </>

              ) : (

                <>
                  <CheckCircle2 className="w-4 h-4" />

                  <span>
                    Finalize {checkoutMode} Sale
                  </span>

                  <ArrowRight className="w-4 h-4" />
                </>

              )}

              </button>
            </div>

          </div>

        </div>

      </form>

      <ExistingPrintPopup
        kind={printPopup?.kind}
        recordId={printPopup?.recordId}
        onClose={() => {
          setPrintPopup(null);
          navigate(isInstallmentSale ? '/installments' : '/sales');
        }}
      />
    </div>
  );
};

export default NewSale;
