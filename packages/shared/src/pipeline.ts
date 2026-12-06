import { z } from 'zod';
import type { CallAttemptDto } from './notifications';

const isoDate = z.iso.date();
const optionalText = (max = 500) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => (v === '' ? null : v))
    .nullable()
    .optional();

// ---------------------------------------------------------------- fáze a důvody prohry

export type StageKind = 'open' | 'won' | 'lost';
export interface StageDto {
  id: string;
  name: string;
  sortOrder: number;
  kind: StageKind;
  isActive: boolean;
}
export interface LostReasonDto {
  id: string;
  name: string;
  sortOrder: number;
  isActive: boolean;
}

export const saveStagesInput = z.object({
  stages: z
    .array(
      z.object({
        id: z.uuid().optional(),
        name: z.string().trim().min(1).max(60),
        sortOrder: z.number().int(),
        isActive: z.boolean(),
      }),
    )
    .min(1)
    .max(20),
});
export const saveLostReasonsInput = z.object({
  reasons: z
    .array(z.object({ id: z.uuid().optional(), name: z.string().trim().min(1).max(80), sortOrder: z.number().int(), isActive: z.boolean() }))
    .min(1)
    .max(30),
});

// ---------------------------------------------------------------- obchody

export const DEAL_ITEM_CATEGORIES = ['mobile_tariff', 'sim', 'data', 'internet', 'tv', 'other'] as const;
export type DealItemCategory = (typeof DEAL_ITEM_CATEGORIES)[number];
export const DEAL_ITEM_LABELS: Record<DealItemCategory, string> = {
  mobile_tariff: 'Mobilní tarif',
  sim: 'SIM',
  data: 'Data',
  internet: 'Internet',
  tv: 'TV',
  other: 'Ostatní',
};

export const nextStepInput = z.object({
  title: z.string().trim().min(2).max(200),
  dueDate: isoDate,
  dueTime: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
    .nullable()
    .optional(),
});
export type NextStepInput = z.infer<typeof nextStepInput>;

export const dealItemInput = z.object({
  category: z.enum(DEAL_ITEM_CATEGORIES),
  name: optionalText(200),
  quantity: z.number().int().min(1).max(10_000),
  /** Haléře měsíčně bez DPH za kus. */
  unitPrice: z.number().int().min(0).max(100_000_000),
});

export const createDealInput = z.object({
  companyId: z.uuid(),
  title: z.string().trim().min(2).max(200),
  expectedCloseDate: isoDate.nullable().optional(),
  items: z.array(dealItemInput).max(50).optional(),
  nextStep: nextStepInput,
});
export const updateDealInput = z.object({
  id: z.uuid(),
  title: z.string().trim().min(2).max(200).optional(),
  expectedCloseDate: isoDate.nullable().optional(),
});
export const setDealItemsInput = z.object({ id: z.uuid(), items: z.array(dealItemInput).max(50) });
export const moveDealInput = z.object({
  id: z.uuid(),
  stageId: z.uuid(),
  lostReasonId: z.uuid().nullable().optional(),
  lostNote: optionalText(1000),
});
export const dealListInput = z.object({ scope: z.enum(['mine', 'all']).default('mine'), companyId: z.uuid().optional() });
export const dealIdInput = z.object({ id: z.uuid() });

export interface NextStepDto {
  taskId: string;
  title: string;
  dueDate: string;
  dueTime: string | null;
  overdue: boolean;
}

export interface DealCard {
  id: string;
  title: string;
  companyId: string;
  companyName: string;
  ownerId: string;
  ownerName: string;
  stageId: string;
  stageKind: StageKind;
  monthlyValue: number;
  expectedCloseDate: string | null;
  nextStep: NextStepDto | null;
  closedAt: string | null;
}

export interface DealItemDto {
  id: string;
  category: DealItemCategory;
  name: string | null;
  quantity: number;
  unitPrice: number;
}

export interface DealDetail extends DealCard {
  items: DealItemDto[];
  lostReason: string | null;
  lostNote: string | null;
  stageChangedAt: string;
  hasActivitySinceStageChange: boolean;
  history: { fromStage: string | null; toStage: string; changedBy: string | null; changedAt: string }[];
  tasks: TaskDto[];
}

// ---------------------------------------------------------------- aktivity

export const ACTIVITY_TYPES = ['call', 'meeting', 'email', 'offer', 'referral', 'note'] as const;
export type ActivityType = (typeof ACTIVITY_TYPES)[number];
export const ACTIVITY_LABELS: Record<ActivityType, string> = {
  call: 'Hovor',
  meeting: 'Schůzka',
  email: 'E-mail',
  offer: 'Nabídka odeslána',
  referral: 'Doporučení',
  note: 'Poznámka',
};
export const CALL_OUTCOMES = ['reached', 'not_reached', 'callback'] as const;
export const CALL_OUTCOME_LABELS: Record<(typeof CALL_OUTCOMES)[number], string> = {
  reached: 'Dovoláno',
  not_reached: 'Nedovoláno',
  callback: 'Zavolat znovu',
};

