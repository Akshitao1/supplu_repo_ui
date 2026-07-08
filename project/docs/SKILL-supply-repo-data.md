---
name: supply-repo-data
description: How the Supply Repository app turns the supply-team workbook (5 sheets) + publisher profiles + a publisher-summary CSV into the data layer that powers job→publisher recommendations, the Supply Copilot chatbot, ACS-band CPA projection, client references, and the country-level fallback. Use this to understand where every number on screen comes from, and how to refresh or extend the data.
---

# Supply Repository — data pipeline

This app is a **static front-end over a one-time data build**. There is no live
backend: at load time it `fetch()`es a handful of JSON files into `window.*`
globals, and every number on screen is derived from those in-memory objects.

```
Supply_Repo_US_structured.xlsx ─┐
publisher .md profiles ─────────┼──►  build step  ──►  src/data/*.json  ──► window.* globals ──► UI
publisher_summary.csv ──────────┘     (run_script)
```

All loading happens in `window.loadRecs()` (src/data.js). It fetches the JSON
files in parallel and assigns the globals once.

---

## 1. The source workbook — 5 sheets

`Supply_Repo_US_structured.xlsx` has five tabs. Each maps to one JSON artifact
and one `window` global:

| Sheet | Grain | Built into | Global | Used for |
|---|---|---|---|---|
| **Recommendations** | publisher × **broad** occupation | `src/data/recommendations.json` | `window.RECS` | The main ranked publisher table |
| **Full table** | publisher × **detail** occupation | `src/data/detail.json` | `window.DETAIL` | Detail-grain numbers when a detail occupation is mapped |
| **ACS Stratified** | publisher × broad × **ACS band** | `src/data/acs_strat.json` | `window.ACS_STRAT` | Real band-matched CPA/CPC for a client's ACS |
| **Client References** | publisher × broad × **client** | `src/data/client_refs.json` | `window.CLIENT_REFS` | The "Clients" dropdown (4 reporting periods) |
| **README** | glossary | `src/data/readme_glossary.json` | `window.SHEET_GLOSSARY` | Hover definitions / term help |

Two extra sources sit alongside the workbook:

| Source | Built into | Global | Used for |
|---|---|---|---|
| 35 publisher `*.md` dossiers | `src/data/publisher_profiles.json` | `window.PUBLISHER_PROFILES` | "View full profile" modal + Supply Copilot context + KB seeds |
| `publisher_summary.csv` (publisher-level rollup) | `src/data/publisher_summary.json` | `window.PUBLISHER_SUMMARY` | Country-fallback table, profile quick-facts, "top publishers" chat answers |

---

## 2. Sheet 1 — Recommendations  →  `window.RECS`

Shape: `RECS[major_group][broad_occupation] = [ row, row, … ]`, one row per
`(publisher_family × publisher_bid_type)`.

Each row uses short keys (to keep the JSON small):

| Key | Sheet column | Meaning |
|---|---|---|
| `p` | publisher_family | Publisher name |
| `b` | publisher_bid_type | CPC / CPA / TARGET_CPA |
| `ea` | easyapply_available | EasyApply on? |
| `qd` `vd` `cd` | quality/volume/cpa_data | Quality, Volume, CPA-competitiveness signals (Q/V/$ dots) |
| `cpa` | expected_net_cpa | Realized blended net CPA |
| `cpa1` | (acs=1 baseline) | Frictionless CPA at ACS 1 — heuristic anchor |
| `aca` | avg_client_acs | The ACS that `cpa` was realized at |
| `cpc` | expected_net_cpc | Cost per click |
| `ccpa` | **category_expected_net_cpa** | Category benchmark CPA (same across publishers in the broad) |
| `n12` | **net_spend_12mo** | Total net spend, last 12 months (the headline "Net spend" column) |
| `ncl` | **n_clients_in_use_3mo** | Count of clients live in the last 3 months |
| `cl` | clients_in_use_3mo | Pipe-separated client names live in last 3mo |
| `tgo` `tin` | time_to_go_live / type_of_integration | Setup facts |
| `act` | **how_to_activate** | Full activation runbook (integration header + numbered steps + ⚠ warnings) |
| `stn` | **supply_team_notes** | Rich supply-team note blob (works-best-for / coverage / restrictions / heads-up) |
| `exp` `mar` `com` | expansion/margin/communication | Activation playbook fields |
| `or` `sr` | overall/specialised rank | Ranking (only `or` is shown — specialised was removed) |
| `rs` `ps` | reliability/publisher score | Trust + ranking inputs |

