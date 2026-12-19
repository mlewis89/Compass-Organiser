"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Header, Menu, MenuItem, Segment } from "semantic-ui-react";
import { usePermissions } from "@/lib/client/usePermissions";
import { useGroupModules } from "@/lib/client/useGroupModules";

export default function GroupSettingsNav() {
  const pathname = usePathname();
  const { permissions } = usePermissions();
  const { enabledModules } = useGroupModules();

  const showUnits =
    enabledModules.tasks &&
    (permissions.canManageTasks || permissions.isPlatformAdmin);
  const showSkills =
    enabledModules.skills &&
    (permissions.canManageMembers || permissions.isPlatformAdmin);
  const showModules =
    permissions.canManageGroupModules || permissions.isPlatformAdmin;

  return (
    <Segment padded className="no-print" style={{ marginBottom: "1rem" }}>
      <Header as="h2">Group settings</Header>
      <Menu pointing secondary className="settings-tabs">
        <MenuItem
          as={Link}
          href="/settings/members"
          name="Members"
          active={pathname.startsWith("/settings/members")}
        />
        {showUnits ? (
          <MenuItem
            as={Link}
            href="/settings/units"
            name="Units"
            active={pathname.startsWith("/settings/units")}
          />
        ) : null}
        {showSkills ? (
          <MenuItem
            as={Link}
            href="/settings/skills"
            name="Skills"
            active={pathname.startsWith("/settings/skills")}
          />
        ) : null}
        {enabledModules.tasks ? (
          <MenuItem
            as={Link}
            href="/settings/qr"
            name="QR code & reports"
            active={pathname.startsWith("/settings/qr")}
          />
        ) : null}
        {showModules ? (
          <MenuItem
            as={Link}
            href="/settings/modules"
            name="Modules"
            active={pathname.startsWith("/settings/modules")}
          />
        ) : null}
      </Menu>
    </Segment>
  );
}
