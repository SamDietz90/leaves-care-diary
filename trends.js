/* =====================================================================
   Daily Care Diary — TRENDS (Step 3)
   Charts and plain-English notes about change over time.
   Uses helpers from app.js (dates, esc, show, on, STEPS, FALL_STEPS...).
   Everything is calculated on this device; nothing is sent anywhere.
   The notes only describe what was recorded. They are not medical advice.
   ===================================================================== */
'use strict';

const RANGES = [
  { id: '1m', label: '1 month',  days: 35,  win: 14, baseWord: 'in the 2 weeks before' },
  { id: '3m', label: '3 months', days: 91,  win: 30, baseWord: '3 months ago' },
  { id: '6m', label: '6 months', days: 182, win: 30, baseWord: '6 months ago' }
];
const ADL_TASKS = [
  ['bathing', 'bathing'], ['dressing', 'dressing'], ['toilet', 'using the toilet'],
  ['eating', 'feeding themselves'], ['walking', 'walking'], ['transfers', 'getting in or out of bed or a chair']
];
const CHART_BLUE = '#257de0';   // categorical slot 1
const CHART_ORANGE = '#f47230'; // categorical slot 2 (validated pair, with legend + table)

let trendState = { range: '3m', example: false };

/* ---------- Which data to use: the real diary, or made-up example data ---------- */
let exampleCache = null;
function trendData() {
  if (!trendState.example) return { checkins: db.checkins, falls: db.falls.filter((f) => f.complete && f.date) };
  if (!exampleCache) exampleCache = makeExampleData();
  return exampleCache;
}

/* ---------- Small helpers ---------- */
function daysAgo(n) { return addDays(yesterday(), -n); } // daysAgo(0) = yesterday
function inWindow(date, from, to) { return date >= from && date <= to; }
function entriesBetween(data, from, to) {
  return Object.values(data.checkins).filter((e) => inWindow(e.date, from, to));
}
function share(entries, test) {
  // share of recorded days where test(entry) is true; only days where it could be judged
  let yes = 0, n = 0;
  for (const e of entries) {
    const r = test(e);
    if (r === undefined) continue;
    n++; if (r) yes++;
  }
  return n ? { p: yes / n, yes, n } : null;
}
function average(entries, fn) {
  let sum = 0, n = 0;
  for (const e of entries) { const v = fn(e); if (v === undefined || v === null) continue; sum += v; n++; }
  return n ? { v: sum / n, n } : null;
}
const amountPct = (v) => (v === undefined ? undefined : (4 - v) * 25); // All=100% … None=0%
// Glasses a day: middle of each answer (8 or more, 6-7, 4-5, 2-3, 1 or none)
const GLASS_MID = [8, 6.5, 4.5, 2.5, 0.5];
const glassesOf = (e) => (e.glasses === undefined ? undefined : GLASS_MID[e.glasses]);
const glassText = (g) => { const r = Math.round(g * 2) / 2; return r + (r === 1 ? ' glass' : ' glasses'); };
function adlHelpCount(e) {
  if (!e.adl) return undefined;
  const vals = ADL_TASKS.map(([k]) => e.adl[k]).filter((v) => v !== undefined);
  if (!vals.length) return undefined;
  return vals.filter((v) => v >= 1).length * (6 / vals.length); // scaled to 6 tasks if some skipped
}
function freqWord(p) {
  if (p === 0) return 'never';
  if (p < 0.15) return 'rarely';
  if (p < 0.4) return 'on some days';
  if (p < 0.6) return 'on about half the days';
  if (p < 0.85) return 'on most days';
  return 'nearly every day';
}
function amountWord(pct) {
  if (pct >= 88) return 'all';
  if (pct >= 63) return 'most';
  if (pct >= 38) return 'about half';
  if (pct >= 13) return 'a little';
  return 'almost none';
}
function plural(n, one, many) { return n + ' ' + (n === 1 ? one : many); }
function shortDate(s) { return parseYmd(s).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }); }

/* Weeks for the chosen range, oldest first. Each week ends on a day ending at "yesterday". */
function weekBuckets(range) {
  const n = Math.round(range.days / 7);
  const weeks = [];
  for (let i = n - 1; i >= 0; i--) {
    const to = daysAgo(i * 7), from = daysAgo(i * 7 + 6);
    weeks.push({ from, to, label: shortDate(from) });
  }
  return weeks;
}