**Consumed by:** `window.topPublishers(major, broad, mode, limit, minOut, opts)`
returns the ranked, eligibility-filtered, supply-note-filtered list for the
table. Thin categories top up (up to a floor) from sibling broads in the same
major (`_src: "major"` fallback tag).

> When the workbook is refreshed, fields `n12`, `ncl`, `cl`, `act`, `stn`, `tin`,
> `ccpa` are **re-patched onto every row** from the sheet by matching
> `major|||broad|||publisher|||bid_type` (with a per-publisher fallback). The
> ranking/score fields come straight from the build.

---

## 3. Sheet 2 — Full table  →  `window.DETAIL`

Shape: `DETAIL["major|||broad|||detail"] = [rows]` (same row keys as RECS).

**Consumed by:** `window.detailRows(major, broad, detail)`. When a mapped role
carries a **detail occupation** (`mapping.detail`), `topPublishers` /
`allInCategory` source rows from `DETAIL` instead of rolling up to the broad
(rows tagged `_src: "detail"`). The UI shows a green **"detail grain"** badge.

> This only fires when the user maps to a *detail-level* taxonomy entry. The
> default flow (title → industry → broad → location) stops at broad grain.

---

## 4. Sheet 3 — ACS Stratified  →  `window.ACS_STRAT`

Shape: `ACS_STRAT["publisher|||broad"] = { 1:{a,cpa,cpc}, 2:{…}, … 5:{…} }`
— realized stats split by **ACS band** (1–5).

**Consumed by `window.projectCPAInfo(row, clientACS)`** — the heart of the CPA shown per publisher:

1. **Band-matched (preferred):** map the client's ACS → band (`acsToBand`), and
   if real data exists for that publisher+broad+band, use it. Falls back to the
   nearest band with data (`acsBandCPA`).
2. **Heuristic (fallback):** project from the frictionless baseline using the
   locked multiplier `acsMult(acs) = 1 + (acs − 2.13) · 0.10`, i.e.
   `cpa(client) = cpa1 · mult(client) / mult(1)`.
3. **Raw:** if no client ACS is known, show `cpa`.

ACS itself is computed in `window.computeACS({login, pages, docs, timeMin, ea, brandTier})`
(Login/Pages/Docs/Time friction → EasyApply discount → brand-tier dampening → 1–5).

**Category CPA also scales with ACS:** `window.projectCategoryCPA(ccpa, clientACS) = ccpa · acsMult(clientACS)` (the benchmark sits at the data-average ACS 2.13, where `acsMult` = 1).

---

## 5. Sheet 4 — Client References  →  `window.CLIENT_REFS`

Shape: `CLIENT_REFS["publisher|||broad"] = [ { cn, acs, ab, fm, lm, note, P } ]`
where `P` holds **4 reporting periods** and each period is an array in fixed order:

```
P["3"|"6"|"12"|"24"] = [ net_spend, gross_spend, margin, applies, clicks, cpc, cpa ]
```

Helpers: `window.clientRefsFor(publisher, broad, period)` (filters to clients
active in the period, sorted by applies) and `window.clientRefPeriod(ref, period)`
(array → named object). `window.clientActiveIn` decides "active" = any applies or
net spend in that period.

**Consumed by** the `<ClientReferences>` panel behind the green "N clients"
trigger in the Net-spend column: 3 / 6 / 12 / 24-month tabs, plus a "live in last
3 months" summary line driven by the row's `ncl`/`cl`.

