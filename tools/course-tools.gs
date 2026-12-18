/**
 * เครื่องมือหลักสูตร GenAI for Office (Google Apps Script)
 *
 * วิธีติดตั้ง
 *  1) เปิด Google Sheet ที่มีแท็บ Learners แถวแรกเป็นหัวตาราง
 *       คอลัมน์ A = ชื่อ, B = นามสกุล, C = อีเมล (หัวคอลัมน์อีเมลต้องมีคำว่า email หรือ อีเมล)
 *     ชื่อโฟลเดอร์ของผู้เรียนใช้ชื่อ-นามสกุล ถ้าไม่มีชื่อจะใช้อีเมลแทน
 *  2) เมนู ส่วนขยาย > Apps Script แล้ววางโค้ดทั้งไฟล์นี้แทนของเดิม
 *  3) กด "บริการ" (เครื่องหมาย +) ทางซ้าย แล้วเพิ่มบริการ 2 รายการ
 *       - Drive API (เวอร์ชัน v3)           ตั้งชื่อเป็น  Drive
 *       - Admin SDK API (reports_v1)         ตั้งชื่อเป็น  AdminReports
 *     หากมีข้อความว่า API ยังไม่เปิด ให้เปิด Admin SDK API ใน Google Cloud Console ของโปรเจกต์นี้
 *  4) บันทึก โหลด Sheet ใหม่ จะเห็นเมนู "เครื่องมือหลักสูตร" และกดอนุญาตสิทธิ์ในครั้งแรก
 *  การสร้างโฟลเดอร์ให้ทุกคน ถ้าใช้เวลาเกิน 5 นาที สคริปต์จะตั้งเวลาทำต่อเองทุก 1 นาทีจนเสร็จ
 *  (ต้องอนุญาตสิทธิ์ "เรียกใช้เมื่อคุณไม่อยู่" เพิ่ม) ดูความคืบหน้าในแท็บ RunLog
 *  การแชร์: ผู้เรียนทุกคนได้สิทธิ์ "ผู้มีสิทธิ์อ่าน" ที่โฟลเดอร์งานผู้เรียน (เห็นทุกโมดูลและงานของทุกคน)
 *    และได้สิทธิ์ "ผู้แก้ไข" เฉพาะโฟลเดอร์ของตัวเองในแต่ละโมดูล แชร์ทีละอีเมลเท่านั้น ไม่เปิดด้วยลิงก์
 *    ถ้าแชร์ให้อีเมลใดไม่ได้ (ไม่มีบัญชี Google หรือหน่วยงานปิดรับ) จะสร้างโฟลเดอร์ไว้ แต่ยังไม่ให้สิทธิ์ใด ๆ
 *  การแชร์ไม่ส่งอีเมลแจ้งเตือนจาก Google ใด ๆ
 *  การตรวจการเข้าเรียนต้องรันด้วยบัญชีผู้ดูแลระบบ Google Workspace เท่านั้น
 */

const SETTINGS = {
  MODULE_COUNT: 5,
  MODULE_PREFIX: 'โมดูล ',
  ROOT_FOLDER_NAME: 'งานผู้เรียน KMUTNB AI for Work รุ่นที่ 1',
  LEARNERS_SHEET: 'Learners',
  FOLDERS_SHEET: 'Folders',
  TIMEZONE: 'Asia/Bangkok',
  DEFAULT_MIN_MINUTES: 60,
  // extras beyond the required keys
  EMAIL_LOG_SHEET: 'EmailLog',
  RUN_LOG_SHEET: 'RunLog',
  RUN_LIMIT_MS: 5 * 60 * 1000, // stop well before the 6-minute Apps Script limit
  CONTINUE_AFTER_MIN: 1, // pause between automatic runs
  RATE_WAIT_MIN: 30, // wait after Google's rate limit
  MAX_AUTO_RUNS: 30 // safety cap on the automatic chain
};
const CONTINUE_HANDLER = 'continueFolders';
const SHARE_FAIL = 'แชร์ไม่ได้';

