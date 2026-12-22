import test from 'node:test';
import assert from 'node:assert/strict';
import { calculate, seedData } from '../src/analytics.mjs';

test('FIFO uses oldest receipt first and produces exact seed totals', () => {
  const result = calculate(seedData);
  assert.deepEqual(result.details[0].allocations, [
    { receiptId: 'r1', quantity: 1, unitCost: 80000 },
    { receiptId: 'r2', quantity: 1, unitCost: 100000 },
  ]);
  assert.equal(result.summary.revenue, 690000);
  assert.equal(result.summary.cogs, 400000);
  assert.equal(result.summary.expenses, 129000);
  assert.equal(result.summary.profit, 161000);
  assert.ok(Math.abs(result.summary.margin - 161 / 690 * 100) < 1e-10);
  assert.equal(result.summary.stockQuantity, 4);
  assert.equal(result.summary.stockValue, 280000);
  assert.deepEqual(result.stock, [
    { product: 'Товар А', quantity: 1, value: 100000 },
    { product: 'Товар Б', quantity: 3, value: 180000 },
  ]);
});

test('period report preserves preceding FIFO movements and cutoff stock', () => {
  const result = calculate(seedData, { from: '2026-12-06', to: '2026-12-06' });
  assert.equal(result.details.length, 1);
  assert.equal(result.receipts.length, 0);
  assert.equal(result.sales.length, 1);
  assert.equal(result.details[0].cogs, 100000);
  assert.deepEqual(result.details[0].allocations, [
    { receiptId: 'r2', quantity: 1, unitCost: 100000 },
  ]);
  assert.equal(result.summary.revenue, 150000);
  assert.equal(result.summary.profit, 20000);
  assert.equal(result.summary.stockQuantity, 6);
  assert.equal(result.summary.stockValue, 400000);
});

test('new receipt and sale recalculate FIFO, oversell and invalid quantities are rejected', () => {
  const data = structuredClone(seedData);
  data.receipts.push({ id: 'r4', date: '2026-12-08', product: 'Товар А', quantity: 2, unitCost: 110000 });
  data.sales.push({ id: 's4', date: '2026-12-09', marketplace: 'WB', product: 'Товар А', quantity: 2, unitPrice: 160000, commission: 10000, logistics: 5000, advertising: 0 });
  const result = calculate(data);
  assert.equal(result.details[3].cogs, 210000);
  assert.equal(result.summary.profit, 256000);
  assert.equal(result.summary.stockValue, 290000);
  data.sales[3].quantity = 4;
  assert.throws(() => calculate(data), /Недостаточно товара/);
  data.sales[3].quantity = 1.5;
  assert.throws(() => calculate(data), /Количество/);
});
