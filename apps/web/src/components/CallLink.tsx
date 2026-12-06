import { Anchor, type AnchorProps } from '@mantine/core';
import { useMutation } from '@tanstack/react-query';
import { formatPhone } from '@mtsales/shared';
import { callTracker } from '../lib/callTracker';
import { useTRPC } from '../lib/trpc';

/**
 * Telefonní číslo, které po kliknutí vytočí hovor a zaznamená ho (SPEC 6.6).
 * Kdo firmu nesmí upravovat (nemůže zapsat aktivitu), dostane obyčejný odkaz tel:.
 */
export function CallLink(props: { phone: string; companyId: string; contactId?: string | null; canLog: boolean } & AnchorProps) {
  const { phone, companyId, contactId = null, canLog, ...rest } = props;
  const trpc = useTRPC();
  const start = useMutation(trpc.calls.start.mutationOptions({ onSuccess: (r) => callTracker.setAttempt(r.id) }));
  return (
    <Anchor
      href={`tel:${phone}`}
      data-testid="call-link"
      onClick={() => {
        if (!canLog) return;
        // Odkaz tel: se otevře hned; záznam hovoru doběhne na pozadí.
        callTracker.start(companyId, contactId);
        start.mutate({ companyId, contactId, phone });
      }}
      {...rest}
    >
      {formatPhone(phone)}
    </Anchor>
  );
}
