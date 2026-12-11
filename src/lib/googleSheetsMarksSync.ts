import type { SupabaseClient } from "@supabase/supabase-js";

export interface SyncMarksInput {
  db: SupabaseClient;
  userId: string;
  fallbackName?: string | null;
  fallbackEmail?: string | null;
  course: string;
  topicName: string;
  startedAt?: string | null;
  submittedAt?: string | null;
  timeTakenText?: string | null;
  mark: number;
  maximumMarks: number;
}

/** Format elapsed duration between two ISO timestamps as e.g. "4m 18s". */
export function formatTimeTaken(startedAt?: string | null, submittedAt?: string | null): string {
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

function formatIstTimestamp(iso?: string | null): string {
  const date = iso ? new Date(iso) : new Date();
  if (Number.isNaN(date.getTime())) return new Date().toISOString();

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

/**
 * Push an updated student mark to the Google Apps Script Web App.
 * Runs best-effort with a 4s timeout and never throws or retries blindly.
 */
export async function syncMarksToGoogleSheet(input: SyncMarksInput): Promise<void> {
  const webhookUrl = process.env.GOOGLE_SHEETS_MARKS_WEBHOOK_URL;
  if (!webhookUrl) return;

  try {
    const { data: profile } = await input.db
      .from("profiles")
      .select("name, phone, email")
      .eq("id", input.userId)
      .maybeSingle();

    const studentName =
      profile?.name?.trim() ||
      input.fallbackName?.trim() ||
      profile?.email ||
      input.fallbackEmail ||
      "Student";

    const phoneNumber = profile?.phone?.trim() || "";
    const timestamp = formatIstTimestamp(input.submittedAt);
    const timeTaken =
      input.timeTakenText || formatTimeTaken(input.startedAt, input.submittedAt);

    const payload = {
      secret: process.env.GOOGLE_SHEETS_MARKS_SECRET || "",
      timestamp,
      phoneNumber,
      name: studentName,
      course: input.course,
      topicName: input.topicName,
      timeTaken,
      mark: input.mark,
      maximumMarks: input.maximumMarks,
    };

    const res = await fetch(webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(4000),
    });

    if (!res.ok) {
      console.warn(`[GoogleSheetsSync] Webhook returned HTTP ${res.status}`);
    }
  } catch (err) {
    console.warn("[GoogleSheetsSync] Non-blocking sync skipped:", err instanceof Error ? err.message : err);
  }
}
