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
    if (opts.kind === 'fr-en') {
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
    if (anyMatch(function (s) { return s.replace(/'/g, '').replace(/\s+/g, ' ').trim(); })) {
      return { correct: true, flag: 'apostrophe' };
    }
    if (anyMatch(function (s) { return stripAccents(s.replace(/'/g, '')).replace(/\s+/g, ' ').trim(); })) {
      return { correct: true, flag: 'accents' };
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
      session: null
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
    return { cards: cards, mastered: mastered, streak: streak, lastUsed: lastUsed };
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
    next.version = VERSION;
    return next;
  }

  function parseProgress(payload) {
    let data;
    try {
      data = typeof payload === 'string' ? JSON.parse(payload) : payload;
    } catch (e) {
      return { ok: false, error: 'That did not look like valid JSON.' };
    }
    const shape = inspectProgressPayload(data);
    if (!shape.ok) return shape;
    const state = sanitizeState(data.state);
    return {
      ok: true,
      state: state,
      summary: summariseState(state),
      version: data.version
    };
  }

  function importProgress(payload) {
    const parsed = parseProgress(payload);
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
    applyPracticeResult: applyPracticeResult
  };
});
