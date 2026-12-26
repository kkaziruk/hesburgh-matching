/* UND Celebrations matching engine (browser and Node).
 *
 * Matches Notre Dame speakers to the alumni clubs that asked to host a UND
 * Celebrations event. Input is the planning workbook the Alumni Association
 * already keeps, read as {sheet name: [[cell text]]}: the Assignment Sheet
 * (one row per club, with past speakers), Speaker Data (the speaker survey)
 * and # of Events (every speaker and how many events they offered).
 *
 * Rules every plan keeps:
 *   - only clubs that requested an event are matched, one speaker each;
 *   - the club and speaker share at least one free month (unknown months count as open);
 *   - a club never gets a speaker it has already had (every year on the sheet);
 *   - nobody is booked for more events than they offered.
 *
 * Location helpers (travel wishes, club places) come from the Hesburgh engine
 * (Engine.travelFit, Engine.clubLocation), loaded alongside this file.
 */
(function (root) {
  "use strict";
  const Geo = typeof module !== "undefined" && module.exports ? require("./engine.js") : root.Engine;

  const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const SIZE_CODES = ["AA", "A", "B", "C", "D", "E", "F"];
  const LARGE = new Set(["AA", "A", "B"]), SMALL = new Set(["D", "E", "F"]);

  // ============================================================ text helpers
  const tidy = (s) => String(s ?? "").replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, " ").trim();
  const clean = (s) => tidy(s).toLowerCase();
  const squash = (s) => clean(s).replace(/[^a-z0-9#]/g, "");
  const reEscape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const word = (w, text) => new RegExp(`(^|[^a-z])${reEscape(w)}($|[^a-z])`).test(text);
  const plural = (n, w, many) => `${n} ${n === 1 ? w : many || w + "s"}`;

  function parseMonths(raw) {
    const t = clean(raw);
    if (!t) return [];
    if (/all of the above|any ?time|year[- ]round|all year/.test(t)) return MONTHS.slice();
    return MONTHS.filter((m) => new RegExp(`\\b${m.toLowerCase().slice(0, 3)}`).test(t));
  }
  const isYes = (s) => /^\W*(yes|y|new)\b/.test(clean(s));
  const isNo = (s) => /^\W*(no|z_|not holding|will not)/.test(clean(s));

  // People's names: "Rev. Edward A. Malloy, C.S.C." -> first "edward", last "malloy".
  const NICK = { ken: "kenneth", ted: "theodore", dan: "daniel", dave: "david", mike: "michael", matt: "matthew", rob: "robert", bob: "robert",
    tim: "timothy", tom: "thomas", jim: "james", joe: "joseph", andy: "andrew", drew: "andrew", chris: "christopher", kate: "katherine",
    katie: "katherine", beth: "elizabeth", liz: "elizabeth", pete: "peter", nate: "nathan", sue: "susan", jen: "jennifer", jeff: "jeffrey",
    steve: "stephen", greg: "gregory", pat: "patrick", tony: "anthony", nick: "nicholas", sam: "samuel", ben: "benjamin", will: "william",
    bill: "william", jack: "john", tess: "teresa", abby: "abigail", micki: "michelle" };
  function nameParts(name) {
    let s = clean(name).replace(/<[^>]*>/g, " ").replace(/\(.*?\)/g, " ");
    s = s.replace(/\b(rev|fr|father|dr|sr|br|mr|mrs|ms|coach)\.?\s+/g, " ").replace(/,?\s*c\.?\s*s\.?\s*c\.?/g, " ");
    s = s.replace(/[.']/g, "").replace(/[^a-z\s-]/g, " ").replace(/\s+/g, " ").trim();
    const parts = s.split(" ").filter((p) => p.length > 1 || s.split(" ").length <= 2);
    return { first: parts[0] || "", last: parts[parts.length - 1] || "", all: parts };
  }
  const firstForm = (f) => NICK[f] || f;
  function sameFirst(a, b) {
    if (!a || !b) return false;
    const x = firstForm(a), y = firstForm(b);
    return x === y || (x.length >= 3 && y.length >= 3 && (x.startsWith(y) || y.startsWith(x)));
  }
  function samePerson(a, b) {
    const p = nameParts(a), q = nameParts(b);
    if (!p.last || !q.last) return false;
    if (p.last === q.last && sameFirst(p.first, q.first)) return true;
    // "Lane Katherine" (last name first) in older sheets
    return p.last === q.first && sameFirst(p.first, q.last);
  }

  // ============================================================ finding columns
  function headerIndex(headers, tests) {
    const sq = headers.map(squash);
    for (const t of tests) {
      const i = sq.findIndex((h) => (t instanceof RegExp ? t.test(h) : h === squash(t)));
      if (i >= 0) return i;
    }
    return -1;
  }
  function findSheet(sheets, test) {
    for (const [name, rows] of Object.entries(sheets)) if (rows && rows.length && test(rows[0].map(squash), name)) return name;
    return null;
  }

  // ============================================================ awards and speaker rank
  // From the Alumni Association, 2026-12-09: clubs with a higher FB Score, and winners of Outstanding Club (OC),
  // Lennon and Current Lennon awards, typically get a "higher ranked" speaker. Awards are read from the
  // Assignment Notes ("2025 OC", "Lennon").
  function awardOf(text) {
    const t = tidy(text);
    if (/current lennon/i.test(t)) return "Current Lennon";
    if (/\blennon\b/i.test(t)) return "Lennon";
    const oc = /\b(20\d\d)?\s*(?:OC|outstanding club)\b/i.exec(t);
    if (oc && (/\bOC\b/.test(t) || /outstanding club/i.test(t))) return `${oc[1] ? oc[1] + " " : ""}Outstanding Club`;
    return "";
  }
  // Seniority from the speaker's title: 3 = president, provost, dean, vice president, head coach; 2 = associate or
  // assistant VP, executive or senior director, professor; 1 = director; 0 = others.
  function rankOf(title, name) {
    if (/^\s*dean\s/i.test(name)) return 3;
    const t = clean(title).replace(/office of the president|to the president/g, "");
    if (!t) return 0;
    const avp = /\b(associate|assistant) (vice president|vp)\b|\bavp\b/.test(t);
    const deputy = /\b(associate|assistant|executive associate|sr\.? associate|senior associate) (athletics |ad\b|athletic )/.test(t);
    if (!avp && !deputy && /\bpresident\b|\bprovost\b|\bdean\b|head coach|director of athletics|\bathletics director\b/.test(t)) return 3;
    if (avp || /executive director|executive associate|\bsenior director|\bsr\.? director|\bchief\b|\bcro\b|\bprofessor\b|\bcoach\b/.test(t)) return 2;
    if (/\bdirector\b|\brector\b/.test(t)) return 1;
    return 0;
  }
  const RANK_LABEL = ["", "Director", "Senior leader", "Top leader"];
  // A "Rank" column on Speaker Data or # of Events wins over titles. 1 is the highest rank (1 to 4),
  // or words: Top, Senior, Director, Other (A, B, C, D also work).
  const RANK_HEADERS = ["Rank", "Speaker Rank", "Ranking", "Speaker Ranking", "Tier", "Speaker Tier", "Level"];
  function parseRank(raw) {
    const t = clean(raw);
    if (!t) return null;
    const n = /^\d+/.exec(t);
    if (n) return Math.max(0, Math.min(3, 4 - parseInt(n[0], 10)));
    if (/^(a|top|high|tier ?1)\b/.test(t)) return 3;
    if (/^(b|senior|medium|mid|tier ?2)\b/.test(t)) return 2;
    if (/^(c|director|tier ?3)\b/.test(t)) return 1;
    if (/^(d|other|low|none|tier ?4)\b/.test(t)) return 0;
    return null;
  }
  function setRank(s, raw) {
    const r = parseRank(raw);
    if (r !== null) { s.rank = r; s.rank_sheet = tidy(raw); s.rank_source = "sheet"; }
  }

  // ============================================================ loading
  function loadWorkbook(sheets) {
    const issues = [];
    const issue = (severity, subject, message, kind) => issues.push({ severity, subject, message, kind: kind || "" });

    // ---- clubs: the Assignment Sheet
    const clubSheet = findSheet(sheets, (h) => (h.includes("club") || h.includes("clubname")) && h.some((x) => /^\d{4}speaker/.test(x)) && h.some((x) => /^requested|undthisyear|availability/.test(x)))
      || findSheet(sheets, (h, n) => /assignment/i.test(n));
    if (!clubSheet) {
      issue("error", "Assignment Sheet", "We couldn't find the sheet with one row per club (usually called “Assignment Sheet”).", "missing_sheet");
      return { clubs: [], speakers: [], issues, year: null, sheets: {} };
    }
    const crows = sheets[clubSheet], ch = crows[0];
    const years = ch.map((h, i) => { const m = /^\s*(\d{4})\s*speaker(\s*assignment)?\s*$/i.exec(h); return m ? { year: +m[1], i, assign: !!m[2] } : null; }).filter(Boolean);
    const target = years.length ? Math.max(...years.map((y) => y.year)) : new Date().getFullYear() + 1;
    const assignCol = (years.find((y) => y.year === target) || {}).i ?? -1;
    const pastCols = years.filter((y) => y.year < target).sort((a, b) => b.year - a.year);
    const ci = {
      club: headerIndex(ch, ["Club", "Club Name"]),
      requested: headerIndex(ch, ["Requested", "UND This year?", /^requested/]),
      months: headerIndex(ch, ["Availability"]),
      fb: headerIndex(ch, ["FB Score", /^fbscore|^fbpoints|^totalscore/]),
      size: headerIndex(ch, ["Size"]),
      region: headerIndex(ch, ["Region"]),
      combine: headerIndex(ch, ["Combine Events", /^combine/]),
      notes: headerIndex(ch, ["Assignment Notes", /^assignmentnote/]),
      comments: headerIndex(ch, ["Comments/Suggestions", "Comments", /^comment/]),
      themes: headerIndex(ch, ["Theme Ideas", /^theme/]),
    };
    if (ci.club < 0) ci.club = 0;
    const at = (r, i) => (i >= 0 ? tidy(r[i]) : "");

    // Requests can also come from the club survey ("Does your club intend to host...").
    const surveySheet = findSheet(sheets, (h) => h.some((x) => /intendtohost/.test(x)));
    const survey = new Map();
    if (surveySheet) {
      const sh = sheets[surveySheet][0], ni = headerIndex(sh, ["Club Name", "Club"]), yi = sh.findIndex((x) => /intend to host/i.test(x));
      for (const r of sheets[surveySheet].slice(1)) if (tidy(r[ni])) survey.set(clean(r[ni]), tidy(r[yi]));
    }

    const clubs = [], notHosting = [];
    for (const r of crows.slice(1)) {
      const name = at(r, ci.club);
      if (!name || /^total|^club$/i.test(name)) continue;
      const reqCell = at(r, ci.requested), surveyAns = survey.get(clean(name)) || "";
      const requested = ci.requested >= 0 ? isYes(reqCell) || (!reqCell && isYes(surveyAns)) : isYes(surveyAns);
      if (!requested) { if (isNo(reqCell) || isNo(surveyAns)) notHosting.push(name); continue; }
      const history = pastCols.map((y) => ({ year: y.year, text: at(r, y.i) })).filter((x) => x.text);
      const size = at(r, ci.size).toUpperCase();
      const fb = parseFloat(at(r, ci.fb));
      const club = {
        id: name, name, region: at(r, ci.region), size: SIZE_CODES.includes(size) ? size : "",
        fb: Number.isFinite(fb) ? fb : null, months: parseMonths(at(r, ci.months)), months_raw: at(r, ci.months),
        combine: at(r, ci.combine), notes: at(r, ci.notes), comments: at(r, ci.comments), themes: at(r, ci.themes),
        history, staff_pick: assignCol >= 0 ? at(r, assignCol) : "", request_note: /^\W*\*|\*\W*$/.test(reqCell) ? reqCell : "",
      };
      club.award = awardOf(`${club.notes} ${club.comments}`);
      club.open_months = !club.months.length;
      if (club.open_months) issue("warning", name, "Asked for an event but didn't say which months. Treated as open all year.", "club_months");
      if (!club.size) issue("info", name, "No club size on the sheet.", "club_size");
      if (club.fb === null) issue("info", name, "No FB Score on the sheet.", "club_fb");
      clubs.push(club);
    }
    if (!clubs.length) issue("error", clubSheet, "No club on the Assignment Sheet is marked as requesting an event (the “Requested” column).", "no_requests");

    // ---- speakers: "# of Events" (everyone) plus "Speaker Data" (survey answers)
    const speakers = [], byKey = new Map();
    const add = (name) => {
      const n = tidy(String(name).replace(/<[^>]*>/g, ""));
      if (!n || /^speakers?$|^full ?name$/i.test(n)) return null;
      for (const s of speakers) if (samePerson(s.name, n)) return s;
      const s = { rank_sheet: undefined, name: n, nick: "", title: "", department: "", hometown: "", events: null, events_raw: "", responded: false, months: [], months_raw: "",
        size_pref: "", places: "", fun: "", comments: "", priest: false, past_assignments: [] };
      speakers.push(s); byKey.set(clean(n), s);
      return s;
    };
    const eventsOf = (raw) => { const m = /\d+/.exec(raw || ""); return m ? Math.min(6, parseInt(m[0], 10)) : null; };

    const countSheet = findSheet(sheets, (h) => h.includes("#ofevents") && !h.some((x) => /email/.test(x)));
    if (countSheet) {
      const h = sheets[countSheet][0];
      const ni = headerIndex(h, ["Full Name", "Speakers", "Speaker", "Name"]), fi = headerIndex(h, ["First"]), li = headerIndex(h, ["Last", "Last Name"]);
      const ei = headerIndex(h, ["# of Events"]), si = headerIndex(h, ["Salutation"]), ri = headerIndex(h, RANK_HEADERS);
      for (const r of sheets[countSheet].slice(1)) {
        const nm = ni >= 0 && tidy(r[ni]) ? r[ni] : `${tidy(r[fi])} ${tidy(r[li])}`;
        const s = add(nm);
        if (!s) continue;
        const raw = tidy(r[ei]);
        if (raw) { s.events_raw = raw; const n = eventsOf(raw); if (n !== null) { s.events = n; s.responded = true; } }
        if (si >= 0 && tidy(r[si]) && clean(r[si]) !== clean(nameParts(s.name).first)) s.nick = tidy(r[si]);
        if (ri >= 0) setRank(s, r[ri]);
      }
    }
    const dataSheet = findSheet(sheets, (h) => h.some((x) => /howmany.*events/.test(x)) || h.some((x) => /^speakeremail$/.test(x)));
    if (dataSheet) {
      const rows = sheets[dataSheet], h = rows[0];
      const idx = {
        name: headerIndex(h, ["Full Name", "Speakers", "Speaker", "FullName"]), first: headerIndex(h, ["First", "SpeakerFirstName"]), last: headerIndex(h, ["Last", "Last Name"]),
        sal: headerIndex(h, ["Salutation"]), title: headerIndex(h, ["Title"]), dept: headerIndex(h, ["Department"]),
        home: headerIndex(h, [/hometown/]), events: headerIndex(h, [/howmany.*events/, "# of events"]),
        size: headerIndex(h, [/clubsize/]), places: headerIndex(h, [/particularclubsorareas/, /placesofinterest/]),
        fun: headerIndex(h, [/funfacts/]), comments: headerIndex(h, [/^additionalcomments/]),
        monthsText: headerIndex(h, [/whichmonth/]), rank: headerIndex(h, RANK_HEADERS),
      };
      const avail = h.map((x, i) => (squash(x) === "availability" ? i : -1)).filter((i) => i >= 0);
      const monthCols = MONTHS.map((m) => h.findIndex((x) => squash(x) === m.toLowerCase() || (m === "January" && squash(x) === "janauary")));
      for (const r of rows.slice(1)) {
        const nm = idx.name >= 0 && tidy(r[idx.name]) ? r[idx.name] : `${tidy(r[idx.first])} ${tidy(r[idx.last])}`;
        const s = add(nm);
        if (!s) continue;
        const get = (k) => (idx[k] >= 0 ? tidy(r[idx[k]]) : "");
        s.title = get("title") || s.title; s.department = get("dept") || s.department; s.hometown = get("home") || s.hometown;
        if (get("sal") && clean(get("sal")) !== clean(nameParts(s.name).first)) s.nick = get("sal");
        const ev = get("events");
        if (ev) { s.events_raw = ev; const n = eventsOf(ev); if (n !== null) { s.events = n; s.responded = true; } }
        let months = [];
        if (idx.monthsText >= 0) months = parseMonths(r[idx.monthsText]);
        if (!months.length) months = MONTHS.filter((m, k) => monthCols[k] >= 0 && clean(r[monthCols[k]]));
        if (!months.length) for (const i of avail) { months = parseMonths(r[i]); if (months.length) break; }
        if (months.length) { s.months = months; s.months_raw = months.join(", "); }
        const sz = clean(get("size"));
        s.size_pref = /large|big/.test(sz) ? "large" : /small/.test(sz) ? "small" : "";
        s.places = get("places"); s.fun = get("fun"); s.comments = get("comments");
        if (idx.rank >= 0) setRank(s, r[idx.rank]);
        if (ev || months.length || s.places) s.responded = s.responded || !!ev;
      }
    }
    // Extra notes such as "UPDATE# of Events: Kris Ganeff - can do 3 - will go anywhere".
    for (const [name, rows] of Object.entries(sheets)) {
      if (!/update/i.test(name)) continue;
      for (const r of rows) {
        const s = speakers.find((x) => samePerson(x.name, r[0] || ""));
        const n = eventsOf((r.slice(1).join(" ").match(/(?:do|up to)\s*(\d)/i) || [])[1]);
        if (s && n) { s.events = n; s.responded = true; s.events_raw = tidy(r.slice(1).join(" ")); if (/anywhere/i.test(r.join(" ")) && !s.places) s.places = "Will go anywhere"; }
      }
    }
    for (const s of speakers) {
      s.priest = /\b(rev|fr|father|c\.?s\.?c|priest|chaplain)\b/i.test(`${s.name} ${s.nick} ${s.title}`);
      if (s.rank_sheet === undefined) { s.rank = rankOf(s.title, s.name); s.rank_source = "title"; }
      s.open_months = !s.months.length;
      if (s.responded && s.open_months) issue("info", s.name, "Said how many events but not which months. Treated as free all year.", "speaker_months");
    }
    if (!speakers.length) issue("error", "Speaker Data", "We couldn't find the speaker list (the “# of Events” or “Speaker Data” sheet).", "missing_sheet");
    const unanswered = speakers.filter((s) => !s.responded).length;
    if (unanswered) issue("info", "Speaker survey", `${plural(unanswered, "speaker")} didn't fill in the survey. They can still be suggested, marked “No survey”, if Settings allow it.`, "unanswered");
    if (notHosting.length) issue("info", "Clubs not hosting", `${plural(notHosting.length, "club")} said they won't host this year: ${notHosting.join(", ")}.`, "not_hosting");

    // Staff notes and the assignment column can name a speaker.
    for (const c of clubs) {
      // A note about a later year ("John Heck in 2028") isn't for this year.
      const noteYears = (c.notes.match(/\b20\d\d\b/g) || []).map(Number);
      const forLater = noteYears.some((y) => y > target) && !noteYears.includes(target);
      c.note_names = forLater ? [] : speakers.filter((s) => mentions(c.notes, s, speakers)).map((s) => s.name);
      c.note_later = forLater;
      c.pick_names = c.staff_pick ? speakers.filter((s) => samePerson(s.name, c.staff_pick.split(/\s+-\s+|\(/)[0]) || mentions(c.staff_pick, s, speakers, true)).map((s) => s.name) : [];
      // Anything already typed in this year's assignment column is kept: a speaker on the list is booked
      // (and counts toward their events); anything else ("Manual", "Hold", a name not on the list) is left for staff.
      c.assigned = c.pick_names.length === 1 ? c.pick_names[0] : "";
      c.manual = !!c.staff_pick && !c.assigned;
    }
    const kept = clubs.filter((c) => c.assigned).length, manual = clubs.filter((c) => c.manual);
    if (kept) issue("info", "Already assigned", `${plural(kept, "club already has", "clubs already have")} a speaker in the ${target} assignment column. They're kept, and count toward those speakers' events.`, "kept");
    if (manual.length) issue("info", "Left for staff", `${plural(manual.length, "club has", "clubs have")} something other than a listed speaker in the ${target} assignment column, so the matcher leaves them alone: ${manual.map((c) => `${c.name} (“${c.staff_pick}”)`).join(", ")}.`, "manual");
    return { clubs, speakers, issues, year: target, sheets: { clubs: clubSheet, speakers: dataSheet, counts: countSheet }, not_hosting: notHosting };
  }

  // Does free text (a note or a past-speaker cell) refer to this speaker?
  // Strict (history cells): the first name must be there too. Notes may use a surname alone
  // ("Lennon"), a known nickname ("Monk" Malloy) or "Fr. Nate" when only one priest is a Nate.
  const ALIASES = { monk: "malloy" };
  function mentions(text, s, all, strict) {
    const t = clean(text).replace(/[^a-z\s'-]/g, " ");
    if (!t) return false;
    const words = t.split(/\s+/).filter(Boolean);
    const p = nameParts(s.name), nick = s.nick ? nameParts(s.nick).first : "";
    const firsts = [p.first, nick].filter(Boolean);
    if (p.last && word(p.last, t)) {
      if (words.some((w) => firsts.some((f) => sameFirst(f, w)))) return true;
      if (strict) return false;
      if (all.some((o) => o !== s && nameParts(o.name).last === p.last)) return false;
      const next = words[words.indexOf(p.last) + 1] || "";
      return !next || /^(if|for|in|here|or|and|to|at|again|next|this|was|is|would|could|maybe|please|instead|-)$/.test(next);
    }
    if (strict) return false;
    if (Object.entries(ALIASES).some(([a, last]) => last === p.last && word(a, t))) return true;
    if (s.priest) {
      const m = /\b(?:fr|father|rev)\s+([a-z]+)/.exec(t);
      if (m && firsts.some((f) => sameFirst(f, m[1])) && all.filter((o) => o.priest && sameFirst(nameParts(o.name).first, m[1])).length === 1) return true;
    }
    return false;
  }
  function hasHad(club, s, all) {
    return club.history.find((h) => mentions(h.text, s, all, true) && !/had to cancel|cancell?ed.*assigned|exception - was/i.test(h.text)) || null;
  }

  // ============================================================ priorities and scoring
  const LEVEL_NAMES = ["Off", "Low", "Standard", "High", "Max"];
  const WEIGHTS = {
    fb: [0, 0.5, 1, 1.5, 2], size: [0, 0.5, 1, 1.5, 2], awards: [0, 0.5, 1, 1.5, 2], top: [0, 0.5, 1, 2, 3],
    notes: [0, 0.5, 1, 2, 4], travel: [0, 0.5, 1, 2, 3], size_pref: [0, 0.5, 1, 2, 3], hometown: [0, 0.5, 1, 2, 3],
    mass: [0, 0.5, 1, 2, 3], months: [0, 0.5, 1, 2, 3],
    spread: [0, 0.5, 1, 2, 3], answered: [0, 0.5, 1, 2, 3],
  };
  const DEFAULT_LEVELS = { fb: "Standard", size: "Standard", awards: "Standard", top: "Standard", notes: "Standard", travel: "Standard", size_pref: "Standard", hometown: "Standard",
    mass: "Standard", months: "Standard", spread: "Standard", answered: "Standard" };
  const weightsFrom = (levels) => Object.fromEntries(Object.keys(WEIGHTS).map((k) => [k, WEIGHTS[k][Math.max(0, LEVEL_NAMES.indexOf((levels || {})[k] || DEFAULT_LEVELS[k]))]]));

  const SIZE_VALUE = { AA: 1.0, A: 0.9, B: 0.8, C: 0.7, D: 0.6, E: 0.5, F: 0.4 };
  const FB_BANDS = [[450, 1.0], [350, 0.9], [275, 0.8], [200, 0.7], [125, 0.6], [0, 0.5]];
  function clubPriority(club, w) {
    const parts = [];
    if (w.size) parts.push([SIZE_VALUE[club.size] ?? 0.5, w.size]);
    if (w.fb) parts.push([club.fb === null ? 0.5 : FB_BANDS.find(([min]) => club.fb >= min)[1], w.fb]);
    if (w.awards) parts.push([club.award ? 1.0 : 0.6, w.awards]);
    const total = parts.reduce((s, [, x]) => s + x, 0);
    return total ? parts.reduce((s, [v, x]) => s + v * x, 0) / total : 0.75;
  }

  // How much a club has earned a higher-ranked speaker, 0 to 1: its FB Score band and any award.
  function prestige(club, w) {
    const fb = club.fb === null ? 0 : (FB_BANDS.find(([min]) => club.fb >= min)[1] - 0.5) / 0.5;
    return Math.min(1, (w.fb ? fb : 0) * 0.7 + (w.awards && club.award ? 0.7 : 0));
  }

  function scorePair(club, s, w, all) {
    const shared = club.open_months ? s.months.slice() : s.open_months ? club.months.slice() : club.months.filter((m) => s.months.includes(m));
    const repeat = hasHad(club, s, all);
    const noMonths = !club.open_months && !s.open_months && !shared.length;
    const allowed = !repeat && !noMonths && (s.cap || 0) > 0;
    const [travel, travelNote] = s.places ? Geo.travelFit(s.places, club.name, club.size, club.region) : [0, ""];
    let home = 0, homeNote = "";
    if (s.hometown) { const [h] = Geo.travelFit(s.hometown, club.name, "", ""); if (h >= 0.6) { home = 1; homeNote = `close to ${s.hometown.split(/[\/;]/)[0].trim()}, their hometown`; } }
    const sizeFit = !s.size_pref || !club.size ? 0 : s.size_pref === "large" ? (LARGE.has(club.size) ? 1 : SMALL.has(club.size) ? -1 : 0) : (SMALL.has(club.size) ? 1 : LARGE.has(club.size) ? -1 : 0);
    const mass = s.priest && /mass/i.test(club.combine) ? 1 : 0;
    const noted = club.note_names.includes(s.name) ? 1 : 0;
    const picked = club.pick_names.includes(s.name) ? 1 : 0;
    const earned = prestige(club, w), topFit = (s.rank / 3) * earned;
    const points = {
      base: 10,
      months: 0.6 * w.months * Math.min(shared.length || 6, 6),
      travel: 8 * w.travel * travel,
      hometown: 4 * w.hometown * home,
      size_pref: 4 * w.size_pref * sizeFit,
      mass: 4 * w.mass * mass,
      notes: 25 * w.notes * noted,
      top: 15 * w.top * topFit,
      answered: s.responded ? 0 : -5 * w.answered,
    };
    const fit = Math.max(0.5, Object.values(points).reduce((a, b) => a + b, 0));
    const priority = clubPriority(club, w);
    return { club, speaker: s, allowed, repeat, no_months: noMonths, shared_months: shared, travel_fit: travel, travel_note: travelNote, home, home_note: homeNote,
      size_fit: sizeFit, mass, noted, picked, earned, top_fit: topFit, points, fit, priority, score: fit * priority };
  }

  function reasons(pair) {
    const out = [], s = pair.speaker, c = pair.club;
    if (pair.noted) out.push(["✓", `Your team's note names them: “${c.notes}”`]);
    if (pair.picked) out.push(["✓", "Already assigned on the sheet"]);
    if (s.rank >= 2 && (c.award || pair.earned >= 0.5)) out.push(["✓", `${c.award ? `${c.award} winner` : `High FB Score (${c.fb})`}, so a ${RANK_LABEL[s.rank].toLowerCase()} speaker: ${s.title}`]);
    else if (c.award && s.rank < 2) out.push(["!", `${c.award} winner, but not one of the higher-ranked speakers. See the other speakers below.`]);
    out.push(["✓", c.open_months && s.open_months ? "Neither side gave months, so any month works" : `Both free in ${monthsText(pair.shared_months)}`]);
    if (pair.travel_note) out.push([pair.travel_fit > 0 ? "✓" : "!", `Travel wish: ${pair.travel_note}`]);
    if (pair.home) out.push(["✓", `Hometown tie: ${pair.home_note}`]);
    if (pair.size_fit > 0) out.push(["✓", `Prefers a ${s.size_pref} club, and this one is size ${c.size}`]);
    if (pair.size_fit < 0) out.push(["!", `Prefers a ${s.size_pref} club, but this one is size ${c.size}`]);
    if (pair.mass) out.push(["✓", `The club is combining with a Club Mass, and ${s.name} is a priest`]);
    out.push(["✓", c.history.length ? `Hasn't spoken to this club before (checked ${c.history.length} past years)` : "No past speakers on the sheet for this club"]);
    if (!s.responded) out.push(["!", "Skipped this year's survey. Check with them before booking."]);
    if (s.open_months && s.responded) out.push(["!", "Didn't say which months they're free. Check before booking."]);
    return out;
  }
  function monthsText(list) {
    if (!list.length) return "no months given";
    if (list.length === 12) return "any month";
    const idx = list.map((m) => MONTHS.indexOf(m)).sort((a, b) => a - b), out = [];
    for (let i = 0; i < idx.length; i++) {
      let j = i; while (j + 1 < idx.length && idx[j + 1] === idx[j] + 1) j++;
      const a = MONTHS[idx[i]].slice(0, 3), b = MONTHS[idx[j]].slice(0, 3);
      out.push(j - i >= 2 ? `${a}–${b}` : j > i ? `${a}, ${b}` : a);
      i = j;
    }
    return out.join(", ");
  }

  // ============================================================ the grid of every club-speaker pair
  function buildGrid(data, clubs, w, opts) {
    const over = opts.rank_overrides || {};
    const speakers = data.speakers.map((s) => Object.assign({}, s, { cap: s.responded ? (s.events ?? 1) : opts.unanswered_cap },
      s.name in over ? { rank: over[s.name], rank_source: "you" } : {}));
    const pairs = clubs.map((c) => speakers.map((s) => scorePair(c, s, w, speakers)));
    return {
      clubs, speakers, weights: w, pairs,
      at: (c, p) => pairs[c][p],
      forClub: (c) => pairs[c],
      allowed: function* () { for (let c = 0; c < pairs.length; c++) for (let p = 0; p < speakers.length; p++) if (pairs[c][p].allowed) yield [c, p]; },
    };
  }

  // ============================================================ solver (Hungarian over speaker seats)
  const FORBIDDEN = 1e12;
  function hungarian(cost) {
    const rows = cost.length;
    if (!rows) return [];
    const cols = cost[0].length;
    const u = new Array(rows + 1).fill(0), v = new Array(cols + 1).fill(0), owner = new Array(cols + 1).fill(0), way = new Array(cols + 1).fill(0);
    for (let row = 1; row <= rows; row++) {
      owner[0] = row;
      let col = 0;
      const best = new Array(cols + 1).fill(Infinity), done = new Array(cols + 1).fill(false);
      for (;;) {
        done[col] = true;
        const r = owner[col];
        let delta = Infinity, next = 0;
        for (let j = 1; j <= cols; j++) {
          if (done[j]) continue;
          const red = cost[r - 1][j - 1] - u[r] - v[j];
          if (red < best[j]) { best[j] = red; way[j] = col; }
          if (best[j] < delta) { delta = best[j]; next = j; }
        }
        for (let j = 0; j <= cols; j++) { if (done[j]) { u[owner[j]] += delta; v[j] -= delta; } else best[j] -= delta; }
        col = next;
        if (owner[col] === 0) break;
      }
      while (col) { const prev = way[col]; owner[col] = owner[prev]; col = prev; }
    }
    const out = new Array(rows).fill(-1);
    for (let j = 1; j <= cols; j++) if (owner[j]) out[owner[j] - 1] = j - 1;
    return out;
  }
  function solve(nClubs, capacity, worth, seatCost, used) {
    const seats = [];
    capacity.forEach((cap, p) => { for (let k = 1; k <= cap; k++) seats.push([p, k + used[p]]); });
    if (!seats.length) return new Array(nClubs).fill(null);
    const matrix = [];
    for (let c = 0; c < nClubs; c++) {
      const row = seats.map(([p, k]) => { const val = worth(c, p); if (val === null) return FORBIDDEN; const net = val - seatCost(p, k); return net > 0 ? -net : FORBIDDEN; });
      matrix.push(row.concat(new Array(nClubs).fill(0)));
    }
    return hungarian(matrix).map((col, c) => (col < seats.length && matrix[c][col] < FORBIDDEN ? seats[col][0] : null));
  }

  // ============================================================ plans
  const SERVE = 1000, ASK_FIRST = 60;
  const MODES = {
    recommended: {
      label: "Recommended",
      blurb: "Serves the most clubs, then leans on speakers who signed up before asking anyone new, then picks the best fit, with events shared fairly.",
      worth: (pr, w) => SERVE + (pr.speaker.responded ? ASK_FIRST * Math.max(0.5, w.answered) : 0) + pr.score,
      seat: (k, w) => 4 * w.spread * (k - 1),
    },
    active_first: {
      label: "Most active clubs first",
      blurb: "Serves the most clubs, and gives award winners and the highest FB Scores first pick and the highest-ranked speakers.",
      worth: (pr, w) => SERVE + pr.fit * Math.pow(pr.priority, 4) * 2 + 40 * Math.max(0.5, w.top) * pr.top_fit,
      seat: (k, w) => 2 * w.spread * (k - 1),
    },
    wishes: {
      label: "Speakers' wishes",
      blurb: "Serves the most clubs while sending speakers where they asked to go, to the club size they like and near their hometowns.",
      worth: (pr, w) => SERVE + pr.score + 30 * (w.travel || 1) * pr.travel_fit + 12 * pr.size_fit + 10 * pr.home,
      seat: (k, w) => 3 * w.spread * (k - 1),
    },
    share: {
      label: "Share the load",
      blurb: "Serves the most clubs while giving as many different speakers an event as possible before anyone does a second.",
      worth: (pr) => SERVE + pr.score,
      seat: (k) => 40 * (k - 1),
    },
  };
  const PLAN_ORDER = Object.keys(MODES);

  function choose(key, grid, pins, notes) {
    const mode = MODES[key], w = grid.weights, nC = grid.clubs.length, nS = grid.speakers.length;
    const chosen = new Array(nC).fill(null), used = new Array(nS).fill(0), pinned = new Set(), fromSheet = new Set();
    const yours = new Set((pins || []).map(([c]) => c));
    const fixed = (pins || []).map(([c, n]) => [c, n, false]).concat(grid.keep ? grid.clubs.filter((c) => c.assigned && !yours.has(c.id)).map((c) => [c.id, c.assigned, true]) : []);
    for (const [clubId, name, sheet] of fixed) {
      const c = grid.clubs.findIndex((x) => x.id === clubId), p = grid.speakers.findIndex((s) => s.name === name);
      if (c < 0 || p < 0) continue;
      chosen[c] = p; used[p]++; (sheet ? fromSheet : pinned).add(c);
      if (used[p] === grid.speakers[p].cap + 1) notes.push(`${name} is booked for more events than the ${plural(grid.speakers[p].cap, "event")} ${grid.speakers[p].responded ? "they offered" : "allowed for people who skipped the survey"}.`);
    }
    const open = [...Array(nC).keys()].filter((c) => !pinned.has(c) && !fromSheet.has(c));
    const cap = grid.speakers.map((s, p) => Math.max(0, s.cap - used[p]));
    const picks = solve(open.length, cap, (i, p) => { const pr = grid.at(open[i], p); return pr.allowed ? mode.worth(pr, w) : null; }, (p, k) => mode.seat(k, w), used);
    picks.forEach((p, i) => { if (p !== null) chosen[open[i]] = p; });
    return { chosen, pinned, fromSheet };
  }

  function suggestMonths(grid, chosen) {
    const out = new Array(chosen.length).fill("");
    const bySpeaker = new Map();
    chosen.forEach((p, c) => { if (p !== null) (bySpeaker.get(p) || bySpeaker.set(p, []).get(p)).push(c); });
    for (const [p, cs] of bySpeaker) {
      const taken = new Set();
      cs.sort((a, b) => grid.at(a, p).shared_months.length - grid.at(b, p).shared_months.length);
      for (const c of cs) {
        const opts = grid.at(c, p).shared_months;
        const m = opts.find((x) => !taken.has(x)) || opts[0] || "";
        if (m) taken.add(m);
        out[c] = m;
      }
    }
    return out;
  }

  function explainUnmatched(c, grid, events) {
    const row = grid.forClub(c), club = grid.clubs[c];
    const repeats = row.filter((pr) => pr.repeat && !pr.no_months).length;
    const fits = row.filter((pr) => pr.allowed).sort((a, b) => b.score - a.score);
    let reason;
    if (fits.length) reason = "All fitting speakers are fully booked";
    else if (repeats) reason = "Everyone free then has spoken here before";
    else reason = "No speaker is free in their months";
    const suggestions = [];
    for (const pr of fits.slice(0, 4)) {
      const p = grid.speakers.indexOf(pr.speaker);
      suggestions.push([pr.speaker.name, `${monthsText(pr.shared_months)} · ${events[p] >= pr.speaker.cap ? "fully booked" : "has room"}${pr.speaker.responded ? "" : " · skipped survey"}`]);
    }
    if (!fits.length) {
      const near = row.filter((pr) => !pr.repeat && pr.no_months && pr.speaker.cap > 0).slice(0, 3);
      for (const pr of near) suggestions.push([pr.speaker.name, `free ${monthsText(pr.speaker.months)}, not in the club's months`]);
    }
    return { club, reason, suggestions };
  }

  function runPlans(data, levels, opts, modes, pins) {
    opts = Object.assign({ unanswered_cap: 1, keep_sheet: true }, opts || {});
    const w = weightsFrom(levels);
    const manual = opts.keep_sheet ? data.clubs.filter((c) => c.manual) : [];
    const grid = buildGrid(data, data.clubs.filter((c) => !manual.includes(c)), w, opts);
    grid.keep = opts.keep_sheet;
    const plans = {};
    for (const key of modes || PLAN_ORDER) {
      const notes = [];
      const { chosen, pinned, fromSheet } = choose(key, grid, pins, notes);
      const months = suggestMonths(grid, chosen);
      const events = new Array(grid.speakers.length).fill(0);
      chosen.forEach((p) => { if (p !== null) events[p]++; });
      const matches = [], unmatched = [];
      chosen.forEach((p, c) => {
        if (p === null) unmatched.push(explainUnmatched(c, grid, events));
        else matches.push({ pair: grid.at(c, p), suggested_month: months[c], pinned: pinned.has(c), from_sheet: fromSheet.has(c) });
      });
      for (const m of matches) m.speaker_events = events[grid.speakers.indexOf(m.pair.speaker)];
      const used = events.filter((n) => n > 0).length;
      const summary = {
        clubs_total: grid.clubs.length, clubs_matched: matches.length, clubs_unmatched: unmatched.length,
        from_sheet: fromSheet.size, by_matcher: matches.length - fromSheet.size - pinned.size, manual: manual.length,
        ask_first: new Set(matches.filter((m) => !m.pair.speaker.responded).map((m) => m.pair.speaker.name)).size,
        notes_followed: matches.filter((m) => m.pair.noted).length,
        notes_total: grid.clubs.filter((c) => c.note_names.length).length,
        travel_wishes: matches.filter((m) => m.pair.travel_fit > 0).length,
        speakers_used: used, busiest: Math.max(0, ...events), repeats: matches.filter((m) => m.pair.repeat).length,
        team_agrees: matches.filter((m) => m.pair.picked).length,
        award_total: grid.clubs.filter((c) => c.award).length,
        award_senior: matches.filter((m) => m.pair.club.award && m.pair.speaker.rank >= 2).length,
        top_clubs_senior: matches.filter((m) => (m.pair.club.award || (m.pair.club.fb ?? 0) >= 350) && m.pair.speaker.rank >= 2).length,
        top_clubs_total: grid.clubs.filter((c) => c.award || (c.fb ?? 0) >= 350).length,
      };
      plans[key] = { key, label: MODES[key].label, description: MODES[key].blurb, matches, unmatched, events, summary, pin_notes: notes, manual };
    }
    return { grid, plans };
  }

  const api = { parseRank, RANK_LABEL, MONTHS, MODES, PLAN_ORDER, LEVEL_NAMES, DEFAULT_LEVELS, WEIGHTS, loadWorkbook, runPlans, reasons, monthsText, samePerson, mentions, parseMonths, weightsFrom };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.UND = api;
})(typeof self !== "undefined" ? self : this);
