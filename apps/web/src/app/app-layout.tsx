import { Outlet, ScrollRestoration } from 'react-router';
import { Toaster } from 'sonner';
import { SiteFooter } from './site-footer';
import { SiteHeader } from './site-header';

export function AppLayout() {
  return (
    <div className="flex min-h-screen flex-col">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-white focus:px-3 focus:py-2 focus:shadow"
      >
        Skip to content
      </a>
      <SiteHeader />
      <main id="main" className="mx-auto w-full max-w-6xl flex-1 px-6 py-8">
        <Outlet />
      </main>
      <SiteFooter />
      <Toaster position="top-right" richColors closeButton />
      {/* Key by path: every fresh page load shares the key "default", which would make a
          newly opened page inherit the previous page's scroll position. */}
      <ScrollRestoration getKey={(location) => location.pathname} />
    </div>
  );
}
