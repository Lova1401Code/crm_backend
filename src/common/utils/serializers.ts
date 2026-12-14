import type {
  Activity,
  Customer,
  Deal,
  Lead,
  Note,
  Task,
  User,
} from '@prisma/client';

export function iso(value: Date | null | undefined): string | null {
  return value ? value.toISOString() : null;
}

export function dateOnly(value: Date | null | undefined): string {
  return value ? value.toISOString().slice(0, 10) : '';
}

export function serializeUser(user: User) {
  const { password, ...rest } = user;
  return {
    ...rest,
    createdAt: rest.createdAt.toISOString(),
    updatedAt: rest.updatedAt.toISOString(),
  };
}

export function serializeCustomer(customer: Customer) {
  return {
    ...customer,
    createdAt: customer.createdAt.toISOString(),
    updatedAt: customer.updatedAt.toISOString(),
  };
}

export function serializeLead(lead: Lead) {
  return {
    ...lead,
    createdAt: lead.createdAt.toISOString(),
    updatedAt: lead.updatedAt.toISOString(),
  };
}

export function serializeDeal(deal: Deal) {
  return {
    ...deal,
    expectedCloseDate: dateOnly(deal.expectedCloseDate),
    createdAt: deal.createdAt.toISOString(),
    updatedAt: deal.updatedAt.toISOString(),
  };
}

export function serializeActivity(activity: Activity) {
  return {
    ...activity,
    occurredAt: activity.occurredAt.toISOString(),
    createdAt: activity.createdAt.toISOString(),
  };
}

export function serializeTask(task: Task) {
  return {
    ...task,
    dueDate: dateOnly(task.dueDate),
    completedAt: iso(task.completedAt),
    createdAt: task.createdAt.toISOString(),
    updatedAt: task.updatedAt.toISOString(),
  };
}

export function serializeNote(note: Note) {
  return {
    ...note,
    createdAt: note.createdAt.toISOString(),
    updatedAt: note.updatedAt.toISOString(),
  };
}
