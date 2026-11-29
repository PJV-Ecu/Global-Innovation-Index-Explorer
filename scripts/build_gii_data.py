#!/usr/bin/env python3
"""
Build the unified multi-year WIPO Global Innovation Index (GII) dataset (2021-2026)
from official WIPO Knowledge Repository (tind.wipo.int) Excel workbooks.

Uses ONLY the Python 3 standard library (no pandas/openpyxl required).

Usage:
  # Build from already-downloaded Excel files in a directory:
  python3 scripts/build_gii_data.py --input-dir /path/to/xlsx_dir

  # Download official datasets directly from WIPO TIND (no API key needed) and build:
  python3 scripts/build_gii_data.py --download
"""

import argparse
import json
import os
import re
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
import zipfile
from datetime import datetime, timezone

OFFICIAL_WIPO_RECORDS = {
    "2026": {
        "record_id": "60635",
        "doi": "10.34667/tind.60635",
        "url": "https://tind.wipo.int/record/60635/files/wipo-pub-2000-2026-tech1.xlsx",
        "theme": "Powering Entrepreneurs at the Frontier of Science",
    },
    "2025": {
        "record_id": "58882",
        "doi": "10.34667/tind.58882",
        "url": "https://tind.wipo.int/record/58882/files/wipo-pub-2000-2025-gii-tech1.xlsx",
        "theme": "Innovation at a Crossroads",
    },
    "2024": {
        "record_id": "50205",
        "doi": "10.34667/tind.50205",
        "url": "https://tind.wipo.int/record/50205/files/wipo-pub-2000-2024-tech1.xlsx",
        "theme": "Unlocking the Promise of Social Entrepreneurship",
    },
    "2023": {
        "record_id": "49356",
        "doi": "10.34667/tind.49356",
        "url": "https://tind.wipo.int/record/49356/files/wipo-pub-2000-2023-tech1.xlsx",
        "theme": "Innovation in the face of uncertainty",
    },
    "2022": {
        "record_id": "50141",
        "doi": "10.34667/tind.50141",
        "url": "https://tind.wipo.int/record/50141/files/wipo-pub-2000-2022-tech1.xlsx",
        "theme": "What is the Future of Innovation-driven Growth?",
    },
    "2021": {
        "record_id": "49355",
        "doi": "10.34667/tind.49355",
        "url": "https://tind.wipo.int/record/49355/files/GII_2021_Data_Web.xlsx",
        "theme": "Tracking Innovation through the COVID-19 Crisis",
    },
}

INCOME_LABELS = {
    "HI": "High income",
    "UM": "Upper-middle income",
    "LM": "Lower-middle income",
    "LI": "Low income",
    "NA": "Unclassified",
}

REGION_LABELS = {
    "EUR": "Europe",
    "NAC": "Northern America",
    "LCN": "Latin America and the Caribbean",
    "CSA": "Central and Southern Asia",
    "SEAO": "South East Asia, East Asia, and Oceania",
    "NAWA": "Northern Africa and Western Asia",
    "SSA": "Sub-Saharan Africa",
}

# Canonicalize minor WIPO indicator naming updates across 2021-2026 so continuous
# series stay unified while genuinely distinct indicators remain separate.
NAME_SYNONYMS = {
    "political and operational stability": "operational stability for businesses",
    "policies for doing business": "policy stability for doing business",
    "cost of redudancy dismissal": "cost of redundancy dismissal",
    "global corporate r&d investors, top 3, mn us$": "global corporate r&d investors, top 3, mn usd",
    "government's online service": "government online service",
    "iso 14001 environmental certificates/bn ppp$ gdp": "iso 14001 environment/bn ppp$ gdp",
    "iso 9001 quality certificates/bn ppp$ gdp": "iso 9001 quality/bn ppp$ gdp",
    "microfinance gross loans, % gdp": "loans from microfinance institutions, % gdp",
    "pct patents by origin/bn ppp$ gdp": "pct patents by inventor origin/bn ppp$ gdp",
    "state of cluster development and depth": "state of cluster development",
    "university-industry r&d collaboration": "university-industry r&d collaboration",
    "github commit pushes received/mn pop. 15-69": "github commits/mn pop. 15-69",
    "venture capital investors, deals/bn ppp$ gdp": "vc investors, deal count/bn ppp$ gdp",
    "venture capital (vc) investors, deals/bn ppp$ gdp": "vc investors, deal count/bn ppp$ gdp",
    "venture capital recipients, deals/bn ppp$ gdp": "venture capital (vc) received, deal count/bn ppp$ gdp",
    "vc recipients, deals/bn ppp$ gdp": "venture capital (vc) received, deal count/bn ppp$ gdp",
    "venture capital received, value, % gdp": "vc received, value, % gdp",
}

