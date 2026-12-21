"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon, type SemanticICONS } from "semantic-ui-react";
import { usePermissions } from "@/lib/client/usePermissions";
import { useGroupModules } from "@/lib/client/useGroupModules";

type Tab = { href: string; label: string; icon: SemanticICONS; show: boolean };

/** Settings header with scrollable tabs, like Notion's or Linear's settings. */
export default function GroupSettingsNav() {
  const pathname = usePathname();
  const { permissions } = usePermissions();
  const { enabledModules, activeGroup } = useGroupModules();

  const tabs: Tab[] = [
    { href: "/settings/members", label: "Members", icon: "users", show: true },
    {
      href: "/settings/units",
      label: "Units",
      icon: "sitemap",
      show: Boolean(enabledModules.tasks && (permissions.canManageTasks || permissions.isPlatformAdmin)),
    },
    {
      href: "/settings/skills",
      label: "Skills",
      icon: "wrench",
      show: Boolean(enabledModules.skills && (permissions.canManageMembers || permissions.isPlatformAdmin)),
    },
    {
      href: "/settings/qr",
      label: "QR code & reports",
      icon: "qrcode",
      show: Boolean(enabledModules.tasks),
    },
    {
      href: "/settings/modules",
      label: "Features",
      icon: "toggle on",
      show: Boolean(permissions.canManageGroupModules || permissions.isPlatformAdmin),
    },
  ];

  return (
    <div className="settings-head no-print">
      <header className="page-head">
        <div>
          <h1>Settings</h1>
          {activeGroup?.name ? <p>{activeGroup.name}</p> : null}
        </div>
      </header>
      <nav className="settings-tabs" aria-label="Settings sections">
        {tabs
          .filter((tab) => tab.show)
          .map((tab) => {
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
              </Link>
            );
          })}
      </nav>
    </div>
  );
}
