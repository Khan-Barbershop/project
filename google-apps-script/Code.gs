/* =====================================================================
   KHAN BARBERSHOP — приём заявок с сайта
   Скрипт привязан к Google Таблице (Расширения → Apps Script).
   Что делает:
     • принимает заявку с сайта и добавляет строку на лист «Заявки»;
     • отправляет письмо о новой заявке на Gmail;
     • отдаёт сайту список занятого времени, чтобы его нельзя было выбрать.
   Инструкция по установке — в файле ИНСТРУКЦИЯ-ЗАЯВКИ.md в корне проекта.
   ===================================================================== */

// ---------- НАСТРОЙКИ ----------
// Куда слать письма. Пусто = на Gmail владельца таблицы (того, кто развернул скрипт).
// Можно указать несколько адресов через запятую.
const NOTIFY_EMAIL = '';

// Сколько клиентов можно принять одновременно (сколько мастеров работает).
// Если на время уже столько записей — оно станет недоступно на сайте.
const CAPACITY = 3;

const SHEET_NAME = 'Заявки';
const TIMEZONE = 'Asia/Almaty';
const STATUSES = ['Новая', 'Подтверждена', 'Выполнена', 'Отменена'];
const CANCELLED = 'Отменена';

const HEADERS = ['Получена', 'Дата', 'Время', 'Услуги', 'Длительность, мин', 'Сумма, ₸',
                 'Имя', 'Телефон', 'Комментарий', 'Язык', 'Статус'];
const COL = { date: 2, time: 3, duration: 5, status: 11 };


// ---------- Запустите ОДИН РАЗ вручную из редактора ----------
// Создаёт лист «Заявки» и присылает тестовое письмо — так вы проверите, что всё работает.
function setup() {
  const sheet = getSheet_();
  MailApp.sendEmail({
    to: notifyTo_(),
    subject: 'Khan Barbershop: заявки подключены ✅',
    htmlBody: '<p>Всё настроено. Новые заявки с сайта будут приходить на эту почту ' +
              'и записываться в таблицу «' + sheet.getParent().getName() + '», лист «' + SHEET_NAME + '».</p>'
  });
  Logger.log('Готово. Тестовое письмо отправлено на: ' + notifyTo_());
}


// ---------- GET: занятое время ----------
// .../exec?action=busy&from=2026-12-08&to=2026-12-22
function doGet(e) {
  const p = (e && e.parameter) || {};
  if (p.action === 'busy') {
    const from = isDate_(p.from) ? p.from : today_();
    const to = isDate_(p.to) ? p.to : from;
    return json_({ ok: true, capacity: CAPACITY, bookings: getBookings_(from, to) });
  }
  return json_({ ok: true, service: 'Khan Barbershop booking' });
}


// ---------- POST: новая заявка ----------
function doPost(e) {
  let d;
  try {
    d = JSON.parse(e.postData.contents);
  } catch (err) {
    return json_({ ok: false, error: 'bad_request' });
  }

  // Ловушка для ботов: скрытое поле на сайте должно быть пустым
  if (d.website) return json_({ ok: true });

  const err = validate_(d);
  if (err) return json_({ ok: false, error: err });

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const start = toMin_(d.time);
    const end = start + Number(d.duration);
    const dayBookings = getBookings_(d.date, d.date)[d.date] || [];
    const overlapping = dayBookings.filter(b => b[0] < end && start < b[1]).length;
    if (overlapping >= CAPACITY) return json_({ ok: false, error: 'busy' });

    const sheet = getSheet_();
    const row = sheet.getLastRow() + 1;
    // дата и время — текстом, иначе таблица превратит их в свой формат
    sheet.getRange(row, COL.date, 1, 2).setNumberFormat('@');
    sheet.getRange(row, 1).setNumberFormat('dd.mm.yyyy hh:mm');
    sheet.getRange(row, COL.status).setDataValidation(
      SpreadsheetApp.newDataValidation().requireValueInList(STATUSES, true).build());
    sheet.getRange(row, 1, 1, HEADERS.length).setValues([[
      new Date(),
      d.date,
      d.time,
      clean_(d.services, 300),
      Number(d.duration),
      Number(d.total) || 0,
      clean_(d.name, 40),
      clean_(d.phone, 25),
      clean_(d.comment, 200),
      clean_(d.lang, 5),
      STATUSES[0]
    ]]);
    SpreadsheetApp.flush();
  } finally {
    lock.releaseLock();
  }

  try {
    sendMail_(d);
  } catch (mailErr) {
    // Заявка уже в таблице — ошибку письма не показываем клиенту
    console.error('Mail error: ' + mailErr);
  }
  return json_({ ok: true });
}


