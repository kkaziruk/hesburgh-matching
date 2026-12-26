"""Write an invented season in the same shape as the three real spreadsheets.

    python3 examples/make_sample.py        writes the CSVs next to this file

Every professor, answer, size and score is made up. Club names are real places,
because the engine looks up where a club is. The rows include the kinds of mess
the real exports have: a misspelled name, a curly apostrophe, hyphens inside
titles, blank answers and clubs that never sent in a request form.
"""
import csv
import random
from pathlib import Path

HERE = Path(__file__).resolve().parent
MONTHS = ["January", "February", "March", "April", "May", "June",
          "July", "August", "September", "October", "November", "December"]
FIRST = ["Ada", "Bram", "Cleo", "Dov", "Edda", "Femi", "Greta", "Hugo", "Ines", "Jonas"]
LAST = ["Applewick", "Brandreth", "Coldwater", "Dunmarrow", "Eastlake", "Fenwright", "Gladstow", "Hartsell"]
TITLES = ["Professor", "Associate Professor", "Assistant Professor", "Teaching Professor",
          "Dean of the Sample College", "Professor; Associate Dean for Research", "Director of the Sample Institute"]
FORMATS = ["Lecture with Q&A", "Fireside chat with moderator", "Panel discussion"]
LECTURES = {
    "Science & Technology": ["How a Chip Is Made", "What Computers Can’t Do", "Self-Driving Cars and Trust",
                             "Energy After Oil", "A Short History of Glass"],
    "Arts & Culture": ["Reading Old Maps", "The Sound of a Cathedral", "Why We Retell Myths",
                       "Twentieth-Century Theater", "Painting the Weather"],
    "Business & Economics": ["The Price of Water", "Small Firms, Large Shocks", "Markets Without Money",
                             "Leading in an Ever-Changing World", "What Budgets Reveal"],
    "Politics & Society": ["When Coalitions Fail", "Who Counts the Votes", "Cities After Factories",
                           "Borders and Rivers", "The Quiet Work of Courts"],
    "Health": ["Sleep and Memory", "Vaccines in Remote Places", "Designing Better Clinics",
               "The Aging Heart", "Food as Medicine"],
}
TRAVEL = ["", "", "", "Anywhere is fine", "San Diego or San Francisco", "Any of the Florida clubs", "East coast",
          "I prefer major cities", "Happy to do any 4 hour drive or less from South Bend",
          "Dallas, TX. I have already done Denver.", "mountain west", "Chicago, Cleveland"]
CLUBS = ["Akron", "Alabama", "Ann Arbor", "Atlanta", "Austin", "Charleston", "Charlotte", "Chicago", "Cincinnati",
         "Cleveland", "Columbus", "Dallas", "Denver", "Detroit", "Des Moines", "Fort Wayne", "Fort Worth", "Houston",
         "Indianapolis", "Canton", "Joliet", "Kansas City", "Las Vegas", "Los Angeles", "Cape Cod", "Memphis",
         "Miami", "Milwaukee", "Nashville", "New Orleans", "New York City", "Orange County", "Philadelphia", "Phoenix",
         "Pittsburgh", "Portland", "Richmond", "Chattanooga", "Sacramento", "Salina", "San Antonio", "San Diego",
         "San Francisco", "Santa Barbara", "Savannah", "Central Illinois", "Spokane", "St. Louis", "Toledo", "Tucson", "Tulsa",
         "Utah"]
N_PROFS = 41
NO_FORM = 12        # the last clubs in a shuffled list send nothing back


def month_span(rng):
    """Survey style: 'February-May' or 'January-March, October-November'."""
    a = rng.randint(0, 6)
    text = f"{MONTHS[a]}-{MONTHS[a + rng.randint(1, 3)]}"
    if rng.random() < 0.4:
        text += f", {MONTHS[10]}-{MONTHS[11]}"
    return text


def month_list(rng, low, high):
    return ",".join(sorted(rng.sample(MONTHS, rng.randint(low, high)), key=MONTHS.index))


def build(seed=11):
    rng = random.Random(seed)
    names = [f"{f} {l}" for l in LAST for f in FIRST]
    rng.shuffle(names)
    names = names[:N_PROFS]

    profs, lectures, catalog = [], [], []
    everything = [(theme, title) for theme, titles in LECTURES.items() for title in titles]
    for i, name in enumerate(names):
        profs.append({
            "Participate in the Hesburgh Lecture program in 2026?": "Yes",
            "Recipient Full Name": name,
            "# of Events": rng.choice(["1", "1", "2", "2 events", "3"]),
            "Title": rng.choice(TITLES),
            "Availability": "All of the above" if rng.random() < 0.25 else month_list(rng, 3, 8),
            "Format(s)": ",".join(rng.sample(FORMATS, rng.randint(1, 3))),
            "Particular clubs or areas of the country you are interested in traveling?": rng.choice(TRAVEL),
        })
        listed = name if i else name[:-2] + name[-1] + name[-2]     # the first name is misspelled in the catalog
        picks = [everything[i % len(everything)]] + rng.sample(everything, rng.randint(0, 2))
        for theme, title in dict.fromkeys(picks):
            months = month_span(rng)
            lectures.append({"Theme": theme, "Topic": title, "Availability": months, "Faculty": listed})
            catalog.append((theme, title, months))

    order = CLUBS[:]
    rng.shuffle(order)
    silent = set(order[:NO_FORM])
    clubs = []
    for i, name in enumerate(CLUBS):
        row = {"ID Number": f"S{i + 1:03d}", "Invited 2026": "Invited", "Club Check": name,
               "2026 Assignment": rng.choice(names) if name not in silent and rng.random() < 0.6 else "",
               "Size": rng.choice(["AA", "A", "A", "B", "B", "C", "D", "E"]),
               "HLS Score": rng.randint(100, 700)}
        for year in (2025, 2024, 2023):
            row[f"{year} Speaker"] = rng.choice(names) if rng.random() < 0.5 else ""
        row["Format"] = "" if name in silent else ",".join(rng.sample(FORMATS, rng.randint(1, 2)))
        row["Availability"] = "" if name in silent else month_list(rng, 2, 6)
        wanted = [] if name in silent else rng.sample(catalog, rng.randint(3, 5))
        for n in range(5):
            theme, title, months = wanted[n] if n < len(wanted) else ("", "", "")
            # Clubs type a straight apostrophe where the catalog has a curly one.
            row[f"Theme {n + 1}"] = f"{theme} | {title.replace('’', chr(39))}- {months}" if theme else ""
        row["Region"] = ""
        clubs.append(row)
    return {"club_info.csv": clubs, "prof_info.csv": profs, "lecture_info.csv": lectures}


def main():
    for filename, rows in build().items():
        with open(HERE / filename, "w", newline="", encoding="utf-8") as f:
            writer = csv.DictWriter(f, fieldnames=list(rows[0]))
            writer.writeheader()
            writer.writerows(rows)


if __name__ == "__main__":
    main()