NS = {"main": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}


def col_to_idx(col_str):
    idx = 0
    for ch in col_str:
        idx = idx * 26 + (ord(ch) - ord("A") + 1)
    return idx - 1


def read_xlsx_sheet(path, sheet_name):
    with zipfile.ZipFile(path, "r") as z:
        shared = []
        if "xl/sharedStrings.xml" in z.namelist():
            ss_root = ET.fromstring(z.read("xl/sharedStrings.xml"))
            for si in ss_root.findall("main:si", NS):
                shared.append("".join(t.text or "" for t in si.findall(".//main:t", NS)))
        wb_root = ET.fromstring(z.read("xl/workbook.xml"))
        rels_root = ET.fromstring(z.read("xl/_rels/workbook.xml.rels"))
        rel_map = {rel.attrib["Id"]: rel.attrib["Target"] for rel in rels_root}
        for sheet in wb_root.findall(".//main:sheet", NS):
            if sheet.attrib["name"] == sheet_name:
                rid = sheet.attrib["{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id"]
                target = rel_map[rid]
                if not target.startswith("xl/"):
                    target = "xl/" + target.lstrip("/")
                sh_root = ET.fromstring(z.read(target))
                rows = []
                for r_elem in sh_root.findall(".//main:sheetData/main:row", NS):
                    row_vals = {}
                    max_c = -1
                    for c_elem in r_elem.findall("main:c", NS):
                        ref = c_elem.attrib.get("r", "A1")
                        m = re.match(r"([A-Z]+)", ref)
                        c_idx = col_to_idx(m.group(1)) if m else 0
                        max_c = max(max_c, c_idx)
                        t = c_elem.attrib.get("t", "")
                        v_elem = c_elem.find("main:v", NS)
                        is_elem = c_elem.find("main:is", NS)
                        val = ""
                        if t == "s" and v_elem is not None and v_elem.text is not None:
                            val = shared[int(v_elem.text)]
                        elif t == "inlineStr" and is_elem is not None:
                            val = "".join(x.text or "" for x in is_elem.findall(".//main:t", NS))
                        elif v_elem is not None and v_elem.text is not None:
                            val = v_elem.text
                        row_vals[c_idx] = val
                    rows.append([row_vals.get(i, "") for i in range(max_c + 1)])
                return rows
    raise ValueError(f"Sheet '{sheet_name}' not found in {path}")


def clean_display_name(s):
    s = s.strip()
    # Keep unit clarity, strip footnote markers (*, †)
    s = re.sub(r"[*†]+$", "", s).strip()
    s = s.replace("redudancy", "redundancy")
    s = re.sub(r"\s+", " ", s)
    return s


def canonical_ind_key(name):
    s = clean_display_name(name).lower()
    s = s.replace("–", "-").replace("—", "-").replace("’", "'")
    s = re.sub(r"\s+", " ", s).strip()
    return NAME_SYNONYMS.get(s, s)


def norm_num_2021(ind_code, ind_num):
    ind_code = ind_code.strip()
    ind_num = ind_num.strip().rstrip(".")
    if ind_code == "Index" or ind_num == "0":
        return "GII"
    if ind_code == "Inputs" or ind_num in ("0.1", ".1"):
        return "IN"
    if ind_code == "Outputs" or ind_num in ("0.2", ".2"):
        return "OUT"
    first = ind_num.split(".")[0]
    prefix = "IN." if int(first) <= 5 else "OUT."
    return prefix + ind_num


def short_code(full_code):
    if full_code in ("GII", "IN", "OUT"):
        return full_code
    return re.sub(r"^(IN|OUT)\.", "", full_code)


def parse_float(val):
    if val is None:
        return None
    s = str(val).strip().replace(",", "")
    if s == "" or s.lower() in ("n/a", "na", "-", "..", "null"):
        return None
    try:
        num = float(s)
        # Round reasonably to keep JSON compact without losing precision
        return round(num, 4)
    except ValueError:
        return None


def parse_int(val):
    if val is None:
        return None
    s = str(val).strip()
    if s == "" or s.lower() in ("n/a", "na", "-"):
        return None
    try:
        return int(round(float(s)))
    except ValueError:
        return None