---

## 6. Sheet 5 — README  →  `window.SHEET_GLOSSARY`

A term→definition map surfaced as hover help (e.g. `<UI.HoverDef>`), so column
labels and jargon match the supply team's own glossary.

---

## 7. Publisher profiles  →  `window.PUBLISHER_PROFILES`

The 35 `*.md` dossiers are parsed into structured fields: `value_prop`,
`vertical`, `pricing`, `go_live`, `integration`, `countries`, `categories`,
`restrictions`, `best_categories`, `risk_flags[]` (severity-coded 🔴/🟡/🟢),
`open_questions[]`, plus the raw `full_md`.

**Consumed by:**
- The **"View full profile"** modal (`window.ProfileDetail`) from a recommendation row's Details, and from the country-fallback table.
- **Supply Copilot** (`askKB`) — named publishers inject their full profile into the prompt.
- **KB seeds** — `window.ensureProfileSeeds()` upserts each profile as a lean KB entry (`id: pp_<publisher>`, `source: "publisher_profile"`) so it's searchable.

---

## 8. Publisher summary  →  `window.PUBLISHER_SUMMARY`

`publisher_summary.csv` is a **publisher-level rollup** (150 publishers):
`overall_us_rank`, `n_categories`, `n_categories_ranked_1`, `avg_publisher_score`,
`type_of_integration`, `time_to_go_live`, and net-spend / gross-spend / margin /
applies / clicks / cpc / cpa across 3/6/12/24-month periods, plus `supply_team_notes`.

Lookup: `window.publisherSummary(name)`.

**Consumed by:**
- **Country fallback** table (`<CountryFallback>`): top 25 publishers by overall US rank.
- **Profile modal quick-facts** strip (rank, categories, net spend, blended CPA, margin, EasyApply, integration).
- **Supply Copilot** "top / best publishers overall" answers (ranked roster).

---

## 9. Supply-team notes → policy rules engine

Short notes from a separate `supply_notes.json` (`window.SUPPLY_NOTES`) are
classified by `window.classifySupplyNote()` into:

- **exclude / avoid** (out of network, discontinued, APAC-only) → publisher removed from recommendations, shown under **Deferred publishers**.
- **restrict** (e.g. *drivers only*, *white-collar only*) → recommended only for matching role types; an LLM scope check (`checkRestrictionLLM`) defers mismatches (e.g. CourierGigs on a warehouse role).
- **caution / note** → kept, flagged with a pill.

These also seed the KB via `window.ensureSupplyNoteSeeds()` (`id: sn_<publisher>`).

---

## 10. Knowledge Base / Supply Copilot

The KB is a localStorage list (`window.loadKB()` / `saveKB`) seeded from supply
notes + publisher profiles + any CSE learnings captured in-app. The **Supply
Copilot** tab is a chatbot: `window.askKB(question, history)` assembles context
from `PUBLISHER_PROFILES`, `PUBLISHER_SUMMARY`, the ranked `RECS` for a matched
category, and KB learnings, then asks the model for a markdown answer + follow-up
questions + source chips.

---

## 11. Fallbacks (no category data)

The recommendations page shows the **country-level top-publishers** view instead
of the category table when:

- the user picks **"None of the above"** in the Industry or Category step (`mapping.noMatch`), **or**
- the matched broad/major has **no `category_expected_net_cpa`** for any publisher.

The **Avg category CPA** stat independently falls back to the median of the
eligible publishers' ACS-adjusted CPAs when the benchmark column is missing.

---

## 12. How to refresh the data

1. Drop the new workbook / CSV / `.md` files in `uploads/`.
2. Use a `run_script` build to parse each sheet → rewrite the matching
   `src/data/*.json` (preserve the RECS/DETAIL ranking fields; re-patch the
   sheet-sourced fields by `major|||broad|||publisher|||bid_type`).
3. Reload — `loadRecs()` picks up the new JSON. No code changes needed unless a
   column name or shape changed.
