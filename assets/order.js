/* Basque Bloc order-ahead. No backend on this page — orders POST to a Google Apps Script web app. */

const PRODUCTS = [
  { id: 'blueberry', name: 'Blueberry Basque Cheesecake', price: 160 },
  { id: 'strawberry', name: 'Strawberry Basque Cheesecake', price: 160 },
  { id: 'salted-caramel', name: 'Salted Caramel Basque Cheesecake', price: 175 },
  { id: 'strawberry-cup', name: 'Strawberry Cheesecake Cup', price: 280 },
];

/* Edit these three values to change the pickup window. `end` is the last slot start time. */
const PICKUP = {
  start: '18:30',
  end: '20:30',
  intervalMinutes: 15,
  timeZone: 'Asia/Manila',
};

const MESSENGER_URL = 'https://m.me/BasqueBlocPH';

/*
  After Carlo approves and deploys the Apps Script (see /order-ahead-apps-script/DEPLOY.md),
  paste the web app URL here. Leave as '' for preview — Place Order returns a mock success.
*/
const ORDER_ENDPOINT = '';

/* Must match SHARED_SECRET in order-ahead-apps-script/Code.gs after deploy. */
const ORDER_SECRET = '';

const MAX_QTY = 20;
const MAX_SHOT_PX = 1600;
const MAX_SHOT_BYTES = 6 * 1024 * 1024;

const qty = Object.fromEntries(PRODUCTS.map((p) => [p.id, 0]));
let shotFile = null;
let placed = false;
let currentStep = 1;

const $ = (id) => document.getElementById(id);
const money = (n) => '₱' + Number(n).toLocaleString('en-PH');

function manilaParts(date = new Date()) {
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: PICKUP.timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    weekday: 'short',
  });
  const parts = Object.fromEntries(fmt.formatToParts(date).map((p) => [p.type, p.value]));
  return parts;
}

function todayISO() {
  const p = manilaParts();
  return `${p.year}-${p.month}-${p.day}`;
}