const FOLDER_MIME = 'application/vnd.google-apps.folder';
const FOLDER_HEADERS = ['email', 'module', 'folderId', 'link', 'shared', 'note'];
const STATUS = { PRESENT: 'มาเรียน', SHORT: 'เวลาไม่ครบ', ABSENT: 'ไม่พบ' };
const DEFAULT_TZ_OFFSET_MIN = 420; // Bangkok has no daylight saving
const ZERO_WIDTH_RE = /[\u200B-\u200D\u2060\uFEFF]/g;
const EMAIL_RE = /^[A-Za-z0-9.!#$%&'*+\/=?^_`{|}~-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}$/;
const HEADER_RE = /e-?mail|อีเมล/i;

/* ======================================================================
 * Pure logic (no Google services; unit-tested in Node)
 * ====================================================================== */

// Trim, strip zero-width characters, lowercase. Returns '' for blank input.
function cleanEmail(raw) {
  if (raw === null || raw === undefined) return '';
  let s = String(raw).replace(ZERO_WIDTH_RE, '').trim().toLowerCase();
  s = s.replace(/^mailto:/, '');
  const angle = s.match(/<([^<>]+)>/); // "Name <a@example.com>"
  if (angle) s = angle[1].trim();
  return s;
}

function isValidEmail(s) {
  return EMAIL_RE.test(s) && s.length <= 254;
}

// Comparison key: gmail.com / googlemail.com ignore dots and +tags.
function emailKey(raw) {
  const s = cleanEmail(raw);
  const at = s.lastIndexOf('@');
  if (at < 1) return s;
  let local = s.slice(0, at);
  let domain = s.slice(at + 1);
  if (domain === 'gmail.com' || domain === 'googlemail.com') {
    local = local.split('+')[0].replace(/\./g, '');
    domain = 'gmail.com';
  }
  return local + '@' + domain;
}

// Trim, strip zero-width characters, collapse spaces.
function cleanName(raw) {
  if (raw === null || raw === undefined) return '';
  return String(raw).replace(ZERO_WIDTH_RE, '').replace(/\s+/g, ' ').trim().slice(0, 80);
}

// values = 2D array from the Learners tab. Finds the email column, cleans and de-duplicates.
// When the email is in column C or later, columns A and B are the first and last name.
function parseLearnerRows(values) {
  const rows = (values || []).filter(Array.isArray);
  const out = { emails: [], learners: [], invalid: [], duplicates: 0, column: 0 };
  if (!rows.length) return out;
  let col = -1;
  rows[0].forEach(function (cell, i) {
    if (col < 0 && HEADER_RE.test(String(cell))) col = i;
  });
  let start = 0;
  if (col >= 0) {
    start = 1; // header found
  } else {
    // no header: the email column is the first cell of row 1 holding an address
    rows[0].forEach(function (cell, i) {
      if (col < 0 && cleanEmail(cell).indexOf('@') > 0) col = i;
    });
    if (col < 0) { col = 0; start = 1; } // row 1 is a header without the word email
  }
  out.column = col;
  const hasNames = col >= 2;
  const seen = {};
  for (let i = start; i < rows.length; i++) {
    const raw = rows[i][col];
    const s = cleanEmail(raw);
    if (!s) continue;
    if (!isValidEmail(s)) {
      out.invalid.push({ row: i + 1, value: String(raw).trim().slice(0, 60) });
      continue;
    }
    if (seen[s]) { out.duplicates++; continue; }
    seen[s] = true;
    out.emails.push(s);
    const first = hasNames ? cleanName(rows[i][0]) : '';
    const last = hasNames ? cleanName(rows[i][1]) : '';
    out.learners.push({ email: s, first: first, last: last, name: [first, last].filter(Boolean).join(' '), row: i + 1 });
  }
  return out;
}

// "สมชาย ใจดี" -> "คุณสมชาย ใจดี"; a name that already starts with คุณ is left as it is.
function withKhun(name) {
  const s = String(name || '');
  return !s || /^คุณ/.test(s) ? s : 'คุณ' + s;
}

// learners from parseLearnerRows -> { email: label } used in folder names.
// "คุณfirst last"; the email when there is no name; "คุณfirst last (email)" when two people share a name.
function folderLabels(learners) {
  const count = {};
  (learners || []).forEach(function (l) {
    if (l.name) count[l.name.toLowerCase()] = (count[l.name.toLowerCase()] || 0) + 1;
  });
  const out = {};
  (learners || []).forEach(function (l) {
    if (!l.name) out[l.email] = l.email;
    else out[l.email] = withKhun(l.name) + (count[l.name.toLowerCase()] > 1 ? ' (' + l.email + ')' : '');
  });
  return out;
}

// Google's sharing error text -> 'noaccount' | 'org' | 'other'
function shareErrorKind(text) {
  const s = String(text || '');
  if (/(do not|does not|don't|doesn't) have a google account|not a google account|no google account/i.test(s)) return 'noaccount';
  if (/receive items from outside|outside (of )?(their|the|your) organi[sz]ation|outside the domain/i.test(s)) return 'org';
  return 'other';
}

// The note written in the Folders tab when sharing fails; always starts with SHARE_FAIL.
function shareFailNote(text) {
  const kind = shareErrorKind(text);
  if (kind === 'noaccount') {
    return SHARE_FAIL + ': อีเมลนี้ยังไม่มีบัญชี Google ให้ผู้เรียนสร้างบัญชี Google ด้วยอีเมลนี้ ' +
      'หรือขอ Gmail มาแทนแล้วแก้อีเมลในแท็บ Learners จากนั้นกด "สร้างโฟลเดอร์ให้ทุกคน" อีกครั้ง';
  }
  if (kind === 'org') {
    return SHARE_FAIL + ': หน่วยงานของอีเมลนี้ปิดรับไฟล์ที่แชร์จากภายนอก ขอ Gmail ส่วนตัวจากผู้เรียน ' +
      'แล้วแก้อีเมลในแท็บ Learners จากนั้นกด "สร้างโฟลเดอร์ให้ทุกคน" อีกครั้ง';
  }
  return SHARE_FAIL + ': ' + String(text || '').slice(0, 250);
}

// Reads the kind back from a note written by shareFailNote.
function noteKind(note) {
  const s = String(note || '');
  if (s.indexOf(SHARE_FAIL) !== 0) return '';
  if (s.indexOf('ยังไม่มีบัญชี Google') >= 0) return 'noaccount';
  if (s.indexOf('ปิดรับไฟล์ที่แชร์จากภายนอก') >= 0) return 'org';
  return 'other';
}

// Lowercase letters/digits only: the comparison form of a meeting code.
function codeKey(s) {
  return String(s === null || s === undefined ? '' : s).toLowerCase().replace(/[^a-z0-9]/g, '');
}

// Accepts abc-defg-hij, ABCDEFGHIJ or a meet.google.com URL (with query). Returns '' when unusable.
function normaliseMeetingCode(input) {
  let s = String(input === null || input === undefined ? '' : input).replace(ZERO_WIDTH_RE, '').trim();
  if (!s) return '';
  if (/^https?:\/\//i.test(s) || /meet\.google\.com/i.test(s)) {
    const m = s.match(/meet\.google\.com\/(?:_meet\/)?([^\/?#\s]+)/i);
    if (!m) return '';
    s = m[1];
    try { s = decodeURIComponent(s); } catch (e) { /* keep raw */ }
    if (/^(lookup|landing|new|whoops)$/i.test(s)) return '';
  } else {
    s = s.split(/[?#]/)[0];
  }
  s = s.replace(/-/g, '').toLowerCase();
  if (/^[a-z]{10}$/.test(s)) return s;
  return /^[a-z0-9]{6,64}$/.test(s) ? s : ''; // custom nickname codes
}

// YYYY-MM-DD or DD/MM/YYYY; year > 2400 is Buddhist era. Returns {y,m,d,iso} or null.
function parseClassDate(text) {
  const s = String(text === null || text === undefined ? '' : text)
    .replace(ZERO_WIDTH_RE, '')
    .replace(/[๐-๙]/g, function (c) { return String(c.charCodeAt(0) - 0x0E50); })
    .trim();
  let y, m, d, a;
  if ((a = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/))) {
    y = +a[1]; m = +a[2]; d = +a[3];
  } else if ((a = s.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4})$/))) {
    d = +a[1]; m = +a[2]; y = +a[3];
  } else {
    return null;
  }
  if (y > 2400) y -= 543;
  if (y < 1990 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return null;
  const t = new Date(Date.UTC(y, m - 1, d));
  if (t.getUTCFullYear() !== y || t.getUTCMonth() !== m - 1 || t.getUTCDate() !== d) return null;
  const p = function (n) { return (n < 10 ? '0' : '') + n; };
  return { y: y, m: m, d: d, iso: y + '-' + p(m) + '-' + p(d) };
}

// Epoch ms of local midnight for a parsed date in a zone with a fixed offset.
function dayStartMs(date, tzOffsetMin) {
  const off = tzOffsetMin === undefined ? DEFAULT_TZ_OFFSET_MIN : tzOffsetMin;
  return Date.UTC(date.y, date.m - 1, date.d) - off * 60000;
}

// id.time arrives as an RFC3339 string or epoch seconds (docs disagree). Returns epoch ms or NaN.
function parseActivityTime(v) {
  if (v === null || v === undefined || v === '') return NaN;
  if (v instanceof Date) return v.getTime();
  if (typeof v === 'number' || /^\s*\d+(\.\d+)?\s*$/.test(String(v))) {
    const n = Number(v);
    if (!isFinite(n)) return NaN;
    return n > 1e11 ? Math.round(n) : Math.round(n * 1000); // > 1e11 means already ms
  }
  // Date.parse is safest with at most 3 fractional digits
  const s = String(v).trim().replace(/(\.\d{3})\d+/, '$1');
  const t = Date.parse(s);
  return isFinite(t) ? t : NaN;
}

function eventParams_(event) {
  const out = {};
  ((event && event.parameters) || []).forEach(function (p) {
    if (!p || !p.name) return;
    let v;
    if (p.value !== undefined) v = p.value;
    else if (p.intValue !== undefined) v = p.intValue;
    else if (p.boolValue !== undefined) v = p.boolValue;
    else if (p.multiValue !== undefined) v = p.multiValue;
    out[p.name] = v;
  });
  return out;
}

// One Reports API activity -> {code, email, displayName, start, end, ...} or null.
// Uses the first call_ended event (a Meet activity carries one).
function activityToInterval(activity) {
  if (!activity) return null;
  const leave = parseActivityTime(activity.id && activity.id.time);
  const events = activity.events || [];
  for (let i = 0; i < events.length; i++) {
    const ev = events[i];
    if (ev && ev.name && ev.name !== 'call_ended') continue;
    const p = eventParams_(ev);
    const seconds = Number(p.duration_seconds);
    if (!isFinite(leave) || !isFinite(seconds) || seconds <= 0) return null;
    const ident = p.identifier === undefined ? '' : String(p.identifier).trim();
    const type = p.identifier_type === undefined ? '' : String(p.identifier_type);
    let email = '';
    if (type === 'email_address' || (!type && ident.indexOf('@') > 0)) email = cleanEmail(ident);
    return {
      code: codeKey(p.meeting_code),
      conferenceId: p.conference_id === undefined ? '' : String(p.conference_id),
      email: email,
      identifier: ident,
      identifierType: type,
      displayName: p.display_name === undefined ? '' : String(p.display_name),
      isExternal: p.is_external === true || p.is_external === 'true',
      endpointId: p.endpoint_id === undefined ? '' : String(p.endpoint_id),
      start: leave - seconds * 1000,
      end: leave,
      seconds: seconds
    };
  }
  return null;
}

// Union of overlapping/touching intervals {start,end}; input is not modified.
function mergeIntervals(list) {
  const sorted = (list || [])
    .filter(function (x) { return x && isFinite(x.start) && isFinite(x.end) && x.end > x.start; })
    .map(function (x) { return { start: x.start, end: x.end }; })
    .sort(function (a, b) { return a.start - b.start || a.end - b.end; });
  const out = [];
  sorted.forEach(function (x) {
    const last = out[out.length - 1];
    if (last && x.start <= last.end) last.end = Math.max(last.end, x.end);
    else out.push(x);
  });
  return out;
}

/**
 * learners: array of email strings. activities: Reports API items.
 * opts: { meetingCode, date:{y,m,d}, minMinutes, tzOffsetMin }
 * Returns { rows, unmatched, stats }.
 */
function summariseAttendance(learners, activities, opts) {
  const code = codeKey(opts.meetingCode);
  const start = dayStartMs(opts.date, opts.tzOffsetMin);
  const end = start + 86400000;
  const minSeconds = (opts.minMinutes === undefined ? SETTINGS.DEFAULT_MIN_MINUTES : opts.minMinutes) * 60;
  const stats = { activities: 0, codeMatched: 0, onDate: 0 };

  const people = {}; // key -> participant
  const order = [];
  (activities || []).forEach(function (a) {
    stats.activities++;
    const iv = activityToInterval(a);
    if (!iv || iv.code !== code) return;
    stats.codeMatched++;
    if (iv.start < start || iv.start >= end) return; // join must fall on the class date
    stats.onDate++;
    let key;
    if (iv.email) key = 'e:' + emailKey(iv.email);
    else if (iv.identifier) key = 'i:' + iv.identifier;
    else key = 'n:' + iv.displayName.toLowerCase();
    let person = people[key];
    if (!person) {
      person = people[key] = { key: key, email: iv.email, displayName: iv.displayName, intervals: [] };
      order.push(key);
    }
    if (!person.displayName && iv.displayName) person.displayName = iv.displayName;
    person.intervals.push({ start: iv.start, end: iv.end });
  });

  function totals(person) {
    const merged = mergeIntervals(person.intervals);
    let sec = 0;
    merged.forEach(function (m) { sec += (m.end - m.start) / 1000; });
    return {
      seconds: sec,
      minutes: Math.floor(sec / 60),
      firstJoin: merged.length ? merged[0].start : null,
      lastLeave: merged.length ? merged[merged.length - 1].end : null
    };
  }

  const learnerKeys = {};
  const rows = [];
  const seenLearner = {};
  (learners || []).forEach(function (raw) {
    const email = cleanEmail(raw);
    if (!email || seenLearner[email]) return;
    seenLearner[email] = true;
    const key = 'e:' + emailKey(email);
    learnerKeys[key] = true;
    const person = people[key];
    if (!person) {
      rows.push({ email: email, seconds: 0, minutes: 0, firstJoin: null, lastLeave: null, status: STATUS.ABSENT });
      return;
    }
    const t = totals(person);
    rows.push({
      email: email,
      seconds: t.seconds,
      minutes: t.minutes,
      firstJoin: t.firstJoin,
      lastLeave: t.lastLeave,
      status: t.seconds >= minSeconds ? STATUS.PRESENT : STATUS.SHORT
    });
  });

  const unmatched = [];
  order.forEach(function (key) {
    if (learnerKeys[key]) return;
    const person = people[key];
    const t = totals(person);
    unmatched.push({
      email: person.email,
      displayName: person.displayName,
      seconds: t.seconds,
      minutes: t.minutes,
      firstJoin: t.firstJoin,
      lastLeave: t.lastLeave
    });
  });
  unmatched.sort(function (a, b) { return b.seconds - a.seconds; });
  return { rows: rows, unmatched: unmatched, stats: stats };
}

function escapeHtml_(s) {
  return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}

// links: array of {label, url}; name and rootUrl (the whole homework folder) are optional. Returns {subject, text, html}.
function buildFolderEmail(email, links, name, rootUrl) {
  const subject = 'ลิงก์โฟลเดอร์ส่งงานของคุณ (' + links.length + ' โมดูล)';
  const greeting = name ? 'เรียน ' + withKhun(name) : 'เรียน ผู้เข้าอบรม';
  const lines = links.map(function (l) { return l.label + ': ' + l.url; });
  const rule = 'ผู้เรียนทุกคนเปิดดูงานในโฟลเดอร์ของหลักสูตรได้ แต่อัปโหลดและแก้ไขได้เฉพาะในโฟลเดอร์ของตัวเอง';
  const text = [
    greeting,
    '',
    'โฟลเดอร์ส่งงานของคุณพร้อมแล้ว มีทั้งหมด ' + links.length + ' โมดูล ตามลิงก์ด้านล่าง',
    '',
    lines.join('\n'),
    ''
  ].concat(rootUrl ? ['โฟลเดอร์งานของหลักสูตร (ทุกโมดูล): ' + rootUrl, ''] : []).concat([
    'กรุณาเข้าสู่ระบบ Google ด้วยอีเมลนี้ (' + email + ') จึงจะเปิดโฟลเดอร์ได้ ' + rule,
    'หากเปิดไม่ได้หรือมีปัญหา ตอบกลับอีเมลฉบับนี้ได้เลย',
    '',
    'ขอบคุณค่ะ/ครับ'
  ]).join('\n');
  const items = links.map(function (l) {
    return '<li>' + escapeHtml_(l.label) + ': <a href="' + escapeHtml_(l.url) + '">' + escapeHtml_(l.url) + '</a></li>';
  }).join('');
  const html =
    '<p>' + escapeHtml_(greeting) + '</p>' +
    '<p>โฟลเดอร์ส่งงานของคุณพร้อมแล้ว มีทั้งหมด ' + links.length + ' โมดูล ตามลิงก์ด้านล่าง</p>' +
    '<ul>' + items + '</ul>' +
    (rootUrl ? '<p>โฟลเดอร์งานของหลักสูตร (ทุกโมดูล): <a href="' + escapeHtml_(rootUrl) + '">' + escapeHtml_(rootUrl) + '</a></p>' : '') +
    '<p>กรุณาเข้าสู่ระบบ Google ด้วยอีเมลนี้ (<b>' + escapeHtml_(email) + '</b>) จึงจะเปิดโฟลเดอร์ได้ ' +
    escapeHtml_(rule) + '</p>' +
    '<p>หากเปิดไม่ได้หรือมีปัญหา ตอบกลับอีเมลฉบับนี้ได้เลย</p>' +
    '<p>ขอบคุณค่ะ/ครับ</p>';
  return { subject: subject, text: text, html: html };
}

/* ======================================================================
 * Shared helpers (Google services)
 * ====================================================================== */

class UserError extends Error {}

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('เครื่องมือหลักสูตร')
    .addItem('ทดสอบสร้างโฟลเดอร์ (2 คนแรก)', 'testCreateFolders')
    .addItem('สร้างโฟลเดอร์ให้ทุกคน', 'createFoldersForAll')
    .addItem('หยุดการสร้างโฟลเดอร์ที่ทำต่ออัตโนมัติ', 'stopAutoFolders')
    .addSeparator()
    .addItem('ส่งอีเมลลิงก์โฟลเดอร์ให้ผู้เรียน', 'emailFolderLinks')
    .addSeparator()
    .addItem('ตรวจการเข้าเรียนจาก Google Meet', 'checkMeetAttendance')
    .addToUi();
}

function errText_(e) {
  return String((e && e.message) || e || '').slice(0, 300);
}

function isRateLimit_(e) {
  return /rate.?limit|quota|too many|limit exceeded|\b429\b|exceeded/i.test(errText_(e));
}

function isNotFound_(e) {
  return /not found|\b404\b|does not exist/i.test(errText_(e));
}

function moduleName_(n) {
  return SETTINGS.MODULE_PREFIX + n;
}

function learnerFolderName_(n, label) {
  return moduleName_(n) + ' – ' + label; // en dash; label = name, or email when there is no name
}

function folderLink_(id) {
  return 'https://drive.google.com/drive/folders/' + id;
}

function isTrue_(v) {
  return v === true || String(v).toUpperCase() === 'TRUE';
}

function formatTime_(ms) {
  return ms === null || ms === undefined ? '' : Utilities.formatDate(new Date(ms), SETTINGS.TIMEZONE, 'yyyy-MM-dd HH:mm:ss');
}

function tzOffsetMin_(ms) {
  const m = String(Utilities.formatDate(new Date(ms), SETTINGS.TIMEZONE, 'Z')).match(/^([+-])(\d{2})(\d{2})$/);
  if (!m) return DEFAULT_TZ_OFFSET_MIN;
  return (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3]));
}

