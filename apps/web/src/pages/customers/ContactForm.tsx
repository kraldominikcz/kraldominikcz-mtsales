import { Alert, Button, Checkbox, Group, Modal, SimpleGrid, Stack, Textarea, TextInput } from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { cs, type ContactDto } from '@mtsales/shared';
import { formatPhone } from '../../lib/format';
import { errorMessage, useTRPC } from '../../lib/trpc';

export function ContactForm(props: { companyId: string; contact: ContactDto | null; onClose: () => void; onSaved: () => void }) {
  const trpc = useTRPC();
  const mobile = useMediaQuery('(max-width: 48em)');
  const c = props.contact;
  const [f, setF] = useState({
    firstName: c?.firstName ?? '',
    lastName: c?.lastName ?? '',
    position: c?.position ?? '',
    phone: c?.phone ? formatPhone(c.phone) : '',
    email: c?.email ?? '',
    note: c?.note ?? '',
    isPrimary: c?.isPrimary ?? false,
  });
  const create = useMutation(trpc.customers.createContact.mutationOptions({ onSuccess: props.onSaved }));
  const update = useMutation(trpc.customers.updateContact.mutationOptions({ onSuccess: props.onSaved }));
  const error = create.error ?? update.error;
  const save = () => (c ? update.mutate({ id: c.id, ...f }) : create.mutate({ companyId: props.companyId, ...f }));
  const set = (k: keyof typeof f) => (e: { currentTarget: { value: string } }) => setF({ ...f, [k]: e.currentTarget.value });

  return (
    <Modal opened onClose={props.onClose} title={c ? 'Upravit kontakt' : cs.contacts.add} fullScreen={mobile} size="lg">
      <Stack>
        <SimpleGrid cols={{ base: 1, sm: 2 }}>
          <TextInput label={cs.contacts.firstName} value={f.firstName} onChange={set('firstName')} />
          <TextInput label={cs.contacts.lastName} value={f.lastName} onChange={set('lastName')} required />
          <TextInput label={cs.contacts.position} value={f.position} onChange={set('position')} />
          <TextInput label={cs.contacts.phone} value={f.phone} onChange={set('phone')} type="tel" />
          <TextInput label={cs.contacts.email} value={f.email} onChange={set('email')} type="email" />
        </SimpleGrid>
        <Textarea label={cs.contacts.note} value={f.note} onChange={set('note')} autosize minRows={2} />
        <Checkbox label={cs.contacts.primary} checked={f.isPrimary} onChange={(e) => setF({ ...f, isPrimary: e.currentTarget.checked })} />
        {error && <Alert color="red">{errorMessage(error)}</Alert>}
        <Group justify="flex-end">
          <Button variant="default" onClick={props.onClose}>
            {cs.common.cancel}
          </Button>
          <Button onClick={save} loading={create.isPending || update.isPending} disabled={!f.lastName.trim()}>
            {cs.common.save}
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}
