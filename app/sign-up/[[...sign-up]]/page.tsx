import { auth } from "@clerk/nextjs/server";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import ClerkSignUp from "@/components/ClerkSignUp";
import { safeRedirectPath } from "@/lib/safeRedirect";

export default async function SignUpPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const host = (await headers()).get("host");
  const target = safeRedirectPath(params.redirect_url, host);
  const { userId } = await auth();
  if (userId) {
    redirect(target);
  }

  return <ClerkSignUp redirectTo={target} />;
}
