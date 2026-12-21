/* =====================================================================
   Daily Care Diary — DOCTOR SUMMARY (Step 4)
   A printable page (or PDF) covering the last month and last 3 months.
   Uses the same calculations as Trends (trends.js), so numbers match.
   It records and summarizes. It never gives medical advice.
   ===================================================================== */
'use strict';

const PCT = (p) => Math.round(p * 100) + '%';

/* First week from which a measure stayed at "most days" (50%+) every week after.
   Returns a short date label, "before <date>", or null. */
function onsetWeek(data, test) {
  const weeks = weekBuckets(RANGES[1]);
  const shares = weeks.map((w) => share(entriesBetween(data, w.from, w.to), test));
  const withData = shares.map((s, i) => (s && s.n >= 3 ? i : -1)).filter((i) => i >= 0);
  if (withData.length < 2) return null;
  const last = withData[withData.length - 1];
  if (shares[last].p < 0.5) return null;
  let start = last;
  for (let k = withData.length - 1; k >= 0; k--) {
    if (shares[withData[k]].p >= 0.5) start = withData[k]; else break;
  }
  if (start === withData[0]) return { label: 'before ' + weeks[start].label, date: weeks[start].from, before: true };
  return { label: weeks[start].label, date: weeks[start].from, before: false };
}