/* Days with an ER visit or a hospital stay (from check-ins and from fall records), one per day */
function visitDays(data, from, to) {
  const map = {};
  const add = (date, what, why) => {
    if (!inWindow(date, from, to)) return;
    const m = map[date] || (map[date] = { date, er: false, hospital: false, doctor: false, why: [] });
    m[what] = true;
    if (why && !m.why.includes(why)) m.why.push(why);
  };
  for (const e of Object.values(data.checkins)) {
    if (!e.events) continue;
    if (e.events.er) add(e.date, 'er', e.eventsNote);
    if (e.events.hospital) add(e.date, 'hospital', e.eventsNote);
    if (e.events.doctor) add(e.date, 'doctor', null);
  }
  for (const f of data.falls) {
    if (f.care === 3) add(f.date, 'er', 'after a fall');
    if (f.care === 4) add(f.date, 'hospital', 'after a fall');
    if (f.care === 1) add(f.date, 'doctor', null);
  }
  return Object.values(map).sort((a, b) => (a.date < b.date ? -1 : 1));
}

/* ---------------------------------------------------------------------
   PLAIN-ENGLISH NOTES ("What changed")
   Compare the most recent window with the earliest window in the range.
   --------------------------------------------------------------------- */
function trendNotes(data, range) {
  const W = range.win;
  const recentFrom = daysAgo(W - 1), recentTo = daysAgo(0);
  const baseFrom = daysAgo(range.days - 1), baseTo = daysAgo(range.days - W);
  const recent = entriesBetween(data, recentFrom, recentTo);
  const base = entriesBetween(data, baseFrom, baseTo);
  const recentWord = W === 30 ? 'in the last 30 days' : 'in the last 2 weeks';
  const MIN = 5; // need at least this many recorded days in each window
  const notes = [];

  const compareShare = (test, sentence, group) => {
    const a = share(recent, test), b = share(base, test);
    if (!a || !b || a.n < MIN || b.n < MIN) return;
    const diff = a.p - b.p;
    if (Math.abs(diff) < 0.2 || freqWord(a.p) === freqWord(b.p)) return;
    const note = { size: Math.abs(diff), text: sentence(freqWord(a.p), freqWord(b.p)), group };
    // Only one note per everyday task: keep the bigger change
    const same = group ? notes.findIndex((n) => n.group === group) : -1;
    if (same === -1) notes.push(note);
    else if (note.size > notes[same].size) notes[same] = note;
  };

  for (const [k, words] of ADL_TASKS) {
    compareShare((e) => (e.adl && e.adl[k] !== undefined ? e.adl[k] >= 1 : undefined),
      (now, then) => `Needed help with ${words} ${now} ${recentWord}, compared to ${then} ${range.baseWord}.`, 'adl-' + k);
    compareShare((e) => (e.adl && e.adl[k] !== undefined ? e.adl[k] >= 2 : undefined),
      (now, then) => `Needed a lot of help with ${words} (or couldn't do it) ${now} ${recentWord}, compared to ${then} ${range.baseWord}.`, 'adl-' + k);
  }

  const compareAmount = (key, verb) => {
    const a = average(recent, (e) => amountPct(e[key])), b = average(base, (e) => amountPct(e[key]));
    if (!a || !b || a.n < MIN || b.n < MIN) return;
    if (amountWord(a.v) === amountWord(b.v)) return;
    notes.push({ key: true, size: Math.abs(a.v - b.v) / 100, text: `${verb} ${amountWord(a.v)} of the food served, on average, ${recentWord}, compared to ${amountWord(b.v)} ${range.baseWord}.` });
  };
  compareAmount('ate', 'Ate');
  {
    const a = average(recent, glassesOf), b = average(base, glassesOf);
    if (a && b && a.n >= MIN && b.n >= MIN && Math.abs(a.v - b.v) >= 1) {
      notes.push({ key: true, size: Math.min(1, Math.abs(a.v - b.v) / 6),
        text: `Drank about ${glassText(a.v)} a day on average ${recentWord}, compared to about ${glassText(b.v)} ${range.baseWord}.` });
    }
  }

  compareShare((e) => (e.inBed === undefined ? undefined : e.inBed >= 3),
    (now, then) => `Spent most of the day in bed or a chair ${now} ${recentWord}, compared to ${then} ${range.baseWord}.`);
  compareShare((e) => (e.energy === undefined ? undefined : e.energy >= 2),
    (now, then) => `Energy was very low ${now} ${recentWord}, compared to ${then} ${range.baseWord}.`);
  compareShare((e) => (e.breath === undefined ? undefined : e.breath >= 2),
    (now, then) => `Moderate or severe shortness of breath ${now} ${recentWord}, compared to ${then} ${range.baseWord}.`);
  compareShare((e) => (e.pain === undefined ? undefined : e.pain >= 2),
    (now, then) => `Moderate or severe pain ${now} ${recentWord}, compared to ${then} ${range.baseWord}.`);
  compareShare((e) => (e.confusion === undefined ? undefined : e.confusion >= 2),
    (now, then) => `Quite a lot of confusion or memory trouble ${now} ${recentWord}, compared to ${then} ${range.baseWord}.`);
  compareShare((e) => (e.sleep === undefined ? undefined : e.sleep >= 2),
    (now, then) => `Slept poorly ${now} ${recentWord}, compared to ${then} ${range.baseWord}.`);
  compareShare((e) => (e.caregiverDay === undefined ? undefined : e.caregiverDay >= 1),
    (now, then) => `The caregiver's day was hard or very hard ${now} ${recentWord}, compared to ${then} ${range.baseWord}.`);

  // Falls: recent count vs. the monthly rate earlier in the range (only if the diary covers it)
  const firstDate = [...Object.keys(data.checkins), ...data.falls.map((f) => f.date)].sort()[0];
  const earlierFrom = firstDate && firstDate > baseFrom ? firstDate : baseFrom;
  const earlierDays = Math.round((parseYmd(recentFrom) - parseYmd(earlierFrom)) / 86400000);
  const countFalls = (kind, from, to) => data.falls.filter((f) => (kind === 1 ? f.kind === 1 : f.kind !== 1) && inWindow(f.date, from, to)).length;
  for (const [kind, one, many] of [[0, 'fall', 'falls'], [1, 'near fall', 'near falls']]) {
    const now = countFalls(kind, recentFrom, recentTo);
    if (earlierDays >= 28) {
      const before = countFalls(kind, earlierFrom, daysAgo(W));
      const rate = (before / earlierDays) * W;
      if (now === 0 && before === 0) continue;
      if (Math.abs(now - rate) < 1) continue;
      const per = W === 30 ? 'per month' : 'per 2 weeks';
      const rateText = rate < 0.5 ? 'fewer than 1' : 'about ' + Math.round(rate);
      notes.push({ key: true, size: Math.min(1, Math.abs(now - rate) / 4), text: `${plural(now, one, many)} ${recentWord}, compared to ${rateText} ${per} before that.` });
    } else if (now > 0) {
      notes.push({ key: true, size: 0.3, text: `${plural(now, one, many)} ${recentWord}.` });
    }
  }

  // Weight: first and last weigh-in in the range
  const weights = Object.values(data.checkins)
    .filter((e) => typeof e.weight === 'number' && inWindow(e.date, baseFrom, recentTo))
    .sort((a, b) => (a.date < b.date ? -1 : 1));
  if (weights.length >= 2) {
    const a = weights[0], b = weights[weights.length - 1];
    const d = Math.round((b.weight - a.weight) * 10) / 10;
    if (Math.abs(d) >= 2) {
      const pct = Math.round(Math.abs(d) / a.weight * 1000) / 10;
      notes.push({ key: true, size: Math.min(1, Math.abs(d) / 10),
        text: `Weight went from ${a.weight} lbs (${shortDate(a.date)}) to ${b.weight} lbs (${shortDate(b.date)}): ${d < 0 ? 'down' : 'up'} ${Math.abs(d)} lbs (${pct}%).` });
    }
  }

  // ER visits and hospital stays
  const v = visitDays(data, baseFrom, recentTo);
  const er = v.filter((x) => x.er), hosp = v.filter((x) => x.hospital);
  if (er.length || hosp.length) {
    const parts = [];
    if (er.length) parts.push(plural(er.length, 'ER visit', 'ER visits') + ' (' + er.map((x) => shortDate(x.date)).join(', ') + ')');
    if (hosp.length) parts.push(plural(hosp.length, 'hospital stay', 'hospital stays') + ' (' + hosp.map((x) => shortDate(x.date)).join(', ') + ')');
    notes.push({ key: true, size: 0.5, text: `In the last ${range.id === '1m' ? 'month' : range.label}: ${parts.join(' and ')}.` });
  }

  // Falls, weight, eating, drinking and ER/hospital first; then the biggest changes
  notes.sort((a, b) => (b.key ? 1 : 0) - (a.key ? 1 : 0) || b.size - a.size);
  return { notes, enough: recent.length >= MIN && base.length >= MIN, recentN: recent.length, baseN: base.length };
}

