import { QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider } from '@tanstack/react-router';
import { lazy, Suspense, useEffect, useRef } from 'react';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { isDemo } from './lib/demo/isDemo';
import { queryClient } from './lib/queryClient';
import { publicRouter } from './publicRouter';
import { router } from './router';

// Loaded on its own, so nobody else downloads it.
const DemoApp = lazy(() => import('./components/DemoApp'));

/** Full-screen splash shown until Firebase reports the initial auth state, or the demo has loaded. */
function AuthLoadingSplash() {
  return (
    <div className="min-h-dvh flex items-center justify-center bg-vinyl-950">
      <span className="relative h-10 w-10 animate-spin rounded-full border-4 border-white/15 border-t-vinyl-accent" />
    </div>
  );
}

function Gate() {
  const { user, loading } = useAuth();

  // Server data is per-user; cached queries must never survive an account
  // switch (or linger after sign-out) on a shared device.
  const previousUid = useRef<string | null>(null);
  useEffect(() => {
    const uid = user?.uid ?? null;
    if (previousUid.current !== null && previousUid.current !== uid) {
      queryClient.clear();
    }
    previousUid.current = uid;
  }, [user?.uid]);

  if (loading) return <AuthLoadingSplash />;
  // Two separate routers: publicRouter owns /, /login, /signup for signed-out
  // visitors; router (router.tsx) owns the app for signed-in users. Each
  // tree's notFoundComponent bounces to / if the browser URL still belongs
  // to the other tree right after a sign-in/sign-out transition.
  if (!user) return <RouterProvider router={publicRouter} />;
  return <RouterProvider router={router} />;
}

export default function App() {
  if (isDemo) {
    return (
      <Suspense fallback={<AuthLoadingSplash />}>
        <DemoApp />
      </Suspense>
    );
  }
  return (
    <AuthProvider>
      <QueryClientProvider client={queryClient}>
        <Gate />
      </QueryClientProvider>
    </AuthProvider>
  );
}
