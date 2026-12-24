import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { tasks } from "@/db/schema";
import { getDb } from "@/lib/db";
import { syncUserFromClerk } from "@/lib/auth/syncUser";
import { isPlatformAdmin } from "@/lib/authz";
import { findGroupById, hasActiveMembership, setActiveGroupCookie } from "@/lib/tenancy";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Where a notification points: switches to the task's group, then opens the
 * task on the Tasks page. Falls back to the dashboard if it's gone.
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const home = new URL("/dashboard", req.url);
  if (!UUID_RE.test(id)) return NextResponse.redirect(home);

  const user = await syncUserFromClerk();
  if (!user) return NextResponse.redirect(new URL(`/sign-in?redirect_url=${encodeURIComponent(`/go/task/${id}`)}`, req.url));

  const [task] = await getDb()
    .select({ id: tasks.id, groupId: tasks.groupId })
    .from(tasks)
    .where(eq(tasks.id, id.toLowerCase()))
    .limit(1);
  if (!task) return NextResponse.redirect(home);

  const allowed = isPlatformAdmin(user.email) || (await hasActiveMembership(user._id, task.groupId));
  if (!allowed) return NextResponse.redirect(home);

  const group = await findGroupById(task.groupId);
  if (group?.slug) await setActiveGroupCookie(group.slug);
  return NextResponse.redirect(new URL(`/tasks?task=${task.id}`, req.url));
}
