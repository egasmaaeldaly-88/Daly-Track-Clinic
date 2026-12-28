import '@fontsource/ibm-plex-sans-arabic/400.css';
import '@fontsource/ibm-plex-sans-arabic/700.css';
import { QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, RouterProvider } from 'react-router';
import { RequestError } from '../api';
import '../i18n';
import { App } from './App';
import './styles.css';

const client: QueryClient = new QueryClient({
  queryCache: new QueryCache({
    // An expired session anywhere sends the user back to sign in.
    onError: (error, query) => {
      if (error instanceof RequestError && error.status === 401 && query.queryKey[0] !== 'me') {
        // Data stays on screen; App asks to sign in above it.
        void client.invalidateQueries({ queryKey: ['me'] });
      }
    },
  }),
  defaultOptions: { queries: { retry: false } },
});

// A data router, so the exam screen can block navigation.
const router = createBrowserRouter([{ path: '*', element: <App /> }]);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  </StrictMode>,
);