def download_official_files(dest_dir):
    os.makedirs(dest_dir, exist_ok=True)
    headers = {"User-Agent": "Mozilla/5.0 GII-Explorer-Builder/1.0"}
    paths = {}
    for yr, meta in sorted(OFFICIAL_WIPO_RECORDS.items()):
        fname = f"gii_{yr}_{meta['url'].split('/')[-1]}"
        fpath = os.path.join(dest_dir, fname)
        if not os.path.exists(fpath):
            print(f"Downloading GII {yr} from {meta['url']} ...")
            req = urllib.request.Request(meta["url"], headers=headers)
            with urllib.request.urlopen(req, timeout=90) as resp:
                with open(fpath, "wb") as out:
                    out.write(resp.read())
        paths[yr] = fpath
    return paths


def find_local_files(input_dir):
    paths = {}
    for fname in sorted(os.listdir(input_dir)):
        if not fname.endswith(".xlsx") or "tech2" in fname:
            continue
        m = re.search(r"202[1-9]", fname)
        if m:
            paths[m.group(0)] = os.path.join(input_dir, fname)
    return paths


def build_dataset(xlsx_by_year):
    years = sorted(xlsx_by_year.keys())
    print("Building unified GII dataset for years:", years)

    # Pass 1: Collect Index Structure across all years (process chronologically so
    # latest year metadata/names/codes take precedence)
    parameters = {}  # param_id -> metadata dict
    year_lookup = {yr: {} for yr in years}  # yr -> {(raw_code, norm_key) or raw_code -> param_id}
    used_ids = set()
    ind_key_to_id = {}

    # First register structural items & indicators from newest to oldest so IDs use latest clean codes
    raw_structures = {}
    for yr in years:
        fpath = xlsx_by_year[yr]
        if yr == "2021":
            rows = read_xlsx_sheet(fpath, "GII Pillars & Indicators")
            items = []
            for r in rows[1:]:
                if not any(r):
                    continue
                r = r + [""] * (9 - len(r))
                code = norm_num_2021(r[0], r[1])
                name = clean_display_name(r[2])
                lvl = r[5].strip().replace("Sub-Pillar", "SubPillar")
                if code in ("IN", "OUT"):
                    lvl = "SubIndex"
                itype = r[4].strip().capitalize() if r[4].strip() else ""
                if itype == "Hard":
                    itype = "Data"
                elif itype == "Composite":
                    itype = "Index"
                desc = r[6].strip()
                src = r[7].strip()
                items.append({
                    "code": code,
                    "name": name,
                    "level": lvl,
                    "type": itype,
                    "description": desc,
                    "source": src,
                })
            raw_structures[yr] = items
        else:
            rows = read_xlsx_sheet(fpath, "Index Structure")
            items = []
            for r in rows[1:]:
                if not any(r):
                    continue
                r = r + [""] * (8 - len(r))
                raw_num = r[0].strip()
                code = "GII" if raw_num == "" else raw_num
                name = clean_display_name(r[1])
                lvl = r[2].strip()
                itype = r[3].strip()
                desc = r[5].strip()
                src = r[6].strip()
                items.append({
                    "code": code,
                    "name": name,
                    "level": lvl,
                    "type": itype,
                    "description": desc,
                    "source": src,
                })
            raw_structures[yr] = items

    # Process newest -> oldest so primary codes/names/descriptions reflect the latest edition
    for yr in reversed(years):
        for item in raw_structures[yr]:
            code = item["code"]
            lvl = item["level"]
            name = item["name"]
            if lvl != "Indicator":
                pid = code
                if pid not in parameters:
                    parts = code.split(".")
                    pillar = f"{parts[0]}.{parts[1]}" if len(parts) >= 2 and parts[0] in ("IN", "OUT") else ""
                    subpillar = f"{parts[0]}.{parts[1]}.{parts[2]}" if len(parts) >= 3 else ""
                    parameters[pid] = {
                        "id": pid,
                        "code": short_code(code),
                        "name": name,
                        "level": lvl,
                        "pillar": pillar,
                        "subpillar": subpillar,
                        "type": item["type"] or lvl,
                        "description": item["description"],
                        "source": item["source"],
                        "years": [],
                        "codes_by_year": {},
                    }
                    used_ids.add(pid)
                parameters[pid]["years"].append(int(yr))
                parameters[pid]["codes_by_year"][yr] = short_code(code)
                if not parameters[pid]["description"] and item["description"]:
                    parameters[pid]["description"] = item["description"]
                if not parameters[pid]["source"] and item["source"]:
                    parameters[pid]["source"] = item["source"]
                year_lookup[yr][("STRUCT", code)] = pid
            else:
                ckey = canonical_ind_key(name)
                if ckey not in ind_key_to_id:
                    candidate_id = code
                    if candidate_id in used_ids:
                        slug = re.sub(r"[^a-z0-9]+", "_", ckey).strip("_")[:18].upper()
                        candidate_id = f"{code}_{slug}"
                    used_ids.add(candidate_id)
                    ind_key_to_id[ckey] = candidate_id
                    parts = code.split(".")
                    pillar = f"{parts[0]}.{parts[1]}" if len(parts) >= 2 else ""
                    subpillar = f"{parts[0]}.{parts[1]}.{parts[2]}" if len(parts) >= 3 else ""
                    parameters[candidate_id] = {
                        "id": candidate_id,
                        "code": short_code(code),
                        "name": name,
                        "level": "Indicator",
                        "pillar": pillar,
                        "subpillar": subpillar,
                        "type": item["type"] or "Data",
                        "description": item["description"],
                        "source": item["source"],
                        "years": [],
                        "codes_by_year": {},
                    }
                pid = ind_key_to_id[ckey]
                if int(yr) not in parameters[pid]["years"]:
                    parameters[pid]["years"].append(int(yr))
                parameters[pid]["codes_by_year"][yr] = short_code(code)
                if not parameters[pid]["description"] and item["description"]:
                    parameters[pid]["description"] = item["description"]
                if not parameters[pid]["source"] and item["source"]:
                    parameters[pid]["source"] = item["source"]
                year_lookup[yr][("IND", code, ckey)] = pid
                year_lookup[yr][("IND_CODE_FALLBACK", code)] = pid

    for p in parameters.values():
        p["years"].sort()

    # Sort parameters in natural GII hierarchy order
    def param_sort_key(p):
        cid = p["id"]
        if cid == "GII":
            return (0, 0, 0, 0, "")
        if cid == "IN":
            return (1, 0, 0, 0, "")
        if cid == "OUT":
            return (2, 0, 0, 0, "")
        m = re.match(r"^(IN|OUT)\.(\d+)(?:\.(\d+))?(?:\.(\d+))?", cid)
        if m:
            p1 = int(m.group(2))
            p2 = int(m.group(3) or 0)
            p3 = int(m.group(4) or 0)
            return (3, p1, p2, p3, cid)
        return (9, 0, 0, 0, cid)

    sorted_params = sorted(parameters.values(), key=param_sort_key)

    # Pass 2: Economies across years
    economies = {}  # iso3 -> {iso3, name, income, region, macro: {yr: [pop, pppgdp, ppppc, income]}}
    for yr in years:
        fpath = xlsx_by_year[yr]
        if yr == "2021":
            erows = read_xlsx_sheet(fpath, "Economies in Context")
            for r in erows[1:]:
                if len(r) < 7 or not r[1].strip():
                    continue
                r = r + [""] * (10 - len(r))
                iso3 = r[1].strip()
                ename = r[0].strip()
                pop = parse_float(r[3])
                gdp = parse_float(r[4])
                gdppc = parse_float(r[5])
                inc = r[6].strip() or "NA"
                reg = r[9].strip()
                if reg == "SSF":
                    reg = "SSA"
                economies.setdefault(iso3, {
                    "iso3": iso3,
                    "name": ename,
                    "income": inc,
                    "region": reg,
                    "macro": {},
                })
                economies[iso3]["name"] = ename
                if inc != "NA":
                    economies[iso3]["income"] = inc
                if reg:
                    economies[iso3]["region"] = reg
                economies[iso3]["macro"][yr] = [pop, gdp, gdppc, inc]
        elif yr == "2026":
            erows = read_xlsx_sheet(fpath, "Economies")
            for r in erows[1:]:
                if len(r) < 6 or not r[0].strip():
                    continue
                r = r + [""] * (9 - len(r))
                iso3 = r[0].strip()
                ename = r[1].strip()
                inc = r[3].strip() or "NA"
                reg = r[5].strip()
                pop = parse_float(r[6])
                gdp = parse_float(r[7])
                gdppc = parse_float(r[8])
                economies.setdefault(iso3, {
                    "iso3": iso3,
                    "name": ename,
                    "income": inc,
                    "region": reg,
                    "macro": {},
                })
                economies[iso3]["name"] = ename
                if inc != "NA":
                    economies[iso3]["income"] = inc
                if reg:
                    economies[iso3]["region"] = reg
                economies[iso3]["macro"][yr] = [pop, gdp, gdppc, inc]
        else:
            erows = read_xlsx_sheet(fpath, "Economies")
            for r in erows[1:]:
                if len(r) < 5 or not r[0].strip():
                    continue
                r = r + [""] * (8 - len(r))
                iso3 = r[0].strip()
                ename = r[1].strip()
                inc = r[2].strip() or "NA"
                reg = r[4].strip()
                pop = parse_float(r[5])
                gdp = parse_float(r[6])
                gdppc = parse_float(r[7])
                economies.setdefault(iso3, {
                    "iso3": iso3,
                    "name": ename,
                    "income": inc,
                    "region": reg,
                    "macro": {},
                })
                economies[iso3]["name"] = ename
                if inc != "NA":
                    economies[iso3]["income"] = inc
                if reg:
                    economies[iso3]["region"] = reg
                economies[iso3]["macro"][yr] = [pop, gdp, gdppc, inc]

    # Pass 3: Observations [score, rank, raw_value, data_year, sw_flag]
    # sw_flag bitmask/code: 0=none, 1=Strength overall, 2=Weakness overall,
    # +4=Strength income grp, +8=Weakness income grp
    observations = {yr: {} for yr in years}
    unmatched = 0
    total_obs = 0

    def encode_sw(sw_all, sw_inc):
        flag = 0
        a = (sw_all or "").strip().upper()
        b = (sw_inc or "").strip().upper()
        if a == "S":
            flag |= 1
        elif a == "W":
            flag |= 2
        if b == "S":
            flag |= 4
        elif b == "W":
            flag |= 8
        return flag

    for yr in years:
        fpath = xlsx_by_year[yr]
        lut = year_lookup[yr]
        if yr == "2021":
            drows = read_xlsx_sheet(fpath, "GII 2021 Data")
            for r in drows[1:]:
                if len(r) < 7 or not r[0].strip():
                    continue
                r = r + [""] * (13 - len(r))
                iso3 = r[0].strip()
                code = norm_num_2021(r[2], r[3])
                name = clean_display_name(r[4])
                rank = parse_int(r[5])
                score = parse_float(r[6])
                val = parse_float(r[7])
                sw_flag = encode_sw(r[10], r[11])
                datayr = parse_int(r[12])
                if ("STRUCT", code) in lut:
                    pid = lut[("STRUCT", code)]
                else:
                    ckey = canonical_ind_key(name)
                    pid = lut.get(("IND", code, ckey)) or lut.get(("IND_CODE_FALLBACK", code))
                if not pid:
                    unmatched += 1
                    continue
                if score is None and rank is None and val is None:
                    continue
                entry = [score, rank, val]
                if datayr or sw_flag:
                    entry.append(datayr)
                if sw_flag:
                    entry.append(sw_flag)
                observations[yr].setdefault(iso3, {})[pid] = entry
                total_obs += 1
        else:
            drows = read_xlsx_sheet(fpath, "Data")
            for r in drows[1:]:
                if len(r) < 7 or not r[0].strip():
                    continue
                r = r + [""] * (10 - len(r))
                iso3 = r[0].strip()
                raw_num = r[2].strip()
                code = "GII" if raw_num == "" else raw_num
                name = clean_display_name(r[3])
                datayr = parse_int(r[4])
                val = parse_float(r[5])
                score = parse_float(r[6])
                rank = parse_int(r[7])
                sw_flag = encode_sw(r[8], r[9])
                if ("STRUCT", code) in lut:
                    pid = lut[("STRUCT", code)]
                else:
                    ckey = canonical_ind_key(name)
                    pid = lut.get(("IND", code, ckey)) or lut.get(("IND_CODE_FALLBACK", code))
                if not pid:
                    unmatched += 1
                    continue
                if score is None and rank is None and val is None:
                    continue
                entry = [score, rank, val]
                if datayr or sw_flag:
                    entry.append(datayr)
                if sw_flag:
                    entry.append(sw_flag)
                observations[yr].setdefault(iso3, {})[pid] = entry
                total_obs += 1

    print(f"Parsed {len(economies)} economies, {len(sorted_params)} parameters, {total_obs} observations (unmatched={unmatched})")

    dataset = {
        "meta": {
            "title": "Harmonized Multi-Year Adaptation of WIPO Global Innovation Index (GII) Datasets",
            "original_publisher": "World Intellectual Property Organization (WIPO)",
            "license": "Creative Commons Attribution 4.0 International (CC BY 4.0)",
            "license_url": "https://creativecommons.org/licenses/by/4.0/",
            "intended_use": "Solely for non-commercial academic and research purposes.",
            "modifications": (
                "Harmonized multi-year JSON compilation across GII 2021-2026 Excel editions, "
                "standardized cross-year indicator naming, and computed derived Output/Input ratio."
            ),
            "wipo_adaptation_disclaimer": (
                "This is an independent adaptation of an original work by WIPO. Views and opinions "
                "expressed in the adaptation are the sole responsibility of the author(s) of the "
                "adaptation and are not endorsed by WIPO. The Secretariat of WIPO assumes no liability "
                "or responsibility with regard to the transformation or translation of the original content."
            ),
            "third_party_raw_data_notice": (
                "WIPO's CC BY 4.0 license applies to WIPO-owned content (composite indices, normalized scores, "
                "and rankings) and does not apply to third-party content or underlying raw indicator values. "
                "Raw indicator values sourced from external or commercial providers are included here solely "
                "for non-commercial academic and research use; users may not republish, sell, or use third-party "
                "data for commercial purposes without prior written permission from the respective rightsholders "
                "identified in each parameter's 'source' field."
            ),
            "generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
            "years": [int(y) for y in years],
            "editions": OFFICIAL_WIPO_RECORDS,
            "income_groups": INCOME_LABELS,
            "regions": REGION_LABELS,
            "schema": {
                "macro": "[population_thousands, gdp_ppp_billions, gdp_per_capita_ppp, income_code]",
                "obs": "[score_0_100, rank, raw_value, data_year_optional, sw_bitmask_optional]",
                "sw_bitmask": "1=Global Strength, 2=Global Weakness, 4=Income-Group Strength, 8=Income-Group Weakness",
            },
        },
        "parameters": sorted_params,
        "economies": sorted(economies.values(), key=lambda x: x["name"]),
        "data": observations,
    }
    return dataset


