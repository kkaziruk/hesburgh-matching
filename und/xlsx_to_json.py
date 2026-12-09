"""Reads a UND Celebrations workbook into {sheet name: [[cell text, ...], ...]}.

The page reads workbooks itself (ExcelJS); this is for tests and for the sample built into the page.
Contact columns (emails, phones, addresses, assistants, coordinators) are dropped with --no-contacts.
Run: python3 -I xlsx_to_json.py WORKBOOK.xlsx OUT.json [--no-contacts]
"""
import datetime, json, re, sys, warnings
import openpyxl

warnings.filterwarnings("ignore")
PRIVATE = re.compile(r"<?[\w.+-]+@[\w-]+(\.[\w-]+)+>?|\(?\b\d{3}\)?[-. ]?\d{3}[-. ]\d{4}\b")
CONTACT = re.compile(r"e-?mail|phone|address|asst|assistant|coordinator", re.I)


def text(v):
    if v is None:
        return ""
    if isinstance(v, datetime.datetime):
        return v.date().isoformat()
    if isinstance(v, float) and v.is_integer():
        return str(int(v))
    return str(v)


def read(path, contacts=True):
    wb = openpyxl.load_workbook(path, data_only=True)
    out = {}
    for ws in wb.worksheets:
        rows = [[text(v) for v in r] for r in ws.iter_rows(values_only=True)]
        rows = [r for r in rows if any(c.strip() for c in r)]
        if not rows:
            continue
        width = max(i + 1 for r in rows for i, c in enumerate(r) if c.strip())
        rows = [r[:width] + [""] * (width - len(r[:width])) for r in rows]
        if not contacts:
            keep = [i for i, h in enumerate(rows[0]) if not CONTACT.search(h)]
            rows = [[PRIVATE.sub("", r[i]).strip() for i in keep] for r in rows]
        out[ws.title] = rows
    return out


if __name__ == "__main__":
    data = read(sys.argv[1], "--no-contacts" not in sys.argv)
    json.dump(data, open(sys.argv[2], "w"), ensure_ascii=False)
    print({k: len(v) for k, v in data.items()})