function readLearners_(ss) {
  const sheet = ss.getSheetByName(SETTINGS.LEARNERS_SHEET);
  if (!sheet) {
    throw new UserError('ไม่พบแท็บชื่อ "' + SETTINGS.LEARNERS_SHEET + '" กรุณาสร้างแท็บนี้และใส่อีเมลผู้เรียนก่อน');
  }
  const info = parseLearnerRows(sheet.getDataRange().getValues());
  if (!info.emails.length) {
    throw new UserError('ไม่พบอีเมลที่ใช้ได้ในแท็บ "' + SETTINGS.LEARNERS_SHEET + '"\n' +
      'รูปแบบที่ต้องการ: แถวแรกเป็นหัวตาราง คอลัมน์ A ชื่อ, B นามสกุล, C อีเมล (หัวคอลัมน์ว่า email หรือ อีเมล)');
  }
  return info;
}

function invalidNote_(info) {
  if (!info.invalid.length) return '';
  const shown = info.invalid.slice(0, 10).map(function (x) { return 'แถว ' + x.row + ': ' + x.value; }).join('\n');
  return '\n\nอีเมลที่รูปแบบไม่ถูกต้อง ' + info.invalid.length + ' รายการ (ข้ามไป กรุณาแก้ไข):\n' + shown;
}

