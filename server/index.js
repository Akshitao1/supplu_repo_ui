/**
 * Supply Repository API — Node/Express backend over Snowflake.
 *
 * The React front-end calls these endpoints instead of reading static
 * src/data/*.json. The Snowflake private key never leaves this process — the
 * browser only ever sees JSON responses.
 *
 *   GET /api/health
 *   GET /api/meta?dataset=internal|external
 *        -> { dataset, countries:[{name,rows}], defaultCountry, lastRefreshed }
 *   GET /api/data?dataset=internal|external&country=United%20States
 *        -> { RECS, DETAIL, ACS_STRAT, CLIENT_REFS, PUBLISHER_SUMMARY, SUPPLY_NOTES,
 *             meta:{ dataset, country, lastRefreshed, counts } }
 *
 * Run:  npm start   (defaults to port 8787; override with PORT=...)
 */
const express = require("express");
const cors = require("cors");
const compression = require("compression");
const { getConnection, execute } = require("./snowflakeConn");
const {
  listCountries,
  lastRefreshed,
  fetchDataset,
  fetchExternalUsage,
} = require("./queries");
const { buildAll } = require("./transform");
const { externalMajorMatches } = require("./externalMap");

const PORT = process.env.PORT || 8787;
const DEFAULT_COUNTRY = "United States";

const app = express();
app.use(cors());
app.use(compression()); // gzip — the data payloads are large but very compressible
app.use(express.json());

// One long-lived connection to DS_SB.STAGING, opened lazily.
let connPromise = null;
function conn() {
  if (!connPromise) {
    connPromise = getConnection({ database: "DS_SB", schema: "STAGING", role: "READER" });
  }
  return connPromise;
}

const norm = (d) => (String(d || "").toLowerCase() === "external" ? "external" : "internal");

// Simple in-memory caches (data is a periodic batch build, so caching is safe).
const dataCache = new Map(); // `${dataset}|${country}` -> payload
const metaCache = new Map(); // dataset -> payload

app.get("/api/health", async (_req, res) => {
  try {
    const { rows } = await execute(
      await conn(),
      "select current_user() as user, current_warehouse() as warehouse, current_role() as role, current_database() as database"
    );
    res.json({ ok: true, snowflake: rows[0] });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.get("/api/meta", async (req, res) => {
  const dataset = norm(req.query.dataset);
  try {
    if (metaCache.has(dataset)) return res.json(metaCache.get(dataset));
    const c = await conn();
    const [countries, refreshed] = await Promise.all([
      listCountries(c, dataset),
      lastRefreshed(c, dataset),
    ]);
    const hasDefault = countries.some((x) => x.name === DEFAULT_COUNTRY);
    const payload = {
      dataset,
      countries,
      defaultCountry: hasDefault ? DEFAULT_COUNTRY : countries[0] && countries[0].name,
      lastRefreshed: refreshed,
    };
    metaCache.set(dataset, payload);
    res.json(payload);
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.get("/api/data", async (req, res) => {
  const dataset = norm(req.query.dataset);
  const country = req.query.country || DEFAULT_COUNTRY;
  const cacheKey = `${dataset}|${country}`;
  try {
    if (dataCache.has(cacheKey)) return res.json(dataCache.get(cacheKey));
    const c = await conn();
    const t0 = Date.now();
    const sf = await fetchDataset(c, dataset, country);
    const built = buildAll(sf);
    const payload = {
      ...built,
      meta: {
        dataset,
        country,
        lastRefreshed: await lastRefreshed(c, dataset),
        counts: {
          recs: sf.recs.length,
          full: sf.full.length,
          acs: sf.acs.length,
          refs: sf.refs.length,
          ranking: sf.ranking.length,
        },
        buildMs: Date.now() - t0,
      },
    };
    dataCache.set(cacheKey, payload);
    res.json(payload);
  } catch (err) {
    console.error("[/api/data]", err);
    res.status(500).json({ ok: false, error: err.message });
  }
});

// External publishers used before in a country, matching a job's SOC major.
// Returns ONLY names (per the product spec — no CPA/clients/other detail).
//   GET /api/external-publishers?country=United%20States&major=<SOC major>
const extUsageCache = new Map(); // country -> aggregated rows
app.get("/api/external-publishers", async (req, res) => {
  const country = req.query.country || DEFAULT_COUNTRY;
  const major = req.query.major || "";
  if (!major) return res.status(400).json({ ok: false, error: "major is required" });
  try {
    if (!extUsageCache.has(country)) {
      extUsageCache.set(country, await fetchExternalUsage(await conn(), country));
    }
    const rows = extUsageCache.get(country);
    // The external recs table is a coverage catalog (no performance metrics),
    // so presence of a (publisher, external-major, country) row = "used here".
    // Collect distinct publishers whose external major matches the SOC major.
    const set = new Set();
    for (const r of rows) {
      if (externalMajorMatches(major, r.MAJOR)) set.add(r.PUB);
    }
    const publishers = [...set].sort((a, b) =>
      a.localeCompare(b, undefined, { sensitivity: "base" })
    );
    res.json({ ok: true, country, major, count: publishers.length, publishers });
  } catch (err) {
    console.error("[/api/external-publishers]", err);
    res.status(500).json({ ok: false, error: err.message });
  }
});

// Clear caches (handy after a Snowflake refresh) — POST /api/refresh
app.post("/api/refresh", (_req, res) => {
  dataCache.clear();
  metaCache.clear();
  extUsageCache.clear();
  res.json({ ok: true, cleared: true });
});

app.listen(PORT, () => {
  console.log(`Supply Repository API listening on http://localhost:${PORT}`);
});
