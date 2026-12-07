import type { ReactNode } from 'react';

/** Shared page header: small section label, title, optional description and actions on the right. */
export default function PageHeader({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow: string;
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-4 border-b border-dock-border/50 pb-5 md:flex-row md:items-end md:justify-between">
      <div className="space-y-1.5">
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-dock-muted">{eyebrow}</p>
        <h1 className="text-3xl font-bold tracking-tight text-white">{title}</h1>
        {description ? <p className="text-sm text-dock-muted">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
    </div>
  );
}