// Run fn under the document lock; show UserError / unexpected errors in Thai.
function withLock_(fn) {
  const ui = SpreadsheetApp.getUi();
  const lock = LockService.getDocumentLock();
  if (!lock.tryLock(5000)) {
    ui.alert('มีงานอื่นกำลังทำงานอยู่', 'กรุณารอสักครู่ให้งานก่อนหน้าเสร็จ แล้วค่อยกดใหม่อีกครั้ง', ui.ButtonSet.OK);
    return;
  }
  try {
    fn(ui);
  } catch (e) {
    if (e instanceof UserError) ui.alert('ไม่สามารถดำเนินการต่อได้', e.message, ui.ButtonSet.OK);
    else ui.alert('เกิดข้อผิดพลาด', 'ข้อความจากระบบ: ' + errText_(e), ui.ButtonSet.OK);
  } finally {
    lock.releaseLock();
  }
}

/* ======================================================================
 * Folders
 * ====================================================================== */

function testCreateFolders() {
  withLock_(function (ui) { runFolders_(ui, true); });
}

function createFoldersForAll() {
  withLock_(function (ui) { runFolders_(ui, false); });
}

function ensureFoldersSheet_(ss) {
  let sheet = ss.getSheetByName(SETTINGS.FOLDERS_SHEET);
  if (!sheet) sheet = ss.insertSheet(SETTINGS.FOLDERS_SHEET);
  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, FOLDER_HEADERS.length).setValues([FOLDER_HEADERS]).setFontWeight('bold');
    sheet.getRange('A:A').setNumberFormat('@'); // email and note stay plain text
    sheet.getRange('F:F').setNumberFormat('@');
    sheet.setFrozenRows(1);
  }
  return sheet;
}

// Map "email|module" -> {row, folderId, shared, note}
function loadFolderState_(sheet) {
  const state = {};
  const last = sheet.getLastRow();
  if (last < 2) return state;
  const values = sheet.getRange(2, 1, last - 1, FOLDER_HEADERS.length).getValues();
  values.forEach(function (r, i) {
    const email = cleanEmail(r[0]);
    const n = Number(r[1]);
    if (!email || !n) return;
    const key = email + '|' + n;
    if (state[key]) return; // keep the first row
    state[key] = { row: i + 2, email: email, module: n, folderId: String(r[2] || ''), shared: isTrue_(r[4]), note: String(r[5] || '') };
  });
  return state;
}

function folderIsUsable_(id) {
  try {
    const f = Drive.Files.get(id, { fields: 'id,trashed,mimeType' });
    return !!f && !f.trashed && f.mimeType === FOLDER_MIME;
  } catch (e) {
    if (isNotFound_(e)) return false;
    throw e;
  }
}

// Refuse a reused root/module folder that is open by link or to a whole organisation: children inherit it.
// People and groups added by email (teachers, class members) are allowed.
function isLinkShare(p) {
  return !!p && (p.type === 'anyone' || p.type === 'domain');
}

function assertPrivate_(id, name) {
  let token;
  do {
    const opts = { fields: 'nextPageToken,permissions(id,role,type)', supportsAllDrives: true, pageSize: 100 };
    if (token) opts.pageToken = token;
    const res = Drive.Permissions.list(id, opts) || {};
    const open = (res.permissions || []).filter(isLinkShare);
    if (open.length) {
      throw new UserError(
        'โฟลเดอร์ "' + name + '" เปิดให้ทุกคนที่มีลิงก์ หรือทุกคนในองค์กร เข้าถึงได้ ' +
        'โฟลเดอร์ย่อยของผู้เรียนจะรับสิทธิ์นี้ไปด้วย ทำให้คนนอกหลักสูตรเห็นงานและชื่อของผู้เรียนได้\n\n' +
        'ยังไม่มีการสร้างหรือแชร์อะไรในรอบนี้ กรุณาเปิดโฟลเดอร์นี้ (หรือโฟลเดอร์ที่อยู่ด้านบน) ใน Google Drive แล้วเลือก แชร์ > การเข้าถึงทั่วไป > "จำกัด" ' +
        'การแชร์ให้ผู้สอนหรือผู้เรียนทีละอีเมลทำได้ตามปกติ จากนั้นรันใหม่อีกครั้ง'
      );
    }
    token = res.nextPageToken;
  } while (token);
}

function createFolder_(name, parentId) {
  const res = { name: name, mimeType: FOLDER_MIME, writersCanShare: false };
  if (parentId) res.parents = [parentId];
  return Drive.Files.create(res).id;
}

// Reuse the stored folder when it is alive and private; otherwise create a new one.
function ensureTopFolder_(props, key, name, parentId) {
  const saved = props.getProperty(key);
  if (saved && folderIsUsable_(saved)) {
    assertPrivate_(saved, name);
    return { id: saved, created: false };
  }
  const id = createFolder_(name, parentId);
  props.setProperty(key, id);
  return { id: id, created: true };
}

function listChildFolders_(parentId) {
  const out = [];
  let token;
  do {
    const opts = {
      q: "'" + parentId + "' in parents and mimeType='" + FOLDER_MIME + "' and trashed=false",
      fields: 'nextPageToken,files(id,name)',
      pageSize: 1000
    };
    if (token) opts.pageToken = token;
    const res = Drive.Files.list(opts) || {};
    (res.files || []).forEach(function (f) { out.push(f); });
    token = res.nextPageToken;
  } while (token);
  return out;
}

// Lowercased emails of everyone the folder is shared with directly (any role).
function folderUsers_(id) {
  const out = {};
  let token;
  do {
    const opts = { fields: 'nextPageToken,permissions(id,role,type,emailAddress)', supportsAllDrives: true, pageSize: 100 };
    if (token) opts.pageToken = token;
    const res = Drive.Permissions.list(id, opts) || {};
    (res.permissions || []).forEach(function (p) {
      if (p.type === 'user' && p.emailAddress) out[cleanEmail(p.emailAddress)] = true;
    });
    token = res.nextPageToken;
  } while (token);
  return out;
}

