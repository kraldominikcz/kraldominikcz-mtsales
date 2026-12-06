import { z } from 'zod';

// ---------------------------------------------------------------- upozornění (zvonek)

export type NotificationKind = 'digest' | 'escalation' | 'task_due' | 'call_unlogged' | 'info';

export interface NotificationDto {
  id: string;
  kind: NotificationKind;
  title: string;
  body: string;
  url: string | null;
  createdAt: string;
  read: boolean;
}

export const markReadInput = z.object({ ids: z.array(z.uuid()).max(200).optional() });

// ---------------------------------------------------------------- web push a nastavení

export const pushSubscribeInput = z.object({
  endpoint: z.url().max(2000),
  keys: z.object({ p256dh: z.string().min(10).max(200), auth: z.string().min(10).max(100) }),
  label: z.string().trim().max(80).optional(),
});
export const pushUnsubscribeInput = z.object({ endpoint: z.url().max(2000) });

export interface PushDeviceDto {
  id: string;
  label: string | null;
  /** Adresa odběru – jen pro poznání „tohoto zařízení“ v prohlížeči vlastníka. */
  endpoint: string;
  createdAt: string;
  lastSuccessAt: string | null;
}

export const notificationPrefsSchema = z.object({
  push: z.boolean(),
  email: z.boolean(),
  morningDigest: z.boolean(),
  eveningDigest: z.boolean(),
});
export type NotificationPrefsDto = z.infer<typeof notificationPrefsSchema>;

export interface NotificationSetupDto {
  prefs: NotificationPrefsDto;
  devices: PushDeviceDto[];
  /** Veřejný klíč VAPID pro `pushManager.subscribe`; null = push na serveru není nastavený. */
  vapidPublicKey: string | null;
  /** E-mail se skutečně odesílá (je nastavený Microsoft 365). */
  emailConfigured: boolean;
}

// ---------------------------------------------------------------- ranní a večerní přehled (SPEC 6.4.2)

export interface DigestTaskItem {
  title: string;
  dueDate: string;
  dueTime: string | null;
  companyName: string | null;
  url: string;
}

export interface DigestPersonRow {
  name: string;
  score: number;
  overdueTasks: number;
  unloggedCalls: number;
  calls: { done: number; target: number };
  meetings: { done: number; target: number };
  offers: { done: number; target: number };
}

export interface DigestWeekRow {
  name: string;
  calls: number;
  meetings: number;
  emails: number;
  offers: number;
  referrals: number;
  score: number;
}

export interface DigestPayload {
  kind: 'morning' | 'evening';
  day: string;
  name: string;
  score: number;
  weekly: { calls: { done: number; target: number }; meetings: { done: number; target: number }; offers: { done: number; target: number } };
  /** Aktivity za den (večer) – podle typu. */
  today: { calls: number; reached: number; meetings: number; emails: number; offers: number; referrals: number; notes: number };
  overdue: DigestTaskItem[];
  todayTasks: DigestTaskItem[];
  /** Večer: úkoly na zítřek (počet). */
  tomorrowCount: number;
  unloggedCalls: { companyName: string; startedAt: string }[];
  pipeline: {
    stages: { name: string; count: number; value: number }[];
    /** Obchody bez aktivity déle než `staleDays` dní. */
    stale: { title: string; companyName: string; days: number; url: string }[];
    staleDays: number;
    /** Večer: co se dnes posunulo / vyhrálo / prohrálo. */
    moved: number;
    won: { title: string; value: number }[];
    lost: { title: string; reason: string | null }[];
  };
  /** Jen manažeři: týmová verze. */
  team: DigestPersonRow[] | null;
  /** Jen manažeři: eskalované úkoly kolegů. */
  escalations: { title: string; assignee: string; dueDate: string }[] | null;
  /** První pracovní den týdne: souhrn minulého týdne pro všechny (SPEC 6.4.1 bod 12). */
  lastWeek: { from: string; to: string; rows: DigestWeekRow[] } | null;
}

export interface DigestDto {
  id: string;
  kind: 'morning' | 'evening';
  day: string;
  payload: DigestPayload;
}

// ---------------------------------------------------------------- hovory (SPEC 6.6)

export const startCallInput = z.object({
  companyId: z.uuid(),
  contactId: z.uuid().nullable().optional(),
  phone: z.string().trim().min(3).max(30),
});
export const callIdInput = z.object({ id: z.uuid() });

export interface CallAttemptDto {
  id: string;
  companyId: string;
  companyName: string;
  contactId: string | null;
  contactName: string | null;
  phone: string;
  startedAt: string;
}
