const { getConnection, execute } = require("./snowflakeConn");
(async () => {
  const conn = await getConnection({ database: "DS_SB", schema: "STAGING", role: "READER" });
  const q = async (label, sql) => {
    const { rows } = await execute(conn, sql);
    console.log("\n### " + label);
    console.log(JSON.stringify(rows, null, 1));
  };
  await q("RECS sample row (United States)",
    "SELECT * FROM DS_SB.STAGING.SUPPLY_REPO_RECOMMENDATIONS WHERE COUNTRY='United States' LIMIT 1");
  await q("ACS_STRAT sample rows",
    "SELECT COUNTRY,MAJOR_GROUP,BROAD_OCCUPATION,PUBLISHER_FAMILY,PUBLISHER_BID_TYPE,ACS_BAND,N_CLIENTS,MONTHS_ACTIVE,CPA_12MO,CPC_12MO FROM DS_SB.STAGING.SUPPLY_REPO_ACS_STRATIFIED WHERE COUNTRY='United States' ORDER BY PUBLISHER_FAMILY, BROAD_OCCUPATION, ACS_BAND LIMIT 8");
  await q("CLIENT_REFERENCES sample row",
    "SELECT * FROM DS_SB.STAGING.SUPPLY_REPO_CLIENT_REFERENCES WHERE COUNTRY='United States' LIMIT 1");
  await q("PUBLISHER_RANKING sample row",
    "SELECT * FROM DS_SB.STAGING.SUPPLY_REPO_PUBLISHER_RANKING WHERE COUNTRY='United States' ORDER BY OVERALL_RANK_IN_COUNTRY LIMIT 1");
  await q("PUBLISHER_RANKING distinct countries",
    "SELECT COUNTRY, COUNT(*) N FROM DS_SB.STAGING.SUPPLY_REPO_PUBLISHER_RANKING GROUP BY 1 ORDER BY 2 DESC LIMIT 15");
  conn.destroy(() => {});
})();
