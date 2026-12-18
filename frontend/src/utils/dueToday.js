export const groupDueInvoices = (installments = []) => {
  const groups = new Map();
  for (const item of installments) {
    const plan = item.installmentPlan || {};
    const sale = plan.sale || {};
    const key = String(sale._id || plan._id || item._id);
    if (!groups.has(key)) groups.set(key, { key, plan, sale, items: [] });
    groups.get(key).items.push(item);
  }
  return Array.from(groups.values());
};