function summaryHtml(data) {
  const r3 = RANGES[1], r1 = RANGES[0];
  const from3 = daysAgo(r3.days - 1), to = daysAgo(0);
  const from30 = daysAgo(29);
  const name = trendState.example ? 'Example patient' : (db.settings.summaryName || 'Patient');
  const all3 = entriesBetween(data, from3, to);
  const last30 = entriesBetween(data, from30, to);
  const base30 = entriesBetween(data, from3, daysAgo(r3.days - 30));
  const t3 = trendNotes(data, r3);
  const t1 = trendNotes(data, r1);
  const recentOnly = t1.notes.filter((n) => !n.key && !t3.notes.some((m) => m.text === n.text));

  // ---- Daily independence tasks (ADLs)
  const helpTest = (k) => (e) => (e.adl && e.adl[k] !== undefined ? e.adl[k] >= 1 : undefined);
  const lotTest = (k) => (e) => (e.adl && e.adl[k] !== undefined ? e.adl[k] >= 2 : undefined);
  const dayCount = (es, test) => { const s = share(es, test); return s ? plural(s.yes, 'day', 'days') : '—'; };
  const adlRows = ADL_TASKS.map(([k, words]) => {
    const on = onsetWeek(data, helpTest(k));
    return `<tr><td>${esc(words.charAt(0).toUpperCase() + words.slice(1))}</td>
      <td>${dayCount(base30, helpTest(k))}</td><td>${dayCount(last30, helpTest(k))}</td>
      <td>${dayCount(last30, lotTest(k))}</td><td>${on ? esc(on.label) : '—'}</td></tr>`;
  }).join('');

  // ---- Other measures, start of period vs last 30 days
  const avgText = (es, fn, fmt) => { const a = average(es, fn); return a ? fmt(a.v) : '—'; };
  const shareText = (es, test) => { const s = share(es, test); return s ? `${PCT(s.p)} of days` : '—'; };
  const measures = [
    ['Energy very low or exhausted', (es) => shareText(es, (e) => (e.energy === undefined ? undefined : e.energy >= 2))],
    ['Shortness of breath, moderate or severe', (es) => shareText(es, (e) => (e.breath === undefined ? undefined : e.breath >= 2))],
    ['Pain, moderate or severe', (es) => shareText(es, (e) => (e.pain === undefined ? undefined : e.pain >= 2))],
    ['Confusion or memory trouble, quite a lot or severe', (es) => shareText(es, (e) => (e.confusion === undefined ? undefined : e.confusion >= 2))],
    ['Slept poorly or barely slept', (es) => shareText(es, (e) => (e.sleep === undefined ? undefined : e.sleep >= 2))],
    ['Bladder or bowel accidents', (es) => shareText(es, (e) => (e.accidents === undefined ? undefined : e.accidents >= 1))],
    ['Trouble swallowing (some or a lot)', (es) => shareText(es, (e) => (e.swallowing === undefined ? undefined : e.swallowing >= 1))],
    ["Caregiver's day hard or very hard", (es) => shareText(es, (e) => (e.caregiverDay === undefined ? undefined : e.caregiverDay >= 1))]
  ];
  const measureRows = measures.map(([label, fn]) => {
    const a = fn(base30), b = fn(last30);
    if (a === '—' && b === '—') return '';
    return `<tr><td>${esc(label)}</td><td>${esc(a)}</td><td>${esc(b)}</td></tr>`;
  }).join('');

  // ---- At a glance: start of the period (first 30 days) vs the last 30 days
  const baseTo = daysAgo(r3.days - 30);
  const fallsIn = (a, b) => data.falls.filter((f) => f.kind !== 1 && inWindow(f.date, a, b)).length;
  const nearIn = (a, b) => data.falls.filter((f) => f.kind === 1 && inWindow(f.date, a, b)).length;
  const visitsIn = (a, b) => { const v = visitDays(data, a, b); return `${v.filter((x) => x.er).length} / ${v.filter((x) => x.hospital).length}`; };
  const wIn = (a, b) => { const w = Object.values(data.checkins).filter((e) => typeof e.weight === 'number' && inWindow(e.date, a, b)).sort((x, y) => (x.date < y.date ? -1 : 1)); return w.length ? `${(a === from30 ? w[w.length - 1] : w[0]).weight} lbs` : '—'; };
  const glance = [
    ['Everyday tasks needing help, typical day (of 6)', avgText(base30, adlHelpCount, (v) => v.toFixed(1)), avgText(last30, adlHelpCount, (v) => v.toFixed(1))],
    ['Falls / near falls', `${fallsIn(from3, baseTo)} / ${nearIn(from3, baseTo)}`, `${fallsIn(from30, to)} / ${nearIn(from30, to)}`],
    ['Weight (first / latest weigh-in)', wIn(from3, baseTo), wIn(from30, to)],
    ['Food eaten (of what was served)', avgText(base30, (e) => amountPct(e.ate), (v) => `${Math.round(v)}% (${amountWord(v)})`), avgText(last30, (e) => amountPct(e.ate), (v) => `${Math.round(v)}% (${amountWord(v)})`)],
    ['Drinks (glasses a day)', avgText(base30, glassesOf, (v) => 'about ' + glassText(v)), avgText(last30, glassesOf, (v) => 'about ' + glassText(v))],
    ['Most of the day in bed or a chair', shareText(base30, (e) => (e.inBed === undefined ? undefined : e.inBed >= 3)), shareText(last30, (e) => (e.inBed === undefined ? undefined : e.inBed >= 3))],
    ['ER visits / hospital stays', visitsIn(from3, baseTo), visitsIn(from30, to)]
  ];
  const glanceRows = glance.map(([l, a, b]) => `<tr><td>${esc(l)}</td><td>${esc(a)}</td><td>${esc(b)}</td></tr>`).join('');

  // ---- Weight
  const weights = Object.values(data.checkins).filter((e) => typeof e.weight === 'number' && inWindow(e.date, from3, to))
    .sort((a, b) => (a.date < b.date ? -1 : 1));
  let weightHtml = '<p>No weigh-ins recorded in the last 3 months.</p>';
  if (weights.length >= 2) {
    const a = weights[0], b = weights[weights.length - 1];
    const d = Math.round((b.weight - a.weight) * 10) / 10;
    const m = weights.filter((w) => w.date >= from30);
    let month = '';
    if (m.length >= 2) {
      const md = Math.round((m[m.length - 1].weight - m[0].weight) * 10) / 10;
      month = `<li>Last month: ${m[0].weight} lbs (${shortDate(m[0].date)}) to ${m[m.length - 1].weight} lbs (${shortDate(m[m.length - 1].date)}), ${md <= 0 ? 'down' : 'up'} ${Math.abs(md)} lbs.</li>`;
    }
    weightHtml = `<ul><li>Last 3 months: ${a.weight} lbs (${shortDate(a.date)}) to ${b.weight} lbs (${shortDate(b.date)}), ${d <= 0 ? 'down' : 'up'} ${Math.abs(d)} lbs (${Math.round(Math.abs(d) / a.weight * 1000) / 10}%). ${plural(weights.length, 'weigh-in', 'weigh-ins')}.</li>${month}</ul>`;
  } else if (weights.length === 1) {
    weightHtml = `<p>One weigh-in: ${weights[0].weight} lbs on ${shortDate(weights[0].date)}.</p>`;
  }

  // ---- Falls
  const falls3 = data.falls.filter((f) => inWindow(f.date, from3, to)).sort(fallOrder);
  const fallsN = (from) => falls3.filter((f) => f.kind !== 1 && f.date >= from).length;
  const nearN = (from) => falls3.filter((f) => f.kind === 1 && f.date >= from).length;
  const opt = (step, v) => (v === undefined ? '—' : FALL_STEPS[step].options[v].label.split(' —')[0]);
  const fallRows = falls3.slice().reverse().map((f) => `<tr>
      <td>${esc(fallWhenText(f))}</td><td>${f.kind === 1 ? 'Near fall' : 'Fall'}</td>
      <td>${esc(opt('place', f.place))}</td><td>${esc(opt('activity', f.activity))}</td>
      <td>${f.kind === 1 ? '—' : esc(opt('hurt', f.hurt))}</td><td>${f.kind === 1 ? '—' : esc(opt('getUp', f.getUp))}</td>
      <td>${f.kind === 1 ? '—' : esc(opt('care', f.care))}</td></tr>`).join('');

  // ---- Medical events (check-ins + falls that needed care)
  const events = [];
  for (const e of all3) {
    if (!e.events) continue;
    const list = EVENT_OPTIONS.filter((o) => e.events[o.key]).map((o) => o.label);
    if (list.length) events.push({ date: e.date, text: list.join('; ') + (e.eventsNote ? ' — ' + e.eventsNote : '') });
  }
  for (const f of falls3) {
    if (f.care >= 1) events.push({ date: f.date, text: `${opt('care', f.care)} (after a fall)` });
  }
  events.sort((a, b) => (a.date < b.date ? 1 : -1));

  // ---- New things they couldn't do
  const losses = all3.filter((e) => e.newLoss).sort((a, b) => (a.date < b.date ? 1 : -1));

  // ---- Timeline of the biggest changes (oldest first)
  const tl = [];
  for (const [k, words] of ADL_TASKS) {
    const on = onsetWeek(data, helpTest(k));
    if (on && !on.before) tl.push({ date: on.date, week: on.label, text: `Began needing help with ${words} on most days.` });
    const lot = onsetWeek(data, lotTest(k));
    if (lot && !lot.before) tl.push({ date: lot.date, week: lot.label, text: `Began needing a lot of help with ${words} (or couldn't do it) on most days.` });
  }
  const bedOn = onsetWeek(data, (e) => (e.inBed === undefined ? undefined : e.inBed >= 3));
  if (bedOn && !bedOn.before) tl.push({ date: bedOn.date, week: bedOn.label, text: 'Began spending most of the day in bed or a chair on most days.' });
  for (const e of all3) {
    if (!e.events) continue;
    if (e.events.er) tl.push({ date: e.date, text: 'ER visit' + (e.eventsNote ? ' — ' + e.eventsNote : '') + '.' });
    if (e.events.hospital) tl.push({ date: e.date, text: 'Hospital stay' + (e.eventsNote ? ' — ' + e.eventsNote : '') + '.' });
    const extra = (e.eventsNote && !e.events.er && !e.events.hospital) ? ' — ' + e.eventsNote : '';
    if (e.events.infection) tl.push({ date: e.date, text: 'Infection or antibiotics started' + extra + '.' });
    if (e.events.newMed) tl.push({ date: e.date, text: 'New medicine or dose change' + extra + '.' });
  }
  for (const f of falls3) {
    if (f.kind !== 1 && (f.hurt >= 2 || f.care >= 2 || f.getUp === 2)) {
      const bits = [];
      if (f.hurt >= 2) bits.push(opt('hurt', f.hurt).toLowerCase() + ' injury');
      if (f.getUp === 2) bits.push("couldn't get up");
      if (f.care >= 2) bits.push(opt('care', f.care).toLowerCase().replace('(er)', '(ER)'));
      tl.push({ date: f.date, text: `Fall: ${bits.join(', ')}.` });
    }
  }
  for (const e of losses) tl.push({ date: e.date, text: `Something new they couldn't do: “${e.newLoss}”` });
  tl.sort((a, b) => (a.date < b.date ? -1 : 1));

  const li = (arr) => arr.length ? '<ul>' + arr.map((n) => `<li>${esc(n.text)}</li>`).join('') + '</ul>' : '';
  const dated = (arr) => arr.length ? '<ul>' + arr.map((n) => `<li><strong>${n.week ? 'Week of ' + esc(n.week) : esc(fmtBanner(n.date))}</strong> — ${esc(n.text)}</li>`).join('') + '</ul>' : '';

  return `
  <article class="summary">
    ${trendState.example ? '<div class="example-banner">EXAMPLE DATA — made up to show how the summary looks. Not real.</div>' : ''}
    <header>
      <h1>Caregiver observations: summary</h1>
      <p><strong>${esc(name)}</strong></p>
      <p>Period: ${esc(fmtBanner(from3))} to ${esc(fmtBanner(to))} (last 3 months), with the last 30 days in detail.<br>
      Prepared ${esc(fmtLong(today()))} from a daily diary kept by the family caregiver.<br>
      Days with a check-in: ${last30.length} of the last 30; ${all3.length} of the last ${r3.days}.</p>
    </header>

    <section>
      <h2>At a glance</h2>
      <table class="glance"><thead><tr><th></th><th>Start of period (first 30 days)</th><th>Last 30 days</th></tr></thead><tbody>${glanceRows}</tbody></table>
    </section>

    <section>
      <h2>Main changes</h2>
      <p class="sub">Last 30 days compared to 3 months ago.</p>
      ${t3.enough ? (li(t3.notes) || '<p>No large changes recorded.</p>') : `<p>Not enough check-ins to compare yet (${t3.recentN} in the last 30 days, ${t3.baseN} in the first 30 days of the period).</p>${li(t3.notes.filter((n) => n.key))}`}
      ${recentOnly.length ? `<p class="sub">Also in the last 2 weeks, compared to the 2 weeks before:</p>${li(recentOnly)}` : ''}
    </section>

    <section>
      <h2>Timeline of the biggest changes</h2>
      ${dated(tl) || '<p>Nothing major recorded in the last 3 months.</p>'}
    </section>

    <section>
      <h2>Daily independence tasks (ADLs)</h2>
      <p class="sub">Days they needed any help from someone, out of the days with a check-in (${base30.length} at the start of the period, ${last30.length} in the last 30 days).</p>
      <table><thead><tr><th>Task</th><th>Start of period (30 days)</th><th>Last 30 days</th><th>Last 30 days: a lot of help or couldn't</th><th>Help on most days since</th></tr></thead>
      <tbody>${adlRows}</tbody></table>
    </section>

    <section>
      <h2>Falls</h2>
      <p>Last 30 days: ${plural(fallsN(from30), 'fall', 'falls')}, ${plural(nearN(from30), 'near fall', 'near falls')}.
      Last 3 months: ${plural(fallsN(from3), 'fall', 'falls')}, ${plural(nearN(from3), 'near fall', 'near falls')}.</p>
      ${falls3.length ? `<table class="small-table"><thead><tr><th>When</th><th>Type</th><th>Where</th><th>Doing</th><th>Injury</th><th>Getting up</th><th>Care</th></tr></thead><tbody>${fallRows}</tbody></table>` : ''}
    </section>

    <section>
      <h2>Weight</h2>
      ${weightHtml}
    </section>

    <section>
      <h2>Symptoms and the caregiver's days</h2>
      <table><thead><tr><th></th><th>Start of period (30 days)</th><th>Last 30 days</th></tr></thead><tbody>${measureRows || '<tr><td colspan="3">Not recorded.</td></tr>'}</tbody></table>
    </section>

    <section>
      <h2>Doctor visits, ER, hospital, infections, medicines</h2>
      ${dated(events) || '<p>None recorded in the last 3 months.</p>'}
    </section>

    ${losses.length ? `<section><h2>New things they couldn't do</h2><p class="sub">In the caregiver's words.</p>${dated(losses.map((e) => ({ date: e.date, text: e.newLoss })))}</section>` : ''}

    <footer>
      <p><strong>About this summary:</strong> it records what the family caregiver observed and wrote down each day. It does not give medical advice
      or say whether anyone qualifies for hospice, palliative care or any other program — the care team decides.
      "Most days" means 50% or more of the days with a check-in.</p>
    </footer>
  </article>`;
}

function renderSummary() {
  wiz = null;
  const data = trendData();
  show(`
    <div class="no-print">
      <h1>Doctor Summary</h1>
      <button class="plain" id="back">◀ Back to start</button>
      <button id="print">Print or save as PDF</button>
      <p class="small">In the print window, choose “Save as PDF” to keep a copy or send it, or pick a printer.</p>
      <button class="secondary comment-btn" id="exToggle">${trendState.example ? 'Hide example data' : 'Show example data'}</button>
      ${db.settings.summaryName || trendState.example ? '' : '<p class="small">Tip: add a name to show on the summary in Settings.</p>'}
    </div>
    ${summaryHtml(data)}
    <div class="no-print">
      <button id="print2">Print or save as PDF</button>
      <button class="plain" id="back2">◀ Back to start</button>
    </div>
  `);
  on('back', renderHome);
  on('back2', renderHome);
  on('print', () => window.print());
  on('print2', () => window.print());
  on('exToggle', () => { trendState.example = !trendState.example; renderSummary(); });
}
