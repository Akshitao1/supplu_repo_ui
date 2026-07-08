/**
 * Reusable Snowflake connection helper for Joveo — JS port of snowflake_conn.py.
 *
 * Prerequisites:
 *   - Be on the Joveo VPN (credentials endpoint is internal-only).
 *   - npm install  (installs snowflake-sdk)
 *
 * Usage:
 *   const { getConnection, run } = require("./snowflakeConn");
 *
 *   const conn = await getConnection();               // defaults: DEV_WH / IDP / READER
 *   const { columns, rows } = await run("select current_user()");
 */
const crypto = require("crypto");
const snowflake = require("snowflake-sdk");

const CRED_URL =
  "https://snowops.prod.joveo.com/snowflake/adhoc_ssh_key/SERVICES_ADHOC_SSH_USER";
const ACCOUNT = "vya01839.us-east-1";

// Quiet the SDK's very chatty default logging.
snowflake.configure({ logLevel: "ERROR" });

/** Fetch the service-user credentials from the internal endpoint (VPN-only). */
async function getCredentials() {
  const resp = await fetch(CRED_URL, { signal: AbortSignal.timeout(30000) });
  if (!resp.ok) {
    throw new Error(`Credential endpoint returned ${resp.status} ${resp.statusText}`);
  }
  const data = await resp.json();
  const pem = String(data.private_key_pem).replace(/\\n/g, "\n");
  return { username: data.username, pem };
}

/**
 * Open a Snowflake connection.
 * @param {{warehouse?:string, database?:string, role?:string, schema?:string}} opts
 * @returns {Promise<import("snowflake-sdk").Connection>}
 */
async function getConnection({
  warehouse = "DEV_WH",
  database = "IDP",
  role = "READER",
  schema = undefined,
} = {}) {
  const { username, pem } = await getCredentials();

  // Normalize whatever the endpoint hands us into an unencrypted PKCS8 PEM,
  // which is what snowflake-sdk expects for SNOWFLAKE_JWT auth.
  const keyObject = crypto.createPrivateKey({ key: pem, format: "pem" });
  const privateKeyPkcs8 = keyObject.export({ type: "pkcs8", format: "pem" });

  const options = {
    account: ACCOUNT,
    username,
    authenticator: "SNOWFLAKE_JWT",
    privateKey: privateKeyPkcs8,
    warehouse,
    database,
    role,
  };
  if (schema) options.schema = schema;

  const connection = snowflake.createConnection(options);
  await new Promise((resolve, reject) => {
    connection.connect((err, conn) => (err ? reject(err) : resolve(conn)));
  });
  return connection;
}

/** Run a statement on a connection and return { columns, rows } (rows as objects). */
function execute(connection, sqlText, binds = []) {
  return new Promise((resolve, reject) => {
    connection.execute({
      sqlText,
      binds,
      complete: (err, stmt, rows) => {
        if (err) return reject(err);
        const columns = stmt.getColumns().map((c) => c.getName());
        resolve({ columns, rows: rows || [] });
      },
    });
  });
}

/**
 * Convenience: open a connection, run one query, close. Mirrors python `run()`.
 * @returns {Promise<{columns:string[], rows:object[]}>}
 */
async function run(query, connKwargs = {}) {
  const conn = await getConnection(connKwargs);
  try {
    return await execute(conn, query);
  } finally {
    conn.destroy(() => {});
  }
}

module.exports = { getConnection, execute, run, getCredentials, CRED_URL, ACCOUNT };
