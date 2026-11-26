import { useEffect, useState } from 'react';
import ChatWidget from './widget/ChatWidget';
import Dashboard from './staff/Dashboard';

type Route = 'widget' | 'staff';

function routeFromHash(): Route {
  return window.location.hash === '#/staff' ? 'staff' : 'widget';
}

/** Two overlapping rings: the agent and the human in the loop. */
function Mark() {
  return (
    <svg width="26" height="26" viewBox="0 0 28 28" aria-hidden="true">
      <circle cx="10.5" cy="14" r="8" fill="none" stroke="var(--color-brass)" strokeWidth="2.5" />
      <circle cx="17.5" cy="14" r="8" fill="none" stroke="var(--color-moss)" strokeWidth="2.5" />
    </svg>
  );
}

export default function App() {
  const [route, setRoute] = useState<Route>(routeFromHash);

  useEffect(() => {
    const onHash = () => setRoute(routeFromHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const tab = (active: boolean) =>
    `px-4 py-1.5 rounded-full text-sm font-medium transition-colors ${
      active ? 'bg-bone text-ink' : 'text-moss hover:text-bone'
    }`;

  return (
    <div className="min-h-screen flex flex-col">
      <header
        data-surface="dark"
        className="bg-ink px-4 sm:px-6 py-3 flex items-center justify-between gap-3"
      >
        <div className="flex items-center gap-3 min-w-0">
          <Mark />
          <div className="min-w-0">
            <h1 className="font-bold text-bone leading-tight">Support Agent</h1>
            <p className="text-xs text-moss leading-tight truncate">
              Every AI reply approved by a human — synthetic demo data
            </p>
          </div>
        </div>
        <nav className="flex gap-1 bg-felt rounded-full p-1 shrink-0" aria-label="Views">
          <a href="#/" className={tab(route === 'widget')} data-testid="nav-widget">
            Player view
          </a>
          <a href="#/staff" className={tab(route === 'staff')} data-testid="nav-staff">
            Staff console
          </a>
        </nav>
      </header>
      <main className="flex-1 flex flex-col">
        {route === 'widget' ? <ChatWidget /> : <Dashboard />}
      </main>
    </div>
  );
}