export const createActivityInput = z.object({
  type: z.enum(ACTIVITY_TYPES),
  companyId: z.uuid(),
  dealId: z.uuid().nullable().optional(),
  contactId: z.uuid().nullable().optional(),
  occurredAt: z.iso.datetime({ offset: true }).optional(),
  durationMin: z.number().int().min(0).max(24 * 60).nullable().optional(),
  outcome: z.enum(CALL_OUTCOMES).nullable().optional(),
  note: optionalText(5000),
  referredCompanyId: z.uuid().nullable().optional(),
  /** Zápis hovoru z kliknutí na číslo (SPEC 6.6) – pokus o hovor se tím označí jako zapsaný. */
  callAttemptId: z.uuid().optional(),
  /** Volitelně rovnou naplánovat další krok. */
  nextStep: nextStepInput.optional(),
});
export const companyActivitiesInput = z.object({ companyId: z.uuid() });

export interface ActivityDto {
  id: string;
  type: ActivityType;
  occurredAt: string;
  userId: string;
  userName: string;
  dealId: string | null;
  dealTitle: string | null;
  contactName: string | null;
  durationMin: number | null;
  outcome: string | null;
  note: string | null;
  referredCompanyId: string | null;
  referredCompanyName: string | null;
}

export interface CompanyHistoryDto {
  /** false = kolega bez oprávnění vidí jen datum poslední aktivity (SPEC 5.1). */
  canSeeDetails: boolean;
  lastActivityAt: string | null;
  activities: ActivityDto[];
  tasks: TaskDto[];
}

// ---------------------------------------------------------------- úkoly

export const createTaskInput = z.object({
  title: z.string().trim().min(2).max(200),
  dueDate: isoDate,
  dueTime: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
    .nullable()
    .optional(),
  note: optionalText(2000),
  companyId: z.uuid().nullable().optional(),
  dealId: z.uuid().nullable().optional(),
  assigneeId: z.uuid().optional(),
});
export const updateTaskInput = z.object({
  id: z.uuid(),
  title: z.string().trim().min(2).max(200).optional(),
  dueDate: isoDate.optional(),
  dueTime: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
    .nullable()
    .optional(),
  note: optionalText(2000),
});
export const closeTaskInput = z.object({ id: z.uuid(), nextStep: nextStepInput.optional() });

export type TaskStatus = 'open' | 'done' | 'cancelled';
export interface TaskDto {
  id: string;
  title: string;
  note: string | null;
  dueDate: string;
  dueTime: string | null;
  status: TaskStatus;
  overdue: boolean;
  assigneeId: string;
  assigneeName: string;
  companyId: string | null;
  companyName: string | null;
  dealId: string | null;
  dealTitle: string | null;
  completedAt: string | null;
}

/** Chyba při uzavření posledního kroku otevřeného obchodu – aplikace si vyžádá další krok. */
export const NEXT_STEP_REQUIRED = 'Obchod musí mít naplánovaný další krok. Naplánujte ho, nebo obchod uzavřete.';

// ---------------------------------------------------------------- disciplína

export interface WeeklyProgressDto {
  calls: { done: number; target: number };
  meetings: { done: number; target: number };
  offers: { done: number; target: number };
}

export interface DisciplineDto {
  score: number;
  parts: { nextSteps: number; overdue: number; calls: number; activity: number };
  unloggedCalls: number;
  weekly: WeeklyProgressDto;
  overdueTasks: number;
  openDeals: number;
  blocked: boolean;
  threshold: number;
}

export interface MyDayDto {
  discipline: DisciplineDto;
  /** Nezapsané hovory (SPEC 6.6) – zapsat nebo zahodit. */
  unloggedCalls: CallAttemptDto[];
  overdue: TaskDto[];
  today: TaskDto[];
  upcoming: TaskDto[];
}

export interface TeamMemberDto extends DisciplineDto {
  userId: string;
  name: string;
}

export const targetsSchema = z.object({
  calls: z.number().int().min(0).max(1000),
  meetings: z.number().int().min(0).max(200),
  offers: z.number().int().min(0).max(200),
});
export const disciplineSettingsInput = z.object({
  overdueBlockThreshold: z.number().int().min(0).max(100),
  defaultTargets: targetsSchema,
});
export const userTargetsInput = targetsSchema.extend({ userId: z.uuid() });
export interface DisciplineSettingsDto {
  overdueBlockThreshold: number;
  defaultTargets: { calls: number; meetings: number; offers: number };
  userTargets: { userId: string; calls: number; meetings: number; offers: number }[];
}
