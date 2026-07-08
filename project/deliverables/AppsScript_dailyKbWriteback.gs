/**
 * Joveo Supply Repository — daily KB → recommendation writeback.
 *
 * Paste this into your sheet's Extensions → Apps Script.
 * Sheet workbook: 1qCEQdpriRZEnXRspIU5usrbGAlIkMnPxgI1ddYD2zqM
 *
 * What it does, once per day:
 *  1) Reads the "learnings" tab.
 *  2) Aggregates each (publisher × broad_occupation) into:
 *       - net feedback_score (acceptances − rejections, weighted by confidence)
 *       - latest expert_cpa_override (highest confidence rejection wins)
 *       - latest suggested_alt_publisher
 *       - most recent ts
 *  3) Writes those into 4 new columns on the "Recommendations" tab,
 *     matching by (publisher_family, broad_occupation).
 *  4) Sets a "last_writeback_at" tag on the README tab.
 *
 * Schedule:
 *   Triggers → Add Trigger → dailyKbWriteback, time-driven, day timer, 02:00–03:00.
 */

const WORKBOOK_ID = "1qCEQdpriRZEnXRspIU5usrbGAlIkMnPxgI1ddYD2zqM";
const LEARNINGS_TAB = "learnings";
const RECS_TAB      = "Recommendations";
const README_TAB    = "README";

// Columns appended/maintained on Recommendations:
const OUT_COLS = [
  "feedback_score",         // cumulative weight: +confidence on accept, -confidence on reject/modify
  "expert_cpa_override",    // most-recent high-confidence override
  "suggested_alt_publisher",// most-recent replacement suggestion
  "last_human_signal"       // ISO timestamp of latest feedback for this (pub, broad)
];

function dailyKbWriteback() {
  const ss = SpreadsheetApp.openById(WORKBOOK_ID);
  const learnings = ss.getSheetByName(LEARNINGS_TAB);
  const recs      = ss.getSheetByName(RECS_TAB);
  if (!learnings || !recs) {
    Logger.log("Missing tab(s). learnings=" + !!learnings + " recs=" + !!recs);
    return;
  }

  // ── Read learnings ──
  const lvals = learnings.getDataRange().getValues();
  if (lvals.length < 2) { Logger.log("No learnings yet."); return; }
  const lhead = lvals[0].map(String);
  const col = (name) => lhead.indexOf(name);
  const cTs        = col("timestamp")     >= 0 ? col("timestamp")    : 0;
  const cPub       = col("publisher")     >= 0 ? col("publisher")    : col("Publisher");
  const cBroad     = col("broad")         >= 0 ? col("broad")        : col("Broad Occupation");
  const cAction    = col("action")        >= 0 ? col("action")       : col("Action");
  const cConf      = col("confidence")    >= 0 ? col("confidence")   : col("Confidence");
  const cCpaAdj    = col("cpa_adjust")    >= 0 ? col("cpa_adjust")   : col("CPA Override");
  const cReplace   = col("replacement")   >= 0 ? col("replacement")  : col("Replacement");

  // Aggregate per (publisher, broad)
  const agg = {};   // key → { score, override, replacement, ts }
  for (let i = 1; i < lvals.length; i++) {
    const row = lvals[i];
    const pub = String(row[cPub] || "").trim();
    const broad = String(row[cBroad] || "").trim();
    if (!pub || !broad) continue;
    const action = String(row[cAction] || "").toLowerCase().trim();
    const conf = Number(row[cConf] || 3);
    const cpaAdj = cCpaAdj >= 0 ? String(row[cCpaAdj] || "").trim() : "";
    const replace = cReplace >= 0 ? String(row[cReplace] || "").trim() : "";
    const ts = row[cTs] ? new Date(row[cTs]) : new Date();
    const k = pub + "||" + broad;
    if (!agg[k]) agg[k] = { score: 0, override: "", replacement: "", ts: new Date(0), bestConf: 0 };
    const a = agg[k];
    if (action === "accept") a.score += conf;
    else if (action === "reject" || action === "modify") a.score -= conf;
    if ((action === "reject" || action === "modify") && conf >= a.bestConf) {
      a.bestConf = conf;
      if (cpaAdj) a.override = cpaAdj;
      if (replace) a.replacement = replace;
    }
    if (ts > a.ts) a.ts = ts;
  }

  // ── Find / create output columns on Recommendations ──
  const rvals = recs.getRange(1, 1, 1, recs.getLastColumn()).getValues()[0].map(String);
  const colIdx = {};
  for (const c of OUT_COLS) {
    let i = rvals.indexOf(c);
    if (i < 0) {
      i = rvals.length;
      recs.getRange(1, i + 1).setValue(c);
      rvals.push(c);
    }
    colIdx[c] = i;
  }

  // ── Index recommendations by (publisher_family, broad_occupation) ──
  const lastRow = recs.getLastRow();
  if (lastRow < 2) { Logger.log("No recommendation rows."); return; }
  const allVals = recs.getRange(2, 1, lastRow - 1, recs.getLastColumn()).getValues();
  const headers = recs.getRange(1, 1, 1, recs.getLastColumn()).getValues()[0].map(String);
  const cFam   = headers.indexOf("publisher_family");
  const cBO    = headers.indexOf("broad_occupation");
  if (cFam < 0 || cBO < 0) { Logger.log("Recommendations missing required columns."); return; }

  // Build updates
  let writes = 0;
  for (let r = 0; r < allVals.length; r++) {
    const pub = String(allVals[r][cFam] || "").trim();
    const broad = String(allVals[r][cBO] || "").trim();
    const k = pub + "||" + broad;
    const a = agg[k];
    if (!a) continue;
    allVals[r][colIdx["feedback_score"]]         = a.score;
    allVals[r][colIdx["expert_cpa_override"]]    = a.override || "";
    allVals[r][colIdx["suggested_alt_publisher"]] = a.replacement || "";
    allVals[r][colIdx["last_human_signal"]]      = a.ts.toISOString();
    writes++;
  }
  recs.getRange(2, 1, allVals.length, headers.length).setValues(allVals);

  // ── Stamp README ──
  const readme = ss.getSheetByName(README_TAB);
  if (readme) {
    // find or create a "last_writeback_at" cell
    const data = readme.getDataRange().getValues();
    let stampRow = -1;
    for (let i = 0; i < data.length; i++) {
      if (String(data[i][0]).toLowerCase() === "last_writeback_at") { stampRow = i + 1; break; }
    }
    if (stampRow < 0) {
      readme.appendRow(["last_writeback_at", new Date().toISOString(), writes + " rows updated"]);
    } else {
      readme.getRange(stampRow, 2).setValue(new Date().toISOString());
      readme.getRange(stampRow, 3).setValue(writes + " rows updated");
    }
  }

  Logger.log("Done. " + writes + " recommendation rows updated from " + Object.keys(agg).length + " distinct learning aggregates.");
}

/**
 * One-off helper: install the daily trigger.
 * Run installDailyTrigger() once from the script editor.
 */
function installDailyTrigger() {
  // Clean old triggers for this function
  ScriptApp.getProjectTriggers().forEach(t => {
    if (t.getHandlerFunction() === "dailyKbWriteback") ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger("dailyKbWriteback")
    .timeBased()
    .everyDays(1)
    .atHour(2)
    .create();
  Logger.log("Daily trigger installed: dailyKbWriteback @ 02:00");
}
