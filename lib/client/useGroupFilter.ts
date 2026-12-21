"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useApolloClient } from "@apollo/client";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useGroupModules } from "@/lib/client/useGroupModules";
import { expandEnabledModules } from "@/lib/groupModules";

const STORAGE_KEY = "compass-group-filter";

/**
 * Which organisation the dashboard shows tasks for: one group's slug, or
 * null for all of them. `?group=slug` in the URL wins (QR codes use it), then
 * the last choice this session.
 *
 * Choosing a group also makes it the active group, so notices, events and
 * leader panels on the same page match the tasks.
 */
export function useGroupFilter() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const apollo = useApolloClient();
  const { myGroups, activeGroup, loading } = useGroupModules();

  const taskGroups = useMemo(
    () => myGroups.filter((group) => expandEnabledModules(group.enabledModules ?? {}).tasks),
    [myGroups],
  );

  const fromUrl = searchParams.get("group");
  const [stored, setStored] = useState<string | null>(null);
  useEffect(() => {
    try {
      setStored(window.sessionStorage.getItem(STORAGE_KEY));
    } catch {
      setStored(null);
    }
  }, []);

  const wanted = fromUrl ?? stored;
  // Ignore a slug the user can't work in (old link, left the group, typo).
  const selected =
    wanted && taskGroups.some((group) => group.slug === wanted) ? wanted : null;

  const makeActive = useCallback(
    async (slug: string) => {
      const response = await fetch("/api/active-group", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slug }),
      });
      if (response.ok) {
        await apollo.resetStore().catch(() => undefined);
        router.refresh();
      }
    },
    [apollo, router],
  );

  // A shared link or QR code can name a group that isn't the active one yet.
  // Try each slug once, so a failed switch can't loop.
  const attempted = useRef<string | null>(null);
  useEffect(() => {
    if (
      !loading &&
      selected &&
      activeGroup &&
      activeGroup.slug !== selected &&
      attempted.current !== selected
    ) {
      attempted.current = selected;
      void makeActive(selected);
    }
  }, [loading, selected, activeGroup, makeActive]);

  const select = useCallback(
    (slug: string | null) => {
      try {
        if (slug) window.sessionStorage.setItem(STORAGE_KEY, slug);
        else window.sessionStorage.removeItem(STORAGE_KEY);
      } catch {
        // Private mode: the URL still carries the choice.
      }
      setStored(slug);
      const params = new URLSearchParams(searchParams.toString());
      if (slug) params.set("group", slug);
      else params.delete("group");
      const query = params.toString();
      router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
    },
    [pathname, router, searchParams],
  );

  const selectedGroup = taskGroups.find((group) => group.slug === selected) ?? null;
  return { groups: taskGroups, selected, selectedGroup, select };
}