/* ---------------------------------------------------------------------
   CHARTS (plain SVG, drawn here; no outside services)
   --------------------------------------------------------------------- */
const CW = 360, CH = 170, ML = 36, MR = 6, MT = 10, MB = 24;

function niceMax(v, unitMax) {
  if (unitMax) return unitMax;
  if (v <= 2) return 2;
  if (v <= 4) return 4;
  if (v <= 6) return 6;
  if (v <= 10) return 10;
  return Math.ceil(v / 5) * 5;
}

// One rounded-top bar (4px corners on the data end only)
function barPath(x, y, w, h) {
  if (h <= 0) return '';
  const r = Math.min(4, w / 2, h);
  return `M${x},${y + h} V${y + r} Q${x},${y} ${x + r},${y} H${x + w - r} Q${x + w},${y} ${x + w},${y + r} V${y + h} Z`;
}

function axisLayer(max, ticks, fmt, n, labels) {
  const plotW = CW - ML - MR, plotH = CH - MT - MB;
  let g = '';
  for (const t of ticks) {
    const y = MT + plotH - (t / max) * plotH;
    g += `<line x1="${ML}" x2="${CW - MR}" y1="${y}" y2="${y}" stroke="#e3e3e3" stroke-width="1"/>`;
    g += `<text x="${ML - 5}" y="${y + 4}" text-anchor="end" class="ax">${esc(fmt(t))}</text>`;
  }
  const step = Math.ceil(n / 5);
  labels.forEach((lab, i) => {
    if (i % step !== 0) return;
    const x = ML + (i + 0.5) * (plotW / n);
    g += `<text x="${x}" y="${CH - 6}" text-anchor="middle" class="ax">${esc(lab)}</text>`;
  });
  return g;
}

