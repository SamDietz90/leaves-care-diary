/* =====================================================================
   Daily Care Diary
   ---------------------------------------------------------------------
   Everything is saved ONLY in this browser on this device
   (in a built-in storage area called "localStorage").
   Nothing is ever sent over the internet.
   ===================================================================== */
'use strict';
const APP_VERSION = '3.0';

/* ---------------------------------------------------------------------
   1. SAVING AND LOADING
   --------------------------------------------------------------------- */
const STORE_KEY = 'careDiary.v1';

function emptyData() {
  return { version: 1, checkins: {}, falls: [], settings: { largeText: false, lastBackup: null } };
}

function loadData() {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (!raw) return emptyData();
    const d = JSON.parse(raw);
    const base = emptyData();
    return {
      version: 1,
      checkins: d.checkins || {},
      falls: d.falls || [],
      settings: Object.assign(base.settings, d.settings || {})
    };
  } catch (e) {
    alert('Sorry, the saved diary could not be read. If you have a backup file, you can restore it in Settings.');
    return emptyData();
  }
}

let db = loadData();

function saveData() {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(db));
    return true;
  } catch (e) {
    alert('Sorry, this could not be saved. The phone may be out of storage space.');
    return false;
  }
}

// Ask the browser to keep our data even if the phone runs low on space.
if (navigator.storage && navigator.storage.persist) {
  navigator.storage.persist().catch(() => {});
}

/* ---------------------------------------------------------------------
   2. DATE HELPERS (dates are stored as "2026-12-20")
   --------------------------------------------------------------------- */
function ymd(d) {
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
function parseYmd(s) {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d, 12); // noon avoids daylight-saving surprises
}
function addDays(s, n) {
  const d = parseYmd(s);
  d.setDate(d.getDate() + n);
  return ymd(d);
}
function today() { return ymd(new Date()); }
function yesterday() { return addDays(today(), -1); }

function fmtLong(s) {
  return parseYmd(s).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
}
function fmtShort(s) {
  return parseYmd(s).toLocaleDateString('en-US', { weekday: 'short', month: 'numeric', day: 'numeric', year: 'numeric' });
}
// Short date for the top of question screens, e.g. "Sun, Dec 20" (year added if not this year)
function fmtBanner(s) {
  const d = parseYmd(s);
  const opts = { weekday: 'short', month: 'short', day: 'numeric' };
  if (d.getFullYear() !== new Date().getFullYear()) opts.year = 'numeric';
  return d.toLocaleDateString('en-US', opts);
}
function dayWord(s) {
  if (s === yesterday()) return 'yesterday';
  if (s === today()) return 'today';
  return 'that day';
}

/* ---------------------------------------------------------------------
   3. THE QUESTIONS
   Each answer is stored as a number. For most questions, a higher
   number means "worse", which makes trends easier to spot later.
   --------------------------------------------------------------------- */
const HELP_OPTIONS = [
  { v: 0, label: 'No help — did it on their own' },
  { v: 1, label: 'Some help' },
  { v: 2, label: 'A lot of help' },
  { v: 3, label: "Couldn't do it at all" }
];
const AMOUNT_OPTIONS = [
  { v: 0, label: 'All' },
  { v: 1, label: 'Most' },
  { v: 2, label: 'About half' },
  { v: 3, label: 'A little' },
  { v: 4, label: 'None' }
];
const SEVERITY_OPTIONS = [
  { v: 0, label: 'None' },
  { v: 1, label: 'Mild' },
  { v: 2, label: 'Moderate' },
  { v: 3, label: 'Severe' }
];

const EVENT_OPTIONS = [
  { key: 'doctor',    label: 'Saw a doctor or nurse' },
  { key: 'er',        label: 'Went to the emergency room (ER)' },
  { key: 'hospital',  label: 'Stayed in the hospital' },
  { key: 'infection', label: 'Had an infection, or started antibiotics' },
  { key: 'newMed',    label: 'New medicine, or a dose was changed' }
];

const ADL_HELP_TEXT = (d) => `How much help did they need with this ${dayWord(d)}?`;

