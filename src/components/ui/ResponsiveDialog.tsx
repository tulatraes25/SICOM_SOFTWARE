import { useEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

interface ResponsiveDialogProps {
  label: string;
  busy?: boolean;
  onDismiss: () => void;
  children: ReactNode;
}

/**
 * Native top-layer dialog: independent of the dashboard's scroll container.
 * The content should be a flex column with a scrolling body and fixed actions.
 * Native modal semantics trap focus and stop touches reaching the page below.
 */
export default function ResponsiveDialog({ label, busy = false, onDismiss, children }: ResponsiveDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const trigger = document.activeElement as HTMLElement | null;
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', ''); // Compatibility with renderers lacking native dialog.
    return () => {
      if (dialog.open && typeof dialog.close === 'function') dialog.close();
      else dialog.removeAttribute('open');
      if (trigger?.isConnected) trigger.focus({ preventScroll: true });
    };
  }, []);

  return createPortal(
    <dialog
      ref={ref}
      aria-label={label}
      aria-modal="true"
      onCancel={event => {
        event.preventDefault();
        if (!busy) onDismiss();
      }}
      className="sicom-responsive-dialog fixed inset-0 z-60 m-auto w-[calc(100%-1.5rem)] max-w-xl overflow-hidden rounded-xl border border-gray-200 bg-white p-0 text-gray-900 shadow-xl backdrop:bg-black/50 open:flex open:flex-col"
    >
      {children}
    </dialog>,
    document.body,
  );
}
