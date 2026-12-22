import { calculate, seedData } from './analytics.mjs';

const $ = (selector) => document.querySelector(selector);
const storageKey = 'expim-analytics-v1';
const currency = new Intl.NumberFormat('ru-RU', {
  style: 'currency', currency: 'RUB', minimumFractionDigits: 0, maximumFractionDigits: 2,
});
const number = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 1 });
const money = (kopecks) => currency.format(kopecks / 100);
const margin = (value) => value === null ? 'Нет продаж' : new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 }).format(value) + '%';
const dateText = (date) => date.split('-').reverse().join('.');
const marketplace = (name) => name === 'WB' ? 'Wildberries' : name;
const html = (str) => String(str).replace(/[&<>"']/g, (char) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[char]);
const tone = (value) => value > 0 ? 'positive' : value < 0 ? 'negative' : '';

let data = structuredClone(seedData);
let filters = {};
let readMessage = '';
try {
  const saved = localStorage.getItem(storageKey);
  if (saved) {
    const parsed = JSON.parse(saved);
    calculate(parsed);
    data = parsed;
  }
} catch {
  readMessage = 'Не удалось прочитать сохранённые операции. Открыты демонстрационные данные';
}

function setNotice(text, error = false) {
  $('#status').textContent = text;
  $('#status').classList.toggle('error', error);
}

function commit(newData) {
  calculate(newData);
  const nextReport = calculate(newData, filters);
  let persisted = true;
  try { localStorage.setItem(storageKey, JSON.stringify(newData)); } catch { persisted = false; }
  data = newData;
  paint(nextReport);
  return persisted;
}

function metric(title, value, caption, classes = '') {
  return `<dl class="metric ${classes}"><dt>${html(title)}</dt><dd>${html(value)}</dd><small>${html(caption)}</small></dl>`;
}

function table(target, headers, rows, left = [0]) {
  const cell = (value, index, tag) => {
    const descriptor = typeof value === 'object' && value !== null ? value : { text: value };
    const cls = [left.includes(index) ? 'left' : '', descriptor.cls || ''].filter(Boolean).join(' ');
    return `<${tag} class="${html(cls)}">${html(descriptor.text)}</${tag}>`;
  };
  if (!rows.length) {
    $(target).innerHTML = '<p class="empty">За выбранный период операций нет</p>';
    return;
  }
  $(target).innerHTML = `<table><thead><tr>${headers.map((value, i) => cell(value, i, 'th')).join('')}</tr></thead><tbody>${rows.map((row) => '<tr>' + row.map((value, i) => cell(value, i, 'td')).join('') + '</tr>').join('')}</tbody></table>`;
}

function chart(selector, entries) {
  if (!entries.length) {
    $(selector).innerHTML = '<p class="empty">За выбранный период продаж нет</p>';
    return;
  }
  const max = Math.max(1, ...entries.map((item) => Math.abs(item.value)));
  $(selector).innerHTML = entries.map(({ label, value, type }) => {
    const width = Math.abs(value) / max * 100;
    return `<div class="chart-item"><span class="chart-label">${html(label)}</span><div class="bar-track" aria-hidden="true"><div class="bar ${value < 0 ? 'loss' : html(type || '')}" style="width:${width}%"></div></div><strong class="${type === 'cost' || type === 'expense' ? '' : tone(value)}">${html(money(value))}</strong></div>`;
  }).join('');
}

function paint(report) {
  const { summary: s, byProduct, byMarketplace, stock, details, receipts, sales } = report;
  $('#metrics').innerHTML = [
    metric('Выручка', money(s.revenue), 'До вычета расходов'),
    metric('Себестоимость', money(s.cogs), 'По методу FIFO'),
    metric('Расходы', money(s.expenses), 'Комиссия, логистика, реклама'),
    metric('Прибыль', money(s.profit), 'После себестоимости и расходов', `highlight ${tone(s.profit)}`),
    metric('Маржинальность', margin(s.margin), 'Прибыль / выручка'),
    metric('Стоимость остатков', money(s.stockValue), 'По цене закупки на конец периода'),
    metric('Единиц в остатке', number.format(s.stockQuantity), 'На конец периода'),
    metric('Продано единиц', number.format(sales.reduce((sum, sale) => sum + sale.quantity, 0)), 'За выбранный период'),
  ].join('');
  chart('#finance-chart', [
    { label: 'Выручка', value: s.revenue },
    { label: 'Себестоимость', value: s.cogs, type: 'cost' },
    { label: 'Расходы', value: s.expenses, type: 'expense' },
    { label: 'Прибыль', value: s.profit },
  ]);
  chart('#market-chart', byMarketplace.map((m) => ({
    label: marketplace(m.marketplace), value: m.profit,
  })));
  const headers = ['Товар', 'Выручка', 'Себестоимость', 'Расходы', 'Прибыль', 'Маржа', 'Остаток, шт.', 'Стоимость остатков'];
  const financialCells = (row) => [money(row.revenue), money(row.cogs), money(row.expenses),
    { text: money(row.profit), cls: tone(row.profit) }, margin(row.margin)];
  table('#products-table', headers, byProduct.map((p) => [p.product, ...financialCells(p), number.format(p.stockQuantity), money(p.stockValue)]));
  table('#market-table', ['Площадка', ...headers.slice(1, 6)], byMarketplace.map((m) => [marketplace(m.marketplace), ...financialCells(m)]));
  table('#stock-table', ['Товар', 'Количество, шт.', 'Стоимость'], stock.map((p) => [p.product, number.format(p.quantity), money(p.value)]));
  table('#receipts-view', ['Дата', 'Товар', 'Количество, шт.', 'Цена закупки', 'Стоимость'], receipts.map((r) => [dateText(r.date), r.product, number.format(r.quantity), money(r.unitCost), money(r.quantity * r.unitCost)]), [0, 1]);
  table('#sales-view', ['Дата', 'Площадка', 'Товар', 'Количество, шт.', 'Цена за ед.', 'Выручка', 'Комиссия', 'Логистика', 'Реклама'],
    sales.map((r) => [dateText(r.date), marketplace(r.marketplace), r.product, number.format(r.quantity), money(r.unitPrice), money(r.quantity * r.unitPrice), money(r.commission), money(r.logistics), money(r.advertising)]), [0, 1, 2]);
  const receiptById = new Map(data.receipts.map((r) => [r.id, r]));
  $('#details-view').innerHTML = details.length ? details.map((d) => `<details class="detail"><summary>${html(dateText(d.date))} · ${html(d.product)} · ${html(marketplace(d.marketplace))} · ${html(number.format(d.quantity))} шт. · прибыль <span class="${tone(d.profit)}">${html(money(d.profit))}</span></summary><div class="detail-content"><p>Выручка ${html(money(d.revenue))} − себестоимость ${html(money(d.cogs))} − расходы ${html(money(d.expenses))} = прибыль ${html(money(d.profit))}</p><p>Комиссия ${html(money(d.commission))}, логистика ${html(money(d.logistics))}, реклама ${html(money(d.advertising))}</p><div class="table-wrap"><table><thead><tr><th>Дата поступления партии</th><th>Количество, шт.</th><th>Цена закупки за ед.</th><th>Себестоимость</th></tr></thead><tbody>${d.allocations.map((a) => `<tr><td>${html(receiptById.has(a.receiptId) ? dateText(receiptById.get(a.receiptId).date) : a.receiptId)}</td><td>${html(number.format(a.quantity))}</td><td>${html(money(a.unitCost))}</td><td>${html(money(a.quantity * a.unitCost))}</td></tr>`).join('')}</tbody></table></div></div></details>`).join('') : '<p class="empty">За выбранный период продаж нет</p>';
  const allProducts = Array.from(new Set(data.receipts.map((r) => r.product))).sort((a, b) => a.localeCompare(b, 'ru'));
  $('#products-list').replaceChildren(...allProducts.map((p) => new Option(p, p)));
}

function render() {
  const report = calculate(data, filters);
  paint(report);
  const from = filters.from ? dateText(filters.from) : 'с начала учёта';
  const to = filters.to ? dateText(filters.to) : 'последняя операция';
  setNotice(readMessage || `Период: ${from} / ${to}. Остатки рассчитаны по всем движениям до конца периода`);
  readMessage = '';
}
$('#period-form').addEventListener('submit', (event) => {
  event.preventDefault();
  const from = $('#from').value;
  const to = $('#to').value;
  if (from && to && from > to) {
    setNotice('Дата начала не может быть позже даты окончания', true);
    return;
  }
  const next = { ...(from && { from }), ...(to && { to }) };
  try {
    const report = calculate(data, next);
    filters = next;
    paint(report);
    setNotice(`Период: ${from ? dateText(from) : 'с начала учёта'} / ${to ? dateText(to) : 'последняя операция'}. Остатки рассчитаны по всем движениям до конца периода`);
  } catch (error) {
    setNotice(error.message, true);
  }
});
$('#all-time').addEventListener('click', () => {
  $('#period-form').reset();
  filters = {};
  render();
});
$('#reset').addEventListener('click', () => {
  if (!window.confirm('Восстановить исходные демонстрационные данные? Добавленные операции будут удалены из локального хранилища.')) return;
  try {
    try { localStorage.removeItem(storageKey); } catch { /* Сброс доступен и без хранилища */ }
    data = structuredClone(seedData);
    filters = {};
    $('#period-form').reset();
    render();
    setNotice('Демонстрационные данные восстановлены');
  } catch (error) {
    setNotice(error.message, true);
  }
});

const tabs = Array.from(document.querySelectorAll('[data-tab]'));
function showTab(name) {
  for (const tab of tabs) {
    const active = tab.dataset.tab === name;
    tab.setAttribute('aria-selected', String(active));
    tab.tabIndex = active ? 0 : -1;
    $(`#${tab.dataset.tab}-view`).hidden = !active;
  }
}
tabs.forEach((tab) => tab.addEventListener('click', () => showTab(tab.dataset.tab)));
$('.tabs').addEventListener('keydown', (event) => {
  if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
  const current = tabs.findIndex((tab) => tab.getAttribute('aria-selected') === 'true');
  const next = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1
    : (current + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
  event.preventDefault();
  showTab(tabs[next].dataset.tab);
  tabs[next].focus();
});

const navLinks = Array.from(document.querySelectorAll('nav a'));
navLinks.forEach((link) => link.addEventListener('click', () => {
  navLinks.forEach((item) => item.removeAttribute('aria-current'));
  link.setAttribute('aria-current', 'location');
}));

const dialog = $('#operation-dialog');
const operationForm = $('#operation-form');
const operationField = (name) => operationForm.elements.namedItem(name);
function configureOperation() {
  const isSale = operationField('type').value === 'sale';
  $('#sale-fields').hidden = !isSale;
  $('.field-help').hidden = !isSale;
  $('#price-label').firstChild.textContent = isSale ? 'Цена продажи за единицу, ₽' : 'Цена закупки за единицу, ₽';
  for (const name of ['marketplace', 'commission', 'logistics', 'advertising']) {
    operationField(name).disabled = !isSale;
    operationField(name).required = isSale;
  }
}
function openDialog(type) {
  operationForm.reset();
  operationField('type').value = type;
  operationField('date').value = [...data.receipts, ...data.sales].map((r) => r.date).sort().at(-1) || '2026-12-01';
  $('#form-error').textContent = '';
  configureOperation();
  dialog.showModal();
}
document.querySelectorAll('[data-open]').forEach((button) => button.addEventListener('click', () => openDialog(button.dataset.open)));
document.querySelectorAll('[name=type]').forEach((radio) => radio.addEventListener('change', configureOperation));
$('#close-dialog').addEventListener('click', () => dialog.close());
$('#cancel-dialog').addEventListener('click', () => dialog.close());

function toKopecks(value) {
  if (!/^\d+(?:\.\d{1,2})?$/.test(value)) throw new Error('Суммы должны быть неотрицательными, максимум два знака после запятой');
  const [whole, fraction = ''] = value.split('.');
  const sum = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  if (!Number.isSafeInteger(sum)) throw new Error('Указана слишком большая сумма');
  return sum;
}
operationForm.addEventListener('submit', (event) => {
  event.preventDefault();
  const form = Object.fromEntries(new FormData(operationForm));
  try {
    const product = form.product.trim();
    const quantity = Number(form.quantity);
    if (!product || !Number.isSafeInteger(quantity) || quantity <= 0 || !form.date) throw new Error('Заполните дату, название товара и целое положительное количество');
    const id = typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : String(Date.now()) + '-' + Math.random().toString(36).slice(2);
    const next = structuredClone(data);
    if (form.type === 'receipt') {
      next.receipts.push({ id, date: form.date, product, quantity, unitCost: toKopecks(form.price) });
    } else {
      next.sales.push({ id, date: form.date, marketplace: form.marketplace, product, quantity, unitPrice: toKopecks(form.price), commission: toKopecks(form.commission), logistics: toKopecks(form.logistics), advertising: toKopecks(form.advertising) });
    }
    const persisted = commit(next);
    dialog.close();
    showTab(form.type === 'sale' ? 'sales' : 'receipts');
    const outside = (filters.from && form.date < filters.from) || (filters.to && form.date > filters.to);
    const result = outside ? 'Операция добавлена. Дата находится вне выбранного периода' : 'Операция добавлена, показатели пересчитаны';
    setNotice(persisted ? result : result + '. Хранилище браузера недоступно, данные останутся только до закрытия страницы', !persisted);
  } catch (error) {
    $('#form-error').textContent = error.message || 'Не удалось сохранить операцию';
  }
});

render();
