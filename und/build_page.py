"""Builds the UND Celebrations Matcher page.

page_template.html + engine.js (the Hesburgh engine, used for places and travel wishes)
+ und_engine.js + app.js + a sample workbook with contact columns removed.
Run: python3 -I build_page.py                 -> und_matcher.html (with the 2027 sample)
     python3 -I build_page.py --no-sample     -> index.html (no data, for a public copy)
Places and travel wishes come from the Hesburgh engine (web/engine.js), read at build time.
"""
import json, os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from xlsx_to_json import read  # noqa: E402  (needs openpyxl, only for the sample build)

SAMPLE = os.path.join(HERE, "..", "source", "UNDC 2027 Speaker Assignments.xlsx")
# Shared files from the Hesburgh tool: web/ next to und/ in the repository, or matching_app/web/ in the project folder.
SHARED = next((d for d in (os.path.join(HERE, "..", "web"), os.path.join(HERE, "..", "..", "matching_app", "web")) if os.path.exists(os.path.join(d, "us_states.json"))), HERE)
STATES = os.path.join(SHARED, "us_states.json")


def build(out, with_sample=True):
    part = lambda name: open(os.path.join(HERE, name), encoding="utf-8").read()
    sample = json.dumps(read(SAMPLE, contacts=False), ensure_ascii=False).replace("</", "<\\/") if with_sample else "null"
    page = part("page_template.html")
    for key, value in [("/*GEO*/", open(os.path.join(SHARED, "engine.js"), encoding="utf-8").read()), ("/*ENGINE*/", part("und_engine.js")), ("/*APP*/", part("app.js")),
                       ("/*SAMPLE*/", sample), ("/*STATES*/", open(STATES, encoding="utf-8").read().strip())]:
        page = page.replace(key, value)
    if not with_sample:
        page = ('<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n'
                '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">\n'
                + page.replace("<style>", "<style>\nhtml, body { margin: 0; height: 100%; }\n", 1).replace("</style>", "</style>\n</head>\n<body>", 1)
                + "\n</body>\n</html>\n")
    open(out, "w", encoding="utf-8").write(page)
    print(f"wrote {out} ({len(page) // 1024} KB)")


if __name__ == "__main__":
    if "--no-sample" in sys.argv:
        out = sys.argv[sys.argv.index("--no-sample") + 1] if len(sys.argv) > sys.argv.index("--no-sample") + 1 else os.path.join(HERE, "index.html")
        build(out, False)
    else:
        build(os.path.join(HERE, "und_matcher.html"))
