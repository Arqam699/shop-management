import { useId, useState } from 'react';

const searchText = (value) => String(value ?? '').toLowerCase().replace(/[-\s]+/g, '');

export default function SaleProductPicker({ products, productId, selectedProductIds = [], onSelect, currency = 'PKR' }) {
  const inputId = useId();
  const [search, setSearch] = useState('');
  const selected = products.find((product) => String(product._id) === String(productId));
  const terms = search.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const matches = terms.length ? products.filter((product) => {
    const fields = [product.name, product.brand, product.model, product.category, product.sku,
      product.serialNumber, product.imei, product.chassisNumber, product.engineNumber, product.supplier];
    return terms.every((term) => fields.some((value) => searchText(value).includes(searchText(term))));
  }) : [];
  const money = (amount) => `${currency} ${Number(amount || 0).toLocaleString()}`;
  const identifiers = (product) => [
    ['Serial', product.serialNumber], ['IMEI', product.imei],
    ['Chassis', product.chassisNumber], ['Engine', product.engineNumber],
  ].filter(([, value]) => value);

  return <div className="space-y-3">
    <label htmlFor={inputId} className="block text-xs font-bold text-slate-600">Search inventory product</label>
    <div className="relative z-30">
    <input id={inputId} type="search" autoComplete="off" value={search}
      onChange={(event) => setSearch(event.target.value)}
      onKeyDown={(event) => { if (event.key === 'Enter') event.preventDefault(); }}
      placeholder="Name, brand, model, SKU, serial, IMEI or chassis..."
      className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm outline-none focus:border-blue-500" />
    {terms.length > 0 && <>
      <div className="fixed inset-0 z-20" onMouseDown={() => setSearch('')} />
      <div className="absolute left-0 right-0 top-full z-40 mt-2 max-h-72 space-y-1 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-2 shadow-2xl" aria-label="Product search results">
      {matches.length === 0 ? <p role="status" className="p-4 text-center text-xs font-bold text-slate-500">No matching products found.</p> : matches.map((product) => <button key={product._id} type="button"
        onClick={() => { onSelect(product._id); setSearch(''); }}
        onMouseDown={(event) => event.preventDefault()}
        className="block w-full rounded-xl border border-transparent p-3 text-left hover:border-violet-200 hover:bg-violet-50 focus-visible:outline-blue-500">
        <p className="text-sm font-black text-slate-900">{product.name} <span className="text-xs text-blue-700">SKU {product.sku || '—'}</span>
          {selectedProductIds.some((selectedId) => String(selectedId) === String(product._id)) && <span className="ml-2 inline-flex rounded-full bg-emerald-100 px-2 py-0.5 align-middle text-[9px] font-black uppercase tracking-wide text-emerald-700">Already selected</span>}
        </p>
        <p className="mt-1 text-xs text-slate-600">{[product.brand, product.model, product.category].filter(Boolean).join(' · ')}</p>
        <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[10px] text-slate-600">
          {identifiers(product).map(([label, value]) => <span key={label}>{label}: {value}</span>)}
          <span className={`rounded-full px-2 py-0.5 font-bold ${Number(product.quantity ?? 0) <= 0 ? 'bg-rose-100 text-rose-700' : Number(product.quantity ?? 0) <= Number(product.minStockLevel ?? 5) ? 'bg-amber-100 text-amber-700' : 'bg-emerald-100 text-emerald-700'}`}>
            {Number(product.quantity ?? 0) <= 0 ? 'Out of stock' : Number(product.quantity ?? 0) <= Number(product.minStockLevel ?? 5) ? `Low stock · ${Number(product.quantity)} left` : `In stock · ${Number(product.quantity)} available`}
          </span>
          <span className="font-bold text-slate-700">Cost: {money(product.purchasePrice)}</span>
          <span className="font-bold text-violet-700">Sale price: {money(product.salePrice)}</span>
          {product.supplier && <span>Supplier: {product.supplier}</span>}
          {product.warrantyPeriod && <span>Warranty: {product.warrantyPeriod}</span>}
        </div>
      </button>)}
      </div>
    </>}
    </div>
    {selected ? <div className="rounded-xl border border-blue-100 bg-blue-50/50 p-3">
      <h4 className="text-sm font-black text-blue-900">Selected: {selected.name}</h4>
      <dl className="mt-3 grid gap-3 sm:grid-cols-2">
        {[
          ['SKU / Product ID', selected.sku], ['Category', selected.category],
          ['Brand', selected.brand], ['Model', selected.model], ...identifiers(selected),
          ['Available stock', selected.quantity ?? 0], ['Stock status', selected.status],
          ['Inventory purchase price', money(selected.purchasePrice)], ['Inventory selling price', money(selected.salePrice)],
          ['Supplier', selected.supplier], ['Warranty', selected.warrantyPeriod],
        ].map(([label, value]) => <div key={label} className="min-w-0"><dt className="text-[10px] font-bold uppercase text-slate-400">{label}</dt><dd className="mt-1 break-words text-xs font-semibold text-slate-800">{value === '' || value == null ? '—' : value}</dd></div>)}
      </dl>
      <p className="mt-3 text-[10px] text-slate-500">Invoice quantity and prices can be adjusted below.</p>
    </div> : <p className="text-xs text-slate-500">{productId ? 'This invoice product is no longer available in inventory. Search to choose a replacement.' : 'Search and select a product above.'}</p>}
  </div>;
}
