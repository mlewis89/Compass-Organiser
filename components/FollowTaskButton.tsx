"use client";

import { useMutation, useQuery } from "@apollo/client";
import { Icon } from "semantic-ui-react";
import { QUERY_TASK_FOLLOW } from "@/lib/client/queries";
import { SET_TASK_FOLLOWING } from "@/lib/client/mutations";

type Follow = { taskId: string; following: boolean; reason: string | null };

const REASON: Record<string, string> = {
  onTask: "because you're on it",
  created: "because you added it",
  reported: "because you reported it",
};

/** Follow / mute a task's notifications. */
export default function FollowTaskButton({ taskId }: { taskId: string }) {
  const { data } = useQuery<{ taskFollow: Follow }>(QUERY_TASK_FOLLOW, { variables: { taskId } });
  const [setFollowing, { loading }] = useMutation(SET_TASK_FOLLOWING);
  const state = data?.taskFollow;
  if (!state) return null;
  const next = !state.following;
  const hint = state.following
    ? state.reason
      ? `You'll hear about changes ${REASON[state.reason] ?? ""}`.trim()
      : "You'll hear about changes"
    : "Get notified when this changes";
  return (
    <button
      type="button"
      className={state.following ? "follow-btn is-on" : "follow-btn"}
      aria-pressed={state.following}
      title={hint}
      disabled={loading}
      onClick={() =>
        void setFollowing({
          variables: { taskId, following: next },
          optimisticResponse: { setTaskFollowing: { __typename: "TaskFollow", ...state, following: next } },
        })
      }
    >
      <Icon name={state.following ? "bell" : "bell slash outline"} />
      {state.following ? "Following" : "Follow"}
    </button>
  );
}
