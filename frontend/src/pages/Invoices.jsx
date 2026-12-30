import DateInput from '../components/DateInput';
import React, { useState, useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import ConfirmModal from '../components/ConfirmModal';
import DataTable from '../components/DataTable';
import useDebounce from '../utils/useDebounce';
import api from '../utils/api';
import { getInstallmentRevisionLabel } from '../utils/installmentRevisionLabel';
import {
  formatCnicSearchInput,
  matchesCnicSearch,
  matchesMobileSearch,
} from '../utils/cnicSearch';
import { useSettings } from '../context/SettingsContext';
import {
  FileText,
  Search,
  Eye,
  Trash2,
  Lock,
  Calendar,
  Sparkles,
  RefreshCw,
  PlusCircle,
  CalendarRange,
  X,
  Receipt,
  User,
  Package,
  CreditCard,
  Banknote,
  CircleDollarSign,
  ArrowRight,
  ShieldCheck,
} from 'lucide-react';

const PAGE_SIZE = 20;

const Invoices = () => {
  const { settings } = useSettings();

  const [invoices, setInvoices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [invoiceTypeFilter, setInvoiceTypeFilter] = useState('Installment');

  const debouncedSearchTerm = useDebounce(searchTerm, 300);
  const [page, setPage] = useState(1);
  const [confirmConfig, setConfirmConfig] = useState(null);

  // Universal Date Filter states
  const [filterPreset, setFilterPreset] = useState('all');
  const [customStartDate, setCustomStartDate] = useState('');
  const [customEndDate, setCustomEndDate] = useState('');

  // Settings-based Universal Deletion Mode
  const isDeletionUnlocked = settings?.allowGlobalDeletion === true;

  // =====================================================
  // FETCH INVOICES
  // =====================================================
  const fetchInvoices = async () => {
    try {
      setLoading(true);
      const response = await api.get('/api/sales');

      if (response.data && response.data.success) {
        setInvoices(response.data.data);
      }
    } catch (error) {
      console.error('Error fetching invoices ledger:', error);
      toast.error('Failed to load invoice records.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchInvoices();
  }, []);

  // Reset to first page whenever filters change
  useEffect(() => {
    setPage(1);
  }, [
    debouncedSearchTerm,
    invoiceTypeFilter,
    filterPreset,
    customStartDate,
    customEndDate,
  ]);

  // =====================================================
  // DELETE INVOICE & RESTORE STOCK
  // =====================================================
  const handleDeleteInvoice = (id, saleId) => {
    if (!isDeletionUnlocked) {
      toast.error('Deletion Mode is disabled. Enable it from Settings first.');
      return;
    }

    setConfirmConfig({
      title: 'Cancel and Delete Invoice',
      message: `WARNING: Are you sure you want to cancel and permanently delete Invoice "${saleId}"?\n\nThis will also permanently delete its payments, installment schedule, and returns. Sale stock will be restored, accounting for products already returned.`,
      onConfirm: async () => {
        try {
          await api.delete(`/api/sales/${id}`);

          setInvoices((currentInvoices) =>
            currentInvoices.filter((inv) => inv._id !== id)
          );

          toast.success(
            `Invoice ${saleId} deleted successfully and stock restored!`
          );
        } catch (error) {
          toast.error(
            error.response?.data?.message || 'Failed to delete sale invoice.'
          );
        }
      },
    });
  };

  // =====================================================
  // DATE FILTER HELPER
  // =====================================================
  const isDateInFilter = (dateStr) => {
    if (!dateStr) return false;

    const date = new Date(dateStr);
    date.setHours(0, 0, 0, 0);

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const yesterday = new Date(today);
    yesterday.setDate(today.getDate() - 1);

    const dayBeforeYesterday = new Date(today);
    dayBeforeYesterday.setDate(today.getDate() - 2);

    if (filterPreset === 'all') return true;
    if (filterPreset === 'today') return date.getTime() === today.getTime();
    if (filterPreset === 'yesterday') return date.getTime() === yesterday.getTime();
    if (filterPreset === 'dayBeforeYesterday')
      return date.getTime() === dayBeforeYesterday.getTime();

    if (filterPreset === 'week') {
      const startOfWeek = new Date(today);
      startOfWeek.setDate(today.getDate() - 7);
      return date >= startOfWeek && date <= today;
    }

    if (filterPreset === 'month') {
      const startOfMonth = new Date(today.getFullYear(), today.getMonth(), 1);
      return date >= startOfMonth && date <= today;
    }

    if (filterPreset === 'custom' && customStartDate && customEndDate) {
      const start = new Date(customStartDate);
      start.setHours(0, 0, 0, 0);

      const end = new Date(customEndDate);
      end.setHours(23, 59, 59, 999);

      return date >= start && date <= end;
    }

    return true;
  };

  // =====================================================
  // FILTERED INVOICES
  // =====================================================
  const invoiceSearchTerm = debouncedSearchTerm.toLowerCase().trim();
  const invoiceSearchDigits = invoiceSearchTerm.replace(/\D/g, '').replace(/^0+(?=\d)/, '');
  const isInvoiceLookupTerm =
    /^\d{1,10}$/.test(invoiceSearchDigits) || /^[a-z]+[-/]?\d+[a-z0-9-]*$/i.test(invoiceSearchTerm);
  const hasInvoiceNumberMatch = !isInvoiceLookupTerm || invoices.some((invoice) => {
    const invoiceNumber = String(invoice.saleId || '').toLowerCase();
    return invoiceNumber.includes(invoiceSearchTerm) ||
      invoiceNumber.replace(/[^a-z0-9]/g, '').includes(invoiceSearchTerm.replace(/[^a-z0-9]/g, ''));
  });

  const filteredInvoices = useMemo(
    () => {
      const hasExactInvoiceSearch = Boolean(invoiceSearchDigits) && invoices.some((invoice) => {
        const invoiceDigits = String(invoice.saleId || '').replace(/\D/g, '').replace(/^0+(?=\d)/, '');
        return invoiceDigits === invoiceSearchDigits;
      });

      return invoices.filter((inv) => {
    const custName = inv.customer?.fullName?.toLowerCase() || '';
    const sId = inv.saleId?.toLowerCase() || '';
    const prodName = [
      inv.product?.name,
      ...(Array.isArray(inv.items) ? inv.items.map((item) => item.product?.name) : []),
    ].filter(Boolean).join(' ').toLowerCase();
    const custCnic = inv.customer?.cnic || inv.customer?.CNIC || '';
    const custMobile = inv.customer?.mobileNumber || inv.customer?.mobile || '';
    const term = invoiceSearchTerm;
    const invoiceDigits = sId.replace(/\D/g, '').replace(/^0+(?=\d)/, '');
    const matchesExactInvoiceNumber = Boolean(invoiceSearchDigits) && invoiceDigits === invoiceSearchDigits;
    const matchesInvoiceNumber =
      sId.includes(term) ||
      sId.replace(/[^a-z0-9]/g, '').includes(term.replace(/[^a-z0-9]/g, ''));

    const matchesSearch = hasExactInvoiceSearch
      ? matchesExactInvoiceNumber
      : custName.includes(term) ||
        matchesMobileSearch(custMobile, term) ||
        matchesCnicSearch(custCnic, term) ||
        matchesInvoiceNumber ||
        prodName.includes(term);

    const matchesDate = isDateInFilter(inv.saleDate || inv.createdAt);

      return matchesSearch && matchesDate;
    }).sort((a, b) => String(b.saleId || '').localeCompare(
      String(a.saleId || ''),
      undefined,
      { numeric: true, sensitivity: 'base' }
    ));
    },
    [
      invoices,
      debouncedSearchTerm,
      invoiceSearchDigits,
      invoiceSearchTerm,
      filterPreset,
      customStartDate,
      customEndDate,
    ]
  );

  const cashInvoiceCount = filteredInvoices.filter((invoice) => invoice.paymentType !== 'Installment').length;
  const installmentInvoiceCount = filteredInvoices.filter((invoice) => invoice.paymentType === 'Installment').length;
  const visibleInvoices = invoiceTypeFilter === 'All'
    ? filteredInvoices
    : filteredInvoices.filter((invoice) => invoiceTypeFilter === 'Installment'
      ? invoice.paymentType === 'Installment'
      : invoice.paymentType !== 'Installment');

  const totalInvoicedVal = filteredInvoices.reduce(
    (sum, inv) => sum + Math.max(0, Number(inv.paymentType === 'Installment' ? inv.totalWithMarkup || inv.finalTotal || inv.totalAmount || 0 : inv.finalTotal || inv.totalAmount || 0) - Number(inv.paymentType === 'Installment' ? inv.installmentPlanBalanceDiscount || 0 : 0)),
    0
  );

  const totalOutstandingDues = filteredInvoices.reduce(
    (sum, inv) => sum + Number(inv.remainingBalance || 0),
    0
  );

  const formatMoney = (val) =>
    `${settings?.currency || 'PKR'} ${Number(val || 0).toLocaleString('en-PK')}`;

  const getInvoiceItems = (invoice) =>
    Array.isArray(invoice.items) && invoice.items.length > 0
      ? invoice.items
      : [{
          product: invoice.product,
          quantity: invoice.quantity,
          unitPrice: invoice.unitPrice,
          discount: invoice.discount,
          purchasePriceAtSale: invoice.purchasePriceAtSale,
        }];

  const totalPurchaseCost = filteredInvoices.reduce(
    (sum, invoice) => sum + getInvoiceItems(invoice).reduce(
      (itemSum, item, index) => {
        const unitCost = item.purchasePriceAtSale ??
          (index === 0 ? invoice.purchasePriceAtSale ?? invoice.product?.purchasePrice : 0) ?? 0;
        return itemSum + Number(item.quantity || 0) * Number(unitCost);
      },
      0
    ),
    0
  );
  const totalProfit = totalInvoicedVal - totalPurchaseCost;

  const getFixedFinancingDues = (invoice) => {
    if (invoice.paymentType !== 'Installment') return 0;

    const downPayment = Number(invoice.downPayment || 0);
    const countsDownPaymentAsFirst =
      invoice.treatDownPaymentAsFirstInstallment === true;
    const savedDealTotal = Number(invoice.totalWithMarkup || 0);
    const totalWithMarkup = savedDealTotal > 0
      ? savedDealTotal
      : countsDownPaymentAsFirst
      ? Math.max(0, Number(invoice.finalTotal || 0) - downPayment) + Number(invoice.markupAmount || 0)
      : Number(invoice.finalTotal || 0) + Number(invoice.markupAmount || 0);

    const netTotalWithMarkup = Math.max(0, totalWithMarkup - Number(invoice.installmentPlanBalanceDiscount || 0));
    return Math.max(0, netTotalWithMarkup - (countsDownPaymentAsFirst ? 0 : downPayment));
  };

  const invoiceItemLineClass = (index, items) =>
    `min-h-[48px] flex flex-col justify-center py-1.5 ${index < items.length - 1 ? 'border-b-2 border-slate-200' : ''}`;

  // =====================================================
  // INVOICES TABLE COLUMNS
  // =====================================================

  const invoiceColumns = [
    {
      key: 'saleId',
      header: 'Invoice / Bill #',
      className:
        'px-5 py-3.5 font-black text-indigo-600 tracking-wider',
      render: (inv) => (
        <div>
          <p>{inv.saleId || '—'}</p>
          {inv.isInstallmentPlanRevised && (
            <span className="mt-1 inline-flex rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[9px] font-black uppercase tracking-wide text-amber-700">
              {getInstallmentRevisionLabel(inv)}
            </span>
          )}
        </div>
      ),
    },
    {
      key: 'customer',
      header: 'Customer Details',
      render: (inv) => (
        <div>
          <p className="font-black text-slate-900">
            {inv.customer?.fullName || 'Walk-in'}
          </p>
          <p className="text-[10px] text-slate-400 font-semibold">
            {inv.customer?.mobileNumber || ''}
          </p>
        </div>
      ),
    },
    {
      key: 'product',
      header: 'Product Details',
      className: 'px-5 py-3.5 text-slate-700 font-bold',
      render: (inv) => (
        <div className="min-w-[150px]">
          {getInvoiceItems(inv).map((item, index, items) => {
            const product = item.product && typeof item.product === 'object'
              ? item.product
              : index === 0 ? inv.product : null;
            return (
              <div key={item._id || `${inv._id}-item-${index}`} className={invoiceItemLineClass(index, items)}>
                <p className="max-w-[170px] truncate font-bold text-slate-800">{product?.name || 'Deleted Product'}</p>
                <p className="text-[10px] font-semibold text-slate-400">{[product?.brand, product?.model].filter(Boolean).join(' · ')}</p>
              </div>
            );
          })}
        </div>
      ),
    },
    {
      key: 'quantity',
      header: 'Qty',
      headerClassName: 'px-5 py-4 text-center',
      className: 'px-5 py-3.5 text-center',
      render: (inv) => <div>{getInvoiceItems(inv).map((item, index, items) => <p key={item._id || `${inv._id}-qty-${index}`} className={`${invoiceItemLineClass(index, items)} font-black text-slate-700`}>{item.quantity || 0}</p>)}</div>,
    },
    {
      key: 'discount',
      header: 'Discount',
      headerClassName: 'px-5 py-4 text-right text-rose-600',
      className: 'px-5 py-3.5 text-right font-black text-rose-600',
      render: (inv) => <div>{getInvoiceItems(inv).map((item, index, items) => <p key={item._id || `${inv._id}-discount-${index}`} className={invoiceItemLineClass(index, items)}>-{formatMoney(item.discount || 0)}</p>)}</div>,
    },
    {
      key: 'purchasePriceAtSale',
      header: 'Purchasing Price',
      headerClassName: 'px-5 py-4 text-right',
      className: 'px-5 py-3.5 text-right font-semibold text-slate-600',
      render: (inv) => <div>{getInvoiceItems(inv).map((item, index, items) => {
        const unitCost = item.purchasePriceAtSale ?? (index === 0 ? inv.purchasePriceAtSale ?? inv.product?.purchasePrice : 0) ?? 0;
        return <p key={item._id || `${inv._id}-cost-${index}`} className={invoiceItemLineClass(index, items)}>{formatMoney(Number(item.quantity || 0) * Number(unitCost))}</p>;
      })}</div>,
    },
    {
      key: 'sellingPrice',
      header: 'Selling Price',
      headerClassName: 'px-5 py-4 text-right',
      className: 'px-5 py-3.5 text-right font-semibold text-slate-700',
      render: (inv) => <div>{getInvoiceItems(inv).map((item, index, items) => <p key={item._id || `${inv._id}-selling-${index}`} className={invoiceItemLineClass(index, items)}>{formatMoney(Number(item.quantity || 0) * Number(item.unitPrice || 0))}</p>)}</div>,
    },
    {
      key: 'finalTotal',
      header: 'Final Total',
      headerClassName: 'px-5 py-4 text-right',
      className:
        'px-5 py-3.5 text-right font-black text-slate-900',
      render: (inv) =>
        formatMoney(
          inv.paymentType === 'Installment'
            ? Math.max(0, Number(inv.totalWithMarkup || inv.finalTotal || inv.totalAmount || 0) - Number(inv.installmentPlanBalanceDiscount || 0))
            : inv.finalTotal || inv.totalAmount || 0
        ),
    },
    {
      key: 'downPayment',
      header: 'Down Payment / Received',
      headerClassName: 'px-5 py-4 text-right',
      className:
        'px-5 py-3.5 text-right font-black text-emerald-600',
      render: (inv) => (
        <div className="whitespace-nowrap">
          <p>+{formatMoney(inv.downPayment || 0)}</p>
          {inv.paymentType === 'Cash' && Number(inv.remainingBalance || 0) > 0 && (
            <p className="mt-1 text-[9px] font-black uppercase text-amber-600">Partially Paid</p>
          )}
        </div>
      ),
    },
    {
      key: 'remainingBalance',
      header: 'Remaining Balance / Financing Dues',
      headerClassName:
        'px-5 py-4 text-right text-rose-600 font-black',
      className:
        'px-5 py-3.5 text-right font-black text-rose-600 text-sm',
      render: (inv) => (
        <div className="whitespace-nowrap">
          <p>{formatMoney(inv.paymentType === 'Cash' ? inv.remainingBalance || 0 : getFixedFinancingDues(inv))}</p>
          {inv.paymentType === 'Installment' && (
            <p className="mt-1 text-[9px] font-semibold text-slate-400">
              Outstanding now: {formatMoney(inv.remainingBalance || 0)}
            </p>
          )}
          {inv.paymentType === 'Cash' && Number(inv.remainingBalance || 0) <= 0 && (
            <p className="mt-1 text-[9px] font-black uppercase text-emerald-600">Fully Paid</p>
          )}
        </div>
      ),
    },
    {
      key: 'paymentType',
      header: 'Payment Term',
      headerClassName: 'px-5 py-4 text-center',
      className: 'px-5 py-3.5 text-center',
      render: (inv) => (
        <span
          className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[9px] font-black border ${
            inv.paymentType === 'Cash'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
              : 'bg-indigo-50 border-indigo-200 text-indigo-700'
          }`}
        >
          {inv.paymentType || 'Cash'}
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      headerClassName: 'px-5 py-4 text-center',
      className: 'px-5 py-3.5 text-center',
      render: (inv) => (
        <div className="flex items-center justify-center gap-1.5">
          <Link
            to={`/invoices/${inv._id}`}
            className="p-1.5 text-indigo-600 hover:bg-indigo-50 rounded-lg transition-colors inline-flex"
            title="Open Printable Thermal Slip"
          >
            <Eye className="w-4 h-4" />
          </Link>

          {isDeletionUnlocked ? (
            <button
              type="button"
              onClick={() =>
                handleDeleteInvoice(
                  inv._id,
                  inv.saleId
                )
              }
              className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg transition-colors inline-flex"
              title="Cancel Sale & Restore Stock"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          ) : (
            <div
              className="inline-flex items-center gap-1 px-2 py-1 rounded text-slate-400"
              title="Deletion Mode is locked in Settings"
            >
              <Lock className="w-3.5 h-3.5" />
            </div>
          )}
        </div>
      ),
    },
  ];

  // =====================================================
  // RENDER
  // =====================================================
  return (
    <div className="space-y-6 animate-[pageEnter_0.45s_cubic-bezier(0.16,1,0.3,1)]">
      
      {/* =====================================================
          DARK HERO HEADER
      ====================================================== */}
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-b from-[#080d1b] via-[#0b1020] to-[#060913] border border-white/[0.08] shadow-2xl shadow-blue-950/20 text-white">
        <div className="pointer-events-none absolute -top-32 -left-20 w-80 h-80 rounded-full bg-blue-600/20 blur-3xl animate-pulse" />
        <div className="pointer-events-none absolute -bottom-32 right-10 w-96 h-96 rounded-full bg-violet-600/20 blur-3xl" />

        <div className="relative z-10 p-5 sm:p-7 lg:p-8">
          <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-6">
            
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 mb-3">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-blue-500/10 border border-blue-400/20 text-[10px] font-black uppercase tracking-[0.16em] text-blue-300">
                  <Sparkles className="w-3 h-3 text-blue-400" />
                  Tax Invoices & Slips
                </span>
                <span className="text-slate-600">•</span>
                <span className="text-[10px] font-bold text-slate-400">
                  {invoices.length} Total Registered Invoices
                </span>
              </div>

              <h1 className="text-2xl sm:text-3xl lg:text-4xl font-black tracking-tight text-white">
                Tax Invoices Ledger
              </h1>

              <p className="mt-1.5 text-xs sm:text-sm text-slate-400 max-w-2xl font-medium leading-relaxed">
                Search sales records by invoice ID, verify custom bill numbers, open printable thermal slips and manage accounts.
              </p>
            </div>

            {/* ACTION BUTTONS */}
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={fetchInvoices}
                disabled={loading}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] border border-white/[0.1] text-white text-xs font-black transition-all duration-300 hover:scale-[1.02] active:scale-95 disabled:opacity-60"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-blue-400' : ''}`} />
                <span>Refresh</span>
              </button>

              <Link
                to="/sales/new"
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-blue-600 via-indigo-600 to-violet-600 hover:opacity-95 text-white text-xs font-black shadow-lg shadow-blue-950/40 transition-all duration-300 hover:scale-[1.02] active:scale-95"
              >
                <PlusCircle className="w-4 h-4" />
                <span>New Invoice Checkout</span>
              </Link>
            </div>

          </div>
        </div>
      </section>

      {/* =====================================================
          INVOICE METRICS KPI CARDS
      ====================================================== */}
      <div className="grid grid-cols-1 gap-3">
        
        {/* Total Invoices Count */}
        <div className="premium-card p-3 sm:p-4">
          <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-blue-600 to-indigo-600" />
          <div className="flex items-start justify-between">
            <div>
              <p className="text-[9px] font-black uppercase tracking-[0.12em] text-slate-400">
                Filtered Invoices
              </p>
              <p className="mt-1.5 text-lg sm:text-xl font-black tracking-tight text-slate-900">
                {visibleInvoices.length} Slips
              </p>
              <p className="mt-1 text-xs font-semibold text-slate-400">
                Invoices in date range
              </p>
            </div>
            <div className="w-9 h-9 rounded-xl bg-blue-50 border border-blue-100 text-blue-600 flex items-center justify-center shrink-0">
              <Receipt className="w-4 h-4" />
            </div>
          </div>
        </div>

      </div>

      {/* =====================================================
          SEARCH & DATE FILTERS TOOLBAR
      ====================================================== */}
      <section className="premium-card p-4 sm:p-5 space-y-4">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search invoices by invoice/bill number, customer name, mobile, CNIC, or product..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(formatCnicSearchInput(e.target.value))}
            className="w-full h-11 border border-slate-200 rounded-xl pl-11 pr-4 text-xs sm:text-sm font-medium focus:outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 transition-all"
          />
          {searchTerm && (
            <button
              onClick={() => setSearchTerm('')}
              className="absolute right-3.5 top-1/2 -translate-y-1/2 p-1 rounded-lg text-slate-400 hover:text-slate-600"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Date Filter Presets */}
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3 border-t border-slate-100 pt-3.5">
          <div className="flex flex-wrap gap-1.5 p-1 bg-slate-100/80 rounded-xl border border-slate-200/60">
            {[
              { id: 'all', label: 'All-Time' },
              { id: 'today', label: 'Invoiced Today' },
              { id: 'yesterday', label: 'Invoiced Yesterday' },
              { id: 'dayBeforeYesterday', label: 'Day Before' },
              { id: 'week', label: 'This Week' },
              { id: 'month', label: 'This Month' },
              { id: 'custom', label: 'Custom Range' },
            ].map((preset) => (
              <button
                key={preset.id}
                onClick={() => setFilterPreset(preset.id)}
                className={`px-3 py-1.5 text-xs font-black rounded-lg transition-all ${
                  filterPreset === preset.id
                    ? 'bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow-md shadow-blue-900/20 scale-[1.02]'
                    : 'text-slate-500 hover:text-slate-900 hover:bg-white/80'
                }`}
              >
                {preset.label}
              </button>
            ))}
          </div>

          {filterPreset === 'custom' && (
            <div className="flex items-center gap-2 text-xs font-bold text-slate-500 animate-[pageEnter_0.2s_ease-out]">
              <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5">
                <CalendarRange className="w-3.5 h-3.5 text-blue-600" />
                <DateInput
                  type="date"
                  value={customStartDate}
                  onChange={(e) => setCustomStartDate(e.target.value)}
                  className="bg-transparent text-xs font-black text-slate-700 outline-none"
                />
              </div>

              <span>to</span>

              <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5">
                <CalendarRange className="w-3.5 h-3.5 text-violet-600" />
                <DateInput
                  type="date"
                  value={customEndDate}
                  onChange={(e) => setCustomEndDate(e.target.value)}
                  className="bg-transparent text-xs font-black text-slate-700 outline-none"
                />
              </div>
            </div>
          )}
        </div>
      </section>

      <section className="flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200 bg-white p-2 shadow-sm" aria-label="Invoice type filter">
        {[
          { id: 'Cash', label: 'Cash invoices', count: cashInvoiceCount, Icon: Banknote, activeClass: 'bg-emerald-600 text-white shadow-emerald-900/10' },
          { id: 'Installment', label: 'Installment invoices', count: installmentInvoiceCount, Icon: CreditCard, activeClass: 'bg-indigo-600 text-white shadow-indigo-900/10' },
          { id: 'All', label: 'All invoices', count: filteredInvoices.length, Icon: Receipt, activeClass: 'bg-slate-900 text-white shadow-slate-900/10' },
        ].map(({ id: type, label, count, Icon, activeClass }) => (
          <button key={type} type="button" onClick={() => setInvoiceTypeFilter(type)} aria-pressed={invoiceTypeFilter === type}
            className={`inline-flex min-h-10 items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-black transition ${invoiceTypeFilter === type ? `${activeClass} shadow-md` : 'text-slate-600 hover:bg-slate-100'}`}>
            <Icon className="h-4 w-4" />
            <span>{label}</span>
            <span className={`rounded-full px-2 py-0.5 text-[10px] ${invoiceTypeFilter === type ? 'bg-white/20' : 'bg-slate-100 text-slate-500'}`}>{count}</span>
          </button>
        ))}
      </section>

      {/* =====================================================
          INVOICES LEDGER TABLE
      ====================================================== */}
      {!loading && isInvoiceLookupTerm && !hasInvoiceNumberMatch && filteredInvoices.length > 0 && (
        <div
          role="status"
          className="mb-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-4 text-center text-sm font-black text-amber-900"
        >
          No invoice number matched &quot;{invoiceSearchTerm}&quot;. Other search matches are shown below.
        </div>
      )}
      <DataTable
        columns={invoiceColumns}
        rows={visibleInvoices}
        loading={loading}
        page={page}
        pageSize={PAGE_SIZE}
        onPageChange={setPage}
        emptyIcon={FileText}
        emptyTitle={invoiceSearchTerm ? `No matching ${invoiceTypeFilter === 'All' ? 'invoice' : invoiceTypeFilter.toLowerCase() + ' invoice'} found for "${invoiceSearchTerm}".` : `No ${invoiceTypeFilter === 'All' ? '' : invoiceTypeFilter.toLowerCase() + ' '}invoices found`}
        emptyHint={invoiceSearchTerm ? 'Try another invoice number, customer, or product search.' : filterPreset !== 'all' ? 'Try switching the date filter to All-Time.' : 'Click another invoice type above or create a new invoice checkout.'}
        maxTableHeight="65vh"
        enablePageJump
      />

      {/* CONFIRM DELETE MODAL */}
      <ConfirmModal
        isOpen={!!confirmConfig}
        onClose={() => setConfirmConfig(null)}
        onConfirm={async () => {
          if (confirmConfig?.onConfirm) {
            await confirmConfig.onConfirm();
          }
          setConfirmConfig(null);
        }}
        title={confirmConfig?.title || 'Confirm Action'}
        message={confirmConfig?.message || 'Are you sure you want to proceed?'}
      />

    </div>
  );
};

export default Invoices;