// Shares silently: Google sends the learner no email. Failures are explained in the note.
// role: 'reader' for the whole homework folder, 'writer' for the learner's own folder.
function shareFolder_(folderId, email, role) {
  try {
    Drive.Permissions.create({ role: role || 'writer', type: 'user', emailAddress: email }, folderId, { sendNotificationEmail: false });
    return { ok: true, note: '' };
  } catch (e) {
    if (isRateLimit_(e)) return { rate: true, note: '' };
    return { ok: false, kind: shareErrorKind(errText_(e)), note: shareFailNote(errText_(e)) };
  }
}

function rename_(id, name) {
  Drive.Files.update({ name: name }, id);
}

function logRun_(ss, text) {
  let log = ss.getSheetByName(SETTINGS.RUN_LOG_SHEET);
  if (!log) {
    log = ss.insertSheet(SETTINGS.RUN_LOG_SHEET);
    log.getRange(1, 1, 1, 2).setValues([['เวลา', 'ผลการทำงาน']]).setFontWeight('bold');
    log.getRange('B:B').setNumberFormat('@');
  }
  log.appendRow([formatTime_(Date.now()), String(text).slice(0, 5000)]);
}

const AUTH_HELP = 'วิธีอนุญาต: เปิด ส่วนขยาย > Apps Script เลือกฟังก์ชัน continueFolders ที่แถบด้านบน แล้วกด "เรียกใช้" (Run) ' +
  'เมื่อ Google ถามสิทธิ์ ให้ติ๊ก "เลือกทั้งหมด" (Select all) ให้ครบทุกช่องรวมถึง "เรียกใช้เมื่อคุณไม่อยู่" แล้วกดดำเนินการต่อ';

function isScriptAppAuthError_(e) {
  return /script\.scriptapp|permission to call ScriptApp/i.test(errText_(e));
}

// Returns false when the trigger permission was not granted.
function clearContinue_() {
  try {
    ScriptApp.getProjectTriggers().forEach(function (t) {
      if (t.getHandlerFunction() === CONTINUE_HANDLER) ScriptApp.deleteTrigger(t);
    });
    return true;
  } catch (e) {
    if (isScriptAppAuthError_(e)) return false;
    throw e;
  }
}

// Schedules the next automatic run. Returns 'ok', 'cap' (safety cap reached) or 'noauth' (permission not granted).
function scheduleContinue_(props, minutes) {
  const runs = Number(props.getProperty('autoRuns') || 0) + 1;
  if (!clearContinue_()) return 'noauth';
  if (runs > SETTINGS.MAX_AUTO_RUNS) return 'cap';
  try {
    ScriptApp.newTrigger(CONTINUE_HANDLER).timeBased().after(minutes * 60000).create();
  } catch (e) {
    if (isScriptAppAuthError_(e)) return 'noauth';
    throw e;
  }
  props.setProperty('autoRuns', String(runs));
  return 'ok';
}

function stopAutoFolders() {
  const ui = SpreadsheetApp.getUi();
  if (clearContinue_()) {
    ui.alert('หยุดแล้ว', 'ยกเลิกการสร้างโฟลเดอร์ที่ตั้งเวลาไว้แล้ว งานที่ทำเสร็จยังอยู่ครบ กด "สร้างโฟลเดอร์ให้ทุกคน" เพื่อทำต่อเมื่อพร้อม', ui.ButtonSet.OK);
  } else {
    ui.alert('ไม่มีงานที่ตั้งเวลาไว้', 'ยังไม่ได้อนุญาตให้ทำต่ออัตโนมัติ จึงไม่มีอะไรต้องหยุด', ui.ButtonSet.OK);
  }
}

// Time-driven trigger: carries on where the last run stopped. No dialogs here.
function continueFolders() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const props = PropertiesService.getDocumentProperties();
  const lock = LockService.getDocumentLock() || LockService.getScriptLock();
  if (!lock.tryLock(30000)) { scheduleContinue_(props, SETTINGS.CONTINUE_AFTER_MIN); return; }
  try {
    runFolders_(null, false, true);
  } catch (e) {
    if (e instanceof UserError) {
      clearContinue_();
      logRun_(ss, 'หยุดทำต่ออัตโนมัติ: ' + e.message);
    } else {
      const again = scheduleContinue_(props, 5) === 'ok';
      logRun_(ss, 'เกิดข้อผิดพลาด: ' + errText_(e) + (again ? '\nจะลองใหม่เองในอีก 5 นาที' : '\nหยุดทำต่ออัตโนมัติแล้ว กด "สร้างโฟลเดอร์ให้ทุกคน" เพื่อทำต่อ'));
    }
  } finally {
    lock.releaseLock();
  }
}

