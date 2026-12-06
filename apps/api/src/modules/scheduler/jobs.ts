import type { AppDeps } from '../../deps';
import type { Services } from '../../trpc/context';
import { Scheduler, type Job, type SchedulerLogger } from './scheduler';

/** Plán úloh (pražský čas). Přehledy a eskalace jen v pracovní dny (SPEC 6.4, A7). */
export function createScheduler(deps: AppDeps, services: Services, log: SchedulerLogger): Scheduler {
  const jobs: Job[] = [
    {
      name: 'escalations',
      schedule: { kind: 'daily', at: '08:55', workingDaysOnly: true, catchUpMinutes: 180 },
      run: (now) => services.taskAlerts.runEscalations(now),
    },
    {
      name: 'digest-morning',
      schedule: { kind: 'daily', at: '09:00', workingDaysOnly: true, catchUpMinutes: 120 },
      run: (now) => services.digests.run('morning', now),
    },
    {
      name: 'discipline-snapshot',
      schedule: { kind: 'daily', at: '16:55', workingDaysOnly: true, catchUpMinutes: 360 },
      run: (now) => services.discipline.snapshotAll(now),
    },
    {
      name: 'digest-evening',
      schedule: { kind: 'daily', at: '17:00', workingDaysOnly: true, catchUpMinutes: 120 },
      run: (now) => services.digests.run('evening', now),
    },
    {
      name: 'reminders',
      schedule: { kind: 'interval', everyMinutes: 5, workingDaysOnly: true },
      run: async (now) => ({
        calls: await services.calls.remindUnlogged(now),
        tasks: await services.taskAlerts.runTaskReminders(now),
      }),
    },
  ];
  const scheduler = new Scheduler(deps, jobs, log);
  scheduler.jobs.push({
    name: 'cleanup',
    schedule: { kind: 'daily', at: '03:00', workingDaysOnly: false, catchUpMinutes: 240 },
    run: (now) => scheduler.cleanup(now),
  });
  return scheduler;
}
