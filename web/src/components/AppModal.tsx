import { useEffect, useId, type ReactNode } from 'react';

interface AppModalProps {
  isOpen: boolean;
  onClose: () => void;
  title?: ReactNode;
  subtitle?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  maxWidthClassName?: string;
  closeOnBackdrop?: boolean;
}

export default function AppModal({
  isOpen,
  onClose,
  title,
  subtitle,
  children,
  footer,
  maxWidthClassName = 'max-w-2xl',
  closeOnBackdrop = true,
}: AppModalProps) {
  const titleId = useId();

  // Escape closes the dialog like a click on the backdrop (same opt-out).
  useEffect(() => {
    if (!isOpen || !closeOnBackdrop) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, closeOnBackdrop, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-md"
      onClick={closeOnBackdrop ? onClose : undefined}
      role="dialog"
      aria-modal="true"
      aria-labelledby={title ? titleId : undefined}
    >
      <div
        className={`w-full overflow-hidden rounded-[28px] border border-dock-border/70 bg-dock-card shadow-dock ${maxWidthClassName}`}
        onClick={(event) => event.stopPropagation()}
      >
        {title || subtitle ? (
          <div className="border-b border-dock-border/70 px-5 py-4">
            {subtitle ? <p className="text-xs uppercase tracking-[0.14em] text-dock-muted">{subtitle}</p> : null}
            {title ? <h3 id={titleId} className="mt-1 text-xl font-bold text-white">{title}</h3> : null}
          </div>
        ) : null}

        <div className="max-h-[78vh] overflow-auto p-5">{children}</div>

        {footer ? <div className="border-t border-dock-border/70 px-5 py-4">{footer}</div> : null}
      </div>
    </div>
  );
}