// ---------- Вспомогательные функции ----------
function getSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_NAME);
    sheet.getRange(1, 1, 1, HEADERS.length).setValues([HEADERS])
      .setFontWeight('bold').setBackground('#1d3fd6').setFontColor('#ffffff');
    sheet.setFrozenRows(1);
    // Дата и время хранятся текстом, чтобы таблица их не «переделывала»
    sheet.getRange(2, COL.date, sheet.getMaxRows() - 1, 2).setNumberFormat('@');
    sheet.getRange(2, 1, sheet.getMaxRows() - 1, 1).setNumberFormat('dd.mm.yyyy hh:mm');
    // Выпадающий список статусов: поставьте «Отменена», и время снова станет свободным
    const rule = SpreadsheetApp.newDataValidation().requireValueInList(STATUSES, true).build();
    sheet.getRange(2, COL.status, sheet.getMaxRows() - 1, 1).setDataValidation(rule);
    sheet.setColumnWidths(1, HEADERS.length, 140);
    sheet.setColumnWidth(4, 260);
    sheet.setColumnWidth(9, 260);
  }
  return sheet;
}

// { 'ГГГГ-ММ-ДД': [[начало, конец], ...] } в минутах от полуночи, без отменённых
function getBookings_(from, to) {
  const sheet = getSheet_();
  const last = sheet.getLastRow();
  const out = {};
  if (last < 2) return out;
  const rows = sheet.getRange(2, 1, last - 1, HEADERS.length).getDisplayValues();
  rows.forEach(r => {
    const date = r[COL.date - 1], time = r[COL.time - 1];
    const dur = Number(r[COL.duration - 1]) || 30;
    const status = r[COL.status - 1];
    if (!isDate_(date) || !/^\d{1,2}:\d{2}$/.test(time) || status === CANCELLED) return;
    if (date < from || date > to) return;
    const s = toMin_(time);
    (out[date] = out[date] || []).push([s, s + dur]);
  });
  return out;
}

function validate_(d) {
  if (!isDate_(d.date)) return 'bad_date';
  if (d.date < today_()) return 'bad_date';
  if (!/^\d{2}:\d{2}$/.test(String(d.time || ''))) return 'bad_time';
  const dur = Number(d.duration);
  if (!(dur > 0 && dur <= 600)) return 'bad_duration';
  if (!String(d.name || '').trim()) return 'bad_name';
  const digits = String(d.phone || '').replace(/\D/g, '');
  if (digits.length < 10 || digits.length > 12) return 'bad_phone';
  if (!String(d.services || '').trim()) return 'bad_services';
  return null;
}

function sendMail_(d) {
  const rows = [
    ['📅 Дата', humanDate_(d.date)],
    ['🕒 Время', d.time],
    ['✂️ Услуги', d.services],
    ['⏱ Длительность', d.duration + ' мин'],
    ['💰 Сумма', Number(d.total).toLocaleString('ru-RU') + ' ₸'],
    ['👤 Имя', d.name],
    ['📞 Телефон', d.phone],
    ['💬 Комментарий', d.comment || '—']
  ];
  const phoneDigits = String(d.phone).replace(/\D/g, '');
  const html =
    '<div style="font-family:Arial,sans-serif;max-width:520px">' +
    '<h2 style="color:#1d3fd6;margin:0 0 12px">Новая запись — Khan Barbershop</h2>' +
    '<table style="border-collapse:collapse;width:100%">' +
    rows.map(r => '<tr><td style="padding:8px;border-bottom:1px solid #eee;color:#666;width:150px">' + esc_(r[0]) +
      '</td><td style="padding:8px;border-bottom:1px solid #eee;font-weight:bold">' + esc_(r[1]) + '</td></tr>').join('') +
    '</table>' +
    '<p style="margin-top:16px"><a href="tel:+' + phoneDigits + '">Позвонить клиенту</a> · ' +
    '<a href="https://wa.me/' + phoneDigits + '">Написать в WhatsApp</a> · ' +
    '<a href="' + SpreadsheetApp.getActiveSpreadsheet().getUrl() + '">Открыть таблицу</a></p>' +
    '</div>';
  MailApp.sendEmail({
    to: notifyTo_(),
    subject: 'Новая запись: ' + clean_(d.name, 40) + ' — ' + humanDate_(d.date) + ', ' + d.time,
    htmlBody: html,
    name: 'Khan Barbershop — сайт'
  });
}

function notifyTo_() { return NOTIFY_EMAIL || Session.getEffectiveUser().getEmail(); }
function today_() { return Utilities.formatDate(new Date(), TIMEZONE, 'yyyy-MM-dd'); }
function isDate_(s) { return /^\d{4}-\d{2}-\d{2}$/.test(String(s || '')); }
function toMin_(t) { const p = String(t).split(':'); return Number(p[0]) * 60 + Number(p[1]); }
function humanDate_(s) {
  const p = s.split('-').map(Number);
  const months = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа',
                  'сентября', 'октября', 'ноября', 'декабря'];
  return p[2] + ' ' + months[p[1] - 1] + ' ' + p[0];
}
// Обрезает длину и не даёт тексту стать формулой в таблице (=, +, -, @ в начале)
function clean_(v, max) {
  let s = String(v == null ? '' : v).trim().slice(0, max);
  if (/^[=+\-@]/.test(s)) s = "'" + s;
  return s;
}
function esc_(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
