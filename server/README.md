# Supply Repository — Snowflake API (Node/JS)

Replaces the app's static `src/data/*.json` sheets with live data from
**`DS_SB.STAGING.SUPPLY_REPO_*`** in Snowflake. All JS — no Python.

```
React frontend  ──HTTP──►  Node/Express (this dir)  ──snowflake-sdk──►  Snowflake
(fetches /api/*)           holds the private key                        DS_SB.STAGING
```

The Snowflake private key never reaches the browser — the frontend only ever
sees JSON responses.

## Prerequisites
- On the **Joveo VPN** (the credentials endpoint is internal-only).
- Node 18+ (`fetch`/`AbortSignal.timeout` are built in).

## Run

```bash
# 1) API (this directory)
cd server
npm install
npm start                 # http://localhost:8787   (PORT=... to override)

# 2) Static frontend (repo root) — must be served over HTTP, not file://
cd ..
python3 -m http.server 5544 --directory project
# open http://localhost:5544/Supply%20Repository.html
```

The frontend's API base is set in `project/Supply Repository.html`
(`window.API_BASE`). Point it at wherever the API is deployed; leave as
`http://localhost:8787` for local dev.

## Endpoints
| Endpoint | Returns |
|---|---|
| `GET /api/health` | Snowflake identity check |
| `GET /api/meta?dataset=internal` | `{ countries:[{name,rows}], defaultCountry, lastRefreshed }` |
| `GET /api/data?dataset=internal&country=United%20States` | The 6 app globals (`RECS`, `DETAIL`, `ACS_STRAT`, `CLIENT_REFS`, `PUBLISHER_SUMMARY`, `SUPPLY_NOTES`) + `meta` |
| `GET /api/external-publishers?country=..&major=<SOC major>` | `{ publishers:[names] }` — external publishers used in that major |
| `POST /api/refresh` | Clears the in-memory caches (call after a Snowflake rebuild) |

## Files
- `snowflakeConn.js` — connection helper (JS port of `snowflake_conn.py`).
- `queries.js` — SQL layer; country-variant resolution for the dirty `_EXT` country column.
- `transform.js` — maps Snowflake rows to the app's exact JSON shapes (incl. the derived `cpa1`).
- `externalMap.js` — SOC major → external (dirty) major keyword matcher.
- `index.js` — Express server + caching.
- `test-connection.js`, `inspect-tables.js`, `sample-data.js` — dev/diagnostic scripts.

## Notes / data caveats
- **Internal** tables (base names) drive the full job→broad→publisher flow. Country names are clean (`United States`, 41 countries).
- **External** (`_EXT`) tables have **no broad/detail level** and a **different, dirty `MAJOR_GROUP`** taxonomy (839 free-text values) plus a dirty `COUNTRY` column. They only support the "External publishers" tab (names by major), matched via keyword map.
- Exclusions now come from the real `KB_EXCLUDED` column (via `SUPPLY_NOTES.excluded`), not keyword-parsed notes.
- Data payloads are large but gzip-compressed (US internal ≈ 56 MB → 8.4 MB on the wire) and cached in memory per `country`.