const STEPS = {
  overall:   { type: 'choice', key: 'overall', short: 'Overall',
               title: (d) => `Overall, how was ${dayWord(d)} compared to their usual?`,
               options: [{ v: 0, label: 'Better' }, { v: 1, label: 'About the same' }, { v: 2, label: 'Worse' }] },

  bathing:   { type: 'choice', key: 'adl.bathing',   short: 'Bathing',   title: () => 'Bathing or showering',  help: ADL_HELP_TEXT, options: HELP_OPTIONS },
  dressing:  { type: 'choice', key: 'adl.dressing',  short: 'Dressing',  title: () => 'Getting dressed',       help: ADL_HELP_TEXT, options: HELP_OPTIONS },
  toilet:    { type: 'choice', key: 'adl.toilet',    short: 'Toilet',    title: () => 'Using the toilet',      help: ADL_HELP_TEXT, options: HELP_OPTIONS },
  eating:    { type: 'choice', key: 'adl.eating',    short: 'Feeding themselves', title: () => 'Eating (feeding themselves)', help: ADL_HELP_TEXT, options: HELP_OPTIONS },
  walking:   { type: 'choice', key: 'adl.walking',   short: 'Walking',   title: () => 'Walking',               help: ADL_HELP_TEXT, options: HELP_OPTIONS },
  transfers: { type: 'choice', key: 'adl.transfers', short: 'Bed or chair', title: () => 'Getting in or out of bed or a chair', help: ADL_HELP_TEXT, options: HELP_OPTIONS },

  energy:    { type: 'choice', key: 'energy', short: 'Energy',
               title: () => 'Energy level',
               options: [{ v: 0, label: 'Normal for them' }, { v: 1, label: 'A bit low' }, { v: 2, label: 'Very low' }, { v: 3, label: 'Exhausted all day' }] },
  inBed:     { type: 'choice', key: 'inBed', short: 'Time in bed or chair',
               title: (d) => `How much of ${dayWord(d)} did they spend in bed or resting in a chair?`,
               help: () => 'Daytime only — not counting sleeping at night.',
               options: [{ v: 0, label: 'Very little — up most of the day' }, { v: 1, label: 'A few hours' }, { v: 2, label: 'About half the day' }, { v: 3, label: 'Most of the day' }, { v: 4, label: 'All day, or nearly' }] },

  ate:       { type: 'choice', key: 'ate',   short: 'Ate',   title: () => 'How much of their meals did they eat?', options: AMOUNT_OPTIONS },
  // Older versions asked "compared to usual"; kept so those answers still show
  drank:     { type: 'choice', key: 'drank', short: 'Drank (compared to usual)', title: () => 'How much did they drink, compared to usual?', options: AMOUNT_OPTIONS },
  glasses:   { type: 'choice', key: 'glasses', short: 'Drank',
               title: (d) => `About how many glasses did they drink ${dayWord(d)}?`,
               help: () => 'Count water, juice, tea, coffee, milk and soup. One glass is about a cup (8 oz).',
               options: [{ v: 0, label: '8 or more' }, { v: 1, label: '6 or 7' }, { v: 2, label: '4 or 5' }, { v: 3, label: '2 or 3' }, { v: 4, label: '1 or none' }] },

  weight:    { type: 'number', key: 'weight', short: 'Weight',
               title: () => 'Weight',
               help: () => 'Only if they weighed themselves. Otherwise tap “Didn’t weigh”.' },

  breath:    { type: 'choice', key: 'breath', short: 'Short of breath', title: () => 'Shortness of breath',
               options: [{ v: 0, label: 'None' }, { v: 1, label: 'Mild — only with effort' }, { v: 2, label: 'Moderate — with light activity, like dressing' }, { v: 3, label: 'Severe — even when resting' }] },
  pain:      { type: 'choice', key: 'pain', short: 'Pain', title: () => 'Pain', options: SEVERITY_OPTIONS },
  sleep:     { type: 'choice', key: 'sleep', short: 'Sleep', title: () => 'How well did they sleep overnight?',
               options: [{ v: 0, label: 'Slept well' }, { v: 1, label: 'Some trouble' }, { v: 2, label: 'Slept poorly' }, { v: 3, label: 'Barely slept' }] },
  confusion: { type: 'choice', key: 'confusion', short: 'Confusion or memory', title: () => 'Confusion or memory problems',
               options: [{ v: 0, label: 'None' }, { v: 1, label: 'A little' }, { v: 2, label: 'Quite a lot' }, { v: 3, label: 'Severe — very confused' }] },

  accidents: { type: 'choice', key: 'accidents', short: 'Accidents', title: () => 'Bladder or bowel accidents',
               options: [{ v: 0, label: 'None' }, { v: 1, label: 'Bladder' }, { v: 2, label: 'Bowel' }, { v: 3, label: 'Both' }] },
  swallowing:{ type: 'choice', key: 'swallowing', short: 'Swallowing', title: () => 'Trouble swallowing, or coughing or choking on food or drink',
               options: [{ v: 0, label: 'None' }, { v: 1, label: 'Some' }, { v: 2, label: 'A lot' }] },
  mood:      { type: 'choice', key: 'mood', short: 'Mood', title: () => 'Mood',
               options: [{ v: 0, label: 'Calm or content' }, { v: 1, label: 'Worried or anxious' }, { v: 2, label: 'Low or sad' }, { v: 3, label: 'Upset or agitated' }] },

  newLoss:   { type: 'text', key: 'newLoss', short: 'Something new they couldn’t do',
               title: (d) => `Was there anything they couldn't do ${dayWord(d)} that they could do before?`,
               help: () => 'For example: couldn’t open a jar, couldn’t manage the stairs, couldn’t follow a TV show.',
               noneLabel: 'Nothing new' },

  events:    { type: 'toggles', key: 'events', short: 'Visits, infections, medicines',
               title: () => 'Did any of these happen?',
               help: () => 'Tap all that apply.' },

  falls:     { type: 'fallsAsk', key: 'fallsAnswer', short: 'Falls',
               title: (d) => `Any falls or near falls ${dayWord(d)}?`,
               help: () => 'A near fall is when they almost fell, or caught themselves.' },

  caregiver: { type: 'choice', key: 'caregiverDay', short: "Caregiver's day",
               title: () => 'How was the day for you, the caregiver?',
               help: () => 'Optional. This helps the care team understand how things are at home.',
               options: [{ v: 0, label: 'Manageable' }, { v: 1, label: 'Hard' }, { v: 2, label: 'Very hard' }] },

  note:      { type: 'text', key: 'note', short: 'Note',
               title: () => 'Anything else to note?',
               help: () => 'Optional. You can tap the microphone on the keyboard to speak instead of typing.',
               noneLabel: 'Nothing to add' }
};

const FULL_FLOW = ['overall', 'bathing', 'dressing', 'toilet', 'eating', 'walking', 'transfers',
  'energy', 'inBed', 'ate', 'glasses', 'weight', 'breath', 'pain', 'sleep', 'confusion',
  'accidents', 'swallowing', 'mood', 'newLoss', 'events', 'falls', 'caregiver', 'note'];

// The short check-in, for days when there's no time or energy for the full one
const SHORT_FLOW = ['overall', 'inBed', 'falls', 'caregiver', 'note'];

/* ---------------------------------------------------------------------
   3b. FALL TRACKER QUESTIONS
   Each fall or near fall is its own record in db.falls.
   --------------------------------------------------------------------- */
const PERIOD_OPTIONS = [
  { v: 0, label: 'Morning (6 am to noon)' },
  { v: 1, label: 'Afternoon (noon to 6 pm)' },
  { v: 2, label: 'Evening (6 pm to 10 pm)' },
  { v: 3, label: 'Night (10 pm to 6 am)' }
];
function periodOfHour(h) { return h >= 6 && h < 12 ? 0 : h >= 12 && h < 18 ? 1 : h >= 18 && h < 22 ? 2 : 3; }
function nowHHMM() { const d = new Date(); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); }
function fmtTime(hhmm) {
  const [h, m] = hhmm.split(':').map(Number);
  return ((h % 12) || 12) + ':' + String(m).padStart(2, '0') + (h < 12 ? ' am' : ' pm');
}
function fallWhenText(f) {
  if (!f.date) return '— (not set)';
  let t = fmtBanner(f.date);
  if (f.time) t += ' at ' + fmtTime(f.time);
  else if (f.period !== undefined) t += ', ' + PERIOD_OPTIONS[f.period].label.split(' (')[0].toLowerCase();
  return t;
}
function fallKindWord(f) { return f.kind === 1 ? 'Near fall' : 'Fall'; }