function addDaysISO(iso, days) {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  const yyyy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function formatLongDate(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return new Intl.DateTimeFormat('en-PH', { timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric' }).format(dt);
}

function parseHm(hm) {
  const [h, m] = hm.split(':').map(Number);
  return h * 60 + m;
}

function formatSlot(mins) {
  const h24 = Math.floor(mins / 60);
  const m = mins % 60;
  const h12 = ((h24 + 11) % 12) + 1;
  const suffix = h24 >= 12 ? 'PM' : 'AM';
  return `${h12}:${String(m).padStart(2, '0')} ${suffix}`;
}

function slotOptions() {
  const start = parseHm(PICKUP.start);
  const end = parseHm(PICKUP.end);
  const step = PICKUP.intervalMinutes;
  const out = [];
  for (let t = start; t <= end; t += step) out.push(formatSlot(t));
  return out;
}

function lastSlotPassed() {
  const p = manilaParts();
  const now = Number(p.hour) * 60 + Number(p.minute);
  return now >= parseHm(PICKUP.end);
}

function cartItems() {
  return PRODUCTS.filter((p) => qty[p.id] > 0).map((p) => ({
    id: p.id,
    name: p.name,
    qty: qty[p.id],
    price: p.price,
    line: qty[p.id] * p.price,
  }));
}

function cartTotal() {
  return cartItems().reduce((s, i) => s + i.line, 0);
}

function itemsText() {
  return cartItems().map((i) => `${i.qty}× ${i.name}`).join('; ');
}

function renderProducts() {
  const root = $('products');
  root.innerHTML = '';
  for (const p of PRODUCTS) {
    const li = document.createElement('li');
    li.className = 'product';
    li.innerHTML = `
      <div>
        <h3>${p.name}</h3>
        <p class="price">${money(p.price)}</p>
      </div>
      <div class="stepper-qty" role="group" aria-label="Quantity for ${p.name}">
        <button type="button" data-id="${p.id}" data-dir="-1" aria-label="Decrease ${p.name}" ${qty[p.id] === 0 ? 'disabled' : ''}>−</button>
        <output aria-live="polite">${qty[p.id]}</output>
        <button type="button" data-id="${p.id}" data-dir="1" aria-label="Increase ${p.name}">+</button>
      </div>`;
    root.append(li);
  }
  $('live-total').textContent = money(cartTotal());
}

function setQty(id, dir) {
  const next = Math.max(0, Math.min(MAX_QTY, qty[id] + dir));
  qty[id] = next;
  renderProducts();
}

function fillSlots() {
  const select = $('pickup-slot');
  select.innerHTML = '';
  const placeholder = document.createElement('option');
  placeholder.value = '';
  placeholder.textContent = 'Choose a time slot';
  select.append(placeholder);
  for (const label of slotOptions()) {
    const opt = document.createElement('option');
    opt.value = label;
    opt.textContent = label;
    select.append(opt);
  }
}

function setupDate() {
  const input = $('pickup-date');
  const today = todayISO();
  const defaultDay = lastSlotPassed() ? addDaysISO(today, 1) : today;
  input.min = today;
  input.value = defaultDay;
  const todayRadio = document.querySelector('input[name="day-mode"][value="today"]');
  const otherRadio = document.querySelector('input[name="day-mode"][value="other"]');
  if (lastSlotPassed()) {
    otherRadio.checked = true;
    todayRadio.disabled = true;
    $('date-hint').textContent = 'Today’s last pickup slot has passed. Please pick another day.';
    document.querySelector('.pickup-day').classList.add('pick-other');
  } else {
    todayRadio.checked = true;
    input.hidden = true;
    $('date-hint').textContent = 'Pickup is today, when we open at 6:30 PM.';
  }
  document.querySelectorAll('input[name="day-mode"]').forEach((radio) => {
    radio.addEventListener('change', () => {
      const other = otherRadio.checked;
      document.querySelector('.pickup-day').classList.toggle('pick-other', other);
      input.hidden = !other;
      if (!other) input.value = today;
      else if (input.value === today && lastSlotPassed()) input.value = addDaysISO(today, 1);
    });
  });
}

function showError(id, message) {
  const el = $(id);
  if (!message) {
    el.hidden = true;
    el.textContent = '';
    return;
  }
  el.hidden = false;
  el.textContent = message;
  el.focus?.();
}

function validMobile(value) {
  const digits = value.replace(/\D/g, '');
  return digits.length >= 10 && digits.length <= 13;
}

function readDetails() {
  return {
    name: $('name').value.trim(),
    mobile: $('mobile').value.trim(),
    pickupDate: $('pickup-date').value,
    pickupSlot: $('pickup-slot').value,
    note: $('note').value.trim(),
  };
}

function validateStep1() {
  const d = readDetails();
  if (cartTotal() <= 0) return 'Please add at least one item.';
  if (!d.name) return 'Please enter your name.';
  if (!validMobile(d.mobile)) return 'Please enter a valid mobile number.';
  if (!d.pickupDate) return 'Please choose a pickup date.';
  if (d.pickupDate < todayISO()) return 'Please choose today or a later date.';
  if (d.pickupDate === todayISO() && lastSlotPassed()) return 'Today’s last pickup slot has passed. Please pick another day.';
  if (!d.pickupSlot) return 'Please choose a pickup time slot.';
  return '';
}

function goTo(step) {
  currentStep = step;
  document.querySelectorAll('.panel[data-step]').forEach((panel) => {
    panel.hidden = Number(panel.dataset.step) !== step;
  });
  document.querySelectorAll('[data-step-dot]').forEach((li) => {
    const n = Number(li.dataset.stepDot);
    li.classList.toggle('is-current', n === step);
    li.classList.toggle('is-done', n < step);
  });
  const panel = document.querySelector(`.panel[data-step="${step}"]`);
  const stepper = $('stepper');
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const offset = (stepper ? stepper.getBoundingClientRect().height : 0) + 8;
  const top = panel.getBoundingClientRect().top + window.scrollY - offset;
  window.scrollTo({ top: Math.max(0, top), behavior: reduce ? 'auto' : 'smooth' });
}

function summaryHtml() {
  const d = readDetails();
  const items = cartItems().map((i) => `<li><span>${i.qty}× ${i.name}</span><span class="nowrap">${money(i.line)}</span></li>`).join('');
  return `
    <ul class="items">${items}</ul>
    <dl>
      <dt>Name</dt><dd>${escapeHtml(d.name)}</dd>
      <dt>Mobile</dt><dd>${escapeHtml(d.mobile)}</dd>
      <dt>Pickup</dt><dd>${formatLongDate(d.pickupDate)}, ${d.pickupSlot}</dd>
      ${d.note ? `<dt>Note</dt><dd>${escapeHtml(d.note)}</dd>` : ''}
    </dl>
    <p class="grand"><span>Total</span><span class="nowrap">${money(cartTotal())}</span></p>`;
}

function escapeHtml(s) {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function isPreview() {
  return !ORDER_ENDPOINT || /PASTE_|YOUR_|example/i.test(ORDER_ENDPOINT);
}

function showToast(message) {
  const t = $('toast');
  t.textContent = message;
  t.hidden = false;
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => { t.hidden = true; }, 2500);
}

async function copyText(text) {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch (_err) { /* fall through */ }
  const area = document.createElement('textarea');
  area.value = text;
  area.readOnly = true;
  Object.assign(area.style, { position: 'fixed', top: '0', left: '0', width: '1px', height: '1px', opacity: '0' });
  document.body.append(area);
  area.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch (_err) { ok = false; }
  area.remove();
  return ok;
}

function fileToImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Could not read that image. Please try a JPG or PNG screenshot.')); };
    img.src = url;
  });
}