def main():
    parser = argparse.ArgumentParser(description="Build unified GII dataset for the web app.")
    parser.add_argument("--input-dir", help="Directory containing WIPO GII .xlsx files")
    parser.add_argument("--download", action="store_true", help="Download official .xlsx files from tind.wipo.int")
    parser.add_argument(
        "--output-dir",
        default=os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "data"),
        help="Output directory for gii_dataset.js and gii_dataset.json",
    )
    args = parser.parse_args()

    if args.download:
        cache_dir = args.input_dir or os.path.join(args.output_dir, ".raw_cache")
        xlsx_by_year = download_official_files(cache_dir)
    elif args.input_dir:
        xlsx_by_year = find_local_files(args.input_dir)
    else:
        raise SystemExit("Please specify either --input-dir <dir> or --download")

    if not xlsx_by_year:
        raise SystemExit("No GII .xlsx files found!")

    dataset = build_dataset(xlsx_by_year)
    os.makedirs(args.output_dir, exist_ok=True)

    json_path = os.path.join(args.output_dir, "gii_dataset.json")
    js_path = os.path.join(args.output_dir, "gii_dataset.js")

    compact_json = json.dumps(dataset, ensure_ascii=False, separators=(",", ":"))
    with open(json_path, "w", encoding="utf-8") as f:
        f.write(compact_json)

    js_banner = (
        "/*\n"
        " * Harmonized Multi-Year Adaptation of WIPO Global Innovation Index Datasets (2021-2026)\n"
        " * Original Source: World Intellectual Property Organization (WIPO), CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/)\n"
        " * Disclaimer: This is an independent adaptation of an original work by WIPO. Views and opinions expressed in the adaptation\n"
        " *   are the sole responsibility of the author(s) and are not endorsed by WIPO. The Secretariat of WIPO assumes no liability\n"
        " *   or responsibility with regard to the transformation or translation of the original content.\n"
        " * Academic/Research Notice: Provided solely for non-commercial academic and research use. Third-party raw indicator values\n"
        " *   are excluded from CC BY 4.0 and remain subject to the rights of their respective providers (see parameters[].source).\n"
        " */\n"
    )
    with open(js_path, "w", encoding="utf-8") as f:
        f.write(js_banner + "window.GII_DATASET=" + compact_json + ";\n")

    print(f"Wrote {json_path} ({os.path.getsize(json_path) / (1024*1024):.2f} MB)")
    print(f"Wrote {js_path} ({os.path.getsize(js_path) / (1024*1024):.2f} MB)")


if __name__ == "__main__":
    main()
