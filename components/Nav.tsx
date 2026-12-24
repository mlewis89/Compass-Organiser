"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { UserButton, useAuth } from "@clerk/nextjs";
import { useApolloClient, useQuery } from "@apollo/client";
import { Dropdown, Icon, type SemanticICONS } from "semantic-ui-react";
import { QUERY_ADMIN_APP_FEEDBACK_COUNTS, QUERY_MY_GROUPS } from "@/lib/client/queries";
import { usePermissions } from "@/lib/client/usePermissions";
import { useGroupModules } from "@/lib/client/useGroupModules";
import type { GroupSummary } from "@/lib/client/types";
import NotificationBell from "@/components/NotificationBell";

type NavItem = {
  href: string;
  label: string;
  icon: SemanticICONS;
  match: (pathname: string) => boolean;
};

export default function Nav() {
  const pathname = usePathname();
  const router = useRouter();
  const apollo = useApolloClient();
  const { isLoaded, isSignedIn } = useAuth();
  const { permissions } = usePermissions();
  const { enabledModules } = useGroupModules();
  const { data: groupsData } = useQuery<{
    myGroups: GroupSummary[];
    activeGroup: GroupSummary | null;
  }>(QUERY_MY_GROUPS, { skip: !isLoaded || !isSignedIn });

  const signedIn = isLoaded && isSignedIn;
  const { data: feedbackCounts } = useQuery<{ adminAppFeedbackCounts: { new: number } }>(
    QUERY_ADMIN_APP_FEEDBACK_COUNTS,
    { skip: !signedIn || !permissions.isPlatformAdmin },
  );
  const newFeedback = feedbackCounts?.adminAppFeedbackCounts.new ?? 0;
  const myGroups = groupsData?.myGroups ?? [];
  const activeSlug = groupsData?.activeGroup?.slug ?? myGroups[0]?.slug ?? null;
  const activeName =
    myGroups.find((group) => group.slug === activeSlug)?.name ?? "Choose group";

  const switchGroup = async (slug: string) => {
    const response = await fetch("/api/active-group", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ slug }),
    });
    if (!response.ok) {
      return;
    }
    // Refetch everything for the new group without a full page reload.
    await apollo.resetStore();
    router.refresh();
  };

  const items: NavItem[] = signedIn
    ? [
        {
          href: "/dashboard",
          label: "Home",
          icon: "home",
          match: (p) => p === "/dashboard",
        },
        ...(enabledModules.tasks
          ? [
              {
                href: "/tasks",
                label: "Tasks",
                icon: "check square outline" as SemanticICONS,
                match: (p: string) => p.startsWith("/tasks"),
              },
            ]
          : []),
        ...(enabledModules.tasks && activeSlug
          ? [
              {
                href: `/r/${activeSlug}`,
                label: "Report",
                icon: "bullhorn" as SemanticICONS,
                match: (p: string) => p.startsWith("/r/"),
              },
            ]
          : []),
        ...(enabledModules.events
          ? [
              {
                href: "/events",
                label: "Events",
                icon: "calendar alternate outline" as SemanticICONS,
                match: (p: string) => p.startsWith("/events"),
              },
            ]
          : []),
        {
          href: "/settings",
          label: "Settings",
          icon: "setting",
          match: (p) => p.startsWith("/settings"),
        },
      ]
    : [];

  return (
    <>
      <header className="topbar">
        <div className="topbar-inner">
          <Link href={signedIn ? "/dashboard" : "/"} className="topbar-brand">
            <img src="/icons/icon-192.png" alt="" width={32} height={32} />
            <span>Compass</span>
          </Link>

          {signedIn ? (
            <nav className="topbar-links" aria-label="Main">
              {items.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  className={item.match(pathname) ? "is-active" : undefined}
                  prefetch
                >
                  {item.label}
                </Link>
              ))}
            </nav>
          ) : null}

          <div className="topbar-end">
            {signedIn ? (
              <>
                {myGroups.length > 1 ? (
                  <Dropdown
                    className="topbar-group"
                    text={activeName}
                    icon="chevron down"
                    pointing="top right"
                    aria-label="Switch group"
                  >
                    <Dropdown.Menu>
                      <Dropdown.Header content="Your groups" />
                      {myGroups.map((group) => (
                        <Dropdown.Item
                          key={group._id}
                          active={group.slug === activeSlug}
                          onClick={() => {
                            if (group.slug !== activeSlug) {
                              void switchGroup(group.slug);
                            }
                          }}
                        >
                          {group.name}
                        </Dropdown.Item>
                      ))}
                    </Dropdown.Menu>
                  </Dropdown>
                ) : myGroups.length === 1 ? (
                  <span className="topbar-group-name">{activeName}</span>
                ) : null}
                <NotificationBell showGroups={myGroups.length > 1} />
                <Link
                  href={`/feedback?from=${encodeURIComponent(pathname)}`}
                  className="topbar-icon-link"
                  aria-label="Send feedback about Compass"
                  title="Send feedback about Compass"
                >
                  <Icon name="comment alternate outline" />
                </Link>
                {permissions.isPlatformAdmin ? (
                  <Dropdown
                    className="topbar-platform"
                    trigger={
                      <span>
                        <Icon name="shield alternate" />
                        {newFeedback > 0 ? <span className="count-badge">{newFeedback}</span> : null}
                      </span>
                    }
                    icon={null}
                    pointing="top right"
                    aria-label="Platform admin"
                  >
                    <Dropdown.Menu>
                      <Dropdown.Header content="Platform" />
                      <Dropdown.Item as={Link} href="/admin/groups">
                        Groups
                      </Dropdown.Item>
                      <Dropdown.Item as={Link} href="/admin/skills">
                        Platform skills
                      </Dropdown.Item>
                      <Dropdown.Item as={Link} href="/admin/feedback">
                        App feedback{newFeedback > 0 ? ` (${newFeedback} new)` : ""}
                      </Dropdown.Item>
                    </Dropdown.Menu>
                  </Dropdown>
                ) : null}
                <UserButton />
              </>
            ) : isLoaded ? (
              <>
                <Link href="/sign-in" className="topbar-text-link">
                  Log in
                </Link>
                <Link href="/sign-up" className="btn btn-primary btn-sm">
                  Get started
                </Link>
              </>
            ) : null}
          </div>
        </div>
      </header>

      {signedIn && items.length > 0 ? (
        <nav className="tabbar" aria-label="Main">
          {items.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={item.match(pathname) ? "is-active" : undefined}
            >
              <Icon name={item.icon} />
              <span>{item.label}</span>
            </Link>
          ))}
        </nav>
      ) : null}
    </>
  );
}