async function screenshotPayload(file) {
  if (!file) throw new Error('Please upload your payment screenshot.');
  if (!file.type.startsWith('image/')) throw new Error('Please upload a photo or screenshot (JPG or PNG).');
  if (file.size > 20 * 1024 * 1024) throw new Error('That file is too large. Please upload a smaller screenshot.');
  const img = await fileToImage(file);
  const scale = Math.min(1, MAX_SHOT_PX / Math.max(img.width, img.height));
  const w = Math.max(1, Math.round(img.width * scale));
  const h = Math.max(1, Math.round(img.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.82));
  if (!blob) throw new Error('Could not prepare the screenshot. Please try another photo.');
  if (blob.size > MAX_SHOT_BYTES) throw new Error('That screenshot is still too large. Please crop it and try again.');
  const data = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result);
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(new Error('Could not read the screenshot.'));
    reader.readAsDataURL(blob);
  });
  return { mimeType: 'image/jpeg', filename: 'payment.jpg', data };
}

function mockOrderNumber() {
  const p = manilaParts();
  const stamp = `${p.year}${p.month}${p.day}`;
  const suffix = String((Number(p.hour) * 60 + Number(p.minute))).padStart(4, '0');
  return `BB-${stamp}-P${suffix}`;
}

async function postOrder(payload) {
  if (isPreview()) {
    await new Promise((r) => setTimeout(r, 700));
    return { ok: true, orderNumber: mockOrderNumber(), mock: true };
  }
  const res = await fetch(ORDER_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(payload),
  });
  const text = await res.text();
  let data;
  try { data = JSON.parse(text); } catch (_err) {
    throw new Error('The order service sent an unexpected reply. Please try again, or message us on Messenger.');
  }
  if (!data.ok || !data.orderNumber) {
    throw new Error(data.error || 'We could not place your order. Please try again.');
  }
  return data;
}

async function onPlace(event) {
  event.preventDefault();
  if (placed) return;
  showError('step3-error', '');
  const err = validateStep1();
  if (err) {
    goTo(1);
    showError('step1-error', err);
    return;
  }
  if (!shotFile) {
    showError('step3-error', 'Please upload your payment screenshot before placing the order.');
    return;
  }
  const button = $('place-order');
  button.disabled = true;
  button.textContent = 'Placing your order…';
  try {
    const d = readDetails();
    const shot = await screenshotPayload(shotFile);
    const payload = {
      secret: ORDER_SECRET,
      name: d.name,
      mobile: d.mobile,
      items: cartItems(),
      itemsText: itemsText(),
      total: cartTotal(),
      pickupDate: d.pickupDate,
      pickupSlot: d.pickupSlot,
      note: d.note,
      screenshot: shot,
    };
    const result = await postOrder(payload);
    lockIn(result.orderNumber, result.mock === true || isPreview());
  } catch (ex) {
    showError('step3-error', ex.message || 'We could not place your order. Please try again.');
    button.disabled = false;
    button.textContent = 'Place Order';
  }
}

function lockIn(orderNumber, mock) {
  placed = true;
  $('order-form').hidden = true;
  $('stepper').hidden = true;
  const intro = $('intro');
  if (intro) intro.hidden = true;
  $('confirmation').hidden = false;
  $('order-number').textContent = orderNumber;
  $('confirm-summary').innerHTML = summaryHtml();
  $('confirm-preview').hidden = !mock;
  const d = readDetails();
  const question = `Hi Basque Bloc, I have a question about order ${orderNumber} (pickup ${formatLongDate(d.pickupDate)}, ${d.pickupSlot}).`;
  $('questions-link').href = MESSENGER_URL + '?text=' + encodeURIComponent(question);
  window.scrollTo({ top: 0, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}

function onShotChange(event) {
  const file = event.target.files && event.target.files[0];
  shotFile = file || null;
  const preview = $('upload-preview');
  const cta = document.querySelector('.upload-cta');
  if (preview.dataset.url) URL.revokeObjectURL(preview.dataset.url);
  if (!file) {
    preview.hidden = true;
    preview.removeAttribute('src');
    cta.textContent = 'Tap to add your payment screenshot';
    return;
  }
  const url = URL.createObjectURL(file);
  preview.dataset.url = url;
  preview.src = url;
  preview.hidden = false;
  cta.textContent = 'Tap to replace this screenshot';
  showError('step3-error', '');
}

function init() {
  renderProducts();
  fillSlots();
  setupDate();
  if (isPreview()) $('preview-banner').hidden = false;

  $('products').addEventListener('click', (event) => {
    const btn = event.target.closest('button[data-id]');
    if (!btn) return;
    setQty(btn.dataset.id, Number(btn.dataset.dir));
  });

  $('to-pay').addEventListener('click', () => {
    const err = validateStep1();
    showError('step1-error', err);
    if (err) return;
    $('pay-amount').textContent = money(cartTotal());
    goTo(2);
  });
  $('to-place').addEventListener('click', () => {
    $('summary').innerHTML = summaryHtml();
    goTo(3);
  });
  $('back-to-order').addEventListener('click', () => goTo(1));
  $('back-to-pay').addEventListener('click', () => goTo(2));
  $('screenshot').addEventListener('change', onShotChange);
  $('order-form').addEventListener('submit', onPlace);
  $('copy-number').addEventListener('click', async () => {
    const ok = await copyText($('order-number').textContent.trim());
    showToast(ok ? 'Order number copied' : 'Please copy the order number by hand.');
  });
}

document.addEventListener('DOMContentLoaded', init);
