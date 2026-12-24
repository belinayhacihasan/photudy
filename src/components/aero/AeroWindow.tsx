import type { ReactNode } from "react";

interface Props {
  title: string;
  icon?: ReactNode;
  className?: string;
  bodyClassName?: string;
  children: ReactNode;
}

export default function AeroWindow({ title, icon, className = "", bodyClassName = "p-4", children }: Props) {
  return (
    <section aria-label={title} className={`aero-window ${className}`}>
      <header className="aero-title">
        {icon}
        <h2 className="min-w-0 flex-1 truncate">{title}</h2>
        {/* Süs: tek pencereli uygulamada küçültme/kapatma yok. */}
        <span aria-hidden className="flex gap-0.5 select-none">
          <span className="aero-ctl">–</span>
          <span className="aero-ctl">□</span>
          <span className="aero-ctl aero-ctl-close">×</span>
        </span>
      </header>
      <div className={`aero-body ${bodyClassName}`}>{children}</div>
    </section>
  );
}
