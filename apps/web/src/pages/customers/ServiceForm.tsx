import { Alert, Button, Group, Modal, Select, SimpleGrid, Stack, Textarea, TextInput } from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import {
  cs,
  formatCzk,
  OPERATOR_LABELS,
  OPERATORS,
  parseCzk,
  SERVICE_TYPE_LABELS,
  SERVICE_TYPES,
  type Operator,
  type ServiceDto,
  type ServiceType,
} from '@mtsales/shared';
import { formatPhone } from '../../lib/format';
import { errorMessage, useTRPC } from '../../lib/trpc';

export function ServiceForm(props: { companyId: string; service: ServiceDto | null; onClose: () => void; onSaved: () => void }) {
  const trpc = useTRPC();
  const mobile = useMediaQuery('(max-width: 48em)');
  const s = props.service;
  const [f, setF] = useState({
    type: (s?.type ?? 'mobile') as ServiceType,
    operator: (s?.operator ?? 'vodafone') as Operator,
    operatorOther: s?.operatorOther ?? '',
    phoneNumber: s?.phoneNumber ? formatPhone(s.phoneNumber) : '',
    iccid: s?.iccid ?? '',
    tariff: s?.tariff ?? '',
    userLabel: s?.userLabel ?? '',
    price: s?.monthlyPrice != null ? formatCzk(s.monthlyPrice, { withUnit: false }) : '',
    commitmentEnd: s?.commitmentEnd ?? '',
    note: s?.note ?? '',
  });
  const create = useMutation(trpc.services.create.mutationOptions({ onSuccess: props.onSaved }));
  const update = useMutation(trpc.services.update.mutationOptions({ onSuccess: props.onSaved }));
  const error = create.error ?? update.error;
  const priceValue = f.price.trim() === '' ? null : parseCzk(f.price);
  const priceInvalid = f.price.trim() !== '' && priceValue === null;
  const isSim = f.type === 'mobile' || f.type === 'data';
  const set = (k: keyof typeof f) => (e: { currentTarget: { value: string } }) => setF({ ...f, [k]: e.currentTarget.value });

  const save = () => {
    const payload = {
      type: f.type,
      operator: f.operator,
      operatorOther: f.operator === 'other' ? f.operatorOther : null,
      phoneNumber: isSim ? f.phoneNumber : '',
      iccid: isSim ? f.iccid : null,
      tariff: f.tariff,
      userLabel: f.userLabel,
      monthlyPrice: priceValue,
      commitmentEnd: f.commitmentEnd || null,
      note: f.note,
    };
    if (s) update.mutate({ id: s.id, ...payload });
    else create.mutate({ companyId: props.companyId, ...payload });
  };

  return (
    <Modal opened onClose={props.onClose} title={s ? 'Upravit službu' : cs.services.add} fullScreen={mobile} size="lg">
      <Stack>
        <SimpleGrid cols={{ base: 1, sm: 2 }}>
          <Select
            label={cs.services.type}
            data={SERVICE_TYPES.map((t) => ({ value: t, label: SERVICE_TYPE_LABELS[t] }))}
            value={f.type}
            onChange={(v) => v && setF({ ...f, type: v as ServiceType })}
            allowDeselect={false}
          />
          <Select
            label={cs.services.operator}
            data={OPERATORS.map((o) => ({ value: o, label: OPERATOR_LABELS[o] }))}
            value={f.operator}
            onChange={(v) => v && setF({ ...f, operator: v as Operator })}
            allowDeselect={false}
          />
          {f.operator === 'other' && <TextInput label="Název operátora" value={f.operatorOther} onChange={set('operatorOther')} />}
          {isSim && <TextInput label={cs.services.number} value={f.phoneNumber} onChange={set('phoneNumber')} type="tel" />}
          {isSim && <TextInput label="ICCID (číslo SIM)" value={f.iccid} onChange={set('iccid')} />}
          <TextInput label={cs.services.tariff} value={f.tariff} onChange={set('tariff')} />
          <TextInput label={cs.services.user} value={f.userLabel} onChange={set('userLabel')} />
          <TextInput
            label={`${cs.services.price} (Kč)`}
            value={f.price}
            onChange={set('price')}
            inputMode="decimal"
            error={priceInvalid ? 'Zadejte částku, např. 393,78' : null}
          />
          <TextInput label={cs.services.commitmentEnd} type="date" value={f.commitmentEnd} onChange={set('commitmentEnd')} />
        </SimpleGrid>
        <Textarea label="Poznámka" value={f.note} onChange={set('note')} autosize minRows={2} />
        {error && <Alert color="red">{errorMessage(error)}</Alert>}
        <Group justify="flex-end">
          <Button variant="default" onClick={props.onClose}>
            {cs.common.cancel}
          </Button>
          <Button onClick={save} loading={create.isPending || update.isPending} disabled={priceInvalid}>
            {cs.common.save}
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}
