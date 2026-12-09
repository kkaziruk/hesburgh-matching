# UND Celebrations Speaker Matcher

Live page: https://claude.ai/artifact/YYxq4968ZAha7ZD5TGoJnp (private to Zack until shared).
Separate from the Hesburgh tool, with the same look and five steps (Zack, 2026-12-08).

- `und_engine.js`: loading the workbook (Assignment Sheet, Speaker Data, # of Events), scoring, plans, solver. Works in Node and the browser.
- Places and travel wishes come from the Hesburgh engine, `web/engine.js` (`Engine.travelFit`, `Engine.clubLocation`), inlined at build time.
- `app.js` + `page_template.html`: the page. `build_page.py` joins them with a 2027 sample (contact columns, emails and phones removed) into `und_matcher.html`, which is what gets published.
- `xlsx_to_json.py`: reads a workbook the way the page does, for tests and the sample.

Rebuild: `python3 -I build_page.py` (private page with the 2027 demo, needs the workbook) or `python3 -I und/build_page.py --no-sample docs/und/index.html` (public page, no data).
Public page: https://kkaziruk.github.io/hesburgh-matching/und/

Rules: only Requested = Yes clubs; at least one shared month (unknown months count as open); never a past speaker of that club (all years on the sheet); nobody over their offered events. Speakers who didn't fill in the survey get 0, 1 (default) or 2 events and are marked "Ask first".
Plans: Recommended (most clubs, then fewest "ask first", then best fit), Most active clubs first, Speakers' wishes, Share the load.

2026 back-test (tool vs the team's real 2026 sheet): tool serves all 119 requesting clubs with 0 repeats and nobody over their offered events; the team's sheet had 1 repeat ([name removed], Northeastern NY, also 2018) and 6 speakers booked past what they offered. The tool agrees with the team on 15 clubs.
[name removed] (2026-12-09): FB Score = points from the club's annual report (tasks, activities, events, plus award points); higher scores get "higher ranked" speakers. "2025 OC" = Outstanding Club that year; OC, Lennon and Current Lennon winners typically get higher-ranked speakers. The engine reads awards from Assignment Notes and ranks speakers from their titles (rankOf in und_engine.js), with the "Award-winning clubs first" and "Higher-ranked speakers for top clubs" settings. On the 2027 sheet all 7 award winners get a senior speaker.
