import AuthGuard from "@/components/AuthGuard";

/** Signed-in pages that don't need an active group (e.g. app feedback). */
export default function SignedInLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="app-container">
      <AuthGuard>{children}</AuthGuard>
    </div>
  );
}
