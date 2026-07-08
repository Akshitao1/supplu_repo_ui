/** Inspect the DS_SB.STAGING supply-repo tables: columns, types, row counts, sample. */
const { getConnection, execute } = require("./snowflakeConn");

const TABLES = [
  "SUPPLY_REPO_PUBLISHER_RANKING",
  "SUPPLY_REPO_RECOMMENDATIONS",
  "SUPPLY_REPO_FULL",
  "SUPPLY_REPO_ACS_STRATIFIED",
  "SUPPLY_REPO_CLIENT_REFERENCES",
  "SUPPLY_REPO_PUBLISHER_RANKING_EXT",
  "SUPPLY_REPO_RECOMMENDATIONS_EXT",
  "SUPPLY_REPO_FULL_EXT",
  "SUPPLY_REPO_ACS_STRATIFIED_EXT",
  "SUPPLY_REPO_CLIENT_REFERENCES_EXT",
];

(async () => {
  // These tables are in DS_SB.STAGING; try with READER first.
  const conn = await getConnection({ database: "DS_SB", schema: "STAGING", role: "READER" });
  for (const t of TABLES) {
    const fq = `DS_SB.STAGING.${t}`;
    console.log("\n========================================");
    console.log(fq);
    console.log("========================================");
    try {
      const desc = await execute(conn, `DESCRIBE TABLE ${fq}`);
      console.log("COLUMNS:");
      for (const r of desc.rows) console.log(`  ${r.name}  ${r.type}`);
      const cnt = await execute(conn, `SELECT COUNT(*) AS N FROM ${fq}`);
      console.log("ROWS:", cnt.rows[0].N);
    } catch (e) {
      console.log("  ERROR:", e.message);
    }
  }
  conn.destroy(() => {});
})();
