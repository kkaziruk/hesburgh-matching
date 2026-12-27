[![Hesburgh Lecture Matching: matches professors with alumni clubs](docs/header.png)](https://kkaziruk.github.io/hesburgh-matching/)

# Hesburgh Lecture Matching

**[Open the matcher](https://kkaziruk.github.io/hesburgh-matching/)** in a browser. Files are read on your own computer and never uploaded.

This is the tool I built to match Notre Dame professors with the alumni clubs that want them to speak. Clubs rank the lectures they want, professors say when and how often they can travel, and it finds the set of matches that scores highest overall.

![The result for an invented season: every club with its speaker, talk and month](ui/preview.png)

Built by Kaza-Zack Kazirukanyo for the Notre Dame Alumni Association, whose staff have tested it. It started as a Data Structures project, which is kept in [`legacy/`](legacy).

## The problem

Give each club at most one professor, and each professor no more events than they offered. A pairing is allowed only if the two share a free month and the professor offers a lecture or theme the club asked for. Among all the assignments that satisfy this, find the one with the highest total value:

$$
\max_{x}\ \sum_{c,p,k} \left(v_{cp} - s_{pk}\right) x_{cpk}
$$

$$
\sum_{p,k} x_{cpk} \le 1 \quad \forall c
\qquad
\sum_{c} x_{cpk} \le 1 \quad \forall p,\ k \le m_p
\qquad
x_{cpk} \in \lbrace 0,1 \rbrace
$$

- $v_{cp}$ is the value of sending professor $p$ to club $c$: how highly the club ranked the lecture, how well the topics fit, the professor's travel wishes, and a penalty if the club has already hosted them.
- $m_p$ is the number of events professor $p$ offered. Each one is a separate seat $k$.
- $s_{pk}$ is the cost of a seat. It rises with $k$, so a third event has to earn more than a first.

### Why taking the best match first fails

| Value | Professor X | Professor Y |
|---|---|---|
| Club A | 9 | 8 |
| Club B | 7 | not possible |

Taking the strongest pair first sends X to A for 9 and leaves B with nobody. Sending Y to A and X to B is worth 15 and serves both. In a full season these conflicts chain through dozens of clubs, so no pair can be judged on its own.

## How it is solved

**Exact solver.** The [solver](engine/solver.py) is a Hungarian algorithm written in plain Python. For the values it is given, no other assignment scores higher. The tests compare it with brute force.

**Several objectives.** Serving the most clubs, honoring first choices and spreading the work across faculty pull against each other. The engine solves the problem once for each goal and shows what every plan gives up.

**Data repair.** Survey exports arrive with misspelled names, renamed columns and two kinds of apostrophe. The loader matches names forgivingly and reports every repair.

**Two implementations.** The engine also exists in JavaScript, so staff can use it with nothing to install. A [parity check](web/parity_check.js) runs both and fails if any plan, score or reason differs.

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

1. **Add the three spreadsheets:** the club requests (`club_info`), the faculty
   responses (`prof_info`) and the lecture list (`lecture_info`). Excel (.xlsx) or CSV
   both work, one at a time or all together, in any order. If a column has been renamed
   and can't be found, the page asks you to pick it from a list. **Try it with a made-up
   season** shows the rest without any files.
2. **Work in the list.** Every club is on one page with its speaker, talk and month. Sort
   it by any column, search it, or show only the clubs with no speaker. Choosing a state
   on the map or a month on the chart filters it too.
3. **Change what you like, where it stands.** Choose a speaker's name to put any professor
   in their place, or a month to move the talk. Every other club is matched again around
   that choice. The rows that changed are marked with what they were before, and Undo takes
   you back one step at a time. Your choices stay in every plan.
4. **Download the Excel file** from the top of the page. It holds the matches, the clubs
   that need attention, each speaker's load, a comparison of every plan, a data check and
   the settings used.

Choose a club's name to see why it got its speaker, what it asked for and when it can host.
**Professors** shows who is going where and who has room for more. **Plans** compares the
five ways to match the season. **Options and help** holds the 11 priorities, notes on the
spreadsheets, speakers already filled in on your sheet, the column picker, and saving the
options for next year. The page opens in white and can be switched to navy.

A speaker chosen for a club that sent no request form has no agreed talk yet, so the file
says "Ask the club" for it, and for the month until one is chosen.

The page is `web/index.html`; `make page` also copies it to `docs/index.html`, which GitHub Pages serves (Settings → Pages → Deploy from branch → main, /docs). Files are read inside the browser and never uploaded,
and the only season in the page is the invented one from `examples/`. The JavaScript in `web/engine.js` is a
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
