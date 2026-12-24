import { NextResponse } from "next/server";
import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";

const isProtectedRoute = createRouteMatcher([
  "/dashboard(.*)",
  "/tasks(.*)",
  "/events(.*)",
  "/members(.*)",
  "/skills(.*)",
  "/settings(.*)",
  "/admin(.*)",
  "/feedback(.*)",
  "/go(.*)",
]);

export default clerkMiddleware(
  async (auth, req) => {
    // Signed-in people skip the marketing page and land on their tasks.
    if (req.nextUrl.pathname === "/") {
      const { userId } = await auth();
      if (userId) {
        return NextResponse.redirect(new URL("/dashboard", req.url));
      }
      return;
    }
    if (isProtectedRoute(req)) {
      await auth.protect();
    }
  },
  {
    // Relative, so sign-in stays on this deployment (preview or production)
    // even if the NEXT_PUBLIC_CLERK_SIGN_IN_URL env var is an absolute URL.
    signInUrl: "/sign-in",
    signUpUrl: "/sign-up",
  },
);

export const config = {
  matcher: [
    "/((?!_next|sw\\.js|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    "/(api|trpc)(.*)",
  ],
};