const FALL_STEPS = {
  kind:     { type: 'choice', key: 'kind', short: 'Type',
              title: () => 'What happened?',
              options: [{ v: 0, label: 'A fall' }, { v: 1, label: 'A near fall — almost fell, or caught themselves' }] },
  when:     { type: 'choice', key: 'whenPick', short: 'When',
              title: () => 'When did it happen?',
              options: [{ v: 0, label: 'Just now (in the last hour)' }, { v: 1, label: 'Earlier today' }, { v: 2, label: 'Yesterday' }, { v: 3, label: 'Another day' }],
              onPick: (f, v) => {
                if (v === 0) { f.date = today(); f.time = nowHHMM(); f.period = periodOfHour(new Date().getHours()); return; }
                f.time = null;
                delete f.period;
                if (v === 1) f.date = today();
                if (v === 2) f.date = yesterday();
                if (v === 3) delete f.date;
              },
              display: fallWhenText },
  otherDate:{ type: 'date', key: 'date', short: 'Date', title: () => 'Which day?' },
  period:   { type: 'choice', key: 'period', short: 'Time of day',
              title: () => 'About what time of day?', options: PERIOD_OPTIONS },
  place:    { type: 'choice', key: 'place', short: 'Where',
              title: () => 'Where did it happen?',
              options: [{ v: 0, label: 'Bedroom' }, { v: 1, label: 'Bathroom' }, { v: 2, label: 'Kitchen' }, { v: 3, label: 'Living room' },
                        { v: 4, label: 'Stairs or steps' }, { v: 5, label: 'Outside' }, { v: 6, label: 'Somewhere else' }] },
  activity: { type: 'choice', key: 'activity', short: 'Doing',
              title: () => 'What were they doing?',
              options: [{ v: 0, label: 'Walking' }, { v: 1, label: 'Standing up or sitting down' }, { v: 2, label: 'Getting in or out of bed' },
                        { v: 3, label: 'Using the toilet or bathing' }, { v: 4, label: 'Reaching or bending' }, { v: 5, label: 'Turning around' },
                        { v: 6, label: 'Something else, or not sure' }] },
  hurt:     { type: 'choice', key: 'hurt', short: 'Hurt',
              title: () => 'Were they hurt?',
              options: [{ v: 0, label: 'Not hurt' }, { v: 1, label: 'Minor — bruise, scrape or soreness' },
                        { v: 2, label: 'Moderate — cut, bad bruise, or hit their head' }, { v: 3, label: 'Serious — possible broken bone or other serious injury' }] },
  getUp:    { type: 'choice', key: 'getUp', short: 'Getting up',
              title: () => 'Could they get up?',
              options: [{ v: 0, label: 'Got up on their own' }, { v: 1, label: 'Needed help from someone' }, { v: 2, label: "Couldn't get up — needed emergency help" }] },
  care:     { type: 'choice', key: 'care', short: 'Medical care',
              title: () => 'Did they get medical care?',
              help: () => 'Choose the most that happened.',
              options: [{ v: 0, label: 'No' }, { v: 1, label: 'Called or saw a doctor or nurse' }, { v: 2, label: 'Paramedics or an ambulance came' },
                        { v: 3, label: 'Went to the emergency room (ER)' }, { v: 4, label: 'Stayed in the hospital' }] },
  note:     { type: 'text', key: 'note', short: 'Note',
              title: () => 'Anything else about it?',
              help: () => 'Optional. For example: felt dizzy first, tripped on a rug, wasn\'t using the walker.',
              noneLabel: 'Nothing to add' }
};

// Which fall questions to ask depends on earlier answers
function fallFlow(f) {
  const flow = ['kind'];
  if (!f.presetDate) {
    flow.push('when');
    if (f.whenPick === 3) flow.push('otherDate');
  }
  if (f.presetDate || (f.whenPick !== undefined && f.whenPick !== 0)) flow.push('period');
  flow.push('place', 'activity');
  if (f.kind !== 1) flow.push('hurt', 'getUp', 'care'); // not asked for near falls
  flow.push('note');
  return flow;
}

function fallsOn(date) {
  return db.falls.filter((f) => f.date === date).sort(fallOrder);
}
function fallOrder(a, b) {
  const ka = (a.date || '') + (a.time || String(a.period ?? 9));
  const kb = (b.date || '') + (b.time || String(b.period ?? 9));
  return ka < kb ? -1 : ka > kb ? 1 : 0;
}
function fallCountText(list) {
  const falls = list.filter((f) => f.kind !== 1).length;
  const near = list.filter((f) => f.kind === 1).length;
  const parts = [];
  if (falls) parts.push(falls + (falls === 1 ? ' fall' : ' falls'));
  if (near) parts.push(near + (near === 1 ? ' near fall' : ' near falls'));
  return parts.join(', ') || 'none';
}

function isAnswered(entry, id) {
  return getVal(entry, STEPS[id].key) !== undefined;
}
// True if only the short check-in questions were answered
function isShortOnly(entry) {
  return FULL_FLOW.every((id) => SHORT_FLOW.includes(id) || !isAnswered(entry, id));
}

/* Read or write a value inside an entry using a path like "adl.bathing" */
function getVal(obj, path) {
  return path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);
}
function setVal(obj, path, value) {
  const parts = path.split('.');
  let o = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    if (o[parts[i]] == null) o[parts[i]] = {};
    o = o[parts[i]];
  }
  o[parts[parts.length - 1]] = value;
}

/* ---------------------------------------------------------------------
   4. SMALL HELPERS FOR DRAWING THE SCREEN
   --------------------------------------------------------------------- */
const app = document.getElementById('app');

function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function show(html) {
  app.innerHTML = html;
  window.scrollTo(0, 0);
  const h = app.querySelector('h1, h2');
  if (h) { h.setAttribute('tabindex', '-1'); h.focus({ preventScroll: true }); }
}

function on(id, fn) {
  const el = document.getElementById(id);
  if (el) el.addEventListener('click', fn);
}

function applySettings() {
  document.documentElement.classList.toggle('large', !!db.settings.largeText);
}

/* Status of a day, for lists */
function dayStatus(date) {
  const e = db.checkins[date];
  if (!e) return { cls: 'missing', text: 'Not filled in' };
  if (e.complete) return { cls: 'ok', text: isShortOnly(e) ? '✓ Done (short)' : '✓ Done' };
  return { cls: 'partial', text: 'Partly done' };
}

/* ---------------------------------------------------------------------
   5. HOME SCREEN
   --------------------------------------------------------------------- */
