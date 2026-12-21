"use client";

import { usePermissions } from "@/lib/client/usePermissions";
import AdminNav from "@/components/AdminNav";
import { EmptyState, SkeletonRows } from "@/components/ui/Panel";

/** Platform admin pages: one access check and one header for all of them. */
export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const { permissions, loading } = usePermissions();

  if (loading) {
    return (
      <section className="work-panel">
        <SkeletonRows count={3} />
      </section>
    );
  }

  if (!permissions.isPlatformAdmin) {
    return (
      <section className="work-panel">
        <EmptyState title="Platform admins only">
          These pages are for the people who run Compass. If that&apos;s you, add your sign-in email to
          GROUP_ADMIN_EMAILS (comma-separated) and redeploy.
        </EmptyState>
      </section>
    );
  }

  return (
    <>
      <AdminNav />
      {children}
    </>
  );
}