/* series: [{ name, color, values: [number|null per week] }]  (stacked if more than one) */
function barChart(id, weeks, series, opts) {
  const plotW = CW - ML - MR, plotH = CH - MT - MB;
  const n = weeks.length;
  const totals = weeks.map((_, i) => series.reduce((s, ser) => s + (ser.values[i] || 0), 0));
  const max = niceMax(Math.max(0, ...totals), opts.max);
  const ticks = opts.ticks || [0, max / 2, max];
  const slot = plotW / n, bw = Math.max(3, slot - 2); // 2px gap between bars
  let bars = '', hits = '';
  weeks.forEach((w, i) => {
    const x = ML + i * slot + 1;
    let base = MT + plotH;
    const noData = series.every((ser) => ser.values[i] === null);
    if (noData) {
      bars += `<line x1="${x + 2}" x2="${x + bw - 2}" y1="${base - 1}" y2="${base - 1}" stroke="#bbb" stroke-width="2" stroke-dasharray="2 2"/>`;
    }
    const segs = series.map((ser) => ({ ser, v: ser.values[i] || 0 })).filter((s) => s.v > 0);
    segs.forEach((s, j) => {
      const h = (s.v / max) * plotH;
      const top = j === segs.length - 1;
      const gap = j > 0 ? 2 : 0; // 2px surface gap between stacked pieces
      const y = base - h;
      bars += top
        ? `<path d="${barPath(x, y, bw, Math.max(0, h - gap))}" fill="${s.ser.color}"/>`
        : `<rect x="${x}" y="${y}" width="${bw}" height="${Math.max(0, h - gap)}" fill="${s.ser.color}"/>`;
      base = y;
    });
    // Big invisible tap target for the whole week column
    hits += `<rect class="hit" x="${ML + i * slot}" y="${MT}" width="${slot}" height="${plotH}" fill="transparent"
      tabindex="0" data-tip="${esc(opts.tip(i))}"></rect>`;
  });
  return chartFrame(id, axisLayer(max, ticks, opts.fmt || ((t) => String(t)), n, weeks.map((w) => w.label)) + bars + hits, opts);
}

function weightChart(id, points, range) {
  const plotW = CW - ML - MR, plotH = CH - MT - MB;
  const from = parseYmd(daysAgo(range.days - 1)), to = parseYmd(daysAgo(0));
  const span = (to - from) || 1;
  const ws = points.map((p) => p.weight);
  let lo = Math.floor(Math.min(...ws) - 2), hi = Math.ceil(Math.max(...ws) + 2);
  if (hi - lo < 6) { const mid = (hi + lo) / 2; lo = Math.floor(mid - 3); hi = Math.ceil(mid + 3); }
  const xOf = (d) => ML + ((parseYmd(d) - from) / span) * plotW;
  const yOf = (w) => MT + plotH - ((w - lo) / (hi - lo)) * plotH;
  let g = '';
  const ticks = [lo, Math.round((lo + hi) / 2), hi];
  for (const t of ticks) {
    const y = yOf(t);
    g += `<line x1="${ML}" x2="${CW - MR}" y1="${y}" y2="${y}" stroke="#e3e3e3"/><text x="${ML - 5}" y="${y + 4}" text-anchor="end" class="ax">${t}</text>`;
  }
  const weeks = weekBuckets(range), step = Math.ceil(weeks.length / 5);
  weeks.forEach((w, i) => {
    const x = xOf(w.from) + plotW / weeks.length / 2;
    if (i % step === 0 && x < CW - 24) g += `<text x="${x}" y="${CH - 6}" text-anchor="middle" class="ax">${esc(w.label)}</text>`;
  });
  g += `<polyline fill="none" stroke="${CHART_BLUE}" stroke-width="2" stroke-linejoin="round" points="${points.map((p) => xOf(p.date) + ',' + yOf(p.weight)).join(' ')}"/>`;
  for (const p of points) {
    g += `<circle cx="${xOf(p.date)}" cy="${yOf(p.weight)}" r="4" fill="${CHART_BLUE}" stroke="#fff" stroke-width="2"/>`;
    g += `<circle class="hit" cx="${xOf(p.date)}" cy="${yOf(p.weight)}" r="12" fill="transparent" tabindex="0" data-tip="${esc(fmtBanner(p.date) + ': ' + p.weight + ' lbs')}"/>`;
  }
  return chartFrame(id, g, { title: 'Weight (lbs)' });
}