function renderHome() {
  applySettings();
  const y = yesterday();
  const yEntry = db.checkins[y];

  let main;
  if (yEntry && yEntry.complete) {
    main = `
      <div class="card"><p class="done-badge">✓ Yesterday's check-in is done.</p>
      <p class="small">${esc(fmtLong(y))}</p></div>
      <button class="secondary" id="editY">Look at or change yesterday</button>`;
  } else if (yEntry) {
    main = `<button class="huge" id="startY">Finish yesterday's check-in</button>
            <button class="secondary" id="quickY">Short check-in (${SHORT_FLOW.length} questions)</button>`;
  } else {
    main = `<button class="huge" id="startY">Check in for yesterday<br><span style="font-weight:600;font-size:0.9em">${esc(fmtLong(y))}</span></button>
            <button class="secondary" id="quickY">Short check-in (${SHORT_FLOW.length} questions)</button>`;
  }

  // Count missed days in the last 7 days (not counting today)
  // (only counts days after the very first check-in, so a new diary isn't nagged)
  const allDates = Object.keys(db.checkins).sort();
  const hasAny = allDates.length > 0;
  let missed = 0;
  for (let i = 2; i <= 7; i++) {
    const d = addDays(today(), -i);
    if (hasAny && d > allDates[0] && !db.checkins[d]) missed++;
  }
  const missedNote = (hasAny && missed > 0)
    ? `<div class="notice">${missed} day${missed > 1 ? 's' : ''} in the past week ${missed > 1 ? 'are' : 'is'} not filled in. You can fill ${missed > 1 ? 'them' : 'it'} in under “Fill in a different day”.</div>`
    : '';

  // Gentle backup reminder every 14 days
  let backupNote = '';
  if (hasAny) {
    const last = db.settings.lastBackup;
    const daysSince = last ? Math.round((parseYmd(today()) - parseYmd(last)) / 86400000) : null;
    if (daysSince === null || daysSince >= 14) {
      backupNote = `<div class="notice">${last ? `Last backup was ${daysSince} days ago.` : 'No backup saved yet.'}
        <button class="secondary" id="goBackup">Save a backup now</button></div>`;
    }
  }

  show(`
    <h1>Daily Care Diary</h1>
    ${main}
    ${missedNote}
    <button class="secondary" id="recordFall">Record a fall or near fall</button>
    <button class="secondary" id="history">Fill in a different day</button>
    <div class="nav-row">
      <button class="plain" id="falls">Past falls</button>
      <button class="plain" id="trends">Trends</button>
    </div>
    <button class="secondary" id="summary">Doctor Summary</button>
    <button class="plain" id="settings">Settings and backup</button>
    ${backupNote}
    <p class="small center">Private: everything stays on this device.<br>Version ${APP_VERSION}</p>
  `);

  on('startY', () => (yEntry ? openDay(y) : startCheckin(y, 'full')));
  on('quickY', () => startCheckin(y, 'short'));
  on('editY', () => openDay(y));
  on('history', renderHistory);
  on('settings', renderSettings);
  on('goBackup', renderSettings);
  on('recordFall', () => startFall({ onCancel: renderHome, onDone: renderHome }));
  on('falls', renderFalls);
  on('trends', () => renderTrends());
  on('summary', () => renderSummary()); // defined in summary.js // defined in trends.js, which loads after this file
}

/* ---------------------------------------------------------------------
   6. THE CHECK-IN (one question per screen)
   --------------------------------------------------------------------- */
let wiz = null; // the check-in currently being filled in

// exit = the screen to return to when pressing Back on the first question
function startCheckin(date, mode, startAt, exit) {
  const existing = db.checkins[date];
  const entry = existing ? JSON.parse(JSON.stringify(existing)) : { date: date };
  delete entry.quick; // no longer used (older versions had a "hard day" label)
  wiz = {
    kind: 'checkin',
    steps: STEPS,
    exit: exit || renderHome,
    detailFrom: null, // set while answering more questions after a short check-in
    editId: null,     // set while changing one answer from the review screen
    date: date,
    mode: mode,
    flow: mode === 'short' ? SHORT_FLOW : FULL_FLOW,
    i: startAt || 0,
    entry: entry,
    backToReview: false,
    busy: false
  };
  renderStep();
}

// Open a day: review it if it exists, otherwise start a new check-in
function openDay(date, exit) {
  const e = db.checkins[date];
  if (!e) return renderDayStart(date, exit);
  const mode = e.mode || (isShortOnly(e) ? 'short' : 'full');
  startCheckin(date, mode, 0, exit);
  if (e.complete) renderReview();
  else {
    // jump to the first unanswered question
    const idx = wiz.flow.findIndex((id) => getVal(e, STEPS[id].key) === undefined);
    wiz.i = idx === -1 ? 0 : idx;
    renderStep();
  }
}

// For a day with nothing filled in yet: full check-in or short check-in
function renderDayStart(date, exit) {
  exit = exit || renderHistory;
  show(`
    <div class="date-banner">${esc(fmtLong(date))}</div>
    <h2>How would you like to fill in this day?</h2>
    <button class="huge" id="full">Full check-in</button>
    <button class="secondary" id="quick">Short check-in (${SHORT_FLOW.length} questions)</button>
    <p class="help">For days when there's no time or energy for the full one. You can answer more questions afterwards.</p>
    <button class="plain" id="back">◀ Back</button>
  `);
  const backHere = () => renderDayStart(date, exit);
  on('full', () => startCheckin(date, 'full', 0, backHere));
  on('quick', () => startCheckin(date, 'short', 0, backHere));
  on('back', exit);
}

// Save progress after every answer, so nothing is lost if the app is closed
function saveDraft() {
  if (wiz.kind === 'fall') return saveFallDraft();
  const e = wiz.entry;
  e.updatedAt = new Date().toISOString();
  e.mode = wiz.mode;
  if (e.complete === undefined) e.complete = false;
  db.checkins[wiz.date] = e;
  saveData();
}

function nextStep() {
  if (wiz.kind === 'fall') {
    wiz.flow = fallFlow(wiz.entry);
    // Changing "when" from the review screen: ask only the follow-up date/time questions
    if (wiz.editGroup) {
      wiz.i++;
      if (['otherDate', 'period'].includes(wiz.flow[wiz.i])) return renderStep();
      wiz.editGroup = false;
      return renderReview();
    }
  }
  if (wiz.backToReview || wiz.i >= wiz.flow.length - 1) return renderReview();
  wiz.i++;
  renderStep();
}
function prevStep() {
  if (wiz.backToReview || wiz.editGroup) { wiz.editGroup = false; return renderReview(); }
  // After a short check-in: Back from the first extra question returns to the answers screen
  if (wiz.detailFrom !== null && wiz.i <= wiz.detailFrom) return backToShort();
  if (wiz.i === 0) return wiz.exit();
  wiz.i--;
  renderStep();
}

