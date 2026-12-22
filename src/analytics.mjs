export const seedData = {
  receipts: [
    { id: 'r1', date: '2026-12-01', product: 'Товар А', quantity: 1, unitCost: 80000 },
    { id: 'r2', date: '2026-12-03', product: 'Товар А', quantity: 3, unitCost: 100000 },
    { id: 'r3', date: '2026-12-04', product: 'Товар Б', quantity: 5, unitCost: 60000 },
  ],
  sales: [
    { id: 's1', date: '2026-12-05', marketplace: 'Ozon', product: 'Товар А', quantity: 2, unitPrice: 150000, commission: 30000, logistics: 10000, advertising: 15000 },
    { id: 's2', date: '2026-12-06', marketplace: 'WB', product: 'Товар А', quantity: 1, unitPrice: 150000, commission: 15000, logistics: 5000, advertising: 10000 },
    { id: 's3', date: '2026-12-07', marketplace: 'Ozon', product: 'Товар Б', quantity: 2, unitPrice: 120000, commission: 24000, logistics: 12000, advertising: 8000 },
  ],
};

function integer(value, label, min = 0) {
  if (!Number.isSafeInteger(value) || value < min) {
    throw new Error(`${label}: требуется целое число не меньше ${min}`);
  }
}

function checked(value) {
  if (!Number.isSafeInteger(value)) throw new Error('Слишком большое значение расчёта');
  return value;
}

function date(value, label) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new Error(`${label}: ожидается дата ГГГГ-ММ-ДД`);
  }
  const time = Date.parse(`${value}T00:00:00Z`);
  if (!Number.isFinite(time) || new Date(time).toISOString().slice(0, 10) !== value) {
    throw new Error(`${label}: некорректная дата`);
  }
}

function validate(data, from, to) {
  if (!data || !Array.isArray(data.receipts) || !Array.isArray(data.sales)) {
    throw new Error('Ожидаются списки поступлений и продаж');
  }
  if (from != null && from !== '') date(from, 'Начало периода');
  if (to != null && to !== '') date(to, 'Конец периода');
  if (from && to && from > to) throw new Error('Начало периода позже окончания');

  for (const [type, operations] of [['receipt', data.receipts], ['sale', data.sales]]) {
    const ids = new Set();
    for (const item of operations) {
      if (!item || (typeof item.id !== 'string' && !Number.isSafeInteger(item.id)) || item.id === '' || ids.has(item.id)) {
        throw new Error('Идентификаторы операций должны быть уникальными');
      }
      ids.add(item.id);
      if (typeof item.product !== 'string' || !item.product.trim()) throw new Error('Укажите товар');
      date(item.date, 'Дата операции');
      integer(item.quantity, 'Количество', 1);
      if (type === 'receipt') integer(item.unitCost, 'Цена закупки');
      else {
        if (!['Ozon', 'WB'].includes(item.marketplace)) throw new Error('Неизвестный маркетплейс');
        integer(item.unitPrice, 'Цена продажи');
        integer(item.commission, 'Комиссия');
        integer(item.logistics, 'Логистика');
        integer(item.advertising, 'Реклама');
      }
    }
  }
}

const emptyFinancials = () => ({ revenue: 0, cogs: 0, expenses: 0, profit: 0, margin: null });
const marginFor = (revenue, profit) => revenue === 0 ? null : profit / revenue * 100;

function accumulate(target, row) {
  for (const field of ['revenue', 'cogs', 'expenses', 'profit']) {
    target[field] = checked(target[field] + row[field]);
  }
  target.margin = marginFor(target.revenue, target.profit);
}

function getProduct(groups, product) {
  if (!groups.has(product)) groups.set(product, { product, ...emptyFinancials(), stockQuantity: 0, stockValue: 0 });
  return groups.get(product);
}

export function calculate(data, { from, to } = {}) {
  validate(data, from, to);

  const inPeriod = item => (!from || item.date >= from) && (!to || item.date <= to);
  const receipts = data.receipts.filter(inPeriod).sort((a, b) => a.date.localeCompare(b.date));
  const sales = data.sales.filter(inPeriod).sort((a, b) => a.date.localeCompare(b.date));

  const events = [
    ...data.receipts.map((item, index) => ({ type: 'receipt', item, index })),
    ...data.sales.map((item, index) => ({ type: 'sale', item, index })),
  ].sort((a, b) => a.item.date.localeCompare(b.item.date)
    || (a.type === b.type ? a.index - b.index : a.type === 'receipt' ? -1 : 1));

  const lots = new Map();
  const byProduct = new Map();
  const byMarketplace = new Map();
  const details = [];
  const summary = { ...emptyFinancials(), stockQuantity: 0, stockValue: 0 };

  for (const { type, item } of events) {
    if (to && item.date > to) break;

    if (!lots.has(item.product)) lots.set(item.product, { items: [], cursor: 0 });
    const queue = lots.get(item.product);
    const product = getProduct(byProduct, item.product);
    if (type === 'receipt') {
      checked(item.quantity * item.unitCost);
      queue.items.push({ receiptId: item.id, quantity: item.quantity, unitCost: item.unitCost });
      continue;
    }

    let remaining = item.quantity;
    let cogs = 0;
    const allocations = [];
    while (remaining > 0 && queue.cursor < queue.items.length) {
      const lot = queue.items[queue.cursor];
      const used = Math.min(remaining, lot.quantity);
      allocations.push({ receiptId: lot.receiptId, quantity: used, unitCost: lot.unitCost });
      cogs = checked(cogs + checked(used * lot.unitCost));
      lot.quantity -= used;
      remaining -= used;
      if (lot.quantity === 0) queue.cursor++;
    }
    if (remaining > 0) {
      throw new Error(`Недостаточно товара «${item.product}» на ${item.date}: не хватает ${remaining} шт.`);
    }

    if (!inPeriod(item)) continue;
    const revenue = checked(item.quantity * item.unitPrice);
    const expenses = checked(checked(item.commission + item.logistics) + item.advertising);
    const profit = checked(checked(revenue - cogs) - expenses);
    const detail = { ...item, revenue, cogs, expenses, profit, margin: marginFor(revenue, profit), allocations };
    details.push(detail);

    if (!byMarketplace.has(item.marketplace)) {
      byMarketplace.set(item.marketplace, { marketplace: item.marketplace, ...emptyFinancials() });
    }
    accumulate(summary, detail);
    accumulate(product, detail);
    accumulate(byMarketplace.get(item.marketplace), detail);
  }

  const stock = [];
  for (const [product, queue] of lots) {
    let quantity = 0;
    let value = 0;
    for (let i = queue.cursor; i < queue.items.length; i++) {
      const lot = queue.items[i];
      quantity = checked(quantity + lot.quantity);
      value = checked(value + checked(lot.quantity * lot.unitCost));
    }
    stock.push({ product, quantity, value });
    getProduct(byProduct, product).stockQuantity = quantity;
    getProduct(byProduct, product).stockValue = value;
    summary.stockQuantity = checked(summary.stockQuantity + quantity);
    summary.stockValue = checked(summary.stockValue + value);
  }

  return {
    summary,
    byProduct: [...byProduct.values()],
    byMarketplace: [...byMarketplace.values()],
    stock,
    details,
    receipts,
    sales,
  };
}
