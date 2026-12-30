import DateInput from './DateInput';

export default function SaleEditDialogs({ reviewing, closeReview, isSaving, confirm, customerName, comparison,
  unpaidCount, editingReceipt, setEditingReceipt, savingReceipt, saveReceipt }) {
  const show = (node) => { if (node && !node.open) node.showModal(); };
  const dialogClass = 'm-auto max-h-[90vh] w-[calc(100%-2rem)] max-w-xl overflow-y-auto rounded-2xl bg-white p-6 shadow-xl backdrop:bg-slate-950/60';
  return <>
    {reviewing && <dialog ref={show} onCancel={(event) => { event.preventDefault(); if (!isSaving) closeReview(); }} aria-labelledby="review-sale-title" className={dialogClass}>
      <h2 id="review-sale-title" className="text-lg font-black">Review complete sale changes</h2>
      <p className="mt-2 text-sm text-slate-600">Customer: {customerName}. Received-payment history stays linked to this invoice.</p>
      <table className="mt-4 w-full text-left text-sm"><thead><tr><th className="py-2">Amount</th><th>Before</th><th>After</th></tr></thead><tbody>
        {comparison.map(([label, before, after]) => <tr key={label} className="border-t"><th className="py-3">{label}</th><td>{Number(before).toLocaleString()}</td><td className="font-bold">{Number(after).toLocaleString()}</td></tr>)}
      </tbody></table>
      <p className="mt-3 text-xs text-slate-500">{unpaidCount} unpaid installments will remain after this change.</p>
      <div className="mt-5 flex justify-end gap-3"><button type="button" disabled={isSaving} onClick={closeReview} className="rounded-xl border px-4 py-2 text-sm font-bold">Back to edit</button><button type="button" disabled={isSaving} onClick={confirm} className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-bold text-white disabled:opacity-50">{isSaving ? 'Saving...' : 'Confirm & Save'}</button></div>
    </dialog>}
    {editingReceipt && <dialog ref={show} onCancel={(event) => { event.preventDefault(); if (!savingReceipt) setEditingReceipt(null); }} aria-label="Edit payment receipt" className={dialogClass}>
      <form onSubmit={(event) => { event.preventDefault(); saveReceipt(); }} className="space-y-4">
        <h2 className="text-lg font-black">Edit receipt {editingReceipt.paymentId}</h2>
        <label className="block text-sm font-bold">Received amount<input type="number" min="0.01" step="0.01" required value={editingReceipt.amount} onChange={(event) => setEditingReceipt((receipt) => ({ ...receipt, amount: event.target.value }))} className="mt-1 h-11 w-full rounded-xl border px-3" /></label>
        <label className="block text-sm font-bold">Payment date<DateInput type="date" required value={editingReceipt.paymentDate} onChange={(event) => setEditingReceipt((receipt) => ({ ...receipt, paymentDate: event.target.value }))} className="mt-1 h-11 w-full rounded-xl border px-3" /></label>
        <div className="flex justify-end gap-3"><button type="button" disabled={savingReceipt} onClick={() => setEditingReceipt(null)} className="rounded-xl border px-4 py-2 text-xs font-bold">Cancel</button><button type="submit" disabled={savingReceipt} className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white">{savingReceipt ? 'Saving...' : 'Save receipt'}</button></div>
      </form>
    </dialog>}
  </>;
}
