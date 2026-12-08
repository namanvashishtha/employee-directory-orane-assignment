import { ExternalLink } from 'lucide-react';
import { Link, NavLink } from 'react-router';
import { cn } from '@/lib/utils';

const navLinkClasses = ({ isActive }: { isActive: boolean }) =>
  cn(
    'rounded-lg px-3 py-2 text-sm font-semibold transition-colors',
    isActive
      ? 'bg-brand-blue-soft text-brand-blue'
      : 'text-slate-600 hover:bg-slate-100 hover:text-brand-navy',
  );

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/95 backdrop-blur">
      <div aria-hidden="true" className="h-1 bg-linear-to-r from-[#1554e8] to-brand-violet" />
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-4 px-6">
        <Link to="/employees" className="flex items-center gap-4 rounded-md">
          <img
            src="/brand/orane-logo.png"
            alt="Orane Consulting"
            width={134}
            height={32}
            className="h-8 w-auto"
          />
          <span aria-hidden="true" className="hidden h-8 w-px bg-slate-200 sm:block" />
          <span className="hidden flex-col leading-tight sm:flex">
            <span className="text-sm font-bold text-brand-navy">Employee Directory</span>
            <span className="text-xs font-medium text-slate-500">People &amp; Departments</span>
          </span>
        </Link>

        <nav aria-label="Main" className="ml-auto flex items-center gap-1">
          <NavLink to="/employees" className={navLinkClasses}>
            Employees
          </NavLink>
          <a
            href="/api/docs"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-semibold text-slate-600 transition-colors hover:bg-slate-100 hover:text-brand-navy"
          >
            API docs
            <ExternalLink className="size-3.5" aria-hidden="true" />
            <span className="sr-only">(opens in a new tab)</span>
          </a>
        </nav>
      </div>
    </header>
  );
}
