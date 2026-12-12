import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";

function loadEnvLocal() {
  const envPath = path.resolve(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, "utf8").split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eqIdx = trimmed.indexOf("=");
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    let val = trimmed.slice(eqIdx + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (!process.env[key]) process.env[key] = val;
  }
}

function formatIstTimestamp(iso) {
  const date = iso ? new Date(iso) : new Date();
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  })
    .format(date)
    .replace(",", "");
}

function formatTimeTaken(startedAt, submittedAt) {
  if (!startedAt || !submittedAt) return "N/A";
  const startMs = Date.parse(startedAt);
  const endMs = Date.parse(submittedAt);
  if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs < startMs) return "N/A";

  const totalSeconds = Math.round((endMs - startMs) / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  if (hours > 0) return `${hours}h ${minutes}m ${seconds}s`;
  if (minutes > 0) return `${minutes}m ${seconds}s`;
  return `${seconds}s`;
}

async function fetchAll(db, table, select, orderBy) {
  const rows = [];
  const pageSize = 1000;
  let from = 0;

  while (true) {
    let query = db.from(table).select(select).range(from, from + pageSize - 1);
    if (orderBy) {
      query = query.order(orderBy, { ascending: true });
    }
    const { data, error } = await query;
    if (error) throw new Error(`Failed fetching ${table}: ${error.message}`);
    if (!data || data.length === 0) break;
    rows.push(...data);
    if (data.length < pageSize) break;
    from += pageSize;
  }

  return rows;
}

async function main() {
  loadEnvLocal();

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const webhookUrl = process.env.GOOGLE_SHEETS_MARKS_WEBHOOK_URL;
  const secret = process.env.GOOGLE_SHEETS_MARKS_SECRET || "";

  if (!supabaseUrl || !serviceKey) {
    throw new Error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY");
  }
  if (!webhookUrl) {
    throw new Error("Missing GOOGLE_SHEETS_MARKS_WEBHOOK_URL in .env.local");
  }

  const db = createClient(supabaseUrl, serviceKey);

  console.log("Fetching metadata and marks from Supabase...");
  const [profiles, courses, modules, lessons, mockTests, testAttempts, activityResults] = await Promise.all([
    fetchAll(db, "profiles", "id, name, phone, email"),
    fetchAll(db, "courses", "id, slug, title"),
    fetchAll(db, "modules", "id, course_id"),
    fetchAll(db, "lessons", "id, title, module_id, max_score"),
    fetchAll(db, "mock_tests", "id, title, course_id"),
    fetchAll(db, "test_attempts", "id, user_id, test_id, test_slug, score, max_score, started_at, submitted_at", "submitted_at"),
    fetchAll(db, "activity_results", "id, user_id, lesson_id, course_slug, score, max_score, submitted_at", "submitted_at"),
  ]);

  const profileMap = new Map(profiles.map((p) => [p.id, p]));
  const courseById = new Map(courses.map((c) => [c.id, c]));
  const courseBySlug = new Map(courses.map((c) => [c.slug, c]));
  const moduleById = new Map(modules.map((m) => [m.id, m]));
  const lessonById = new Map(lessons.map((l) => [l.id, l]));
  const testById = new Map(mockTests.map((t) => [t.id, t]));

  const records = [];

  for (const ta of testAttempts) {
    const profile = profileMap.get(ta.user_id);
    const test = testById.get(ta.test_id);
    const course = test ? courseById.get(test.course_id) : null;

    records.push({
      sortAt: ta.submitted_at || "",
      timestamp: formatIstTimestamp(ta.submitted_at),
      phoneNumber: profile?.phone?.trim() || "",
      name: profile?.name?.trim() || profile?.email || "Student",
      course: course?.title || "Course",
      topicName: test?.title || ta.test_slug || "Mock Test",
      timeTaken: formatTimeTaken(ta.started_at, ta.submitted_at),
      mark: Number(ta.score ?? 0),
      maximumMarks: Number(ta.max_score ?? 0),
    });
  }

  for (const ar of activityResults) {
    const profile = profileMap.get(ar.user_id);
    const lesson = lessonById.get(ar.lesson_id);
    const mod = lesson ? moduleById.get(lesson.module_id) : null;
    const course =
      (mod ? courseById.get(mod.course_id) : null) ||
      courseBySlug.get(ar.course_slug);

    records.push({
      sortAt: ar.submitted_at || "",
      timestamp: formatIstTimestamp(ar.submitted_at),
      phoneNumber: profile?.phone?.trim() || "",
      name: profile?.name?.trim() || profile?.email || "Student",
      course: course?.title || ar.course_slug || "Course",
      topicName: lesson?.title || ar.lesson_id || "Activity",
      timeTaken: "N/A",
      mark: Number(ar.score ?? 0),
      maximumMarks: Number(ar.max_score ?? lesson?.max_score ?? 100),
    });
  }

  records.sort((a, b) => String(a.sortAt).localeCompare(String(b.sortAt)));

  console.log(
    `Prepared ${records.length} rows (${testAttempts.length} test_attempts + ${activityResults.length} activity_results).`
  );

  const batchSize = 500;
  for (let i = 0; i < records.length; i += batchSize) {
    const batch = records.slice(i, i + batchSize).map(({ sortAt: _sortAt, ...row }) => row);
    const batchNum = Math.floor(i / batchSize) + 1;
    const totalBatches = Math.ceil(records.length / batchSize);

    const res = await fetch(webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        secret,
        clearExisting: i === 0,
        rows: batch,
      }),
      signal: AbortSignal.timeout(30000),
    });

    const text = await res.text();
    let json;
    try {
      json = JSON.parse(text);
    } catch {
      throw new Error(`Batch ${batchNum} returned non-JSON (${res.status}): ${text.slice(0, 200)}`);
    }

    if (!json.ok) {
      throw new Error(`Batch ${batchNum} failed: ${json.error || text}`);
    }

    if (typeof json.inserted !== "number") {
      throw new Error(
        `Apps Script is still running the single-row version (missing batch 'inserted' field). Update Code.gs and deploy a New version first.`
      );
    }

    console.log(
      `Batch ${batchNum}/${totalBatches}: inserted ${json.inserted} rows (sheet total rows: ${json.totalRows})`
    );
  }

  console.log("Backfill complete!");
}

main().catch((err) => {
  console.error("Backfill error:", err.message);
  process.exit(1);
});