// testMode: first 2 learners, no automatic continuation. auto: called by the time-driven trigger (ui is null).
function runFolders_(ui, testMode, auto) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const info = readLearners_(ss);
  const labels = folderLabels(info.learners); // from the whole list, so test and full runs name folders the same
  let learners = info.learners;
  if (testMode) learners = learners.slice(0, 2);
  const total = learners.length * SETTINGS.MODULE_COUNT;
  const props = PropertiesService.getDocumentProperties();

  if (!testMode && !auto) {
    const ok = ui.alert(
      'ยืนยันการสร้างโฟลเดอร์',
      'จะสร้างโฟลเดอร์ให้ผู้เรียน ' + learners.length + ' คน คนละ ' + SETTINGS.MODULE_COUNT + ' โมดูล (รวม ' + total +
      ' โฟลเดอร์) ตั้งชื่อตามชื่อ-นามสกุล\n' +
      'ผู้เรียนทุกคนเปิดดูโฟลเดอร์ "' + SETTINGS.ROOT_FOLDER_NAME + '" และงานของทุกคนได้ แต่แก้ไขได้เฉพาะโฟลเดอร์ของตัวเอง ' +
      'แชร์ทีละอีเมล โดยไม่มีอีเมลแจ้งเตือนจาก Google ถ้าแชร์ให้อีเมลใดไม่ได้ จะสร้างโฟลเดอร์ไว้ แต่ยังไม่ให้สิทธิ์ใคร\n' +
      'งานที่เสร็จแล้วจะถูกข้าม ถ้าเกิน 5 นาที ระบบจะทำต่อเองจนเสร็จ ต้องการดำเนินการต่อหรือไม่' + invalidNote_(info),
      ui.ButtonSet.YES_NO
    );
    if (ok !== ui.Button.YES) return;
    props.setProperty('autoRuns', '0');
  }

  const started = Date.now();
  const sheet = ensureFoldersSheet_(ss);
  const state = loadFolderState_(sheet);
  const sum = { created: 0, adopted: 0, renamed: 0, shared: 0, viewers: 0, skipped: 0 };
  const problems = []; // {email, kind}, one or more per learner

  // root and module folders first; nothing else is created if one of them is already shared
  const root = ensureTopFolder_(props, 'rootFolderId', SETTINGS.ROOT_FOLDER_NAME, null);
  if (root.created) {
    for (let n = 1; n <= SETTINGS.MODULE_COUNT; n++) props.deleteProperty('moduleFolder_' + n);
  }
  const moduleIds = {};
  const names = {}; // module -> {id: current name}
  const byName = {}; // module -> {name: id}
  for (let n = 1; n <= SETTINGS.MODULE_COUNT; n++) {
    const m = ensureTopFolder_(props, 'moduleFolder_' + n, moduleName_(n), root.id);
    moduleIds[n] = m.id;
    names[n] = {};
    byName[n] = {};
    listChildFolders_(m.id).forEach(function (f) {
      names[n][f.id] = f.name;
      byName[n][f.name] = f.id;
    });
  }

  // everyone who can already open the whole homework folder
  const viewers = folderUsers_(root.id);
  const oldFailNote = function (email) {
    for (let n = 1; n <= SETTINGS.MODULE_COUNT; n++) {
      const r = state[email + '|' + n];
      if (r && noteKind(r.note)) return r.note;
    }
    return '';
  };

  let stop = '';
  outer:
  for (let li = 0; li < learners.length; li++) {
    const email = learners[li].email;
    if (Date.now() - started > SETTINGS.RUN_LIMIT_MS) { stop = 'time'; break; }
    // 1) view access to the whole homework folder. If it fails, the folders are still made but shared with no one.
    let blocked = null;
    if (!viewers[email]) {
      const old = oldFailNote(email);
      // in automatic runs, do not retry what already failed: it needs the learner to act first
      const v = auto && old ? { ok: false, kind: noteKind(old), note: old } : shareFolder_(root.id, email, 'reader');
      if (v.rate) { stop = 'rate'; break; }
      if (v.ok) { viewers[email] = true; sum.viewers++; }
      else { blocked = v; problems.push({ email: email, kind: v.kind }); }
    }
    // 2) the learner's own folder in each module: edit access for that learner only
    for (let n = 1; n <= SETTINGS.MODULE_COUNT; n++) {
      if (Date.now() - started > SETTINGS.RUN_LIMIT_MS) { stop = 'time'; break outer; }
      const key = email + '|' + n;
      const name = learnerFolderName_(n, labels[email]);
      let rec = state[key];
      let id;
      if (rec && rec.folderId && names[n][rec.folderId] !== undefined) {
        id = rec.folderId;
        if (names[n][id] !== name) { rename_(id, name); names[n][id] = name; sum.renamed++; }
        if (rec.shared) { sum.skipped++; continue; }
        if (!blocked && auto && noteKind(rec.note)) { problems.push({ email: email, kind: noteKind(rec.note) }); continue; }
      } else {
        // missing, trashed or never recorded: adopt a folder with the right (or the old email-based) name, else create
        id = byName[n][name] || byName[n][learnerFolderName_(n, email)];
        if (id) {
          sum.adopted++;
          if (names[n][id] !== name) { rename_(id, name); sum.renamed++; }
        } else {
          id = createFolder_(name, moduleIds[n]);
          sum.created++;
        }
        names[n][id] = name;
        byName[n][name] = id;
        rec = { row: rec ? rec.row : 0, email: email, module: n, folderId: id, shared: false, note: '' };
        state[key] = rec;
      }
      const r = blocked ? { ok: false, note: blocked.note } : shareFolder_(id, email, 'writer');
      if (r.ok) { rec.shared = true; sum.shared++; }
      else if (blocked) { /* already counted once for this learner */ }
      else if (!r.rate) problems.push({ email: email, kind: r.kind });
      rec.note = r.note;
      const row = [email, n, id, folderLink_(id), rec.shared, rec.note];
      if (rec.row) sheet.getRange(rec.row, 1, 1, row.length).setValues([row]);
      else { sheet.appendRow(row); rec.row = sheet.getLastRow(); }
      if (r.rate) { stop = 'rate'; break outer; }
    }
  }

  let done = 0;
  learners.forEach(function (l) {
    for (let n = 1; n <= SETTINGS.MODULE_COUNT; n++) {
      if (state[l.email + '|' + n] && state[l.email + '|' + n].shared) done++;
    }
  });

  let next = '';
  if (!testMode) {
    if (stop) {
      const res = scheduleContinue_(props, stop === 'time' ? SETTINGS.CONTINUE_AFTER_MIN : SETTINGS.RATE_WAIT_MIN);
      next = res === 'ok' ? stop : res;
    } else {
      clearContinue_();
    }
  }

  const lines = [];
  if (next === 'time') {
    lines.push('ยังไม่เสร็จ ทำไปแล้ว ' + done + ' จาก ' + total + ' โฟลเดอร์ ระบบจะทำต่อเองในอีก ' + SETTINGS.CONTINUE_AFTER_MIN + ' นาที ไม่ต้องกดซ้ำ ปิด Sheet ได้ ดูความคืบหน้าในแท็บ ' + SETTINGS.RUN_LOG_SHEET);
  } else if (next === 'rate') {
    lines.push('Google จำกัดจำนวนการทำงานชั่วคราว ทำไปแล้ว ' + done + ' จาก ' + total + ' โฟลเดอร์ ระบบจะลองทำต่อเองในอีก ' + SETTINGS.RATE_WAIT_MIN + ' นาที');
  } else if (next === 'noauth') {
    lines.push('ยังไม่เสร็จ ทำไปแล้ว ' + done + ' จาก ' + total + ' โฟลเดอร์ ระบบทำต่อเองไม่ได้ เพราะยังไม่ได้อนุญาตสิทธิ์ "เรียกใช้เมื่อคุณไม่อยู่"\n' +
      'กด "สร้างโฟลเดอร์ให้ทุกคน" ซ้ำเองจนเสร็จได้เลย (ส่วนที่เสร็จแล้วจะถูกข้าม) หรืออนุญาตสิทธิ์เพื่อให้ทำต่อเอง\n' + AUTH_HELP);
  } else if (next === 'cap') {
    lines.push('ทำต่ออัตโนมัติครบ ' + SETTINGS.MAX_AUTO_RUNS + ' รอบแล้วจึงหยุด ทำไปแล้ว ' + done + ' จาก ' + total + ' โฟลเดอร์ กด "สร้างโฟลเดอร์ให้ทุกคน" เพื่อทำต่อ');
  } else if (stop) {
    lines.push('หยุดพักไว้ก่อน ทำไปแล้ว ' + done + ' จาก ' + total + ' โฟลเดอร์ กดเมนูเดิมอีกครั้งเพื่อทำต่อ (ส่วนที่เสร็จแล้วจะไม่ถูกทำซ้ำ)');
  } else {
    lines.push('เสร็จแล้ว แชร์ครบ ' + done + ' จาก ' + total + ' โฟลเดอร์');
  }
  lines.push('สร้างใหม่ ' + sum.created + ' | ใช้โฟลเดอร์เดิมที่พบ ' + sum.adopted + ' | เปลี่ยนชื่อ ' + sum.renamed +
    ' | ให้สิทธิ์ดูโฟลเดอร์งานใหม่ ' + sum.viewers + ' คน | ให้สิทธิ์แก้ไขโฟลเดอร์ตัวเองใหม่ ' + sum.shared + ' | ข้าม (เสร็จแล้ว) ' + sum.skipped);
  if (problems.length) {
    const people = { noaccount: {}, org: {}, other: {} };
    problems.forEach(function (p) { people[p.kind][p.email] = true; });
    const count = function (k) { return Object.keys(people[k]).length; };
    const out = ['แชร์ไม่ได้ ' + (count('noaccount') + count('org') + count('other')) + ' คน: สร้างโฟลเดอร์ไว้แล้ว แต่ยังไม่ให้สิทธิ์ใคร'];
    if (count('noaccount')) out.push('- อีเมลที่ยังไม่มีบัญชี Google ' + count('noaccount') + ' คน: ให้ผู้เรียนสร้างบัญชี Google ด้วยอีเมลนั้น หรือขอ Gmail มาแทน');
    if (count('org')) out.push('- หน่วยงานปิดรับไฟล์ที่แชร์จากภายนอก ' + count('org') + ' คน: ขอ Gmail ส่วนตัวจากผู้เรียน');
    if (count('other')) out.push('- สาเหตุอื่น ' + count('other') + ' คน');
    out.push('ดูรายชื่อและวิธีแก้ในคอลัมน์ note ของแท็บ ' + SETTINGS.FOLDERS_SHEET + ' แก้อีเมลในแท็บ ' + SETTINGS.LEARNERS_SHEET + ' แล้วกด "สร้างโฟลเดอร์ให้ทุกคน" อีกครั้ง');
    lines.push(out.join('\n'));
  } else {
    lines.push('ไม่พบปัญหาการแชร์');
  }
  if (testMode) lines.push('นี่คือการทดสอบกับ ' + learners.length + ' คนแรก หากถูกต้องแล้วจึงกด "สร้างโฟลเดอร์ให้ทุกคน"');
  const message = lines.join('\n\n') + invalidNote_(info);
  logRun_(ss, (auto ? '[ทำต่ออัตโนมัติ] ' : testMode ? '[ทดสอบ] ' : '') + message);
  if (ui) ui.alert('สรุปการสร้างโฟลเดอร์', message, ui.ButtonSet.OK);
  return { done: done, total: total, summary: sum, problems: problems, stop: stop, next: next };
}

