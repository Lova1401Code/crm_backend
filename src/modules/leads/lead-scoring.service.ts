import { Injectable } from '@nestjs/common';
import { Lead } from '@prisma/client';

const SOURCE_SCORES: Record<string, number> = {
  'Recommandation': 25,
  'Salon professionnel': 20,
  'Appel entrant': 18,
  'Site web': 12,
  'Réseaux sociaux': 8,
};

const STATUS_SCORES: Record<string, number> = {
  NEW: 5,
  CONTACTED: 15,
  INTERESTED: 30,
  NEGOTIATING: 45,
  CONVERTED: 50,
};

const DAY = 24 * 60 * 60 * 1000;

@Injectable()
export class LeadScoringService {
  score(lead: Lead, activitiesCount: number): number {
    let score = 0;

    score += SOURCE_SCORES[lead.source] || 5;
    score += STATUS_SCORES[lead.status] || 0;

    score += Math.min(activitiesCount * 5, 20);

    const ageDays = (Date.now() - lead.createdAt.getTime()) / DAY;
    if (ageDays < 7) score += 10;
    else if (ageDays < 30) score += 5;
    else if (ageDays > 90) score -= 10;

    if (lead.email) score += 3;
    if (lead.phone) score += 2;

    if (lead.tags.includes('Hot')) score += 15;
    if (lead.tags.includes('Stratégique')) score += 10;

    return Math.max(0, Math.min(100, score));
  }
}
