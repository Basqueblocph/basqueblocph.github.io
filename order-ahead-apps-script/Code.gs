/**
 * Basque Bloc order-ahead intake.
 *
 * Receives a POST from https://basqueblocph.github.io/order/,
 * saves the payment screenshot to Drive, appends a row to the order sheet,
 * and emails both Donabelle and Carlo for every new order. The website has no other backend.
 *
 * Fill in CONFIG below, then follow DEPLOY.md. Do not deploy until Carlo approves
 * the Google sign-in. This file is the script only — it does nothing until deployed.
 */

const CONFIG = {
  SHEET_ID: 'PASTE_GOOGLE_SHEET_ID',
  FOLDER_ID: 'PASTE_DRIVE_FOLDER_ID',
  // Both addresses receive every new-order alert.
  NOTIFY_EMAILS: [
    'dcastorabellana@gmail.com', // Donabelle Castor-Abellana
    'abellanacarlojay@gmail.com', // Carlo
  ],
  // Must match ORDER_SECRET in assets/order.js once you set one.
  SHARED_SECRET: 'PASTE_A_LONG_RANDOM_SECRET',
  TIMEZONE: 'Asia/Manila',
  ORDER_PREFIX: 'BB',
  SHEET_NAME: 'Orders',
  HEADERS: [
    'Timestamp',
    'Order number',
    'Name',
    'Mobile',
    'Items',
    'Total',
    'Pickup date',
    'Pickup slot',
    'Note',
    'Screenshot',
  ],
};

function doGet() {
  return json_({ ok: true, service: 'Basque Bloc order ahead' });
}

function doPost(e) {
  try {
    const data = parseBody_(e);
    assertConfig_();
    if (isSet_(CONFIG.SHARED_SECRET) && data.secret !== CONFIG.SHARED_SECRET) {
      return json_({ ok: false, error: 'Unauthorized' });
    }
    validate_(data);
    const orderNumber = nextOrderNumber_();
    const fileUrl = saveScreenshot_(orderNumber, data);
    const timestamp = Utilities.formatDate(new Date(), CONFIG.TIMEZONE, 'yyyy-MM-dd HH:mm:ss');
    sheet_().appendRow([
      timestamp,
      orderNumber,
      String(data.name).trim(),
      String(data.mobile).trim(),
      String(data.itemsText || itemsText_(data.items) || ''),
      Number(data.total),
      String(data.pickupDate),
      String(data.pickupSlot),
      String(data.note || ''),
      fileUrl,
    ]);
    sendEmail_(orderNumber, data, fileUrl, timestamp);
    return json_({ ok: true, orderNumber: orderNumber });
  } catch (err) {
    return json_({ ok: false, error: String(err && err.message ? err.message : err) });
  }
}

function assertConfig_() {
  if (!isSet_(CONFIG.SHEET_ID) || !isSet_(CONFIG.FOLDER_ID) || !notifyList_().length) {
    throw new Error('The order service is not configured yet.');
  }
}

function notifyList_() {
  const list = CONFIG.NOTIFY_EMAILS || [];
  const out = [];
  for (let i = 0; i < list.length; i++) {
    const email = String(list[i] || '').trim();
    if (email && email.indexOf('PASTE_') !== 0) out.push(email);
  }
  return out;
}

function isSet_(value) {
  return value && String(value).indexOf('PASTE_') !== 0;
}

function parseBody_(e) {
  if (!e || !e.postData || !e.postData.contents) {
    throw new Error('Empty request.');
  }
  const raw = e.postData.contents;
  try {
    return JSON.parse(raw);
  } catch (err) {
    throw new Error('Could not read the order.');
  }
}

function validate_(data) {
  if (!data || !String(data.name || '').trim()) throw new Error('Name is required.');
  const digits = String(data.mobile || '').replace(/\D/g, '');
  if (digits.length < 10) throw new Error('A valid mobile number is required.');
  if (!data.pickupDate) throw new Error('Pickup date is required.');
  if (!data.pickupSlot) throw new Error('Pickup time is required.');
  const total = Number(data.total);
  if (!isFinite(total) || total <= 0) throw new Error('A total amount is required.');
  if (!data.screenshot || !data.screenshot.data) throw new Error('A payment screenshot is required.');
}

