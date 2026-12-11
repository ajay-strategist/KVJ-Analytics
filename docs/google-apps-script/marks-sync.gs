/**
 * KVJ Analytics — Student Marks Auto-Sync to Google Sheets
 *
 * Columns (exact order):
 * TimeStamp | Phone Number | Name | Course | Topic Name | Time Taken | Mark | Maximum Marks
 *
 * Setup:
 * 1. Open your Google Sheet -> Extensions -> Apps Script.
 * 2. Paste this entire script into Code.gs and save.
 * 3. Replace SECRET_TOKEN below with a strong secret (and set the same value as
 *    GOOGLE_SHEETS_MARKS_SECRET in your Next.js .env.local / Vercel env vars).
 * 4. Click Deploy -> New deployment -> Web app:
 *      - Execute as: Me
 *      - Who has access: Anyone
 * 5. Copy the Web App URL and set it as GOOGLE_SHEETS_MARKS_WEBHOOK_URL in .env.local / Vercel.
 */

const SHEET_NAME = "Marks";
const SECRET_TOKEN = "9a198ca745818d765da6779036268640159e786b02b43764";

const HEADERS = [
  "TimeStamp",
  "Phone Number",
  "Name",
  "Course",
  "Topic Name",
  "Time Taken",
  "Mark",
  "Maximum Marks",
];

function getOrCreateSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_NAME);
  }
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(HEADERS);
    sheet.getRange(1, 1, 1, HEADERS.length).setFontWeight("bold");
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function doGet() {
  return ContentService.createTextOutput(
    JSON.stringify({ ok: true, service: "KVJ Analytics Marks Sync" })
  ).setMimeType(ContentService.MimeType.JSON);
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);

  try {
    if (!e || !e.postData || !e.postData.contents) {
      return jsonResponse_({ ok: false, error: "Empty request body" });
    }

    const payload = JSON.parse(e.postData.contents);

    if (SECRET_TOKEN) {
      if (payload.secret !== SECRET_TOKEN) {
        return jsonResponse_({ ok: false, error: "Unauthorized" });
      }
    }

    const sheet = getOrCreateSheet_();

    const row = [
      payload.timestamp || Utilities.formatDate(new Date(), "Asia/Kolkata", "yyyy-MM-dd HH:mm:ss"),
      payload.phoneNumber ? "'" + String(payload.phoneNumber) : "",
      payload.name || "",
      payload.course || "",
      payload.topicName || "",
      payload.timeTaken || "",
      payload.mark !== undefined && payload.mark !== null ? Number(payload.mark) : "",
      payload.maximumMarks !== undefined && payload.maximumMarks !== null ? Number(payload.maximumMarks) : "",
    ];

    sheet.appendRow(row);

    return jsonResponse_({ ok: true, rowNumber: sheet.getLastRow() });
  } catch (err) {
    return jsonResponse_({ ok: false, error: String(err) });
  } finally {
    lock.releaseLock();
  }
}

function jsonResponse_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON
  );
}
