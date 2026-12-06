import { Center, Loader } from '@mantine/core';
import { useEffect } from 'react';
import { createBrowserRouter, Navigate, Outlet, RouterProvider } from 'react-router';
import { AppLayout } from './components/AppLayout';
import { session, useSessionStatus } from './lib/session';
import { AccountPage } from './pages/AccountPage';
import { AddCompanyPage } from './pages/customers/AddCompanyPage';
import { CompanyPage } from './pages/customers/CompanyPage';
import { CustomersPage } from './pages/customers/CustomersPage';
import { DealPage } from './pages/deals/DealPage';
import { DealsPage } from './pages/deals/DealsPage';
import { DigestPage } from './pages/DigestPage';
import { LoginPage } from './pages/LoginPage';
import { MyDayPage } from './pages/MyDayPage';
import { SettingsPage } from './pages/SettingsPage';
import { TeamPage } from './pages/TeamPage';

export function FullScreenLoader() {
  return (
    <Center h="100dvh">
      <Loader />
    </Center>
  );
}

/** Pouští dál jen přihlášené (nebo jen nepřihlášené pro /prihlaseni). */
function Guard({ signedIn }: { signedIn: boolean }) {
  const status = useSessionStatus();
  if (status === 'loading') return <FullScreenLoader />;
  if (signedIn && status !== 'signedIn') return <Navigate to="/prihlaseni" replace />;
  if (!signedIn && status === 'signedIn') return <Navigate to="/" replace />;
  return <Outlet />;
}

const router = createBrowserRouter([
  { element: <Guard signedIn={false} />, children: [{ path: '/prihlaseni', element: <LoginPage /> }] },
  {
    element: <Guard signedIn />,
    children: [
      {
        element: <AppLayout />,
        children: [
          { index: true, element: <MyDayPage /> },
          { path: '/zakaznici', element: <CustomersPage /> },
          { path: '/zakaznici/nova', element: <AddCompanyPage /> },
          { path: '/zakaznici/:id', element: <CompanyPage /> },
          { path: '/obchody', element: <DealsPage /> },
          { path: '/obchody/:id', element: <DealPage /> },
          { path: '/tym', element: <TeamPage /> },
          { path: '/nastaveni', element: <SettingsPage /> },
          { path: '/ucet', element: <AccountPage /> },
          { path: '/prehled/:id', element: <DigestPage /> },
        ],
      },
    ],
  },
  { path: '*', element: <Navigate to="/" replace /> },
]);

export function App() {
  useEffect(() => {
    void session.bootstrap();
  }, []);
  return <RouterProvider router={router} />;
}
