import { Link } from 'react-router';
import packageJson from '../../package.json';

interface FooterLink {
  label: string;
  to: string;
  external?: boolean;
}

const columns: Array<{ title: string; links: FooterLink[] }> = [
  {
    title: 'Directory',
    links: [
      { label: 'All employees', to: '/employees' },
      { label: 'Active employees', to: '/employees?status=ACTIVE' },
      { label: 'Add employee', to: '/employees/new' },
    ],
  },
  {
    title: 'Developers',
    links: [
      { label: 'API documentation', to: '/api/docs', external: true },
      { label: 'OpenAPI specification', to: '/api/openapi.json', external: true },
      { label: 'System health', to: '/api/health', external: true },
    ],
  },
];

export function SiteFooter() {
  return (
    <footer className="mt-16 bg-brand-footer text-slate-300">
      <div className="mx-auto grid max-w-6xl gap-10 px-6 py-12 md:grid-cols-[1.6fr_1fr_1fr]">
        <div>
          {/* White version of the logo for the dark background, as on oraneconsulting.com. */}
          <img
            src="/brand/orane-logo.png"
            alt="Orane Consulting"
            width={134}
            height={32}
            className="h-8 w-auto brightness-0 invert"
          />
          <p className="mt-4 max-w-xs text-sm leading-relaxed text-slate-400">
            Employee Directory: find, add and maintain employee records across every department.
          </p>
        </div>

        {columns.map((column) => (
          <div key={column.title}>
            <h2 className="text-sm font-semibold text-white">{column.title}</h2>
            <ul className="mt-4 space-y-2.5 text-sm">
              {column.links.map((link) => (
                <li key={link.label}>
                  {link.external ? (
                    <a
                      href={link.to}
                      target="_blank"
                      rel="noreferrer"
                      className="text-slate-400 transition-colors hover:text-white"
                    >
                      {link.label}
                    </a>
                  ) : (
                    <Link
                      to={link.to}
                      className="text-slate-400 transition-colors hover:text-white"
                    >
                      {link.label}
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>

      <div className="border-t border-white/10">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 px-6 py-5 text-xs text-slate-400 sm:flex-row sm:items-center sm:justify-between">
          <p>
            Employee Directory · Built by Naman Vashishtha as a technical assessment for Orane
            Consulting.
          </p>
          <p>Version {packageJson.version}</p>
        </div>
      </div>
    </footer>
  );
}
