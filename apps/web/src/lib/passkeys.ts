import { browserSupportsWebAuthn, startAuthentication, startRegistration } from '@simplewebauthn/browser';
import { notifications } from '@mantine/notifications';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { cs } from '@mtsales/shared';
import { errorMessage, trpcClient, useTRPC } from './trpc';

type StartRegistrationOptions = Parameters<typeof startRegistration>[0]['optionsJSON'];
type StartAuthenticationOptions = Parameters<typeof startAuthentication>[0]['optionsJSON'];

/** Odpověď prohlížeče → tvar pro API (stejná data, jen obecnější typ). */
function toWire(r: {
  id: string;
  rawId: string;
  response: object;
  clientExtensionResults: object;
  authenticatorAttachment?: string | null;
}) {
  return {
    id: r.id,
    rawId: r.rawId,
    type: 'public-key' as const,
    response: { ...r.response } as Record<string, unknown>,
    clientExtensionResults: { ...r.clientExtensionResults } as Record<string, unknown>,
    authenticatorAttachment: r.authenticatorAttachment ?? undefined,
  };
}

/** Uživatel zavřel systémové okno Face ID / otisku – nejde o chybu. */
export const isCancelled = (e: unknown) => e instanceof Error && (e.name === 'NotAllowedError' || e.name === 'AbortError');

/** Má zařízení vestavěné ověření (Face ID, Touch ID, Windows Hello)? */
export function usePlatformAuthenticator(): boolean | null {
  const [available, setAvailable] = useState<boolean | null>(null);
  useEffect(() => {
    if (!browserSupportsWebAuthn()) return setAvailable(false);
    PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()
      .then(setAvailable)
      .catch(() => setAvailable(false));
  }, []);
  return available;
}

export const passkeysSupported = () => browserSupportsWebAuthn();

/** Přihlášení passkey: výzva ze serveru → systémové okno Face ID / otisku → ověření na serveru. */
export async function loginWithPasskey(deviceName: string) {
  const { options, token } = await trpcClient.auth.passkeyLoginOptions.mutate();
  const response = await startAuthentication({ optionsJSON: options as StartAuthenticationOptions });
  return trpcClient.auth.passkeyLogin.mutate({ token, response: toWire(response), deviceName });
}

/** Zapnutí passkey na tomto zařízení (přihlášený uživatel). */
export function useRegisterPasskey(deviceName: string) {
  const trpc = useTRPC();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const { options, token } = await trpcClient.passkeys.registrationOptions.mutate();
      const response = await startRegistration({ optionsJSON: options as StartRegistrationOptions });
      return trpcClient.passkeys.register.mutate({
        token,
        response: toWire(response),
        deviceName,
      });
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: trpc.passkeys.list.queryKey() });
      notifications.show({ color: 'green', message: cs.auth.passkeyAdded });
    },
    onError: (e) => {
      if (isCancelled(e)) return;
      // Zařízení už passkey má (excludeCredentials) → InvalidStateError
      const message = e instanceof Error && e.name === 'InvalidStateError'
        ? 'Na tomto zařízení už je přihlášení otiskem / Face ID zapnuté.'
        : errorMessage(e);
      notifications.show({ color: 'red', message });
    },
  });
}