function itemsText_(items) {
  if (!items || !items.length) return '';
  return items.map(function (item) {
    return (item.qty || 0) + '× ' + (item.name || '');
  }).join('; ');
}

function sheet_() {
  const ss = SpreadsheetApp.openById(CONFIG.SHEET_ID);
  let sh = ss.getSheetByName(CONFIG.SHEET_NAME);
  if (!sh) sh = ss.insertSheet(CONFIG.SHEET_NAME);
  if (sh.getLastRow() === 0) {
    sh.appendRow(CONFIG.HEADERS);
    sh.setFrozenRows(1);
  }
  return sh;
}

function nextOrderNumber_() {
  const sh = sheet_();
  const now = Utilities.formatDate(new Date(), CONFIG.TIMEZONE, 'yyyyMMdd');
  const prefix = CONFIG.ORDER_PREFIX + '-' + now + '-';
  const lastRow = sh.getLastRow();
  let seq = 1;
  if (lastRow >= 2) {
    const values = sh.getRange(2, 2, lastRow - 1, 1).getValues();
    for (let i = 0; i < values.length; i++) {
      const value = String(values[i][0] || '');
      if (value.indexOf(prefix) === 0) {
        const n = parseInt(value.slice(prefix.length), 10);
        if (isFinite(n) && n >= seq) seq = n + 1;
      }
    }
  }
  return prefix + String(seq).padStart(3, '0');
}

function saveScreenshot_(orderNumber, data) {
  const shot = data.screenshot;
  const bytes = Utilities.base64Decode(shot.data);
  const mime = shot.mimeType || 'image/jpeg';
  const safeName = String(shot.filename || 'payment.jpg').replace(/[^\w.\-]+/g, '_');
  const blob = Utilities.newBlob(bytes, mime, orderNumber + '-' + safeName);
  const folder = DriveApp.getFolderById(CONFIG.FOLDER_ID);
  const file = folder.createFile(blob);
  file.setName(orderNumber + '-' + safeName);
  file.setDescription('Payment screenshot for ' + orderNumber);
  // Keep the file private in Carlo's Drive. The sheet stores a link he can open while signed in.
  return file.getUrl();
}

function sendEmail_(orderNumber, data, fileUrl, timestamp) {
  const total = Number(data.total).toLocaleString('en-PH');
  const subject = 'New Basque Bloc order ' + orderNumber;
  const lines = [
    'A new order has been locked in.',
    '',
    'Order number: ' + orderNumber,
    'Received: ' + timestamp + ' (Asia/Manila)',
    'Name: ' + String(data.name).trim(),
    'Mobile: ' + String(data.mobile).trim(),
    'Items: ' + String(data.itemsText || itemsText_(data.items) || ''),
    'Total: ₱' + total,
    'Pickup: ' + data.pickupDate + ' at ' + data.pickupSlot,
    'Note: ' + (String(data.note || '').trim() || '(none)'),
    'Payment screenshot: ' + fileUrl,
    '',
    'This order is already on the Order Ahead sheet.',
  ];
  MailApp.sendEmail({
    to: notifyList_().join(','),
    subject: subject,
    body: lines.join('\n'),
  });
}

function json_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

/**
 * Optional: run this once in the Apps Script editor after filling CONFIG
 * to check that the sheet, folder, and alert addresses are reachable.
 * It does not send a customer email.
 */
function testSetup() {
  assertConfig_();
  const sh = sheet_();
  const folder = DriveApp.getFolderById(CONFIG.FOLDER_ID);
  Logger.log('Sheet: ' + sh.getParent().getName() + ' / ' + sh.getName());
  Logger.log('Folder: ' + folder.getName());
  Logger.log('Notify: ' + notifyList_().join(', '));
}
