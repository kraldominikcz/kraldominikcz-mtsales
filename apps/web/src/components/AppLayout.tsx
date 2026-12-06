import { AppShell, Group, NavLink, Text, UnstyledButton } from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { Outlet, useLocation, useNavigate } from 'react-router';
import { cs } from '@mtsales/shared';
import { useMe } from '../lib/useMe';
import { AfterCallPrompt } from './AfterCallPrompt';
import { Logo } from './Logo';
import { NotificationBell } from './NotificationBell';

const NAV = [
  { to: '/', label: cs.nav.myDay },
  { to: '/zakaznici', label: cs.nav.customers },
  { to: '/obchody', label: cs.nav.deals },
  { to: '/tym', label: cs.nav.team },
  { to: '/ucet', label: cs.nav.account },
] as const;
/** Jen na počítači; na telefonu vede odkaz z Účtu. */
const SETTINGS = { to: '/nastaveni', label: cs.nav.settings } as const;

/** Počítač: menu vlevo. Telefon: lišta dole jako v aplikaci. */
export function AppLayout() {
  const mobile = useMediaQuery('(max-width: 48em)', false, { getInitialValueInEffect: false });
  const location = useLocation();
  const navigate = useNavigate();
  const { can } = useMe();
  const desktopNav = can('settings.manage') ? [...NAV, SETTINGS] : NAV;
  const isActive = (to: string) => (to === '/' ? location.pathname === '/' : location.pathname.startsWith(to));

  return (
    <AppShell
      header={{ height: 56 }}
      navbar={{ width: 220, breakpoint: 'sm', collapsed: { mobile: true } }}
      footer={mobile ? { height: 64 } : undefined}
      padding="md"
      styles={{ main: { background: 'var(--mantine-color-gray-0)' } }}
    >
      <AppShell.Header px="md">
        <Group h="100%" justify="space-between">
          <Logo />
          <NotificationBell />
        </Group>
      </AppShell.Header>

      <AppShell.Navbar p="sm">
        {desktopNav.map((item) => (
          <NavLink
            key={item.to}
            label={item.label}
            active={isActive(item.to)}
            onClick={() => navigate(item.to)}
            variant="filled"
            style={{ borderRadius: 8 }}
          />
        ))}
      </AppShell.Navbar>

      <AppShell.Main>
        <div style={{ maxWidth: 1100, margin: '0 auto' }}>
          <Outlet />
        </div>
        <AfterCallPrompt />
      </AppShell.Main>

      {mobile && (
      <AppShell.Footer style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}>
        <Group grow h="100%" gap={0}>
          {NAV.map((item) => (
            <UnstyledButton
              key={item.to}
              onClick={() => navigate(item.to)}
              aria-current={isActive(item.to) ? 'page' : undefined}
              h="100%"
              style={{ textAlign: 'center' }}
            >
              <Text size="xs" fw={700} c={isActive(item.to) ? 'brand.6' : 'dimmed'}>
                {item.label}
              </Text>
              <div
                style={{
                  margin: '4px auto 0',
                  width: 28,
                  height: 3,
                  borderRadius: 2,
                  background: isActive(item.to) ? 'var(--mantine-color-brand-6)' : 'transparent',
                }}
              />
            </UnstyledButton>
          ))}
        </Group>
      </AppShell.Footer>
      )}
    </AppShell>
  );
}
