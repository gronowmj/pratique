/* Pratique – core engine (no DOM). Works in the browser and in Node. */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.Pratique = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const VERSION = 1;
  const STORAGE_KEY = 'pratique.progress.v1';
  const STORAGE_BACKUP_KEY = 'pratique.progress.backup.v1';
  const STORAGE_RAW_BACKUP_KEY = 'pratique.progress.raw-backup.v1';
  const TIMEZONE = 'Europe/London';
  const INTERVALS = { 1: 1, 2: 2, 3: 4, 4: 8, 5: 16 };
  const DEFAULT_REVIEW_LIMIT = 20;
  const DEFAULT_NEW_LIMIT = 5;
  const NEW_LIMIT_MAX = 20;

  function normaliseReviewLimit(value) {
    const n = Number(value);
    if (!Number.isFinite(n)) return DEFAULT_REVIEW_LIMIT;
    return Math.max(1, Math.min(80, Math.floor(n)));
  }

  function normaliseNewLimit(value) {
    const n = Number(value);
    if (!Number.isFinite(n)) return DEFAULT_NEW_LIMIT;
    return Math.max(0, Math.min(NEW_LIMIT_MAX, Math.floor(n)));
  }
  const MAX_REQUEUES = 2;

  const TENSE_ALIASES = {
    present: 'present',
    présent: 'present',
    present_tense: 'present',
    passe_compose: 'passe_compose',
    'passe-compose': 'passe_compose',
    'passe compose': 'passe_compose',
    'passé composé': 'passe_compose',
    'passé-composé': 'passe_compose',
    'passe composé': 'passe_compose',
    'passé compose': 'passe_compose',
    pc: 'passe_compose',
    imparfait: 'imparfait',
    imperfect: 'imparfait',
    futur: 'futur',
    future: 'futur',
    'futur simple': 'futur',
    'future simple': 'futur',
    conditionnel: 'conditionnel',
    conditional: 'conditionnel',
    'conditionnel présent': 'conditionnel',
    'conditionnel present': 'conditionnel'
  };

  const TENSE_LABELS = {
    present: 'présent',
    passe_compose: 'passé composé',
    imparfait: 'imparfait',
    futur: 'futur',
    conditionnel: 'conditionnel',
    mixed: 'mixed'
  };

  const WEEKDAY_TENSE = {
    1: 'present',
    2: 'passe_compose',
    3: 'imparfait',
    4: 'futur',
    5: 'conditionnel',
    6: 'mixed',
    7: 'mixed'
  };

  const ARTICLES = [
    "de l'", "de l’", 'de la ', 'des ', 'du ',
    'les ', 'une ', 'un ', 'le ', 'la ',
    "l'", "l’", "d'", "d’", 'de '
  ];

  const AUX = [
    'ai', 'as', 'a', 'avons', 'avez', 'ont',
    'suis', 'es', 'est', 'sommes', 'êtes', 'sont'
  ];

  const IRREGULAR_FORMS = {
    faire: {
      present: ['fais', 'fait', 'faisons', 'faites', 'font'],
      passe_compose: ['fait'],
      imparfait: ['faisais', 'faisait', 'faisions', 'faisiez', 'faisaient'],
      futur: ['ferai', 'feras', 'fera', 'ferons', 'ferez', 'feront'],
      conditionnel: ['ferais', 'ferait', 'ferions', 'feriez', 'feraient']
    },
    prendre: {
      present: ['prends', 'prend', 'prenons', 'prenez', 'prennent'],
      passe_compose: ['pris', 'prise', 'prises'],
      imparfait: ['prenais', 'prenait', 'prenions', 'preniez', 'prenaient'],
      futur: ['prendrai', 'prendras', 'prendra', 'prendrons', 'prendrez', 'prendront'],
      conditionnel: ['prendrais', 'prendrait', 'prendrions', 'prendriez', 'prendraient']
    },
    aller: {
      present: ['vais', 'vas', 'va', 'allons', 'allez', 'vont'],
      passe_compose: ['allé', 'allée', 'allés', 'allées'],
      imparfait: ['allais', 'allait', 'allions', 'alliez', 'allaient'],
      futur: ['irai', 'iras', 'ira', 'irons', 'irez', 'iront'],
      conditionnel: ['irais', 'irait', 'irions', 'iriez', 'iraient']
    },
    être: {
      present: ['suis', 'es', 'est', 'sommes', 'êtes', 'sont'],
      passe_compose: ['été'],
      imparfait: ['étais', 'était', 'étions', 'étiez', 'étaient'],
      futur: ['serai', 'seras', 'sera', 'serons', 'serez', 'seront'],
      conditionnel: ['serais', 'serait', 'serions', 'seriez', 'seraient']
    },
    avoir: {
      present: ['ai', 'as', 'a', 'avons', 'avez', 'ont'],
      passe_compose: ['eu', 'eue', 'eus', 'eues'],
      imparfait: ['avais', 'avait', 'avions', 'aviez', 'avaient'],
      futur: ['aurai', 'auras', 'aura', 'aurons', 'aurez', 'auront'],
      conditionnel: ['aurais', 'aurait', 'aurions', 'auriez', 'auraient']
    },
    venir: {
      present: ['viens', 'vient', 'venons', 'venez', 'viennent'],
      passe_compose: ['venu', 'venue', 'venus', 'venues'],
      imparfait: ['venais', 'venait', 'venions', 'veniez', 'venaient'],
      futur: ['viendrai', 'viendras', 'viendra', 'viendrons', 'viendrez', 'viendront'],
      conditionnel: ['viendrais', 'viendrait', 'viendrions', 'viendriez', 'viendraient']
    },
    boire: {
      present: ['bois', 'boit', 'buvons', 'buvez', 'boivent'],
      passe_compose: ['bu', 'bue', 'bus', 'bues'],
      imparfait: ['buvais', 'buvait', 'buvions', 'buviez', 'buvaient'],
      futur: ['boirai', 'boiras', 'boira', 'boirons', 'boirez', 'boiront'],
      conditionnel: ['boirais', 'boirait', 'boirions', 'boiriez', 'boiraient']
    }
  };

  /* ---------------- dates (local, YYYY-MM-DD) ---------------- */

  function pad2(n) { return String(n).padStart(2, '0'); }

  function todayISO(now) {
    const d = now instanceof Date ? now : new Date(now == null ? Date.now() : now);
    try {
      const parts = new Intl.DateTimeFormat('en-GB', {
        timeZone: TIMEZONE,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit'
      }).formatToParts(d);
      const v = function (type) {
        const part = parts.find(function (x) { return x.type === type; });
        return part ? part.value : '';
      };
      return v('year') + '-' + v('month') + '-' + v('day');
    } catch (e) {
      return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
    }
  }

  function parseISO(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
    if (!m) throw new Error('Invalid date: ' + iso);
    return { y: +m[1], m: +m[2], d: +m[3] };
  }

  function toISOFromParts(y, m, d) {
    const dt = new Date(y, m - 1, d);
    return `${dt.getFullYear()}-${pad2(dt.getMonth() + 1)}-${pad2(dt.getDate())}`;
  }

  function addDays(iso, n) {
    const p = parseISO(iso);
    return toISOFromParts(p.y, p.m, p.d + n);
  }

  function daysBetween(a, b) {
    const pa = parseISO(a), pb = parseISO(b);
    const da = new Date(pa.y, pa.m - 1, pa.d);
    const db = new Date(pb.y, pb.m - 1, pb.d);
    return Math.round((db - da) / 86400000);
  }

  function weekdayMon1(iso) {
    const p = parseISO(iso);
    const day = new Date(p.y, p.m - 1, p.d).getDay(); // 0=Sun
    return day === 0 ? 7 : day;
  }

  function isoWeekId(iso) {
    const p = parseISO(iso);
    const date = new Date(p.y, p.m - 1, p.d);
    const tmp = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    tmp.setDate(tmp.getDate() + 3 - ((tmp.getDay() + 6) % 7));
    const week1 = new Date(tmp.getFullYear(), 0, 4);
    const week = 1 + Math.round(((tmp - week1) / 86400000 - 3 + ((week1.getDay() + 6) % 7)) / 7);
    return `${tmp.getFullYear()}-W${pad2(week)}`;
  }

  function isoWeeksInYear(year) {
    const y = Number(year);
    if (!Number.isFinite(y)) return 52;
    const id = isoWeekId(y + '-12-28');
    const m = /W(\d+)/.exec(id);
    return m ? Number(m[1]) : 52;
  }

  // 2027-W1 -> 2027-W01. Returns null if the value is not an ISO week id.
  function normaliseWeekId(raw) {
    const m = String(raw || '').trim().match(/^(\d{4})-[Ww](\d{1,2})$/);
    if (!m) return null;
    const year = Number(m[1]);
    const week = Number(m[2]);
    if (week < 1 || week > 53) return null;
    if (week === 53 && isoWeeksInYear(year) !== 53) return null;
    return m[1] + '-W' + pad2(week);
  }

  function compareWeekIds(a, b) {
    const na = normaliseWeekId(a);
    const nb = normaliseWeekId(b);
    const sa = na || String(a || '');
    const sb = nb || String(b || '');
    if (sa < sb) return -1;
    if (sa > sb) return 1;
    return 0;
  }

  function isFutureWeekId(weekId, today) {
    if (!today || !normaliseWeekId(weekId)) return false;
    return compareWeekIds(weekId, isoWeekId(today)) > 0;
  }

  function currentWeekHasVerb(state, today) {
    if (!state || !today) return false;
    const id = isoWeekId(today);
    const weeks = (state.content && state.content.weeks) || {};
    const w = weeks[id] || weeks[normaliseWeekId(id) || id];
    return !!(w && w.verb && w.verb.infinitive);
  }

  function tenseForWeekday(day) {
    return WEEKDAY_TENSE[day] || 'mixed';
  }

  function tenseKey(raw) {
    if (raw == null || raw === '') return null;
    const s = String(raw).trim().toLowerCase().normalize('NFC');
    if (TENSE_ALIASES[s]) return TENSE_ALIASES[s];
    const folded = stripAccents(s).replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (TENSE_ALIASES[folded]) return TENSE_ALIASES[folded];
    if (TENSE_ALIASES[folded.replace(/ /g, '_')]) return TENSE_ALIASES[folded.replace(/ /g, '_')];
    return null;
  }

  function tenseLabel(key) {
    return TENSE_LABELS[key] || key || '';
  }

  const TENSE_TITLES = {
    present: 'Présent',
    passe_compose: 'Passé composé',
    imparfait: 'Imparfait',
    futur: 'Futur',
    conditionnel: 'Conditionnel',
    mixed: 'Mixed'
  };

  const WEEKDAY_SHORT = {
    1: 'Mon',
    2: 'Tue',
    3: 'Wed',
    4: 'Thu',
    5: 'Fri'
  };

  function tenseTitle(key) {
    return TENSE_TITLES[key] || tenseLabel(key) || '';
  }

  function weekdayShort(day) {
    return WEEKDAY_SHORT[day] || '';
  }

  function weekNumberLabel(weekId) {
    const m = /W(\d+)/i.exec(String(weekId || ''));
    return m ? ('Week ' + Number(m[1])) : (weekId || 'Week');
  }

  function archiveWeekLabel(weekId, infinitive) {
    const base = weekNumberLabel(weekId);
    const verb = String(infinitive || '').trim();
    return verb ? (base + ' — ' + verb) : base;
  }

  // How far into a week’s Mon–Fri tenses the learner may see.
  // Past weeks: all five. Future weeks: none. Current week: today’s
  // weekday (1–5), or all five at the weekend.
  function reachedVerbDay(today, weekId) {
    if (!today) return 0;
    const current = isoWeekId(today);
    const id = normaliseWeekId(weekId) || weekId || current;
    const cmp = compareWeekIds(id, current);
    if (cmp < 0) return 5;
    if (cmp > 0) return 0;
    const dow = weekdayMon1(today);
    return dow >= 6 ? 5 : dow;
  }

  function normalizeConjugation(raw) {
    if (raw == null || raw === '') return null;
    if (typeof raw === 'string') {
      const s = raw.trim();
      return s ? s : null;
    }
    if (Array.isArray(raw)) {
      const rows = raw.map(function (item) {
        if (item == null || item === '') return null;
        if (typeof item === 'string') return { pronoun: '', form: item.trim() };
        if (typeof item === 'object') {
          const pronoun = asString(item.pronoun || item.person || item.label || '').trim();
          const form = asString(item.form || item.fr || item.value || '').trim();
          if (!pronoun && !form) return null;
          return { pronoun: pronoun, form: form };
        }
        return null;
      }).filter(Boolean);
      return rows.length ? rows : null;
    }
    if (typeof raw === 'object') {
      const rows = Object.keys(raw).map(function (k) {
        const form = asString(raw[k]).trim();
        if (!form) return null;
        return { pronoun: asString(k).trim(), form: form };
      }).filter(Boolean);
      return rows.length ? rows : null;
    }
    return null;
  }

  /* ---------------- strings / answers ---------------- */

  function stripAccents(s) {
    return String(s || '').normalize('NFD').replace(/\p{M}/gu, '');
  }

  function normaliseApostrophes(s) {
    return String(s || '').replace(/[\u2018\u2019\u02BC\u00B4]/g, "'");
  }

  function basicNormalise(s) {
    return normaliseApostrophes(s)
      .normalize('NFC')
      .trim()
      .replace(/\s+/g, ' ')
      .replace(/[.,;:!?…]+$/g, '')
      .replace(/\s+([.,;:!?])/g, '$1')
      .toLowerCase();
  }

  function looseNormalise(s) {
    return stripAccents(basicNormalise(s))
      .replace(/'/g, '')
      .replace(/[.,;:!?«»""]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  // Commas and full stops are ignored silently; case and spacing too.
  function silentNormalise(s) {
    return normaliseApostrophes(s)
      .normalize('NFC')
      .toLowerCase()
      .replace(/[.,]/g, ' ')
      .replace(/[;:!?…«»""]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function withoutApostrophes(s) {
    return silentNormalise(s).replace(/'/g, '').replace(/\s+/g, ' ').trim();
  }

  function stripLeadingEn(s) {
    return silentNormalise(s).replace(/^(the|a|an|some|to)\s+/, '');
  }

  function isUsageNotePart(part) {
    return /^(used|literally|informal|formal|figurative|literal)\b/i.test(part);
  }

  function splitEnglishAlts(expected) {
    // Every comma, slash or "or"-separated gloss part, except usage notes.
    const out = [];
    String(expected || '').split(/\s+or\s+|[,/]/).forEach(function (part) {
      const t = part.trim();
      if (t && !isUsageNotePart(t)) out.push(t);
    });
    return out;
  }

  const EN_SYNONYM_GROUPS = [
    ['saute', 'sauté', 'fry', 'stir-fry', 'stir fry', 'stirfry'],
    ['inside', 'in', 'in it']
  ];

  function englishSynonyms(s) {
    const key = stripLeadingEn(silentNormalise(s));
    if (!key) return [];
    const out = [key];
    EN_SYNONYM_GROUPS.forEach(function (group) {
      const keys = group.map(function (g) { return stripLeadingEn(silentNormalise(g)); });
      if (keys.indexOf(key) !== -1) {
        keys.forEach(function (k) { if (k && out.indexOf(k) === -1) out.push(k); });
      }
    });
    return out;
  }

  function expandAlts(expected, extras, opts) {
    opts = opts || {};
    let alts = [expected].concat(extras || []).filter(Boolean);
    if (opts.kind === 'gap') {
      alts = [expected];
      if (opts.fullSentence) alts.push(opts.fullSentence);
      (extras || []).forEach(function (e) {
        if (e && e !== expected) {
          // Only allow the full sentence as an extra, not a longer article form.
          if (opts.fullSentence && e === opts.fullSentence) alts.push(e);
        }
      });
      // unique
      const seen = new Set();
      return alts.filter(function (a) {
        const k = silentNormalise(a);
        if (!k || seen.has(k)) return false;
        seen.add(k);
        return true;
      });
    }
    if (opts.kind === 'fr-en' && opts.splitCommas !== false) {
      const more = [];
      alts.forEach(function (a) { more.push.apply(more, splitEnglishAlts(a)); });
      alts = alts.concat(more);
    }
    const seen = new Set();
    return alts.filter(function (a) {
      const k = silentNormalise(a);
      if (!k || seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  }

  function formsToCompare(s, opts) {
    const out = [silentNormalise(s)];
    if (opts && opts.kind === 'fr-en') {
      const stripped = stripLeadingEn(s);
      if (stripped && out.indexOf(stripped) === -1) out.push(stripped);
      englishSynonyms(s).forEach(function (k) {
        if (k && out.indexOf(k) === -1) out.push(k);
      });
    }
    return out;
  }


  // Accent pairs that are different words. A slip here is wrong, not "almost".
  const DISTINCTIVE_ACCENT_KEYS = {
    a: true, du: true, ou: true, la: true, des: true, sur: true,
    peche: true, peches: true, mur: true, murs: true,
    cote: true, cotes: true, tache: true, taches: true,
    jeune: true, jeunes: true, des: true
  };

  const HARMLESS_FINAL_E_ACUTE = {
    cafe: true, ete: true, idee: true, musee: true, bebe: true, cote: true,
    lycee: true, fee: true, pate: true, canape: true, cliche: true, deja: true,
    the: true
  };

  function isAllCapsAnswer(s) {
    const letters = String(s || '').replace(/[^\p{L}]/gu, '');
    return letters.length > 0 && letters === letters.toUpperCase();
  }

  function isParticiplePresentPair(a, b) {
    const x = String(a || '').toLowerCase();
    const y = String(b || '').toLowerCase();
    if (!x || !y || x === y) return false;
    function stemPart(t) {
      const m = t.match(/^(.*)é(e)?s?$/);
      return m ? stripAccents(m[1]) : null;
    }
    function stemPres(t) {
      if (/é(e)?s?$/.test(t)) return null;
      if (/e$/.test(t)) return stripAccents(t.slice(0, -1));
      return null;
    }
    function pair(p, q) {
      const sp = stemPart(p);
      const sq = stemPres(q);
      if (sp === null || sq === null || sp !== sq) return false;
      const key = stripAccents(p).replace(/s$/, '');
      const keyQ = stripAccents(q);
      if (HARMLESS_FINAL_E_ACUTE[key] || HARMLESS_FINAL_E_ACUTE[keyQ]) return false;
      return true;
    }
    return pair(x, y) || pair(y, x);
  }

  function distinctiveAccentConflict(expected, given, alts) {
    const candidates = [expected].concat(alts || []).filter(Boolean);
    function tokens(s) {
      return silentNormalise(s).replace(/'/g, '').split(/\s+/).filter(Boolean);
    }
    const got = tokens(given);
    const allCaps = isAllCapsAnswer(given);
    const rawStart = String(given || '').trim().charAt(0);
    const initialUnaccentedAOU = /^[AOU]$/.test(rawStart);
    for (let i = 0; i < candidates.length; i++) {
      const exp = tokens(candidates[i]);
      if (stripAccents(exp.join(' ')) !== stripAccents(got.join(' '))) continue;
      if (exp.length !== got.length) continue;
      let conflict = false;
      let accentDiff = false;
      for (let t = 0; t < exp.length; t++) {
        if (exp[t] === got[t]) continue;
        if (stripAccents(exp[t]) !== stripAccents(got[t])) { conflict = true; break; }
        accentDiff = true;
        if (isParticiplePresentPair(exp[t], got[t])) { conflict = true; break; }
        const key = stripAccents(exp[t]).replace(/'/g, '');
        if (DISTINCTIVE_ACCENT_KEYS[key]) {
          // Sentence-initial A/O/U stays a harmless slip; all-caps answers do not skip the check.
          const waived = !allCaps && initialUnaccentedAOU && t === 0 && /^(a|ou|u)$/.test(key);
          if (!waived) { conflict = true; break; }
        }
      }
      if (!conflict && (accentDiff || exp.join(' ') !== got.join(' '))) return false;
      if (!conflict) return false;
    }
    return true;
  }

  function checkAnswer(expected, given, extras, opts) {
    opts = opts || {};
    const got = String(given == null ? '' : given);
    if (!got.trim()) return { correct: false, flag: null };
    const alts = expandAlts(expected, extras, opts);
    const gotForms = formsToCompare(got, opts);

    function anyMatch(transform) {
      for (let i = 0; i < alts.length; i++) {
        const expForms = formsToCompare(alts[i], opts).map(transform);
        for (let g = 0; g < gotForms.length; g++) {
          if (expForms.indexOf(transform(gotForms[g])) !== -1) return true;
        }
      }
      return false;
    }

    const ident = function (s) { return s; };
    if (anyMatch(ident)) return { correct: true, flag: null };
    // Drop apostrophes only; do not delete spaces (that would accept "jefais").
    if (anyMatch(function (s) { return s.replace(/'/g, '').replace(/\s+/g, ' ').trim(); })) {
      return { correct: true, flag: 'apostrophe' };
    }
    if (anyMatch(function (s) { return stripAccents(s.replace(/'/g, '')).replace(/\s+/g, ' ').trim(); })) {
      if (!distinctiveAccentConflict(expected, given, alts)) {
        return { correct: true, flag: 'accents' };
      }
    }
    return { correct: false, flag: null };
  }

  function checkCard(card, given) {
    if (!card) return { correct: false, flag: null };
    const kind = card.type === 'vocab-fr-en' ? 'fr-en'
      : (card.type === 'verb-gap' || card.type === 'vocab-gap') ? 'gap'
      : 'default';
    const full = card.type === 'vocab-gap' ? (card.example_fr || card.fr) : card.fr;
    return checkAnswer(card.expected, given, card.expectedAlts, { kind: kind, fullSentence: full });
  }

  /* ---------------- gap finding ---------------- */

  function isWordChar(c) {
    return !!c && /\p{L}|\p{N}/u.test(c);
  }

  function foldMap(s) {
    const original = String(s || '');
    let folded = '';
    const map = [];
    for (let i = 0; i < original.length; i++) {
      let ch = original[i];
      if (/[\u2018\u2019\u02BC\u00B4]/.test(ch)) ch = "'";
      const base = ch.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
      if (!base) continue;
      for (const b of base) {
        folded += b;
        map.push(i);
      }
    }
    return { folded, map, original };
  }

  function findMatch(haystack, needle) {
    if (!haystack || !needle) return null;
    const H = foldMap(haystack);
    const n = foldMap(needle).folded;
    if (!n) return null;
    let from = 0;
    while (from <= H.folded.length - n.length) {
      const i = H.folded.indexOf(n, from);
      if (i < 0) return null;
      const before = i === 0 || !isWordChar(H.folded[i - 1]);
      const afterIdx = i + n.length;
      const after = afterIdx >= H.folded.length || !isWordChar(H.folded[afterIdx]);
      if (before && after) {
        const start = H.map[i];
        const end = afterIdx < H.map.length ? H.map[afterIdx] : haystack.length;
        return { start, end, text: haystack.slice(start, end) };
      }
      from = i + 1;
    }
    return null;
  }

  function stripLeadingArticle(fr) {
    const s = String(fr || '').trim();
    const folded = foldMap(s);
    for (const art of ARTICLES) {
      const a = foldMap(art).folded;
      if (a && folded.folded.startsWith(a)) {
        const idx = a.length < folded.map.length ? folded.map[a.length] : s.length;
        return s.slice(idx).trim();
      }
    }
    return s;
  }

  function findVocabGap(exampleFr, vocabFr) {
    if (!exampleFr || !vocabFr) return null;
    const candidates = [String(vocabFr).trim()];
    const rest = stripLeadingArticle(vocabFr);
    if (rest && rest !== vocabFr.trim()) candidates.push(rest);
    let best = null;
    for (const c of candidates) {
      const m = findMatch(exampleFr, c);
      if (m && (!best || (m.end - m.start) > (best.end - best.start))) best = m;
    }
    if (!best) return null;
    return {
      display: exampleFr.slice(0, best.start) + '_____' + exampleFr.slice(best.end),
      answer: exampleFr.slice(best.start, best.end),
      start: best.start,
      end: best.end
    };
  }

  function regularForms(infinitive) {
    const inf = String(infinitive || '').toLowerCase();
    const forms = [inf];
    if (inf.endsWith('er') && inf.length > 2) {
      const stem = inf.slice(0, -2);
      forms.push(stem + 'e', stem + 'es', stem + 'ons', stem + 'ez', stem + 'ent');
      forms.push(stem + 'é', stem + 'ée', stem + 'és', stem + 'ées');
      forms.push(stem + 'ais', stem + 'ait', stem + 'ions', stem + 'iez', stem + 'aient');
      forms.push(stem + 'erai', stem + 'eras', stem + 'era', stem + 'erons', stem + 'erez', stem + 'eront');
      forms.push(stem + 'erais', stem + 'erait', stem + 'erions', stem + 'eriez', stem + 'eraient');
      forms.push(stem + 'ant');
    } else if (inf.endsWith('ir') && inf.length > 2) {
      const stem = inf.slice(0, -2);
      forms.push(stem + 'is', stem + 'it', stem + 'issons', stem + 'issez', stem + 'issent');
      forms.push(stem + 'i', stem + 'ie', stem + 'is', stem + 'ies');
      forms.push(stem + 'issais', stem + 'issait', stem + 'issions', stem + 'issiez', stem + 'issaient');
      forms.push(stem + 'irai', stem + 'iras', stem + 'ira', stem + 'irons', stem + 'irez', stem + 'iront');
      forms.push(stem + 'irais', stem + 'irait', stem + 'irions', stem + 'iriez', stem + 'iraient');
    } else if (inf.endsWith('re') && inf.length > 2) {
      const stem = inf.slice(0, -2);
      forms.push(stem + 's', stem, stem + 'ons', stem + 'ez', stem + 'ent');
      forms.push(stem + 'u', stem + 'ue', stem + 'us', stem + 'ues');
      forms.push(stem + 'ais', stem + 'ait', stem + 'ions', stem + 'iez', stem + 'aient');
      forms.push(stem + 'rai', stem + 'ras', stem + 'ra', stem + 'rons', stem + 'rez', stem + 'ront');
      forms.push(stem + 'rais', stem + 'rait', stem + 'rions', stem + 'riez', stem + 'raient');
    }
    return forms;
  }

  function formsForVerb(infinitive, tense) {
    const inf = String(infinitive || '').toLowerCase().trim();
    const table = IRREGULAR_FORMS[inf];
    const out = [];
    if (table) {
      if (tense && table[tense]) out.push.apply(out, table[tense]);
      Object.keys(table).forEach(function (k) { out.push.apply(out, table[k]); });
    }
    out.push.apply(out, regularForms(inf));
    out.push(inf);
    const seen = new Set();
    return out.filter(function (f) {
      const k = looseNormalise(f);
      if (!k || seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  }

  function findVerbGap(phraseFr, infinitive, tense) {
    if (!phraseFr || !infinitive) return null;
    const tenseKey_ = tenseKey(tense) || tense;
    const forms = formsForVerb(infinitive, tenseKey_);
    // Prefer auxiliary + participle for passé composé
    let best = null;
    if (tenseKey_ === 'passe_compose') {
      for (const aux of AUX) {
        for (const part of forms) {
          const m = findMatch(phraseFr, aux + ' ' + part);
          if (m && (!best || (m.end - m.start) > (best.end - best.start))) best = m;
        }
      }
    }
    if (!best) {
      for (const form of forms) {
        const m = findMatch(phraseFr, form);
        if (!m) continue;
        // Prefer the conjugated form over the bare infinitive if both exist
        const isInf = looseNormalise(form) === looseNormalise(infinitive);
        const score = (m.end - m.start) + (isInf ? 0 : 10);
        const bestScore = best ? (best.end - best.start) + (best._inf ? 0 : 10) : -1;
        if (score > bestScore) {
          best = m;
          best._inf = isInf;
        }
      }
    }
    if (!best) return null;
    delete best._inf;
    return {
      display: phraseFr.slice(0, best.start) + '_____' + phraseFr.slice(best.end),
      answer: phraseFr.slice(best.start, best.end),
      start: best.start,
      end: best.end
    };
  }

  /* ---------------- content import ---------------- */

  function asString(v) {
    if (v == null) return '';
    return String(v);
  }

  function slug(s) {
    return looseNormalise(s).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48) || 'x';
  }

  function normalizeWeek(raw) {
    if (!raw || typeof raw !== 'object') throw new Error('Week content must be an object');
    let weekId = asString(raw.week_id).trim();
    if (!weekId) throw new Error('Missing week_id');
    const padded = normaliseWeekId(weekId);
    if (padded) weekId = padded;
    else if (!/^sample/i.test(weekId)) {
      const loose = weekId.match(/^(\d{4})-[Ww](\d{1,2})$/);
      if (loose && Number(loose[2]) === 53) {
        throw new Error(loose[1] + ' has no week 53');
      }
      throw new Error('week_id must be in YYYY-Www form (e.g. 2027-W01)');
    }
    const week = { week_id: weekId, verb: null, vocab: [] };
    if (raw.verb && typeof raw.verb === 'object') {
      week.verb = {
        infinitive: asString(raw.verb.infinitive).trim(),
        english: asString(raw.verb.english).trim(),
        tenses: []
      };
      const tenses = Array.isArray(raw.verb.tenses) ? raw.verb.tenses : [];
      tenses.forEach(function (t) {
        if (!t || typeof t !== 'object') return;
        const key = tenseKey(t.tense);
        const day = Number(t.day);
        const phrases = Array.isArray(t.phrases) ? t.phrases : [];
        week.verb.tenses.push({
          tense: key || asString(t.tense).trim() || null,
          day: Number.isFinite(day) ? day : null,
          rule_note: t.rule_note == null ? '' : asString(t.rule_note),
          conjugation: normalizeConjugation(t.conjugation || t.conjugations || t.table || t.forms),
          phrases: phrases.map(function (p) {
            if (!p || typeof p !== 'object') return null;
            return {
              fr: asString(p.fr).trim(),
              en: asString(p.en).trim(),
              audio_url: p.audio_url == null || p.audio_url === '' ? null : asString(p.audio_url)
            };
          }).filter(function (p) { return p && (p.fr || p.en); })
        });
      });
    }
    const vocab = Array.isArray(raw.vocab) ? raw.vocab : [];
    week.vocab = vocab.map(function (v, i) {
      if (!v || typeof v !== 'object') return null;
      const id = asString(v.id).trim() || (weekId + '-vocab-' + (i + 1));
      return {
        id: id,
        fr: asString(v.fr).trim(),
        en: asString(v.en).trim(),
        pos: v.pos == null ? '' : asString(v.pos).trim(),
        gender: v.gender == null || v.gender === '' ? null : asString(v.gender).trim(),
        example_fr: v.example_fr == null ? '' : asString(v.example_fr).trim(),
        example_en: v.example_en == null ? '' : asString(v.example_en).trim(),
        lesson_date: v.lesson_date == null ? null : asString(v.lesson_date).trim() || null,
        audio_url: v.audio_url == null || v.audio_url === '' ? null : asString(v.audio_url)
      };
    }).filter(function (v) { return v && (v.fr || v.en); });
    if (raw._sample) week._sample = true;
    return week;
  }

  function inspectWeek(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return { ok: false, error: 'Week content must be an object.' };
    }
    if (!asString(raw.week_id).trim()) {
      return { ok: false, error: 'Missing week_id.' };
    }
    let week;
    try {
      week = normalizeWeek(raw);
    } catch (e) {
      return { ok: false, error: e.message || 'Could not read that week.' };
    }
    const hasVerb = !!(week.verb && week.verb.infinitive);
    const hasVocab = !!(week.vocab && week.vocab.length);
    if (!hasVerb && !hasVocab) {
      return { ok: false, error: 'A week needs a verb or some vocab.' };
    }
    return { ok: true, week: week };
  }

  function nounDisplay(fr, pos, gender) {
    return fr;
  }

  function isNearlyWholeSentenceGap(exampleFr, gap) {
    if (!exampleFr || !gap) return false;
    const leftover = (exampleFr.slice(0, gap.start) + exampleFr.slice(gap.end))
      .replace(/[\s.,;:!?…'«»"]+/g, '');
    const answer = String(gap.answer || '').replace(/[\s.,;:!?…'«»"]+/g, '');
    if (!answer) return false;
    if (leftover.length <= 5 && answer.length >= 12) return true;
    const compact = exampleFr.replace(/\s+/g, '');
    return answer.length >= compact.length * 0.7;
  }

  function isPhrasePos(pos) {
    const s = String(pos || '').toLowerCase().trim();
    return s === 'phrase' || s === 'expression' || s === 'idiom';
  }

  function posNote(v) {
    const bits = [];
    if (v.pos) bits.push(v.pos);
    if (v.gender === 'f' || v.gender === 'feminine') bits.push('feminine');
    if (v.gender === 'm' || v.gender === 'masculine') bits.push('masculine');
    return bits.join(', ');
  }

  function cardsFromWeek(week) {
    const w = week.week_id ? week : normalizeWeek(week);
    const cards = [];
    if (w.verb && w.verb.infinitive) {
      (w.verb.tenses || []).forEach(function (t) {
        (t.phrases || []).forEach(function (p, i) {
          if (!p.fr && !p.en) return;
          const base = w.week_id + ':verb:' + (t.tense || 'x') + ':' + slug(p.fr || p.en || String(i));
          cards.push({
            id: base + ':production',
            sourceId: base,
            week_id: w.week_id,
            type: 'verb-production',
            tense: t.tense,
            infinitive: w.verb.infinitive,
            verbEnglish: w.verb.english,
            prompt: p.en,
            promptNote: tenseLabel(t.tense),
            expected: p.fr,
            fr: p.fr,
            en: p.en,
            audioText: p.fr,
            audio_url: p.audio_url
          });
          const gap = findVerbGap(p.fr, w.verb.infinitive, t.tense);
          if (gap) {
            cards.push({
              id: base + ':gap',
              sourceId: base,
              week_id: w.week_id,
              type: 'verb-gap',
              tense: t.tense,
              infinitive: w.verb.infinitive,
              verbEnglish: w.verb.english,
              prompt: p.en,
              promptNote: tenseLabel(t.tense) + ' · gap-fill',
              expected: gap.answer,
              expectedAlts: [p.fr, gap.answer],
              gapSentence: gap.display,
              fr: p.fr,
              en: p.en,
              audioText: p.fr,
              audio_url: p.audio_url
            });
          }
          // Listen-and-type is an optional practice drill, not an SRS card.
        });
      });
    }
    (w.vocab || []).forEach(function (v) {
      if (!v.fr && !v.en) return;
      const note = posNote(v);
      cards.push({
        id: v.id + ':en-fr',
        sourceId: v.id,
        week_id: w.week_id,
        type: 'vocab-en-fr',
        prompt: v.en,
        promptNote: note,
        expected: nounDisplay(v.fr, v.pos, v.gender),
        fr: v.fr,
        en: v.en,
        pos: v.pos,
        gender: v.gender,
        example_fr: v.example_fr,
        example_en: v.example_en,
        audioText: v.fr,
        audio_url: v.audio_url
      });
      if (!isPhrasePos(v.pos)) {
        cards.push({
          id: v.id + ':fr-en',
          sourceId: v.id,
          week_id: w.week_id,
          type: 'vocab-fr-en',
          prompt: nounDisplay(v.fr, v.pos, v.gender),
          promptNote: note,
          expected: v.en,
          fr: v.fr,
          en: v.en,
          pos: v.pos,
          gender: v.gender,
          example_fr: v.example_fr,
          example_en: v.example_en,
          audioText: v.fr,
          audio_url: v.audio_url
        });
      }
      const gap = findVocabGap(v.example_fr, v.fr);
      if (gap && !isNearlyWholeSentenceGap(v.example_fr, gap)) {
        cards.push({
          id: v.id + ':gap',
          sourceId: v.id,
          week_id: w.week_id,
          type: 'vocab-gap',
          prompt: v.example_en || v.en,
          promptNote: 'gap-fill',
          expected: gap.answer,
          expectedAlts: v.example_fr ? [v.example_fr] : [],
          gapSentence: gap.display,
          fr: v.fr,
          en: v.en,
          pos: v.pos,
          gender: v.gender,
          example_fr: v.example_fr,
          example_en: v.example_en,
          audioText: v.example_fr || v.fr,
          audio_url: v.audio_url
        });
      }
      // Listen-and-type is an optional practice drill, not an SRS card.
    });
    return cards;
  }

  const CONTENT_FIELDS = [
    'sourceId', 'week_id', 'type', 'tense', 'infinitive', 'verbEnglish',
    'prompt', 'promptNote', 'expected', 'expectedAlts', 'gapSentence',
    'fr', 'en', 'pos', 'gender', 'example_fr', 'example_en', 'audioText', 'audio_url'
  ];

  function freshSchedule() {
    return {
      box: 1,
      due: null,
      introduced: null,
      lastReviewed: null,
      rightCount: 0,
      wrongCount: 0,
      lapses: 0,
      pending: true
    };
  }

  function emptyState() {
    return {
      version: VERSION,
      content: { weeks: {} },
      cards: {},
      streak: { count: 0, lastActiveDate: null, skips: {} },
      settings: {
        reviewLimit: DEFAULT_REVIEW_LIMIT,
        newLimit: DEFAULT_NEW_LIMIT
      },
      history: {},
      session: null,
      practice: { weeks: {} }
    };
  }

  function applyCardContent(card, template) {
    CONTENT_FIELDS.forEach(function (k) {
      if (Object.prototype.hasOwnProperty.call(template, k)) card[k] = template[k];
    });
    return card;
  }

  function lastStoredVerb(state) {
    const ids = Object.keys((state.content && state.content.weeks) || {}).sort(compareWeekIds);
    for (let i = ids.length - 1; i >= 0; i--) {
      const w = state.content.weeks[ids[i]];
      if (w && w.verb && w.verb.infinitive) return w.verb;
    }
    return null;
  }

  function mergeWeek(state, raw) {
    const week = normalizeWeek(raw);
    const prev = state.content.weeks[week.week_id];
    if (!(week.verb && week.verb.infinitive)) {
      const keep = (prev && prev.verb && prev.verb.infinitive) ? prev.verb : lastStoredVerb(state);
      if (keep) week.verb = keep;
    }
    state.content.weeks[week.week_id] = week;
    const templates = cardsFromWeek(week);
    templates.forEach(function (t) {
      if (state.cards[t.id]) {
        applyCardContent(state.cards[t.id], t);
      } else {
        state.cards[t.id] = Object.assign({ id: t.id }, t, freshSchedule());
      }
    });
    return {
      week_id: week.week_id,
      added: templates.filter(function (t) { return !prev || !cardExisted(prev, t); }).length,
      cards: templates.length,
      updated: !!prev
    };
  }

  function cardExisted(prevWeek, template) {
    // After merge, presence in state is what matters; this is only for the summary.
    return false;
  }

  function weeksNotYetImported(state, indexJson) {
    const weeks = (indexJson && indexJson.weeks) || [];
    const imported = {};
    Object.keys((state.content && state.content.weeks) || {}).forEach(function (id) {
      imported[id] = true;
      const n = normaliseWeekId(id);
      if (n) imported[n] = true;
    });
    return weeks.filter(function (w) {
      const id = w.week_id || w.weekId;
      if (!id) return false;
      const n = normaliseWeekId(id) || id;
      return !imported[n] && !imported[id];
    });
  }

  /* ---------------- scheduling ---------------- */

  function isDue(card, today) {
    if (!card || card.pending || !card.introduced || card.retired) return false;
    if (!card.due) return true;
    return card.due <= today;
  }

  function isPriorityReview(card) {
    return !!card && !card.retired && (card.box || 1) === 1;
  }

  function compareDueOldestFirst(a, b) {
    const ad = a.due || '';
    const bd = b.due || '';
    if (ad !== bd) {
      if (!ad) return -1;
      if (!bd) return 1;
      return ad < bd ? -1 : 1;
    }
    if ((a.box || 1) !== (b.box || 1)) return (a.box || 1) - (b.box || 1);
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  }

  function typeFamily(type) {
    if (type === 'verb-production' || type === 'verb-gap' || type === 'verb-dictation' || type === 'verb-speak') return 'verb';
    if (type === 'vocab-en-fr') return 'vocab-en-fr';
    if (type === 'vocab-fr-en') return 'vocab-fr-en';
    if (type === 'vocab-gap') return 'vocab-gap';
    if (type === 'vocab-dictation' || type === 'verb-dictation') return 'dictation';
    if (type === 'vocab-speak' || type === 'verb-speak') return 'speak';
    return type || 'other';
  }

  function newPriority(card) {
    // Production before other verb work; English→French before gaps and FR→EN.
    switch (card.type) {
      case 'verb-production': return 0;
      case 'verb-gap': return 1;
      case 'vocab-en-fr': return 2;
      case 'vocab-gap': return 3;
      case 'vocab-fr-en': return 4;
      default: return 5;
    }
  }

  function tenseDayNum(card) {
    if (card && card.tense && WEEKDAY_TENSE) {
      for (const k in WEEKDAY_TENSE) {
        if (WEEKDAY_TENSE[k] === card.tense) return Number(k);
      }
    }
    const order = { present: 1, passe_compose: 2, imparfait: 3, futur: 4, conditionnel: 5 };
    return (card && order[card.tense]) || 9;
  }

  function isPrimaryNewType(type) {
    return type === 'vocab-en-fr' || type === 'verb-production';
  }

  function primaryCardId(card) {
    if (!card) return null;
    if (isPrimaryNewType(card.type)) return card.id;
    if (card.type === 'verb-gap' || card.type === 'verb-dictation' || card.type === 'verb-speak') {
      return (card.sourceId ? card.sourceId + ':production' : card.id.replace(/:(gap|dictation|speak)$/, ':production'));
    }
    if (card.type === 'vocab-gap' || card.type === 'vocab-fr-en' || card.type === 'vocab-dictation' || card.type === 'vocab-speak') {
      return (card.sourceId || '') + ':en-fr';
    }
    return null;
  }

  function secondaryRank(card) {
    if (!card) return -1;
    if (card.type === 'vocab-gap' || card.type === 'verb-gap') return 0;
    if (card.type === 'vocab-fr-en') return 1;
    return -1;
  }

  function cardActiveInSettings(state, card) {
    if (!card || card.retired) return false;
    // Say-it and listen-and-type are practice drills, never SRS reviews.
    if (card.type === 'verb-speak' || card.type === 'vocab-speak') return false;
    if (card.type === 'verb-dictation' || card.type === 'vocab-dictation') return false;
    return true;
  }

  function siblingsInUnlockOrder(state, primary) {
    const pid = primary && primary.id;
    if (!pid) return [];
    return Object.keys(state.cards).map(function (id) { return state.cards[id]; })
      .filter(function (c) {
        return c && c.id !== pid && primaryCardId(c) === pid && secondaryRank(c) >= 0 && cardActiveInSettings(state, c);
      })
      .sort(function (a, b) { return secondaryRank(a) - secondaryRank(b); });
  }

  function secondariesUnlockedOn(state, today) {
    let n = 0;
    Object.keys(state.cards).forEach(function (id) {
      const c = state.cards[id];
      if (c && c.unlockedAsReview && c.introduced === today) n += 1;
    });
    return n;
  }

  function secondaryUnlockRoom(state, today) {
    // Only unlock when today's due queue has spare room under the review cap.
    const limit = normaliseReviewLimit(state && state.settings && state.settings.reviewLimit);
    const dueNow = listDue(state, today).length;
    const already = secondariesUnlockedOn(state, today);
    return Math.max(0, limit - dueNow - already);
  }

  function tryUnlockOneSecondaryForPrimary(state, primary, today) {
    if (!primary || primary.retired || (primary.box || 0) < 3) return null;
    if (secondaryUnlockRoom(state, today) <= 0) return null;
    const sibs = siblingsInUnlockOrder(state, primary);
    for (let i = 0; i < sibs.length; i++) {
      const sib = sibs[i];
      if (sib.introduced || sib.retired) continue;
      if (i > 0) {
        const prev = sibs[i - 1];
        if (!prev.introduced || (prev.rightCount || 0) < 1) return null;
      }
      sib.pending = false;
      sib.introduced = today;
      sib.due = addDays(today, 1);
      sib.box = 1;
      sib.unlockedAsReview = true;
      return sib;
    }
    return null;
  }

  function unlockNextSecondary(state, card, today) {
    if (!card) return null;
    const pid = isPrimaryNewType(card.type) ? card.id : primaryCardId(card);
    if (!pid) return null;
    return tryUnlockOneSecondaryForPrimary(state, state.cards[pid], today);
  }

  function drainSecondaryUnlocks(state, today) {
    const unlocked = [];
    const primaries = Object.keys(state.cards).map(function (id) { return state.cards[id]; })
      .filter(function (c) { return c && isPrimaryNewType(c.type) && (c.box || 0) >= 3; })
      .sort(function (a, b) {
        if (a.introduced && b.introduced && a.introduced !== b.introduced) return a.introduced < b.introduced ? -1 : 1;
        return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
      });
    for (let i = 0; i < primaries.length; i++) {
      if (secondaryUnlockRoom(state, today) <= 0) break;
      const got = tryUnlockOneSecondaryForPrimary(state, primaries[i], today);
      if (got) unlocked.push(got);
    }
    return unlocked;
  }

  function unlockOk(state, card, today) {
    if (!card || isPrimaryNewType(card.type)) return true;
    const pid = primaryCardId(card);
    if (!pid) return true;
    const primary = state.cards[pid];
    if (!primary) return true;
    return (primary.box || 0) >= 3 && (primary.rightCount || 0) >= 1;
  }

  function isTodaysTenseCard(card, today) {
    if (!card || card.type !== 'verb-production') return false;
    const wanted = tenseForWeekday(weekdayMon1(today));
    if (wanted === 'mixed') return true;
    return card.tense === wanted;
  }

  function listDue(state, today) {
    return Object.keys(state.cards).map(function (id) { return state.cards[id]; })
      .filter(function (c) { return c && isDue(c, today) && cardActiveInSettings(state, c); });
  }

  function listNew(state, today) {
    return Object.keys(state.cards).map(function (id) { return state.cards[id]; })
      .filter(function (c) {
        return c && c.pending && !c.introduced && isPrimaryNewType(c.type)
          && !isFutureWeekId(c.week_id, today);
      })
      .sort(function (a, b) {
        const aToday = isTodaysTenseCard(a, today) ? 0 : 1;
        const bToday = isTodaysTenseCard(b, today) ? 0 : 1;
        if (aToday !== bToday) return aToday - bToday;
        const p = newPriority(a) - newPriority(b);
        if (p) return p;
        const td = tenseDayNum(a) - tenseDayNum(b);
        if (td) return td;
        const weeks = compareWeekIds(a.week_id, b.week_id);
        if (weeks) return weeks;
        return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
      });
  }

  function mondayOfIsoWeek(weekId) {
    const m = String(weekId || '').match(/(\d{4})-W(\d{1,2})/i);
    if (!m) return null;
    const year = Number(m[1]);
    const week = Number(m[2]);
    const jan4 = year + '-01-04';
    const week1Monday = addDays(jan4, 1 - weekdayMon1(jan4));
    return addDays(week1Monday, (week - 1) * 7);
  }

  function todaysTenseNew(state, today) {
    const currentWeek = isoWeekId(today);
    const cards = listNew(state, today).filter(function (c) { return isTodaysTenseCard(c, today); })
      .sort(function (a, b) {
        // Current week's phrases first, so they stay in step with the verb of
        // the week; then older weeks, newest first; at most three a day.
        const aCur = a.week_id === currentWeek ? 0 : 1;
        const bCur = b.week_id === currentWeek ? 0 : 1;
        if (aCur !== bCur) return aCur - bCur;
        if (a.week_id !== b.week_id) return compareWeekIds(b.week_id, a.week_id);
        return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
      });
    return cards.slice(0, 3);
  }

  function newVocabPaused(state, today) {
    const cap = normaliseReviewLimit(state && state.settings && state.settings.reviewLimit);
    return overdueCount(state, today) > cap;
  }

  function pendingNewCounts(state) {
    let vocab = 0;
    let phrases = 0;
    Object.keys(state.cards || {}).forEach(function (id) {
      const c = state.cards[id];
      if (!c || c.introduced || c.retired) return;
      if (c.type === 'vocab-en-fr') vocab += 1;
      else if (c.type === 'verb-production') phrases += 1;
    });
    return { vocab: vocab, phrases: phrases };
  }

  function currentWeekVocabIntroIndex(state, today) {
    const current = today ? isoWeekId(today) : null;
    const list = Object.keys(state.cards || {}).map(function (id) { return state.cards[id]; })
      .filter(function (c) {
        return c && c.type === 'vocab-en-fr' && current
          && (normaliseWeekId(c.week_id) || c.week_id) === current;
      })
      .sort(function (a, b) { return a.id < b.id ? -1 : a.id > b.id ? 1 : 0; });
    const index = {};
    list.forEach(function (c, i) { index[c.id] = i; });
    return index;
  }

  // Due to be introduced already: current or past weeks, not later days this week
  // and not future weeks. "Waiting" is these, minus what will be picked today.
  function isReleasedNewCard(card, state, today, vocabIndex) {
    if (!card || card.introduced || card.retired) return false;
    if (!isPrimaryNewType(card.type)) return false;
    if (isFutureWeekId(card.week_id, today)) return false;
    const current = isoWeekId(today);
    const id = normaliseWeekId(card.week_id);
    if (id && compareWeekIds(id, current) < 0) return true;
    if (card.type === 'verb-production') {
      const reached = reachedVerbDay(today, current);
      return tenseDayNum(card) <= reached;
    }
    const newLimit = normaliseNewLimit(state && state.settings && state.settings.newLimit);
    const reached = reachedVerbDay(today, current);
    if (newLimit === 0 || reached >= 5) return true;
    const i = (vocabIndex && vocabIndex[card.id]) || 0;
    const introDay = 1 + Math.floor(i / newLimit);
    return introDay <= reached;
  }

  function waitingNewCounts(state, today) {
    const caps = remainingCaps(state, today);
    const plannedIds = {};
    (pickNewCards(state, today, caps.news).news || []).forEach(function (c) {
      plannedIds[c.id] = true;
    });
    const vocabIndex = currentWeekVocabIntroIndex(state, today);
    let vocab = 0;
    let phrases = 0;
    Object.keys(state.cards || {}).forEach(function (id) {
      const c = state.cards[id];
      if (!isReleasedNewCard(c, state, today, vocabIndex)) return;
      if (plannedIds[c.id]) return;
      if (c.type === 'vocab-en-fr') vocab += 1;
      else if (c.type === 'verb-production') phrases += 1;
    });
    return { vocab: vocab, phrases: phrases };
  }

  function formatWaitingNew(counts) {
    counts = counts || {};
    const parts = [];
    if (counts.vocab) parts.push(counts.vocab + ' new word' + (counts.vocab === 1 ? '' : 's'));
    if (counts.phrases) parts.push(counts.phrases + ' phrase' + (counts.phrases === 1 ? '' : 's'));
    if (!parts.length) return '';
    if (parts.length === 1) return parts[0] + ' waiting';
    return parts[0] + ' and ' + parts[1] + ' waiting';
  }

  function pickNewCards(state, today, cap) {
    const limit = Math.max(0, cap || 0);
    const newLimit = normaliseNewLimit(state && state.settings && state.settings.newLimit);
    const pauseVocab = newVocabPaused(state, today);
    // A setting of 0 is a true zero: no vocab and no today's phrases.
    const blocked = pauseVocab || newLimit === 0;
    // Today's tense phrases also pause under a backlog. Keeping them flowing
    // left the overdue pile growing at 80% when a weekday was missed, and it
    // starved new vocab even with daily practice (phrases alone kept overdue
    // above the cap). Pausing both stays bounded in the 12- and 24-week sims.
    const priority = blocked ? [] : todaysTenseNew(state, today);
    const usedIds = new Set(priority.map(function (c) { return c.id; }));
    const vocab = blocked ? [] : listNew(state, today).filter(function (c) {
      return c.type === 'vocab-en-fr' && !usedIds.has(c.id);
    });
    const extras = vocab.slice(0, limit);
    return {
      news: priority.concat(extras),
      priority: priority,
      extras: extras,
      extended: priority.length > 0,
      paused: pauseVocab
    };
  }

  function interleave(cards) {
    const groups = new Map();
    const order = [];
    cards.forEach(function (c) {
      const key = typeFamily(c.type) + '|' + (c.week_id || '');
      if (!groups.has(key)) {
        groups.set(key, []);
        order.push(key);
      }
      groups.get(key).push(c);
    });
    const queues = order.map(function (k) { return groups.get(k); });
    const out = [];
    let added = true;
    while (added) {
      added = false;
      queues.forEach(function (q) {
        if (q.length) {
          out.push(q.shift());
          added = true;
        }
      });
    }
    return out;
  }

  function historyFor(state, today) {
    if (!state.history[today]) {
      state.history[today] = {
        completed: false,
        skipped: false,
        reviewsDone: 0,
        newIntroduced: 0,
        correct: 0,
        wrong: 0,
        missedIds: []
      };
    }
    return state.history[today];
  }

  function remainingCaps(state, today) {
    const h = historyFor(state, today);
    const reviewLimit = normaliseReviewLimit(state.settings.reviewLimit);
    const newLimit = normaliseNewLimit(state.settings.newLimit);
    return {
      reviews: Math.max(0, reviewLimit - (h.reviewsDone || 0)),
      news: Math.max(0, newLimit - (h.newIntroduced || 0))
    };
  }

  function plannedNewCount(state, today) {
    const caps = remainingCaps(state, today);
    return pickNewCards(state, today, caps.news).news.length;
  }

  function listPriorityDue(state, today) {
    return listDue(state, today).filter(isPriorityReview).sort(compareDueOldestFirst);
  }

  function listOrdinaryDue(state, today) {
    return listDue(state, today).filter(function (c) { return !isPriorityReview(c); }).sort(compareDueOldestFirst);
  }

  function pickReviewCards(state, today) {
    const cap = remainingCaps(state, today).reviews;
    const priority = listPriorityDue(state, today);
    const room = Math.max(0, cap - priority.length);
    const ordinary = listOrdinaryDue(state, today).slice(0, room);
    return { priority: priority, ordinary: ordinary, reviews: priority.concat(ordinary) };
  }

  function plannedReviewCount(state, today) {
    return pickReviewCards(state, today).reviews.length;
  }

  function overdueCount(state, today) {
    return listDue(state, today).filter(function (c) { return c.due && c.due < today; }).length;
  }

  function masteredCount(state) {
    return Object.keys(state.cards).filter(function (id) { return state.cards[id] && state.cards[id].retired; }).length;
  }

  function listMasteredItems(state, opts) {
    opts = opts || {};
    const items = [];
    Object.keys(state.cards).forEach(function (id) {
      const c = state.cards[id];
      if (!c || !c.retired || !c.fr) return;
      if (c.type !== 'vocab-en-fr' && c.type !== 'verb-production') return;
      items.push({
        sourceId: c.id,
        fr: c.fr,
        en: c.en,
        audioText: c.audioText || c.fr,
        audio_url: c.audio_url,
        promptNote: c.promptNote || 'mastered',
        week_id: c.week_id,
        expected: c.expected || c.fr
      });
    });
    items.sort(function (a, b) { return (a.fr || '') < (b.fr || '') ? -1 : 1; });
    return items.slice(0, opts.limit || 24);
  }

  function buildSession(state, today) {
    drainSecondaryUnlocks(state, today);
    const caps = remainingCaps(state, today);
    const pickedReviews = pickReviewCards(state, today);
    const picked = pickNewCards(state, today, caps.news);
    const news = picked.news;
    const queue = pickedReviews.reviews.concat(news);
    return {
      today: today,
      queue: queue.map(function (c) { return c.id; }),
      index: 0,
      results: {},
      requeues: {},
      introducedThisSession: news.map(function (c) { return c.id; }),
      startedAt: Date.now(),
      finished: false
    };
  }

  function dueOf(box, today) {
    const interval = INTERVALS[box] || INTERVALS[5];
    return addDays(today, interval);
  }

  function markIntroduced(state, card, today) {
    if (!card.introduced) {
      card.introduced = today;
      card.pending = false;
      if (!card.box) card.box = 1;
    }
  }

  function retireCard(card, today) {
    card.retired = true;
    card.retiredOn = today;
    card.pending = false;
    card.due = null;
    card.lastReviewed = today;
  }

  function applyRight(state, card, today, opts) {
    opts = opts || {};
    card.lastReviewed = today;
    card.rightCount = (card.rightCount || 0) + 1;
    card.pending = false;
    if (opts.keepBox1) {
      card.box = 1;
      card.due = dueOf(1, today);
      card.retired = false;
      return { from: 1, to: 1, recovered: true };
    }
    const from = card.box || 1;
    if (from >= 5) {
      card.box = 5;
      retireCard(card, today);
      return { from: 5, to: 5, retired: true };
    }
    const to = from + 1;
    card.box = to;
    card.due = dueOf(to, today);
    return { from: from, to: to };
  }

  function applyWrong(state, card, today) {
    const from = card.box || 1;
    card.box = 1;
    card.due = dueOf(1, today);
    card.lastReviewed = today;
    card.wrongCount = (card.wrongCount || 0) + 1;
    card.lapses = (card.lapses || 0) + 1;
    card.pending = false;
    card.retired = false;
    return { from: from, to: 1 };
  }

  function currentItem(session) {
    if (!session || session.finished) return null;
    if (session.index >= session.queue.length) return null;
    return session.queue[session.index];
  }

  function applyResult(state, session, cardId, correct, today) {
    const card = state.cards[cardId];
    if (!card) throw new Error('Unknown card ' + cardId);
    markIntroduced(state, card, today);
    const hist = historyFor(state, today);
    const already = session.results[cardId];
    const isNew = (session.introducedThisSession || []).indexOf(cardId) !== -1;
    if (!already) {
      if (isNew && card.type === 'vocab-en-fr') hist.newIntroduced = (hist.newIntroduced || 0) + 1;
      else if (!isNew) hist.reviewsDone = (hist.reviewsDone || 0) + 1;
    }
    session.results[cardId] = session.results[cardId] || {
      attempts: 0,
      correct: false,
      originalBox: card.box,
      missed: false
    };
    // originalBox should be the box before the first wrong/right of this session
    if (session.results[cardId].attempts === 0) {
      session.results[cardId].originalBox = card.box;
    }
    session.results[cardId].attempts += 1;

    let move;
    if (correct) {
      // A card failed in this session stays in box 1 and is due tomorrow,
      // even if a later retry in the same session is right.
      const recovered = !!(already && already.missed);
      move = applyRight(state, card, today, { keepBox1: recovered });
      session.results[cardId].correct = true;
      hist.correct = (hist.correct || 0) + 1;
    } else {
      move = applyWrong(state, card, today);
      session.results[cardId].correct = false;
      session.results[cardId].missed = true;
      hist.wrong = (hist.wrong || 0) + 1;
      if (hist.missedIds.indexOf(cardId) === -1) hist.missedIds.push(cardId);
      const times = session.requeues[cardId] || 0;
      if (times < MAX_REQUEUES) {
        session.requeues[cardId] = times + 1;
        const insertAt = Math.min(session.queue.length, session.index + 1 + 2);
        session.queue.splice(insertAt, 0, cardId);
      }
    }
    if (correct) unlockNextSecondary(state, card, today);
    return { card: card, move: move, requeued: !correct && (session.requeues[cardId] || 0) > 0 && (session.requeues[cardId] || 0) <= MAX_REQUEUES };
  }

  function advance(session) {
    session.index += 1;
    if (session.index >= session.queue.length) session.finished = true;
    return currentItem(session);
  }

  /* ---------------- streak / skip ---------------- */

  function skipDateForWeek(state, weekId) {
    return state.streak && state.streak.skips ? state.streak.skips[weekId] : null;
  }

  function canSkip(state, today) {
    return !skipDateForWeek(state, isoWeekId(today));
  }

  function isSkippedDate(state, date) {
    if (!date) return false;
    const recorded = skipDateForWeek(state, isoWeekId(date));
    if (recorded === date) return true;
    return !!(state.history[date] && state.history[date].skipped);
  }

  function tryAutoSkip(state, missedDate) {
    if (!missedDate || isSkippedDate(state, missedDate)) return false;
    if (!canSkip(state, missedDate)) return false;
    state.streak.skips[isoWeekId(missedDate)] = missedDate;
    historyFor(state, missedDate).skipped = true;
    return true;
  }

  // Apply the unused weekly skip to a single missed day (a one-day gap only).
  function ensureStreakBridges(state, today) {
    const last = state.streak.lastActiveDate;
    if (!last || last >= today) return;
    const yesterday = addDays(today, -1);
    if (last === yesterday) return;
    if (last === addDays(today, -2) && !isSkippedDate(state, yesterday)) {
      tryAutoSkip(state, yesterday);
    }
  }

  function currentStreak(state, today) {
    ensureStreakBridges(state, today);
    const last = state.streak.lastActiveDate;
    if (!last) return 0;
    if (last === today || last === addDays(today, -1)) return state.streak.count || 0;
    if (isSkippedDate(state, addDays(today, -1)) && last === addDays(today, -2)) {
      return state.streak.count || 0;
    }
    return 0;
  }

  function completeDay(state, today, asSkip) {
    if (asSkip) {
      const result = skipToday(state, today);
      return result.streak;
    }
    ensureStreakBridges(state, today);
    const last = state.streak.lastActiveDate;
    if (last === today) {
      historyFor(state, today).completed = true;
      return currentStreak(state, today);
    }
    const yesterday = addDays(today, -1);
    if (!last) {
      state.streak.count = 1;
    } else if (last === yesterday || (isSkippedDate(state, yesterday) && last === addDays(today, -2))) {
      state.streak.count = (state.streak.count || 0) + 1;
    } else {
      state.streak.count = 1;
    }
    state.streak.lastActiveDate = today;
    historyFor(state, today).completed = true;
    return state.streak.count;
  }

  function skipToday(state, today) {
    if (!canSkip(state, today)) {
      return { ok: false, reason: 'already-used' };
    }
    state.streak.skips[isoWeekId(today)] = today;
    historyFor(state, today).skipped = true;
    // A skip is not a practice day: do not change lastActiveDate or increment the streak.
    return { ok: true, streak: currentStreak(state, today) };
  }

  function autoCompleteIfClear(state, today) {
    drainSecondaryUnlocks(state, today);
    const due = listDue(state, today);
    const planned = plannedNewCount(state, today);
    if (due.length === 0 && planned === 0 && Object.keys(state.cards).length > 0) {
      if (!historyFor(state, today).completed && !historyFor(state, today).skipped) {
        completeDay(state, today, false);
      }
      return true;
    }
    return false;
  }

  function missedToday(state, session, today) {
    const ids = [];
    const seen = new Set();
    function add(id) {
      if (!id || seen.has(id) || !state.cards[id]) return;
      seen.add(id);
      ids.push(id);
    }
    if (session && session.results) {
      Object.keys(session.results).forEach(function (id) {
        if (session.results[id].missed) add(id);
      });
    }
    const hist = state.history[today];
    if (hist && hist.missedIds) hist.missedIds.forEach(add);
    return ids.map(function (id) {
      const c = state.cards[id];
      return { id: id, fr: c.fr, en: c.en, type: c.type, lapses: c.lapses || 0, week_id: c.week_id };
    });
  }

  function frequentlyMissed(state, session, today) {
    return missedToday(state, session, today);
  }

  function sessionSummary(session) {
    const results = (session && session.results) || {};
    const ids = Object.keys(results);
    let rightFirst = 0;
    let missed = 0;
    ids.forEach(function (id) {
      const r = results[id];
      if (r.missed) missed += 1;
      else if (r.correct) rightFirst += 1;
    });
    return { cards: ids.length, rightFirst: rightFirst, missed: missed };
  }

  /* ---------------- session modes ---------------- */

  function pickMode(card, settings, index, audio) {
    const allowDict = !!(settings && settings.includeDictation);
    const allowSpeak = !!(settings && settings.includeSpeak);
    // An empty voice list is "no voice". Only an explicit true counts.
    const hasFr = !!(audio && audio.hasFrenchVoice === true);
    if (card.type === 'practice-mastered') return 'type';
    if (card.type === 'practice-dictation' || card.type === 'verb-dictation' || card.type === 'vocab-dictation') {
      if ((card.type.indexOf('practice') === 0 || allowDict) && hasFr && (card.audioText || card.audio_url)) return 'dictation';
      return 'type';
    }
    if (card.type === 'practice-speak' || card.type === 'verb-speak' || card.type === 'vocab-speak') {
      return 'speak';
    }
    if (card.type === 'vocab-fr-en' || card.type === 'verb-gap' || card.type === 'vocab-gap') return 'type';
    // Primary cards stay typed on first sight (and later too: dictation and say-it have their own review cards).
    if (card.type === 'verb-production' || card.type === 'vocab-en-fr') return 'type';
    if (!card.lastReviewed || !card.introduced) return 'type';
    const options = ['type'];
    if (allowDict && hasFr && card.audioText) options.push('dictation');
    if (allowSpeak && card.fr) options.push('speak');
    if (options.length === 1) return 'type';
    return options[index % options.length];
  }

  /* ---------------- persistence helpers ---------------- */

  function exportProgress(state) {
    return JSON.stringify({
      version: VERSION,
      exportedAt: new Date().toISOString(),
      state: state
    }, null, 2);
  }

  function summariseState(state) {
    const cards = state && state.cards ? Object.keys(state.cards).length : 0;
    const mastered = state && state.cards ? masteredCount(state) : 0;
    const streak = state && state.streak ? (state.streak.count || 0) : 0;
    const lastUsed = state && state.streak ? (state.streak.lastActiveDate || null) : null;
    const practiceWeeks = state && state.practice && state.practice.weeks
      ? Object.keys(state.practice.weeks).length : 0;
    return { cards: cards, mastered: mastered, streak: streak, lastUsed: lastUsed, practiceWeeks: practiceWeeks };
  }

  function inspectProgressPayload(data) {
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      return { ok: false, error: 'That is not a Pratique progress file.' };
    }
    if (data.version == null) {
      return { ok: false, error: 'That file has no version field. It does not look like a progress backup.' };
    }
    if (!data.state || typeof data.state !== 'object' || Array.isArray(data.state)) {
      return { ok: false, error: 'That file has no saved state. It does not look like a progress backup.' };
    }
    if (!data.state.cards || typeof data.state.cards !== 'object' || Array.isArray(data.state.cards)) {
      return { ok: false, error: 'That file has no cards list. It does not look like a progress backup.' };
    }
    return { ok: true };
  }

  function sanitizeState(rawState) {
    const next = emptyState();
    if (!rawState || typeof rawState !== 'object' || Array.isArray(rawState)) return next;
    if (rawState.content && rawState.content.weeks && typeof rawState.content.weeks === 'object' && !Array.isArray(rawState.content.weeks)) {
      next.content = { weeks: {} };
      Object.keys(rawState.content.weeks).forEach(function (k) {
        const w = rawState.content.weeks[k];
        if (!w || typeof w !== 'object' || Array.isArray(w)) return;
        try {
          const inspected = inspectWeek(w);
          if (inspected.ok) {
            next.content.weeks[inspected.week.week_id || k] = inspected.week;
            return;
          }
        } catch (e) { /* fall through to a best-effort normalise */ }
        try {
          next.content.weeks[k] = normalizeWeek(Object.assign({ week_id: k }, w, { week_id: w.week_id || k }));
        } catch (e2) {
          const copy = Object.assign({}, w);
          if (copy.verb && typeof copy.verb === 'object') {
            copy.verb = Object.assign({}, copy.verb);
            if (!Array.isArray(copy.verb.tenses)) copy.verb.tenses = [];
          }
          next.content.weeks[k] = copy;
        }
      });
    }
    if (rawState.cards && typeof rawState.cards === 'object' && !Array.isArray(rawState.cards)) {
      Object.keys(rawState.cards).forEach(function (id) {
        const c = rawState.cards[id];
        if (!c || typeof c !== 'object' || Array.isArray(c)) return;
        const card = Object.assign({ id: id }, freshSchedule(), c, { id: id });
        if (typeof card.box !== 'number' || card.box < 1 || card.box > 5) card.box = 1;
        card.retired = !!card.retired;
        if (card.retired) { card.pending = false; card.due = null; }
        if (typeof card.pending !== 'boolean') card.pending = !card.introduced && !card.retired;
        if (typeof card.rightCount !== 'number') card.rightCount = 0;
        if (typeof card.wrongCount !== 'number') card.wrongCount = 0;
        if (typeof card.lapses !== 'number') card.lapses = 0;
        next.cards[id] = card;
      });
    }
    if (rawState.streak && typeof rawState.streak === 'object') {
      next.streak = {
        count: Number(rawState.streak.count) || 0,
        lastActiveDate: rawState.streak.lastActiveDate || null,
        skips: (rawState.streak.skips && typeof rawState.streak.skips === 'object') ? rawState.streak.skips : {}
      };
    }
    if (rawState.settings && typeof rawState.settings === 'object') {
      next.settings = Object.assign(next.settings, rawState.settings);
      next.settings.reviewLimit = normaliseReviewLimit(next.settings.reviewLimit);
      next.settings.newLimit = normaliseNewLimit(next.settings.newLimit);
    }
    if (rawState.history && typeof rawState.history === 'object') {
      next.history = rawState.history;
    }
    if (rawState.session && typeof rawState.session === 'object') {
      next.session = rawState.session;
    }
    next.practice = sanitizePractice(rawState.practice);
    next.version = VERSION;
    return next;
  }

  function practiceHasScores(practice) {
    const weeks = practice && practice.weeks && typeof practice.weeks === 'object' ? practice.weeks : {};
    return Object.keys(weeks).some(function (id) {
      const w = weeks[id];
      if (!w) return false;
      if (w.review && (w.review.asked || w.review.completed || (w.review.best && w.review.best.asked))) return true;
      return Object.keys(w.days || {}).some(function (d) {
        return w.days[d] && (w.days[d].asked || w.days[d].completed);
      });
    });
  }

  function mergePractice(localPractice, incomingPractice) {
    const incoming = sanitizePractice(incomingPractice);
    if (!practiceHasScores(incoming)) return sanitizePractice(localPractice);
    const out = sanitizePractice(localPractice);
    Object.keys(incoming.weeks).forEach(function (id) {
      out.weeks[id] = incoming.weeks[id];
    });
    return out;
  }

  function parseProgress(payload, currentState) {
    let data;
    try {
      data = typeof payload === 'string' ? JSON.parse(payload) : payload;
    } catch (e) {
      return { ok: false, error: 'That did not look like valid JSON.' };
    }
    const shape = inspectProgressPayload(data);
    if (!shape.ok) return shape;
    const state = sanitizeState(data.state);
    let keptScores = false;
    if (currentState) {
      const merged = mergePractice(currentState.practice, state.practice);
      keptScores = practiceHasScores(currentState.practice) && !practiceHasScores(state.practice);
      state.practice = merged;
    }
    return {
      ok: true,
      state: state,
      summary: summariseState(state),
      version: data.version,
      keptScores: keptScores
    };
  }

  function importProgress(payload, currentState) {
    const parsed = parseProgress(payload, currentState);
    if (!parsed.ok) throw new Error(parsed.error);
    return parsed.state;
  }

  function dueCount(state, today) {
    return listDue(state, today).length;
  }

  function newCount(state, today) {
    return listNew(state, today).length;
  }

  function mostRecentWeekId(state, today) {
    const ids = Object.keys(state.content.weeks || {});
    if (!ids.length) return null;
    const current = today ? isoWeekId(today) : null;
    if (current && state.content.weeks[current]) return current;
    const real = ids.filter(function (id) { return !state.content.weeks[id]._sample && !/^sample/i.test(id); });
    const pool = real.length ? real : ids;
    pool.sort(compareWeekIds);
    return pool[pool.length - 1];
  }

  function verbOfTheWeek(state, today) {
    let id = mostRecentWeekId(state, today);
    if (!id) return null;
    let week = state.content.weeks[id];
    if (!week || !week.verb || !week.verb.infinitive) {
      const fallbackVerb = lastStoredVerb(state);
      if (!fallbackVerb) return null;
      const ids = Object.keys(state.content.weeks || {});
      id = ids.filter(function (k) {
        const w = state.content.weeks[k];
        return w && w.verb && w.verb.infinitive === fallbackVerb.infinitive;
      }).sort().pop() || id;
      week = { verb: fallbackVerb };
    }
    const day = weekdayMon1(today);
    const wanted = tenseForWeekday(day);
    const tenses = Array.isArray(week.verb.tenses) ? week.verb.tenses : [];
    let chosen, rule = '', phrases = [], label;
    if (wanted === 'mixed') {
      label = 'mixed';
      tenses.forEach(function (t) {
        (t.phrases || []).forEach(function (p) {
          phrases.push(Object.assign({ tense: t.tense, rule_note: t.rule_note }, p));
        });
        if (t.rule_note && !rule) rule = t.rule_note;
      });
      // Pick up to 3 from different tenses if possible
      const byTense = {};
      phrases.forEach(function (p) {
        const k = p.tense || 'x';
        (byTense[k] || (byTense[k] = [])).push(p);
      });
      const mix = [];
      const keys = Object.keys(byTense);
      let i = 0;
      while (mix.length < 3 && keys.length) {
        const k = keys[i % keys.length];
        if (byTense[k].length) mix.push(byTense[k].shift());
        else keys.splice(i % keys.length, 1);
        i++;
      }
      phrases = mix;
      rule = 'A mix of this week’s tenses.';
    } else {
      chosen = tenses.find(function (t) { return t.tense === wanted; })
        || tenses.find(function (t) { return Number(t.day) === day; });
      if (chosen) {
        label = chosen.tense;
        rule = chosen.rule_note || '';
        phrases = (chosen.phrases || []).slice(0, 3);
      } else if (tenses[0]) {
        chosen = tenses[0];
        label = chosen.tense;
        rule = chosen.rule_note || '';
        phrases = (chosen.phrases || []).slice(0, 3);
      }
    }
    return {
      week_id: id,
      infinitive: week.verb.infinitive,
      english: week.verb.english,
      tense: label || wanted,
      tenseLabel: tenseLabel(label || wanted),
      rule: rule,
      phrases: phrases.slice(0, 3),
      isCurrentWeek: today ? id === isoWeekId(today) : false
    };
  }

  function isSampleWeekId(weekId, week) {
    if (week && week._sample) return true;
    return /^sample/i.test(String(weekId || ''));
  }

  function visibleTensesForWeek(week, today) {
    if (!week || !week.verb) return [];
    const reached = reachedVerbDay(today, week.week_id);
    const tenses = Array.isArray(week.verb.tenses) ? week.verb.tenses : [];
    const currentId = today ? isoWeekId(today) : null;
    const dow = (today && week.week_id === currentId) ? weekdayMon1(today) : null;
    const isWeekend = dow === 6 || dow === 7;
    const out = [];
    for (let day = 1; day <= 5; day++) {
      if (day > reached) continue;
      const wanted = tenseForWeekday(day);
      const entry = tenses.find(function (t) { return Number(t.day) === day; })
        || tenses.find(function (t) { return t.tense === wanted; });
      if (!entry) continue;
      const tense = entry.tense || wanted;
      out.push({
        day: day,
        tense: tense,
        tenseLabel: tenseLabel(tense),
        tenseTitle: tenseTitle(tense),
        dayLabel: weekdayShort(day),
        heading: weekdayShort(day) + ' ' + tenseLabel(tense),
        archiveHeading: tenseTitle(tense),
        rule: entry.rule_note || '',
        conjugation: entry.conjugation || null,
        phrases: (entry.phrases || []).slice(),
        isToday: !isWeekend && dow === day
      });
    }
    return out;
  }

  function listArchiveWeeks(state, today, catalog) {
    const map = {};
    function add(id, extra) {
      const n = normaliseWeekId(id) || id;
      if (!n || isSampleWeekId(n, (state.content && state.content.weeks || {})[n] || (state.content && state.content.weeks || {})[id])) return;
      map[n] = Object.assign({}, map[n] || { week_id: n }, extra || {}, { week_id: n });
    }
    const listed = (catalog && (catalog.weeks || catalog)) || [];
    if (Array.isArray(listed)) {
      listed.forEach(function (entry) {
        if (!entry) return;
        const id = entry.week_id || entry.weekId;
        add(id, { file: entry.file, infinitive: entry.infinitive || entry.verb || '' });
      });
    }
    Object.keys((state.content && state.content.weeks) || {}).forEach(function (id) {
      const w = state.content.weeks[id];
      if (!w || isSampleWeekId(id, w)) return;
      add(id, {
        infinitive: (w.verb && w.verb.infinitive) || ''
      });
    });
    return Object.keys(map).sort(function (a, b) { return compareWeekIds(b, a); }).map(function (id) {
      const week = state.content && state.content.weeks && state.content.weeks[id];
      const infinitive = (week && week.verb && week.verb.infinitive) || map[id].infinitive || '';
      const reached = reachedVerbDay(today, id);
      return {
        week_id: id,
        file: map[id].file || null,
        infinitive: infinitive,
        english: (week && week.verb && week.verb.english) || '',
        label: archiveWeekLabel(id, infinitive),
        isCurrent: today ? isoWeekId(today) === id : false,
        reachedDay: reached,
        isFuture: reached === 0,
        hasContent: !!(week && week.verb)
      };
    }).filter(function (w) { return !w.isFuture; });
  }


  /* ---------------- progress backup wrap / expiry ---------------- */

  const BACKUP_MAX_AGE_MS = 24 * 60 * 60 * 1000;

  function wrapBackup(progressJson, now) {
    return JSON.stringify({
      savedAt: now || Date.now(),
      payload: progressJson
    });
  }

  function readBackup(raw, now) {
    now = now || Date.now();
    if (!raw) return { ok: false, reason: 'missing' };
    let data;
    try {
      data = typeof raw === 'string' ? JSON.parse(raw) : raw;
    } catch (e) {
      return { ok: false, reason: 'invalid' };
    }
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      return { ok: false, reason: 'invalid' };
    }
    let savedAt = null;
    let payload = null;
    if (data.payload != null && data.savedAt) {
      savedAt = Number(data.savedAt);
      payload = typeof data.payload === 'string' ? data.payload : JSON.stringify(data.payload);
    } else if (data.state || data.version) {
      // Legacy unwrapped progress file.
      payload = typeof raw === 'string' ? raw : JSON.stringify(data);
      if (data.exportedAt) {
        const parsed = Date.parse(data.exportedAt);
        if (!Number.isNaN(parsed)) savedAt = parsed;
      }
    } else {
      return { ok: false, reason: 'invalid' };
    }
    if (!savedAt || now - savedAt > BACKUP_MAX_AGE_MS) {
      return { ok: false, reason: 'expired', savedAt: savedAt || null };
    }
    const parsed = parseProgress(payload);
    let summary;
    if (parsed.ok) {
      summary = parsed.summary;
    } else {
      try {
        const loose = JSON.parse(payload);
        summary = summariseState(loose.state || loose);
      } catch (e) {
        summary = summariseState(emptyState());
      }
    }
    return {
      ok: true,
      savedAt: savedAt || null,
      payload: payload,
      summary: summary,
      state: parsed.ok ? parsed.state : null,
      legacy: !(data.payload != null && data.savedAt)
    };
  }

  /* ---------------- optional practice drills (not SRS) ---------------- */

  function listPracticeItems(state, today, opts) {
    opts = opts || {};
    const scope = opts.scope || 'home';
    const items = [];
    const seen = new Set();
    function push(item) {
      if (!item || !item.fr) return;
      const key = item.fr + '|' + (item.en || '');
      if (seen.has(key)) return;
      seen.add(key);
      items.push(item);
    }
    const verb = verbOfTheWeek(state, today);
    if (verb && verb.phrases) {
      verb.phrases.forEach(function (p) {
        push({
          fr: p.fr,
          en: p.en,
          audioText: p.fr,
          audio_url: p.audio_url,
          promptNote: tenseLabel(p.tense || verb.tense),
          week_id: verb.week_id
        });
      });
    }
    if (scope !== 'verb') {
      Object.keys(state.cards).forEach(function (id) {
        const c = state.cards[id];
        if (!c || c.type !== 'vocab-en-fr' || !c.introduced || !c.fr) return;
        push({
          fr: c.fr,
          en: c.en,
          audioText: c.audioText || c.fr,
          audio_url: c.audio_url,
          promptNote: c.promptNote || '',
          week_id: c.week_id
        });
      });
    }
    const limit = opts.limit || (scope === 'verb' ? 12 : 12);
    return items.slice(0, limit);
  }

  function buildPracticeSession(state, today, kind, opts) {
    opts = opts || {};
    if (kind === 'mastered' || opts.scope === 'mastered') {
      const mastered = listMasteredItems(state, opts);
      const practiceCards = {};
      const queue = mastered.map(function (item, i) {
        const id = 'practice:mastered:' + i;
        practiceCards[id] = {
          id: id,
          type: 'practice-mastered',
          prompt: item.en || '',
          promptNote: item.promptNote || 'mastered',
          expected: item.expected || item.fr,
          fr: item.fr,
          en: item.en,
          audioText: item.audioText || item.fr,
          audio_url: item.audio_url,
          week_id: item.week_id,
          practice: true
        };
        return id;
      });
      return {
        today: today,
        queue: queue,
        index: 0,
        results: {},
        requeues: {},
        introducedThisSession: [],
        startedAt: Date.now(),
        finished: false,
        practice: true,
        practiceKind: 'mastered',
        practiceCards: practiceCards
      };
    }
    const mode = kind === 'dictation' ? 'dictation' : 'speak';
    const items = listPracticeItems(state, today, opts);
    const practiceCards = {};
    const queue = items.map(function (item, i) {
      const id = 'practice:' + mode + ':' + i;
      practiceCards[id] = {
        id: id,
        type: mode === 'dictation' ? 'practice-dictation' : 'practice-speak',
        prompt: mode === 'dictation' ? 'Listen, then type what you hear.' : (item.en || ''),
        promptNote: item.promptNote || (mode === 'dictation' ? 'listen and type' : 'say it'),
        expected: item.fr,
        fr: item.fr,
        en: item.en,
        audioText: item.audioText || item.fr,
        audio_url: item.audio_url,
        week_id: item.week_id,
        practice: true
      };
      return id;
    });
    return {
      today: today,
      queue: queue,
      index: 0,
      results: {},
      requeues: {},
      introducedThisSession: [],
      startedAt: Date.now(),
      finished: false,
      practice: true,
      practiceKind: mode,
      practiceCards: practiceCards
    };
  }

  function applyPracticeResult(session, cardId, correct) {
    session.results[cardId] = session.results[cardId] || { attempts: 0, correct: false, missed: false };
    session.results[cardId].attempts += 1;
    if (correct) {
      session.results[cardId].correct = true;
    } else {
      session.results[cardId].correct = false;
      session.results[cardId].missed = true;
    }
    return session.results[cardId];
  }

  /* ---------------- week simulation ---------------- */

  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a += 0x6D2B79F5;
      let t = a;
      t = Math.imul(t ^ t >>> 15, t | 1);
      t ^= t + Math.imul(t ^ t >>> 7, t | 61);
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }

  function renameWeek(week, newWeekId, vocabPrefix) {
    const src = JSON.parse(JSON.stringify(week.week_id ? week : normalizeWeek(week)));
    src.week_id = newWeekId;
    const prefix = vocabPrefix || newWeekId.replace(/[^A-Za-z0-9]+/g, '-').toLowerCase();
    (src.vocab || []).forEach(function (v, i) {
      v.id = prefix + '-' + String(i + 1).padStart(3, '0');
    });
    return src;
  }

  function snapshotDay(state, d, dueAtStart, picked, session, sessionSize, reviewsInSession, extra) {
    extra = extra || {};
    const vocabIntroducedTotal = Object.keys(state.cards).filter(function (id) {
      const c = state.cards[id];
      return c.type === 'vocab-en-fr' && c.introduced;
    }).length;
    const phrasesIntroducedTotal = Object.keys(state.cards).filter(function (id) {
      const c = state.cards[id];
      return c.type === 'verb-production' && c.introduced;
    }).length;
    return {
      date: d,
      weekday: weekdayMon1(d),
      tense: tenseForWeekday(weekdayMon1(d)),
      dueAtStart: dueAtStart.length,
      overdueAtStart: extra.overdueAtStart || 0,
      reviewsInSession: reviewsInSession,
      reviewCap: normaliseReviewLimit(state.settings.reviewLimit),
      newVocab: picked.news.filter(function (c) { return c.type === 'vocab-en-fr'; }).length,
      newPhrases: picked.news.filter(function (c) { return c.type === 'verb-production'; }).length,
      sessionSize: sessionSize,
      missed: !!extra.missed,
      vocabPaused: !!extra.vocabPaused,
      vocabIntroducedTotal: vocabIntroducedTotal,
      phrasesIntroducedTotal: phrasesIntroducedTotal,
      masteredTotal: masteredCount(state)
    };
  }

  function runSimulatedDay(state, d, opts) {
    const rate = opts.correctRate == null ? (opts.correct === false ? 0 : 1) : opts.correctRate;
    const rng = opts.rng;
    const stats = opts.stats;
    const caps = remainingCaps(state, d);
    const dueAtStart = listDue(state, d);
    const overdueAtStart = overdueCount(state, d);
    const picked = pickNewCards(state, d, caps.news);
    if (opts.missed) {
      return snapshotDay(state, d, dueAtStart, picked, null, 0, 0, { missed: true, overdueAtStart: overdueAtStart, vocabPaused: newVocabPaused(state, d) });
    }
    const session = buildSession(state, d);
    const sessionSize = session.queue.length;
    const reviewsInSession = session.queue.filter(function (id) {
      return (session.introducedThisSession || []).indexOf(id) === -1;
    }).length;
    if (rate > 0 || opts.play !== false) {
      while (!session.finished && currentItem(session)) {
        const id = currentItem(session);
        const rec = session.results[id];
        const first = !rec || rec.attempts === 0;
        let correct = true;
        if (rate >= 1) correct = true;
        else if (rate <= 0) correct = !first;
        else if (first && rng) correct = rng() < rate;
        else correct = true;
        const card = state.cards[id];
        const dueBefore = card && card.due;
        const boxBefore = card && card.box;
        const wasPending = card && !card.introduced;
        if (stats && first && card && card.introduced && (session.introducedThisSession || []).indexOf(id) === -1) {
          const late = dueBefore && dueBefore < d ? daysBetween(dueBefore, d) : 0;
          stats.reviews.push({ date: d, id: id, due: dueBefore, box: boxBefore, lateness: late });
          if (stats.pendingBox1[id] && stats.pendingBox1[id] !== d) {
            stats.box1Delays.push({ id: id, failedOn: stats.pendingBox1[id], reviewedOn: d, delay: daysBetween(stats.pendingBox1[id], d) });
            delete stats.pendingBox1[id];
          }
        }
        applyResult(state, session, id, correct, d);
        if (stats && wasPending && card && card.introduced) {
          const monday = mondayOfIsoWeek(card.week_id);
          const kind = card.type === 'vocab-en-fr' ? 'vocab' : (card.type === 'verb-production' ? 'phrase' : null);
          if (kind && monday) {
            stats.introLags.push({ kind: kind, lag: daysBetween(monday, d), date: d, week_id: card.week_id, id: id });
          }
        }
        if (stats && first && !correct) stats.pendingBox1[id] = d;
        advance(session);
      }
      if (sessionSize > 0 || dueAtStart.length + picked.news.length > 0) {
        completeDay(state, d, false);
      } else {
        autoCompleteIfClear(state, d);
      }
    }
    return snapshotDay(state, d, dueAtStart, picked, session, sessionSize, reviewsInSession, { overdueAtStart: overdueAtStart, vocabPaused: newVocabPaused(state, d) });
  }

  function sliceWeekVocab(week, limit) {
    const copy = JSON.parse(JSON.stringify(week.week_id ? week : normalizeWeek(week)));
    if (Number.isFinite(limit) && limit >= 0) copy.vocab = (copy.vocab || []).slice(0, limit);
    return copy;
  }

  function countPendingOfType(state, type) {
    return Object.keys(state.cards || {}).filter(function (id) {
      const c = state.cards[id];
      return c && c.type === type && !c.introduced && !c.retired;
    }).length;
  }

  function summariseSimulation(days, state, stats, endDate) {
    const practiced = days.filter(function (d) { return !d.missed; });
    const reviews = (stats && stats.reviews) || [];
    const lates = reviews.map(function (r) { return r.lateness || 0; });
    const box1 = (stats && stats.box1Delays) || [];
    const delays = box1.map(function (b) { return b.delay; });
    Object.keys((stats && stats.pendingBox1) || {}).forEach(function (id) {
      delays.push(daysBetween(stats.pendingBox1[id], endDate));
    });
    function avg(arr) {
      if (!arr.length) return 0;
      return Math.round((arr.reduce(function (a, b) { return a + b; }, 0) / arr.length) * 10) / 10;
    }
    function maxOf(arr) { return arr.length ? Math.max.apply(null, arr) : 0; }
    const sizes = practiced.map(function (d) { return d.sessionSize; });
    const overdue = days.map(function (d) { return d.overdueAtStart || 0; });
    const secPerCard = 15;
    const introLags = (stats && stats.introLags) || [];
    function lagsOf(kind) {
      return introLags.filter(function (x) { return x.kind === kind; }).map(function (x) { return x.lag; });
    }
    function pendingLags(type) {
      if (!state) return [];
      const out = [];
      Object.keys(state.cards || {}).forEach(function (id) {
        const c = state.cards[id];
        if (!c || c.type !== type || c.introduced || c.retired) return;
        const monday = mondayOfIsoWeek(c.week_id);
        if (monday) out.push(daysBetween(monday, endDate));
      });
      return out;
    }
    return {
      daysPractised: practiced.length,
      daysMissed: days.length - practiced.length,
      avgLateness: avg(lates),
      maxLateness: maxOf(lates),
      reviewsCounted: reviews.length,
      reviewsLate: lates.filter(function (n) { return n > 0; }).length,
      avgBox1Delay: avg(delays),
      maxBox1Delay: maxOf(delays),
      box1Events: delays.length,
      avgOverdue: avg(overdue),
      maxOverdue: maxOf(overdue),
      endOverdue: overdue.length ? overdue[overdue.length - 1] : 0,
      avgSessionSize: avg(sizes),
      maxSessionSize: maxOf(sizes),
      avgMinutes: Math.round(avg(sizes) * secPerCard / 60 * 10) / 10,
      maxMinutes: Math.round(maxOf(sizes) * secPerCard / 60 * 10) / 10,
      mastered: state ? masteredCount(state) : 0,
      vocabIntroduced: days.length ? days[days.length - 1].vocabIntroducedTotal : 0,
      phrasesIntroduced: days.length ? days[days.length - 1].phrasesIntroducedTotal : 0,
      vocabPending: state ? countPendingOfType(state, 'vocab-en-fr') : 0,
      phrasesPending: state ? countPendingOfType(state, 'verb-production') : 0,
      daysVocabPaused: days.filter(function (d) { return d.vocabPaused; }).length,
      avgVocabLag: avg(lagsOf('vocab')),
      maxVocabLag: maxOf(lagsOf('vocab')),
      vocabLagCount: lagsOf('vocab').length,
      avgPhraseLag: avg(lagsOf('phrase')),
      maxPhraseLag: maxOf(lagsOf('phrase')),
      phraseLagCount: lagsOf('phrase').length,
      avgPendingVocabWait: avg(pendingLags('vocab-en-fr')),
      maxPendingVocabWait: maxOf(pendingLags('vocab-en-fr')),
      avgPendingPhraseWait: avg(pendingLags('verb-production')),
      maxPendingPhraseWait: maxOf(pendingLags('verb-production'))
    };
  }

  function simulateWeek(week, startMonday, opts) {
    opts = opts || {};
    return simulatePeriod([week], startMonday, opts);
  }

  function simulatePeriod(weeks, startMonday, opts) {
    opts = opts || {};
    const list = Array.isArray(weeks) ? weeks : [weeks];
    const daysToRun = opts.days || Math.max(7, list.length * 7);
    const state = emptyState();
    if (opts.settings) Object.assign(state.settings, opts.settings);
    const rng = mulberry32(opts.seed == null ? 1 : opts.seed);
    const stats = { reviews: [], box1Delays: [], pendingBox1: {}, introLags: [] };
    const missWeekday = opts.missWeekday == null ? 0 : Number(opts.missWeekday);
    const merged = {};
    if (list.length === 1 && !opts.mergeOnWeekStart) {
      mergeWeek(state, list[0]);
      merged[list[0].week_id] = true;
    }
    const days = [];
    let d = startMonday;
    for (let i = 0; i < daysToRun; i++) {
      const iso = isoWeekId(d);
      list.forEach(function (w) {
        if (!w || !w.week_id || merged[w.week_id]) return;
        if (w.week_id === iso || (i === 0 && list.length === 1)) {
          mergeWeek(state, w);
          merged[w.week_id] = true;
        }
      });
      const missed = missWeekday > 0 && weekdayMon1(d) === missWeekday;
      const dayOpts = {
        correctRate: opts.correctRate,
        correct: opts.correct,
        rng: rng,
        play: opts.play,
        missed: missed,
        stats: stats
      };
      days.push(runSimulatedDay(state, d, dayOpts));
      d = addDays(d, 1);
    }
    const summary = summariseSimulation(days, state, stats, addDays(startMonday, daysToRun - 1));
    return { state: state, days: days, summary: summary, stats: stats };
  }

  function dayHasAnswers(state, date) {
    const h = state.history && state.history[date];
    if (!h) return false;
    return (h.reviewsDone || 0) + (h.newIntroduced || 0) + (h.correct || 0) + (h.wrong || 0) > 0;
  }

  /* ---------------- daily 10-question practice (r8) ---------------- */

  const DAILY_QUESTION_COUNT = 10;

  const PERSONS = [
    { key: 'je', label: 'je', aliases: ['je', "j'", 'j'] },
    { key: 'tu', label: 'tu', aliases: ['tu'] },
    { key: 'il', label: 'il/elle', aliases: ['il', 'elle', 'il/elle', 'il/elle/on', 'on'] },
    { key: 'nous', label: 'nous', aliases: ['nous'] },
    { key: 'vous', label: 'vous', aliases: ['vous'] },
    { key: 'ils', label: 'ils/elles', aliases: ['ils', 'elles', 'ils/elles'] }
  ];
  // Daily prompts treat elle, on and elles as their own questions. Tables stay on the six keys.
  const PRACTICE_PERSONS = [
    { key: 'je', label: 'je', table: 'je' },
    { key: 'tu', label: 'tu', table: 'tu' },
    { key: 'il', label: 'il', table: 'il' },
    { key: 'elle', label: 'elle', table: 'il' },
    { key: 'on', label: 'on', table: 'il' },
    { key: 'nous', label: 'nous', table: 'nous' },
    { key: 'vous', label: 'vous', table: 'vous' },
    { key: 'ils', label: 'ils', table: 'ils' },
    { key: 'elles', label: 'elles', table: 'ils' }
  ];

  const AVOIR_PRESENT = { je: 'ai', tu: 'as', il: 'a', nous: 'avons', vous: 'avez', ils: 'ont' };
  const ETRE_PRESENT = { je: 'suis', tu: 'es', il: 'est', nous: 'sommes', vous: 'êtes', ils: 'sont' };

  const KNOWN_CONJUGATIONS = {
    faire: {
      present: { je: 'fais', tu: 'fais', il: 'fait', nous: 'faisons', vous: 'faites', ils: 'font' },
      imparfait: { je: 'faisais', tu: 'faisais', il: 'faisait', nous: 'faisions', vous: 'faisiez', ils: 'faisaient' },
      futur: { je: 'ferai', tu: 'feras', il: 'fera', nous: 'ferons', vous: 'ferez', ils: 'feront' },
      conditionnel: { je: 'ferais', tu: 'ferais', il: 'ferait', nous: 'ferions', vous: 'feriez', ils: 'feraient' },
      participe: 'fait'
    },
    prendre: {
      present: { je: 'prends', tu: 'prends', il: 'prend', nous: 'prenons', vous: 'prenez', ils: 'prennent' },
      imparfait: { je: 'prenais', tu: 'prenais', il: 'prenait', nous: 'prenions', vous: 'preniez', ils: 'prenaient' },
      futur: { je: 'prendrai', tu: 'prendras', il: 'prendra', nous: 'prendrons', vous: 'prendrez', ils: 'prendront' },
      conditionnel: { je: 'prendrais', tu: 'prendrais', il: 'prendrait', nous: 'prendrions', vous: 'prendriez', ils: 'prendraient' },
      participe: 'pris'
    },
    aller: {
      present: { je: 'vais', tu: 'vas', il: 'va', nous: 'allons', vous: 'allez', ils: 'vont' },
      imparfait: { je: 'allais', tu: 'allais', il: 'allait', nous: 'allions', vous: 'alliez', ils: 'allaient' },
      futur: { je: 'irai', tu: 'iras', il: 'ira', nous: 'irons', vous: 'irez', ils: 'iront' },
      conditionnel: { je: 'irais', tu: 'irais', il: 'irait', nous: 'irions', vous: 'iriez', ils: 'iraient' },
      participe: 'allé',
      participeAlts: ['allé', 'allée', 'allés', 'allées'],
      auxiliary: 'etre'
    },
    etre: {
      present: { je: 'suis', tu: 'es', il: 'est', nous: 'sommes', vous: 'êtes', ils: 'sont' },
      imparfait: { je: 'étais', tu: 'étais', il: 'était', nous: 'étions', vous: 'étiez', ils: 'étaient' },
      futur: { je: 'serai', tu: 'seras', il: 'sera', nous: 'serons', vous: 'serez', ils: 'seront' },
      conditionnel: { je: 'serais', tu: 'serais', il: 'serait', nous: 'serions', vous: 'seriez', ils: 'seraient' },
      participe: 'été'
    },
    avoir: {
      present: { je: 'ai', tu: 'as', il: 'a', nous: 'avons', vous: 'avez', ils: 'ont' },
      imparfait: { je: 'avais', tu: 'avais', il: 'avait', nous: 'avions', vous: 'aviez', ils: 'avaient' },
      futur: { je: 'aurai', tu: 'auras', il: 'aura', nous: 'aurons', vous: 'aurez', ils: 'auront' },
      conditionnel: { je: 'aurais', tu: 'aurais', il: 'aurait', nous: 'aurions', vous: 'auriez', ils: 'auraient' },
      participe: 'eu'
    },
    venir: {
      present: { je: 'viens', tu: 'viens', il: 'vient', nous: 'venons', vous: 'venez', ils: 'viennent' },
      imparfait: { je: 'venais', tu: 'venais', il: 'venait', nous: 'venions', vous: 'veniez', ils: 'venaient' },
      futur: { je: 'viendrai', tu: 'viendras', il: 'viendra', nous: 'viendrons', vous: 'viendrez', ils: 'viendront' },
      conditionnel: { je: 'viendrais', tu: 'viendrais', il: 'viendrait', nous: 'viendrions', vous: 'viendriez', ils: 'viendraient' },
      participe: 'venu',
      participeAlts: ['venu', 'venue', 'venus', 'venues'],
      auxiliary: 'etre'
    },
    boire: {
      present: { je: 'bois', tu: 'bois', il: 'boit', nous: 'buvons', vous: 'buvez', ils: 'boivent' },
      imparfait: { je: 'buvais', tu: 'buvais', il: 'buvait', nous: 'buvions', vous: 'buviez', ils: 'buvaient' },
      futur: { je: 'boirai', tu: 'boiras', il: 'boira', nous: 'boirons', vous: 'boirez', ils: 'boiront' },
      conditionnel: { je: 'boirais', tu: 'boirais', il: 'boirait', nous: 'boirions', vous: 'boiriez', ils: 'boiraient' },
      participe: 'bu'
    },
    mettre: {
      present: { je: 'mets', tu: 'mets', il: 'met', nous: 'mettons', vous: 'mettez', ils: 'mettent' },
      imparfait: { je: 'mettais', tu: 'mettais', il: 'mettait', nous: 'mettions', vous: 'mettiez', ils: 'mettaient' },
      futur: { je: 'mettrai', tu: 'mettras', il: 'mettra', nous: 'mettrons', vous: 'mettrez', ils: 'mettront' },
      conditionnel: { je: 'mettrais', tu: 'mettrais', il: 'mettrait', nous: 'mettrions', vous: 'mettriez', ils: 'mettraient' },
      participe: 'mis'
    },
    voir: {
      present: { je: 'vois', tu: 'vois', il: 'voit', nous: 'voyons', vous: 'voyez', ils: 'voient' },
      imparfait: { je: 'voyais', tu: 'voyais', il: 'voyait', nous: 'voyions', vous: 'voyiez', ils: 'voyaient' },
      futur: { je: 'verrai', tu: 'verras', il: 'verra', nous: 'verrons', vous: 'verrez', ils: 'verront' },
      conditionnel: { je: 'verrais', tu: 'verrais', il: 'verrait', nous: 'verrions', vous: 'verriez', ils: 'verraient' },
      participe: 'vu'
    },
    pouvoir: {
      present: { je: 'peux', tu: 'peux', il: 'peut', nous: 'pouvons', vous: 'pouvez', ils: 'peuvent' },
      imparfait: { je: 'pouvais', tu: 'pouvais', il: 'pouvait', nous: 'pouvions', vous: 'pouviez', ils: 'pouvaient' },
      futur: { je: 'pourrai', tu: 'pourras', il: 'pourra', nous: 'pourrons', vous: 'pourrez', ils: 'pourront' },
      conditionnel: { je: 'pourrais', tu: 'pourrais', il: 'pourrait', nous: 'pourrions', vous: 'pourriez', ils: 'pourraient' },
      participe: 'pu',
      presentAlts: { je: ['peux', 'puis'] }
    },
    vouloir: {
      present: { je: 'veux', tu: 'veux', il: 'veut', nous: 'voulons', vous: 'voulez', ils: 'veulent' },
      imparfait: { je: 'voulais', tu: 'voulais', il: 'voulait', nous: 'voulions', vous: 'vouliez', ils: 'voulaient' },
      futur: { je: 'voudrai', tu: 'voudras', il: 'voudra', nous: 'voudrons', vous: 'voudrez', ils: 'voudront' },
      conditionnel: { je: 'voudrais', tu: 'voudrais', il: 'voudrait', nous: 'voudrions', vous: 'voudriez', ils: 'voudraient' },
      participe: 'voulu'
    },
    devoir: {
      present: { je: 'dois', tu: 'dois', il: 'doit', nous: 'devons', vous: 'devez', ils: 'doivent' },
      imparfait: { je: 'devais', tu: 'devais', il: 'devait', nous: 'devions', vous: 'deviez', ils: 'devaient' },
      futur: { je: 'devrai', tu: 'devras', il: 'devra', nous: 'devrons', vous: 'devrez', ils: 'devront' },
      conditionnel: { je: 'devrais', tu: 'devrais', il: 'devrait', nous: 'devrions', vous: 'devriez', ils: 'devraient' },
      participe: 'dû'
    },
    savoir: {
      present: { je: 'sais', tu: 'sais', il: 'sait', nous: 'savons', vous: 'savez', ils: 'savent' },
      imparfait: { je: 'savais', tu: 'savais', il: 'savait', nous: 'savions', vous: 'saviez', ils: 'savaient' },
      futur: { je: 'saurai', tu: 'sauras', il: 'saura', nous: 'saurons', vous: 'saurez', ils: 'sauront' },
      conditionnel: { je: 'saurais', tu: 'saurais', il: 'saurait', nous: 'saurions', vous: 'sauriez', ils: 'sauraient' },
      participe: 'su'
    },
    dire: {
      present: { je: 'dis', tu: 'dis', il: 'dit', nous: 'disons', vous: 'dites', ils: 'disent' },
      imparfait: { je: 'disais', tu: 'disais', il: 'disait', nous: 'disions', vous: 'disiez', ils: 'disaient' },
      futur: { je: 'dirai', tu: 'diras', il: 'dira', nous: 'dirons', vous: 'direz', ils: 'diront' },
      conditionnel: { je: 'dirais', tu: 'dirais', il: 'dirait', nous: 'dirions', vous: 'diriez', ils: 'diraient' },
      participe: 'dit'
    },
    lire: {
      present: { je: 'lis', tu: 'lis', il: 'lit', nous: 'lisons', vous: 'lisez', ils: 'lisent' },
      imparfait: { je: 'lisais', tu: 'lisais', il: 'lisait', nous: 'lisions', vous: 'lisiez', ils: 'lisaient' },
      futur: { je: 'lirai', tu: 'liras', il: 'lira', nous: 'lirons', vous: 'lirez', ils: 'liront' },
      conditionnel: { je: 'lirais', tu: 'lirais', il: 'lirait', nous: 'lirions', vous: 'liriez', ils: 'liraient' },
      participe: 'lu'
    },
    ecrire: {
      present: { je: 'écris', tu: 'écris', il: 'écrit', nous: 'écrivons', vous: 'écrivez', ils: 'écrivent' },
      imparfait: { je: 'écrivais', tu: 'écrivais', il: 'écrivait', nous: 'écrivions', vous: 'écriviez', ils: 'écrivaient' },
      futur: { je: 'écrirai', tu: 'écriras', il: 'écrira', nous: 'écrirons', vous: 'écrirez', ils: 'écriront' },
      conditionnel: { je: 'écrirais', tu: 'écrirais', il: 'écrirait', nous: 'écririons', vous: 'écririez', ils: 'écriraient' },
      participe: 'écrit'
    },
    ouvrir: {
      present: { je: 'ouvre', tu: 'ouvres', il: 'ouvre', nous: 'ouvrons', vous: 'ouvrez', ils: 'ouvrent' },
      imparfait: { je: 'ouvrais', tu: 'ouvrais', il: 'ouvrait', nous: 'ouvrions', vous: 'ouvriez', ils: 'ouvraient' },
      futur: { je: 'ouvrirai', tu: 'ouvriras', il: 'ouvrira', nous: 'ouvrirons', vous: 'ouvrirez', ils: 'ouvriront' },
      conditionnel: { je: 'ouvrirais', tu: 'ouvrirais', il: 'ouvrirait', nous: 'ouvririons', vous: 'ouvririez', ils: 'ouvriraient' },
      participe: 'ouvert'
    },
    partir: {
      present: { je: 'pars', tu: 'pars', il: 'part', nous: 'partons', vous: 'partez', ils: 'partent' },
      imparfait: { je: 'partais', tu: 'partais', il: 'partait', nous: 'partions', vous: 'partiez', ils: 'partaient' },
      futur: { je: 'partirai', tu: 'partiras', il: 'partira', nous: 'partirons', vous: 'partirez', ils: 'partiront' },
      conditionnel: { je: 'partirais', tu: 'partirais', il: 'partirait', nous: 'partirions', vous: 'partiriez', ils: 'partiraient' },
      participe: 'parti',
      participeAlts: ['parti', 'partie', 'partis', 'parties'],
      auxiliary: 'etre'
    },
    sortir: {
      present: { je: 'sors', tu: 'sors', il: 'sort', nous: 'sortons', vous: 'sortez', ils: 'sortent' },
      imparfait: { je: 'sortais', tu: 'sortais', il: 'sortait', nous: 'sortions', vous: 'sortiez', ils: 'sortaient' },
      futur: { je: 'sortirai', tu: 'sortiras', il: 'sortira', nous: 'sortirons', vous: 'sortirez', ils: 'sortiront' },
      conditionnel: { je: 'sortirais', tu: 'sortirais', il: 'sortirait', nous: 'sortirions', vous: 'sortiriez', ils: 'sortiraient' },
      participe: 'sorti',
      participeAlts: ['sorti', 'sortie', 'sortis', 'sorties'],
      auxiliary: 'etre'
    },
    tenir: {
      present: { je: 'tiens', tu: 'tiens', il: 'tient', nous: 'tenons', vous: 'tenez', ils: 'tiennent' },
      imparfait: { je: 'tenais', tu: 'tenais', il: 'tenait', nous: 'tenions', vous: 'teniez', ils: 'tenaient' },
      futur: { je: 'tiendrai', tu: 'tiendras', il: 'tiendra', nous: 'tiendrons', vous: 'tiendrez', ils: 'tiendront' },
      conditionnel: { je: 'tiendrais', tu: 'tiendrais', il: 'tiendrait', nous: 'tiendrions', vous: 'tiendriez', ils: 'tiendraient' },
      participe: 'tenu'
    },
    croire: {
      present: { je: 'crois', tu: 'crois', il: 'croit', nous: 'croyons', vous: 'croyez', ils: 'croient' },
      imparfait: { je: 'croyais', tu: 'croyais', il: 'croyait', nous: 'croyions', vous: 'croyiez', ils: 'croyaient' },
      futur: { je: 'croirai', tu: 'croiras', il: 'croira', nous: 'croirons', vous: 'croirez', ils: 'croiront' },
      conditionnel: { je: 'croirais', tu: 'croirais', il: 'croirait', nous: 'croirions', vous: 'croiriez', ils: 'croiraient' },
      participe: 'cru'
    },
    suivre: {
      present: { je: 'suis', tu: 'suis', il: 'suit', nous: 'suivons', vous: 'suivez', ils: 'suivent' },
      imparfait: { je: 'suivais', tu: 'suivais', il: 'suivait', nous: 'suivions', vous: 'suiviez', ils: 'suivaient' },
      futur: { je: 'suivrai', tu: 'suivras', il: 'suivra', nous: 'suivrons', vous: 'suivrez', ils: 'suivront' },
      conditionnel: { je: 'suivrais', tu: 'suivrais', il: 'suivrait', nous: 'suivrions', vous: 'suivriez', ils: 'suivraient' },
      participe: 'suivi'
    },
    vivre: {
      present: { je: 'vis', tu: 'vis', il: 'vit', nous: 'vivons', vous: 'vivez', ils: 'vivent' },
      imparfait: { je: 'vivais', tu: 'vivais', il: 'vivait', nous: 'vivions', vous: 'viviez', ils: 'vivaient' },
      futur: { je: 'vivrai', tu: 'vivras', il: 'vivra', nous: 'vivrons', vous: 'vivrez', ils: 'vivront' },
      conditionnel: { je: 'vivrais', tu: 'vivrais', il: 'vivrait', nous: 'vivrions', vous: 'vivriez', ils: 'vivraient' },
      participe: 'vécu'
    },
    connaitre: {
      present: { je: 'connais', tu: 'connais', il: 'connaît', nous: 'connaissons', vous: 'connaissez', ils: 'connaissent' },
      imparfait: { je: 'connaissais', tu: 'connaissais', il: 'connaissait', nous: 'connaissions', vous: 'connaissiez', ils: 'connaissaient' },
      futur: { je: 'connaîtrai', tu: 'connaîtras', il: 'connaîtra', nous: 'connaîtrons', vous: 'connaîtrez', ils: 'connaîtront' },
      conditionnel: { je: 'connaîtrais', tu: 'connaîtrais', il: 'connaîtrait', nous: 'connaîtrions', vous: 'connaîtriez', ils: 'connaîtraient' },
      participe: 'connu'
    },
    recevoir: {
      present: { je: 'reçois', tu: 'reçois', il: 'reçoit', nous: 'recevons', vous: 'recevez', ils: 'reçoivent' },
      imparfait: { je: 'recevais', tu: 'recevais', il: 'recevait', nous: 'recevions', vous: 'receviez', ils: 'recevaient' },
      futur: { je: 'recevrai', tu: 'recevras', il: 'recevra', nous: 'recevrons', vous: 'recevrez', ils: 'recevront' },
      conditionnel: { je: 'recevrais', tu: 'recevrais', il: 'recevrait', nous: 'recevrions', vous: 'recevriez', ils: 'recevraient' },
      participe: 'reçu'
    },
    courir: {
      present: { je: 'cours', tu: 'cours', il: 'court', nous: 'courons', vous: 'courez', ils: 'courent' },
      imparfait: { je: 'courais', tu: 'courais', il: 'courait', nous: 'courions', vous: 'couriez', ils: 'couraient' },
      futur: { je: 'courrai', tu: 'courras', il: 'courra', nous: 'courrons', vous: 'courrez', ils: 'courront' },
      conditionnel: { je: 'courrais', tu: 'courrais', il: 'courrait', nous: 'courrions', vous: 'courriez', ils: 'courraient' },
      participe: 'couru'
    },
    envoyer: {
      present: { je: 'envoie', tu: 'envoies', il: 'envoie', nous: 'envoyons', vous: 'envoyez', ils: 'envoient' },
      imparfait: { je: 'envoyais', tu: 'envoyais', il: 'envoyait', nous: 'envoyions', vous: 'envoyiez', ils: 'envoyaient' },
      futur: { je: 'enverrai', tu: 'enverras', il: 'enverra', nous: 'enverrons', vous: 'enverrez', ils: 'enverront' },
      conditionnel: { je: 'enverrais', tu: 'enverrais', il: 'enverrait', nous: 'enverrions', vous: 'enverriez', ils: 'enverraient' },
      participe: 'envoyé'
    },
    acheter: {
      present: { je: 'achète', tu: 'achètes', il: 'achète', nous: 'achetons', vous: 'achetez', ils: 'achètent' },
      imparfait: { je: 'achetais', tu: 'achetais', il: 'achetait', nous: 'achetions', vous: 'achetiez', ils: 'achetaient' },
      futur: { je: 'achèterai', tu: 'achèteras', il: 'achètera', nous: 'achèterons', vous: 'achèterez', ils: 'achèteront' },
      conditionnel: { je: 'achèterais', tu: 'achèterais', il: 'achèterait', nous: 'achèterions', vous: 'achèteriez', ils: 'achèteraient' },
      participe: 'acheté'
    },
    appeler: {
      present: { je: 'appelle', tu: 'appelles', il: 'appelle', nous: 'appelons', vous: 'appelez', ils: 'appellent' },
      imparfait: { je: 'appelais', tu: 'appelais', il: 'appelait', nous: 'appelions', vous: 'appeliez', ils: 'appelaient' },
      futur: { je: 'appellerai', tu: 'appelleras', il: 'appellera', nous: 'appellerons', vous: 'appellerez', ils: 'appelleront' },
      conditionnel: { je: 'appellerais', tu: 'appellerais', il: 'appellerait', nous: 'appellerions', vous: 'appelleriez', ils: 'appelleraient' },
      participe: 'appelé'
    },
    lever: {
      present: { je: 'lève', tu: 'lèves', il: 'lève', nous: 'levons', vous: 'levez', ils: 'lèvent' },
      imparfait: { je: 'levais', tu: 'levais', il: 'levait', nous: 'levions', vous: 'leviez', ils: 'levaient' },
      futur: { je: 'lèverai', tu: 'lèveras', il: 'lèvera', nous: 'lèverons', vous: 'lèverez', ils: 'lèveront' },
      conditionnel: { je: 'lèverais', tu: 'lèverais', il: 'lèverait', nous: 'lèverions', vous: 'lèveriez', ils: 'lèveraient' },
      participe: 'levé',
      participeAlts: ['levé', 'levée', 'levés', 'levées']
    }
  };

  const VERB_FAMILIES = [
    { base: 'prendre', members: ['apprendre', 'comprendre', 'surprendre', 'reprendre'] },
    { base: 'mettre', members: ['permettre', 'promettre', 'soumettre', 'commettre', 'admettre'] },
    { base: 'tenir', members: ['retenir', 'obtenir', 'appartenir', 'soutenir', 'maintenir'] },
    { base: 'venir', members: ['revenir', 'devenir', 'parvenir', 'survenir', 'intervenir'] },
    { base: 'ouvrir', members: ['couvrir', 'decouvrir', 'découvrir', 'offrir', 'souffrir'] },
    { base: 'ecrire', members: ['écrire', 'ecrire', 'decrire', 'décrire'] },
    { base: 'connaitre', members: ['connaître', 'connaitre', 'reconnaitre', 'reconnaître'] }
  ];

  const ETRE_VERBS = {
    aller: 1, arriver: 1, entrer: 1, rentrer: 1, rester: 1, tomber: 1, retourner: 1,
    venir: 1, revenir: 1, devenir: 1, parvenir: 1, survenir: 1, intervenir: 1,
    naitre: 1, 'naître': 1, mourir: 1, partir: 1, sortir: 1, descendre: 1, monter: 1
  };

  function copyKnown(entry) {
    return JSON.parse(JSON.stringify(entry));
  }

  function lookupKnown(infinitive) {
    const key = verbKey(infinitive);
    if (KNOWN_CONJUGATIONS[key]) return KNOWN_CONJUGATIONS[key];
    if (key === 'etre' || key === 'être') return KNOWN_CONJUGATIONS.etre;
    if (key === 'ecrire' || key === 'écrire') return KNOWN_CONJUGATIONS.ecrire;
    if (key === 'connaitre' || key === 'connaître') return KNOWN_CONJUGATIONS.connaitre;
    for (let i = 0; i < VERB_FAMILIES.length; i++) {
      const fam = VERB_FAMILIES[i];
      const members = fam.members.map(verbKey);
      if (members.indexOf(key) !== -1 && KNOWN_CONJUGATIONS[fam.base]) {
        return KNOWN_CONJUGATIONS[fam.base];
      }
    }
    return null;
  }

  function verbKey(infinitive) {
    return stripAccents(String(infinitive || '').toLowerCase().trim()).replace(/^être$/, 'etre').replace(/^etre$/, 'etre');
  }

  function startsWithVowelOrH(s) {
    return /^[aeiouhâàäéèêëîïôùûü]/i.test(String(s || '').trim());
  }

  function pronounWithForm(personKey, form) {
    const formStr = String(form || '').trim();
    if (personKey === 'je' && startsWithVowelOrH(formStr)) return "j'" + formStr;
    const labels = { je: 'je', tu: 'tu', il: 'il', elle: 'elle', on: 'on', nous: 'nous', vous: 'vous', ils: 'ils', elles: 'elles' };
    return (labels[personKey] || personKey) + ' ' + formStr;
  }

  function splitPronominal(infinitive) {
    const raw = String(infinitive || '').toLowerCase().trim().replace(/’/g, "'");
    const m = raw.match(/^(se|s')\s*(.+)$/);
    if (!m) return null;
    return { reflexive: true, base: m[2].trim() };
  }

  function isEtreVerb(infinitive) {
    if (splitPronominal(infinitive)) return true;
    const key = verbKey(infinitive);
    const known = lookupKnown(infinitive);
    if (known && known.auxiliary === 'etre') return true;
    return !!ETRE_VERBS[key] || !!ETRE_VERBS[String(infinitive || '').toLowerCase().trim()];
  }

  function applyErSpelling(infinitive, tense, table) {
    const inf = String(infinitive || '').toLowerCase().trim();
    if (!table) return table;
    const out = Object.assign({}, table);
    const stem = inf.replace(/se |s'/, '').slice(0, -2);
    PERSONS.forEach(function (p) {
      if (!out[p.key]) return;
      const form = out[p.key];
      if (!form.startsWith(stem)) return;
      const rest = form.slice(stem.length);
      if (inf.endsWith('cer') && /^[aoâà]/.test(rest)) {
        out[p.key] = stem.slice(0, -1) + 'ç' + rest;
      }
      if (inf.endsWith('ger') && /^[aoâà]/.test(rest)) {
        out[p.key] = stem + 'e' + rest;
      }
    });
    return out;
  }

  function isSafeRegularEr(infinitive) {
    const raw = String(infinitive || '').toLowerCase().trim().replace(/’/g, "'");
    if (splitPronominal(raw)) return false;
    if (!raw.endsWith('er') || raw.length < 3) return false;
    // Stem-changing or irregular-adjacent -er verbs: only use a built-in or file forms.
    if (/(eler|eter|yer)$/.test(raw)) return false;
    // e + single consonant + er (acheter, mener, lever) needs è
    const stem = raw.slice(0, -2);
    if (/[aeiouy][^aeiouy]$/.test(stem) && /e[^aeiouy]$/.test(stem) && !/é[^aeiouy]$/.test(stem)) {
      // e in last syllable of stem, like achet-, men-, lev-
      if (/e[^aeiouyh]$/.test(stem)) return false;
    }
    return true;
  }

  function regularConjugation(infinitive, tense) {
    const pronominal = splitPronominal(infinitive);
    const inf = pronominal ? pronominal.base : String(infinitive || '').toLowerCase().trim();
    if (!isSafeRegularEr(inf)) return null;
    if (!inf.endsWith('er') || inf.length < 3) return null;
    const stem = inf.slice(0, -2);
    const out = {};
    if (tense === 'present') {
      out.je = stem + 'e'; out.tu = stem + 'es'; out.il = stem + 'e';
      out.nous = stem + 'ons'; out.vous = stem + 'ez'; out.ils = stem + 'ent';
    } else if (tense === 'imparfait') {
      out.je = stem + 'ais'; out.tu = stem + 'ais'; out.il = stem + 'ait';
      out.nous = stem + 'ions'; out.vous = stem + 'iez'; out.ils = stem + 'aient';
    } else if (tense === 'futur') {
      out.je = inf + 'ai'; out.tu = inf + 'as'; out.il = inf + 'a';
      out.nous = inf + 'ons'; out.vous = inf + 'ez'; out.ils = inf + 'ont';
    } else if (tense === 'conditionnel') {
      out.je = inf + 'ais'; out.tu = inf + 'ais'; out.il = inf + 'ait';
      out.nous = inf + 'ions'; out.vous = inf + 'iez'; out.ils = inf + 'aient';
    } else return null;
    return applyEAccentStem(inf, tense, applyErSpelling(inf, tense, out));
  }

  function applyEAccentStem(infinitive, tense, table) {
    if (!table) return table;
    const inf = String(infinitive || '').toLowerCase().trim();
    const stem = inf.endsWith('er') ? inf.slice(0, -2) : '';
    // préférer, espérer, répéter, protéger: last vowel of the stem is é + consonant(s)
    if (!stem || !/é[^aeiouyhéèêë]+$/i.test(stem)) return table;
    if (tense !== 'present') return table;
    const newStem = stem.replace(/é([^aeiouyhéèêë]+)$/i, 'è$1');
    const out = Object.assign({}, table);
    ['je', 'tu', 'il', 'ils'].forEach(function (person) {
      if (!out[person]) return;
      if (out[person].startsWith(stem)) out[person] = newStem + out[person].slice(stem.length);
    });
    return out;
  }

  function regularParticipe(infinitive) {
    const pronominal = splitPronominal(infinitive);
    const inf = pronominal ? pronominal.base : String(infinitive || '').toLowerCase().trim();
    if (!isSafeRegularEr(inf)) return null;
    if (inf.endsWith('er')) return inf.slice(0, -2) + 'é';
    return null;
  }

  function participleSet(masc) {
    const m = String(masc || '');
    if (!m) return { masc: '', fem: '', mascPl: '', femPl: '' };
    if (m.endsWith('é')) {
      const stem = m.slice(0, -1);
      return { masc: stem + 'é', fem: stem + 'ée', mascPl: stem + 'és', femPl: stem + 'ées' };
    }
    if (m.endsWith('i') || m.endsWith('u') || m.endsWith('is') || m.endsWith('t') || m.endsWith('u')) {
      // parti/venue handled via explicit alts; generic: add e / s / es when it looks like a regular adj
    }
    // Default adjective-like: allé already handled; venu, parti, mort, né, sorti
    if (/(u|i|t|s|é)$/.test(m) && !m.endsWith('és') && !m.endsWith('ées')) {
      const fem = m.endsWith('e') ? m : m + 'e';
      // "mis" → "mise"; "fait" invariable in practice with avoir
      return { masc: m, fem: fem, mascPl: m.endsWith('s') ? m : m + 's', femPl: fem.endsWith('s') ? fem : fem + 's' };
    }
    return { masc: m, fem: m, mascPl: m, femPl: m };
  }

  function displayParticiple(person, set) {
    // Hint only — never invent a form such as vené(e)s. Typed answers use accepted participles.
    if (person === 'nous' || person === 'ils') {
      if (set.masc.endsWith('é')) return set.masc.slice(0, -1) + 'é(e)s';
      if (set.femPl && set.femPl === set.masc + 'es') return set.masc + '(e)s';
      if (set.femPl && set.mascPl && set.femPl === set.mascPl + 'e') return set.mascPl.replace(/s$/, '(e)s');
      return set.masc + '(e)s';
    }
    if (person === 'elles') return set.femPl || set.mascPl;
    if (person === 'il') return set.masc;
    if (person === 'elle') return set.fem || set.masc;
    if (person === 'vous' || person === 'on') {
      if (set.masc.endsWith('é')) return set.masc.slice(0, -1) + 'é(e)(s)';
      return set.masc + '(e)(s)';
    }
    if (set.masc.endsWith('é')) return set.masc.slice(0, -1) + 'é(e)';
    return set.fem && set.fem !== set.masc ? set.masc + '(e)' : set.masc;
  }

  function acceptedParticiples(person, set) {
    if (person === 'je' || person === 'tu') return uniqueStrings([set.masc, set.fem]);
    if (person === 'il') return uniqueStrings([set.masc]);
    if (person === 'elle') return uniqueStrings([set.fem]);
    if (person === 'on') return uniqueStrings([set.masc, set.fem, set.mascPl, set.femPl]);
    if (person === 'nous') return uniqueStrings([set.mascPl, set.femPl]);
    if (person === 'vous') return uniqueStrings([set.masc, set.fem, set.mascPl, set.femPl]);
    if (person === 'ils') return uniqueStrings([set.mascPl]);
    if (person === 'elles') return uniqueStrings([set.femPl]);
    return uniqueStrings([set.masc, set.fem, set.mascPl, set.femPl]);
  }

  function agreementPairs(person, set) {
    const pairs = [];
    function add(subject, pp) {
      if (subject && pp) pairs.push({ subject: subject, pp: pp });
    }
    if (person === 'je') { add('je', set.masc); add('je', set.fem); }
    else if (person === 'tu') { add('tu', set.masc); add('tu', set.fem); }
    else if (person === 'il') { add('il', set.masc); }
    else if (person === 'elle') { add('elle', set.fem); }
    else if (person === 'on') {
      add('on', set.masc);
      if (set.fem && set.fem !== set.masc) add('on', set.fem);
      add('on', set.mascPl);
      add('on', set.femPl);
    } else if (person === 'nous') { add('nous', set.mascPl); add('nous', set.femPl); }
    else if (person === 'vous') {
      [set.masc, set.fem, set.mascPl, set.femPl].forEach(function (pp) { add('vous', pp); });
    } else if (person === 'ils') { add('ils', set.mascPl); }
    else if (person === 'elles') { add('elles', set.femPl); }
    return pairs;
  }

  function joinSubject(subject, body) {
    const form = String(body || '').trim();
    if (subject === 'je' && startsWithVowelOrH(form)) return "j'" + form;
    return subject + ' ' + form;
  }

  function reflexivePronoun(person) {
    return { je: 'me', tu: 'te', il: 'se', elle: 'se', on: 'se', nous: 'nous', vous: 'vous', ils: 'se', elles: 'se' }[person] || 'se';
  }

  function elideReflexive(person, pron, following) {
    if ((person === 'je' || person === 'tu' || person === 'il' || person === 'elle' || person === 'on' || person === 'ils' || person === 'elles') && startsWithVowelOrH(following) && (pron === 'me' || pron === 'te' || pron === 'se')) {
      return "m'".replace('m', pron.charAt(0));
    }
    return pron;
  }

  function attachSubject(person, rest) {
    return pronounWithForm(person, rest);
  }

  function subjectVariants(person, rest, opts) {
    opts = opts || {};
    const out = [];
    const form = String(rest || '').trim();
    function add(subj, body) {
      if (subj === 'je' && startsWithVowelOrH(body)) out.push("j'" + body);
      else out.push(subj + ' ' + body);
    }
    if (person === 'je') add('je', form);
    else if (person === 'tu') add('tu', form);
    else if (person === 'il') add('il', form);
    else if (person === 'elle') add('elle', form);
    else if (person === 'on') add('on', form);
    else if (person === 'nous') add('nous', form);
    else if (person === 'vous') add('vous', form);
    else if (person === 'ils') add('ils', form);
    else if (person === 'elles') add('elles', form);
    else add(person, form);
    out.push(form);
    return uniqueStrings(out);
  }

  function etreSubjectVariants(person, auxForm, participles) {
    const out = [];
    const pps = participles || [];
    function add(subj, aux, pp) {
      const body = aux + ' ' + pp;
      if (subj === 'je' && startsWithVowelOrH(aux)) out.push("j'" + body);
      else out.push(subj + ' ' + body);
      out.push(body);
    }
    pps.forEach(function (pp) {
      if (person === 'je') add('je', auxForm, pp);
      else if (person === 'tu') add('tu', auxForm, pp);
      else if (person === 'il') {
        // il: masculine; elle: feminine; on: either
        const set = participleSet(pps[0]);
        if (pp === set.masc || pp === set.fem) {
          if (pp === set.masc) add('il', auxForm, pp);
          if (pp === set.fem) add('elle', auxForm, pp);
          add('on', auxForm, pp);
        } else {
          add('il', auxForm, pp);
          add('elle', auxForm, pp);
          add('on', auxForm, pp);
        }
      } else if (person === 'nous') add('nous', auxForm, pp);
      else if (person === 'vous') add('vous', auxForm, pp);
      else if (person === 'ils') {
        const set = participleSet(pps[0]);
        if (pp === set.mascPl) add('ils', auxForm, pp);
        else if (pp === set.femPl) add('elles', auxForm, pp);
        else {
          add('ils', auxForm, pp);
          add('elles', auxForm, pp);
        }
      } else add(person, auxForm, pp);
    });
    return uniqueStrings(out);
  }

  function personFromPronoun(pronoun) {
    const raw = String(pronoun || '').trim().toLowerCase().replace(/’/g, "'");
    for (let i = 0; i < PERSONS.length; i++) {
      const p = PERSONS[i];
      if (p.aliases.indexOf(raw) !== -1) return p;
    }
    return null;
  }

  function tableFromConjugationList(list) {
    const out = {};
    (list || []).forEach(function (row) {
      if (!row) return;
      const person = personFromPronoun(row.pronoun || row.person);
      const form = String(row.form || '').trim();
      if (person && form) out[person.key] = form.replace(/^(je|tu|il|elle|nous|vous|ils|elles)\s+/i, '').replace(/^j'/i, '');
    });
    return Object.keys(out).length ? out : null;
  }

  function noteQuotesOtherVerb(note, infinitive) {
    const text = String(note || '');
    const self = verbKey(infinitive);
    if (!self) return false;
    const re = /\b(?:compare(?:d)?(?:\s+to|\s+with)?|unlike|like|cf\.?|see also|as with|comme|contrairement à)\s+(?:the\s+verb\s+)?([A-Za-zÀ-ÿ'’\-]+)/ig;
    let m;
    while ((m = re.exec(text))) {
      const mentioned = String(m[1] || '').replace(/[’']/g, "'").replace(/:$/, '').trim();
      if (!mentioned || /^(the|a|an|this|that|it|to)$/i.test(mentioned)) continue;
      if (verbKey(mentioned) === self) continue;
      if (lookupKnown(mentioned) || /(?:er|ir|re)$/i.test(mentioned) || /^(être|etre|avoir|aller|faire|voir|dire)$/i.test(mentioned)) {
        return true;
      }
    }
    return false;
  }

  function formsMatchKnownTense(parsed, knownTense) {
    if (!parsed || !knownTense) return 0;
    let n = 0;
    PERSONS.forEach(function (p) {
      if (!parsed[p.key] || !knownTense[p.key]) return;
      if (stripAccents(parsed[p.key]).toLowerCase() === stripAccents(knownTense[p.key]).toLowerCase()) n++;
    });
    return n;
  }

  function noteFormsBelongToVerb(parsed, infinitive) {
    if (!parsed) return false;
    const self = lookupKnown(infinitive);
    const tenses = ['present', 'imparfait', 'futur', 'conditionnel'];
    let selfScore = 0;
    if (self) {
      tenses.forEach(function (t) { selfScore = Math.max(selfScore, formsMatchKnownTense(parsed, self[t])); });
    }
    let bestOther = 0;
    Object.keys(KNOWN_CONJUGATIONS).forEach(function (key) {
      if (key === verbKey(infinitive)) return;
      const k = KNOWN_CONJUGATIONS[key];
      tenses.forEach(function (t) { bestOther = Math.max(bestOther, formsMatchKnownTense(parsed, k[t])); });
    });
    if (bestOther >= 3 && bestOther > selfScore) return false;
    if (selfScore >= 3) return true;
    const inf = String(infinitive || '').toLowerCase().replace(/^(se |s')/, '');
    const stem = stripAccents(inf.replace(/(er|ir|re)$/, ''));
    if (stem.length >= 3) {
      const prefix = stem.slice(0, 3);
      const hits = PERSONS.filter(function (p) {
        return parsed[p.key] && stripAccents(parsed[p.key]).toLowerCase().indexOf(prefix) === 0;
      }).length;
      if (hits >= 2) return true;
      if (hits === 0) return false;
    }
    if (self && selfScore === 0 && (parsed.je || parsed.nous)) return false;
    return selfScore > 0 && selfScore >= bestOther;
  }

  function parseConjugationFromNote(note, infinitive) {
    if (noteQuotesOtherVerb(note, infinitive)) return null;
    const text = String(note || '').replace(/[’‘]/g, "'");
    const re = /j(?:e\s+|\')\s*([A-Za-zÀ-ÿ' ]+?)\s*,\s*tu\s+([A-Za-zÀ-ÿ' ]+?)\s*,\s*il(?:\/elle(?:\/on)?)?\s+([A-Za-zÀ-ÿ' ]+?)(?:\s*,\s*nous\s+([A-Za-zÀ-ÿ' ]+?)\s*,\s*vous\s+([A-Za-zÀ-ÿ' ]+?)\s*,\s*ils(?:\/elles)?\s+([A-Za-zÀ-ÿ' ]+?))?(?=[.;]|$)/i;
    const m = text.match(re);
    if (!m) return null;
    const clean = function (s) { return String(s || '').trim().replace(/[.,;:]+$/, '').replace(/^(je|tu|il|elle|nous|vous|ils|elles)\s+/i, '').replace(/^j'/i, ''); };
    const out = { je: clean(m[1]), tu: clean(m[2]), il: clean(m[3]) };
    if (m[4] && m[5] && m[6]) {
      out.nous = clean(m[4]);
      out.vous = clean(m[5]);
      out.ils = clean(m[6]);
    }
    if (!(out.je && out.tu && out.il)) return null;
    if (infinitive && !noteFormsBelongToVerb(out, infinitive)) return null;
    return out;
  }


  function personFromSentence(fr) {
    const s = String(fr || '').trim().replace(/’/g, "'");
    const m = s.match(/^(?:(?:hier|demain|aujourd'hui|avant|ensuite|puis|après|ce soir|cet? \w+|cette \w+|le \w+|l'\w+|quand)[^,]*[,\s]+)?(j'|je|tu|il|elle|on|nous|vous|ils|elles)\b/i);
    if (!m) return null;
    return personFromPronoun(m[1]);
  }

  function literalFormsFromWeek(week, tense) {
    const block = ((week && week.verb && week.verb.tenses) || []).find(function (t) { return t.tense === tense; }) || {};
    const byPerson = {};
    const fromTable = tableFromConjugationList(block.conjugation);
    if (fromTable) Object.keys(fromTable).forEach(function (k) { byPerson[k] = fromTable[k]; });
    const inf = week && week.verb && week.verb.infinitive;
    const fromNote = parseConjugationFromNote(block.rule_note, inf);
    if (fromNote) Object.keys(fromNote).forEach(function (k) { if (!byPerson[k]) byPerson[k] = fromNote[k]; });
    (block.phrases || []).forEach(function (p) {
      if (!p || !p.fr) return;
      const gap = findVerbGap(p.fr, inf, tense);
      if (!gap || !gap.answer) return;
      const person = personFromSentence(p.fr);
      if (!person) return;
      if (!byPerson[person.key]) byPerson[person.key] = gap.answer.replace(/^(je|tu|il|elle|on|nous|vous|ils|elles)\s+/i, '').replace(/^j'/i, '');
    });
    return Object.keys(byPerson).length ? byPerson : null;
  }

  function knownEntry(infinitive) {
    return lookupKnown(infinitive);
  }

  function wrapPronominalSimple(person, verbForm) {
    const refl = reflexivePronoun(person);
    const elided = elideReflexive(person, refl, verbForm);
    const body = (elided.endsWith("'") ? elided : elided + ' ') + verbForm;
    return body;
  }

  function wrapPronominalPc(person, auxForm, pp) {
    const refl = reflexivePronoun(person);
    const elided = elideReflexive(person, refl, auxForm);
    const mid = (elided.endsWith("'") ? elided : elided + ' ') + auxForm + ' ' + pp;
    return mid;
  }

  function practicePersonsForTable(table) {
    return PRACTICE_PERSONS.filter(function (p) {
      return table && (table[p.table] || table[p.key]);
    });
  }

  function tableFormForPerson(table, p) {
    return table[p.table] || table[p.key];
  }

  function auxFormForPerson(aux, p) {
    return aux[p.table] || aux[p.key];
  }

  function conjugationsForTense(week, tense) {
    const verb = week && week.verb ? week.verb : null;
    const infinitive = verb && verb.infinitive;
    const pronominal = splitPronominal(infinitive);
    const baseInf = pronominal ? pronominal.base : infinitive;
    const tenseBlock = ((verb && verb.tenses) || []).find(function (t) { return t.tense === tense; }) || null;
    let table = null;
    let source = null;
    if (tenseBlock && tenseBlock.conjugation) {
      table = tableFromConjugationList(tenseBlock.conjugation);
      if (table) source = 'week';
    }
    const known = lookupKnown(baseInf);
    if (!table && known && known[tense]) {
      table = Object.assign({}, known[tense]);
      source = 'known';
    }
    if (!table && tenseBlock && tenseBlock.rule_note) {
      table = parseConjugationFromNote(tenseBlock.rule_note, baseInf);
      if (table) source = 'note';
    }
    if (tense === 'passe_compose') {
      return conjugationsForPasseCompose(week, infinitive, baseInf, pronominal, known, tenseBlock, table, source);
    }
    if (!table) {
      const generated = regularConjugation(baseInf, tense);
      if (generated) {
        table = generated;
        source = 'regular';
      }
    }
    if (!table) {
      table = literalFormsFromWeek(week, tense);
      if (table) source = 'literal';
    }
    if (!table) return [];
    return practicePersonsForTable(table).map(function (p) {
      let form = tableFormForPerson(table, p);
      // If the week table already included the subject, strip it for the expected bare form
      form = String(form || '').replace(/^(je|tu|il|elle|on|nous|vous|ils|elles)\s+/i, '').replace(/^j'/i, '');
      if (pronominal && source !== 'week') form = wrapPronominalSimple(p.key, form);
      const extraKey = (known && known[tense + 'Alts']) ? (known[tense + 'Alts'][p.key] || known[tense + 'Alts'][p.table] || []) : [];
      const extra = extraKey;
      const alts = subjectVariants(p.key, form).concat(extra).concat(extra.map(function (f) {
        return subjectVariants(p.key, f);
      }).reduce(function (a, b) { return a.concat(b); }, []));
      const display = attachSubject(p.key, form);
      return {
        person: p.key,
        personLabel: p.label,
        form: form,
        expected: form,
        expectedAlts: uniqueStrings(alts.concat([form, display])),
        verified: true,
        source: source
      };
    });
  }

  function invariableParticiple(pp) {
    return /^(fait|été|eu|pu|su|dit|lu|vu|dû|du|voulu|couru|ri|cru|mis|écrit|ouvert|reçu|connu|suivi|vécu|bu|pris)$/i.test(pp);
  }

  function baseParticiple(pp) {
    let m = String(pp || '').trim();
    m = m.replace(/\(e\)s?/g, '').replace(/\(s\)/g, '');
    if (/ées$/.test(m)) return m.slice(0, -3) + 'é';
    if (/és$/.test(m)) return m.slice(0, -1);
    if (/ée$/.test(m)) return m.slice(0, -1);
    return m;
  }

  function specializePcBody(person, body, pronominal) {
    const raw = String(body || '').trim();
    const m = raw.match(/^(?:(?:me|te|se|nous|vous)\s+|(?:m|t|s)')?(suis|es|est|sommes|êtes|etes|sont|ai|as|a|avons|avez|ont)\s+(.+)$/i);
    if (!m) return raw;
    const isEtre = /^(suis|es|est|sommes|êtes|etes|sont)$/i.test(m[1]);
    const auxMap = isEtre
      ? { je: 'suis', tu: 'es', il: 'est', elle: 'est', on: 'est', nous: 'sommes', vous: 'êtes', ils: 'sont', elles: 'sont' }
      : { je: 'ai', tu: 'as', il: 'a', elle: 'a', on: 'a', nous: 'avons', vous: 'avez', ils: 'ont', elles: 'ont' };
    const auxForm = auxMap[person] || m[1];
    let pp = m[2].trim();
    if (isEtre && !invariableParticiple(baseParticiple(pp))) {
      const set = participleSet(baseParticiple(pp));
      pp = displayParticiple(person, set);
    }
    if (pronominal) return wrapPronominalPc(person, auxForm, pp);
    return auxForm + ' ' + pp;
  }

  function pcPracticeAlts(person, body, pronominal) {
    const raw = String(body || '').trim();
    const m = raw.match(/^(?:(?:me|te|se|nous|vous)\s+|(?:m|t|s)')?(suis|es|est|sommes|êtes|etes|sont|ai|as|a|avons|avez|ont)\s+(.+)$/i);
    if (!m) return subjectVariants(person, raw).concat([raw]);
    const isEtre = /^(suis|es|est|sommes|êtes|etes|sont)$/i.test(m[1]);
    const auxMap = isEtre
      ? { je: 'suis', tu: 'es', il: 'est', elle: 'est', on: 'est', nous: 'sommes', vous: 'êtes', ils: 'sont', elles: 'sont' }
      : { je: 'ai', tu: 'as', il: 'a', elle: 'a', on: 'a', nous: 'avons', vous: 'avez', ils: 'ont', elles: 'ont' };
    const auxForm = auxMap[person] || m[1];
    const pp = m[2].trim();
    const alts = [];
    if (isEtre && !invariableParticiple(baseParticiple(pp))) {
      const set = participleSet(baseParticiple(pp));
      agreementPairs(person, set).forEach(function (pair) {
        let mid = auxForm + ' ' + pair.pp;
        if (pronominal) mid = wrapPronominalPc(person, auxForm, pair.pp);
        alts.push(joinSubject(pair.subject, mid));
        alts.push(mid);
      });
    } else {
      const part = baseParticiple(pp);
      let mid = auxForm + ' ' + part;
      if (pronominal) mid = wrapPronominalPc(person, auxForm, part);
      subjectVariants(person, mid).forEach(function (v) { alts.push(v); });
      alts.push(mid);
    }
    return uniqueStrings(alts);
  }

  function conjugationsForPasseCompose(week, infinitive, baseInf, pronominal, known, tenseBlock, table, tableSource) {
    if (table && tableSource === 'week') {
      return practicePersonsForTable(table).map(function (p) {
        const raw = String(tableFormForPerson(table, p));
        const body = raw.replace(/^(je|tu|il|elle|on|nous|vous|ils|elles)\s+/i, '').replace(/^j'/i, '');
        const alts = pcPracticeAlts(p.key, body, pronominal);
        const display = attachSubject(p.key, specializePcBody(p.key, body, pronominal));
        return {
          person: p.key,
          personLabel: p.label,
          form: display,
          expected: display,
          expectedAlts: uniqueStrings(alts.concat([raw, display])),
          verified: true,
          source: 'week',
          needsAuxiliary: /\b(ai|as|a|avons|avez|ont|suis|es|est|sommes|êtes|etes|sont)\b/i.test(body)
        };
      });
    }
    let pp = (known && known.participe) || null;
    if (!pp && isSafeRegularEr(baseInf)) pp = regularParticipe(baseInf);
    if (!pp) {
      // Only forms literally in the file
      const literal = literalFormsFromWeek(week, 'passe_compose');
      if (!literal) return [];
      return practicePersonsForTable(literal).map(function (p) {
        const raw = tableFormForPerson(literal, p);
        const body = String(raw || '').replace(/^(je|tu|il|elle|on|nous|vous|ils|elles)\s+/i, '').replace(/^j'/i, '');
        const alts = pcPracticeAlts(p.key, body, pronominal);
        const display = attachSubject(p.key, specializePcBody(p.key, body, pronominal));
        return {
          person: p.key,
          personLabel: p.label,
          form: display,
          expected: display,
          expectedAlts: uniqueStrings(alts.concat([raw, display])),
          verified: true,
          source: 'literal',
          needsAuxiliary: /\b(ai|as|a|avons|avez|ont|suis|es|est|sommes|êtes|etes|sont)\b/i.test(body)
        };
      });
    }
    const useEtre = pronominal || isEtreVerb(baseInf) || (known && known.auxiliary === 'etre');
    const aux = useEtre ? ETRE_PRESENT : AVOIR_PRESENT;
    const set = participleSet(pp);
    const explicitAlts = (known && known.participeAlts) || null;
    return PRACTICE_PERSONS.map(function (p) {
      let pps;
      if (!useEtre || invariableParticiple(pp)) {
        pps = uniqueStrings((explicitAlts || [pp]).concat([pp]));
      } else if (explicitAlts) {
        pps = acceptedParticiples(p.key, set).filter(function (x) { return explicitAlts.indexOf(x) !== -1 || x.indexOf('(') !== -1; });
        if (!pps.length) pps = acceptedParticiples(p.key, set);
      } else {
        pps = acceptedParticiples(p.key, set);
      }
      const auxForm = auxFormForPerson(aux, p);
      const displayPp = (useEtre && !invariableParticiple(pp)) ? displayParticiple(p.key, set) : pp;
      let displayBody = auxForm + ' ' + displayPp;
      if (pronominal) displayBody = wrapPronominalPc(p.key, auxForm, displayPp);
      const display = attachSubject(p.key, displayBody);
      const alts = [];
      if (useEtre && !invariableParticiple(pp)) {
        agreementPairs(p.key, set).forEach(function (pair) {
          let body = auxForm + ' ' + pair.pp;
          if (pronominal) body = wrapPronominalPc(p.key, auxForm, pair.pp);
          alts.push(joinSubject(pair.subject, body));
          alts.push(body);
        });
      } else {
        pps.forEach(function (part) {
          let body = auxForm + ' ' + part;
          if (pronominal) body = wrapPronominalPc(p.key, auxForm, part);
          subjectVariants(p.key, body).forEach(function (v) { alts.push(v); });
          alts.push(body);
        });
      }
      // Typed answers are real forms only; the display hint may contain (e).
      return {
        person: p.key,
        personLabel: p.label,
        form: display,
        expected: display,
        expectedAlts: uniqueStrings(alts),
        verified: true,
        source: known ? 'known' : 'regular',
        needsAuxiliary: true
      };
    });
  }


  function uniqueStrings(arr) {
    const seen = new Set();
    const out = [];
    (arr || []).forEach(function (s) {
      const v = String(s || '').trim();
      if (!v) return;
      const k = v.toLowerCase();
      if (seen.has(k)) return;
      seen.add(k);
      out.push(v);
    });
    return out;
  }

  function hashSeed(s) {
    let h = 2166136261;
    const str = String(s || '');
    for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619);
    return h >>> 0;
  }

  function seededShuffle(list, seed) {
    const arr = list.slice();
    let a = seed >>> 0;
    const rand = function () {
      a += 0x6D2B79F5;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      const tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
    return arr;
  }

  function tensesForPracticeDay(today) {
    const day = weekdayMon1(today);
    const tense = tenseForWeekday(day);
    if (tense === 'mixed') return ['present', 'passe_compose', 'imparfait', 'futur', 'conditionnel'];
    return [tense];
  }

  function isLastDayOfWeek(today) {
    return weekdayMon1(today) === 7;
  }

  function leadingAdjunct(fr) {
    const s = String(fr || '').trim();
    const m = s.match(/^((?:[A-Za-zÀ-ÿ'’]+,|[A-Za-zÀ-ÿ'’]+(?:\s+[A-Za-zÀ-ÿ'’]+){0,3},))\s+/);
    if (!m) return null;
    const words = m[1].replace(/,$/, '').split(/\s+/);
    if (words.length === 0 || words.length > 4) return null;
    return { text: m[1].trim(), remainder: s.slice(m[0].length).trim() };
  }

  function adjectiveFamily(token) {
    const raw = String(token || '').replace(/[.,;:!?]+$/, '');
    const low = raw.toLowerCase();
    if (!low) return null;
    const families = [
      ['petit', 'petite', 'petits', 'petites'],
      ['grand', 'grande', 'grands', 'grandes'],
      ['bon', 'bonne', 'bons', 'bonnes'],
      ['premier', 'première', 'premiers', 'premières'],
      ['dernier', 'dernière', 'derniers', 'dernières'],
      ['content', 'contente', 'contents', 'contentes'],
      ['pret', 'prêt', 'prete', 'prête', 'prets', 'prêts', 'pretes', 'prêtes']
    ];
    function pack(arr) {
      return { masc: arr[0], fem: arr[1], mascPl: arr[2], femPl: arr[3], forms: arr, original: raw };
    }
    for (let i = 0; i < families.length; i++) {
      if (families[i].indexOf(low) !== -1) return pack(families[i].slice(0, 4));
    }
    if (/é(e)?s?$/i.test(low)) {
      const masc = low.replace(/ées$/i, 'é').replace(/és$/i, 'é').replace(/ée$/i, 'é');
      if (masc.endsWith('é')) return pack([masc, masc + 'e', masc + 's', masc + 'es']);
    }
    if (/(i|u)$/i.test(low) && !/(eau|ou)$/i.test(low)) {
      return pack([low, low + 'e', low + 's', low + 'es']);
    }
    if (/(i|u)e$/i.test(low)) {
      const masc = low.slice(0, -1);
      return pack([masc, low, masc + 's', low + 's']);
    }
    return null;
  }

  function agreementFormsForPhrasePerson(person, fam) {
    if (!fam) return [];
    if (person === 'nous') return [fam.mascPl, fam.femPl];
    if (person === 'vous') return [fam.masc, fam.fem, fam.mascPl, fam.femPl];
    // je, tu, on: singular only
    return [fam.masc, fam.fem];
  }

  function genderPhraseVariants(fr) {
    const s = String(fr || '');
    const person = personFromSentence(s);
    if (!person || person.key === 'il' || person.key === 'ils') return [s];
    const etre = "suis|êtes|est|es|sommes|sont|étaient|étais|était|étions|étiez|seraient|serais|serait|serions|seriez|serons|serez|serai|seras|sera|été";
    const adv = "très|tout|toute|si|bien|peu|assez|vraiment|souvent|déjà";
    const re = new RegExp('(^|[^A-Za-zÀ-ÿ])(' + etre + ')\\s+((?:(?:' + adv + ')\\s+)*)([A-Za-zÀ-ÿ]+)', 'gi');
    const out = [s];
    let m;
    while ((m = re.exec(s))) {
      const fam = adjectiveFamily(m[4]);
      if (!fam) continue;
      agreementFormsForPhrasePerson(person.key, fam).forEach(function (form) {
        if (form.toLowerCase() === m[4].toLowerCase()) return;
        const capped = /[A-ZÀ-Ÿ]/.test(m[4][0]) ? (form.charAt(0).toUpperCase() + form.slice(1)) : form;
        const adjStart = m.index + m[0].length - m[4].length;
        out.push(s.slice(0, adjStart) + capped + s.slice(adjStart + m[4].length));
      });
    }
    return uniqueStrings(out);
  }

  const MOVABLE_PHRASES = [
    "l'hiver dernier", "l'été dernier", "l'année dernière", "la semaine dernière", "le mois dernier",
    "toutes les semaines", "chaque semaine", "tous les jours", "tous les matins",
    "cet après-midi", "cette année", "cette semaine", "cet hiver", "cet été",
    "ce week-end", "ce weekend", "aujourd'hui", "ce soir", "ce matin",
    "avec plaisir", "volontiers",
    "le lundi", "le mardi", "le mercredi", "le jeudi", "le vendredi", "le samedi", "le dimanche",
    "demain", "hier", "avant", "ensuite", "après", "bientôt", "maintenant"
  ];

  function splitLeadingClause(folded) {
    const m = String(folded || '').match(/^(si|s'il|s'ils|quand|lorsque)\b\s+/);
    if (!m) return null;
    const after = folded.slice(m[0].length);
    const subj = "(?:j'|je|tu|il|elle|on|nous|vous|ils|elles)";
    const first = after.match(new RegExp('^' + subj));
    const from = first ? first[0].length : 0;
    const rest = after.slice(from);
    const next = rest.search(new RegExp('\\s' + subj + '\\b'));
    if (next < 0) return null;
    const at = m[0].length + from + next;
    const clause = folded.slice(0, at).trim();
    const core = folded.slice(at).trim();
    if (!clause || !core) return null;
    return { clause: clause, core: core };
  }

  function orderVariants(s) {
    const folded = foldFrSynonyms(s);
    const seen = {};
    const out = [];
    function add(v) {
      const k = foldFrSynonyms(v);
      if (!k || seen[k]) return;
      seen[k] = true;
      out.push(k);
    }
    add(s);
    add(folded);
    MOVABLE_PHRASES.forEach(function (ph) {
      const pn = foldFrSynonyms(ph);
      if (!pn || folded === pn) return;
      if (folded.indexOf(pn) === 0 && folded.length > pn.length && folded.charAt(pn.length) === ' ') {
        const core = folded.slice(pn.length).trim();
        add(core);
        add(core + ' ' + pn);
        add(pn + ' ' + core);
      }
      if (folded.length > pn.length + 1 && folded.slice(-pn.length) === pn && folded.charAt(folded.length - pn.length - 1) === ' ') {
        const core = folded.slice(0, folded.length - pn.length).trim();
        add(core);
        add(pn + ' ' + core);
        add(core + ' ' + pn);
      }
    });
    const clauseRe = /^(si|s'il|s'ils|quand|lorsque)\b/;
    const clauseMidRe = /\s+(si|s'il|s'ils|quand|lorsque)\b/;
    if (clauseRe.test(folded)) {
      const comma = folded.indexOf(',');
      if (comma > 2) {
        const cl = folded.slice(0, comma).trim();
        const core = folded.slice(comma + 1).trim();
        if (core) { add(core + ' ' + cl); add(cl + ' ' + core); }
      } else {
        const split = splitLeadingClause(folded);
        if (split) {
          add(split.core + ' ' + split.clause);
          add(split.clause + ' ' + split.core);
        }
      }
    }
    const clAt = folded.search(clauseMidRe);
    if (clAt > 0) {
      const core = folded.slice(0, clAt).trim();
      const cl = folded.slice(clAt).trim();
      add(core + ' ' + cl);
      add(cl + ' ' + core);
    }
    adverbPlacementVariants(folded).forEach(add);
    return out;
  }

  const LISTED_ADVERBS = ['volontiers', 'avec plaisir'];

  function adverbPlacementVariants(folded) {
    const out = [];
    const t = String(folded || '');
    LISTED_ADVERBS.forEach(function (adv) {
      const pn = foldFrSynonyms(adv);
      if (!pn) return;
      const idx = t.indexOf(pn);
      if (idx < 0) return;
      if (idx > 0 && t.charAt(idx - 1) !== ' ') return;
      const after = idx + pn.length;
      if (after < t.length && t.charAt(after) !== ' ') return;
      const core = (t.slice(0, idx) + ' ' + t.slice(after)).replace(/\s+/g, ' ').trim();
      if (!core) return;
      out.push(pn + ' ' + core);
      out.push(core + ' ' + pn);
      const vm = core.match(/^(j'\S+|(?:je|tu|il|elle|on|nous|vous|ils|elles)(?:\s+(?:me|te|se|nous|vous|m'|t'|s'))?\s+\S+)/i);
      if (vm) {
        const head = vm[1];
        const rest = core.slice(head.length).trim();
        out.push((head + ' ' + pn + (rest ? ' ' + rest : '')).replace(/\s+/g, ' ').trim());
      }
    });
    return out;
  }

  function frenchSentenceMatch(alts, given, stem) {
    const answers = uniqueStrings([given].concat(stem ? [String(stem) + ' ' + given] : []));
    const expecteds = [];
    (alts || []).forEach(function (a) {
      orderVariants(a).forEach(function (v) { expecteds.push(v); });
      genderPhraseVariants(a).forEach(function (g) {
        orderVariants(g).forEach(function (v) { expecteds.push(v); });
      });
    });
    for (let i = 0; i < answers.length; i++) {
      const gotFold = foldFrSynonyms(answers[i]);
      if (!gotFold) continue;
      for (let j = 0; j < expecteds.length; j++) {
        const expFold = foldFrSynonyms(expecteds[j]);
        if (expFold === gotFold) return { correct: true, flag: null };
        if (stripAccents(expFold) === stripAccents(gotFold) && !distinctiveAccentConflict(expecteds[j], answers[i], [])) {
          return { correct: true, flag: 'accents' };
        }
      }
    }
    return null;
  }

  function phraseAlternatives(week, tense, phrase) {
    const fr = String(phrase.fr || '').trim();
    const alts = [fr];
    (phrase.alts || phrase.fr_alts || phrase.accepted || []).forEach(function (a) { if (a) alts.push(String(a)); });
    const adjunct = leadingAdjunct(fr);
    if (adjunct && adjunct.remainder) alts.push(adjunct.remainder);
    // nous ↔ on, using this tense's conjugations when we can
    const rows = conjugationsForTense(week, tense) || [];
    const nousRow = rows.find(function (r) { return r.person === 'nous'; });
    const ilRow = rows.find(function (r) { return r.person === 'il'; });
    function swapNousOn(s) {
      const out = [s];
      if (!nousRow || !ilRow) return out;
      const nousForm = String(nousRow.form || '').replace(/^(je|tu|il|elle|on|nous|vous|ils|elles)\s+/i, '');
      const ilForm = String(ilRow.form || '').replace(/^(je|tu|il|elle|on|nous|vous|ils|elles)\s+/i, '');
      const reNous = new RegExp('\\bnous\\s+' + nousForm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      const reOn = new RegExp('\\bon\\s+' + ilForm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      if (reNous.test(s)) out.push(s.replace(reNous, 'on ' + ilForm));
      if (reOn.test(s)) out.push(s.replace(reOn, 'nous ' + nousForm));
      // auxiliary-only swap as a fallback
      out.push(s.replace(/\bnous avons\b/ig, 'on a').replace(/\bon a\b/ig, 'on a'));
      out.push(s.replace(/\bnous sommes\b/ig, 'on est'));
      return out;
    }
    const expanded = [];
    alts.forEach(function (a) {
      swapNousOn(a).forEach(function (v) {
        genderPhraseVariants(v).forEach(function (g) { expanded.push(g); });
      });
    });
    return uniqueStrings(expanded);
  }

  function makeSentenceQuestion(week, tense, phrase, index, date) {
    const weekId = week.week_id;
    const inf = week.verb.infinitive;
    const adjunct = leadingAdjunct(phrase.fr);
    const alts = phraseAlternatives(week, tense, phrase);
    const expected = phrase.fr;
    const q = {
      id: 'daily:' + weekId + ':' + date + ':' + tense + ':sentence:' + index,
      type: 'sentence',
      prompt: phrase.en,
      promptNote: 'Write the French · ' + inf + ' · ' + tenseLabel(tense),
      expected: expected,
      expectedAlts: alts,
      fr: phrase.fr,
      en: phrase.en,
      gapSentence: null,
      stem: null,
      audio_url: phrase.audio_url || null,
      infinitive: inf,
      tense: tense,
      person: null,
      reused: false,
      phraseIndex: index
    };
    if (adjunct && adjunct.remainder) {
      q.stem = adjunct.text.endsWith(',') ? adjunct.text + ' ' : adjunct.text + ' ';
      q.gapSentence = q.stem + '_____';
      q.promptNote = 'Continue the French · ' + inf + ' · ' + tenseLabel(tense);
      q.expectedAlts = uniqueStrings(alts.concat([adjunct.remainder, phrase.fr]));
    }
    return q;
  }

  function joinLead(lead, answer) {
    const head = String(lead || '').replace(/\s+$/, '');
    const body = String(answer || '').trim();
    if (!head) return body;
    if (/'$/.test(head)) return head + body;
    return head + ' ' + body;
  }

  function gapSubjectAlts(gap, fullFr) {
    const alts = [];
    const display = String((gap && gap.display) || '');
    const answer = String((gap && gap.answer) || '');
    const prefix = display.split('_____')[0] || '';
    const suffix = display.split('_____')[1] || '';
    if (prefix) {
      alts.push((joinLead(prefix, answer) + suffix).trim());
      alts.push(joinLead(prefix, answer).trim());
    }
    if (fullFr) alts.push(fullFr);
    const lead = prefix.replace(/\s+$/, '');
    if (lead) alts.push(joinLead(lead, answer + suffix), joinLead(lead, answer));
    const subj = lead.match(/(j'|je|tu|il|elle|on|nous|vous|ils|elles)$/i);
    if (subj) {
      const pron = subj[1];
      // j' + vowel-initial auxiliary only; never "je ai" or "jefais"
      if (/^j'/i.test(pron)) alts.push(pron + answer);
      else alts.push(pron + ' ' + answer);
      if (/^nous$/i.test(pron)) {
        if (/^avons\s+/.test(answer)) alts.push('on ' + answer.replace(/^avons\s+/, 'a '));
        if (/^sommes\s+/.test(answer)) alts.push('on ' + answer.replace(/^sommes\s+/, 'est '));
      }
    }
    return uniqueStrings(alts);
  }

  function makeGapQuestion(week, tense, phrase, index, date) {
    const gap = findVerbGap(phrase.fr, week.verb.infinitive, tense);
    if (!gap) return null;
    const weekId = week.week_id;
    const inf = week.verb.infinitive;
    return {
      id: 'daily:' + weekId + ':' + date + ':' + tense + ':gap:' + index,
      type: 'verb-gap',
      prompt: phrase.en,
      promptNote: 'Fill the gap · ' + inf + ' · ' + tenseLabel(tense),
      expected: gap.answer,
      expectedAlts: uniqueStrings([gap.answer, phrase.fr]
        .concat(gapSubjectAlts(gap, phrase.fr))
        .concat(phraseAlternatives(week, tense, phrase))),
      fr: phrase.fr,
      en: phrase.en,
      gapSentence: gap.display,
      phraseIndex: index,
      audio_url: phrase.audio_url || null,
      infinitive: inf,
      tense: tense,
      person: null,
      reused: false
    };
  }

  function makeConjQuestion(week, tense, row, date) {
    const weekId = week.week_id;
    const inf = week.verb.infinitive;
    return {
      id: 'daily:' + weekId + ':' + date + ':' + tense + ':conj:' + row.person,
      type: 'conjugation',
      prompt: 'Write the ' + tenseLabel(tense) + ' of ' + inf + ' for ' + row.personLabel + '.'
        + (tense === 'passe_compose' || row.needsAuxiliary ? ' Include the auxiliary.' : ''),
      promptNote: inf + ' · ' + tenseLabel(tense) + ' · ' + row.personLabel
        + (tense === 'passe_compose' || row.needsAuxiliary ? ' · include the auxiliary' : ''),
      expected: row.expected,
      expectedAlts: row.expectedAlts || [],
      fr: row.form,
      en: '',
      gapSentence: null,
      audio_url: null,
      infinitive: inf,
      tense: tense,
      person: row.person,
      reused: false
    };
  }

  function cloneQuestion(q, suffix) {
    const copy = Object.assign({}, q);
    copy.id = q.id + ':' + suffix;
    copy.reused = true;
    copy.expectedAlts = (q.expectedAlts || []).slice();
    return copy;
  }

  function makeTranslateQuestion(week, tense, phrase, index, date) {
    const weekId = week.week_id;
    return {
      id: 'daily:' + weekId + ':' + date + ':' + tense + ':translate:' + index,
      type: 'translate',
      prompt: phrase.fr,
      promptNote: 'Write the English · ' + tenseLabel(tense),
      expected: phrase.en,
      expectedAlts: uniqueStrings([phrase.en].concat(phrase.en_alts || phrase.accepted_en || [])),
      fr: phrase.fr,
      en: phrase.en,
      gapSentence: null,
      audio_url: phrase.audio_url || null,
      infinitive: week.verb.infinitive,
      tense: tense,
      person: null,
      reused: false,
      phraseIndex: index
    };
  }

  function buildQuestionPool(week, today, tenses) {
    const pool = { sentence: [], gap: [], conjugation: [], translate: [] };
    (tenses || []).forEach(function (tense) {
      const block = ((week.verb && week.verb.tenses) || []).find(function (t) { return t.tense === tense; }) || { phrases: [] };
      const phrases = block.phrases || [];
      phrases.forEach(function (phrase, i) {
        if (phrase && phrase.fr && phrase.en) {
          pool.sentence.push(makeSentenceQuestion(week, tense, phrase, i, today));
          const gap = makeGapQuestion(week, tense, phrase, i, today);
          if (gap) pool.gap.push(gap);
          pool.translate.push(makeTranslateQuestion(week, tense, phrase, i, today));
        }
      });
      conjugationsForTense(week, tense).forEach(function (row) {
        pool.conjugation.push(makeConjQuestion(week, tense, row, today));
      });
    });
    return pool;
  }

  function phraseKey(q) {
    if (!q || q.type === 'conjugation') return null;
    return [q.tense || '', q.fr || '', q.phraseIndex != null ? q.phraseIndex : ''].join('|');
  }

  function questionFingerprint(q) {
    if (!q) return '';
    if (q.type === 'conjugation') {
      return 'c|' + (q.tense || '') + '|' + (q.person || '') + '|' + silentNormalise(q.expected || q.fr || '');
    }
    return (q.type || '') + '|' + (q.tense || '') + '|' + silentNormalise(q.fr || '') + '|' + silentNormalise(q.prompt || '');
  }

  function pickDistinctTen(pool, seed, mixed) {
    const picked = [];
    const usedIds = new Set();
    const usedPhrases = new Set();
    const usedPrints = new Set();
    const take = function (list, n, uniquePhrase, keepOrder) {
      const source = keepOrder ? (list || []).slice() : seededShuffle(list || [], seed + picked.length * 17 + n);
      for (let i = 0; i < source.length && n > 0; i++) {
        const q = source[i];
        if (!q || usedIds.has(q.id)) continue;
        const fp = questionFingerprint(q);
        if (fp && usedPrints.has(fp)) continue;
        const pk = phraseKey(q);
        if (uniquePhrase && pk && usedPhrases.has(pk)) continue;
        usedIds.add(q.id);
        if (fp) usedPrints.add(fp);
        if (pk) usedPhrases.add(pk);
        picked.push(q);
        n--;
      }
      return n;
    };

    function uniquePhraseCount() {
      const keys = new Set();
      [].concat(pool.sentence || [], pool.translate || [], pool.gap || []).forEach(function (q) {
        const pk = phraseKey(q);
        if (pk) keys.add(pk);
      });
      return keys.size;
    }

    function takeMixedPhrases(limit) {
      const groups = [];
      const map = new Map();
      function add(q) {
        const pk = phraseKey(q);
        if (!pk || !q) return;
        if (!map.has(pk)) {
          const g = { key: pk, byType: {} };
          map.set(pk, g);
          groups.push(g);
        }
        const g = map.get(pk);
        if (!g.byType[q.type]) g.byType[q.type] = q;
      }
      (pool.sentence || []).forEach(add);
      (pool.translate || []).forEach(add);
      (pool.gap || []).forEach(add);
      const shuffled = seededShuffle(groups, seed + 11);
      const typeOrder = ['sentence', 'translate', 'verb-gap'];
      const typeCounts = { sentence: 0, translate: 0, 'verb-gap': 0 };
      const chosen = [];
      shuffled.forEach(function (g) {
        if (chosen.length >= limit) return;
        const preferred = typeOrder.slice().sort(function (a, b) {
          const diff = (typeCounts[a] || 0) - (typeCounts[b] || 0);
          if (diff) return diff;
          return typeOrder.indexOf(a) - typeOrder.indexOf(b);
        });
        let q = null;
        for (let i = 0; i < preferred.length; i++) {
          if (g.byType[preferred[i]]) { q = g.byType[preferred[i]]; break; }
        }
        if (!q) q = g.byType.sentence || g.byType.translate || g.byType['verb-gap'];
        if (q) {
          chosen.push(q);
          typeCounts[q.type] = (typeCounts[q.type] || 0) + 1;
        }
      });
      // Gaps last in the phrase block so they are not given away by an earlier item.
      const rank = { sentence: 0, translate: 1, 'verb-gap': 2 };
      chosen.sort(function (a, b) { return (rank[a.type] || 9) - (rank[b.type] || 9); });
      take(chosen, chosen.length, true, true);
    }

    if (!mixed) {
      // Weekdays: today's phrases first (each phrase once), then distinct persons.
      // When there are enough conjugations, cap phrases at 4 so the ten stays mixed
      // (about 3–4 phrase items and 6–7 conjugations when 3 phrases exist).
      const nPhrases = uniquePhraseCount();
      const nConj = (pool.conjugation || []).length;
      const phraseLimit = nConj >= 6 ? Math.min(nPhrases, 4) : nPhrases;
      takeMixedPhrases(phraseLimit);
      take(pool.conjugation, DAILY_QUESTION_COUNT - picked.length, false, false);
    } else {
      // Weekends stay mixed across tenses.
      take(pool.conjugation, 4, false);
      take(pool.sentence, DAILY_QUESTION_COUNT - picked.length, true);
      take(pool.translate, DAILY_QUESTION_COUNT - picked.length, true);
      take(pool.gap, DAILY_QUESTION_COUNT - picked.length, true);
      take(pool.conjugation, DAILY_QUESTION_COUNT - picked.length, false);
    }
    // Unused unique phrases or persons only — never a second type of a used phrase.
    take(pool.sentence, DAILY_QUESTION_COUNT - picked.length, true);
    take(pool.translate, DAILY_QUESTION_COUNT - picked.length, true);
    take(pool.gap, DAILY_QUESTION_COUNT - picked.length, true);
    take(pool.conjugation, DAILY_QUESTION_COUNT - picked.length, false);
    const leftovers = [].concat(
      pool.conjugation || [], pool.sentence || [], pool.translate || [], pool.gap || []
    );
    take(leftovers, DAILY_QUESTION_COUNT - picked.length, true);
    let reused = false;
    let i = 0;
    while (picked.length < DAILY_QUESTION_COUNT && leftovers.length) {
      const base = leftovers[i % leftovers.length];
      const copy = cloneQuestion(base, 'r' + (Math.floor(i / leftovers.length) + 2));
      const fp = questionFingerprint(copy);
      picked.push(copy);
      reused = true;
      if (fp) usedPrints.add(fp);
      i++;
      if (i > 40) break;
    }
    return { questions: picked.slice(0, DAILY_QUESTION_COUNT), reused: reused };
  }

  function buildDailyQuestions(week, today) {
    const tenses = tensesForPracticeDay(today);
    const tense = tenses.length === 1 ? tenses[0] : 'mixed';
    const pool = buildQuestionPool(week, today, tenses);
    const seed = hashSeed((week.week_id || '') + '|' + today + '|' + tense);
    const filled = pickDistinctTen(pool, seed, tense === 'mixed');
    return {
      questions: filled.questions,
      tense: tense,
      reused: filled.reused,
      poolSize: pool.sentence.length + pool.gap.length + pool.conjugation.length + pool.translate.length
    };
  }

  function emptyPractice() {
    return { weeks: {} };
  }

  function sanitizeWrongList(list) {
    if (!Array.isArray(list)) return [];
    return list.map(function (q) {
      if (!q || typeof q !== 'object' || Array.isArray(q)) return null;
      return {
        id: String(q.id || ''),
        type: q.type || 'sentence',
        prompt: q.prompt || '',
        promptNote: q.promptNote || '',
        expected: q.expected || '',
        expectedAlts: Array.isArray(q.expectedAlts) ? q.expectedAlts.slice() : [],
        fr: q.fr || '',
        en: q.en || '',
        gapSentence: q.gapSentence || null,
        audio_url: q.audio_url || null,
        infinitive: q.infinitive || '',
        tense: q.tense || null,
        person: q.person || null,
        reused: !!q.reused,
        sourceDate: q.sourceDate || q.date || null,
        stem: q.stem || null,
        phraseIndex: q.phraseIndex != null ? q.phraseIndex : null
      };
    }).filter(function (q) { return q && q.id && q.expected; });
  }

  function sanitizePractice(raw) {
    const out = emptyPractice();
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
    const weeks = raw.weeks && typeof raw.weeks === 'object' && !Array.isArray(raw.weeks) ? raw.weeks : {};
    Object.keys(weeks).forEach(function (id) {
      const w = weeks[id];
      if (!w || typeof w !== 'object' || Array.isArray(w)) return;
      const weekId = normaliseWeekId(w.week_id || id) || w.week_id || id;
      const days = {};
      const rawDays = w.days && typeof w.days === 'object' && !Array.isArray(w.days) ? w.days : {};
      Object.keys(rawDays).forEach(function (d) {
        const day = rawDays[d];
        if (!day || typeof day !== 'object' || Array.isArray(day)) return;
        days[d] = {
          date: day.date || d,
          tense: day.tense || null,
          asked: Number(day.asked) || 0,
          correct: Number(day.correct) || 0,
          completed: !!day.completed,
          wrong: sanitizeWrongList(day.wrong)
        };
      });
      let review = null;
      if (w.review && typeof w.review === 'object' && !Array.isArray(w.review)) {
        const attempts = Array.isArray(w.review.attempts) ? w.review.attempts.map(function (a) {
          if (!a || typeof a !== 'object') return null;
          return { asked: Number(a.asked) || 0, correct: Number(a.correct) || 0, at: a.at || null };
        }).filter(Boolean) : [];
        const best = (w.review.best && typeof w.review.best === 'object')
          ? { asked: Number(w.review.best.asked) || 0, correct: Number(w.review.best.correct) || 0 }
          : { asked: Number(w.review.asked) || 0, correct: Number(w.review.correct) || 0 };
        const latest = (w.review.latest && typeof w.review.latest === 'object')
          ? { asked: Number(w.review.latest.asked) || 0, correct: Number(w.review.latest.correct) || 0 }
          : (attempts.length ? attempts[attempts.length - 1] : best);
        review = {
          asked: best.asked,
          correct: best.correct,
          completed: !!w.review.completed,
          wrong: sanitizeWrongList(w.review.wrong),
          coveredIds: Array.isArray(w.review.coveredIds) ? w.review.coveredIds.map(String) : [],
          attempts: attempts,
          best: best,
          latest: latest,
          total: (w.review.total && typeof w.review.total === 'object')
            ? { asked: Number(w.review.total.asked) || 0, correct: Number(w.review.total.correct) || 0 }
            : attempts.reduce(function (acc, a) {
                acc.asked += a.asked || 0;
                acc.correct += a.correct || 0;
                return acc;
              }, { asked: 0, correct: 0 })
        };
      }
      out.weeks[weekId] = { week_id: weekId, days: days, review: review };
    });
    return out;
  }

  function ensurePractice(state) {
    if (!state.practice || typeof state.practice !== 'object' || Array.isArray(state.practice)) {
      state.practice = emptyPractice();
    }
    if (!state.practice.weeks || typeof state.practice.weeks !== 'object') state.practice.weeks = {};
    return state.practice;
  }

  function ensureWeekPractice(state, weekId) {
    const practice = ensurePractice(state);
    const id = normaliseWeekId(weekId) || weekId;
    if (!practice.weeks[id]) practice.weeks[id] = { week_id: id, days: {}, review: null };
    if (!practice.weeks[id].days) practice.weeks[id].days = {};
    return practice.weeks[id];
  }

  function weekForDate(state, today) {
    const id = isoWeekId(today);
    return (state.content && state.content.weeks && (state.content.weeks[id] || state.content.weeks[normaliseWeekId(id)])) || null;
  }

  function isPracticeSession(session) {
    return !!(session && (session.kind === 'daily' || session.kind === 'week-review'));
  }

  function questionSignature(q) {
    return [q.type, q.tense || '', q.person || '', String(q.expected || '').toLowerCase(), String(q.prompt || '').toLowerCase()].join('|');
  }

  function listWeekWrongQuestions(state, weekId) {
    const weekPr = ensureWeekPractice(state, weekId);
    const seen = new Set();
    const out = [];
    const dates = Object.keys(weekPr.days || {}).sort();
    dates.forEach(function (d) {
      sanitizeWrongList((weekPr.days[d] && weekPr.days[d].wrong) || []).forEach(function (q) {
        const sig = questionSignature(q);
        if (seen.has(sig) || seen.has(q.id)) return;
        seen.add(sig);
        seen.add(q.id);
        const copy = Object.assign({}, q, { sourceDate: q.sourceDate || d });
        out.push(copy);
      });
    });
    return out;
  }

  function uncoveredWeekWrongs(state, weekId) {
    const weekPr = ensureWeekPractice(state, weekId);
    const all = listWeekWrongQuestions(state, weekId);
    const covered = new Set((weekPr.review && weekPr.review.coveredIds) || []);
    if (!weekPr.review || !weekPr.review.completed) return all;
    return all.filter(function (q) { return !covered.has(q.id); });
  }

  function sundayOfWeek(weekId) {
    const mon = mondayOfIsoWeek(weekId);
    return mon ? addDays(mon, 6) : null;
  }

  function listPendingReviews(state, today) {
    today = today || todayISO();
    const practice = state && state.practice && state.practice.weeks ? state.practice.weeks : {};
    const currentId = isoWeekId(today);
    const out = [];
    Object.keys(practice).forEach(function (id) {
      const wrongs = uncoveredWeekWrongs(state, id);
      if (!wrongs.length) return;
      const sunday = sundayOfWeek(id);
      if (!sunday) return;
      if (id === currentId) {
        if (isLastDayOfWeek(today)) out.push({ week_id: id, current: true, questions: wrongs });
      } else if (compareWeekIds(id, currentId) < 0 && today > sunday) {
        out.push({ week_id: id, current: false, questions: wrongs });
      }
    });
    out.sort(function (a, b) { return compareWeekIds(a.week_id, b.week_id); });
    return out;
  }

  function needsWeekReview(state, today) {
    return listPendingReviews(state, today).length > 0;
  }

  function dayScore(state, today) {
    const weekId = isoWeekId(today);
    const weekPr = state.practice && state.practice.weeks && state.practice.weeks[weekId];
    if (!weekPr || !weekPr.days || !weekPr.days[today]) return null;
    return weekPr.days[today];
  }

  function weekScore(state, weekId) {
    const id = normaliseWeekId(weekId) || weekId;
    const weekPr = state.practice && state.practice.weeks && state.practice.weeks[id];
    if (!weekPr) return { week_id: id, asked: 0, correct: 0, days: {}, review: null, hasData: false };
    let asked = 0;
    let correct = 0;
    const days = {};
    Object.keys(weekPr.days || {}).sort().forEach(function (d) {
      const day = weekPr.days[d];
      days[d] = day;
      if (day && day.completed) {
        asked += 10;
        correct += day.correct || 0;
      }
    });
    const review = weekPr.review
      ? Object.assign({}, weekPr.review, { display: formatReviewScore(weekPr.review) })
      : null;
    return {
      week_id: id,
      asked: asked,
      correct: correct,
      days: days,
      review: review,
      hasData: asked > 0 || !!(review && (review.asked || (review.best && review.best.asked) || review.completed)),
      unfinished: Object.keys(days).filter(function (d) { return days[d] && days[d].asked && !days[d].completed; }).length
    };
  }

  function formatDayBreakdown(state, weekId) {
    const score = weekScore(state, weekId);
    const weekStart = mondayOfIsoWeek(weekId);
    if (!weekStart) return [];
    const labels = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    const out = [];
    for (let i = 0; i < 7; i++) {
      const date = addDays(weekStart, i);
      const day = score.days[date];
      out.push({
        date: date,
        label: labels[i],
        asked: day ? day.asked : 0,
        correct: day ? day.correct : 0,
        completed: !!(day && day.completed),
        started: !!(day && day.asked),
        unfinished: !!(day && day.asked && !day.completed)
      });
    }
    return out;
  }

  function formatScore(correct, asked) {
    return String(correct || 0) + '/' + String(asked || 0);
  }

  function startDailySession(state, today, opts) {
    opts = opts || {};
    today = today || todayISO();
    const week = weekForDate(state, today);
    if (!week || !week.verb || !week.verb.infinitive) {
      return { ok: false, error: 'No verb this week yet.' };
    }
    if (state.session && isPracticeSession(state.session) && !state.session.finished && state.session.queue && state.session.queue.length) {
      if (state.session.kind === 'daily' && state.session.today === today) {
        return { ok: true, session: state.session, continued: true, reused: !!state.session.reused };
      }
      if (state.session.kind === 'week-review') {
        return { ok: false, error: 'Finish the week review first, or continue it from Home.', reviewInProgress: true };
      }
      if (state.session.kind === 'daily' && state.session.today !== today) {
        abandonPracticeSession(state, state.session);
      }
    }
    const existing = dayScore(state, today);
    if (existing && existing.completed && !opts.restart) {
      return { ok: false, alreadyDone: true, score: existing };
    }
    const built = buildDailyQuestions(week, today);
    if (!built.questions.length) {
      return { ok: false, error: 'No questions could be made for today.' };
    }
    const items = {};
    built.questions.forEach(function (q) { items[q.id] = q; });
    const session = {
      kind: 'daily',
      today: today,
      week_id: week.week_id,
      tense: built.tense,
      tenseLabel: tenseLabel(built.tense),
      queue: built.questions.map(function (q) { return q.id; }),
      items: items,
      practiceCards: items,
      index: 0,
      results: {},
      correct: 0,
      asked: 0,
      finished: false,
      reused: built.reused,
      log: []
    };
    state.session = session;
    const weekPr = ensureWeekPractice(state, week.week_id);
    if (!weekPr.days[today] || opts.restart) {
      weekPr.days[today] = {
        date: today,
        tense: built.tense,
        asked: 0,
        correct: 0,
        completed: false,
        wrong: []
      };
    }
    return { ok: true, session: session, continued: false, reused: built.reused, poolSize: built.poolSize };
  }

  function startWeekReviewSession(state, today, opts) {
    opts = opts || {};
    today = today || todayISO();
    const pending = listPendingReviews(state, today);
    const wantedId = opts.weekId || (pending[0] && pending[0].week_id) || (weekForDate(state, today) && weekForDate(state, today).week_id);
    if (!wantedId) return { ok: false, error: 'No verb this week yet.' };
    const allowed = pending.some(function (p) { return p.week_id === wantedId; });
    if (!allowed && !opts.force) {
      if (isoWeekId(today) === wantedId && !isLastDayOfWeek(today)) {
        return { ok: false, error: 'Week review is at the end of the week.' };
      }
      if (!uncoveredWeekWrongs(state, wantedId).length) return { ok: false, alreadyDone: true, empty: true };
      return { ok: false, error: 'Week review is not available yet.' };
    }
    if (state.session && isPracticeSession(state.session) && !state.session.finished && state.session.queue && state.session.queue.length) {
      if (state.session.kind === 'week-review' && state.session.week_id === wantedId) {
        return { ok: true, session: state.session, continued: true };
      }
      if (state.session.kind === 'daily' && state.session.today === today) {
        return { ok: false, error: 'Finish today’s ten first, or continue it from Home.', dailyInProgress: true };
      }
      abandonPracticeSession(state, state.session);
    }
    const wrongs = uncoveredWeekWrongs(state, wantedId);
    if (!wrongs.length) return { ok: false, alreadyDone: true, empty: true };
    const items = {};
    const questions = wrongs.map(function (q, i) {
      const copy = Object.assign({}, q);
      copy.id = 'review:' + wantedId + ':' + (q.id || i);
      copy.sourceId = q.id;
      items[copy.id] = copy;
      return copy;
    });
    const session = {
      kind: 'week-review',
      today: today,
      week_id: wantedId,
      tense: 'review',
      tenseLabel: 'Week review',
      queue: questions.map(function (q) { return q.id; }),
      items: items,
      practiceCards: items,
      index: 0,
      results: {},
      correct: 0,
      asked: 0,
      finished: false,
      reused: false,
      log: [],
      sourceIds: questions.map(function (q) { return q.sourceId; })
    };
    state.session = session;
    return { ok: true, session: session, continued: false };
  }

  function lookupPracticeQuestion(session, id) {
    if (!session) return null;
    return (session.items && session.items[id]) || (session.practiceCards && session.practiceCards[id]) || null;
  }

  function recordPracticeAnswer(state, session, cardId, correct) {
    if (!isPracticeSession(session)) return session;
    const q = lookupPracticeQuestion(session, cardId);
    session.results = session.results || {};
    if (!session.results[cardId]) {
      session.asked = (session.asked || 0) + 1;
      if (correct) session.correct = (session.correct || 0) + 1;
    } else if (session.results[cardId].correct !== correct) {
      if (correct && !session.results[cardId].correct) session.correct = (session.correct || 0) + 1;
      if (!correct && session.results[cardId].correct) session.correct = Math.max(0, (session.correct || 0) - 1);
    }
    session.results[cardId] = { correct: !!correct, at: Date.now() };
    session.log = session.log || [];
    session.log.push({ id: cardId, correct: !!correct, at: Date.now() });

    if (session.kind === 'daily') {
      const weekPr = ensureWeekPractice(state, session.week_id);
      const day = weekPr.days[session.today] || (weekPr.days[session.today] = {
        date: session.today, tense: session.tense, asked: 0, correct: 0, completed: false, wrong: []
      });
      day.asked = session.asked;
      day.correct = session.correct;
      day.wrong = day.wrong || [];
      if (!correct && q) {
        const snap = Object.assign({}, q, { sourceDate: session.today });
        const exists = day.wrong.some(function (w) { return w.id === snap.id; });
        if (!exists) day.wrong.push(snap);
      } else if (correct && q) {
        day.wrong = day.wrong.filter(function (w) { return w.id !== q.id; });
      }
    }
    if (correct && q) {
      removeWrongFromWeek(state, session.week_id, q.sourceId || q.id);
    }
    return session;
  }

  function removeWrongFromWeek(state, weekId, questionId) {
    if (!questionId) return;
    const weekPr = ensureWeekPractice(state, weekId);
    Object.keys(weekPr.days || {}).forEach(function (d) {
      const day = weekPr.days[d];
      if (!day || !Array.isArray(day.wrong)) return;
      day.wrong = day.wrong.filter(function (w) {
        return w.id !== questionId && w.id !== questionId.replace(/^review:[^:]+:/, '');
      });
    });
  }

  function bumpPracticeStreak(state, today) {
    if (!state.streak) state.streak = { count: 0, lastActiveDate: null, skips: {} };
    const last = state.streak.lastActiveDate;
    if (last === today) return state.streak.count || 0;
    if (last && addDays(last, 1) === today) state.streak.count = (state.streak.count || 0) + 1;
    else state.streak.count = 1;
    state.streak.lastActiveDate = today;
    return state.streak.count;
  }

  function reviewTotals(review) {
    const attempts = (review && Array.isArray(review.attempts)) ? review.attempts : [];
    if (review && review.total && review.total.asked) return { asked: review.total.asked, correct: review.total.correct || 0 };
    let asked = 0, correct = 0;
    attempts.forEach(function (a) { asked += a.asked || 0; correct += a.correct || 0; });
    return { asked: asked, correct: correct };
  }

  function formatReviewScore(review) {
    if (!review) return '';
    const latest = (review.latest && review.latest.asked)
      ? review.latest
      : { asked: review.asked || 0, correct: review.correct || 0 };
    const best = (review.best && review.best.asked) ? review.best : latest;
    const attempts = Array.isArray(review.attempts) ? review.attempts : [];
    const total = reviewTotals(review);
    if (!latest.asked && !best.asked && !total.asked) return '';
    if (attempts.length <= 1 && best.asked === latest.asked && best.correct === latest.correct) {
      return (latest.correct || 0) + '/' + (latest.asked || 0);
    }
    const likeForLike = attempts.length >= 2 && attempts.every(function (a) {
      return (a.asked || 0) === (attempts[0].asked || 0);
    });
    const parts = [];
    if (total.asked) parts.push(total.correct + '/' + total.asked + ' total');
    parts.push((latest.correct || 0) + '/' + (latest.asked || 0) + ' latest');
    if (likeForLike) parts.push('best ' + (best.correct || 0) + '/' + (best.asked || 0));
    return parts.join(', ');
  }

  function betterReviewScore(latest, previous) {
    if (!previous) return latest;
    if ((latest.correct || 0) > (previous.correct || 0)) return latest;
    if ((latest.correct || 0) < (previous.correct || 0)) return previous;
    const lAsk = latest.asked || 0;
    const pAsk = previous.asked || 0;
    if (lAsk && pAsk) {
      if ((latest.correct / lAsk) > (previous.correct / pAsk)) return latest;
      if ((latest.correct / lAsk) < (previous.correct / pAsk)) return previous;
    }
    return previous;
  }

  function finalisePracticeSession(state, session) {
    if (!session || !isPracticeSession(session)) return;
    session.finished = true;
    if (session.kind === 'daily') {
      const weekPr = ensureWeekPractice(state, session.week_id);
      const day = weekPr.days[session.today] || (weekPr.days[session.today] = {
        date: session.today, tense: session.tense, asked: 0, correct: 0, completed: false, wrong: []
      });
      day.asked = session.asked || 0;
      day.correct = session.correct || 0;
      day.completed = true;
      bumpPracticeStreak(state, session.today);
    } else if (session.kind === 'week-review') {
      const weekPr = ensureWeekPractice(state, session.week_id);
      const prev = weekPr.review || {};
      const covered = new Set(prev.coveredIds || []);
      (session.sourceIds || session.queue || []).forEach(function (id) { covered.add(id); });
      const leftoverWrong = [];
      Object.keys(session.results || {}).forEach(function (id) {
        if (session.results[id] && !session.results[id].correct) {
          const q = lookupPracticeQuestion(session, id);
          if (q) leftoverWrong.push(Object.assign({}, q));
        }
      });
      const latest = { asked: session.asked || 0, correct: session.correct || 0, at: Date.now() };
      const attempts = Array.isArray(prev.attempts) ? prev.attempts.slice() : [];
      attempts.push(latest);
      const prevBest = prev.best || (prev.asked || prev.correct ? { asked: prev.asked, correct: prev.correct } : null);
      const best = betterReviewScore(latest, prevBest);
      const total = attempts.reduce(function (acc, a) {
        acc.asked += a.asked || 0;
        acc.correct += a.correct || 0;
        return acc;
      }, { asked: 0, correct: 0 });
      weekPr.review = {
        asked: best.asked,
        correct: best.correct,
        completed: true,
        wrong: leftoverWrong,
        coveredIds: Array.from(covered),
        attempts: attempts,
        best: { asked: best.asked, correct: best.correct },
        latest: { asked: latest.asked, correct: latest.correct },
        total: total
      };
    }
    if (state.session === session) state.session = null;
  }

  function abandonPracticeSession(state, session) {
    if (!session || !isPracticeSession(session)) return;
    if (session.kind === 'daily') {
      const weekPr = ensureWeekPractice(state, session.week_id);
      const day = weekPr.days[session.today];
      if (day) {
        day.asked = session.asked || 0;
        day.correct = session.correct || 0;
        day.completed = false;
      }
    }
    session.finished = true;
    if (state.session === session) state.session = null;
  }

  function practiceSessionSummary(session) {
    if (!session) return { asked: 0, correct: 0, kind: null };
    return {
      asked: session.asked || 0,
      correct: session.correct || 0,
      kind: session.kind || null,
      tense: session.tense || null,
      week_id: session.week_id || null,
      total: (session.queue && session.queue.length) || session.asked || 0
    };
  }

  const FR_SYNONYM_PHRASES = [
    ['avec plaisir', 'volontiers'],
    ['chaque semaine', 'toutes les semaines']
  ];

  function foldFrSynonyms(s) {
    let t = silentNormalise(s);
    FR_SYNONYM_PHRASES.forEach(function (group) {
      const canon = silentNormalise(group[0]);
      group.forEach(function (v) {
        const needle = silentNormalise(v);
        if (needle) t = t.split(needle).join(canon);
      });
    });
    return t.replace(/\s+/g, ' ').trim();
  }

  function tokenBag(s) {
    return foldFrSynonyms(s).split(/\s+/).filter(Boolean).sort();
  }

  function sameTokenBag(a, b) {
    const A = tokenBag(a);
    const B = tokenBag(b);
    if (A.length !== B.length) return false;
    for (let i = 0; i < A.length; i++) if (A[i] !== B[i]) return false;
    return true;
  }

  const EN_TIME_PHRASES = [
    'the day before yesterday', 'this afternoon', 'this morning', 'this evening',
    'this winter', 'this summer', 'this year', 'this week', 'last night',
    'last week', 'last year', 'last winter', 'last summer',
    'yesterday', 'tomorrow', 'tonight', 'today'
  ];

  function expandEnContractions(s) {
    const base = silentNormalise(s);
    const out = [base];
    function applyFixed(src) {
      return src
        .replace(/\bwon't\b/g, 'will not')
        .replace(/\bcan't\b/g, 'cannot')
        .replace(/\bdon't\b/g, 'do not')
        .replace(/\bdoesn't\b/g, 'does not')
        .replace(/\bdidn't\b/g, 'did not')
        .replace(/\bisn't\b/g, 'is not')
        .replace(/\baren't\b/g, 'are not')
        .replace(/\bwasn't\b/g, 'was not')
        .replace(/\bweren't\b/g, 'were not')
        .replace(/\bhaven't\b/g, 'have not')
        .replace(/\bhasn't\b/g, 'has not')
        .replace(/\bhadn't\b/g, 'had not')
        .replace(/\bwouldn't\b/g, 'would not')
        .replace(/\bcouldn't\b/g, 'could not')
        .replace(/\bshouldn't\b/g, 'should not')
        .replace(/\blet's\b/g, 'let us')
        .replace(/\bi'm\b/g, 'i am')
        .replace(/\byou're\b/g, 'you are')
        .replace(/\bwe're\b/g, 'we are')
        .replace(/\bthey're\b/g, 'they are')
        .replace(/\bit's\b/g, 'it is')
        .replace(/\bthat's\b/g, 'that is')
        .replace(/\bthere's\b/g, 'there is')
        .replace(/\bi'll\b/g, 'i will')
        .replace(/\byou'll\b/g, 'you will')
        .replace(/\bhe'll\b/g, 'he will')
        .replace(/\bshe'll\b/g, 'she will')
        .replace(/\bwe'll\b/g, 'we will')
        .replace(/\bthey'll\b/g, 'they will')
        .replace(/\bi've\b/g, 'i have')
        .replace(/\byou've\b/g, 'you have')
        .replace(/\bwe've\b/g, 'we have')
        .replace(/\bthey've\b/g, 'they have')
        .replace(/\s+/g, ' ').trim();
    }
    out.push(applyFixed(base));
    const would = applyFixed(base
      .replace(/\bi'd\b/g, 'i would')
      .replace(/\byou'd\b/g, 'you would')
      .replace(/\bhe'd\b/g, 'he would')
      .replace(/\bshe'd\b/g, 'she would')
      .replace(/\bwe'd\b/g, 'we would')
      .replace(/\bthey'd\b/g, 'they would'));
    const had = applyFixed(base
      .replace(/\bi'd\b/g, 'i had')
      .replace(/\byou'd\b/g, 'you had')
      .replace(/\bhe'd\b/g, 'he had')
      .replace(/\bshe'd\b/g, 'she had')
      .replace(/\bwe'd\b/g, 'we had')
      .replace(/\bthey'd\b/g, 'they had'));
    out.push(would, had);
    return uniqueStrings(out);
  }

  function englishOrderVariants(s) {
    const folded = silentNormalise(s);
    const seen = {};
    const out = [];
    function add(v) {
      const k = silentNormalise(v);
      if (!k || seen[k]) return;
      seen[k] = true;
      out.push(k);
    }
    add(folded);
    EN_TIME_PHRASES.forEach(function (ph) {
      const pn = silentNormalise(ph);
      if (!pn || folded === pn) return;
      if (folded.indexOf(pn) === 0 && folded.length > pn.length && folded.charAt(pn.length) === ' ') {
        const core = folded.slice(pn.length).trim();
        add(core + ' ' + pn);
        add(pn + ' ' + core);
      }
      if (folded.length > pn.length + 1 && folded.slice(-pn.length) === pn && folded.charAt(folded.length - pn.length - 1) === ' ') {
        const core = folded.slice(0, folded.length - pn.length).trim();
        add(pn + ' ' + core);
        add(core + ' ' + pn);
      }
    });
    return out;
  }

  function englishSentenceMatch(expected, given, extras) {
    const expecteds = [];
    [expected].concat(extras || []).forEach(function (a) {
      expandEnContractions(a).forEach(function (e) {
        englishOrderVariants(e).forEach(function (v) { expecteds.push(v); });
      });
    });
    const givens = [];
    expandEnContractions(given).forEach(function (g) {
      englishOrderVariants(g).forEach(function (v) { givens.push(v); });
    });
    for (let i = 0; i < givens.length; i++) {
      for (let j = 0; j < expecteds.length; j++) {
        if (givens[i] === expecteds[j]) return { correct: true, flag: null };
      }
    }
    return null;
  }

  function checkPracticeQuestion(question, given) {
    if (!question) return { correct: false, flag: null };
    if (question.type === 'translate') {
      const first = checkAnswer(question.expected, given, question.expectedAlts, { kind: 'fr-en', splitCommas: false });
      if (first.correct) return first;
      const matched = englishSentenceMatch(question.expected, given, question.expectedAlts);
      if (matched) return matched;
      return first;
    }
    const kind = question.type === 'vocab-gap' ? 'gap' : 'default';
    const extras = (question.expectedAlts || []).slice();
    if (question.stem && question.expected) extras.push(question.expected.replace(question.stem, '').trim());
    const result = checkAnswer(question.expected, given, extras, {
      kind: kind,
      fullSentence: question.fr
    });
    if (result.correct) return result;
    if (question.type === 'sentence' || question.type === 'verb-gap') {
      const alts = uniqueStrings([question.expected].concat(extras).concat(question.fr ? [question.fr] : []));
      const moved = frenchSentenceMatch(alts, given, question.stem);
      if (moved) return moved;
    }
    return result;
  }


  return {
    VERSION: VERSION,
    STORAGE_KEY: STORAGE_KEY,
    STORAGE_BACKUP_KEY: STORAGE_BACKUP_KEY,
    STORAGE_RAW_BACKUP_KEY: STORAGE_RAW_BACKUP_KEY,
    TIMEZONE: TIMEZONE,
    INTERVALS: INTERVALS,
    DEFAULT_REVIEW_LIMIT: DEFAULT_REVIEW_LIMIT,
    DEFAULT_NEW_LIMIT: DEFAULT_NEW_LIMIT,
    NEW_LIMIT_MAX: NEW_LIMIT_MAX,
    normaliseNewLimit: normaliseNewLimit,
    normaliseReviewLimit: normaliseReviewLimit,
    newVocabPaused: newVocabPaused,
    pendingNewCounts: pendingNewCounts,
    waitingNewCounts: waitingNewCounts,
    formatWaitingNew: formatWaitingNew,
    mondayOfIsoWeek: mondayOfIsoWeek,
    MAX_REQUEUES: MAX_REQUEUES,
    todayISO: todayISO,
    addDays: addDays,
    daysBetween: daysBetween,
    isoWeekId: isoWeekId,
    isoWeeksInYear: isoWeeksInYear,
    normaliseWeekId: normaliseWeekId,
    compareWeekIds: compareWeekIds,
    isFutureWeekId: isFutureWeekId,
    currentWeekHasVerb: currentWeekHasVerb,
    weekdayMon1: weekdayMon1,
    tenseForWeekday: tenseForWeekday,
    tenseKey: tenseKey,
    tenseLabel: tenseLabel,
    stripAccents: stripAccents,
    checkAnswer: checkAnswer,
    checkCard: checkCard,
    findMatch: findMatch,
    findVocabGap: findVocabGap,
    findVerbGap: findVerbGap,
    stripLeadingArticle: stripLeadingArticle,
    normalizeWeek: normalizeWeek,
    inspectWeek: inspectWeek,
    cardsFromWeek: cardsFromWeek,
    mergeWeek: mergeWeek,
    weeksNotYetImported: weeksNotYetImported,
    emptyState: emptyState,
    isDue: isDue,
    listDue: listDue,
    listNew: listNew,
    pickNewCards: pickNewCards,
    plannedNewCount: plannedNewCount,
    interleave: interleave,
    remainingCaps: remainingCaps,
    buildSession: buildSession,
    applyResult: applyResult,
    advance: advance,
    currentItem: currentItem,
    currentStreak: currentStreak,
    canSkip: canSkip,
    completeDay: completeDay,
    skipToday: skipToday,
    autoCompleteIfClear: autoCompleteIfClear,
    frequentlyMissed: frequentlyMissed,
    missedToday: missedToday,
    sessionSummary: sessionSummary,
    pickMode: pickMode,
    exportProgress: exportProgress,
    importProgress: importProgress,
    parseProgress: parseProgress,
    sanitizeState: sanitizeState,
    inspectProgressPayload: inspectProgressPayload,
    summariseState: summariseState,
    ensureStreakBridges: ensureStreakBridges,
    dueCount: dueCount,
    newCount: newCount,
    verbOfTheWeek: verbOfTheWeek,
    tenseTitle: tenseTitle,
    weekdayShort: weekdayShort,
    weekNumberLabel: weekNumberLabel,
    archiveWeekLabel: archiveWeekLabel,
    reachedVerbDay: reachedVerbDay,
    visibleTensesForWeek: visibleTensesForWeek,
    listArchiveWeeks: listArchiveWeeks,
    mostRecentWeekId: mostRecentWeekId,
    historyFor: historyFor,
    markIntroduced: markIntroduced,
    wrapBackup: wrapBackup,
    readBackup: readBackup,
    BACKUP_MAX_AGE_MS: BACKUP_MAX_AGE_MS,
    simulateWeek: simulateWeek,
    simulatePeriod: simulatePeriod,
    renameWeek: renameWeek,
    splitEnglishAlts: splitEnglishAlts,
    unlockNextSecondary: unlockNextSecondary,
    drainSecondaryUnlocks: drainSecondaryUnlocks,
    secondaryRank: secondaryRank,
    isPrimaryNewType: isPrimaryNewType,
    listPracticeItems: listPracticeItems,
    listMasteredItems: listMasteredItems,
    masteredCount: masteredCount,
    overdueCount: overdueCount,
    plannedReviewCount: plannedReviewCount,
    pickReviewCards: pickReviewCards,
    sliceWeekVocab: sliceWeekVocab,
    dayHasAnswers: dayHasAnswers,
    dueOf: dueOf,
    buildPracticeSession: buildPracticeSession,
    applyPracticeResult: applyPracticeResult,
    DAILY_QUESTION_COUNT: DAILY_QUESTION_COUNT,
    conjugationsForTense: conjugationsForTense,
    buildQuestionPool: buildQuestionPool,
    buildDailyQuestions: buildDailyQuestions,
    startDailySession: startDailySession,
    startWeekReviewSession: startWeekReviewSession,
    recordPracticeAnswer: recordPracticeAnswer,
    finalisePracticeSession: finalisePracticeSession,
    abandonPracticeSession: abandonPracticeSession,
    isPracticeSession: isPracticeSession,
    isLastDayOfWeek: isLastDayOfWeek,
    tensesForPracticeDay: tensesForPracticeDay,
    listWeekWrongQuestions: listWeekWrongQuestions,
    uncoveredWeekWrongs: uncoveredWeekWrongs,
    listPendingReviews: listPendingReviews,
    needsWeekReview: needsWeekReview,
    mergePractice: mergePractice,
    practiceHasScores: practiceHasScores,
    dayScore: dayScore,
    weekScore: weekScore,
    formatReviewScore: formatReviewScore,
    formatDayBreakdown: formatDayBreakdown,
    formatScore: formatScore,
    checkPracticeQuestion: checkPracticeQuestion,
    practiceSessionSummary: practiceSessionSummary,
    sanitizePractice: sanitizePractice
  };
});
