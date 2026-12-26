![Hesburgh matching decides which professor speaks at which alumni club](docs/header.png)

# Hesburgh Lecture matching

Every year Notre Dame's Alumni Association sends faculty to speak at alumni clubs. Clubs rank the lectures they want and say which months they are free. Professors say what they will speak on, when, how often and where they would like to go. This program turns three messy spreadsheets into several complete schedules, side by side, and explains every match.

**[Open the matcher](https://kkaziruk.github.io/hesburgh-matching/)** in a browser. Files are read on your own computer and never uploaded.

![Four views of the staff app](ui/preview.png)

Built by Zack Kazirukanyo for the Notre Dame Alumni Association, whose staff have tested it. It started as a Data Structures project, which is kept in [`legacy/`](legacy). Claude wrote much of the current engine and pages under Zack's direction.

## What makes it hard

**The obvious method is not the best one.** The first version was greedy: take the strongest match, remove both sides, repeat. An early choice can block two better ones later. The current [solver](engine/solver.py) is an exact Hungarian algorithm in plain Python. It gives each professor one seat per event they offered, so a second or third event can cost more than the first. The tests compare it with brute force.

**"Best" is a choice.** Serving the most clubs, honoring first choices and spreading the work across faculty pull against each other. Rather than hide that in one score, the engine builds a plan for each goal and shows what each one gives up.

**Real spreadsheets are broken.** Names are misspelled, columns are renamed, and apostrophes come in two shapes. The loader repairs what it can and reports every repair.

**Two engines, one answer.** Staff needed a page with nothing to install, so the engine also exists in JavaScript. A [parity check](web/parity_check.js) runs both and fails if any plan, score or reason differs.

## Results on the 2026 season

| Of 52 clubs | First version, greedy | Recommended plan |
|---|---|---|
| Given a speaker | 40 | 40 |
| Got their first-choice lecture | 23 | **31** |
| Got a lecture they asked for | 38 | **40** |
| Sent a speaker they had already hosted | 1 | **0** |
| Matches that suit the professor's travel wishes | **9** | 7 |

The other 12 clubs sent in no request. Details are in [`engine/RESULTS.md`](engine/RESULTS.md).

## Try it

```
pip install pandas
make demo      # builds every plan for an invented season
make test      # 29 checks
make parity    # Python and JavaScript must agree
```

The season in [`examples/`](examples) is made up. The real files hold personal details and are not in this repository.

## For staff: the Hesburgh Lecture Matcher

Open the matcher page in a web browser. Nothing needs installing.

The first page explains what the tool does and shows the plans side by side (each
column is a complete plan, with a gold ★ on the best result in each row). Press
**Start matching** to go through five steps:

1. **Add files.** Drag in the three spreadsheets: the club requests (`club_info`),
   the faculty responses (`prof_info`) and the lecture list (`lecture_info`).
   Excel (.xlsx) or CSV both work, in any order. If a column has been renamed and
   can't be found, the page asks you to pick it from a list.
2. **Choose a plan.** Compare every plan as cards or charts. Recommended is picked
   for you, and "Why Recommended?" lists what it gains over the others.
3. **Review matches.** Every club gets a suggested speaker and month. Click a club to
   see why that speaker was picked. If you'd rather send someone else, press
   **Choose instead** and the rest of the plan adjusts.
4. **Fix problems.** Clubs without a speaker are grouped by reason, with what to do
   and which speakers to try. A list of spreadsheet issues can be filtered by
   Must fix, Worth a look and For your information.
5. **Final plan.** Fine-tune the plan, quick setting and each of the 11 priorities
   and watch the numbers and charts (talks by month, choice, region, busiest
   professors) update. Save or load your settings, then download one Excel
   workbook with the matches, the clubs that need attention, each speaker's load,
   a comparison of every plan, a data check and the settings used.

**Settings** (top right) holds the same priorities, each with a "What does this
do?" note, plus the spreadsheet column picker.

The page is `web/index.html`; `make page` also copies it to `docs/index.html`, which GitHub Pages serves (Settings → Pages → Deploy from branch → main, /docs). Files are read inside the browser and never uploaded,
and the page contains no club or faculty data. The JavaScript in `web/engine.js` is a
line-by-line copy of the Python engine below; `node web/parity_check.js` confirms
both give identical plans.

## Run it on real files

```
make match                       # or: python3 -m engine
```

This reads `club_info.csv`, `prof_info.csv`, `lecture_info.csv` and (if present)
`weights.json` from this folder. Results are written to `OUTPUTS/`:

| file | what's in it |
|---|---|
| `plan_comparison.csv` | one row per plan: clubs served, first choices, repeat speakers, ... |
| `<plan>_matches.csv` | who goes where, the suggested month, and a one-line reason |
| `<plan>_unmatched.csv` | clubs with no speaker, why not, and three professors to try |
| `data_issues.csv` | everything odd in the inputs (typos fixed, blank fields, missing forms) |

Staff who would rather not touch a terminal use the matcher page (`web/index.html`, above).

## The plans

| plan | best when you want... |
|---|---|
| **Recommended** (default) | the most clubs served, then each club's favourite lecture, no repeat speakers and faculty spread out |
| **Best fit** | the strongest overall content match, favouring large and engaged clubs |
| **Most clubs served** | as many clubs as possible with a speaker, every club counting equally |
| **Balanced** | more faculty involved, no repeat speakers, professors sent where they asked to go |
| **Clubs' top choices** | as many clubs as possible getting the exact lecture they ranked first |

Every plan follows the same hard rules. Each club gets at most one speaker. No
professor goes past their `# of Events`. Every pair shares at least one month
and at least one requested theme or lecture.

## Spreadsheet columns

The engine finds columns **by name, not by position**. You can add new columns,
reorder them or delete ones it doesn't use, and nothing breaks. Small changes to
a name are also handled automatically: capitals, spaces, punctuation, a typo,
or a known alternative such as "Club Name" for "Club Check".

### Must exist, and keep these names

If one of these is missing, that file can't be used. The problem shows up as an
error in `data_issues.csv` and in the app. Renaming one is still safe if you
then point to the new name under **Settings → Columns** in the app (or in a
`columns.json`, see below).

| file | column | what it holds |
|---|---|---|
| club_info.csv | `ID Number` | unique club ID |
| club_info.csv | `Club Check` | club name |
| club_info.csv | `Availability` | months the club can host, e.g. `January,February,March` |
| club_info.csv | `Theme 1` … `Theme 5` | ranked requests, `Theme \| Lecture title- months` |
| prof_info.csv | `Recipient Full Name` | professor's name, spelled as in the lecture catalog |
| prof_info.csv | `Availability` | months free, or `All of the above` |
| lecture_info.csv | `Faculty` | professor who gives the lecture |
| lecture_info.csv | `Theme` | the lecture's theme |
| lecture_info.csv | `Topic` | the lecture title, spelled exactly as clubs request it |

### Used if present

If one of these is missing, matching still runs without that information, and
a note appears in the data issues.

| file | column | used for |
|---|---|---|
| club_info.csv | `Size` (AA … F), `HLS Score` | club priority |
| club_info.csv | `Region`, `Format` | travel wishes and format bonus |
| club_info.csv | `Invited 2026` | which clubs are in the program; the newest year's column is used |
| club_info.csv | `2025 Speaker`, `2024 Speaker`, … | avoiding repeat speakers; any year is picked up |
| club_info.csv | `2026 Assignment` | comparing plans with staff's own picks |
| prof_info.csv | `# of Events` | each professor's event limit (blank = 1) |
| prof_info.csv | `Title`, `Format(s)` | title boost and format bonus |
| prof_info.csv | `Participate in the Hesburgh Lecture program in 2026?` | skips anyone who answered No |
| prof_info.csv | `Particular clubs or areas of the country you are interested in traveling?` | travel wishes |
| lecture_info.csv | `Availability` | months the lecture is offered (blank = all year) |

**Adding columns:** `Theme 6`, `Theme 7`, … automatically become extra ranked
requests. A new `2026 Speaker` column is automatically treated as a past
speaker.

**Telling the code where things are:** when a column was renamed to something
the engine can't recognise, map it yourself, either in the app or in a JSON
file passed with `python3 -m engine --columns columns.json`:

```json
{ "club": { "size": "Club Tier", "themes": ["Pick 1", "Pick 2", "Pick 3"] },
  "prof": { "max_events": "How many talks?" } }
```

The field names to use are listed in `engine/columns.py`.

## Tuning

Every dial is a multiplier: 1 is the default, 0 switches a factor off and 2
doubles it. In the app each dial is a slider with a "?" that explains it.
Without the app, put them in `weights.json`:

```json
{ "lecture_match": 1, "theme_match": 1, "choice_rank": 1,
  "month_overlap": 1, "format_match": 1,
  "size": 1, "engagement": 1, "title": 1,
  "repeat_penalty": 1, "spread": 1, "travel_bonus": 1, "staff_pick": 0 }
```

| group | dials |
|---|---|
| What the club asked for | requested lecture, shared theme, respect club's ranking |
| Logistics | calendar flexibility, talk format |
| Which clubs come first | club size, club engagement, senior speakers for top clubs |
| Fairness | avoid repeat speakers, spread events across faculty, honour travel wishes, agree with staff's picks (off by default) |

No dial can break the hard rules. The old names (`size_weight`, `eng_weight`,
`title_weight`) still work.

## Folder map

| | |
|---|---|
| `engine/` | the matching engine ([how it works](engine/README.md), [API for other code](engine/API.md)) |
| `ui/` | the staff web app |
| `examples/` | an invented season, and the script that makes it |
| `web/`, `docs/` | the matcher page, and the copy GitHub Pages serves |
| `und/` | a second matcher, for UND Celebration speakers |
| `legacy/` | the original scripts, kept for reference |
