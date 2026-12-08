import { Users } from 'lucide-react';
import { Link, Outlet, ScrollRestoration } from 'react-router';
import { Toaster } from 'sonner';

export function AppLayout() {
  return (
    <div className="min-h-screen">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-white focus:px-3 focus:py-2 focus:shadow"
      >
        Skip to content
      </a>
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex h-14 max-w-6xl items-center px-6">
          <Link to="/employees" className="flex items-center gap-2.5 font-semibold text-slate-900">
            <span className="flex size-7 items-center justify-center rounded-md bg-slate-900 text-white">
              <Users className="size-4" aria-hidden="true" />
            </span>
            Employee Directory
          </Link>
        </div>
      </header>
      <main id="main" className="mx-auto max-w-6xl px-6 py-8">
        <Outlet />
      </main>
      <Toaster position="top-right" richColors closeButton />
      <ScrollRestoration />
    </div>
  );
}
