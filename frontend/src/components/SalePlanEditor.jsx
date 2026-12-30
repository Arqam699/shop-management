import DateInput from './DateInput';

export default function SalePlanEditor({ plan, formData, onChange, planDiscount, setPlanDiscount,
  initialAmount, setInitialAmount,
  books, bookId, setBookId, unpaidCount, revisedBalance, unpaidSchedule, setUnpaidSchedule, paidInstallments, unpaidInstallments = [],
  payments, editReceipt }) {
  const inputClass = 'mt-1 h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm';
  const showDownPayment = Number(plan?.downPayment || 0) > 0.005;
  const showFirstInstallmentPayment = Number(plan?.initialInstallmentPaidAmount || 0) > 0.005;
  return <div className="space-y-4">
    <h3 className="text-sm font-black text-slate-900">Deal and installment terms</h3>
    <div className="grid gap-4 rounded-2xl border border-indigo-100 bg-indigo-50/40 p-4 sm:grid-cols-2">
      {[
        ['installmentDuration', 'Duration (total months)', 1, 36, 1],
        ['markupPercentage', 'Markup (%)', 0, undefined, 0.01],
      ].map(([name, label, min, max, step]) => <label key={name} className="text-xs font-bold text-slate-600">{label}
        <input type="number" name={name} min={min} max={max} step={step} required value={formData[name]} onChange={onChange} className={inputClass} />
      </label>)}
      {plan && <>
        {showDownPayment && <label className="text-xs font-bold text-slate-600">Down payment received{plan.treatDownPaymentAsFirstInstallment ? ' (Installment #1)' : ''}<input type="number" name="downPayment" min="0" step="0.01" required value={formData.downPayment} onChange={onChange} className={inputClass} /></label>}
        {showFirstInstallmentPayment && <label className="text-xs font-bold text-slate-600">{plan.treatDownPaymentAsFirstInstallment ? 'Initial installment received (Installment #2)' : 'Initial first installment received'}<input type="number" min="0" step="0.01" required value={initialAmount} onChange={(event) => setInitialAmount(event.target.value)} className={inputClass} /></label>}
        <label className="text-xs font-bold text-slate-600">Total plan discount<input type="number" min="0" step="0.01" required value={planDiscount} onChange={(event) => setPlanDiscount(event.target.value)} className={inputClass} /></label>
        <label className="text-xs font-bold text-slate-600">Book<select value={bookId} onChange={(event) => setBookId(event.target.value)} className={inputClass}><option value="">Unassigned</option>{books.map((book) => <option key={book._id} value={book._id}>{book.name}</option>)}</select></label>
      </>}
    </div>
    {plan && <>
      <section className="space-y-3 rounded-2xl border border-slate-200 p-4">
        <h3 className="text-sm font-black">Installment schedule — paid and unpaid</h3>
        <p className="text-xs text-slate-500">{paidInstallments.length} paid row(s), {unpaidCount} unpaid installment(s). Unpaid amounts and dates recalculate automatically when sale terms change. You can also edit unpaid rows below.</p>
        {paidInstallments.map((row) => <div key={row._id || row.installmentNumber} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs">
          <span className="font-black text-emerald-900">#{row.installmentNumber} · {Number(row.remainingAmount || 0) > 0.005 ? 'Received portion' : 'Paid'}</span>
          <span className="font-bold text-emerald-800">Paid amount: {Number(row.displayPaidAmount ?? row.paidAmount ?? 0).toLocaleString()}</span>
          <span className="text-emerald-700">Payment date: {row.paidDate ? String(row.paidDate).slice(0, 10) : '—'}</span>
        </div>)}
        {unpaidSchedule && <>
          {unpaidSchedule.map((row, index) => <div key={index} className="grid grid-cols-[auto_1fr_1fr] items-center gap-2">
            <span className="text-xs font-bold">#{row.installmentNumber || index + 1}<span className="block text-[9px] text-amber-700">Unpaid</span></span>
            <input aria-label={`Unpaid installment ${index + 1} amount`} type="number" min="0.01" step="0.01" required value={row.amount} onChange={(event) => setUnpaidSchedule((rows) => rows.map((item, i) => i === index ? { ...item, amount: event.target.value } : item))} className="h-10 min-w-0 rounded-lg border px-2 text-xs" />
            <DateInput aria-label={`Unpaid installment ${index + 1} due date`} type="date" required value={row.dueDate} onChange={(event) => setUnpaidSchedule((rows) => rows.map((item, i) => i === index ? { ...item, dueDate: event.target.value } : item))} className="h-10 min-w-0 rounded-lg border px-2 text-xs" />
          </div>)}
          <p className="text-xs font-bold">Schedule total: {unpaidSchedule.reduce((sum, row) => sum + Number(row.amount || 0), 0).toLocaleString()} / Remaining: {Math.max(0, revisedBalance).toLocaleString()}</p>
        </>}
        {!unpaidSchedule && unpaidInstallments.map((row) => <div key={row._id || row.installmentNumber} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs">
          <span className="font-black text-amber-900">#{row.installmentNumber} · Unpaid</span>
          <span className="font-bold text-amber-900">Due: {Number(row.remainingAmount ?? row.amount ?? 0).toLocaleString()}</span>
          <span className="text-amber-800">Due date: {row.dueDate ? String(row.dueDate).slice(0, 10) : '—'}</span>
        </div>)}
        {!unpaidSchedule && unpaidInstallments.length === 0 && <p className="rounded-xl bg-slate-50 p-3 text-xs text-slate-500">No unpaid installments remain.</p>}
      </section>
      {payments.length > 0 && <details className="rounded-2xl border border-slate-200 p-4">
        <summary className="cursor-pointer text-sm font-black">Received receipts ({payments.length}) — edit amount or date</summary>
        <p className="mt-2 text-xs text-slate-500">These are separately recorded payments. Down payment and paid installment amounts are listed in the schedule above.</p>
        {payments.map((payment) => <div key={payment._id} className="mt-3 flex items-center justify-between gap-3 border-t pt-3 text-xs">
          <span>Receipt {payment.paymentId} · {String(payment.paymentDate || '').slice(0, 10)} · {Number(payment.amount || 0).toLocaleString()}</span>
          <button type="button" disabled={Number(payment.planRevision || 0) !== Number(plan.revisionNumber || 0)} onClick={() => editReceipt({ ...payment, paymentDate: String(payment.paymentDate || '').slice(0, 10) })} className="rounded-lg bg-blue-50 px-3 py-2 font-bold text-blue-700 disabled:opacity-40">Edit</button>
        </div>)}
      </details>}
      {plan.revisions?.length > 0 && <details className="rounded-2xl border border-slate-200 p-4"><summary className="cursor-pointer text-sm font-black">Sale edit history</summary>
        {[...plan.revisions].reverse().map((revision, index) => <div key={index} className="mt-3 border-t pt-3 text-xs text-slate-600"><p className="font-bold">Revision {Number(revision.revisionNumber || 0) + 1} · {String(revision.revisedAt || '').slice(0, 10)}</p>{(revision.changeSummary || []).map((change, i) => <p key={i} className="mt-1">{change}</p>)}</div>)}
      </details>}
    </>}
  </div>;
}
