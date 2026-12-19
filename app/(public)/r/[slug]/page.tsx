import type { Metadata } from "next";
import { notFound } from "next/navigation";
import ReportPage from "@/components/ReportPage";
import { findGroupBySlug } from "@/lib/tenancy";

export const dynamic = "force-dynamic";

type PageProps = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const group = await findGroupBySlug(slug);
  return group
    ? {
        title: `${group.name}: tasks and reports`,
        description: `See open tasks at ${group.name}, or report a fault or share an idea.`,
        robots: { index: false },
      }
    : { title: "Group not found" };
}

/** Landing spot for the QR code on the hall wall. */
export default async function GroupQrPage({ params }: PageProps) {
  const { slug } = await params;
  const group = await findGroupBySlug(slug);
  if (!group || group.status !== "active") {
    notFound();
  }
  return <ReportPage slug={group.slug} groupName={group.name} logoUrl={group.logoUrl ?? null} />;
}
