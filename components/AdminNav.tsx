"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useQuery } from "@apollo/client";
import { Icon, type SemanticICONS } from "semantic-ui-react";
import { QUERY_ADMIN_APP_FEEDBACK_COUNTS } from "@/lib/client/queries";

const TABS: { href: string; label: string; icon: SemanticICONS }[] = [
  { href: "/admin/groups", label: "Groups", icon: "sitemap" },
  { href: "/admin/skills", label: "Skills", icon: "wrench" },
  { href: "/admin/feedback", label: "App feedback", icon: "comment alternate outline" },
];

/** Header and tabs shared by the platform admin pages. */
export default function AdminNav() {
  const pathname = usePathname();
  const { data } = useQuery<{ adminAppFeedbackCounts: { new: number } }>(QUERY_ADMIN_APP_FEEDBACK_COUNTS);
  const newFeedback = data?.adminAppFeedbackCounts?.new ?? 0;

  return (
    <div className="settings-head">
      <header className="page-head">
        <div>
          <h1>Platform admin</h1>
          <p>Every group on Compass, the shared skills list, and feedback about the app.</p>
        </div>
      </header>
      <nav className="settings-tabs" aria-label="Admin sections">
        {TABS.map((tab) => {
          const active = pathname.startsWith(tab.href);
          return (
            <Link
              key={tab.href}
              href={tab.href}
              className={active ? "settings-tab is-active" : "settings-tab"}
              aria-current={active ? "page" : undefined}
            >
              <Icon name={tab.icon} />
              {tab.label}
              {tab.href === "/admin/feedback" && newFeedback > 0 ? (
                <span className="count-badge">{newFeedback}</span>
              ) : null}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