/* ======================================================================
 * Email the folder links
 * ====================================================================== */

function emailFolderLinks() {
  withLock_(function (ui) { runEmail_(ui); });
}

function runEmail_(ui) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const info = readLearners_(ss);
  const folders = ss.getSheetByName(SETTINGS.FOLDERS_SHEET);
  if (!folders) throw new UserError('ยังไม่มีแท็บ "' + SETTINGS.FOLDERS_SHEET + '" กรุณาสร้างโฟลเดอร์ก่อน');
  const state = loadFolderState_(folders);

  let log = ss.getSheetByName(SETTINGS.EMAIL_LOG_SHEET);
  if (!log) {
    log = ss.insertSheet(SETTINGS.EMAIL_LOG_SHEET);
    log.getRange(1, 1, 1, 2).setValues([['email', 'sentAt']]).setFontWeight('bold');
  }
  const sent = {};
  const logLast = log.getLastRow();
  if (logLast >= 2) {
    log.getRange(2, 1, logLast - 1, 1).getValues().forEach(function (r) {
      const e = cleanEmail(r[0]);
      if (e) sent[e] = true;
    });
  }

  const pending = [];
  info.learners.forEach(function (learner) {
    const email = learner.email;
    if (sent[email]) return;
    const links = [];
    for (let n = 1; n <= SETTINGS.MODULE_COUNT; n++) {
      const rec = state[email + '|' + n];
      if (!rec || !rec.shared || !rec.folderId) return; // not complete yet
      links.push({ label: moduleName_(n).trim(), url: folderLink_(rec.folderId) });
    }
    pending.push({ email: email, name: learner.name, links: links });
  });

  if (!pending.length) {
    ui.alert('ไม่มีผู้ที่ต้องส่งอีเมล', 'ผู้เรียนที่โฟลเดอร์ครบทุกโมดูลและยังไม่ได้รับอีเมลมี 0 คน (อาจส่งครบแล้ว หรือยังสร้างและแชร์โฟลเดอร์ไม่ครบ)', ui.ButtonSet.OK);
    return;
  }

  const quota = MailApp.getRemainingDailyQuota();
  const ok = ui.alert(
    'ยืนยันการส่งอีเมล',
    'จะส่งอีเมลลิงก์โฟลเดอร์ให้ผู้เรียน ' + pending.length + ' คน (คนละ 1 ฉบับ)\nโควตาส่งอีเมลที่เหลือวันนี้: ' + quota +
    (quota < pending.length ? '\nโควตาไม่พอสำหรับทุกคน ระบบจะส่งเท่าที่โควตาเหลือ ที่เหลือกดส่งใหม่ได้ในวันถัดไป' : '') +
    '\n\nต้องการส่งหรือไม่',
    ui.ButtonSet.YES_NO
  );
  if (ok !== ui.Button.YES) return;

  const started = Date.now();
  let count = 0;
  const failed = [];
  let stop = '';
  for (let i = 0; i < pending.length; i++) {
    if (Date.now() - started > SETTINGS.RUN_LIMIT_MS) { stop = 'time'; break; }
    if (MailApp.getRemainingDailyQuota() <= 0) { stop = 'quota'; break; }
    const p = pending[i];
    const rootId = PropertiesService.getDocumentProperties().getProperty('rootFolderId');
    const mail = buildFolderEmail(p.email, p.links, p.name, rootId ? folderLink_(rootId) : '');
    try {
      MailApp.sendEmail({ to: p.email, subject: mail.subject, body: mail.text, htmlBody: mail.html });
    } catch (e) {
      if (/quota|limit/i.test(errText_(e))) { stop = 'quota'; break; }
      failed.push(p.email + ': ' + errText_(e));
      continue;
    }
    log.appendRow([p.email, formatTime_(Date.now())]); // recorded right after each send
    SpreadsheetApp.flush();
    count++;
  }

  const lines = ['ส่งอีเมลแล้ว ' + count + ' จาก ' + pending.length + ' คน'];
  if (stop === 'quota') lines.push('โควตาส่งอีเมลของวันนี้หมด กรุณากดส่งอีกครั้งในวันถัดไป ผู้ที่ส่งแล้วจะไม่ได้รับซ้ำ');
  if (stop === 'time') lines.push('ใกล้ถึงเวลาจำกัดของระบบ กรุณากดเมนูเดิมอีกครั้งเพื่อส่งต่อ ผู้ที่ส่งแล้วจะไม่ได้รับซ้ำ');
  if (failed.length) lines.push('ส่งไม่สำเร็จ ' + failed.length + ' คน:\n' + failed.slice(0, 8).join('\n'));
  ui.alert('สรุปการส่งอีเมล', lines.join('\n\n'), ui.ButtonSet.OK);
  return { sent: count, pending: pending.length, stop: stop, failed: failed };
}

/* ======================================================================
 * Attendance from Google Meet logs
 * ====================================================================== */

function checkMeetAttendance() {
  withLock_(function (ui) { runAttendance_(ui); });
}

function prompt_(ui, title, text, defaultText) {
  const res = ui.prompt(title, text + (defaultText ? '\n(ค่าที่แนะนำ: ' + defaultText + ')' : ''), ui.ButtonSet.OK_CANCEL);
  if (res.getSelectedButton() !== ui.Button.OK) return null;
  const v = String(res.getResponseText() || '').trim();
  return v || defaultText || '';
}

function isPermissionError_(e) {
  return /not authorized|access denied|permission|forbidden|\b40[13]\b|insufficient|privilege|invalid credentials|admin/i.test(errText_(e));
}

function attendanceErrorMessage_(e) {
  const raw = errText_(e);
  if (e instanceof ReferenceError || /AdminReports is not defined/i.test(raw)) {
    return 'ยังไม่ได้เพิ่มบริการ Admin SDK API\nวิธีแก้: ใน Apps Script กดเครื่องหมาย + ข้างคำว่า "บริการ" เลือก Admin SDK API เวอร์ชัน reports_v1 ตั้งชื่อเป็น AdminReports แล้วรันใหม่\n\nข้อความจากระบบ: ' + raw;
  }
  if (isPermissionError_(e)) {
    return 'บัญชีนี้ไม่มีสิทธิ์อ่านบันทึก Google Meet\nการตรวจการเข้าเรียนต้องรันโดยผู้ดูแลระบบ Google Workspace (Admin) ที่มีสิทธิ์ดูรายงาน และต้องเพิ่มบริการ Admin SDK API (reports_v1) ชื่อ AdminReports ไว้แล้ว\n\nข้อความจากระบบ: ' + raw;
  }
  return 'อ่านบันทึกการเข้าเรียนไม่สำเร็จ\n\nข้อความจากระบบ: ' + raw;
}

function fetchMeetActivities_(startIso, endIso) {
  const items = [];
  let token;
  let pages = 0;
  do {
    const opts = { eventName: 'call_ended', startTime: startIso, endTime: endIso, maxResults: 500 };
    if (token) opts.pageToken = token;
    const res = AdminReports.Activities.list('all', 'meet', opts) || {};
    (res.items || []).forEach(function (it) { items.push(it); });
    token = res.nextPageToken;
    if (++pages > 400) throw new UserError('ข้อมูลมีจำนวนมากผิดปกติ (เกิน 400 หน้า) จึงหยุดไว้ก่อน กรุณาตรวจสอบรหัสห้องและวันที่');
  } while (token);
  return items;
}

