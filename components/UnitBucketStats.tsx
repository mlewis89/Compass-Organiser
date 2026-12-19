"use client";

import Link from "next/link";
import { useQuery } from "@apollo/client";
import { QUERY_UNIT_BUCKETS } from "@/lib/client/queries";
import type { UnitBucket } from "@/lib/client/types";
import { Panel, SkeletonRows } from "@/components/ui/Panel";

/** How much of each unit's work has someone on it, as progress bars. */
export default function UnitBucketStats() {
  const { loading, data } = useQuery<{ unitBuckets: UnitBucket[] }>(QUERY_UNIT_BUCKETS);
  const buckets = (data?.unitBuckets ?? []).filter((bucket) => bucket.total > 0);

  if (!loading && buckets.length === 0) {
    return null;
  }

  return (
    <Panel title="Units" action={<Link href="/tasks" className="work-link">Open tasks</Link>}>
      {loading && !data ? (
        <SkeletonRows count={2} />
      ) : (
        <ul className="unit-progress">
          {buckets.map((bucket) => {
            const share = bucket.total ? bucket.allocated / bucket.total : 0;
            return (
              <li key={bucket.unit._id}>
                <span className="unit-progress-top">
                  <b>{bucket.unit.name}</b>
                  <span>
                    {bucket.allocated} of {bucket.total} taken
                  </span>
                </span>
                <span
                  className="meter"
                  role="meter"
                  aria-valuemin={0}
                  aria-valuemax={bucket.total}
                  aria-valuenow={bucket.allocated}
                  aria-label={`${bucket.unit.name}: ${bucket.allocated} of ${bucket.total} tasks have someone on them`}
                >
                  <span
                    className={share >= 1 ? "is-full" : share < 0.5 ? "is-low" : undefined}
                    style={{ width: `${Math.round(share * 100)}%` }}
                  />
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}
