/**
 * Snowflake query layer for the supply-repo tables.
 *
 * Two parallel table sets: internal (base) and external (_EXT suffix). Every
 * table carries a COUNTRY column. Internal country values are clean; external
 * ones are dirty free-text, so we resolve a requested canonical country to the
 * set of raw variants that normalize to it and filter with COUNTRY IN (...).
 */
const { execute } = require("./snowflakeConn");
const { normalizeCountry } = require("./transform");

const SCHEMA = "DS_SB.STAGING";
const BASE = {
  recs: "SUPPLY_REPO_RECOMMENDATIONS",
  full: "SUPPLY_REPO_FULL",
  acs: "SUPPLY_REPO_ACS_STRATIFIED",
  refs: "SUPPLY_REPO_CLIENT_REFERENCES",
  ranking: "SUPPLY_REPO_PUBLISHER_RANKING",
};
function tableName(kind, dataset) {
  return `${SCHEMA}.${BASE[kind]}${dataset === "external" ? "_EXT" : ""}`;
}

// Map canonical country -> [raw COUNTRY values] for a dataset, from the recs
// table's distinct values. Cached per dataset.
const _variantCache = {}; // dataset -> { canonical: [raw,...] }
async function getVariantMap(conn, dataset) {
  if (_variantCache[dataset]) return _variantCache[dataset];
  const { rows } = await execute(
    conn,
    `SELECT COUNTRY, COUNT(*) AS N FROM ${tableName("recs", dataset)} GROUP BY 1`
  );
  const map = {}; // canonical -> { raws:Set, rows:number }
  for (const r of rows) {
    const canon = normalizeCountry(r.COUNTRY);
    if (!canon) continue;
    const e = map[canon] || (map[canon] = { raws: new Set(), rows: 0 });
    e.raws.add(r.COUNTRY);
    e.rows += Number(r.N) || 0;
  }
  _variantCache[dataset] = map;
  return map;
}

// Public: sorted country list for a dataset (for the selector).
async function listCountries(conn, dataset) {
  const map = await getVariantMap(conn, dataset);
  return Object.entries(map)
    .map(([name, e]) => ({ name, rows: e.rows }))
    .sort((a, b) => b.rows - a.rows);
}

async function lastRefreshed(conn, dataset) {
  try {
    const { rows } = await execute(
      conn,
      `SELECT MAX(LAST_REFRESHED) AS D FROM ${tableName("recs", dataset)}`
    );
    const d = rows[0] && rows[0].D;
    if (!d) return null;
    // DATE column comes back as a JS Date — emit a clean YYYY-MM-DD.
    return d instanceof Date ? d.toISOString().slice(0, 10) : String(d).slice(0, 10);
  } catch {
    return null;
  }
}

// Resolve a canonical country to the raw variants present in this dataset.
async function resolveVariants(conn, dataset, country) {
  const map = await getVariantMap(conn, dataset);
  const entry = map[country];
  if (entry) return [...entry.raws];
  // Fall back to the literal value (e.g. an exact clean name not yet in cache).
  return [country];
}

// Fetch all five tables for a (dataset, country), filtered by country variants.
async function fetchDataset(conn, dataset, country) {
  const variants = await resolveVariants(conn, dataset, country);
  const placeholders = variants.map(() => "?").join(",");
  const where = `WHERE COUNTRY IN (${placeholders})`;
  const kinds = ["recs", "full", "acs", "refs", "ranking"];
  const results = await Promise.all(
    kinds.map((k) =>
      execute(conn, `SELECT * FROM ${tableName(k, dataset)} ${where}`, variants).then(
        (r) => r.rows
      )
    )
  );
  const out = {};
  kinds.forEach((k, i) => (out[k] = results[i]));
  return out;
}

// External publishers used before in a country, grouped by their (dirty)
// external MAJOR_GROUP. Returns rows { major, publisher, ns, ap } aggregated
// over the external recommendations table; the caller filters by SOC-major
// keyword match. "Used before" = any net spend or applies on record.
async function fetchExternalUsage(conn, country) {
  const variants = await resolveVariants(conn, "external", country);
  const placeholders = variants.map(() => "?").join(",");
  const { rows } = await execute(
    conn,
    `SELECT MAJOR_GROUP AS MAJOR, PUBLISHER_FAMILY AS PUB,
            SUM(COALESCE(NET_SPEND_24MO,0)) AS NS,
            SUM(COALESCE(APPLIES_24MO,0))   AS AP
       FROM ${tableName("recs", "external")}
      WHERE COUNTRY IN (${placeholders})
        AND MAJOR_GROUP IS NOT NULL
        AND PUBLISHER_FAMILY IS NOT NULL
      GROUP BY 1, 2`,
    variants
  );
  return rows;
}

module.exports = {
  listCountries,
  lastRefreshed,
  fetchDataset,
  getVariantMap,
  fetchExternalUsage,
};
