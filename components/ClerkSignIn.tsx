"use client";

import { SignIn } from "@clerk/nextjs";

export default function ClerkSignIn() {
  return (
    <div className="app-container auth-container"><div className="clerk-auth-panel">
      <SignIn
        routing="path"
        path="/sign-in"
        signUpUrl="/sign-up"
        forceRedirectUrl="/dashboard"
        signUpForceRedirectUrl="/dashboard"
      />
    </div></div>
  );
}
