import Link from "next/link";
import { ChevronRight } from "lucide-react";
import type { ReactNode } from "react";

/** Breadcrumb header used on every workspace page (Compass-style). */
export function PageHeader({ crumbs, actions }: { crumbs: { label: ReactNode; href?: string }[]; actions?: ReactNode }) {
  return (
    <header className="flex h-10 shrink-0 items-center gap-2 border-b px-4">
      <nav className="flex min-w-0 items-center gap-1 text-[12.5px]">
        {crumbs.map((c, i) => (
          <span key={i} className="flex min-w-0 items-center gap-1">
            {i > 0 && <ChevronRight className="h-3.5 w-3.5 shrink-0 text-fg-subtle" />}
            {c.href ? (
              <Link href={c.href} className="truncate text-fg-muted hover:text-fg">{c.label}</Link>
            ) : (
              <span className="truncate font-semibold">{c.label}</span>
            )}
          </span>
        ))}
      </nav>
      <div className="ml-auto flex items-center gap-1.5">{actions}</div>
    </header>
  );
}
