"use client";

import type { ReactNode } from "react";
import { useId } from "react";
import { Icon, Modal } from "semantic-ui-react";

type Props = {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  /** A line under the title, e.g. what the form is for. */
  subtitle?: ReactNode;
  /** Wider sheet for forms with a preview, like bulk add. */
  wide?: boolean;
  children: ReactNode;
};

/**
 * The window every form opens in: a titled card on desktop, a bottom sheet on
 * phones. Put the form in children with a `sheet-actions` footer.
 */
export default function Sheet({ open, onClose, title, subtitle, wide, children }: Props) {
  const titleId = useId();
  return (
    <Modal
      centered={false}
      open={open}
      onClose={onClose}
      size={wide ? "large" : "small"}
      className={wide ? "task-sheet sheet-wide" : "task-sheet"}
      aria-labelledby={titleId}
    >
      <header className="sheet-head">
        <div>
          <h2 id={titleId}>{title}</h2>
          {subtitle ? <p className="sheet-subtitle">{subtitle}</p> : null}
        </div>
        <button type="button" className="icon-btn" aria-label="Close" onClick={onClose}>
          <Icon name="close" />
        </button>
      </header>
      <div className="sheet-body">{children}</div>
    </Modal>
  );
}
