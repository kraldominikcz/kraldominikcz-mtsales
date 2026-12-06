import { and, eq, lt, sql } from 'drizzle-orm';
import { jobRuns } from '@mtsales/db';
import { jobSlot, type JobSchedule } from '@mtsales/domain';
import type { AppDeps } from '../../deps';

export interface Job {
  name: string;
  schedule: JobSchedule;
  run: (now: Date) => Promise<unknown>;
}

export interface SchedulerLogger {
  info(obj: object, msg: string): void;
  error(obj: object, msg: string): void;
}

/**
 * Plánovač (ADR A15): každých 30 s zjistí, které úlohy mají v pražském čase svůj termín, a každý termín
 * odpracuje jen jednou – zámek je řádek v `job_runs` (bezpečné i pro více instancí serveru a restart).
 */
export class Scheduler {
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(
    private readonly deps: AppDeps,
    readonly jobs: Job[],
    private readonly log: SchedulerLogger,
  ) {}

  /** Jeden „tik“ – v testech se volá přímo s řízeným časem. Vrací názvy spuštěných úloh. */
  async tick(now: Date = this.deps.now()): Promise<string[]> {
    const ran: string[] = [];
    for (const job of this.jobs) {
      const slot = jobSlot(job.schedule, now);
      if (!slot) continue;
      const [claimed] = await this.deps.db
        .insert(jobRuns)
        .values({ job: job.name, slot, startedAt: now })
        .onConflictDoNothing()
        .returning({ job: jobRuns.job });
      if (!claimed) continue;
      try {
        const result = await job.run(now);
        await this.deps.db.update(jobRuns).set({ finishedAt: new Date() }).where(and(eq(jobRuns.job, job.name), eq(jobRuns.slot, slot)));
        this.log.info({ job: job.name, slot, result }, 'Úloha dokončena');
      } catch (err) {
        const message = err instanceof Error ? err.message.slice(0, 500) : 'chyba';
        await this.deps.db.update(jobRuns).set({ finishedAt: new Date(), error: message }).where(and(eq(jobRuns.job, job.name), eq(jobRuns.slot, slot)));
        // Do logu jen druh chyby – zpráva může obsahovat data.
        this.log.error({ job: job.name, slot, error: err instanceof Error ? err.name : 'unknown' }, 'Úloha selhala');
      }
      ran.push(job.name);
    }
    return ran;
  }

  start(intervalMs = 30_000) {
    if (this.timer) return;
    const loop = async () => {
      if (this.running) return;
      this.running = true;
      try {
        await this.tick();
      } catch (err) {
        this.log.error({ error: err instanceof Error ? err.name : 'unknown' }, 'Plánovač selhal');
      } finally {
        this.running = false;
      }
    };
    this.timer = setInterval(() => void loop(), intervalMs);
    this.timer.unref();
    void loop();
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  /** Úklid záznamů starších 30 dní. */
  async cleanup(now: Date) {
    await this.deps.db.delete(jobRuns).where(lt(jobRuns.startedAt, sql`${now.toISOString()}::timestamptz - interval '30 days'`));
  }
}
