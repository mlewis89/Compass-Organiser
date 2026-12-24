import { sendNotification, setVapidDetails } from "web-push";
import { eq, inArray } from "drizzle-orm";
import { pushSubscriptions } from "@/db/schema";
import { getDb } from "@/lib/db";

/**
 * Web Push needs a VAPID key pair in the environment:
 *   VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY and (optionally) VAPID_SUBJECT,
 *   e.g. "mailto:you@example.org".
 * Without them the bell still works; phones just don't get pinged.
 */
export function vapidPublicKey(): string | null {
  return process.env.VAPID_PUBLIC_KEY?.trim() || null;
}

let configured: boolean | null = null;

function ensureConfigured(): boolean {
  if (configured !== null) return configured;
  const publicKey = vapidPublicKey();
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim();
  if (!publicKey || !privateKey) {
    configured = false;
    return false;
  }
  try {
    setVapidDetails(
      process.env.VAPID_SUBJECT?.trim() || "mailto:notifications@compass.invalid",
      publicKey,
      privateKey,
    );
    configured = true;
  } catch (error) {
    console.error("[push] VAPID keys are invalid", error);
    configured = false;
  }
  return configured;
}

export function pushConfigured() {
  return ensureConfigured();
}

export type PushPayload = {
  title: string;
  body: string;
  url: string;
  tag?: string;
  badge?: number;
};

/** Send to every device each person has. Dead subscriptions are removed. */
export async function sendPush(messages: { userId: string; payload: PushPayload }[]) {
  if (messages.length === 0 || !ensureConfigured()) return;
  const db = getDb();
  const userIds = [...new Set(messages.map((m) => m.userId))];
  const subs = await db
    .select()
    .from(pushSubscriptions)
    .where(inArray(pushSubscriptions.userId, userIds));
  if (subs.length === 0) return;

  const gone: string[] = [];
  await Promise.all(
    messages.flatMap(({ userId, payload }) =>
      subs
        .filter((sub) => sub.userId === userId)
        .map(async (sub) => {
          try {
            await sendNotification(
              { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
              JSON.stringify(payload),
              { TTL: 60 * 60 * 24, urgency: "normal" },
            );
          } catch (error) {
            const status = (error as { statusCode?: number }).statusCode;
            if (status === 404 || status === 410) gone.push(sub.id);
            else console.error("[push] send failed", status ?? error);
          }
        }),
    ),
  );
  for (const id of gone) {
    await db.delete(pushSubscriptions).where(eq(pushSubscriptions.id, id));
  }
}
