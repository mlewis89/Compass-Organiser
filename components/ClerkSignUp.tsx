"use client";

import { SignUp } from "@clerk/nextjs";

export default function ClerkSignUp() {
  return (
    <div className="app-container auth-container"><div className="clerk-auth-panel">
      <SignUp
        routing="path"
        path="/sign-up"
        signInUrl="/sign-in"
        forceRedirectUrl="/dashboard"
        signInForceRedirectUrl="/dashboard"
      />
    </div></div>
  );
}
