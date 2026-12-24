import { QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider } from '@tanstack/react-router';
import type { User } from 'firebase/auth';
import { AuthContext, type AuthContextValue } from '../contexts/AuthContext';
import { startDemo } from '../lib/demo/start';
import { queryClient } from '../lib/queryClient';
import { router } from '../router';

startDemo();

const notInDemo = async () => {
  throw new Error('There is no signing in during the demo.');
};

const visitor: AuthContextValue = {
  user: { uid: 'demo', displayName: 'Demo visitor', email: null, photoURL: null, providerData: [] } as unknown as User,
  loading: false,
  signInWithGoogle: notInDemo,
  signInWithGitHub: notInDemo,
  signInWithEmail: notInDemo,
  signUpWithEmail: notInDemo,
  resetPassword: notInDemo,
  signOut: async () => window.location.assign('/'),
};

/** The signed-in app, with a stand-in user and API. */
export default function DemoApp() {
  return (
    <AuthContext.Provider value={visitor}>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </AuthContext.Provider>
  );
}
