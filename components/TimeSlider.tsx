"use client";

import { useMutation, useQuery } from "@apollo/client";
import { Icon } from "semantic-ui-react";
import { QUERY_ME_TIME } from "@/lib/client/queries";
import { UPDATE_ME_TIME } from "@/lib/client/mutations";
import { useCompassContext } from "@/lib/client/CompassContext";
import { UPDATE_TIME_AVAILABLE } from "@/lib/client/actions";
import { Panel } from "@/components/ui/Panel";

const MAX = 10;

function describe(value: number) {
  if (value === 0) {
    return "Taking a break. You won't be suggested anything new.";
  }
  if (value <= 2) {
    return "A light load: one or two things at a time.";
  }
  if (value <= 5) {
    return "A steady load. Good for most volunteers.";
  }
  return "A big load. Thank you!";
}

/** How many open tasks the member is happy to hold at once, as a stepper. */
export default function TimeSlider() {
  const [state, dispatch] = useCompassContext();
  const { loading } = useQuery<{ me: { taskAvailabity: number } }>(QUERY_ME_TIME, {
    onCompleted: (result) => {
      dispatch({ type: UPDATE_TIME_AVAILABLE, payload: result.me.taskAvailabity });
    },
  });
  const [saveUserTime] = useMutation(UPDATE_ME_TIME, {
    refetchQueries: ["MyWork", "MyCapacity", "OpenTasksAllGroups"],
  });
  const value = state.TimeAvailable === "" ? 0 : Number(state.TimeAvailable);

  const set = (next: number) => {
    const clamped = Math.max(0, Math.min(MAX, next));
    if (clamped === value) {
      return;
    }
    dispatch({ type: UPDATE_TIME_AVAILABLE, payload: String(clamped) });
    void saveUserTime({ variables: { taskAvailabity: clamped } });
  };

  return (
    <div id="availability">
      <Panel title="My availability">
        {loading && state.TimeAvailable === "" ? (
          <div className="task-skeletons">
            <span />
          </div>
        ) : (
          <>
            <div className="stepper" role="group" aria-label="Tasks at a time">
              <button
                type="button"
                aria-label="Fewer tasks"
                disabled={value <= 0}
                onClick={() => set(value - 1)}
              >
                <Icon name="minus" />
              </button>
              <output aria-live="polite">
                <b>{value}</b>
                <span>task{value === 1 ? "" : "s"} at a time</span>
              </output>
              <button
                type="button"
                aria-label="More tasks"
                disabled={value >= MAX}
                onClick={() => set(value + 1)}
              >
                <Icon name="plus" />
              </button>
            </div>
            <p className="work-muted stepper-note">{describe(value)}</p>
          </>
        )}
      </Panel>
    </div>
  );
}