function chartFrame(id, inner, opts) {
  return `<svg id="${id}" class="chart" viewBox="0 0 ${CW} ${CH}" role="img" aria-label="${esc(opts.title || '')}">${inner}</svg>
    <p class="tip" id="${id}-tip">Tap a bar or dot to see its numbers.</p>`;
}

function numbersTable(head, rows) {
  return `<details class="numbers"><summary>Show the numbers</summary>
    <table><thead><tr>${head.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead>
    <tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></details>`;
}

/* ---------------------------------------------------------------------
   THE TRENDS SCREEN
   --------------------------------------------------------------------- */
function renderTrends() {
  wiz = null;
  const range = RANGES.find((r) => r.id === trendState.range);
  const data = trendData();
  const weeks = weekBuckets(range);
  const perWeek = weeks.map((w) => entriesBetween(data, w.from, w.to));
  const pct = (x) => Math.round(x) + '%';
  const sections = [];

  // --- What changed
  const t = trendNotes(data, range);
  let notesHtml;
  if (!t.enough) {
    notesHtml = `<p>Not enough check-ins yet to compare. Comparisons need at least 5 check-ins in the most recent ${range.win === 30 ? '30 days' : '2 weeks'}
      and 5 near the start of the ${range.id === '1m' ? 'month' : range.label} (${t.recentN} and ${t.baseN} so far). The charts below still show what has been recorded.</p>`;
    if (t.notes.length) notesHtml += '<ul>' + t.notes.map((n) => `<li>${esc(n.text)}</li>`).join('') + '</ul>';
  } else if (!t.notes.length) {
    notesHtml = '<p>No large changes found in this period.</p>';
  } else {
    notesHtml = '<ul>' + t.notes.map((n) => `<li>${esc(n.text)}</li>`).join('') + '</ul>';
  }

  // --- Daily independence tasks (activities of daily living, "ADLs")
  const adl = perWeek.map((es) => average(es, adlHelpCount));
  sections.push(`<h2>Daily independence tasks (ADLs)</h2>
    <p class="help">How many of the 6 basic self-care tasks — bathing, dressing, using the toilet, feeding themselves, walking, and getting in or out of bed or a chair — they needed help with on a typical day. 0 = fully independent, 6 = needed help with all of them.</p>
    ${barChart('cAdl', weeks, [{ name: 'Tasks needing help', color: CHART_BLUE, values: adl.map((a) => (a ? a.v : null)) }],
      { max: 6, ticks: [0, 2, 4, 6], title: 'Everyday tasks needing help',
        tip: (i) => adl[i] ? `Week of ${weeks[i].label}: help with ${adl[i].v.toFixed(1)} of 6 tasks on average (${plural(adl[i].n, 'day', 'days')} recorded)` : `Week of ${weeks[i].label}: no check-ins` })}
    ${numbersTable(['Week of', 'Tasks needing help (avg)', 'Days recorded'], weeks.map((w, i) => [w.label, adl[i] ? adl[i].v.toFixed(1) : '—', adl[i] ? adl[i].n : 0]))}
    ${adlTaskTable(data, range)}`);

  // --- Eating
  {
    const a = perWeek.map((es) => average(es, (e) => amountPct(e.ate)));
    sections.push(`<h2>Eating</h2><p class="help">How much of the food served they ate, averaged over each week. 100% = all of it, 50% = about half, 0% = none.</p>
      ${barChart('cAte', weeks, [{ name: 'Eating', color: CHART_BLUE, values: a.map((x) => (x ? x.v : null)) }],
        { max: 100, ticks: [0, 50, 100], fmt: pct, title: 'Eating',
          tip: (i) => a[i] ? `Week of ${weeks[i].label}: ate ${pct(a[i].v)} on average — “${amountWord(a[i].v)}” (${plural(a[i].n, 'day', 'days')} recorded)` : `Week of ${weeks[i].label}: no answers` })}
      ${numbersTable(['Week of', 'Average eaten', 'Days recorded'], weeks.map((w, i) => [w.label, a[i] ? pct(a[i].v) : '—', a[i] ? a[i].n : 0]))}`);
  }

  // --- Drinking, in glasses a day
  {
    const g = perWeek.map((es) => average(es, glassesOf));
    sections.push(`<h2>Drinking</h2><p class="help">About how many glasses they drank a day, averaged over each week. Water, juice, tea, coffee, milk and soup all count; one glass is about a cup (8 oz).</p>
      ${barChart('cDrank', weeks, [{ name: 'Glasses a day', color: CHART_BLUE, values: g.map((x) => (x ? x.v : null)) }],
        { max: 8, ticks: [0, 4, 8], title: 'Glasses a day',
          tip: (i) => g[i] ? `Week of ${weeks[i].label}: about ${glassText(g[i].v)} a day (${plural(g[i].n, 'day', 'days')} recorded)` : `Week of ${weeks[i].label}: no answers` })}
      ${numbersTable(['Week of', 'Glasses a day (avg)', 'Days recorded'], weeks.map((w, i) => [w.label, g[i] ? (Math.round(g[i].v * 10) / 10) : '—', g[i] ? g[i].n : 0]))}`);
  }

  // --- Weight
  const wpts = Object.values(data.checkins)
    .filter((e) => typeof e.weight === 'number' && inWindow(e.date, daysAgo(range.days - 1), daysAgo(0)))
    .sort((a, b) => (a.date < b.date ? -1 : 1));
  sections.push(`<h2>Weight</h2>${wpts.length >= 2
    ? weightChart('cWeight', wpts, range) + numbersTable(['Date', 'Weight (lbs)'], wpts.map((p) => [fmtBanner(p.date), p.weight]))
    : `<p class="help">${wpts.length ? 'Only one weigh-in so far. The chart appears after two.' : 'No weigh-ins recorded in this period.'}</p>`}`);

  // --- Time in bed or chair
  const bed = perWeek.map((es) => share(es, (e) => (e.inBed === undefined ? undefined : e.inBed >= 3)));
  sections.push(`<h2>Time in bed or a chair</h2>
    <p class="help">Share of recorded days when they spent most or all of the day in bed or resting in a chair.</p>
    ${barChart('cBed', weeks, [{ name: 'Days mostly in bed', color: CHART_BLUE, values: bed.map((b) => (b ? b.p * 100 : null)) }],
      { max: 100, ticks: [0, 50, 100], fmt: pct, title: 'Days mostly in bed or a chair',
        tip: (i) => bed[i] ? `Week of ${weeks[i].label}: ${bed[i].yes} of ${plural(bed[i].n, 'recorded day', 'recorded days')}` : `Week of ${weeks[i].label}: no answers` })}
    ${numbersTable(['Week of', 'Days mostly in bed', 'Days recorded'], weeks.map((w, i) => [w.label, bed[i] ? bed[i].yes : '—', bed[i] ? bed[i].n : 0]))}`);

  // --- Falls (stacked: falls + near falls)
  const fc = weeks.map((w) => data.falls.filter((f) => f.kind !== 1 && inWindow(f.date, w.from, w.to)).length);
  const nc = weeks.map((w) => data.falls.filter((f) => f.kind === 1 && inWindow(f.date, w.from, w.to)).length);
  const totalF = fc.reduce((a, b) => a + b, 0), totalN = nc.reduce((a, b) => a + b, 0);
  sections.push(`<h2>Falls and near falls</h2>
    <p class="help">Number recorded each week. In the last ${range.id === '1m' ? 'month' : range.label}: ${plural(totalF, 'fall', 'falls')}, ${plural(totalN, 'near fall', 'near falls')}.</p>
    <div class="legend"><span><i style="background:${CHART_BLUE}"></i>Falls</span><span><i style="background:${CHART_ORANGE}"></i>Near falls</span></div>
    ${barChart('cFalls', weeks, [{ name: 'Falls', color: CHART_BLUE, values: fc }, { name: 'Near falls', color: CHART_ORANGE, values: nc }],
      { title: 'Falls and near falls per week',
        tip: (i) => `Week of ${weeks[i].label}: ${plural(fc[i], 'fall', 'falls')}, ${plural(nc[i], 'near fall', 'near falls')}` })}
    ${numbersTable(['Week of', 'Falls', 'Near falls'], weeks.map((w, i) => [w.label, fc[i], nc[i]]))}`);

  // --- ER visits and hospital stays: rare events, so a list rather than a chart
  const visits = visitDays(data, daysAgo(range.days - 1), daysAgo(0));
  const erN = visits.filter((v) => v.er).length, hN = visits.filter((v) => v.hospital).length, dN = visits.filter((v) => v.doctor).length;
  sections.push(`<h2>Doctor, ER and hospital</h2>
    <div class="stats">
      <div><strong>${erN}</strong><span>ER visits</span></div>
      <div><strong>${hN}</strong><span>Hospital stays</span></div>
      <div><strong>${dN}</strong><span>Doctor or nurse</span></div>
    </div>
    ${visits.filter((v) => v.er || v.hospital).length
      ? '<ul class="visit-list">' + visits.filter((v) => v.er || v.hospital).reverse().map((v) =>
          `<li><strong>${esc(fmtBanner(v.date))}</strong> — ${[v.er ? 'ER visit' : '', v.hospital ? 'hospital stay' : ''].filter(Boolean).join(' and ')}${v.why.length ? ' (' + esc(v.why.join('; ')) + ')' : ''}</li>`).join('') + '</ul>'
      : '<p class="help">No ER visits or hospital stays recorded in this period.</p>'}`);

  // --- Caregiver
  const cg = perWeek.map((es) => share(es, (e) => (e.caregiverDay === undefined ? undefined : e.caregiverDay >= 1)));
  sections.push(`<h2>The caregiver's days</h2>
    <p class="help">Share of recorded days the caregiver called hard or very hard.</p>
    ${barChart('cCare', weeks, [{ name: 'Hard days', color: CHART_BLUE, values: cg.map((c) => (c ? c.p * 100 : null)) }],
      { max: 100, ticks: [0, 50, 100], fmt: pct, title: "Caregiver's hard days",
        tip: (i) => cg[i] ? `Week of ${weeks[i].label}: ${cg[i].yes} of ${plural(cg[i].n, 'recorded day', 'recorded days')} hard or very hard` : `Week of ${weeks[i].label}: no answers` })}
    ${numbersTable(['Week of', 'Hard days', 'Days recorded'], weeks.map((w, i) => [w.label, cg[i] ? cg[i].yes : '—', cg[i] ? cg[i].n : 0]))}`);

  show(`
    <h1>Trends</h1>
    <button class="plain" id="back">◀ Back to start</button>
    ${trendState.example
      ? '<div class="example-banner">EXAMPLE DATA — made up to show how the charts look. Not real.<button class="secondary" id="exToggle">Hide example data</button></div>'
      : '<button class="secondary comment-btn" id="exToggle">Show example data</button>'}
    <div class="seg" role="group" aria-label="Time span">
      ${RANGES.map((r) => `<button class="${r.id === range.id ? 'on' : ''}" data-r="${r.id}" aria-pressed="${r.id === range.id}">${r.label}</button>`).join('')}
    </div>
    <div class="card notes">
      <h2>What changed</h2>
      ${notesHtml}
      <p class="small">These notes only describe what was recorded in this diary. They are not medical advice. The care team decides what it means.</p>
    </div>
    ${sections.join('')}
    <p class="small">“Show example data” fills the charts with made-up data, only to see how they look. It is never saved and never mixed with the real diary.</p>
    <button class="plain" id="back2">◀ Back to start</button>
  `);

  on('back', renderHome);
  on('back2', renderHome);
  on('exToggle', () => { trendState.example = !trendState.example; renderTrends(); });
  app.querySelectorAll('.seg button').forEach((b) => b.addEventListener('click', () => { trendState.range = b.dataset.r; renderTrends(); }));
  // Tap / hover / keyboard on a bar or dot shows its numbers under the chart
  app.querySelectorAll('svg.chart').forEach((svg) => {
    const tip = document.getElementById(svg.id + '-tip');
    svg.querySelectorAll('.hit').forEach((h) => {
      const showTip = () => {
        svg.querySelectorAll('.hit.active').forEach((x) => x.classList.remove('active'));
        h.classList.add('active');
        tip.textContent = h.getAttribute('data-tip');
      };
      h.addEventListener('click', showTip);
      h.addEventListener('mouseenter', showTip);
      h.addEventListener('focus', showTip);
    });
  });
}

