from pathlib import Path

# Point this at the folder that holds INPUTS/ and OUTPUTS/.
AA_ROOT = Path(".")

INPUTS = AA_ROOT / "INPUTS"
OUTPUTS = AA_ROOT / "OUTPUTS"
WEIGHTS_FILE = INPUTS / "weights.json"

CLUBS_CSV = INPUTS / "club_info.csv"
PROFS_CSV = INPUTS / "prof_info.csv"
LECTURES_CSV = INPUTS / "lecture_info.csv"