function runAttendance_(ui) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const info = readLearners_(ss);

  const codeText = prompt_(ui, 'ตรวจการเข้าเรียน (1/3)', 'กรอกรหัสห้องประชุม หรือวางลิงก์ Google Meet\nตัวอย่าง: abc-defg-hij', '');
  if (codeText === null) return;
  const code = normaliseMeetingCode(codeText);
  if (!code) throw new UserError('อ่านรหัสห้องประชุมไม่ได้ กรุณากรอกเช่น abc-defg-hij หรือวางลิงก์ meet.google.com/...');

  const dateText = prompt_(ui, 'ตรวจการเข้าเรียน (2/3)', 'กรอกวันที่เรียน รูปแบบ ปปปป-ดด-วว (เช่น 2027-01-09) หรือ วว/ดด/ปปปป\nใช้ปี พ.ศ. ได้', '');
  if (dateText === null) return;
  const date = parseClassDate(dateText);
  if (!date) throw new UserError('วันที่ไม่ถูกต้อง กรุณากรอกวันที่ที่มีอยู่จริง เช่น 2027-01-09 หรือ 09/01/2027');

  const minText = prompt_(ui, 'ตรวจการเข้าเรียน (3/3)', 'จำนวนนาทีขั้นต่ำที่ถือว่ามาเรียน', String(SETTINGS.DEFAULT_MIN_MINUTES));
  if (minText === null) return;
  const minMinutes = Number(minText);
  if (!/^\d+$/.test(String(minText).trim()) || minMinutes < 1 || minMinutes > 1440) {
    throw new UserError('จำนวนนาทีต้องเป็นเลขจำนวนเต็มตั้งแต่ 1 ถึง 1440');
  }

  const now = Date.now();
  const off = tzOffsetMin_(now);
  const dayStart = dayStartMs(date, off);
  if (dayStart >= now) throw new UserError('วันที่นี้ยังมาไม่ถึง ไม่มีข้อมูลให้ตรวจ');
  const endMs = Math.min(dayStart + 30 * 3600000, now); // until 06:00 next day for people leaving after midnight

  let items;
  try {
    items = fetchMeetActivities_(new Date(dayStart).toISOString(), new Date(endMs).toISOString());
  } catch (e) {
    if (e instanceof UserError) throw e;
    throw new UserError(attendanceErrorMessage_(e));
  }

  const result = summariseAttendance(info.emails, items, { meetingCode: code, date: date, minMinutes: minMinutes, tzOffsetMin: off });
  if (!result.stats.onDate) {
    throw new UserError(
      'ไม่พบข้อมูลการเข้าร่วมของห้อง ' + code + ' ในวันที่ ' + date.iso + ' (พบบันทึกทั้งหมด ' + result.stats.activities + ' รายการ ตรงรหัส ' + result.stats.codeMatched + ' รายการ)\n\n' +
      'ลองตรวจสอบ:\n- รหัสห้องและวันที่ถูกต้องหรือไม่\n- บันทึกอาจขึ้นช้า ลองใหม่อีกครั้งภายหลัง\n- ห้องประชุมต้องจัดโดยบัญชีใน Workspace นี้\n- แพ็กเกจ Workspace ของคุณอาจไม่มีบันทึก Meet'
    );
  }

  const tabName = 'เข้าเรียน ' + date.iso;
  let tab = ss.getSheetByName(tabName);
  if (tab) {
    const ok = ui.alert('มีแท็บ "' + tabName + '" อยู่แล้ว', 'ต้องการเขียนทับข้อมูลเดิมหรือไม่', ui.ButtonSet.YES_NO);
    if (ok !== ui.Button.YES) return;
    tab.clear();
  } else {
    tab = ss.insertSheet(tabName);
  }
  writeAttendanceTab_(tab, result);
  ss.setActiveSheet(tab);

  const count = function (s) { return result.rows.filter(function (r) { return r.status === s; }).length; };
  ui.alert(
    'ตรวจการเข้าเรียนเสร็จแล้ว',
    'ผลอยู่ในแท็บ "' + tabName + '"\n' + STATUS.PRESENT + ' ' + count(STATUS.PRESENT) + ' | ' + STATUS.SHORT + ' ' + count(STATUS.SHORT) +
    ' | ' + STATUS.ABSENT + ' ' + count(STATUS.ABSENT) + '\nผู้เข้าร่วมที่จับคู่กับรายชื่อไม่ได้ ' + result.unmatched.length + ' คน (อยู่ในตารางด้านล่าง ให้ตรวจเอง)' + invalidNote_(info),
    ui.ButtonSet.OK
  );
}

// Text columns get the plain-text format first, so a name like "=1+1" is stored as text, not a formula.
function writeTextTable_(tab, startRow, header, body, textCols) {
  const width = header.length;
  tab.getRange(startRow, 1, 1, width).setValues([header]).setFontWeight('bold');
  if (!body.length) return;
  textCols.forEach(function (c) { tab.getRange(startRow + 1, c, body.length, 1).setNumberFormat('@'); });
  tab.getRange(startRow + 1, 1, body.length, width).setValues(body);
}

function writeAttendanceTab_(tab, result) {
  const main = result.rows.map(function (r) {
    return [r.email, r.minutes, formatTime_(r.firstJoin), formatTime_(r.lastLeave), r.status];
  });
  writeTextTable_(tab, 1, ['อีเมล', 'เวลารวม (นาที)', 'เข้าครั้งแรก', 'ออกล่าสุด', 'สถานะ'], main, [1, 3, 4, 5]);

  let row = main.length + 3;
  tab.getRange(row, 1).setValue('ผู้เข้าร่วมที่จับคู่กับรายชื่อไม่ได้ (กรุณาตรวจสอบด้วยตนเอง)').setFontWeight('bold');
  row++;
  const extra = result.unmatched.map(function (u) {
    return [u.email || '', u.displayName || '', u.minutes, formatTime_(u.firstJoin), formatTime_(u.lastLeave)];
  });
  if (extra.length) {
    writeTextTable_(tab, row, ['อีเมล (ถ้าทราบ)', 'ชื่อที่แสดง', 'เวลารวม (นาที)', 'เข้าครั้งแรก', 'ออกล่าสุด'], extra, [1, 2, 4, 5]);
  } else {
    tab.getRange(row, 1).setValue('ไม่มี');
  }
  tab.setFrozenRows(1);
  tab.autoResizeColumns(1, 5);
}

if (typeof module !== 'undefined') {
  module.exports = {
    SETTINGS: SETTINGS,
    STATUS: STATUS,
    cleanEmail: cleanEmail,
    isValidEmail: isValidEmail,
    emailKey: emailKey,
    cleanName: cleanName,
    parseLearnerRows: parseLearnerRows,
    folderLabels: folderLabels,
    withKhun: withKhun,
    shareErrorKind: shareErrorKind,
    shareFailNote: shareFailNote,
    noteKind: noteKind,
    isLinkShare: isLinkShare,
    normaliseMeetingCode: normaliseMeetingCode,
    parseClassDate: parseClassDate,
    dayStartMs: dayStartMs,
    parseActivityTime: parseActivityTime,
    activityToInterval: activityToInterval,
    mergeIntervals: mergeIntervals,
    summariseAttendance: summariseAttendance,
    buildFolderEmail: buildFolderEmail,
    escapeHtml_: escapeHtml_,
    // entry points, exported for the Node mock tests
    onOpen: onOpen,
    testCreateFolders: testCreateFolders,
    createFoldersForAll: createFoldersForAll,
    continueFolders: continueFolders,
    stopAutoFolders: stopAutoFolders,
    emailFolderLinks: emailFolderLinks,
    checkMeetAttendance: checkMeetAttendance
  };
}
