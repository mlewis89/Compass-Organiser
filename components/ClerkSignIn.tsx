"use client";

import { SignIn } from "@clerk/nextjs";

// Redirects are relative paths, so they stay on whichever deployment the
// user is on (preview or production), whatever the Clerk env vars say.
export default function ClerkSignIn({ redirectTo = "/dashboard" }: { redirectTo?: string }) {
  const keep = redirectTo === "/dashboard" ? "" : `?redirect_url=${encodeURIComponent(redirectTo)}`;
  return (
    <div className="app-container auth-container"><div className="clerk-auth-panel">
      <SignIn
        routing="path"
        path="/sign-in"
        signUpUrl={`/sign-up${keep}`}
        forceRedirectUrl={redirectTo}
        signUpForceRedirectUrl={redirectTo}
      />
    </div></div>
  );
}
