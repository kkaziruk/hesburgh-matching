/* UND Celebrations Matcher: the page. A landing page that compares the plans, then five guided steps.
 * Matching rules and plans live in und_engine.js (UND); places and travel wishes in engine.js (Engine). */
(function () {
  "use strict";
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const MONTHS = UND.MONTHS, monthsText = UND.monthsText;
  const plural = (n, w, many) => `${n} ${n === 1 ? w : many || w + "s"}`;
  const lastName = (n) => n.replace(/,.*$/, "").split(" ").filter(Boolean).slice(-1)[0];

  const STEPS = [
    ["upload", "Add workbook", "This year's planning sheet"],
    ["plan", "Choose a plan", "Compare the outcomes"],
    ["review", "Review matches", "Check each club's speaker"],
    ["fix", "Fix problems", "Clubs without a speaker"],
    ["results", "Final plan", "Fine-tune and download"],
  ];
  const SHEETS = [
    ["clubs", "Club list", "The Assignment Sheet: one row per club, with Requested, Availability and past speakers."],
    ["speakers", "Speaker survey", "Speaker Data: each speaker's months, club size wish and where they'd like to go."],
    ["counts", "Events per speaker", "# of Events: everyone on the speaker list and how many events they offered."],
  ];

  // Priorities in plain words, five levels each.
  const LEVELS = UND.LEVEL_NAMES;
  const PRIORITIES = [
    ["Which clubs come first", [
      ["fb", "Most active clubs first", "Clubs with a higher FB Score win when two clubs want the same speaker.",
        "The FB Score comes from each club's annual report: points for tasks, activities and events, plus extra points for awards. Higher scores get first pick when speakers are scarce, and lean toward higher-ranked speakers. Off treats every club the same."],
      ["awards", "Award-winning clubs first", "Outstanding Club and Lennon award winners get first pick.",
        "Clubs whose Assignment Notes mention an award (for example “2025 OC” for Outstanding Club, “Lennon” or “Current Lennon”) get priority and are steered toward higher-ranked speakers, as the Alumni Association does by hand. Off ignores awards."],
      ["top", "Higher-ranked speakers for top clubs", "Presidents, deans, VPs and senior leaders go to award winners and high FB Scores.",
        "Each speaker gets a rank from a Rank column on the Speaker Data or # of Events tab (1 is highest), or else from their title: top leaders (president, provost, dean, vice president, head coach), senior leaders (associate VPs, executive and senior directors, professors), directors, and others. Higher values send the top ranks to award winners and the clubs with the highest FB Scores."],
      ["size", "Bigger clubs first", "Larger clubs (AA, A, B) get first pick of speakers.",
        "Clubs are sized AA (largest) down to F. Turning this up means a large club is more likely to get the stronger fit when speakers are scarce."],
    ]],
    ["What makes a good match", [
      ["notes", "Follow our team's notes", "If the Assignment Notes name a speaker, try to book them.",
        "Notes such as “Assign Karen Putt for 2027” or “Ted Mandell if not Freeman” are read for speaker names. Higher values make those speakers much more likely. Notes about a later year are ignored."],
      ["travel", "Speakers' travel wishes", "Send speakers to the places they said they'd like to visit.",
        "Speakers can name clubs, cities, states or regions in the survey. Higher values follow those wishes more closely."],
      ["size_pref", "Club size speakers prefer", "Honour “a large club” or “a small club” from the survey.",
        "A speaker who asked for a large club goes to an AA, A or B club when possible, and one who asked for a small club to a D, E or F club."],
      ["hometown", "Hometown ties", "Favour sending speakers near their hometown.",
        "Clubs close to a speaker's hometown get a small boost. Off ignores hometowns."],
      ["mass", "Priests for Mass events", "Clubs combining with a Club Mass get a priest when one is free.",
        "If a club plans to combine its event with a Club Mass, speakers who are priests get a boost for that club."],
      ["months", "Easy to schedule", "Favour pairs who share many free months.",
        "Speaker and club must always share at least one month. Higher values prefer pairs with more months in common, so the date is easier to set."],
    ]],
    ["Fairness to speakers", [
      ["spread", "Share events across speakers", "Avoid giving one person several events while others have none.",
        "Higher values give more speakers one event before anyone gets a second or third."],
      ["answered", "Prefer speakers who signed up", "Use speakers who filled in the survey before asking anyone new.",
        "Speakers who didn't fill in the survey are marked “No survey”. Higher values use them only when needed."],
    ]],
  ];
  const PRIORITY = Object.fromEntries(PRIORITIES.flatMap(([, items]) => items.map((p) => [p[0], p])));
  const STANDARD = Object.assign({}, UND.DEFAULT_LEVELS);
  const PRESETS = {
    "Standard": {},
    "Active clubs first": { fb: "Max", awards: "Max", top: "High", size: "High" },
    "Speakers' wishes first": { travel: "Max", size_pref: "High", hometown: "High" },
    "Share the speakers": { spread: "Max" },
    "Only signed-up speakers first": { answered: "Max" },
    "Follow our notes": { notes: "Max" },
  };
  const presetLevels = (n) => Object.assign({}, STANDARD, PRESETS[n] || {});
  const matchingPreset = (lv) => Object.keys(PRESETS).find((n) => Object.entries(presetLevels(n)).every(([k, v]) => lv[k] === v)) || null;
  const UNANSWERED = [[0, "Leave them out"], [1, "Up to 1 event each, marked “No survey”"], [2, "Up to 2 events each, marked “No survey”"]];

  const PLAN_ORDER = UND.PLAN_ORDER;
  // Measures plans are compared on: key, label, higher is better, "best for" name, short label.
  const MEASURES = [
    ["clubs_matched", "Clubs with a speaker", true, "clubs served", "Clubs served"],
    ["ask_first", "Speakers who skipped the survey", false, "fewest people to chase", "Skipped survey"],
    ["award_senior", "Award winners with a senior speaker", true, "award winners", "Awards"],
    ["travel_wishes", "Sent where they asked to go", true, "travel wishes", "Wishes met"],
    ["speakers_used", "Speakers with an event", true, "sharing events", "Speakers"],
    ["busiest", "Most events for one speaker", false, "lightest load", "Busiest"],
  ];

  const store = {
    get(k, d) { try { const v = localStorage.getItem("undc1:" + k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem("undc1:" + k, JSON.stringify(v)); } catch (e) { /* storage unavailable */ } },
  };
  const saved = store.get("opts", {});
  const state = {
    sheets: null, fileNames: [], usingSample: false,
    opts: { plan: PLAN_ORDER.includes(saved.plan) ? saved.plan : "recommended", levels: Object.assign({}, STANDARD, saved.levels || {}), unanswered_cap: [0, 1, 2].includes(saved.unanswered_cap) ? saved.unanswered_cap : 1, keep_sheet: saved.keep_sheet !== false },
    ranks: store.get("ranks", {}), pins: [], step: "home", view: "clubs", q: "", sel: null, selSp: null, result: null, uploadMsg: null,
    planView: "cards", issueView: "all", resTab: "month", example: null,
  };
  const changedLevels = () => Object.entries(state.opts.levels).filter(([k, v]) => v !== STANDARD[k]);

  function toast(msg) {
    const t = $("#toast");
    t.textContent = msg; t.hidden = false;
    clearTimeout(toast.t); toast.t = setTimeout(() => { t.hidden = true; }, 2600);
  }

  const R = () => state.result;
  const ready = () => !!(R() && R().plan);
  const run = (data, modes, pins, levels) => UND.runPlans(data, levels || state.opts.levels, { unanswered_cap: state.opts.unanswered_cap, keep_sheet: state.opts.keep_sheet, rank_overrides: state.ranks }, modes, pins);
  const KEEP_SHEET = [[true, "Keep them and match only the blank clubs"], [false, "Ignore them and match every club"]];
  const RANKS = [[3, "Top leader"], [2, "Senior leader"], [1, "Director"], [0, "Other"]];
  const RANK_FROM = { sheet: "from the Rank column", title: "from their title", you: "set by you" };

  // ======================================================== engine glue
  function rerun() {
    store.set("opts", state.opts); store.set("ranks", state.ranks);
    state.result = null;
    if (state.sheets) {
      try {
        const data = UND.loadWorkbook(state.sheets);
        const blocking = data.issues.filter((i) => i.severity === "error");
        if (blocking.length || !data.clubs.length || !data.speakers.length) state.result = { data, blocking };
        else {
          const r = run(data, [state.opts.plan], state.pins);
          state.result = { data, blocking, grid: r.grid, plan: r.plans[state.opts.plan] };
        }
      } catch (e) { state.result = { error: e.message }; console.error(e); }
    }
    if (!["upload", "home"].includes(state.step) && !ready()) state.step = "upload";
    render();
  }
  function allPlans() {
    const r = R();
    if (!r || !r.plan) return [];
    if (!r.all) { const x = run(r.data, PLAN_ORDER, state.pins); r.all = PLAN_ORDER.map((k) => x.plans[k]); }
    return r.all;
  }
  function baseline() {
    const r = R();
    if (!r.base) r.base = run(r.data, [state.opts.plan], [], STANDARD).plans[state.opts.plan];
    return r.base;
  }
  function examplePlans() {
    if (ready()) return { plans: allPlans(), source: state.usingSample ? `the ${R().data.year} sample sheet` : "your workbook" };
    if (!SAMPLE) return null;
    if (!state.example) {
      const d = UND.loadWorkbook(SAMPLE);
      const x = UND.runPlans(d, STANDARD, { unanswered_cap: 1 }, PLAN_ORDER, []);
      state.example = { plans: PLAN_ORDER.map((k) => x.plans[k]), year: d.year };
    }
    return { plans: state.example.plans, source: `the ${state.example.year} sheet` };
  }
  function pin(clubId, name) {
    state.pins = state.pins.filter(([c]) => c !== clubId).concat([[clubId, name]]);
    rerun();
    toast(`${name} is now booked for ${clubId}`);
  }
  function unpin(clubId) { state.pins = state.pins.filter(([c]) => c !== clubId); rerun(); }

  // ======================================================== frame
  function renderSteps() {
    const nav = $("#steps");
    nav.hidden = state.step === "home";
    if (nav.hidden) return;
    const cur = STEPS.findIndex((s) => s[0] === state.step);
    nav.innerHTML = STEPS.map(([k, what, hint], i) => {
      const done = i < cur && ready(), locked = i > 0 && !ready();
      return `<button type="button" class="step ${done ? "done" : ""}" data-step="${k}" ${state.step === k ? 'aria-current="step"' : ""} ${locked ? "disabled" : ""}>
        <span class="num">${done ? "✓" : i + 1}</span><span style="min-width:0"><span class="what">${what}</span></span></button>`;
    }).join("");
    $$("[data-step]", nav).forEach((b) => b.onclick = () => go(b.dataset.step));
  }
  function go(step) {
    if (!["upload", "home"].includes(step) && !ready()) return;
    state.step = step; render(); $("#stage").scrollTop = 0;
  }
  function frame(title, body, intro, back, next) {
    return `<div class="stage-inner">
      <div class="intro"><span class="i" aria-hidden="true">i</span><div><h1>${title}</h1><p>${intro}</p></div></div>
      <div style="display:grid;gap:18px;align-content:start;min-width:0">${body}</div>
      <div class="foot">${back ? `<button class="btn" type="button" data-go="${back[0]}">← ${back[1]}</button>` : "<span></span>"}
        ${next ? `<button class="btn primary" type="button" data-go="${next[0]}" ${next[2] ? "disabled" : ""}>${next[1]} →</button>` : "<span></span>"}</div>
    </div>`;
  }
  function render() {
    renderSteps();
    const s = $("#stage");
    s.innerHTML = { home: pageHome, upload: stepUpload, plan: stepPlan, review: stepReview, fix: stepFix, results: stepResults }[state.step]();
    wire(s);
  }

  // ======================================================== charts
  function bars(items) {
    if (!items.length) return `<p class="muted small">Nothing to show yet.</p>`;
    const max = Math.max(1, ...items.map((x) => x.value));
    return `<div class="bars">${items.map((x) => `<div class="bar-row${x.hi ? " hi" : ""}" title="${esc(x.label)}: ${x.value}">
      <span class="bar-l">${esc(x.label)}</span><span class="bar-t"><i style="width:${(100 * x.value / max).toFixed(1)}%"></i></span><span class="bar-v">${x.value}</span></div>`).join("")}</div>`;
  }
  const countsOf = (values, order) => {
    const c = new Map();
    for (const v of values) if (v) c.set(v, (c.get(v) || 0) + 1);
    const keys = order ? order.filter((k) => c.has(k)) : [...c.keys()].sort((a, b) => c.get(b) - c.get(a) || (a < b ? -1 : 1));
    return keys.map((k) => ({ label: k, value: c.get(k) }));
  };

  // Map of events by state (club places come from the shared location table).
  const STATE_BY_NAME = {};
  for (const name of Object.keys(US_STATES)) STATE_BY_NAME[name.toLowerCase()] = name;
  function clubPlace(name) {
    const loc = Engine.clubLocation(name);
    if (!loc) return { unknown: name };
    const full = loc[0] === "DC" ? "District of Columbia" : Engine.STATE_NAMES[loc[0]];
    return full && STATE_BY_NAME[full.toLowerCase()] ? { state: STATE_BY_NAME[full.toLowerCase()] } : { abroad: name };
  }
  function mapChart(ms) {
    const by = {}, abroad = [], unknown = [];
    for (const m of ms) { const c = m.pair.club, p = clubPlace(c.name); if (p.state) (by[p.state] = by[p.state] || []).push(c.name); else (p.abroad ? abroad : unknown).push(c.name); }
    const max = Math.max(1, ...Object.values(by).map((v) => v.length));
    const steps = Math.min(5, max), bin = (n) => Math.ceil(n * steps / max);
    const tone = (b) => (steps === 1 ? 5 : Math.round(1 + (b - 1) * 4 / (steps - 1)));
    const paths = Object.entries(US_STATES).map(([name, d]) => {
      const clubs = by[name] || [];
      return `<path d="${d}" class="st s${clubs.length ? tone(bin(clubs.length)) : 0}" data-st="${esc(name)}" data-n="${clubs.length}" data-clubs="${esc(clubs.join(", "))}"><title>${esc(name)}: ${plural(clubs.length, "event")}</title></path>`;
    }).join("");
    const legend = Array.from({ length: steps }, (_, i) => { const lo = Math.floor(i * max / steps) + 1, hi = Math.floor((i + 1) * max / steps); return `<span><i class="st s${tone(i + 1)}"></i>${lo === hi ? lo : `${lo}–${hi}`}</span>`; }).join("");
    const side = (title, list) => list.length ? `<div><b>${title}</b> <span class="muted">(${list.length})</span><div class="sub">${esc(list.join(", "))}</div></div>` : "";
    return `<div class="usmap"><div class="usmap-svg"><svg viewBox="0 0 975 610" role="img" aria-label="Map of events by state">${paths}</svg></div>
      <div class="usmap-side"><div class="usmap-read" id="map-read"><b>Hover over a state</b><div class="sub">to see its events and clubs.</div></div>
        <div class="usmap-legend"><span class="muted small">Events per state</span><div>${legend}</div></div>${side("Outside the US mainland", abroad)}${side("Location not known", unknown)}</div></div>`;
  }
  function wireMap(s) {
    const read = $("#map-read", s);
    if (!read) return;
    const reset = read.innerHTML;
    $$("path[data-st]", s).forEach((p) => {
      p.onmouseenter = () => { read.innerHTML = `<b>${esc(p.dataset.st)}</b> · ${plural(+p.dataset.n, "event")}${p.dataset.clubs ? `<div class="sub">${esc(p.dataset.clubs)}</div>` : ""}`; };
      p.onclick = p.onmouseenter; p.onmouseleave = () => { read.innerHTML = reset; };
    });
  }

  // ======================================================== plan comparison
  function leaders(plans) {
    const out = {};
    for (const [k, , higher] of MEASURES) {
      const vals = plans.map((p) => p.summary[k]), target = higher ? Math.max(...vals) : Math.min(...vals);
      out[k] = vals.every((v) => v === target) ? new Set() : new Set(plans.filter((p) => p.summary[k] === target).map((p) => p.key));
    }
    return out;
  }
  function compareTable(plans) {
    const lead = leaders(plans), total = plans[0].summary.clubs_total;
    return `<div class="ctable-wrap"><table class="ctable">
      <thead><tr><th></th>${plans.map((p) => `<th class="${p.key === "recommended" ? "rec" : ""}">${esc(p.label)}</th>`).join("")}</tr></thead>
      <tbody>${MEASURES.map(([k, label]) => `<tr><th>${label}</th>${plans.map((p) => {
        const v = p.summary[k], win = lead[k].has(p.key);
        return `<td class="${p.key === "recommended" ? "rec" : ""}${win ? " win" : ""}">${win ? `<span class="star" aria-label="best">★</span>` : ""}${v}${k === "clubs_matched" ? `<small> of ${total}</small>` : k === "award_senior" ? `<small> of ${p.summary.award_total}</small>` : ""}</td>`;
      }).join("")}</tr>`).join("")}</tbody></table></div>`;
  }
  function planCard(p, lead) {
    const wins = MEASURES.filter(([k]) => lead[k].has(p.key)).map((m) => m[3]);
    return `<label class="pcard${p.key === "recommended" ? " rec" : ""}">
      <input type="radio" name="plan" value="${p.key}" ${state.opts.plan === p.key ? "checked" : ""}>
      <span class="pcard-h"><b>${esc(p.label)}</b>${p.key === "recommended" ? `<span class="tag gold">Suits most years</span>` : ""}</span>
      <span class="sub">${esc(p.description)}</span>
      <span class="best">${wins.length ? `<b>Best for</b> ${wins.join(", ")}` : `<span class="muted">Doesn't lead on any measure</span>`}</span>
      <span class="pnums">${MEASURES.map(([k, label, , , short]) => `<span class="${lead[k].has(p.key) ? "win" : ""}" title="${label}"><em>${short}</em><b>${lead[k].has(p.key) ? "★ " : ""}${p.summary[k]}</b></span>`).join("")}</span>
    </label>`;
  }

  // ======================================================== home
  function pageHome() {
    const ex = examplePlans();
    const outcomes = ex ? `<div class="card"><div class="card-b" style="display:grid;gap:14px">${compareTable(ex.plans)}</div></div>`
      : `<div class="card"><div class="card-b"><div class="plist">${PLAN_ORDER.map((k) => `<div><b>${esc(UND.MODES[k].label)}</b><div class="sub">${esc(UND.MODES[k].blurb)}</div></div>`).join("")}</div></div></div>`;
    return `<div class="stage-inner home">
      <section class="hero">
        <h1>Find the right Notre Dame speaker for every club celebration</h1>
        <div class="hero-steps">${STEPS.map(([, what], i) => `<div><span class="num">${i + 1}</span><b>${what}</b></div>`).join("")}</div>
        <div class="hero-cta"><button class="btn primary big" type="button" data-go="upload">${ready() ? "Continue matching" : "Start matching"} →</button>
          ${SAMPLE && !ready() ? `<button class="btn big" type="button" id="demo">Try the demo</button>` : ""}</div>
      </section>${outcomes}</div>`;
  }

  // ======================================================== step 1
  function stepUpload() {
    const r = R(), found = r && r.data ? r.data.sheets : {};
    const have = SHEETS.filter(([k]) => found && found[k]).length;
    const list = SHEETS.map(([k, name, desc]) => `<div class="need ${found && found[k] ? "ok" : ""}">
        <span class="dot" aria-hidden="true">${found && found[k] ? "✓" : ""}</span>
        <div><b>${name}</b><span class="sub">${desc}</span>
        <div class="status">${found && found[k] ? `Found: “${esc(found[k])}”` : state.sheets ? "Not found in this workbook" : "Still needed"}</div></div></div>`).join("");
    let banner = "";
    if (state.uploadMsg) banner = `<div class="banner err">${esc(state.uploadMsg)}</div>`;
    else if (r && r.error) banner = `<div class="banner err">This workbook couldn't be read: ${esc(r.error)}.</div>`;
    else if (r && r.blocking && r.blocking.length) banner = `<div class="banner err">${r.blocking.map((i) => esc(i.message)).join(" ")}</div>`;
    else if (ready()) {
      const d = r.data;
      banner = `<div class="banner"><span>Read ${plural(d.clubs.length, "club")} asking for a ${d.year} event and ${plural(d.speakers.length, "speaker")} (${d.speakers.filter((s) => s.responded).length} filled in the survey).${keptText(d)} Next, choose a plan.</span><button class="btn primary small" type="button" data-go="plan">Choose a plan →</button></div>`;
    }
    const body = `${banner}
      <div class="upload">
        <div style="display:grid;gap:14px">
          <div class="drop" id="drop">
            <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 15V4M7.5 8.5 12 4l4.5 4.5M4 15v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4"/></svg>
            <strong>Drag the workbook here</strong>
            <span class="muted">The Excel file with the Assignment Sheet, Speaker Data and # of Events tabs.</span>
            <button class="btn primary" type="button" id="choose">Choose the file from my computer</button>
          </div>
          <div class="card card-b howto"><b>How to get the file</b>
            <ol><li>Open this year's “UNDC Speaker Assignments” workbook.</li>
              <li>Make sure the club requests and the speaker survey answers are pasted in, as in past years.</li>
              <li>If it's in Google Sheets, choose <b>File → Download → Microsoft Excel (.xlsx)</b>, then drag it into the box above.</li></ol>
            <p class="small muted">The file is read on this computer only. Nothing is uploaded or saved anywhere.</p></div>
        </div>
        <div class="card"><div class="card-h"><h2>Tabs the matcher reads</h2><span class="tag ${have === 3 ? "good" : "plain"}">${have} of 3 found</span></div>
          <div class="checklist">${list}</div>
          <div class="card-b" style="border-top:1px solid var(--line);display:grid;gap:8px">
            ${SAMPLE ? `<span class="small muted">Just looking around? Load the ${esc(sampleYear())} sheet to see how it works.</span>` : ""}
            <div style="display:flex;gap:14px;align-items:center;flex-wrap:wrap">${SAMPLE ? `<button class="btn small" type="button" id="use-sample" ${state.usingSample ? "disabled" : ""}>${state.usingSample ? "Sample loaded" : `Try it with the ${esc(sampleYear())} sheet`}</button>` : ""}
            ${state.sheets ? `<button class="link small" type="button" id="clear-files">Remove the workbook and start over</button>` : ""}</div></div>
        </div>
      </div>`;
    return frame("Step 1: Add this year's planning workbook", body,
      "Drop in the UND Celebrations workbook as it is.",
      ["home", "Home"], ["plan", "Next: Choose a plan", !ready()]);
  }
  function keptText(d) {
    const kept = d.clubs.filter((c) => c.assigned).length, manual = d.clubs.filter((c) => c.manual).length;
    if (!kept && !manual) return "";
    if (!state.opts.keep_sheet) return ` ${plural(kept + manual, "club")} already have something in the assignment column; Settings say to match every club anyway.`;
    return ` ${[kept && `${plural(kept, "club")} already ${kept === 1 ? "has" : "have"} a speaker and will be kept`, manual && `${plural(manual, "club")} ${manual === 1 ? "is" : "are"} left for staff`].filter(Boolean).join("; ")}.`;
  }
  let sampleYearCache;
  const sampleYear = () => (sampleYearCache ??= SAMPLE ? String(UND.loadWorkbook(SAMPLE).year) : "");

  // ======================================================== step 2
  function stepPlan() {
    const plans = allPlans(), lead = leaders(plans);
    const toggle = `<div class="seg" role="group" aria-label="Show plans as"><button type="button" data-planview="cards" aria-pressed="${state.planView === "cards"}">Side by side</button><button type="button" data-planview="charts" aria-pressed="${state.planView === "charts"}">As charts</button></div>`;
    let body;
    if (state.planView === "charts") {
      const chart = (k, title, note) => `<div class="card"><div class="card-h"><h2>${title}</h2><span class="sub">${note}</span></div><div class="card-b">${bars(plans.map((p) => ({ label: p.label, value: p.summary[k], hi: p.key === state.opts.plan })))}</div></div>`;
      body = `<div class="charts2">${chart("clubs_matched", "Clubs that get a speaker", "More is better")}${chart("ask_first", "Speakers who skipped the survey", "Fewer is less chasing")}${chart("travel_wishes", "Speakers sent where they asked", "More is better")}${chart("speakers_used", "Speakers with an event", "More shares the work")}</div>`;
    } else body = `<div class="pcards">${plans.map((p) => planCard(p, lead)).join("")}</div>`;
    return frame("Step 2: Choose a plan", `<div style="display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;align-items:center"><span class="muted">A gold ★ shows which plan does best on each line.</span>${toggle}</div>${body}`,
      "Each plan matches every club a different way. Pick one.",
      ["upload", "Back"], ["review", "Next: Review matches"]);
  }

  // ======================================================== step 3
  const spIndex = (s) => R().grid.speakers.indexOf(s);
  const eventsOf = (s) => R().plan.events[spIndex(s)] || 0;
  const hasRoom = (s) => eventsOf(s) < s.cap;
  const titleOf = (s) => s.title || (s.responded ? "" : "Didn't fill in the survey");

  function stepReview() {
    const s = R().plan.summary;
    const stats = `<div class="stats">
      <div class="card stat"><span>Clubs with a speaker</span><b>${s.clubs_matched} <small>of ${s.clubs_total}</small></b></div>
      ${s.from_sheet || s.manual ? `<div class="card stat"><span>Already on the sheet</span><b>${s.from_sheet}</b>${s.manual ? `<button class="link" type="button" data-go="fix">${plural(s.manual, "club")} left for staff →</button>` : ""}</div>` : ""}
      <div class="card stat"><span>Speakers who skipped the survey</span><b>${s.ask_first}</b>${s.ask_first ? `<button class="link" type="button" data-view="speakers">See who →</button>` : ""}</div>
      <div class="card stat"><span>Clubs that need your help</span><b>${s.clubs_unmatched}</b>${s.clubs_unmatched ? `<button class="link" type="button" data-go="fix">See what to do →</button>` : ""}</div>
    </div>`;
    return frame(`Step 3: Review the ${esc(R().plan.label)} plan`, stats + (state.view === "clubs" ? reviewClubs() : reviewSpeakers()),
      "Click a club to see its speaker. To swap, pick someone from the list underneath.",
      ["plan", "Back"], ["fix", "Next: Fix problems"]);
  }
  const viewToggle = () => `<div class="seg" role="group" aria-label="Show list by"><button type="button" data-view="clubs" aria-pressed="${state.view === "clubs"}">By club</button><button type="button" data-view="speakers" aria-pressed="${state.view === "speakers"}">By speaker</button></div>`;

  function reviewClubs() {
    const ms = R().plan.matches, q = state.q.trim().toLowerCase();
    const rows = ms.filter((m) => !q || [m.pair.club.name, m.pair.speaker.name, m.pair.club.region].join(" ").toLowerCase().includes(q));
    if (!state.sel || !ms.some((m) => m.pair.club.id === state.sel)) state.sel = (ms[0] || { pair: { club: {} } }).pair.club.id;
    const list = rows.map((m) => `<tr class="row" data-sel="${esc(m.pair.club.id)}" aria-selected="${m.pair.club.id === state.sel}" tabindex="0">
        <td><div class="who">${esc(m.pair.club.name)}</div><div class="sub">${esc(m.pair.club.region)}${m.pair.club.size ? ` · size ${esc(m.pair.club.size)}` : ""}</div></td>
        <td><div class="who">${esc(m.pair.speaker.name)}</div><div class="sub">${m.suggested_month ? `${esc(m.suggested_month)} suggested` : ""}</div></td>
        <td style="text-align:right">${m.pinned ? `<span class="tag gold">Your pick</span>` : m.from_sheet ? `<span class="tag plain">On sheet</span>` : m.pair.noted ? `<span class="tag good">Team note</span>` : m.pair.club.award ? `<span class="tag gold">${esc(m.pair.club.award.replace(/^\d+ /, ""))}</span>` : !m.pair.speaker.responded ? `<span class="tag warn">No survey</span>` : ""}</td></tr>`).join("");
    return `<div class="review">
      <div class="card listcard"><div class="tools"><input class="search" id="q" type="search" placeholder="Find a club or speaker" value="${esc(state.q)}" aria-label="Find a club or speaker">${viewToggle()}</div>
        <div class="scroll"><table class="list"><thead><tr><th>Club</th><th>Suggested speaker</th><th></th></tr></thead>
          <tbody>${list || `<tr><td colspan="3" class="muted" style="padding:24px">No club or speaker matches “${esc(state.q)}”.</td></tr>`}</tbody></table></div></div>
      <div class="card" id="detail">${clubDetail()}</div></div>`;
  }

  function clubDetail() {
    const m = R().plan.matches.find((x) => x.pair.club.id === state.sel);
    if (!m) return `<div class="card-b muted">Click a club on the left to see its details.</div>`;
    const { pair } = m, club = pair.club, sp = pair.speaker, grid = R().grid;
    const shared = new Set(pair.shared_months), cm = new Set(club.open_months ? MONTHS : club.months);
    const c = grid.clubs.indexOf(club);
    const alts = grid.forClub(c).filter((p) => p.allowed && p.speaker !== sp).sort((a, b) => b.score - a.score).slice(0, 5);
    const facts = [["Wants to combine with", club.combine], ["Theme ideas", club.themes], ["Club's comments", club.comments], ["Team notes", club.notes + (club.note_later ? " (for a later year, so not used)" : "")], ["Already on the sheet", club.staff_pick]].filter(([, v]) => v);
    return `<div class="card-b detail">
      <div><div class="lead">${esc(club.name)}${club.region ? " · " + esc(club.region) : ""}${club.size ? " · size " + esc(club.size) : ""}${club.fb !== null ? " · FB " + club.fb : ""}${club.award ? " · " + esc(club.award) : ""}</div><h2>${esc(sp.name)}</h2>
        <div class="sub">${esc(titleOf(sp))} · booked for ${eventsOf(sp)} of the ${plural(sp.cap, "event")} ${sp.responded ? "they offered" : "allowed for people who didn't sign up"}</div></div>
      <div class="sec"><h3>Why this speaker</h3><ul class="reasons">${UND.reasons(pair).map(([ic, t]) => `<li><span class="ic ${ic === "!" ? "w" : ""}">${ic}</span><span>${esc(t)}</span></li>`).join("")}</ul></div>
      <div class="sec"><h3>Months</h3>
        <div class="cal">${MONTHS.map((mo) => `<div class="${mo === m.suggested_month ? "both pick" : shared.has(mo) ? "both" : cm.has(mo) ? "club" : ""}" title="${mo}">${mo.slice(0, 3)}</div>`).join("")}</div>
        <div class="cal-key"><span><i class="both pick"></i>Suggested</span><span><i class="both"></i>Both free</span><span><i class="club"></i>Only the club is free</span><span><i></i>Club not free</span></div></div>
      ${club.history.length ? `<div class="sec"><h3>Past speakers (never repeated)</h3><div class="chips">${club.history.map((h) => `<span><b>${h.year}</b>${esc(h.text)}</span>`).join("")}</div></div>` : ""}
      ${facts.length ? `<div class="sec"><h3>From the sheet</h3><dl class="facts2">${facts.map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join("")}</dl></div>` : ""}
      ${m.from_sheet ? `<p class="small muted">Typed in the assignment column, so it is kept. Choosing someone below replaces it.</p>` : `<label class="keep"><input type="checkbox" id="keep" data-club="${esc(club.id)}" data-sp="${esc(sp.name)}" ${m.pinned ? "checked" : ""}> Keep ${esc(lastName(sp.name))} for ${esc(club.name)}, even if I change settings</label>`}
      <div class="sec"><h3>Other speakers who could do this</h3>
        ${alts.length ? `<div class="options">${alts.map((a) => `<div class="option">
            <div><div class="nm">${esc(a.speaker.name)}</div><div class="sub">${esc(titleOf(a.speaker))} · free ${monthsText(a.shared_months)}${a.travel_fit > 0 ? " · asked to visit" : ""}</div>
              <div style="margin-top:4px;display:flex;gap:6px;flex-wrap:wrap">${hasRoom(a.speaker) ? `<span class="tag good">Available</span>` : `<span class="tag plain">Booked elsewhere</span>`}${a.speaker.responded ? "" : `<span class="tag warn">No survey</span>`}${a.noted ? `<span class="tag gold">In team notes</span>` : ""}${a.speaker.rank >= 2 ? `<span class="tag plain">${UND.RANK_LABEL[a.speaker.rank]}</span>` : ""}</div></div>
            <button class="btn small" type="button" data-pin="${esc(club.id)}" data-sp="${esc(a.speaker.name)}">Choose instead</button></div>`).join("")}</div>
          <p class="small muted">If you choose someone already booked elsewhere, that other club gets a new suggestion automatically.</p>`
        : `<p class="muted">No other speaker is free in this club's months who hasn't spoken here before.</p>`}</div>
      <details class="more"><summary>How the match score was worked out</summary>${scoreMath(pair)}</details>
    </div>`;
  }
  function scoreMath(pair) {
    const n = (x) => Number(x.toFixed(1)), P = pair.points;
    const rows = [["Any speaker who fits", P.base], ["Months in common", P.months], ["Travel wish", P.travel], ["Hometown tie", P.hometown], ["Club size they prefer", P.size_pref], ["Priest for a Mass event", P.mass], ["Named in your team's notes", P.notes], ["Higher-ranked speaker for a top club", P.top], ["Didn't sign up", P.answered]].filter(([, v]) => v);
    return `<table class="math">${rows.map(([k, v]) => `<tr><td>${k}</td><td>${n(v)}</td></tr>`).join("")}
      <tr><td>Times club priority (size ${esc(pair.club.size || "unknown")}, FB ${pair.club.fb ?? "unknown"}${pair.club.award ? ", " + esc(pair.club.award) : ""})</td><td>× ${pair.priority.toFixed(2)}</td></tr>
      <tr class="total"><td>Match score</td><td>${pair.score.toFixed(1)}</td></tr></table>
      <p class="small muted" style="margin-top:8px">Higher means a better fit. The plan also weighs serving every club and sharing events across speakers.</p>`;
  }

  function speakerRows() {
    const r = R(), fits = new Map();
    for (const [, p] of r.grid.allowed()) fits.set(p, (fits.get(p) || 0) + 1);
    return r.grid.speakers.map((s, p) => {
      const n = r.plan.events[p] || 0;
      const status = s.cap === 0 ? "Left out" : !fits.get(p) ? "No club fits" : n === 0 ? "Not booked" : n >= s.cap ? "Full" : "Has room";
      return { s, p, n, status, booked: r.plan.matches.filter((m) => m.pair.speaker === s) };
    }).sort((a, b) => (b.n - a.n) || (a.s.name < b.s.name ? -1 : 1));
  }
  function reviewSpeakers() {
    const all = speakerRows(), q = state.q.trim().toLowerCase();
    const rows = all.filter((x) => !q || [x.s.name, x.booked.map((m) => m.pair.club.name).join(" ")].join(" ").toLowerCase().includes(q));
    if (!state.selSp || !all.some((x) => x.s.name === state.selSp)) state.selSp = (all[0] || { s: {} }).s.name;
    const tone = { "Full": ["good", "All events booked"], "Has room": ["gold", "Can take more"], "Not booked": ["plain", "Not booked yet"], "No club fits": ["warn", "No club fits"], "Left out": ["plain", "Didn't sign up"] };
    const list = rows.map((x) => `<tr class="row" data-sp-sel="${esc(x.s.name)}" aria-selected="${x.s.name === state.selSp}" tabindex="0">
        <td><div class="who">${esc(x.s.name)}</div><div class="sub">${esc(titleOf(x.s))}</div></td>
        <td><div class="load">${Array.from({ length: Math.max(x.s.cap, x.n) }, (_, k) => `<i class="${k < x.n ? "on" : ""}"></i>`).join("")}</div><div class="sub">${x.n} of ${x.s.cap} events</div></td>
        <td style="text-align:right"><span class="tag ${tone[x.status][0]}">${tone[x.status][1]}</span>${!x.s.responded && x.n ? ` <span class="tag warn">No survey</span>` : ""}</td></tr>`).join("");
    const x = all.find((y) => y.s.name === state.selSp);
    let detail = `<div class="card-b muted">Click a speaker on the left to see their details.</div>`;
    if (x) {
      const s = x.s, grid = R().grid;
      const others = grid.clubs.map((club, c) => grid.at(c, x.p)).filter((pr) => pr.allowed && !x.booked.some((m) => m.pair === pr)).sort((a, b) => b.score - a.score).slice(0, 5);
      const facts = [["Free", s.open_months ? "Didn't say" : monthsText(s.months)], ["Club size wish", s.size_pref ? `A ${s.size_pref} club` : "No preference"], ["Hometown", s.hometown], ["Department", s.department], ["Survey answer", s.events_raw]].filter(([, v]) => v);
      detail = `<div class="card-b detail">
        <div><div class="lead">${esc(titleOf(s))}</div><h2>${esc(s.name)}</h2><div class="sub">${s.responded ? `Offered ${plural(s.events ?? s.cap, "event")}` : "Didn't fill in the survey: ask before booking"}</div></div>
        <div class="sec"><h3>Booked with</h3>${x.booked.length ? `<ul class="reasons">${x.booked.map((m) => `<li><span class="ic">✓</span><span><b>${esc(m.pair.club.name)}</b>${m.suggested_month ? ` · ${esc(m.suggested_month)}` : ""}<br><span class="sub">${esc(m.pair.club.region)}${m.pair.club.size ? ` · size ${esc(m.pair.club.size)}` : ""}</span></span></li>`).join("")}</ul>` : `<p class="muted">${x.status === "Left out" ? "Settings leave out people who didn't fill in the survey." : x.status === "No club fits" ? "No requesting club is free in their months that hasn't had them before." : "Not booked. Other speakers were a closer fit."}</p>`}</div>
        <div class="sec"><h3>Rank</h3><div style="display:flex;gap:12px;align-items:center;flex-wrap:wrap"><select id="sp-rank" data-name="${esc(s.name)}" aria-label="Rank">${RANKS.map(([v, l]) => `<option value="${v}" ${(s.rank || 0) === v ? "selected" : ""}>${l}</option>`).join("")}</select>
          <span class="small muted">${RANK_FROM[s.rank_source] || ""}${s.rank_source === "you" ? ` · <button class="link small" type="button" id="sp-rank-reset">Undo</button>` : ""}</span></div></div>
        <div class="sec"><h3>About them</h3><dl class="facts2">${facts.map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join("")}</dl></div>
        ${s.places ? `<div class="sec"><h3>Where they'd like to go</h3><p class="quote">${esc(s.places)}</p></div>` : ""}
        ${s.fun ? `<div class="sec"><h3>Fun facts for the club</h3><p class="quote">${esc(s.fun)}</p></div>` : ""}
        ${others.length ? `<div class="sec"><h3>Other clubs that could host them</h3><div class="options">${others.map((pr) => `<div class="option"><div><div class="nm">${esc(pr.club.name)}</div><div class="sub">free ${monthsText(pr.shared_months)}${pr.travel_fit > 0 ? " · they asked to visit" : ""}</div></div><button class="btn small" type="button" data-pin="${esc(pr.club.id)}" data-sp="${esc(s.name)}">Book for this club</button></div>`).join("")}</div></div>` : ""}
      </div>`;
    }
    return `<div class="review">
      <div class="card listcard"><div class="tools"><input class="search" id="q" type="search" placeholder="Find a speaker or club" value="${esc(state.q)}" aria-label="Find a speaker or club">${viewToggle()}</div>
        <div class="scroll"><table class="list"><thead><tr><th>Speaker</th><th>Events</th><th></th></tr></thead><tbody>${list}</tbody></table></div></div>
      <div class="card" id="detail">${detail}</div></div>`;
  }

  // ======================================================== step 4
  const PROBLEMS = {
    "All fitting speakers are fully booked": ["Speakers fit, but they're already fully booked", ["Book one of the speakers below anyway (the club they move from gets a new suggestion), or", "ask a speaker whether they could do one more event, or", "in Settings, allow more events for speakers who didn't fill in the survey."], "warn"],
    "Everyone free then has spoken here before": ["Everyone free in these months has already spoken here", ["Ask the club whether other months would work, or", "invite a new speaker who isn't on this year's list."], "bad"],
    "No speaker is free in their months": ["No speaker is free in the months these clubs picked", ["Ask the club whether other months would work, or ask a speaker about their availability."], "bad"],
  };
  const ISSUE_TYPES = [["all", "Everything"], ["error", "Must fix"], ["warning", "Worth a look"], ["info", "For your information"]];
  function issuesCard(data) {
    const issues = data.issues, counts = { all: issues.length };
    for (const i of issues) counts[i.severity] = (counts[i.severity] || 0) + 1;
    const shown = issues.filter((i) => state.issueView === "all" || i.severity === state.issueView);
    const tone = { error: "bad", warning: "warn", info: "plain" };
    return `<div class="card"><div class="card-h"><h2>Things we noticed in the workbook</h2>
        <div class="seg" role="group" aria-label="Show">${ISSUE_TYPES.filter(([k]) => counts[k]).map(([k, l]) => `<button type="button" data-issues="${k}" aria-pressed="${state.issueView === k}">${l} (${counts[k]})</button>`).join("")}</div></div>
      <div class="card-b">${shown.length ? `<table class="list issues"><tbody>${shown.map((i) => `<tr><td style="width:1%"><span class="tag ${tone[i.severity]}">${ISSUE_TYPES.find((t) => t[0] === i.severity)[1]}</span></td><td><b>${esc(i.subject)}</b><div class="sub">${esc(i.message)}</div></td></tr>`).join("")}</tbody></table>` : `<p class="muted">Nothing here. The workbook looks clean.</p>`}</div></div>`;
  }
  function stepFix() {
    const { plan, data, grid } = R();
    const groups = {};
    plan.unmatched.forEach((u) => (groups[u.reason] = groups[u.reason] || []).push(u));
    const blocks = Object.entries(groups).map(([k, list]) => {
      const [title, todo, tone] = PROBLEMS[k] || [k, [], "plain"];
      return `<div class="card"><div class="card-h"><h2>${title}</h2><span class="tag ${tone}">${plural(list.length, "club")}</span></div>
        <div class="card-b"><b>What to do</b><ol class="todo-steps">${todo.map((t) => `<li>${t}</li>`).join("")}</ol></div>
        ${list.map((u, i) => `<details class="problem" ${i === 0 ? "open" : ""}><summary><span><b>${esc(u.club.name)}</b> <span class="sub">${esc(u.club.region)}${u.club.months.length ? ` · free ${monthsText(u.club.months)}` : ""}</span></span>
            <span class="sub">${u.suggestions.length ? plural(u.suggestions.length, "speaker") + " to try" : "No speaker to try"}</span></summary>
          ${u.suggestions.length ? `<div class="options">${u.suggestions.map(([n, note]) => {
            const c = grid.clubs.indexOf(u.club), p = grid.speakers.findIndex((s) => s.name === n), ok = p >= 0 && grid.at(c, p).allowed;
            return `<div class="option"><div><div class="nm">${esc(n)}</div><div class="sub">${esc(note)}</div></div>${ok ? `<button class="btn small" type="button" data-pin="${esc(u.club.id)}" data-sp="${esc(n)}">Book this speaker</button>` : `<span class="tag plain">Not a full fit</span>`}</div>`;
          }).join("")}</div>` : ""}</details>`).join("")}</div>`;
    }).join("");
    const manual = plan.manual.length ? `<div class="card"><div class="card-h"><h2>Left for staff</h2><span class="tag plain">${plural(plan.manual.length, "club")}</span></div>
      <div class="card-b"><table class="list issues"><tbody>${plan.manual.map((c) => `<tr><td><b>${esc(c.name)}</b><div class="sub">${esc(c.region)}</div></td><td>${esc(c.staff_pick)}</td></tr>`).join("")}</tbody></table>
      <p class="small muted" style="margin-top:8px">These have something other than a listed speaker in the assignment column, so the matcher skips them.</p></div></div>` : "";
    const pinNotes = plan.pin_notes.length ? `<div class="banner err">${plan.pin_notes.map(esc).join(" ")}</div>` : "";
    const n = plan.unmatched.length;
    const body = n ? `${pinNotes}<div class="fixes">${blocks}${manual}${issuesCard(data)}</div>` : `${pinNotes}<div class="banner">Every club the matcher handles has a speaker. There's nothing to fix.</div>${manual}${issuesCard(data)}`;
    return frame("Step 4: Help the clubs that don't have a speaker yet", body,
      n ? `${plural(n, "club")} couldn't be matched. They're grouped by reason below, with what to do for each.` : "Every club has a suggested speaker. Below are a few things worth checking in the workbook.",
      ["review", "Back"], ["results", "Next: Final plan"]);
  }

  // ======================================================== step 5
  function prioSelect(k, label, lv) { return `<select data-level="${k}" aria-label="${esc(label)}">${LEVELS.map((l) => `<option ${lv[k] === l ? "selected" : ""}>${l}</option>`).join("")}</select>`; }
  const unansweredSelect = (id) => `<select id="${id}" class="wide-select">${UNANSWERED.map(([v, l]) => `<option value="${v}" ${state.opts.unanswered_cap === v ? "selected" : ""}>${esc(l)}</option>`).join("")}</select>`;
  const keepSelect = (id, v) => `<select id="${id}" class="wide-select">${KEEP_SHEET.map(([k, l]) => `<option value="${k}" ${v === k ? "selected" : ""}>${esc(l)}</option>`).join("")}</select>`;
  function tweakPanel() {
    const lv = state.opts.levels, preset = matchingPreset(lv);
    return `<div class="card tweak"><div class="card-h"><h2>Fine-tune</h2>${changedLevels().length ? `<button class="link small" type="button" id="t-reset">Back to standard</button>` : `<span class="tag good">Standard</span>`}</div>
      <div class="card-b tweak-b">
        <p class="small muted">Change anything here and the plan, numbers and charts update straight away.</p>
        <label class="colpick"><span>Plan</span><select id="t-plan">${PLAN_ORDER.map((k) => `<option value="${k}" ${state.opts.plan === k ? "selected" : ""}>${esc(UND.MODES[k].label)}</option>`).join("")}</select></label>
        <label class="colpick"><span>Quick setting</span><select id="t-preset"><option value="" ${preset ? "" : "selected"}>Custom</option>${Object.keys(PRESETS).map((n) => `<option ${preset === n ? "selected" : ""}>${n}</option>`).join("")}</select></label>
        <label class="colpick"><span>Speakers who skipped the survey</span>${unansweredSelect("t-unans")}</label>
        <label class="colpick"><span>Names already on the sheet</span>${keepSelect("t-keep", state.opts.keep_sheet)}</label>
        ${PRIORITIES.map(([title, items]) => `<details class="tgroup"><summary>${title}</summary>${items.map(([k, label, summary, explain]) => `<div class="prio">
          <div class="prio-h"><span><b>${esc(label)}</b><span class="sub">${esc(summary)}</span></span>${prioSelect(k, label, lv)}</div>
          <details class="what"><summary>What does this do?</summary><p>${esc(explain)}</p></details></div>`).join("")}</details>`).join("")}
        <div class="tweak-io"><button class="btn small" type="button" id="save-settings">Save my settings</button><button class="btn small" type="button" id="load-settings">Load saved settings</button></div>
      </div></div>`;
  }
  function stepResults() {
    const { plan } = R(), s = plan.summary, b = baseline().summary;
    const delta = (k, higher) => { const d = s[k] - b[k]; return d ? `<span class="d ${(d > 0) === higher ? "good" : "bad"}" title="Compared with standard settings">${d > 0 ? "+" : "−"}${Math.abs(d)}</span>` : ""; };
    const kpis = `<div class="kpis">
      <div class="card stat"><span>Clubs with a speaker</span><b>${s.clubs_matched}${delta("clubs_matched", true)} <small>of ${s.clubs_total}</small></b></div>
      <div class="card stat"><span>Speakers who skipped the survey</span><b>${s.ask_first}${delta("ask_first", false)}</b></div>
      <div class="card stat"><span>Sent where they asked to go</span><b>${s.travel_wishes}${delta("travel_wishes", true)}</b></div>
      <div class="card stat"><span>Speakers with an event</span><b>${s.speakers_used}${delta("speakers_used", true)}</b></div></div>`;
    const ms = plan.matches;
    const tabs = [["month", "Events by month"], ["map", "Map of events"], ["size", "Club sizes"], ["busy", "Busiest speakers"]];
    const chart = {
      month: () => bars(countsOf(ms.map((m) => m.suggested_month), MONTHS)),
      map: () => mapChart(ms),
      size: () => bars(countsOf(ms.map((m) => (m.pair.club.size ? `Size ${m.pair.club.size}` : "")), ["AA", "A", "B", "C", "D", "E", "F"].map((x) => `Size ${x}`))),
      busy: () => bars(countsOf(ms.map((m) => m.pair.speaker.name)).slice(0, 10)),
    }[state.resTab]();
    const body = `<div class="results">${tweakPanel()}
      <div class="res-main">${kpis}
        ${changedLevels().length || state.pins.length ? `<p class="small muted">The small green and red numbers compare with standard settings.</p>` : ""}
        <div class="card dlcard"><div class="card-b dlrow">
          <div><b>Download the final plan</b><div class="sub">One Excel file: matches, a column ready to paste into the Assignment Sheet, speakers' events, clubs that need attention, all plans compared and the settings used.</div></div>
          <div class="dlbtns"><button class="btn primary" type="button" id="dl-xlsx">Download Excel workbook</button><button class="btn small" type="button" id="dl-csv">Matches only (CSV)</button></div>
          <p class="small muted" id="dl-note" hidden>Saving files isn't available in this view. Open the page in your browser to download.</p></div></div>
        <div class="card"><div class="card-h"><h2>The ${esc(plan.label)} plan at a glance</h2>
          <div class="seg" role="group" aria-label="Chart">${tabs.map(([k, l]) => `<button type="button" data-restab="${k}" aria-pressed="${state.resTab === k}">${l}</button>`).join("")}</div></div>
          <div class="card-b chart-b">${chart}</div></div>
      </div></div>`;
    return frame("Step 5: Your final plan", body,
      "Adjust on the left, then download.",
      ["fix", "Back"], null);
  }

  // ======================================================== overlays
  function openModal(html) {
    const o = $("#overlay");
    o.innerHTML = html; o.hidden = false;
    o.onclick = (e) => { if (e.target === o) closeModal(); };
    $$("[data-close]", o).forEach((b) => b.onclick = closeModal);
    const f = $(".x", o); if (f) f.focus();
    return o;
  }
  function closeModal() { $("#overlay").hidden = true; $("#overlay").innerHTML = ""; }
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !$("#overlay").hidden) closeModal(); });

  // Settings in three short sections, one on screen at a time.
  const SET_TABS = [["clubs", "Clubs"], ["match", "Good matches"], ["speakers", "Speakers"]];
  function openSettings() {
    const pending = { levels: Object.assign({}, state.opts.levels), cap: state.opts.unanswered_cap, keep: state.opts.keep_sheet, tab: state.setTab || "clubs" };
    const group = (i) => { const [title, items] = PRIORITIES[i]; return `<div class="q"><b>${title}</b><div class="prios">${items.map(([k, label, summary, explain]) => `<div class="prio">
        <div class="prio-h"><span><b>${esc(label)}</b><span class="sub">${esc(summary)}</span></span>${prioSelect(k, label, pending.levels)}</div>
        <details class="what"><summary>What does this do?</summary><p>${esc(explain)}</p></details></div>`).join("")}</div></div>`; };
    const body = () => ({
      clubs: `<div class="q"><b>Quick setting</b><select id="m-preset" class="wide-select"><option value="">Custom</option>${Object.keys(PRESETS).map((n) => `<option ${matchingPreset(pending.levels) === n ? "selected" : ""}>${n}</option>`).join("")}</select>
        <span class="small muted">Sets everything at once. Standard suits most years.</span></div>
        <div class="q"><b>Names already on the sheet</b>${keepSelect("m-keep", pending.keep)}
        <span class="small muted">A listed speaker typed in the assignment column is kept and counts toward their events. Anything else, such as “Manual”, leaves that club for staff.</span></div>${group(0)}`,
      match: group(1),
      speakers: `<div class="q"><b>Speakers who skipped the survey</b><select id="m-unans" class="wide-select">${UNANSWERED.map(([v, l]) => `<option value="${v}" ${pending.cap === v ? "selected" : ""}>${esc(l)}</option>`).join("")}</select>
        <span class="small muted">Some people never fill in the form but still speak every year. They're only used when a club would otherwise go without, and they're marked “No survey”.</span></div>${group(2)}`,
    })[pending.tab];
    const m = openModal(`<div class="modal wide" role="dialog" aria-modal="true" aria-labelledby="set-t">
      <div class="modal-h"><h2 id="set-t">Settings</h2><button class="x" type="button" data-close aria-label="Close">×</button></div>
      <div class="modal-tabs seg" role="tablist">${SET_TABS.map(([k, l]) => `<button type="button" role="tab" data-settab="${k}" aria-pressed="${pending.tab === k}">${l}</button>`).join("")}</div>
      <div class="modal-b" id="set-body">${body()}</div>
      <div class="modal-f"><span style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn" type="button" id="reset">Back to standard</button><button class="btn" type="button" id="m-save">Save my settings</button><button class="btn" type="button" id="m-load">Load saved settings</button></span><button class="btn primary" type="button" id="apply">Apply</button></div>
    </div>`);
    const bind = () => {
      const pr = $("#m-preset", m); if (pr) pr.onchange = (e) => { if (e.target.value) { pending.levels = presetLevels(e.target.value); $("#set-body", m).innerHTML = body(); bind(); } };
      const un = $("#m-unans", m); if (un) un.onchange = (e) => { pending.cap = +e.target.value; };
      const kp = $("#m-keep", m); if (kp) kp.onchange = (e) => { pending.keep = e.target.value === "true"; };
      $$("select[data-level]", m).forEach((x) => x.onchange = () => { pending.levels[x.dataset.level] = x.value; const p = $("#m-preset", m); if (p) p.value = matchingPreset(pending.levels) || ""; });
    };
    $$("[data-settab]", m).forEach((b) => b.onclick = () => {
      pending.tab = state.setTab = b.dataset.settab;
      $$("[data-settab]", m).forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
      $("#set-body", m).innerHTML = body(); bind();
    });
    bind();
    $("#reset", m).onclick = () => { pending.levels = Object.assign({}, STANDARD); pending.cap = 1; pending.keep = true; $("#set-body", m).innerHTML = body(); bind(); };
    $("#m-save", m).onclick = () => saveSettings(pending.levels, pending.cap, pending.keep);
    $("#m-load", m).onclick = () => { closeModal(); $("#settings-input").click(); };
    $("#apply", m).onclick = () => { state.opts.levels = pending.levels; state.opts.unanswered_cap = pending.cap; state.opts.keep_sheet = pending.keep; closeModal(); rerun(); toast(ready() ? "Settings applied. Matches updated." : "Settings saved"); };
  }
  function saveSettings(levels, cap, keep) {
    const doc = { tool: "UND Celebrations Matcher", plan: state.opts.plan, preset: matchingPreset(levels) || "Custom", levels, unanswered_cap: cap, keep_sheet: keep, ranks: state.ranks };
    save("und_celebrations_settings.json", new Blob([JSON.stringify(doc, null, 2)], { type: "application/json" }));
  }
  async function loadSettings(file) {
    try {
      const doc = JSON.parse(await file.text());
      if (!doc || typeof doc.levels !== "object") throw new Error();
      state.opts.levels = Object.assign({}, STANDARD, Object.fromEntries(Object.entries(doc.levels).filter(([k, v]) => PRIORITY[k] && LEVELS.includes(v))));
      if (PLAN_ORDER.includes(doc.plan)) state.opts.plan = doc.plan;
      if ([0, 1, 2].includes(doc.unanswered_cap)) state.opts.unanswered_cap = doc.unanswered_cap;
      if (typeof doc.keep_sheet === "boolean") state.opts.keep_sheet = doc.keep_sheet;
      if (doc.ranks && typeof doc.ranks === "object") state.ranks = Object.fromEntries(Object.entries(doc.ranks).filter(([, v]) => [0, 1, 2, 3].includes(v)));
      rerun(); toast(`Loaded settings from ${file.name}`);
    } catch (e) { toast("That file isn't a settings file saved from this page."); }
  }
  $("#settings-input").addEventListener("change", (e) => { if (e.target.files[0]) loadSettings(e.target.files[0]); e.target.value = ""; });

  function openHelp() {
    openModal(`<div class="modal" role="dialog" aria-modal="true" aria-labelledby="help-t">
      <div class="modal-h"><h2 id="help-t">How this works</h2><button class="x" type="button" data-close aria-label="Close">×</button></div><div></div>
      <div class="modal-b">
        <div class="help-sec"><h3>Five steps</h3><ol>
          <li><b>Add workbook:</b> drag in this year's UND Celebrations workbook.</li>
          <li><b>Choose a plan:</b> see how each plan works out, side by side, and pick one.</li>
          <li><b>Review matches:</b> every club gets a suggested speaker and month. Click a club to see why, or choose someone else.</li>
          <li><b>Fix problems:</b> see which clubs have no speaker, and what to do about each.</li>
          <li><b>Final plan:</b> fine-tune, watch the numbers change, and download an Excel workbook.</li></ol></div>
        <div class="help-sec"><h3>The rules every match follows</h3><ul>
          <li>Only clubs marked “Yes” in the Requested column get a speaker.</li>
          <li>The speaker and the club share at least one free month. If either didn't give months, any month counts.</li>
          <li>A club never gets someone who has spoken there before, in any year on the sheet.</li>
          <li>Nobody is booked for more events than they offered.</li></ul></div>
        <div class="help-sec"><h3>How the Recommended plan chooses</h3><ol>
          <li>Give as many clubs as possible a speaker.</li>
          <li>Then use speakers who filled in the survey before anyone who didn't.</li>
          <li>Then follow your team's notes, send higher-ranked speakers to award winners and high FB Scores, honour speakers' travel and club size wishes, and pick the best overall fit, with events shared fairly.</li></ol>
          <p class="small muted">Each goal counts for more than everything below it.</p></div>
        <div class="help-sec"><h3>Common questions</h3><ul>
          <li><b>What does “No survey” mean?</b> That speaker didn't fill in this year's survey. Check with them before sending the assignment email.</li>
          <li><b>Can I change a match?</b> Yes. In Step 3, click the club and pick from “Other speakers who could do this.” Everything else adjusts.</li>
          <li><b>What counts as an award?</b> “OC” (Outstanding Club), “Lennon” or “Current Lennon” in the Assignment Notes, for example “2025 OC”.</li>
          <li><b>How is a speaker's rank set?</b> Add a “Rank” column to the Speaker Data or # of Events tab: 1 for top leaders, 2 for senior leaders, 3 for directors, 4 for others (or type Top, Senior, Director, Other). Without one, the rank comes from the title. You can also change anyone's rank in Step 3 under “By speaker”.</li>
          <li><b>What if some clubs are already assigned?</b> Anything typed in this year's assignment column is kept. A listed speaker stays booked and counts toward their events, and the matcher fills only the blank clubs. Anything else, such as “Manual”, leaves that club for staff. To re-match every club, change “Names already on the sheet” in Settings.</li>
          <li><b>How are notes read?</b> Speaker names in the Assignment Notes column (like “Assign Karen Putt”) count as your team's wish. Notes about a later year are skipped.</li>
          <li><b>Are my files uploaded anywhere?</b> No. Everything happens in this browser window.</li></ul></div>
      </div>
      <div class="modal-f"><span></span><button class="btn primary" type="button" data-close>Got it</button></div>
    </div>`);
  }
  $("#open-settings").onclick = openSettings;
  $("#open-help").onclick = openHelp;
  $("#go-home").onclick = () => go("home");

  // ======================================================== wiring
  function wire(s) {
    wireMap(s);
    $$("[data-go]", s).forEach((b) => b.onclick = () => go(b.dataset.go));
    $$("[data-view]", s).forEach((b) => b.onclick = () => { state.view = b.dataset.view; state.q = ""; render(); });
    $$("[data-planview]", s).forEach((b) => b.onclick = () => { state.planView = b.dataset.planview; render(); });
    $$("[data-issues]", s).forEach((b) => b.onclick = () => { state.issueView = b.dataset.issues; render(); });
    $$("[data-restab]", s).forEach((b) => b.onclick = () => { state.resTab = b.dataset.restab; render(); });
    $$("[data-pin]", s).forEach((b) => b.onclick = () => pin(b.dataset.pin, b.dataset.sp));
    $$("input[name=plan]", s).forEach((r) => r.onchange = () => { state.opts.plan = r.value; rerun(); toast(`${UND.MODES[r.value].label} plan chosen`); });
    const tp = $("#t-plan", s); if (tp) tp.onchange = () => { state.opts.plan = tp.value; rerun(); };
    const tr = $("#t-preset", s); if (tr) tr.onchange = () => { if (tr.value) { state.opts.levels = presetLevels(tr.value); rerun(); } };
    const tu = $("#t-unans", s); if (tu) tu.onchange = () => { state.opts.unanswered_cap = +tu.value; rerun(); };
    const tk = $("#t-keep", s); if (tk) tk.onchange = () => { state.opts.keep_sheet = tk.value === "true"; rerun(); };
    const rk = $("#sp-rank", s); if (rk) rk.onchange = () => { state.ranks = Object.assign({}, state.ranks, { [rk.dataset.name]: +rk.value }); rerun(); toast(`${rk.dataset.name} is now ranked ${RANKS.find(([v]) => v === +rk.value)[1]}`); };
    const rr = $("#sp-rank-reset", s); if (rr) rr.onclick = () => { const r2 = Object.assign({}, state.ranks); delete r2[state.selSp]; state.ranks = r2; rerun(); };
    if (state.step === "results") {
      $$("select[data-level]", s).forEach((x) => x.onchange = () => { state.opts.levels = Object.assign({}, state.opts.levels, { [x.dataset.level]: x.value }); const open = $$("details.tgroup", s).map((d) => d.open); rerun(); $$("details.tgroup").forEach((d, i) => { d.open = open[i]; }); });
      const rs = $("#t-reset", s); if (rs) rs.onclick = () => { state.opts.levels = Object.assign({}, STANDARD); rerun(); toast("Back to standard settings"); };
      $("#save-settings", s).onclick = () => saveSettings(state.opts.levels, state.opts.unanswered_cap, state.opts.keep_sheet);
      $("#load-settings", s).onclick = () => $("#settings-input").click();
      checkDownloads();
    }
    const keep = $("#keep", s);
    if (keep) keep.onchange = () => { if (keep.checked) pin(keep.dataset.club, keep.dataset.sp); else { unpin(keep.dataset.club); toast("The matcher may change this pairing again"); } };
    $$("tr[data-sel]", s).forEach((tr) => {
      const pick = () => { state.sel = tr.dataset.sel; refreshDetail(clubDetail); };
      tr.onclick = pick; tr.onkeydown = (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(); } };
    });
    $$("tr[data-sp-sel]", s).forEach((tr) => {
      const pick = () => { state.selSp = tr.dataset.spSel; render(); };
      tr.onclick = pick; tr.onkeydown = (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(); } };
    });
    const q = $("#q", s);
    if (q) q.oninput = (e) => { state.q = e.target.value; const pos = e.target.selectionStart; render(); const nq = $("#q"); nq.focus(); nq.setSelectionRange(pos, pos); };
    const drop = $("#drop", s);
    if (drop) {
      ["dragenter", "dragover"].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add("over"); }));
      ["dragleave", "drop"].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove("over"); }));
      drop.addEventListener("drop", (e) => takeFiles([...e.dataTransfer.files]));
      $("#choose", s).onclick = () => $("#file-input").click();
    }
    const demo = $("#demo", s);
    if (demo) demo.onclick = () => { state.sheets = SAMPLE; state.usingSample = true; state.uploadMsg = null; state.pins = []; state.step = "plan"; rerun(); toast("Demo: the 2027 sheet is loaded"); };
    const us = $("#use-sample", s);
    if (us) us.onclick = () => { state.sheets = SAMPLE; state.usingSample = true; state.uploadMsg = null; state.pins = []; rerun(); toast("Sample sheet loaded"); };
    const cf = $("#clear-files", s);
    if (cf) cf.onclick = () => { state.sheets = null; state.fileNames = []; state.usingSample = false; state.pins = []; state.uploadMsg = null; rerun(); };
    const x = $("#dl-xlsx", s); if (x) x.onclick = downloadXlsx;
    const c = $("#dl-csv", s); if (c) c.onclick = () => save(`und_celebrations_matches_${stamp()}.csv`, toCSV(matchRows()));
  }
  function refreshDetail(fn) {
    $$("tr[data-sel]").forEach((tr) => tr.setAttribute("aria-selected", String(tr.dataset.sel === state.sel)));
    const d = $("#detail");
    d.innerHTML = fn(); wire(d);
    if (window.matchMedia("(max-width: 900px)").matches) d.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  // ======================================================== reading the workbook
  async function readWorkbook(file) {
    if (typeof ExcelJS === "undefined") throw new Error("Excel support didn't load. Check your internet connection and try again.");
    if (/\.xls$/i.test(file.name)) throw new Error(`${file.name} is an old-style Excel file. Open it and save it as .xlsx first.`);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(await file.arrayBuffer());
    const out = {};
    wb.worksheets.forEach((ws) => {
      const rows = [];
      ws.eachRow({ includeEmpty: false }, (row) => {
        const vals = [];
        for (let i = 1; i <= ws.columnCount; i++) {
          const cell = row.getCell(i);
          let v = cell.value instanceof Date ? cell.value.toISOString().slice(0, 10) : cell.text;
          vals.push(v == null ? "" : String(v));
        }
        if (vals.some((v) => v.trim())) rows.push(vals);
      });
      if (rows.length) out[ws.name] = rows;
    });
    return out;
  }
  async function takeFiles(list) {
    const merged = {}, failed = [];
    for (const f of list) {
      try { Object.assign(merged, await readWorkbook(f)); state.fileNames.push(f.name); } catch (e) { failed.push(e.message); }
    }
    if (!Object.keys(merged).length) { state.uploadMsg = failed.join(" ") || "That file had no sheets we could read."; render(); return; }
    state.sheets = state.usingSample || !state.sheets ? merged : Object.assign({}, state.sheets, merged);
    state.usingSample = false; state.pins = []; state.uploadMsg = failed.length ? failed.join(" ") : null;
    rerun();
    toast(ready() ? "Workbook read. Matching done." : "Workbook added. See the list on the right.");
  }
  $("#file-input").addEventListener("change", (e) => { takeFiles([...e.target.files]); e.target.value = ""; });

  // ======================================================== tables for saving
  function matchRows() {
    const r = R();
    return r.plan.matches.map((m) => {
      const { pair } = m, c = r.grid.clubs.indexOf(pair.club);
      const alts = r.grid.forClub(c).filter((p) => p.allowed && p.speaker !== pair.speaker).sort((a, b) => b.score - a.score).slice(0, 3);
      const row = {
        "Club": pair.club.name, "Region": pair.club.region, "Size": pair.club.size, "FB Score": pair.club.fb ?? "", "Award": pair.club.award,
        "Speaker": pair.speaker.name, "Title": pair.speaker.title, "Speaker rank": UND.RANK_LABEL[pair.speaker.rank] || "Other", "Suggested month": m.suggested_month || "", "Months that work": pair.shared_months.length === 12 ? "Any" : pair.shared_months.join(", "),
        "Skipped survey": pair.speaker.responded ? "" : "Yes", "Team note": pair.noted ? "Followed" : pair.club.notes ? "Not used" : "",
        "Why": UND.reasons(pair).map((x) => x[1]).join(". "), "Source": m.pinned ? "You" : m.from_sheet ? "On the sheet" : "Matcher",
        "Speaker's events": `${m.speaker_events} of ${pair.speaker.cap}`, "Combine with": pair.club.combine, "Match score": Number(pair.score.toFixed(1)),
      };
      alts.forEach((a, i) => { row[`Backup ${i + 1}`] = `${a.speaker.name}${hasRoom(a.speaker) ? "" : " (booked)"}`; });
      for (let i = alts.length; i < 3; i++) row[`Backup ${i + 1}`] = "";
      return row;
    });
  }
  // One row per club in the Assignment Sheet's own order, ready to paste into the assignment column.
  function pasteRows() {
    const r = R(), sheet = state.sheets[r.data.sheets.clubs], h = sheet[0];
    const ci = Math.max(0, h.findIndex((x) => /^club( name)?$/i.test(String(x).trim())));
    const by = new Map(r.plan.matches.map((m) => [m.pair.club.name, m]));
    const left = new Map(r.plan.manual.map((c) => [c.name, c.staff_pick]));
    return sheet.slice(1).filter((row) => String(row[ci] || "").trim()).map((row) => {
      const name = String(row[ci]).trim().replace(/\s+/g, " "), m = by.get(name);
      return { "Club": row[ci], [`${r.data.year} Speaker Assignment`]: m ? m.pair.speaker.name : left.get(name) || "", "Suggested month": m ? m.suggested_month : "", "Skipped survey": m && !m.pair.speaker.responded ? "Yes" : "", "Source": m ? (m.pinned ? "You" : m.from_sheet ? "On the sheet" : "Matcher") : left.has(name) ? "Left for staff" : "" };
    });
  }
  function speakerSheetRows() {
    return speakerRows().sort((a, b) => (a.s.name < b.s.name ? -1 : 1)).map((x) => {
      const row = { "Speaker": x.s.name, "Title": x.s.title, "Rank": UND.RANK_LABEL[x.s.rank] || "Other", "Filled in survey": x.s.responded ? "Yes" : "No", "# of Events offered": x.s.responded ? x.s.events ?? "" : "", "Events booked": x.n };
      for (let i = 0; i < 4; i++) { const m = x.booked[i]; row[`Event ${i + 1}`] = m ? `${m.pair.club.name}${m.suggested_month ? ` (${m.suggested_month})` : ""}` : ""; }
      row["Free months"] = x.s.open_months ? "Not given" : x.s.months.join(", "); row["Travel wishes"] = x.s.places;
      return row;
    });
  }
  function unmatchedRows() {
    return R().plan.unmatched.map((u) => {
      const row = { "Club": u.club.name, "Region": u.club.region, "Problem": (PROBLEMS[u.reason] || [u.reason])[0], "What to do": ((PROBLEMS[u.reason] || [, []])[1]).join(" ") };
      for (let i = 0; i < 3; i++) { const s = u.suggestions[i]; row[`Try ${i + 1}`] = s ? `${s[0]} (${s[1]})` : ""; }
      return row;
    });
  }
  function comparisonRows() {
    const plans = allPlans(), lead = leaders(plans);
    return MEASURES.map(([k, label]) => Object.assign({ "": label }, Object.fromEntries(plans.map((p) => [p.label + (p.key === state.opts.plan ? " (this plan)" : ""), `${lead[k].has(p.key) ? "★ " : ""}${p.summary[k]}`]))));
  }

  // ======================================================== downloads
  let downloads;
  async function getDownloads() {
    if (downloads === undefined) { try { downloads = window.claude && window.claude.use ? await window.claude.use("downloads") : null; } catch (e) { downloads = null; } }
    return downloads;
  }
  async function checkDownloads() {
    await getDownloads();
    const ok = !!downloads || typeof window.claude === "undefined";
    const x = $("#dl-xlsx"), c = $("#dl-csv"), n = $("#dl-note");
    if (x) x.disabled = !ok || typeof ExcelJS === "undefined";
    if (c) c.disabled = !ok;
    if (n) n.hidden = ok;
  }
  const stamp = () => new Date().toISOString().slice(0, 10);
  async function save(filename, data) {
    await getDownloads();
    if (!downloads) {
      const blob = data instanceof Blob ? data : new Blob([data], { type: "text/csv" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob); a.download = filename; document.body.appendChild(a); a.click();
      setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
      toast("Saved " + filename); return;
    }
    try { await downloads.save({ filename, data }); toast("Saved " + filename); }
    catch (e) { if (e && e.code === "declined") return; toast(e && e.code === "rate_limited" ? "A save is already waiting for you to confirm" : "Saving isn't available here"); }
  }
  const csvCell = (v) => { const s = v === null || v === undefined ? "" : String(v); return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  function toCSV(rows) {
    if (!rows.length) return "";
    const cols = Object.keys(rows[0]);
    return "﻿" + [cols.map(csvCell).join(",")].concat(rows.map((r) => cols.map((c) => csvCell(r[c])).join(","))).join("\r\n");
  }
  async function downloadXlsx() {
    const { plan, data } = R(), s = plan.summary;
    const wb = new ExcelJS.Workbook();
    const navy = "FF0C2340", band = "FFF4F5F8", gold = "FF8F6C00";
    const sum = wb.addWorksheet("Summary");
    sum.getColumn(1).width = 40; sum.getColumn(2).width = 64;
    sum.getCell("A1").value = `UND Celebrations ${data.year} speaker matches`;
    sum.getCell("A1").font = { bold: true, size: 16, color: { argb: navy } };
    sum.getCell("A2").value = `Saved ${stamp()} · ${plan.label} plan`;
    let r = 4;
    const block = (title, pairs) => {
      sum.getCell(r, 1).value = title; sum.getCell(r, 1).font = { bold: true, size: 12, color: { argb: gold } }; r++;
      for (const [k, v] of pairs) { sum.getCell(r, 1).value = k; sum.getCell(r, 1).font = { bold: true }; sum.getCell(r, 2).value = v; sum.getCell(r, 2).alignment = { wrapText: true }; r++; }
      r++;
    };
    block("Results", MEASURES.map(([k, label]) => [label, s[k]]).concat([["Already on the sheet", s.from_sheet], ["Left for staff", s.manual], ["Clubs that need attention", s.clubs_unmatched], ["Repeat speakers", s.repeats]]));
    block("Settings", [["Plan", `${plan.label}: ${plan.description}`], ["Quick setting", matchingPreset(state.opts.levels) || "Custom"],
      ["Speakers who didn't fill in the survey", UNANSWERED.find(([v]) => v === state.opts.unanswered_cap)[1]],
      ["Names already on the sheet", KEEP_SHEET.find(([v]) => v === state.opts.keep_sheet)[1]],
      ["Ranks you changed", Object.entries(state.ranks).map(([n, v]) => `${n}: ${RANKS.find(([k]) => k === v)[1]}`).join("; ") || "None"],
      ...Object.entries(PRIORITY).map(([k, p]) => [p[1], state.opts.levels[k]]),
      ["Speakers chosen by you", state.pins.map(([c, p]) => `${c} → ${p}`).join("; ") || "None"]]);
    const sheets = [["Matches", matchRows()], ["For the Assignment Sheet", pasteRows()], ["Speakers", speakerSheetRows()], ["Needs attention", unmatchedRows()], ["Plan comparison", comparisonRows()],
      ["Data check", data.issues.map((i) => ({ "Type": { error: "Must fix", warning: "Worth a look", info: "For your information" }[i.severity], "About": i.subject, "Note": i.message }))]];
    const wide = new Set(["Why", "What to do", "Note", "Months that work", "Free months", "Travel wishes", "Try 1", "Try 2", "Try 3"]);
    for (const [name, rows] of sheets) {
      const ws = wb.addWorksheet(name, { views: [{ state: "frozen", xSplit: 1, ySplit: 1 }] });
      if (!rows.length) { ws.getCell("A1").value = "Nothing to show."; continue; }
      const cols = Object.keys(rows[0]);
      ws.columns = cols.map((c) => ({ header: c, key: c, width: Math.min(wide.has(c) ? 60 : 30, Math.max(9, Math.max(c.length, ...rows.map((x) => String(x[c] ?? "").length)) + 2)) }));
      rows.forEach((x) => ws.addRow(x));
      ws.getRow(1).height = 30;
      ws.getRow(1).eachCell((cell) => { cell.font = { bold: true, color: { argb: "FFFFFFFF" } }; cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: navy } }; cell.alignment = { vertical: "middle", wrapText: true }; });
      ws.eachRow((row, i) => {
        if (i === 1) return;
        row.eachCell({ includeEmpty: true }, (cell, ci) => {
          cell.alignment = { vertical: "top", wrapText: wide.has(cols[ci - 1]) };
          cell.border = { bottom: { style: "thin", color: { argb: "FFDDE2EA" } } };
          if (i % 2 === 0) cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: band } };
        });
      });
      ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: cols.length } };
    }
    const buf = await wb.xlsx.writeBuffer();
    save(`und_celebrations_matches_${data.year}_${stamp()}.xlsx`, new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  }

  render();
})();
