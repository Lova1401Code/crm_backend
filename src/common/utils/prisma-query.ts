import { RequestUser } from '../guards/jwt-auth.guard';

export function ownerWhere(user: RequestUser): { ownerId?: string } {
  return user.role === 'ADMIN' ? {} : { ownerId: user.id };
}

export function createdAtRange(dateFrom?: string, dateTo?: string) {
  if (!dateFrom && !dateTo) return undefined;
  return {
    ...(dateFrom ? { gte: new Date(dateFrom) } : {}),
    ...(dateTo ? { lte: new Date(`${dateTo}T23:59:59.999Z`) } : {}),
  };
}

export function pagination(page?: number, limit?: number) {
  const p = Math.max(1, page || 1);
  const l = Math.max(1, limit || 10);
  return { skip: (p - 1) * l, take: l };
}

export function orderBy(
  sortBy: string | undefined,
  sortOrder: 'asc' | 'desc' | undefined,
  allowed: string[],
  fallback: string,
) {
  const field = sortBy && allowed.includes(sortBy) ? sortBy : fallback;
  return { [field]: sortOrder === 'asc' ? 'asc' : 'desc' } as Record<string, 'asc' | 'desc'>;
}

export function toDate(value: string | Date | null | undefined): Date | null {
  if (value === null || value === undefined || value === '') return null;
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function toRequiredDate(value: string | Date | null | undefined): Date {
  const d = toDate(value);
  if (!d) throw new Error('Date invalide');
  return d;
}
