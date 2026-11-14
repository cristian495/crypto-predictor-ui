'use client';

import { Link, useLocation } from 'react-router-dom';

type NavItem = {
  to: string;
  label: string;
  /** Color de acento de la pestaña activa. */
  accent: 'slate' | 'sky' | 'rose';
};

const ITEMS: NavItem[] = [
  { to: '/', label: 'Detector (S/R)', accent: 'slate' },
  { to: '/strategies/buy-the-dip', label: 'Buy-the-Dip · LONG', accent: 'sky' },
  { to: '/strategies/downtrend-breakout', label: 'Downtrend · SHORT', accent: 'rose' },
];

const ACTIVE: Record<NavItem['accent'], string> = {
  slate: 'border-slate-300 bg-slate-200/15 text-slate-100',
  sky: 'border-sky-400 bg-sky-500/20 text-sky-100',
  rose: 'border-rose-400 bg-rose-500/20 text-rose-100',
};

const IDLE = 'border-slate-700 bg-slate-950/40 text-slate-300 hover:border-slate-500';

/**
 * Barra de navegación compartida entre las páginas. Resalta la ruta activa.
 * Se coloca al inicio de cada página (home, buy-the-dip, downtrend-breakout).
 */
export function AppNav() {
  const { pathname } = useLocation();

  return (
    <nav className="mb-4 flex flex-wrap items-center gap-2 border-b border-slate-800 pb-3">
      <span className="mr-1 text-xs font-semibold uppercase tracking-wide text-slate-500">
        Predictor
      </span>
      {ITEMS.map((item) => {
        const isActive = item.to === '/' ? pathname === '/' : pathname.startsWith(item.to);
        return (
          <Link
            key={item.to}
            to={item.to}
            className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
              isActive ? ACTIVE[item.accent] : IDLE
            }`}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
