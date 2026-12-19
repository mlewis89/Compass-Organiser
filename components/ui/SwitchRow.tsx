"use client";

import { useId } from "react";

type Props = {
  label: string;
  description?: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
};

/** A settings row: label and help text on the left, a switch on the right. */
export default function SwitchRow({ label, description, checked, disabled, onChange }: Props) {
  const id = useId();
  return (
    <div className="switch-row">
      <div className="switch-row-text">
        <label htmlFor={id}>{label}</label>
        {description ? <p id={`${id}-desc`}>{description}</p> : null}
      </div>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        aria-describedby={description ? `${id}-desc` : undefined}
        disabled={disabled}
        className={checked ? "switch is-on" : "switch"}
        onClick={() => onChange(!checked)}
      >
        <span />
      </button>
    </div>
  );
}
