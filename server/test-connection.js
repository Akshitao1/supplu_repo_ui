/** Smoke test — mirrors the __main__ block of snowflake_conn.py. */
const { run } = require("./snowflakeConn");

(async () => {
  try {
    const { columns, rows } = await run(
      "select current_user(), current_warehouse(), current_role(), current_database()"
    );
    console.log("✅ Connected to Snowflake");
    console.log(columns);
    for (const r of rows) console.log(r);
    process.exit(0);
  } catch (err) {
    console.error("❌ Connection failed:", err.message);
    process.exit(1);
  }
})();
