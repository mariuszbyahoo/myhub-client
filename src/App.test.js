import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import App from './App';

// Smoke test: App mounts and renders the MyHub shell.
//
// App does not create its own Router — index.js wraps it in a BrowserRouter. AuthProvider calls
// useNavigate() during its first render, so rendering <App /> bare throws
// "useNavigate() may be used only in the context of a <Router> component" before any assertion can
// run. The harness supplies the missing Router (MemoryRouter), exactly like index.js does.

let originalFetch;

beforeEach(() => {
  // ConsentProvider opens the cookie-consent modal when the CookieConsent cookie is absent, and MUI
  // marks the rest of the tree aria-hidden behind it. Seed the cookie so the shell is queryable —
  // the consent gate has its own coverage; this test is about App mounting.
  document.cookie = 'CookieConsent=true; path=/';

  originalFetch = global.fetch;
  // AuthProvider (/auth/isAuthenticated) and MyHubShell (/pages/nav, /Collections) fire on mount.
  // Answer every request with a miss so the smoke test never touches the network.
  global.fetch = jest.fn(() =>
    Promise.resolve({ ok: false, status: 404, json: () => Promise.resolve(null) })
  );
});

afterEach(() => {
  global.fetch = originalFetch;
  jest.clearAllMocks();
});

test('renders the app shell inside a router', async () => {
  render(
    <MemoryRouter initialEntries={['/']}>
      <App />
    </MemoryRouter>
  );

  // The shell's primary nav is rendered by Layout for every route, so it is the stable proof that
  // the tree mounted end to end (AuthProvider -> ConsentProvider -> MyHubShell -> Routes).
  expect(await screen.findByRole('navigation', { name: /primary/i })).toBeInTheDocument();
});
