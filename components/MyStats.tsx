"use client";

import { useQuery } from "@apollo/client";
import { QUERY_ME_STATS } from "@/lib/client/queries";
import { Panel, SkeletonRows } from "@/components/ui/Panel";

type Stat = { name: string; value: string };

/** Members per section, as a row of small stat tiles. */
export default function MyStats() {
  const { loading, data } = useQuery<{ myStats: Stat[] }>(QUERY_ME_STATS);
  const stats = data?.myStats ?? [];
  const total = stats.reduce((sum, stat) => sum + Number(stat.value || 0), 0);

  if (!loading && total === 0) {
    return null;
  }

  return (
    <Panel title="Members by section" badge={total ? <span className="work-chip">{total}</span> : null}>
      {loading && !data ? (
        <SkeletonRows count={1} />
      ) : (
        <div className="stat-tiles">
          {stats.map((stat) => (
            <div key={stat.name} className={Number(stat.value) ? "stat-tile" : "stat-tile is-zero"}>
              <b>{stat.value}</b>
              <span>{stat.name}</span>
            </div>
          ))}
        </div>
      )}
    </Panel>
  );
}
