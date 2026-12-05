import { SimpleGrid, TextInput } from '@mantine/core';
import { cs } from '@mtsales/shared';

export interface NextStepValue {
  title: string;
  dueDate: string;
  dueTime: string;
}

/** Zítřek (pracovní den neřešíme – obchodník volí sám). */
export function defaultNextStep(title = ''): NextStepValue {
  const d = new Date(Date.now() + 86_400_000);
  const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return { title, dueDate: iso, dueTime: '' };
}

export const nextStepPayload = (v: NextStepValue) => ({ title: v.title.trim(), dueDate: v.dueDate, dueTime: v.dueTime || null });
export const nextStepValid = (v: NextStepValue) => v.title.trim().length >= 2 && /^\d{4}-\d{2}-\d{2}$/.test(v.dueDate);

export function NextStepFields({
  value,
  onChange,
  label = cs.deals.nextStep,
}: {
  value: NextStepValue;
  onChange: (v: NextStepValue) => void;
  label?: string;
}) {
  return (
    <>
      <TextInput
        label={label}
        placeholder="např. Zavolat jednateli, poslat nabídku…"
        value={value.title}
        onChange={(e) => onChange({ ...value, title: e.currentTarget.value })}
        required
      />
      <SimpleGrid cols={2}>
        <TextInput label={cs.tasks.due} type="date" value={value.dueDate} onChange={(e) => onChange({ ...value, dueDate: e.currentTarget.value })} required />
        <TextInput label={cs.tasks.time} type="time" value={value.dueTime} onChange={(e) => onChange({ ...value, dueTime: e.currentTarget.value })} />
      </SimpleGrid>
    </>
  );
}