/* Per-task table: how often help was needed, recent vs. start of range */
function adlTaskTable(data, range) {
  const W = range.win;
  const recent = entriesBetween(data, daysAgo(W - 1), daysAgo(0));
  const base = entriesBetween(data, daysAgo(range.days - 1), daysAgo(range.days - W));
  const cell = (es, k) => {
    const s = share(es, (e) => (e.adl && e.adl[k] !== undefined ? e.adl[k] >= 1 : undefined));
    return s ? plural(s.yes, 'day', 'days') : '—';
  };
  const recentHead = W === 30 ? 'Last 30 days' : 'Last 2 weeks';
  const baseHead = range.id === '1m' ? '2 weeks before' : 'Start of the ' + range.label;
  // First row: how many days in each period have a check-in at all
  const rows = [['Days with a check-in', `${base.length} of ${W}`, `${recent.length} of ${W}`]]
    .concat(ADL_TASKS.map(([k, words]) => ['Needed help with ' + words, cell(base, k), cell(recent, k)]));
  return numbersTable(['', baseHead, recentHead], rows)
    .replace('Show the numbers', 'Show each task');
}

/* ---------------------------------------------------------------------
   EXAMPLE DATA — made up, slowly getting worse over 6 months.
   Same every time (seeded), never saved.
   --------------------------------------------------------------------- */