function renderStep() {
  const id = wiz.editId || wiz.flow[wiz.i];
  const s = wiz.steps[id];
  const d = wiz.date;
  const value = getVal(wiz.entry, s.key);
  const title = s.title(d);

  const pct = Math.round(((wiz.i + 1) / wiz.flow.length) * 100);
  const progress = wiz.editId
    ? `<p class="progress">Changing one answer</p>`
    : `<div class="progress-line"><span class="progress">Question ${wiz.i + 1} of ${wiz.flow.length}</span>
       <div class="progress-bar" aria-hidden="true"><div style="width:${pct}%"></div></div></div>`;
  const banner = wiz.kind === 'fall'
    ? `Recording a ${fallKindWord(wiz.entry).toLowerCase()}${wiz.entry.date ? ': ' + fmtBanner(wiz.entry.date) : ''}`
    : `About ${dayWord(d)}: ${fmtBanner(d)}`;
  const header = `
    <div class="date-banner">${esc(banner)}</div>
    ${progress}
    <h2>${esc(title)}</h2>
    ${s.help ? `<p class="help">${esc(s.help(d))}</p>` : ''}`;

  let body = '';
  let footer = '';

  // Optional comment for tap-answer questions and weight
  const canComment = (s.type === 'choice' || s.type === 'number');
  const existingComment = getComment(id);
  wiz.commenting = !!existingComment;
  let commentArea = '';
  if (canComment) {
    commentArea = existingComment
      ? commentBox(existingComment, s)
      : `<button class="secondary comment-btn" id="addCmt">✎ Add a comment</button>`;
  }

  if (s.type === 'choice') {
    body = s.options.map((o) =>
      `<button class="choice${value === o.v ? ' selected' : ''}" data-v="${o.v}" aria-pressed="${value === o.v}">${esc(o.label)}</button>`
    ).join('');
    footer = `<div class="nav-row">
      <button class="plain" id="back">◀ Back</button>
      <button class="plain" id="skip">${value === undefined ? 'Not sure / skip' : 'Next ▶'}</button>
    </div>`;
  }

  if (s.type === 'number') {
    body = `<div class="weight-row">
        <input type="number" id="num" inputmode="decimal" step="0.1" min="50" max="600"
               value="${value != null && value !== '' ? esc(value) : ''}" aria-label="Weight in pounds">
        <span>lbs</span>
      </div>
      <p class="help" id="numErr" role="alert"></p>
      <button id="numSave">Save weight</button>
      <button class="secondary" id="numNone">Didn't weigh</button>`;
    footer = `<div class="nav-row"><button class="plain" id="back">◀ Back</button></div>`;
  }

  if (s.type === 'text') {
    body = `<textarea id="txt" aria-label="${esc(title)}">${esc(value || '')}</textarea>
      <button id="txtSave">Save and continue</button>
      ${value ? '' : `<button class="secondary" id="txtNone">${esc(s.noneLabel)}</button>`}`;
    footer = `<div class="nav-row"><button class="plain" id="back">◀ Back</button></div>`;
  }

  if (s.type === 'toggles') {
    const ev = wiz.entry.events || {};
    body = EVENT_OPTIONS.map((o) =>
      `<button class="choice toggle${ev[o.key] ? ' selected' : ''}" data-k="${o.key}" aria-pressed="${!!ev[o.key]}">${esc(o.label)}</button>`
    ).join('') + `
      ${wiz.entry.eventsNote ? detailsBox(wiz.entry.eventsNote) : '<button class="secondary comment-btn" id="addEvNote">✎ Add details</button>'}
      <button class="secondary" id="evNone">None of these</button>`;
    footer = `<div class="nav-row"><button class="plain" id="back">◀ Back</button><button id="evDone">Next ▶</button></div>`;
  }

  if (s.type === 'date') {
    body = `<input type="date" id="dateIn" max="${today()}" value="${esc(value || '')}" aria-label="Date">
      <p class="help" id="dateErr" role="alert"></p>
      <button id="dateSave">Next ▶</button>`;
    footer = `<div class="nav-row"><button class="plain" id="back">◀ Back</button></div>`;
  }

  if (s.type === 'fallsAsk') {
    const list = fallsOn(d);
    if (list.length) {
      body = `<div class="card"><p><strong>Recorded for this day:</strong></p>${list.map((f) =>
          `<p>• ${esc(fallKindWord(f))}${f.time ? ' at ' + esc(fmtTime(f.time)) : f.period !== undefined ? ', ' + esc(PERIOD_OPTIONS[f.period].label.split(' (')[0].toLowerCase()) : ''}${f.place !== undefined ? ' — ' + esc(FALL_STEPS.place.options[f.place].label.toLowerCase()) : ''}${f.complete ? '' : ' (not finished)'}</p>`).join('')}</div>
        <button class="secondary" id="addFall">Record another fall</button>
        <button class="secondary" id="addNear">Record another near fall</button>`;
      footer = `<div class="nav-row"><button class="plain" id="back">◀ Back</button><button id="fallsNext">Next ▶</button></div>`;
    } else {
      body = `<button class="choice${value === 0 ? ' selected' : ''}" id="noFalls">No falls or near falls</button>
        <button class="secondary" id="addFall">Yes — record a fall</button>
        <button class="secondary" id="addNear">Yes — record a near fall</button>`;
      footer = `<div class="nav-row"><button class="plain" id="back">◀ Back</button><button class="plain" id="skip">Not sure / skip</button></div>`;
    }
  }

  show(header + commentArea + body + footer);

  on('back', () => { keepTyping(); prevStep(); });

  if (canComment) {
    wireComment(id);
    on('addCmt', () => {
      document.getElementById('addCmt').outerHTML = commentBox('', s);
      wiz.commenting = true;
      wireComment(id);
      document.getElementById('cmt').focus();
    });
  }

  // --- Choice questions: tap an answer and it moves on by itself
  if (s.type === 'choice') {
    app.querySelectorAll('.choice').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (wiz.busy) return; // ignore accidental double taps
        wiz.busy = true;
        setVal(wiz.entry, s.key, Number(btn.dataset.v));
        if (s.onPick) s.onPick(wiz.entry, Number(btn.dataset.v));
        saveDraft();
        app.querySelectorAll('.choice').forEach((b) => { b.classList.remove('selected'); b.setAttribute('aria-pressed', 'false'); });
        btn.classList.add('selected');
        btn.setAttribute('aria-pressed', 'true');
        if (wiz.commenting) {
          // Stay on this question so they can finish the comment
          wiz.busy = false;
          const skip = document.getElementById('skip');
          if (skip) skip.textContent = 'Next ▶';
          return;
        }
        setTimeout(() => { wiz.busy = false; nextStep(); }, 350);
      });
    });
    on('skip', nextStep);
  }

  // --- Date picker (falls)
  if (s.type === 'date') {
    on('dateSave', () => {
      const v = document.getElementById('dateIn').value;
      if (!v || v > today()) {
        document.getElementById('dateErr').textContent = 'Please pick a date (not in the future).';
        return;
      }
      setVal(wiz.entry, s.key, v);
      saveDraft();
      nextStep();
    });
  }

  // --- Falls question in the check-in
  if (s.type === 'fallsAsk') {
    on('noFalls', () => { setVal(wiz.entry, s.key, 0); saveDraft(); nextStep(); });
    on('skip', nextStep);
    on('fallsNext', () => { setVal(wiz.entry, s.key, 1); saveDraft(); nextStep(); });
    const recordFrom = (kind) => {
      const parent = wiz;
      startFall({
        presetDate: d, kind: kind,
        onCancel: () => { wiz = parent; renderStep(); },
        onDone: () => { wiz = parent; setVal(wiz.entry, 'fallsAnswer', 1); saveDraft(); renderStep(); },
        doneLabel: 'Back to the check-in'
      });
    };
    on('addFall', () => recordFrom(0));
    on('addNear', () => recordFrom(1));
  }

  // --- Weight
  if (s.type === 'number') {
    on('numSave', () => {
      const raw = document.getElementById('num').value.trim();
      const n = Number(raw);
      if (!raw || isNaN(n) || n < 50 || n > 600) {
        document.getElementById('numErr').textContent = 'Please enter a weight in pounds, like 142.5 — or tap “Didn’t weigh”.';
        return;
      }
      setVal(wiz.entry, s.key, Math.round(n * 10) / 10);
      saveDraft();
      nextStep();
    });
    on('numNone', () => { setVal(wiz.entry, s.key, null); saveDraft(); nextStep(); });
  }

  // --- Text questions
  if (s.type === 'text') {
    on('txtSave', () => { setVal(wiz.entry, s.key, document.getElementById('txt').value.trim()); saveDraft(); nextStep(); });
    on('txtNone', () => { setVal(wiz.entry, s.key, ''); saveDraft(); nextStep(); });
  }

  // --- Visits / infections / medicines
  if (s.type === 'toggles') {
    app.querySelectorAll('.toggle').forEach((btn) => {
      btn.addEventListener('click', () => {
        const ev = wiz.entry.events || (wiz.entry.events = {});
        ev[btn.dataset.k] = !ev[btn.dataset.k];
        btn.classList.toggle('selected', ev[btn.dataset.k]);
        btn.setAttribute('aria-pressed', String(ev[btn.dataset.k]));
        saveDraft();
      });
    });
    on('addEvNote', () => {
      document.getElementById('addEvNote').outerHTML = detailsBox('');
      document.getElementById('evNote').focus();
    });
    on('evDone', () => {
      if (!wiz.entry.events) wiz.entry.events = {};
      const n = document.getElementById('evNote');
      if (n) wiz.entry.eventsNote = n.value.trim();
      saveDraft();
      nextStep();
    });
    on('evNone', () => { wiz.entry.events = {}; wiz.entry.eventsNote = ''; saveDraft(); nextStep(); });
  }

  // When pressing Back, keep anything typed so far
  function keepTyping() {
    const t = document.getElementById('txt');
    if (t && t.value.trim()) { setVal(wiz.entry, s.key, t.value.trim()); saveDraft(); }
    const n = document.getElementById('evNote');
    if (n && n.value.trim()) { wiz.entry.eventsNote = n.value.trim(); saveDraft(); }
  }
}

