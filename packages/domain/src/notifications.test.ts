import { describe, expect, it } from 'vitest';
import {
  callReminderDue,
  escalationRecipients,
  isCallUnlogged,
  isFirstWorkingDayOfWeek,
  jobSlot,
  taskEscalationDue,
  taskReminderDue,
  type JobSchedule,
} from './notifications';

const at = (iso: string) => new Date(iso);
const morning: JobSchedule = { kind: 'daily', at: '09:00', workingDaysOnly: true, catchUpMinutes: 120 };

describe('plánovač – termíny úloh', () => {
  it('ranní přehled v 9:00 pražského času, po výpadku se doběhne do 2 hodin', () => {
    expect(jobSlot(morning, at('2026-12-07T08:59:00+01:00'))).toBeNull();
    expect(jobSlot(morning, at('2026-12-07T09:00:00+01:00'))).toBe('2026-12-07T09:00');
    expect(jobSlot(morning, at('2026-12-07T10:59:00+01:00'))).toBe('2026-12-07T09:00');
    expect(jobSlot(morning, at('2026-12-07T11:00:00+01:00'))).toBeNull();
  });
  it('o víkendu a ve svátek nic', () => {
    expect(jobSlot(morning, at('2026-12-05T09:10:00+01:00'))).toBeNull(); // sobota
    expect(jobSlot(morning, at('2026-12-24T09:10:00+01:00'))).toBeNull(); // Štědrý den
  });
  it('letní čas: 9:00 v Praze je 7:00 UTC', () => {
    expect(jobSlot(morning, at('2027-06-01T07:00:00Z'))).toBe('2027-06-01T09:00');
  });
  it('úloha každých 5 minut', () => {
    const every5: JobSchedule = { kind: 'interval', everyMinutes: 5, workingDaysOnly: false };
    expect(jobSlot(every5, at('2026-12-05T14:07:30+01:00'))).toBe('2026-12-05T14:05');
  });
});

describe('týdenní souhrn – první pracovní den týdne', () => {
  it('pondělí; po Velikonočním pondělí úterý', () => {
    expect(isFirstWorkingDayOfWeek('2026-12-07')).toBe(true); // pondělí
    expect(isFirstWorkingDayOfWeek('2026-12-08')).toBe(false);
    expect(isFirstWorkingDayOfWeek('2027-03-29')).toBe(false); // Velikonoční pondělí (svátek)
    expect(isFirstWorkingDayOfWeek('2027-03-30')).toBe(true);
  });
});

describe('eskalace', () => {
  it('po 2 pracovních dnech od termínu: pondělí → středa, pátek → úterý', () => {
    expect(taskEscalationDue('2026-12-07', at('2026-12-08T09:00:00+01:00'))).toBe(false);
    expect(taskEscalationDue('2026-12-07', at('2026-12-09T09:00:00+01:00'))).toBe(true);
    expect(taskEscalationDue('2026-12-04', at('2026-12-07T09:00:00+01:00'))).toBe(false);
    expect(taskEscalationDue('2026-12-04', at('2026-12-08T09:00:00+01:00'))).toBe(true);
  });
  const users = [
    { id: 'anna', isActive: true, isManager: false, supervisorId: 'marta' },
    { id: 'boris', isActive: true, isManager: false, supervisorId: null },
    { id: 'marta', isActive: true, isManager: true, supervisorId: null },
    { id: 'petr', isActive: true, isManager: true, supervisorId: null },
    { id: 'old', isActive: false, isManager: true, supervisorId: null },
  ];
  it('jde nadřízenému', () => {
    expect(escalationRecipients('anna', users)).toEqual(['marta']);
  });
  it('bez nadřízeného ostatním aktivním manažerům; manažer sám sobě ne', () => {
    expect(escalationRecipients('boris', users)).toEqual(['marta', 'petr']);
    expect(escalationRecipients('marta', users)).toEqual(['petr']);
  });
});

describe('připomínky', () => {
  const started = at('2026-12-07T10:00:00+01:00');
  it('nezapsaný hovor po 15 minutách, připomenout jednou', () => {
    const a = { status: 'pending', startedAt: started, remindedAt: null };
    expect(isCallUnlogged(a, at('2026-12-07T10:14:00+01:00'))).toBe(false);
    expect(callReminderDue(a, at('2026-12-07T10:15:00+01:00'))).toBe(true);
    expect(callReminderDue({ ...a, remindedAt: started }, at('2026-12-07T10:20:00+01:00'))).toBe(false);
    expect(callReminderDue({ ...a, status: 'logged' }, at('2026-12-07T10:20:00+01:00'))).toBe(false);
  });
  it('úkol s časem 15 minut předem, jen v den termínu', () => {
    const t = { status: 'open', dueDate: '2026-12-07', dueTime: '14:00', remindedAt: null };
    expect(taskReminderDue(t, at('2026-12-07T13:44:00+01:00'))).toBe(false);
    expect(taskReminderDue(t, at('2026-12-07T13:45:00+01:00'))).toBe(true);
    expect(taskReminderDue(t, at('2026-12-07T15:01:00+01:00'))).toBe(false);
    expect(taskReminderDue({ ...t, dueTime: null }, at('2026-12-07T13:50:00+01:00'))).toBe(false);
  });
});