function makeExampleData() {
  let seed = 12345;
  const rnd = () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const pick = (level) => Math.max(0, Math.min(3, Math.round(level + (rnd() - 0.5) * 1.2)));
  const checkins = {}, falls = [];
  const N = 182;
  let weight = 158;
  for (let i = N - 1; i >= 0; i--) {
    const date = daysAgo(i);
    const t = 1 - i / N; // 0 = six months ago, 1 = now
    if (rnd() < 0.1) continue; // some missed days
    const e = { date, complete: true, adl: {} };
    const startLevels = { bathing: 0.3, dressing: -0.3, toilet: -0.6, eating: -0.8, walking: 0.0, transfers: -0.3 };
    for (const [k] of ADL_TASKS) e.adl[k] = pick(startLevels[k] + t * t * 2.2); // slow at first, faster later
    e.overall = rnd() < 0.15 + t * 0.15 ? 2 : rnd() < 0.15 ? 0 : 1;
    e.energy = pick(0.6 + t * 1.6);
    e.inBed = Math.max(0, Math.min(4, Math.round(0.8 + t * 2.6 + (rnd() - 0.5) * 1.4)));
    e.ate = Math.max(0, Math.min(4, Math.round(0.6 + t * 2.0 + (rnd() - 0.5) * 1.2)));
    e.glasses = Math.max(0, Math.min(4, Math.round(0.8 + t * 2.0 + (rnd() - 0.5) * 1.2)));
    e.breath = pick(0.6 + t * 1.4); e.pain = pick(0.8 + t * 0.9); e.sleep = pick(0.8 + t * 0.8);
    e.confusion = pick(0.1 + t * 1.3);
    e.caregiverDay = Math.max(0, Math.min(2, Math.round(0.2 + t * 1.3 + (rnd() - 0.5))));
    weight -= 0.07 + rnd() * 0.04;
    if (rnd() < 0.3) e.weight = Math.round((weight + (rnd() - 0.5) * 1.2) * 10) / 10;
    e.events = {};
    if (rnd() < 0.02) e.events.doctor = true;
    checkins[date] = e;
    if (rnd() < 0.008 + t * 0.10) falls.push({ id: 'ex' + i, kind: 0, date, period: Math.floor(rnd() * 4), place: Math.floor(rnd() * 6), activity: Math.floor(rnd() * 6), hurt: rnd() < 0.7 ? 0 : 1, getUp: rnd() < 0.5 ? 1 : 0, care: 0, complete: true });
    if (rnd() < 0.02 + t * 0.08) falls.push({ id: 'exn' + i, kind: 1, date, period: Math.floor(rnd() * 4), place: Math.floor(rnd() * 6), activity: Math.floor(rnd() * 6), complete: true });
  }
  // A few bigger events
  const er1 = daysAgo(40), er2 = daysAgo(9), hosp = daysAgo(8);
  if (checkins[er1]) { checkins[er1].events = { er: true }; checkins[er1].eventsNote = 'Trouble breathing'; }
  falls.push({ id: 'exer', kind: 0, date: er2, period: 3, place: 1, activity: 3, hurt: 2, getUp: 2, care: 3, complete: true });
  if (checkins[hosp]) { checkins[hosp].events = { hospital: true }; checkins[hosp].eventsNote = 'Kept overnight for observation'; }
  const inf = daysAgo(55), med = daysAgo(53);
  if (checkins[inf]) checkins[inf].events = { infection: true, doctor: true };
  if (checkins[med]) { checkins[med].events = { newMed: true }; checkins[med].eventsNote = 'New water pill'; }
  const losses = [[70, 'Could not get into the bathtub'], [33, 'Could not manage the stairs to the bedroom'], [12, 'Could not hold a cup with one hand']];
  for (const [n, text] of losses) if (checkins[daysAgo(n)]) checkins[daysAgo(n)].newLoss = text;
  return { checkins, falls };
}