function detailsBox(text) {
  return `<label class="field" for="evNote">Details (optional)</label>
    <textarea id="evNote" class="comment" placeholder="For example: ER for a fall, new pain medicine">${esc(text)}</textarea>`;
}

/* ----- Comments on individual questions (stored in entry.comments) ----- */
function getComment(stepId) {
  return (wiz.entry.comments && wiz.entry.comments[stepId]) || '';
}
function setComment(stepId, text) {
  const v = text.trim();
  if (!wiz.entry.comments) wiz.entry.comments = {};
  if (v) wiz.entry.comments[stepId] = v;
  else delete wiz.entry.comments[stepId];
  saveDraft();
}
function commentBox(text, s) {
  const hint = s.type === 'number'
    ? 'Tap “Save weight” when done.'
    : 'Tap an answer, then tap “Next ▶” at the bottom.';
  return `<div class="comment-wrap">
      <label class="field" for="cmt">Comment (optional)</label>
      <textarea id="cmt" class="comment" placeholder="For example: what “some help” meant">${esc(text)}</textarea>
      <p class="small">${hint}</p>
    </div>`;
}
function wireComment(stepId) {
  const t = document.getElementById('cmt');
  if (t) t.addEventListener('input', () => setComment(stepId, t.value));
}

/* Turn a stored answer back into words */
function answerText(id, entry, steps) {
  const s = (steps || STEPS)[id];
  const v = getVal(entry, s.key);
  if (s.display) return s.display(entry);
  if (s.type === 'fallsAsk') {
    const list = fallsOn(entry.date);
    if (list.length) return fallCountText(list);
    if (v === undefined) return '— (skipped)';
    return 'No falls or near falls';
  }
  if (s.type === 'date') return v ? fmtBanner(v) : '— (not set)';
  if (s.type === 'choice') {
    if (v === undefined) return '— (skipped)';
    const o = s.options.find((x) => x.v === v);
    return o ? o.label : String(v);
  }
  if (s.type === 'number') {
    if (v === undefined) return '— (skipped)';
    return v === null ? "Didn't weigh" : v + ' lbs';
  }
  if (s.type === 'text') {
    if (v === undefined) return '— (skipped)';
    return v ? v : (id === 'newLoss' ? 'Nothing new' : 'Nothing added');
  }
  if (s.type === 'toggles') {
    if (!entry.events) return '— (skipped)';
    const list = EVENT_OPTIONS.filter((o) => entry.events[o.key]).map((o) => o.label);
    let t = list.length ? list.join('; ') : 'None of these';
    if (entry.eventsNote) t += ' — ' + entry.eventsNote;
    return t;
  }
  return '';
}

/* ---------------------------------------------------------------------
   7. REVIEW SCREEN (check answers, change any, then save)
   --------------------------------------------------------------------- */
function renderReview() {
  if (wiz.kind === 'fall') return renderFallReview();
  wiz.backToReview = false;
  wiz.editId = null;
  const e = wiz.entry;
  // Show every answered question, plus all questions of the way this day is being filled in.
  // Nothing that was answered is ever hidden.
  const all = FULL_FLOW.slice();
  all.splice(all.indexOf('glasses') + 1, 0, 'drank'); // older "compared to usual" answer, if any
  const shown = all.filter((id) => wiz.flow.includes(id) || isAnswered(e, id));
  const rows = shown.map((id) => `
    <div class="review-row">
      <div><div class="label">${esc(STEPS[id].short)}</div><div class="value">${esc(answerText(id, e))}</div>
        ${e.comments && e.comments[id] ? `<div class="comment-line">✎ ${esc(e.comments[id])}</div>` : ''}</div>
      <button class="secondary" data-id="${id}" aria-label="Change ${esc(STEPS[id].short)}">Change</button>
    </div>`).join('');

  const switchMode = wiz.mode === 'short'
    ? `<button class="secondary" id="toFull">Answer more questions</button>`
    : '';

  show(`
    <div class="date-banner">About ${esc(dayWord(wiz.date))}: ${esc(fmtLong(wiz.date))}</div>
    <h2>Check your answers</h2>
    <button id="finish">Save and finish</button>
    ${switchMode}
    ${rows}
    <button id="finish2">Save and finish</button>
  `);

  app.querySelectorAll('.review-row button').forEach((btn) => {
    btn.addEventListener('click', () => {
      wiz.editId = btn.dataset.id;
      wiz.backToReview = true;
      renderStep();
    });
  });
  on('toFull', () => {
    // Carry on with the rest of the questions; answers so far are kept
    wiz.mode = 'full';
    wiz.flow = FULL_FLOW;
    const idx = FULL_FLOW.findIndex((id) => getVal(wiz.entry, STEPS[id].key) === undefined);
    wiz.i = idx === -1 ? 0 : idx;
    wiz.detailFrom = wiz.i;
    renderStep();
  });
  const finish = () => {
    wiz.entry.complete = true;
    saveDraft();
    renderSaved();
  };
  on('finish', finish);
  on('finish2', finish);
}

