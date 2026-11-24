/* Pratique – UI. Depends on engine.js (window.Pratique). */
(function () {
  'use strict';
  const P = window.Pratique;
  if (!P) throw new Error('engine.js failed to load');

  const $ = function (id) { return document.getElementById(id); };
  const params = new URLSearchParams(location.search);
  const TEST = params.get('test') === '1';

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
    return sum.cards + ' card' + (sum.cards === 1 ? '' : 's') + ', streak ' + sum.streak;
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
      gap: 'Fill the gap'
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

  async function checkForNewLessons() {
    const index = await fetchJson('content/index.json');
    const fresh = P.weeksNotYetImported(state, index);
    const imported = [];
    for (let i = 0; i < fresh.length; i++) {
      const entry = fresh[i];
      const week = await fetchJson('content/' + entry.file);
      P.mergeWeek(state, week);
      imported.push(week.week_id || entry.week_id);
    }
    if (imported.length) save();
    return { imported: imported, listed: (index.weeks || []).length };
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

  const VIEWS = ['home', 'verb', 'review', 'done', 'settings', 'recovery'];

  function show(name) {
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
  }

  function goHome() {
    renderHome();
    show('home');
  }

  function renderHome() {
    syncToday();
    P.autoCompleteIfClear(state, today);
    $('home-date').textContent = formatDate(today);
    const verb = P.verbOfTheWeek(state, today);
    if (verb) {
      $('home-verb').innerHTML = 'This week: <em>' + escapeHtml(verb.infinitive) + '</em> · ' + escapeHtml(verb.tenseLabel);
    } else {
      $('home-verb').textContent = cardCount() ? 'No verb of the week for this date.' : 'Lessons will appear here once they are imported.';
    }
    const due = P.dueCount(state, today);
    const caps = P.remainingCaps(state, today);
    const availableNew = P.plannedNewCount(state, today);
    const availableDue = P.plannedReviewCount(state, today);
    $('due-count').textContent = String(due);
    $('new-count').textContent = availableNew + ' new';
    const streak = P.currentStreak(state, today);
    $('streak-count').textContent = String(streak);
    $('streak-label').textContent = streak === 0 ? 'no streak yet' : (streak === 1 ? 'day streak' : 'day streak');
    $('skip-note').textContent = P.canSkip(state, today) ? 'One free skip this week' : 'Skip already used this week';
    const empty = cardCount() === 0;
    const mastered = P.masteredCount(state);
    if ($('mastered-line')) {
      $('mastered-line').hidden = empty;
      $('mastered-line').textContent = 'Mastered: ' + mastered;
    }
    if ($('btn-revise-mastered')) {
      $('btn-revise-mastered').hidden = empty || mastered === 0;
      $('btn-revise-mastered').disabled = mastered === 0;
    }
    if ($('waiting-line')) {
      const waiting = P.waitingNewCounts(state, today);
      const waitingText = P.formatWaitingNew(waiting);
      $('waiting-line').hidden = empty || !waitingText;
      $('waiting-line').textContent = waitingText;
    }
    $('empty-panel').hidden = !empty;
    $('btn-start').disabled = empty || (availableDue + availableNew === 0);
    $('btn-start').textContent = (state.session && !state.session.finished && state.session.today === today)
      ? 'Continue'
      : (availableDue + availableNew === 0 && !empty ? 'You’re up to date' : 'Start');
    $('btn-verb').disabled = !verb;
    const practiceHome = P.listPracticeItems(state, today, { scope: 'home' });
    if ($('btn-home-speak')) $('btn-home-speak').disabled = empty || practiceHome.length === 0;
    if ($('btn-home-dictation')) $('btn-home-dictation').disabled = empty || practiceHome.length === 0;
    if ($('btn-home-speak')) {
      $('btn-home-speak').hidden = empty;
      if ($('btn-home-speak').parentElement && $('btn-home-speak').parentElement.classList.contains('practice-row')) {
        $('btn-home-speak').parentElement.hidden = empty;
      }
    }
    if ($('btn-home-dictation')) $('btn-home-dictation').hidden = empty;
    $('btn-skip').disabled = empty || !P.canSkip(state, today) || !!(state.history[today] && state.history[today].completed);
    $('btn-skip').hidden = empty;
    if (state.history[today] && state.history[today].skipped) {
      $('home-note').textContent = 'You skipped today. Your streak is safe until tomorrow.';
    } else if (!empty && P.newVocabPaused(state, today)) {
      const cap = P.normaliseReviewLimit(state.settings.reviewLimit);
      $('home-note').textContent = 'Catching up first: new words and phrases wait until ' + cap + ' or fewer cards are overdue.';
    } else if (!empty && availableDue + availableNew === 0) {
      $('home-note').textContent = 'Nothing more due today. Progress is saved on this device.';
    } else if (due > availableDue) {
      $('home-note').textContent = (due - availableDue) + ' due card' + (due - availableDue === 1 ? '' : 's') + ' will wait until tomorrow.';
    } else {
      $('home-note').textContent = 'Progress is saved on this device. Export a backup from Settings.';
    }
  }

  function escapeHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function playIcon() {
    return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 6.5v11l10-5.5L8 6.5z" fill="currentColor"/></svg>';
  }

  function renderVerb() {
    const verb = P.verbOfTheWeek(state, today);
    if (!verb) { toast('No verb of the week to show.'); goHome(); return; }
    $('verb-kicker').textContent = verb.isCurrentWeek ? 'Verb of the week' : 'Verb from ' + verb.week_id;
    $('verb-title').textContent = verb.infinitive;
    $('verb-english').textContent = verb.english;
    $('verb-tense').textContent = verb.tenseLabel;
    $('verb-rule').textContent = verb.rule || '';
    const ul = $('verb-phrases');
    ul.innerHTML = '';
    (verb.phrases || []).forEach(function (p, i) {
      const li = document.createElement('li');
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'play-mini';
      btn.setAttribute('aria-label', 'Play phrase ' + (i + 1));
      btn.innerHTML = playIcon();
      btn.addEventListener('click', function () {
        unlockAudio();
        if (p.audio_url) {
          new Audio(p.audio_url).play().catch(function () { playText(p.fr); });
        } else playText(p.fr);
      });
      const text = document.createElement('div');
      text.innerHTML = '<p class="fr"></p><p class="en"></p>';
      text.querySelector('.fr').textContent = p.fr;
      text.querySelector('.en').textContent = p.en + (p.tense && verb.tense === 'mixed' ? ' · ' + P.tenseLabel(p.tense) : '');
      const row = document.createElement('div');
      row.className = 'row';
      row.appendChild(text);
      row.appendChild(btn);
      li.appendChild(row);
      ul.appendChild(li);
    });
    const verbItems = P.listPracticeItems(state, today, { scope: 'verb' });
    if ($('btn-verb-speak')) $('btn-verb-speak').disabled = verbItems.length === 0;
    if ($('btn-verb-dictation')) $('btn-verb-dictation').disabled = verbItems.length === 0;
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
    if (state.session && !state.session.finished && state.session.today === today && state.session.queue && state.session.queue.length) {
      session = state.session;
    } else {
      session = P.buildSession(state, today);
      state.session = session;
      save();
    }
    if (!session.queue.length) {
      toast('Nothing due just now.');
      goHome();
      return;
    }
    showCard();
    show('review');
  }

  function showCard() {
    const id = P.currentItem(session);
    if (!id) {
      finishSession();
      return;
    }
    const card = (session.practiceCards && session.practiceCards[id]) || state.cards[id];
    if (!card) { finishSession(); return; }
    refreshVoice();
    let mode = (card.type === 'verb-gap' || card.type === 'vocab-gap')
      ? 'type'
      : P.pickMode(card, state.settings, session.index, { hasFrenchVoice: audio.hasFrenchVoice === true });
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
    const label = (card.type === 'verb-gap' || card.type === 'vocab-gap') ? 'gap' : mode;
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
      auto = P.checkCard(card, given);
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
    if (session && session.practice) {
      P.applyPracticeResult(session, current.card.id, correct);
      P.advance(session);
      current = null;
      if (session.finished || !P.currentItem(session)) finishSession();
      else showCard();
      return;
    }
    const oldDay = session && session.today;
    const rolled = syncToday({ keepSession: true }) || (oldDay && oldDay !== today);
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
      if (!session.practice) {
        P.completeDay(state, today, false);
        state.session = null;
        save();
      }
    }
    renderDone();
    show('done');
  }

  function renderDone() {
    const sum = P.sessionSummary(session);
    const isPractice = !!(session && session.practice);
    $('done-title').textContent = isPractice ? 'Practice finished' : 'That’s all for now';
    let summary;
    if (!sum.cards) {
      summary = 'You practised 0 cards.';
    } else {
      summary = 'You practised ' + sum.cards + ' card' + (sum.cards === 1 ? '' : 's');
      summary += ' · ' + sum.rightFirst + ' right first time';
      if (sum.missed) summary += ', ' + sum.missed + ' missed';
      summary += '.';
    }
    if (isPractice) summary += ' This did not count towards today’s reviews.';
    $('done-summary').textContent = summary;
    const streak = P.currentStreak(state, today);
    $('done-streak').textContent = (!isPractice && streak)
      ? ('Streak: ' + streak + ' day' + (streak === 1 ? '' : 's'))
      : (isPractice ? 'Optional practice — your streak and caps are unchanged.' : '');
    if ($('done-mastered')) {
      const masteredNow = P.masteredCount(state);
      $('done-mastered').textContent = masteredNow ? ('Mastered: ' + masteredNow) : '';
    }
    const missed = isPractice ? [] : P.frequentlyMissed(state, session, today);
    const section = $('amelie-section');
    const list = $('missed-list');
    list.innerHTML = '';
    if (!missed.length) {
      section.hidden = true;
    } else {
      section.hidden = false;
      missed.forEach(function (m) {
        const li = document.createElement('li');
        li.innerHTML = '<p class="fr"></p><p class="en"></p>';
        li.querySelector('.fr').textContent = m.fr || '';
        li.querySelector('.en').textContent = m.en || '';
        list.appendChild(li);
      });
    }
  }

  function renderSettings() {
    updateUndoImportButton();
    $('set-reviews').value = state.settings.reviewLimit;
    $('set-new').value = state.settings.newLimit;
    $('lessons-status').hidden = true;
  }

  function readLimits() {
    const r = parseInt($('set-reviews').value, 10);
    const n = parseInt($('set-new').value, 10);
    if (Number.isFinite(r)) state.settings.reviewLimit = P.normaliseReviewLimit(r);
    state.settings.newLimit = P.normaliseNewLimit(n);
    if ($('set-reviews')) $('set-reviews').value = state.settings.reviewLimit;
    if ($('set-new')) $('set-new').value = state.settings.newLimit;
    save();
  }

  /* ---------------- events ---------------- */

  $('btn-back').addEventListener('click', function () {
    unlockAudio();
    if (view === 'review' && session && !session.practice) {
      state.session = session;
      save();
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
  $('btn-verb-practise').addEventListener('click', startOrContinue);
  if ($('btn-home-speak')) $('btn-home-speak').addEventListener('click', function () { startPractice('speak', 'home'); });
  if ($('btn-home-dictation')) $('btn-home-dictation').addEventListener('click', function () { startPractice('dictation', 'home'); });
  if ($('btn-verb-speak')) $('btn-verb-speak').addEventListener('click', function () { startPractice('speak', 'verb'); });
  if ($('btn-verb-dictation')) $('btn-verb-dictation').addEventListener('click', function () { startPractice('dictation', 'verb'); });
  if ($('btn-revise-mastered')) $('btn-revise-mastered').addEventListener('click', function () { startPractice('mastered', 'mastered'); });
  $('btn-skip').addEventListener('click', function () {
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

  ['set-reviews', 'set-new'].forEach(function (id) {
    if ($(id)) $(id).addEventListener('change', readLimits);
  });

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
    const parsed = P.parseProgress(raw);
    if (!parsed.ok) {
      toast(parsed.error);
      return Promise.resolve(false);
    }
    const message = 'Replace your current progress (' + describeState(state) + ') with this file (' + describeState(parsed.state) + ')?';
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

  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible') syncToday();
  });
  window.addEventListener('pageshow', function () { syncToday(); });
  window.addEventListener('focus', function () { syncToday(); });

  /* ---------------- boot ---------------- */

  state = loadState();
  today = liveToday();

  function boot() {
    window.__pratique = {
      ready: true,
      get today() { return today; },
      state: function () { return state; },
      save: save,
      show: show,
      renderHome: renderHome,
      renderVerb: renderVerb,
      renderSettings: renderSettings,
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
      show('home');
      updateUndoImportButton();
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
