"use client";

import { SignUp } from "@clerk/nextjs";

// Redirects are relative paths, so they stay on whichever deployment the
// user is on (preview or production), whatever the Clerk env vars say.
export default function ClerkSignUp({ redirectTo = "/dashboard" }: { redirectTo?: string }) {
  const keep = redirectTo === "/dashboard" ? "" : `?redirect_url=${encodeURIComponent(redirectTo)}`;
  return (
    <div className="app-container auth-container"><div className="clerk-auth-panel">
      <SignUp
        routing="path"
        path="/sign-up"
        signInUrl={`/sign-in${keep}`}
        forceRedirectUrl={redirectTo}
        signInForceRedirectUrl={redirectTo}
      />
    </div></div>
  );
}
