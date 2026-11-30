/* Pratique – UI. Depends on engine.js (window.Pratique). */
(function () {
  'use strict';
  const P = window.Pratique;
  if (!P) throw new Error('engine.js failed to load');

  const $ = function (id) { return document.getElementById(id); };
  const params = new URLSearchParams(location.search);
  const TEST = params.get('test') === '1';
  const BUILD_ID = '20261130-r12';
  const UPDATE_GUARD_KEY = 'pratique.update.to';

  let state = P.emptyState();
  let todayOverride = (TEST && params.get('today')) ? params.get('today') : null;
  let today = todayOverride || P.todayISO();
  let view = 'home';
  let session = null;
  let current = null; // { card, mode, judged, auto }
  let lastView = 'home';
  let recovered = false;
  let continueArmed = false;
  let continueTimer = null;
  let pendingPointers = 0;
  let enterLocked = false;
  const CONTINUE_ARM_MS = 400;
  const audio = { unlocked: false, voice: null, hasFrenchVoice: null };

  /* ---------------- persistence ---------------- */

  function backupRaw(raw) {
    if (!raw) return;
    try { localStorage.setItem(P.STORAGE_RAW_BACKUP_KEY, raw); } catch (e) { /* ignore */ }
  }

  function backupCurrentState() {
    try {
      const raw = localStorage.getItem(P.STORAGE_KEY);
      if (raw) localStorage.setItem(P.STORAGE_BACKUP_KEY, P.wrapBackup(raw));
    } catch (e) { /* ignore */ }
  }

  function loadStoredBackup() {
    let raw;
    try { raw = localStorage.getItem(P.STORAGE_BACKUP_KEY); } catch (e) { return null; }
    const result = P.readBackup(raw);
    if (!result.ok) {
      if (result.reason === 'expired') {
        try { localStorage.removeItem(P.STORAGE_BACKUP_KEY); } catch (e) { /* ignore */ }
      }
      return null;
    }
    return result;
  }

  function clearStoredBackup() {
    try { localStorage.removeItem(P.STORAGE_BACKUP_KEY); } catch (e) { /* ignore */ }
  }

  function loadState() {
    recovered = false;
    let raw = null;
    try {
      raw = localStorage.getItem(P.STORAGE_KEY);
    } catch (e) {
      recovered = true;
      return P.emptyState();
    }
    if (!raw) return P.emptyState();
    try {
      const parsed = P.parseProgress(JSON.parse(raw));
      if (parsed.ok) return parsed.state;
      backupRaw(raw);
      recovered = true;
      const loose = JSON.parse(raw);
      return P.sanitizeState(loose.state || loose);
    } catch (e) {
      backupRaw(raw);
      recovered = true;
      return P.emptyState();
    }
  }

  function save() {
    try {
      localStorage.setItem(P.STORAGE_KEY, JSON.stringify({
        version: P.VERSION,
        exportedAt: new Date().toISOString(),
        state: state
      }));
    } catch (e) { /* quota / private mode */ }
  }

  function liveToday() {
    return todayOverride || P.todayISO();
  }

  function syncToday(opts) {
    opts = opts || {};
    const next = liveToday();
    if (next === today) return false;
    today = next;
    if (opts.keepSession) return true;
    if (state.session && !state.session.finished) {
      state.session = null;
      session = null;
      current = null;
      save();
    }
    if (view === 'review' || view === 'done' || view === 'verb' || view === 'home') {
      if (view === 'verb') { renderVerb(); }
      else goHome();
    } else {
      try { renderHome(); } catch (e) { /* keep current view */ }
    }
    return true;
  }

  function describeState(s) {
    const sum = P.summariseState(s);
    let text = sum.cards + ' card' + (sum.cards === 1 ? '' : 's') + ', streak ' + sum.streak;
    if (sum.practiceWeeks) text += ', scores for ' + sum.practiceWeeks + ' week' + (sum.practiceWeeks === 1 ? '' : 's');
    return text;
  }

  function formatDateTime(ms) {
    if (!ms) return null;
    const d = new Date(ms);
    try {
      return new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Europe/London',
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23'
      }).format(d);
    } catch (e) {
      return d.toLocaleString('en-GB');
    }
  }

  function hideToast() {
    const el = $('toast');
    if (el) el.hidden = true;
    clearTimeout(toast._t);
  }

  function askConfirm(message, yesLabel) {
    return new Promise(function (resolve) {
      hideToast();
      $('confirm-text').textContent = message;
      $('confirm-yes').textContent = yesLabel || 'Replace';
      $('confirm-sheet').hidden = false;
      function done(ok) {
        $('confirm-sheet').hidden = true;
        $('confirm-yes').removeEventListener('click', onYes);
        $('confirm-no').removeEventListener('click', onNo);
        resolve(ok);
      }
      function onYes() { done(true); }
      function onNo() { done(false); }
      $('confirm-yes').addEventListener('click', onYes);
      $('confirm-no').addEventListener('click', onNo);
    });
  }

  /* ---------------- audio (iOS-safe) ---------------- */

  function refreshVoice() {
    if (!window.speechSynthesis) {
      audio.hasFrenchVoice = false;
      audio.voice = null;
      return;
    }
    const voices = speechSynthesis.getVoices() || [];
    audio.voice = voices.find(function (v) { return v.lang === 'fr-FR'; })
      || voices.find(function (v) { return /^fr([-_]|$)/i.test(v.lang); })
      || null;
    // An empty voice list counts as no voice for mode picking (re-checked on voiceschanged).
    audio.hasFrenchVoice = voices.length ? !!audio.voice : false;
  }

  function hasFrenchVoice() {
    refreshVoice();
    return audio.hasFrenchVoice === true;
  }

  function unlockAudio() {
    if (audio.unlocked || !window.speechSynthesis) return;
    audio.unlocked = true;
    refreshVoice();
    try {
      const u = new SpeechSynthesisUtterance(' ');
      u.lang = 'fr-FR';
      u.volume = 0;
      if (audio.voice) u.voice = audio.voice;
      speechSynthesis.speak(u);
    } catch (e) { /* ignore */ }
  }

  function playText(text) {
    if (!text) return;
    if (!window.speechSynthesis || hasFrenchVoice() === false) {
      toast('No French voice on this device.');
      return;
    }
    unlockAudio();
    try { speechSynthesis.cancel(); } catch (e) { /* iOS can be picky; still try speak */ }
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'fr-FR';
    u.rate = 0.95;
    if (audio.voice) u.voice = audio.voice;
    speechSynthesis.speak(u);
  }

  function playCard(card) {
    if (!card) return;
    if (card.audio_url) {
      unlockAudio();
      const a = new Audio(card.audio_url);
      a.play().catch(function () { playText(card.audioText || card.fr); });
      return;
    }
    playText(card.audioText || card.fr);
  }

  if (window.speechSynthesis) {
    refreshVoice();
    speechSynthesis.addEventListener('voiceschanged', refreshVoice);
  }

  /* ---------------- helpers ---------------- */

  const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];
  const DAYS = ['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'];

  function formatDate(iso) {
    const parts = iso.split('-').map(Number);
    const d = new Date(parts[0], parts[1] - 1, parts[2]);
    const dow = DAYS[(P.weekdayMon1(iso) - 1)];
    return dow + ' ' + d.getDate() + ' ' + MONTHS[d.getMonth()];
  }

  function toast(msg) {
    const el = $('toast');
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { el.hidden = true; }, 2800);
  }

  function extrasFor(card) {
    const extras = (card.expectedAlts || []).slice();
    if (card.type === 'vocab-fr-en' && card.expected && card.expected.indexOf(',') !== -1) {
      extras.push(card.expected.split(',')[0].trim());
    }
    return extras;
  }

  function modeLabel(mode) {
    return {
      type: 'Type the answer',
      dictation: 'Listen and type',
      speak: 'Say it, then compare',
      gap: 'Fill the gap',
      conjugation: 'Conjugate the verb',
      sentence: 'Type the French',
      translate: 'Type the English'
    }[mode] || mode;
  }

  function cardCount() {
    return Object.keys(state.cards).length;
  }

  /* ---------------- lessons fetch ---------------- */

  async function fetchJson(url) {
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) throw new Error('Could not fetch ' + url + ' (' + res.status + ')');
    return res.json();
  }

  const CATALOG_KEY = 'pratique.catalog.v1';
  let catalog = { weeks: [] };

  function loadCatalog() {
    try {
      const raw = localStorage.getItem(CATALOG_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') catalog = parsed;
      }
    } catch (e) { /* ignore */ }
    enrichCatalog();
  }

  function enrichCatalog() {
    const byId = {};
    ((catalog && catalog.weeks) || []).forEach(function (entry) {
      if (!entry) return;
      const id = entry.week_id || entry.weekId;
      if (!id) return;
      byId[id] = Object.assign({}, byId[id] || {}, entry, { week_id: id });
    });
    Object.keys((state.content && state.content.weeks) || {}).forEach(function (id) {
      const w = state.content.weeks[id];
      if (!w || w._sample || /^sample/i.test(id)) return;
      byId[id] = Object.assign({}, byId[id] || { week_id: id }, {
        week_id: id,
        infinitive: (w.verb && w.verb.infinitive) || (byId[id] && byId[id].infinitive) || ''
      });
    });
    catalog = {
      weeks: Object.keys(byId).sort().reverse().map(function (id) { return byId[id]; })
    };
  }

  function saveCatalog() {
    enrichCatalog();
    try { localStorage.setItem(CATALOG_KEY, JSON.stringify(catalog)); } catch (e) { /* ignore */ }
  }

  function rememberCatalog(index) {
    catalog = {
      weeks: ((index && index.weeks) || []).map(function (entry) {
        return {
          week_id: entry.week_id || entry.weekId,
          file: entry.file,
          infinitive: entry.infinitive || ''
        };
      }).filter(function (w) { return w.week_id; })
    };
    saveCatalog();
  }

  async function checkForNewLessons() {
    const index = await fetchJson('content/index.json');
    rememberCatalog(index);
    const fresh = P.weeksNotYetImported(state, index);
    const imported = [];
    const failed = [];
    for (let i = 0; i < fresh.length; i++) {
      const entry = fresh[i];
      try {
        const week = await fetchJson('content/' + entry.file);
        const inspected = P.inspectWeek(week);
        if (!inspected.ok) throw new Error(inspected.error || 'Invalid week');
        P.mergeWeek(state, week);
        imported.push((inspected.week && inspected.week.week_id) || week.week_id || entry.week_id);
      } catch (e) {
        console.error('Could not load week ' + (entry.week_id || entry.file) + ':', e);
        failed.push(entry);
      }
    }
    if (imported.length) save();
    saveCatalog();
    if (failed.length) {
      const names = failed.map(function (e) {
        const label = P.weekNumberLabel(e.week_id || e.file || '');
        return label.replace(/^Week /i, 'week ');
      });
      const msg = failed.length === 1
        ? "Couldn't load " + names[0]
        : "Couldn't load " + failed.length + ' weeks (' + names.join(', ') + ')';
      toast(msg);
    }
    return { imported: imported, listed: (index.weeks || []).length, failed: failed };
  }

  async function loadSample() {
    let week;
    try {
      week = await fetchJson('sample-week.json');
    } catch (e) {
      throw new Error('Could not load the sample week. Try pasting it from Settings.');
    }
    P.mergeWeek(state, week);
    save();
    return week;
  }

  /* ---------------- views ---------------- */

  const VIEWS = ['home', 'verb', 'archive', 'archive-week', 'review', 'done', 'settings', 'recovery'];

  const HISTORY_VIEWS = {
    verb: true,
    archive: true,
    'archive-week': true,
    settings: true,
    review: true,
    done: true
  };
  let archiveWeekId = null;

  function historyStateFor(name) {
    return { view: name || 'home', weekId: name === 'archive-week' ? (archiveWeekId || null) : null };
  }

  function pathFor(name, weekId) {
    const hash = (function () {
      if (name === 'verb') return '#verb';
      if (name === 'archive') return '#archive';
      if (name === 'archive-week') {
        const id = weekId || archiveWeekId;
        return id ? '#archive/' + encodeURIComponent(id) : '#archive';
      }
      if (name === 'settings') return '#settings';
      if (name === 'review') return '#review';
      if (name === 'done') return '#done';
      return '';
    })();
    return location.pathname + location.search + hash;
  }

  function parseRoute() {
    if (history.state && history.state.view) return history.state;
    const raw = String(location.hash || '').replace(/^#\/?/, '');
    if (!raw) return { view: 'home', weekId: null };
    if (raw === 'verb' || raw === 'archive' || raw === 'settings' || raw === 'review' || raw === 'done') {
      return { view: raw, weekId: null };
    }
    const m = /^archive\/(.+)$/.exec(raw);
    if (m) {
      try { return { view: 'archive-week', weekId: decodeURIComponent(m[1]) }; }
      catch (e) { return { view: 'archive', weekId: null }; }
    }
    return { view: 'home', weekId: null };
  }

  function show(name, opts) {
    opts = opts || {};
    const prev = view;
    view = name;
    VIEWS.forEach(function (v) {
      const el = $('view-' + v);
      if (el) el.hidden = v !== name;
    });
    $('btn-back').hidden = name === 'home';
    $('btn-settings').hidden = name === 'settings' || name === 'review';
    if (name === 'recovery') $('btn-settings').hidden = false;
    $('subtitle').textContent = 'French practice';
    window.scrollTo(0, 0);
    if (opts.fromPop) return;
    try {
      const rec = historyStateFor(name);
      const url = pathFor(name, rec.weekId);
      if (name === 'home') {
        history.replaceState(rec, '', url);
      } else if (HISTORY_VIEWS[name]) {
        const replace = !!(opts.replace || name === 'done' || prev === name);
        if (replace) history.replaceState(rec, '', url);
        else history.pushState(rec, '', url);
      }
    } catch (e) { /* ignore */ }
  }

  function goHome(opts) {
    opts = opts || {};
    renderHome();
    show('home', { fromPop: true });
    if (!opts.fromPop) {
      try { history.replaceState({ view: 'home', weekId: null }, '', pathFor('home')); } catch (e) { /* ignore */ }
    }
  }

  function leaveReviewIfNeeded() {
    if (view === 'review' && session && !session.practice) {
      state.session = session;
      save();
    }
  }

  function resumeReviewSession() {
    if (session && !session.finished && session.queue && session.queue.length) return true;
    if (state.session && !state.session.finished && state.session.today === today && state.session.queue && state.session.queue.length) {
      session = state.session;
      return true;
    }
    return false;
  }

  function applyHistoryState(rec) {
    leaveReviewIfNeeded();
    const name = (rec && rec.view) || 'home';
    if (name === 'archive-week') {
      archiveWeekId = rec.weekId || archiveWeekId;
      renderArchiveWeek(archiveWeekId);
      show('archive-week', { fromPop: true });
    } else if (name === 'archive') {
      renderArchive();
      show('archive', { fromPop: true });
    } else if (name === 'verb') {
      renderVerb();
      show('verb', { fromPop: true });
    } else if (name === 'settings') {
      renderSettings();
      show('settings', { fromPop: true });
    } else if (name === 'review') {
      if (resumeReviewSession()) {
        showCard();
        show('review', { fromPop: true });
      } else {
        goHome({ fromPop: true });
      }
    } else if (name === 'done') {
      if (session) {
        renderDone();
        show('done', { fromPop: true });
      } else {
        goHome({ fromPop: true });
      }
    } else {
      goHome({ fromPop: true });
    }
  }

  window.addEventListener('popstate', function (e) {
    applyHistoryState(e.state || parseRoute());
  });

  function weekHasLessons() {
    return !!(state.content && state.content.weeks && Object.keys(state.content.weeks).length);
  }

  function formatBreakdownLine(weekId) {
    const parts = P.formatDayBreakdown(state, weekId).map(function (d) {
      if (!d.started) return d.label + ' —';
      return d.label + ' ' + d.correct + '/' + (d.completed ? 10 : d.asked);
    });
    return parts.join(' · ');
  }

  function fillBreakdown(el, weekId) {
    if (!el) return;
    if (!weekId) { el.textContent = ''; return; }
    el.innerHTML = P.formatDayBreakdown(state, weekId).map(function (d) {
      let score = '—';
      if (d.unfinished) score = d.correct + '/' + d.asked + ' unfinished';
      else if (d.started) score = d.correct + '/' + (d.completed ? 10 : d.asked);
      return '<span>' + escapeHtml(d.label + ' ' + score) + '</span>';
    }).join('');
  }

  function renderHome() {
    syncToday();
    $('home-date').textContent = formatDate(today);
    const verb = P.verbOfTheWeek(state, today);
    const hasThisWeek = P.currentWeekHasVerb(state, today);
    if (hasThisWeek && verb) {
      $('home-verb').innerHTML = 'This week: <em>' + escapeHtml(verb.infinitive) + '</em> · ' + escapeHtml(verb.tenseLabel);
    } else if (weekHasLessons() || verb) {
      $('home-verb').textContent = 'No new verb this week yet. You can revise earlier weeks in the Verb archive.';
    } else {
      $('home-verb').textContent = 'Lessons will appear here once they are imported.';
    }

    const weekId = P.isoWeekId(today);
    const todayRec = P.dayScore(state, today);
    const weekRec = P.weekScore(state, weekId);
    const inDaily = state.session && !state.session.finished && state.session.kind === 'daily' && state.session.today === today;
    const inReview = state.session && !state.session.finished && state.session.kind === 'week-review' && state.session.today === today;

    if ($('today-score')) {
      if (todayRec && (todayRec.completed || todayRec.asked)) {
        $('today-score').textContent = todayRec.correct + '/' + (todayRec.completed ? 10 : todayRec.asked);
        $('today-score-sub').textContent = todayRec.completed ? 'done' : 'unfinished · ' + todayRec.asked + ' of 10';
      } else if (inDaily) {
        $('today-score').textContent = (state.session.correct || 0) + '/' + (state.session.asked || 0);
        $('today-score-sub').textContent = 'in progress';
      } else {
        $('today-score').textContent = '–/10';
        $('today-score-sub').textContent = 'not started';
      }
    }
    if ($('week-score')) {
      $('week-score').textContent = weekRec.hasData ? (weekRec.correct + '/' + weekRec.asked) : '–/–';
      let sub = weekRec.hasData
        ? 'running total'
        : (weekRec.unfinished ? 'no finished days yet' : 'starts today');
      if (weekRec.review && (weekRec.review.asked || (weekRec.review.latest && weekRec.review.latest.asked))) {
        const reviewText = P.formatReviewScore(weekRec.review);
        if (reviewText) sub += ' · review ' + reviewText;
      }
      $('week-score-sub').textContent = sub;
    }
    if ($('week-breakdown')) {
      if (!hasThisWeek) $('week-breakdown').textContent = '';
      else fillBreakdown($('week-breakdown'), weekId);
    }

    const empty = !weekHasLessons();
    $('empty-panel').hidden = !empty;

    const alreadyDone = !!(todayRec && todayRec.completed);
    $('btn-start').disabled = empty || !hasThisWeek || (alreadyDone && !inDaily);
    if (inDaily) $('btn-start').textContent = 'Continue';
    else if (alreadyDone) $('btn-start').textContent = 'Done for today';
    else $('btn-start').textContent = 'Start';

    if ($('btn-week-review')) {
      const pending = P.listPendingReviews(state, today);
      const reviewOpen = pending.length > 0 || inReview;
      $('btn-week-review').hidden = !reviewOpen;
      $('btn-week-review').disabled = !reviewOpen;
      if (inReview) {
        const weekLabel = P.weekNumberLabel((state.session && state.session.week_id) || (pending[0] && pending[0].week_id) || '');
        $('btn-week-review').textContent = weekLabel ? ('Continue ' + weekLabel + ' review') : 'Continue week review';
      } else if (pending[0]) {
        $('btn-week-review').textContent = P.weekNumberLabel(pending[0].week_id) + ' review';
      } else {
        $('btn-week-review').textContent = 'Week review';
      }
    }

    const archiveWeeks = P.listArchiveWeeks(state, today, catalog);
    $('btn-verb').disabled = !verb && archiveWeeks.length === 0;
    if ($('btn-archive')) {
      $('btn-archive').disabled = archiveWeeks.length === 0 && !verb;
      $('btn-archive').hidden = false;
    }

    const streak = P.currentStreak(state, today);
    let note = 'Each day is 10 questions on this week’s verb and today’s tense. Missed questions come back at the end of the week, not tomorrow.';
    if (P.needsWeekReview(state, today) && alreadyDone) {
      note = 'That’s today’s ten. You can still do the week review of questions you missed.';
    } else if (P.needsWeekReview(state, today) && P.listPendingReviews(state, today).some(function (p) { return !p.current; })) {
      note = 'A week review from an earlier week is waiting. Missed questions don’t go into today’s ten.';
    } else if (alreadyDone) {
      note = 'That’s today’s ten. Progress is saved on this device. Export a backup from Settings.';
    }
    if (streak) note += ' Streak: ' + streak + ' day' + (streak === 1 ? '' : 's') + '.';
    $('home-note').textContent = note;
  }

  function escapeHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function playIcon() {
    return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 6.5v11l10-5.5L8 6.5z" fill="currentColor"/></svg>';
  }

  function playPhraseAudio(p) {
    unlockAudio();
    if (p && p.audio_url) {
      new Audio(p.audio_url).play().catch(function () { playText(p.fr); });
    } else if (p && p.fr) playText(p.fr);
  }

  function fillPhraseList(ul, phrases, tenseNote) {
    ul.innerHTML = '';
    (phrases || []).forEach(function (p, i) {
      const li = document.createElement('li');
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'play-mini';
      btn.setAttribute('aria-label', 'Play phrase ' + (i + 1));
      btn.innerHTML = playIcon();
      btn.addEventListener('click', function () { playPhraseAudio(p); });
      const text = document.createElement('div');
      const fr = document.createElement('p');
      fr.className = 'fr';
      fr.lang = 'fr';
      fr.textContent = p.fr || '';
      const en = document.createElement('p');
      en.className = 'en';
      const note = tenseNote && p.tense ? ' · ' + P.tenseLabel(p.tense) : '';
      en.textContent = (p.en || '') + note;
      text.appendChild(fr);
      text.appendChild(en);
      const row = document.createElement('div');
      row.className = 'row';
      row.appendChild(text);
      row.appendChild(btn);
      li.appendChild(row);
      ul.appendChild(li);
    });
  }

  function fillConjugation(el, conjugation) {
    if (!el) return;
    el.innerHTML = '';
    if (!conjugation) {
      el.hidden = true;
      return;
    }
    el.hidden = false;
    if (typeof conjugation === 'string') {
      const p = document.createElement('p');
      p.textContent = conjugation;
      el.appendChild(p);
      return;
    }
    const table = document.createElement('table');
    (conjugation || []).forEach(function (row) {
      const tr = document.createElement('tr');
      const th = document.createElement('th');
      th.scope = 'row';
      th.textContent = row.pronoun || '';
      const td = document.createElement('td');
      td.lang = 'fr';
      td.textContent = row.form || '';
      tr.appendChild(th);
      tr.appendChild(td);
      table.appendChild(tr);
    });
    el.appendChild(table);
  }

  function makeDaySection(day, opts) {
    opts = opts || {};
    const details = document.createElement('details');
    details.className = 'day-section';
    details.open = !!opts.open;
    details.dataset.tense = day.tense || '';
    details.dataset.day = String(day.day);
    const summary = document.createElement('summary');
    summary.textContent = opts.heading || day.heading;
    details.appendChild(summary);
    if (day.rule) {
      const rule = document.createElement('p');
      rule.className = 'rule';
      rule.textContent = day.rule;
      details.appendChild(rule);
    }
    if (day.conjugation) {
      const conj = document.createElement('div');
      conj.className = 'conjugation';
      fillConjugation(conj, day.conjugation);
      details.appendChild(conj);
    }
    const ul = document.createElement('ul');
    ul.className = 'phrases';
    fillPhraseList(ul, day.phrases);
    details.appendChild(ul);
    return details;
  }

  function currentWeekObject() {
    const id = P.mostRecentWeekId(state, today);
    return (id && state.content.weeks && state.content.weeks[id]) || null;
  }

  function setVerbEmptyNote(show, text) {
    if ($('verb-empty-note')) {
      $('verb-empty-note').hidden = !show;
      $('verb-empty-note').textContent = show ? (text || '') : '';
    }
    if ($('btn-verb-to-archive')) $('btn-verb-to-archive').hidden = !show;
  }

  function renderVerb() {
    const verb = P.verbOfTheWeek(state, today);
    const hasThisWeek = P.currentWeekHasVerb(state, today);
    if (!hasThisWeek) {
      $('verb-kicker').textContent = 'Verb of the week';
      $('verb-title').textContent = 'No new verb this week yet';
      $('verb-english').textContent = '';
      setVerbEmptyNote(true, 'You can revise earlier weeks in the Verb archive.');
      if ($('verb-today')) $('verb-today').hidden = true;
      if ($('verb-actions')) $('verb-actions').hidden = true;
      if ($('verb-earlier')) $('verb-earlier').hidden = true;
      if ($('verb-earlier-list')) $('verb-earlier-list').innerHTML = '';
      return;
    }
    if (!verb) { toast('No verb of the week to show.'); goHome(); return; }
    setVerbEmptyNote(false);
    if ($('verb-today')) $('verb-today').hidden = false;
    if ($('verb-actions')) $('verb-actions').hidden = false;
    const week = (state.content.weeks && state.content.weeks[verb.week_id]) || currentWeekObject();
    const dow = P.weekdayMon1(today);
    const isWeekend = dow >= 6;
    const days = week ? P.visibleTensesForWeek(week, today) : [];
    const todayDay = days.find(function (d) { return d.isToday; });
    $('verb-kicker').textContent = 'Verb of the week';
    $('verb-title').textContent = verb.infinitive;
    $('verb-english').textContent = verb.english || '';

    const pill = $('verb-tense');
    const ruleEl = $('verb-rule');
    const ul = $('verb-phrases');
    if (isWeekend && verb.isCurrentWeek) {
      pill.textContent = 'This week’s tenses';
      ruleEl.textContent = 'All five days are here for weekend revision.';
      fillConjugation($('verb-conjugation'), null);
      fillPhraseList(ul, []);
      ul.hidden = true;
    } else {
      pill.textContent = verb.tenseLabel;
      ruleEl.textContent = verb.rule || '';
      fillConjugation($('verb-conjugation'), todayDay && todayDay.conjugation);
      fillPhraseList(ul, verb.phrases || [], verb.tense === 'mixed');
      ul.hidden = (verb.phrases || []).length === 0;
    }

    const earlier = $('verb-earlier');
    const list = $('verb-earlier-list');
    list.innerHTML = '';
    const historyDays = isWeekend && verb.isCurrentWeek
      ? days
      : days.filter(function (d) { return !d.isToday; });
    if (historyDays.length) {
      earlier.hidden = false;
      $('verb-earlier-heading').textContent = (isWeekend && verb.isCurrentWeek)
        ? 'This week’s tenses'
        : 'Earlier this week';
      historyDays.forEach(function (d) {
        list.appendChild(makeDaySection(d, { open: isWeekend && verb.isCurrentWeek, heading: d.heading }));
      });
    } else {
      earlier.hidden = true;
    }

    const verbItems = P.listPracticeItems(state, today, { scope: 'verb' });
    if ($('btn-verb-speak')) $('btn-verb-speak').disabled = verbItems.length === 0;
    if ($('btn-verb-dictation')) $('btn-verb-dictation').disabled = verbItems.length === 0;
    const actions = $('verb-actions');
    if (actions && earlier) {
      if (isWeekend && verb.isCurrentWeek && !earlier.hidden) {
        earlier.parentNode.insertBefore(actions, earlier.nextSibling);
      } else {
        earlier.parentNode.insertBefore(actions, earlier);
      }
    }
  }


  function renderArchive() {
    enrichCatalog();
    const weeks = P.listArchiveWeeks(state, today, catalog);
    const ul = $('archive-list');
    ul.innerHTML = '';
    weeks.forEach(function (w) {
      const li = document.createElement('li');
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'archive-item';
      btn.dataset.weekId = w.week_id;
      const label = document.createElement('span');
      label.textContent = w.label;
      btn.appendChild(label);
      if (!w.hasContent) {
        const meta = document.createElement('span');
        meta.className = 'meta';
        meta.textContent = "Couldn't load";
        btn.appendChild(meta);
      } else {
        const score = P.weekScore(state, w.week_id);
        const meta = document.createElement('span');
        meta.className = 'meta';
        if (score.hasData) {
          let text = score.correct + '/' + score.asked;
          if (w.isCurrent) text = 'This week · ' + text;
          if (score.review && (score.review.asked || (score.review.latest && score.review.latest.asked))) text += ' · review ' + P.formatReviewScore(score.review);
          meta.textContent = text;
        } else if (w.isCurrent) {
          meta.textContent = 'This week';
        } else {
          meta.textContent = '';
        }
        if (meta.textContent) btn.appendChild(meta);
      }
      btn.addEventListener('click', function () {
        unlockAudio();
        archiveWeekId = w.week_id;
        renderArchiveWeek(w.week_id);
        show('archive-week');
      });
      li.appendChild(btn);
      ul.appendChild(li);
    });
    if ($('archive-empty')) $('archive-empty').hidden = weeks.length > 0;
  }

  function renderArchiveWeek(weekId) {
    enrichCatalog();
    const id = weekId || archiveWeekId;
    archiveWeekId = id;
    const week = state.content.weeks && state.content.weeks[id];
    const listed = P.listArchiveWeeks(state, today, catalog).find(function (w) { return w.week_id === id; });
    $('archive-week-kicker').textContent = listed ? listed.label : P.weekNumberLabel(id);
    $('archive-week-title').textContent = (week && week.verb && week.verb.infinitive)
      || (listed && listed.infinitive)
      || P.weekNumberLabel(id);
    $('archive-week-english').textContent = (week && week.verb && week.verb.english) || '';
    if ($('archive-week-score')) {
      const score = P.weekScore(state, id);
      if (score.hasData) {
        let text = 'Score: ' + score.correct + '/' + score.asked;
        const parts = P.formatDayBreakdown(state, id).filter(function (d) { return d.started; })
          .map(function (d) { return d.label + ' ' + d.correct + '/' + (d.completed ? 10 : d.asked); });
        if (parts.length) text += ' · ' + parts.join(' · ');
        if (score.review && (score.review.asked || (score.review.latest && score.review.latest.asked))) text += '. Week review: ' + P.formatReviewScore(score.review) + '.';
        $('archive-week-score').textContent = text;
        $('archive-week-score').hidden = false;
      } else {
        $('archive-week-score').textContent = '';
        $('archive-week-score').hidden = true;
      }
    }
    const mount = $('archive-week-days');
    mount.innerHTML = '';
    const days = week ? P.visibleTensesForWeek(week, today) : [];
    days.forEach(function (d) {
      mount.appendChild(makeDaySection(d, { open: true, heading: d.archiveHeading }));
    });
    if ($('archive-week-empty')) {
      $('archive-week-empty').textContent = "Couldn't load this week.";
      $('archive-week-empty').hidden = days.length > 0;
    }
  }

  function startPractice(kind, scope) {
    syncToday();
    unlockAudio();
    if (kind === 'dictation' && hasFrenchVoice() !== true) {
      const items = P.listPracticeItems(state, today, { scope: scope });
      const anyAudio = items.some(function (it) { return it.audio_url; });
      if (!anyAudio) {
        toast('No French voice on this device.');
        return;
      }
    }
    const practice = P.buildPracticeSession(state, today, kind, { scope: scope });
    if (!practice.queue.length) {
      toast(scope === 'mastered' || kind === 'mastered' ? 'No mastered cards yet.' : (scope === 'verb' ? 'No phrases to practise yet.' : 'Practise a few cards first.'));
      return;
    }
    session = practice;
    current = null;
    showCard();
    show('review');
  }

  function startOrContinue() {
    syncToday();
    unlockAudio();
    if (state.session && P.isPracticeSession(state.session) && state.session.kind === 'week-review'
        && !state.session.finished && state.session.today === today) {
      // Leave an open week-review alone; Start is for the daily ten.
    }
    const result = P.startDailySession(state, today);
    if (!result.ok) {
      if (result.alreadyDone) {
        toast('You’ve already done today’s ten.');
        goHome();
        return;
      }
      toast(result.error || 'No practice for today.');
      return;
    }
    session = result.session;
    state.session = session;
    current = null;
    save();
    showCard();
    show('review');
  }

  function startWeekReview() {
    syncToday();
    unlockAudio();
    const pending = P.listPendingReviews(state, today);
    const result = P.startWeekReviewSession(state, today, { weekId: pending[0] && pending[0].week_id });
    if (!result.ok) {
      if (result.empty || result.alreadyDone) {
        toast('Nothing to review — you got this week’s questions right.');
        goHome();
        return;
      }
      toast(result.error || 'Week review is not available yet.');
      return;
    }
    session = result.session;
    state.session = session;
    current = null;
    save();
    showCard();
    show('review');
  }

  function showCard() {
    const id = P.currentItem(session);
    if (!id) {
      finishSession();
      return;
    }
    const card = (session.practiceCards && session.practiceCards[id])
      || (session.items && session.items[id])
      || state.cards[id];
    if (!card) { finishSession(); return; }
    refreshVoice();
    let mode = (card.type === 'verb-gap' || card.type === 'vocab-gap')
      ? 'type'
      : P.pickMode(card, state.settings, session.index, { hasFrenchVoice: audio.hasFrenchVoice === true });
    if (P.isPracticeSession(session)) mode = 'type';
    if (mode === 'dictation' && audio.hasFrenchVoice !== true && !card.audio_url) {
      mode = 'type';
      toast('No French voice on this device — type this one instead.');
    }
    current = { card: card, mode: mode, judged: false, auto: null, revealed: false };
    disarmContinue();
    if ($('btn-undo')) $('btn-undo').hidden = true;
    if ($('btn-next')) {
      $('btn-next').hidden = true;
      $('btn-next').disabled = true;
    }
    if ($('answer-actions')) $('answer-actions').hidden = false;
    if ($('btn-check')) $('btn-check').hidden = false;
    if ($('btn-reveal')) $('btn-reveal').hidden = false;
    $('review-pos').textContent = (session.index + 1) + ' of ' + session.queue.length;
    let label = (card.type === 'verb-gap' || card.type === 'vocab-gap') ? 'gap' : mode;
    if (P.isPracticeSession(session)) {
      if (card.type === 'verb-gap' || card.type === 'vocab-gap') label = 'gap';
      else if (card.type === 'conjugation') label = 'conjugation';
      else if (card.type === 'sentence') label = 'sentence';
      else if (card.type === 'translate') label = 'translate';
      else label = 'type';
    }
    $('review-mode').textContent = modeLabel(label);

    const isDictation = mode === 'dictation';
    const isSpeak = mode === 'speak';
    if (isDictation) {
      $('review-prompt').textContent = 'Listen, then type what you hear.';
      $('review-note').textContent = card.promptNote || '';
    } else if (isSpeak) {
      $('review-prompt').textContent = card.en || card.prompt || '';
      $('review-note').textContent = card.promptNote || 'Say the French out loud';
    } else {
      $('review-prompt').textContent = card.prompt || '';
      $('review-note').textContent = card.promptNote || '';
    }

    const gapEl = $('gap-display');
    if (card.gapSentence && mode !== 'dictation' && mode !== 'speak') {
      gapEl.hidden = false;
      gapEl.innerHTML = escapeHtml(card.gapSentence).replace('_____', '<span class="blank">&nbsp;</span>');
    } else {
      gapEl.hidden = true;
      gapEl.textContent = '';
    }

    $('dictation-wrap').hidden = !isDictation;
    $('answer-form').hidden = isSpeak;
    $('speak-wrap').hidden = !isSpeak;
    $('feedback').hidden = true;
    $('btn-override').hidden = true;
    $('answer-input').value = '';
    $('answer-input').disabled = false;
    if (!isSpeak && !isDictation) {
      setTimeout(function () { $('answer-input').focus(); }, 50);
    }
    if (isDictation) {
      // Coming from a tap (Start / Continue / Right / Wrong). Safe to speak.
      playCard(card);
    }
  }

  function judge(revealed) {
    if (!current || current.judged) return;
    syncToday({ keepSession: true });
    const card = current.card;
    let auto = null;
    if (!revealed) {
      const given = $('answer-input').value;
      if (!String(given).trim()) {
        toast('Type an answer, or tap Reveal.');
        return;
      }
      auto = P.isPracticeSession(session) ? P.checkPracticeQuestion(card, given) : P.checkCard(card, given);
    }
    current.judged = true;
    current.revealed = !!revealed;
    current.auto = auto;
    $('answer-input').disabled = true;
    // Keep the form and typed answer visible so Next sits below Check,
    // rather than jumping up into the same place.
    $('answer-form').hidden = false;
    if ($('answer-actions')) $('answer-actions').hidden = true;
    if ($('btn-check')) $('btn-check').hidden = true;
    if ($('btn-reveal')) $('btn-reveal').hidden = true;
    $('speak-wrap').hidden = true;
    $('dictation-wrap').hidden = true;
    $('feedback').hidden = false;
    if ($('btn-undo')) $('btn-undo').hidden = true;

    const status = $('fb-status');
    status.className = 'fb-status';
    const selfMark = revealed || current.mode === 'speak';
    if (selfMark) {
      status.textContent = 'Have a look, then mark yourself.';
    } else if (auto && auto.correct && auto.flag === 'accents') {
      status.textContent = 'Almost — watch the accents.';
      status.classList.add('almost');
    } else if (auto && auto.correct && auto.flag === 'apostrophe') {
      status.textContent = 'Check the apostrophe.';
      status.classList.add('almost');
    } else if (auto && auto.correct) {
      status.textContent = 'Correct.';
      status.classList.add('ok');
    } else {
      status.textContent = 'Not quite.';
      status.classList.add('no');
    }
    $('fb-fr').textContent = card.fr || card.expected || '';
    $('fb-en').textContent = card.en || '';
    $('btn-override').hidden = !(auto && !auto.correct);
    // Typed checks use Next (result already known). Look-and-mark cards use Right/Wrong.
    if ($('btn-next')) {
      $('btn-next').hidden = selfMark;
      $('btn-next').disabled = true;
    }
    if ($('btn-right')) {
      $('btn-right').hidden = !selfMark;
      $('btn-right').disabled = true;
    }
    if ($('btn-wrong')) {
      $('btn-wrong').hidden = !selfMark;
      $('btn-wrong').disabled = true;
    }
    playCard(card);
    armContinueSoon();
  }

  function disarmContinue() {
    continueArmed = false;
    clearTimeout(continueTimer);
    continueTimer = null;
    if ($('btn-next')) $('btn-next').disabled = true;
    if ($('btn-right')) $('btn-right').disabled = true;
    if ($('btn-wrong')) $('btn-wrong').disabled = true;
    if ($('btn-override')) $('btn-override').disabled = true;
  }

  function armContinueSoon() {
    disarmContinue();
    const started = Date.now();
    function tryArm() {
      if (pendingPointers > 0 && Date.now() - started < 800) {
        continueTimer = setTimeout(tryArm, 50);
        return;
      }
      pendingPointers = 0;
      continueTimer = setTimeout(function () {
        continueArmed = true;
        continueTimer = null;
        if ($('btn-next') && !$('btn-next').hidden) $('btn-next').disabled = false;
        if ($('btn-right') && !$('btn-right').hidden) $('btn-right').disabled = false;
        if ($('btn-wrong') && !$('btn-wrong').hidden) $('btn-wrong').disabled = false;
        if ($('btn-override') && !$('btn-override').hidden) $('btn-override').disabled = false;
        // iOS Go may never fire keyup after the first submit; unlock a later Enter/Go.
        enterLocked = false;
      }, CONTINUE_ARM_MS);
    }
    tryArm();
  }

  function goNext() {
    if (!current || !continueArmed) return;
    if (current.revealed || current.mode === 'speak') return;
    mark(!!(current.auto && current.auto.correct));
  }

  function mark(correct) {
    if (!current) return;
    disarmContinue();
    unlockAudio();
    if (session && session.practice && !P.isPracticeSession(session)) {
      P.applyPracticeResult(session, current.card.id, correct);
      P.advance(session);
      current = null;
      if (session.finished || !P.currentItem(session)) finishSession();
      else showCard();
      return;
    }
    const oldDay = session && session.today;
    const rolled = syncToday({ keepSession: true }) || (oldDay && oldDay !== today);
    if (session && P.isPracticeSession(session)) {
      if (rolled && oldDay && oldDay !== today) {
        P.abandonPracticeSession(state, session);
        session = null;
        current = null;
        save();
        toast("It's a new day. Yesterday’s practice was saved as you left it.");
        goHome();
        return;
      }
      P.recordPracticeAnswer(state, session, current.card.id, correct);
      P.advance(session);
      state.session = session;
      current = null;
      save();
      if (session.finished || !P.currentItem(session)) finishSession();
      else showCard();
      return;
    }
    P.applyResult(state, session, current.card.id, correct, today);
    if (rolled) {
      if (oldDay && oldDay !== today && P.dayHasAnswers(state, oldDay)) {
        P.completeDay(state, oldDay, false);
      }
      session.finished = true;
      state.session = null;
      session = null;
      current = null;
      save();
      toast("It's a new day. That answer was counted for today.");
      goHome();
      return;
    }
    P.advance(session);
    state.session = session;
    save();
    if (session.finished || !P.currentItem(session)) finishSession();
    else showCard();
  }

  function overrideRight() {
    // Judgement has not been applied yet; this is a clearer “Right” after a failed auto-check.
    mark(true);
  }

  function finishSession() {
    if (session) {
      session.finished = true;
      if (P.isPracticeSession(session)) {
        P.finalisePracticeSession(state, session);
        save();
      } else if (!session.practice) {
        P.completeDay(state, today, false);
        state.session = null;
        save();
      }
    }
    renderDone();
    show('done');
  }

  function renderDone() {
    const isDaily = session && session.kind === 'daily';
    const isReview = session && session.kind === 'week-review';
    const asked = session ? (session.asked || (session.queue && session.queue.length) || 0) : 0;
    const correct = session ? (session.correct || 0) : 0;
    const weekId = (session && session.week_id) || P.isoWeekId(today);
    const weekRec = P.weekScore(state, weekId);

    if (isReview) {
      $('done-title').textContent = 'Week review done';
      const reviewText = (weekRec.review && (weekRec.review.asked || (weekRec.review.latest && weekRec.review.latest.asked)))
        ? P.formatReviewScore(weekRec.review)
        : (correct + '/' + asked);
      $('done-summary').textContent = 'Week review: ' + reviewText + '.';
    } else if (isDaily) {
      $('done-title').textContent = 'That’s today’s ten';
      $('done-summary').textContent = 'Today: ' + correct + '/10.';
    } else {
      $('done-title').textContent = 'That’s all for now';
      $('done-summary').textContent = 'Today: ' + correct + '/' + asked + '.';
    }

    if ($('done-week-score')) {
      if (weekRec.hasData) {
        let text = 'This week: ' + weekRec.correct + '/' + weekRec.asked + '.';
        if (weekRec.review && weekRec.review.asked) {
          text += ' Week review: ' + P.formatReviewScore(weekRec.review) + '.';
        }
        $('done-week-score').textContent = text;
      } else {
        $('done-week-score').textContent = '';
      }
    }
    if ($('done-breakdown')) {
      if (weekRec.hasData) fillBreakdown($('done-breakdown'), weekId);
      else $('done-breakdown').textContent = '';
    }

    const missed = [];
    if (isDaily && session && session.results) {
      Object.keys(session.results).forEach(function (id) {
        if (session.results[id] && !session.results[id].correct) {
          const q = (session.items && session.items[id]) || (session.practiceCards && session.practiceCards[id]);
          if (q) missed.push(q);
        }
      });
    }
    const section = $('amelie-section');
    const list = $('missed-list');
    if (list) list.innerHTML = '';
    if (!section) { /* skip */ }
    else if (!missed.length || isReview) {
      section.hidden = true;
    } else {
      section.hidden = false;
      missed.forEach(function (m) {
        const li = document.createElement('li');
        li.innerHTML = '<p class="fr"></p><p class="en"></p>';
        li.querySelector('.fr').textContent = m.fr || m.expected || '';
        li.querySelector('.en').textContent = m.en || m.prompt || '';
        list.appendChild(li);
      });
    }

    if ($('btn-done-review')) {
      const showReview = isDaily && P.needsWeekReview(state, today);
      $('btn-done-review').hidden = !showReview;
    }
  }

  function renderSettings() {
    updateUndoImportButton();
    $('lessons-status').hidden = true;
    if ($('app-version')) $('app-version').textContent = 'Version ' + BUILD_ID;
  }

  /* ---------------- events ---------------- */

  $('btn-back').addEventListener('click', function () {
    unlockAudio();
    if (view === 'review' && session && !session.practice) {
      state.session = session;
      save();
    }
    if (HISTORY_VIEWS[view]) {
      try { history.back(); return; } catch (e) { /* fall through */ }
    }
    goHome();
  });
  $('btn-settings').addEventListener('click', function () {
    unlockAudio();
    lastView = view;
    renderSettings();
    show('settings');
  });
  $('btn-start').addEventListener('click', startOrContinue);
  $('btn-verb').addEventListener('click', function () {
    unlockAudio();
    renderVerb();
    show('verb');
  });
  if ($('btn-archive')) $('btn-archive').addEventListener('click', function () {
    unlockAudio();
    renderArchive();
    show('archive');
  });
  if ($('btn-verb-to-archive')) $('btn-verb-to-archive').addEventListener('click', function () {
    unlockAudio();
    renderArchive();
    show('archive');
  });
  if ($('btn-verb-practise')) $('btn-verb-practise').addEventListener('click', startOrContinue);
  if ($('btn-week-review')) $('btn-week-review').addEventListener('click', startWeekReview);
  if ($('btn-done-review')) $('btn-done-review').addEventListener('click', startWeekReview);
  if ($('btn-home-speak')) $('btn-home-speak').addEventListener('click', function () { startPractice('speak', 'home'); });
  if ($('btn-home-dictation')) $('btn-home-dictation').addEventListener('click', function () { startPractice('dictation', 'home'); });
  if ($('btn-verb-speak')) $('btn-verb-speak').addEventListener('click', function () { startPractice('speak', 'verb'); });
  if ($('btn-verb-dictation')) $('btn-verb-dictation').addEventListener('click', function () { startPractice('dictation', 'verb'); });
  if ($('btn-revise-mastered')) $('btn-revise-mastered').addEventListener('click', function () { startPractice('mastered', 'mastered'); });
  if ($('btn-skip')) $('btn-skip').addEventListener('click', function () {
    unlockAudio();
    const result = P.skipToday(state, today);
    if (!result.ok) {
      toast(result.reason === 'already-used' ? 'You’ve already used this week’s skip.' : 'Could not skip today.');
      return;
    }
    save();
    toast('Today skipped. Your streak is safe.');
    goHome();
  });
  $('btn-load-sample').addEventListener('click', function () {
    unlockAudio();
    loadSample().then(function (week) {
      toast('Loaded sample ' + week.week_id + '.');
      goHome();
    }).catch(function (e) { toast(e.message || 'Could not load the sample.'); });
  });

  document.addEventListener('pointerdown', function () { pendingPointers += 1; }, true);
  document.addEventListener('pointerup', function () { pendingPointers = Math.max(0, pendingPointers - 1); }, true);
  document.addEventListener('pointercancel', function () { pendingPointers = Math.max(0, pendingPointers - 1); }, true);

  $('answer-form').addEventListener('submit', function (e) {
    e.preventDefault();
    if (enterLocked) return;
    if (current && current.judged) {
      // A second Go/Enter on the still-visible form goes to Next once armed.
      if (continueArmed && $('btn-next') && !$('btn-next').hidden) {
        enterLocked = true;
        goNext();
      }
      return;
    }
    enterLocked = true;
    unlockAudio();
    judge(false);
  });
  document.addEventListener('keyup', function (e) {
    if (e.key === 'Enter' || e.keyCode === 13) enterLocked = false;
  });
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Enter' && e.keyCode !== 13) return;
    if (enterLocked) {
      e.preventDefault();
      return;
    }
    const fb = $('feedback');
    const next = $('btn-next');
    if (fb && !fb.hidden && next && !next.hidden && continueArmed) {
      e.preventDefault();
      enterLocked = true;
      goNext();
    }
  });
  $('btn-reveal').addEventListener('click', function () {
    unlockAudio();
    judge(true);
  });
  $('btn-said-it').addEventListener('click', function () {
    unlockAudio();
    judge(true);
  });
  $('btn-play-prompt').addEventListener('click', function () {
    unlockAudio();
    if (current) playCard(current.card);
  });
  $('btn-play-audio').addEventListener('click', function () {
    unlockAudio();
    if (current) playCard(current.card);
  });
  if ($('btn-next')) $('btn-next').addEventListener('click', function () { goNext(); });
  $('btn-right').addEventListener('click', function () { if (continueArmed) mark(true); });
  $('btn-wrong').addEventListener('click', function () { if (continueArmed) mark(false); });
  $('btn-override').addEventListener('click', function () {
    if (!continueArmed) return;
    unlockAudio();
    overrideRight();
  });
  $('btn-done-home').addEventListener('click', goHome);

  $('btn-check-lessons').addEventListener('click', function () {
    unlockAudio();
    const status = $('lessons-status');
    status.hidden = false;
    status.textContent = 'Checking…';
    checkForNewLessons().then(function (r) {
      if (r.imported.length) {
        status.textContent = 'Added ' + r.imported.join(', ') + '.';
        toast('Imported ' + r.imported.join(', '));
      } else {
        status.textContent = r.listed ? 'No new weeks to import.' : 'No lessons listed yet.';
      }
    }).catch(function () {
      status.textContent = 'Could not reach content/index.json. Are you running a local server?';
    });
  });

  function importWeekObject(week, sourceEl) {
    const inspected = P.inspectWeek(week);
    if (!inspected.ok) {
      toast(inspected.error);
      return Promise.resolve(false);
    }
    const existing = state.content.weeks[inspected.week.week_id];
    const incomingHasVerb = !!(inspected.week.verb && inspected.week.verb.infinitive);
    let confirmMsg = 'Replace the week already stored as ' + inspected.week.week_id + '? Existing card progress is kept, but the verb and vocab will be updated.';
    if (!incomingHasVerb) {
      confirmMsg = 'Replace the week already stored as ' + inspected.week.week_id + '? This file has no verb of the week; the current verb will be kept.';
    }
    const proceed = existing
      ? askConfirm(confirmMsg, 'Replace week')
      : Promise.resolve(true);
    return proceed.then(function (ok) {
      if (!ok) return false;
      const result = P.mergeWeek(state, week);
      save();
      toast('Imported ' + result.week_id + '.');
      if (sourceEl) sourceEl.value = '';
      return true;
    });
  }

  $('btn-import-url').addEventListener('click', function () {
    unlockAudio();
    const url = $('import-url').value.trim();
    if (!url) { toast('Paste a URL first.'); return; }
    fetchJson(url).then(function (week) {
      return importWeekObject(week, $('import-url'));
    }).catch(function (e) { toast(e.message || 'Could not import that URL.'); });
  });

  $('btn-import-json').addEventListener('click', function () {
    unlockAudio();
    const raw = $('import-json').value.trim();
    if (!raw) { toast('Paste the weekly JSON first.'); return; }
    let week;
    try {
      week = JSON.parse(raw);
    } catch (e) {
      toast('That did not look like valid JSON.');
      return;
    }
    importWeekObject(week, $('import-json'));
  });

  function progressFileName() {
    return 'pratique-progress-' + today + '.json';
  }

  function downloadProgress(text) {
    const blob = new Blob([text], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = progressFileName();
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  }

  $('btn-export').addEventListener('click', function () {
    unlockAudio();
    const text = P.exportProgress(state);
    const filename = progressFileName();
    if (navigator.share) {
      let shared = false;
      const tryShare = function () {
        if (shared) return Promise.resolve();
        try {
          if (typeof File !== 'undefined') {
            const file = new File([text], filename, { type: 'application/json' });
            if (!navigator.canShare || navigator.canShare({ files: [file] })) {
              shared = true;
              return navigator.share({ files: [file], title: 'Pratique progress' });
            }
          }
          shared = true;
          return navigator.share({ text: text, title: 'Pratique progress' });
        } catch (e) {
          return Promise.reject(e);
        }
      };
      tryShare().then(function () {
        toast('Progress shared.');
      }).catch(function (e) {
        if (e && e.name === 'AbortError') return;
        downloadProgress(text);
        toast('Progress file downloaded.');
      });
      return;
    }
    downloadProgress(text);
    toast('Progress file downloaded.');
  });

  if ($('btn-copy-progress')) {
    $('btn-copy-progress').addEventListener('click', function () {
      unlockAudio();
      const text = P.exportProgress(state);
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(function () {
          toast('Progress copied.');
        }).catch(function () {
          toast('Could not copy. Try Export instead.');
        });
      } else {
        toast('Copy is not available here. Try Export instead.');
      }
    });
  }

  function applyProgressImport(raw) {
    const parsed = P.parseProgress(raw, state);
    if (!parsed.ok) {
      toast(parsed.error);
      return Promise.resolve(false);
    }
    let message = 'Replace your current progress (' + describeState(state) + ') with this file (' + describeState(parsed.state) + ')?';
    if (parsed.keptScores) {
      message += ' This file has no daily scores, so your current week scores will be kept.';
    }
    return askConfirm(message, 'Replace progress').then(function (ok) {
      if (!ok) return false;
      backupCurrentState();
      state = parsed.state;
      session = state.session;
      save();
      toast('Progress restored.');
      updateUndoImportButton();
      goHome();
      return true;
    });
  }

  function updateUndoImportButton() {
    const backup = loadStoredBackup();
    const hasBackup = !!backup;
    if ($('btn-undo-import')) $('btn-undo-import').hidden = !hasBackup;
    if ($('btn-recovery-undo')) $('btn-recovery-undo').hidden = !hasBackup;
  }

  function undoLastImport() {
    const backup = loadStoredBackup();
    if (!backup) {
      toast('No backup to undo.');
      updateUndoImportButton();
      return;
    }
    const desc = backup.summary
      ? (backup.summary.cards + ' card' + (backup.summary.cards === 1 ? '' : 's') + ', streak ' + backup.summary.streak)
      : 'a previous copy';
    const when = formatDateTime(backup.savedAt);
    const message = (when
      ? 'Restore the backup from ' + when + ' (' + desc + ')?'
      : 'Restore the previous backup (' + desc + ')?')
      + ' Progress saved after that will be lost.';
    askConfirm(message, 'Restore backup').then(function (ok) {
      if (!ok) return;
      const parsed = P.parseProgress(backup.payload);
      const restored = parsed.ok ? parsed.state : P.sanitizeState((function () {
        try { const j = JSON.parse(backup.payload); return j.state || j; } catch (e) { return null; }
      })());
      state = restored;
      session = state.session;
      clearStoredBackup();
      save();
      updateUndoImportButton();
      toast('Last import undone.');
      goHome();
    });
  }

  $('btn-import-progress').addEventListener('click', function () {
    $('progress-file').click();
  });
  $('progress-file').addEventListener('change', function () {
    const file = this.files && this.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = function () {
      applyProgressImport(String(reader.result));
    };
    reader.readAsText(file);
    this.value = '';
  });
  $('btn-import-progress-paste').addEventListener('click', function () {
    const raw = $('progress-json').value.trim();
    if (!raw) { toast('Paste a progress file first.'); return; }
    applyProgressImport(raw).then(function (ok) {
      if (ok) $('progress-json').value = '';
    });
  });
  if ($('btn-undo-import')) $('btn-undo-import').addEventListener('click', undoLastImport);

  function showRecovery(err) {
    try {
      if ($('recovery-msg') && err) {
        $('recovery-msg').textContent = 'The app could not read the data on this device' + (err.message ? ' (' + err.message + ')' : '') + '. Settings is still available. You can export a raw copy, undo the last import if there is a backup, or reset and start again.';
      }
      updateUndoImportButton();
      show('recovery');
    } catch (e) {
      toast('Something went wrong with the saved progress.');
    }
  }

  function exportRaw() {
    let raw = '';
    try { raw = localStorage.getItem(P.STORAGE_RAW_BACKUP_KEY) || localStorage.getItem(P.STORAGE_KEY) || P.exportProgress(state); } catch (e) {
      raw = P.exportProgress(state);
    }
    downloadProgress(raw);
    toast('Raw data downloaded.');
  }

  if ($('btn-export-raw')) $('btn-export-raw').addEventListener('click', exportRaw);
  if ($('btn-recovery-undo')) $('btn-recovery-undo').addEventListener('click', undoLastImport);
  if ($('btn-reset')) $('btn-reset').addEventListener('click', function () {
    askConfirm('Reset all progress on this device? This cannot be undone unless you have a backup.', 'Reset').then(function (ok) {
      if (!ok) return;
      backupCurrentState();
      state = P.emptyState();
      session = null;
      try { localStorage.removeItem(P.STORAGE_KEY); } catch (e) { /* ignore */ }
      save();
      toast('Progress reset.');
      goHome();
    });
  });
  if ($('btn-undo')) $('btn-undo').addEventListener('click', function () {
    unlockAudio();
  });

  function versionUrl() {
    return 'version.json?t=' + Date.now();
  }

  function parseBuildId(data) {
    if (!data || typeof data !== 'object') return null;
    const id = String(data.build || data.version || '').trim();
    return id || null;
  }

  function buildUpdateUrl(newBuild) {
    const url = new URL(location.href);
    url.searchParams.set('v', newBuild);
    return url.pathname + url.search + url.hash;
  }

  function alreadyAppliedUpdate(newBuild) {
    try { return sessionStorage.getItem(UPDATE_GUARD_KEY) === newBuild; }
    catch (e) { return false; }
  }

  function markUpdateApplied(newBuild) {
    try { sessionStorage.setItem(UPDATE_GUARD_KEY, newBuild); }
    catch (e) { /* ignore — never touch progress keys */ }
  }

  function applyAppUpdate(newBuild, opts) {
    opts = opts || {};
    if (!newBuild || newBuild === BUILD_ID) return { ok: true, updated: false };
    if (!opts.force && alreadyAppliedUpdate(newBuild)) {
      return { ok: true, updated: false, skipped: true };
    }
    markUpdateApplied(newBuild);
    const href = buildUpdateUrl(newBuild);
    if (typeof window.__pratiqueReload === 'function') {
      window.__pratiqueReload(href);
    } else {
      location.replace(href);
    }
    return { ok: true, updated: true, href: href };
  }

  function checkForAppUpdate(opts) {
    opts = opts || {};
    return fetch(versionUrl(), { cache: 'no-store' }).then(function (res) {
      if (!res.ok) throw new Error('Could not fetch version');
      return res.json();
    }).then(function (data) {
      const remote = parseBuildId(data);
      if (!remote) throw new Error('Invalid version');
      const result = applyAppUpdate(remote, opts);
      if (opts.manual && !result.updated) toast("You're up to date.");
      return result;
    }).catch(function (err) {
      if (opts.manual) toast("Couldn't check just now.");
      return { ok: false, updated: false };
    });
  }

  let updateCheckTimer = null;
  function scheduleUpdateCheck() {
    clearTimeout(updateCheckTimer);
    updateCheckTimer = setTimeout(function () { checkForAppUpdate(); }, 80);
  }

  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible') {
      syncToday();
      scheduleUpdateCheck();
    }
  });
  window.addEventListener('pageshow', function () {
    syncToday();
    scheduleUpdateCheck();
  });
  window.addEventListener('focus', function () {
    syncToday();
    scheduleUpdateCheck();
  });
  if ($('btn-check-updates')) {
    $('btn-check-updates').addEventListener('click', function () {
      unlockAudio();
      checkForAppUpdate({ manual: true, force: true });
    });
  }

  /* ---------------- boot ---------------- */

  state = loadState();
  today = liveToday();
  loadCatalog();

  function boot() {
    window.__pratique = {
      ready: true,
      get today() { return today; },
      state: function () { return state; },
      save: save,
      show: show,
      renderHome: renderHome,
      renderVerb: renderVerb,
      renderArchive: renderArchive,
      renderArchiveWeek: renderArchiveWeek,
      renderSettings: renderSettings,
      catalog: function () { return catalog; },
      setCatalog: function (next) {
        if (!TEST) return;
        catalog = next && typeof next === 'object' ? next : { weeks: [] };
        saveCatalog();
      },
      start: startOrContinue,
      loadSample: loadSample,
      checkForNewLessons: checkForNewLessons,
      setToday: function (iso) {
        if (!TEST) return false;
        todayOverride = iso;
        return syncToday();
      },
      setClock: function (iso) {
        if (!TEST) return;
        todayOverride = iso;
      },
      syncToday: syncToday,
      continueArmed: function () { return continueArmed; },
      BUILD: BUILD_ID,
      checkForAppUpdate: checkForAppUpdate,
      buildUpdateUrl: buildUpdateUrl,
      reset: function () {
        state = P.emptyState();
        session = null;
        save();
        goHome();
      }
    };
    try {
      if (recovered) {
        showRecovery();
        return;
      }
      renderHome();
      updateUndoImportButton();
      const rec = parseRoute();
      if (rec && rec.view && rec.view !== 'home') {
        applyHistoryState(rec);
      } else {
        show('home', { fromPop: true });
        try { history.replaceState({ view: 'home', weekId: null }, '', pathFor('home')); } catch (e) { /* ignore */ }
      }
      scheduleUpdateCheck();
    } catch (e) {
      showRecovery(e);
    }
  }

  boot();

  // Auto-import published weeks the user has not seen yet. Fail quietly if offline.
  if (!recovered) checkForNewLessons().then(function (r) {
    if (r.imported.length) {
      if (!TEST) toast('Added ' + r.imported.join(', ') + '.');
      if (view === 'home') renderHome();
    }
  }).catch(function () { /* no content index, or offline */ });
})();
