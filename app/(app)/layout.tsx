import AuthGuard from "@/components/AuthGuard";
import RequireActiveGroup from "@/components/RequireActiveGroup";

export default function AppSectionLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="app-container">
      <AuthGuard>
        <RequireActiveGroup>{children}</RequireActiveGroup>
      </AuthGuard>
    </div>
  );
}