// Return from the extra questions to the short check-in's answers screen
function backToShort() {
  wiz.mode = 'short';
  wiz.flow = SHORT_FLOW;
  wiz.detailFrom = null;
  wiz.backToReview = false;
  renderReview();
}

function renderSaved() {
  const d = wiz.date;
  wiz = null;
  show(`
    <p class="big-check" aria-hidden="true">✓</p>
    <h1 class="center">Saved</h1>
    <p class="center">The check-in for ${esc(fmtLong(d))} is saved on this device.</p>
    <button class="huge" id="home">Back to start</button>
  `);
  on('home', renderHome);
}

/* ---------------------------------------------------------------------
   7b. FALL TRACKER: start, save, review, list
   --------------------------------------------------------------------- */
function newId() {
  return 'f' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

// opts: presetDate, kind, existing (a saved fall to edit), onDone, onCancel, doneLabel
function startFall(opts) {
  const f = opts.existing
    ? JSON.parse(JSON.stringify(opts.existing))
    : { id: newId(), createdAt: new Date().toISOString(), complete: false };
  if (opts.presetDate && !opts.existing) { f.presetDate = true; f.date = opts.presetDate; }
  if (opts.kind !== undefined && !opts.existing) f.kind = opts.kind;
  wiz = {
    kind: 'fall',
    steps: FALL_STEPS,
    entry: f,
    flow: fallFlow(f),
    i: (f.kind !== undefined && !opts.existing) ? 1 : 0, // skip "what happened?" if already known
    exit: opts.onCancel || renderHome,
    onDone: opts.onDone || renderHome,
    doneLabel: opts.doneLabel || 'Back to start',
    detailFrom: null, editId: null, editGroup: false, backToReview: false, busy: false
  };
  if (opts.existing) renderFallReview();
  else renderStep();
}

function saveFallDraft() {
  const f = wiz.entry;
  f.updatedAt = new Date().toISOString();
  const idx = db.falls.findIndex((x) => x.id === f.id);
  if (idx === -1) db.falls.push(f); else db.falls[idx] = f;
  saveData();
}

function renderFallReview() {
  wiz.backToReview = false;
  wiz.editId = null;
  wiz.editGroup = false;
  const f = wiz.entry;
  wiz.flow = fallFlow(f);
  // "When" is one row that covers the day and the time
  const ids = ['kind', 'when'].concat(wiz.flow.filter((id) => !['kind', 'when', 'otherDate', 'period'].includes(id)));
  const rows = ids.map((id) => `
    <div class="review-row">
      <div><div class="label">${esc(FALL_STEPS[id].short)}</div><div class="value">${esc(answerText(id, f, FALL_STEPS))}</div>
        ${f.comments && f.comments[id] ? `<div class="comment-line">✎ ${esc(f.comments[id])}</div>` : ''}</div>
      <button class="secondary" data-id="${id}" aria-label="Change ${esc(FALL_STEPS[id].short)}">Change</button>
    </div>`).join('');

  show(`
    <div class="date-banner">${esc(fallKindWord(f))}</div>
    <h2>Check the details</h2>
    <button id="finish">Save</button>
    ${rows}
    <button id="finish2">Save</button>
    <button class="plain" id="delFall">Delete this record</button>
  `);

  app.querySelectorAll('.review-row button').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.id;
      if (id === 'when') {
        // Re-ask the date/time questions, then come back here
        const start = wiz.flow.includes('when') ? 'when' : 'period';
        wiz.i = wiz.flow.indexOf(start);
        wiz.editGroup = true;
      } else if (id === 'kind') {
        // Fall <-> near fall changes which questions apply: go through the rest again
        wiz.i = 0;
      } else {
        wiz.editId = id;
        wiz.backToReview = true;
      }
      renderStep();
    });
  });
  const finish = () => {
    if (!f.date) { alert('Please set when it happened first (tap “Change” next to When).'); return; }
    f.complete = true;
    saveFallDraft();
    renderFallSaved();
  };
  on('finish', finish);
  on('finish2', finish);
  on('delFall', () => {
    if (!confirm('Delete this ' + fallKindWord(f).toLowerCase() + ' record? This cannot be undone.')) return;
    db.falls = db.falls.filter((x) => x.id !== f.id);
    saveData();
    const done = wiz.exit;
    wiz = null;
    done();
  });
}

function renderFallSaved() {
  const f = wiz.entry;
  const onDone = wiz.onDone;
  const label = wiz.doneLabel;
  show(`
    <p class="big-check" aria-hidden="true">✓</p>
    <h1 class="center">Saved</h1>
    <p class="center">${esc(fallKindWord(f))} on ${esc(fallWhenText(f))} is saved on this device.</p>
    <button class="huge" id="done">${esc(label)}</button>
    <button class="secondary" id="list">See all falls</button>
  `);
  on('done', () => onDone());
  on('list', renderFalls);
}

function renderFalls() {
  wiz = null;
  const list = db.falls.slice().sort(fallOrder).reverse();
  const since = addDays(today(), -30);
  const recent = list.filter((f) => f.date && f.date > since && f.complete);
  const rows = list.map((f) => {
    const bits = [];
    if (f.place !== undefined) bits.push(FALL_STEPS.place.options[f.place].label);
    if (f.hurt !== undefined && f.kind !== 1) bits.push(f.hurt === 0 ? 'not hurt' : FALL_STEPS.hurt.options[f.hurt].label.split(' —')[0].toLowerCase() + ' injury');
    return `<button data-id="${esc(f.id)}"><span><strong>${esc(fallKindWord(f))}</strong> · ${esc(fallWhenText(f))}<br>
      <span class="small">${esc(bits.join(' · '))}</span></span>
      <span class="status ${f.complete ? 'ok' : 'partial'}">${f.complete ? '' : 'Not finished'}</span></button>`;
  }).join('');
  show(`
    <h1>Falls and near falls</h1>
    <button class="plain" id="back">◀ Back to start</button>
    <button id="record">Record a fall or near fall</button>
    <p><strong>Last 30 days:</strong> ${esc(fallCountText(recent))}</p>
    ${list.length ? `<p class="small">Tap one to look at or change it.</p><div class="day-list">${rows}</div>` : '<p>No falls recorded yet.</p>'}
    ${list.length > 4 ? '<button class="plain" id="back2">◀ Back to start</button>' : ''}
  `);
  on('back', renderHome);
  on('back2', renderHome);
  on('record', () => startFall({ onCancel: renderFalls, onDone: renderFalls, doneLabel: 'Back to the falls list' }));
  app.querySelectorAll('.day-list button').forEach((b) => b.addEventListener('click', () => {
    const f = db.falls.find((x) => x.id === b.dataset.id);
    startFall({ existing: f, onCancel: renderFalls, onDone: renderFalls, doneLabel: 'Back to the falls list' });
  }));
}

