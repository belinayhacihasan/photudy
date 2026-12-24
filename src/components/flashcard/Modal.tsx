import { useEffect, useRef, type ReactNode } from "react";
import AeroWindow from "../aero/AeroWindow";

export default function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
  }, []);
  return (
    <dialog ref={dialog} className="aero-modal" onClose={onClose} aria-label={title}>
      <AeroWindow title={title} bodyClassName="max-h-[80vh] overflow-y-auto p-4">
        {children}
      </AeroWindow>
    </dialog>
  );
}
