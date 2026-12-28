"""Extract a small, attributed reference set from USDA's SR Legacy CSV archive."""
import csv
import io
import json
import sys
import zipfile
from pathlib import Path

ENTRIES = {
    "173424": ("Hard-boiled egg", ["egg", "eggs", "anda", "ande"]),
    "171844": ("Plain roti or chapati, commercially prepared", ["roti", "rotiyan", "chapati", "chapatti"]),
    "174075": ("Whole-wheat chapati, commercially prepared", ["whole wheat roti", "atta roti"]),
    "168878": ("Cooked white rice", ["rice", "chawal", "chaaval"]),
    "172421": ("Cooked lentils, without salt", ["dal", "daal", "lentils"]),
    "173757": ("Cooked chickpeas, without salt", ["chana", "chole", "chickpeas"]),
    "171284": ("Plain whole-milk yogurt", ["dahi", "yogurt", "curd"]),
    "172688": ("Whole-wheat bread", ["bread", "whole wheat bread"]),
    "173944": ("Raw banana", ["banana", "kela"]),
    "173904": ("Dry oats", ["oats", "oatmeal"]),
}

with zipfile.ZipFile(sys.argv[1]) as archive:
    def rows(name):
        path = next(n for n in archive.namelist() if n.endswith("/" + name + ".csv"))
        return csv.DictReader(io.TextIOWrapper(archive.open(path), encoding="utf-8-sig"))
    foods = {r["fdc_id"]: r for r in rows("food") if r["fdc_id"] in ENTRIES}
    nutrients = {key: {} for key in ENTRIES}
    for row in rows("food_nutrient"):
        if row["fdc_id"] in ENTRIES and row["nutrient_id"] in ("1003", "1008") and row["amount"]:
            nutrients[row["fdc_id"]][row["nutrient_id"]] = float(row["amount"])
    portions = {key: [] for key in ENTRIES}
    for row in rows("food_portion"):
        key = row["fdc_id"]
        if key in ENTRIES and row["modifier"] and row["amount"] and row["gram_weight"]:
            amount, grams = float(row["amount"]), float(row["gram_weight"])
            if amount > 0 and grams > 0 and len(portions[key]) < 5:
                portions[key].append({"unit": row["modifier"], "gramsPerUnit": round(grams / amount, 3)})
    result = []
    for key, (label, aliases) in ENTRIES.items():
        result.append({
            "fdcId": int(key), "label": label, "description": foods[key]["description"],
            "aliases": aliases, "kcalPer100g": nutrients[key]["1008"],
            "proteinPer100g": nutrients[key]["1003"], "portions": portions[key],
        })
    output = {
        "source": "USDA FoodData Central, SR Legacy (April 2018), public domain",
        "sourceUrl": "https://fdc.nal.usda.gov/download-datasets/",
        "foods": result,
    }
    Path("src/food-reference.json").write_text(json.dumps(output, indent=2) + "\n", encoding="utf-8")
print("Saved", len(result), "reference foods.")