/* ---------------------------------------------------------------------
   8. FILL IN A DIFFERENT DAY
   --------------------------------------------------------------------- */
function renderHistory() {
  let list = '';
  for (let i = 1; i <= 30; i++) {
    const d = addDays(today(), -i);
    const st = dayStatus(d);
    list += `<button data-d="${d}"><span>${esc(i === 1 ? 'Yesterday' : fmtShort(d))}</span><span class="status ${st.cls}">${esc(st.text)}</span></button>`;
  }
  show(`
    <h1>Fill in a different day</h1>
    <p>Tap a day to fill it in, or to look at or change it.</p>
    <button class="plain" id="back">◀ Back to start</button>
    <div class="day-list">${list}</div>
    <div class="card">
      <label class="field" for="otherDate">Another date (older, or today):</label>
      <input type="date" id="otherDate" max="${today()}">
      <button class="secondary" id="goDate">Open this date</button>
    </div>
    <button class="plain" id="back2">◀ Back to start</button>
  `);
  app.querySelectorAll('.day-list button').forEach((b) => b.addEventListener('click', () => openDay(b.dataset.d, renderHistory)));
  on('back', renderHome);
  on('back2', renderHome);
  on('goDate', () => {
    const v = document.getElementById('otherDate').value;
    if (!v) return alert('Please pick a date first.');
    if (v > today()) return alert('That date is in the future.');
    openDay(v, renderHistory);
  });
}

/* ---------------------------------------------------------------------
   9. SETTINGS, BACKUP AND RESTORE
   --------------------------------------------------------------------- */
function renderSettings() {
  const count = Object.keys(db.checkins).length;
  const last = db.settings.lastBackup;
  show(`
    <h1>Settings and backup</h1>
    <button class="plain" id="back">◀ Back to start</button>

    <h2>Name on the Doctor Summary</h2>
    <p class="small">Optional. Shown only on the printed summary. Saved only on this device. Leave blank to show “Patient”.</p>
    <input type="text" id="sumName" class="text-in" autocomplete="off" value="${esc(db.settings.summaryName || '')}" aria-label="Name to show on the summary">
    <button class="secondary" id="saveName">Save name</button>

    <h2>Text size</h2>
    <button class="choice${db.settings.largeText ? '' : ' selected'}" id="sizeNormal">Large</button>
    <button class="choice${db.settings.largeText ? ' selected' : ''}" id="sizeLarge">Extra large</button>

    <h2>Backup</h2>
    <p>The diary is stored only on this device. If the phone is lost or broken, the diary is lost too — unless you have a backup file.</p>
    <p class="small">Days saved: ${count}. Falls recorded: ${db.falls.length}. Last backup: ${last ? esc(fmtLong(last)) : 'never'}.</p>
    <button id="backupShare">Save a backup (email, Google Drive…)</button>
    <button class="secondary" id="backupDownload">Save a backup to this device's Downloads</button>
    <p class="small">Tip: email the backup file to yourself, or save it to Google Drive, so a copy exists off the phone. The file contains private health information — only send it somewhere you trust.</p>

    <h2>Restore</h2>
    <p>Load a backup file — for example on a new phone. Days already in the diary are kept; the newest version of each day wins.</p>
    <button class="secondary" id="restoreBtn">Restore from a backup file</button>
    <input type="file" id="restoreFile" accept=".json,application/json,text/plain" hidden>
    <button class="plain" id="back2">◀ Back to start</button>
  `);

  on('back', renderHome);
  on('back2', renderHome);
  on('saveName', () => {
    db.settings.summaryName = document.getElementById('sumName').value.trim();
    saveData();
    alert(db.settings.summaryName ? 'Saved. The summary will show this name.' : 'Name removed. The summary will show “Patient”.');
  });
  on('sizeNormal', () => { db.settings.largeText = false; saveData(); applySettings(); renderSettings(); });
  on('sizeLarge', () => { db.settings.largeText = true; saveData(); applySettings(); renderSettings(); });
  on('backupShare', () => backup(true));
  on('backupDownload', () => backup(false));
  on('restoreBtn', () => document.getElementById('restoreFile').click());
  document.getElementById('restoreFile').addEventListener('change', restoreFromFile);
}

function backupFile() {
  const payload = Object.assign({ app: 'daily-care-diary', exportedAt: new Date().toISOString() }, db);
  const json = JSON.stringify(payload, null, 2);
  const name = 'care-diary-backup-' + today() + '.json';
  return new File([json], name, { type: 'application/json' });
}

function markBackedUp() {
  db.settings.lastBackup = today();
  saveData();
  renderSettings();
}

function download(file) {
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = file.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  alert('Backup saved as “' + file.name + '” in your Downloads.');
  markBackedUp();
}

async function backup(preferShare) {
  const file = backupFile();
  if (preferShare) {
    // Some phones only allow sharing certain file types; try a plain-text version too.
    const asText = new File([await file.text()], file.name, { type: 'text/plain' });
    for (const f of [file, asText]) {
      if (navigator.canShare && navigator.canShare({ files: [f] })) {
        try {
          await navigator.share({ files: [f], title: 'Care diary backup' });
          markBackedUp();
        } catch (err) {
          if (err.name !== 'AbortError') download(file);
        }
        return;
      }
    }
    alert('This device can’t share files directly, so the backup will be saved to Downloads instead.');
  }
  download(file);
}

function restoreFromFile(ev) {
  const f = ev.target.files && ev.target.files[0];
  if (!f) return;
  const reader = new FileReader();
  reader.onload = () => {
    let data;
    try { data = JSON.parse(reader.result); } catch (e) { data = null; }
    if (!data || typeof data.checkins !== 'object') {
      alert('Sorry, that file doesn’t look like a Daily Care Diary backup.');
      return;
    }
    const incoming = Object.keys(data.checkins).length;
    if (!confirm(`This backup has ${incoming} day(s). Add them to the diary on this device?`)) return;

    let added = 0, updated = 0;
    for (const [date, e] of Object.entries(data.checkins)) {
      const mine = db.checkins[date];
      if (!mine) { db.checkins[date] = e; added++; }
      else if ((e.updatedAt || '') > (mine.updatedAt || '')) { db.checkins[date] = e; updated++; }
    }
    for (const fall of (data.falls || [])) {
      const idx = db.falls.findIndex((x) => x.id === fall.id);
      if (idx === -1) db.falls.push(fall);
      else if ((fall.updatedAt || '') > (db.falls[idx].updatedAt || '')) db.falls[idx] = fall;
    }

    saveData();
    alert(`Done. ${added} day(s) added, ${updated} day(s) updated.`);
    renderSettings();
  };
  reader.readAsText(f);
}

/* ---------------------------------------------------------------------
   10. START THE APP
   --------------------------------------------------------------------- */
// Lets the app work without internet once it has been opened once.
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}

renderHome();
