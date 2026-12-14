import 'dotenv/config';
import * as bcrypt from 'bcryptjs';
import {
  ActivityType,
  DealStage,
  LeadStatus,
  Prisma,
  PrismaClient,
  RelatedEntityType,
  TaskPriority,
  UserStatus,
} from '@prisma/client';

const prisma = new PrismaClient();

const DAY = 24 * 60 * 60 * 1000;
const now = () => new Date();
const iso = (daysAgo: number, jitter = 0) =>
  new Date(Date.now() - daysAgo * DAY - jitter * 3600 * 1000);

const firstNames = [
  'Luc', 'Marie', 'Paul', ' Sophie', 'Hugo', 'Emma', 'Louis', 'Chloé',
  'Jules', 'Léa', 'Tom', 'Manon', 'Nathan', 'Sarah', 'Léo', 'Inès',
  'Gabriel', 'Alice', 'Raphaël', 'Julie', 'Adam', 'Camille', 'Théo', 'Zoé',
  'Antoine', 'Laura', 'Ethan', 'Jade', 'Noah', 'Lucie',
];
const lastNames = [
  'Martin', 'Bernard', 'Dubois', 'Thomas', 'Robert', 'Richard', 'Petit',
  'Durand', 'Leroy', 'Moreau', 'Simon', 'Laurent', 'Lefebvre', 'Michel',
  'Garcia', 'David', 'Bertrand', 'Roux', 'Vincent', 'Fournier',
];
const companies = [
  'TechNova', 'Acme SARL', 'Globex', 'Initech', 'Umbrella', 'Hooli',
  'Pied Piper', 'Stark Industries', 'Wayne Corp', 'Soylent', 'Cyberdyne',
  'Massive Dynamic',
];
const cities = ['Paris', 'Lyon', 'Marseille', 'Bordeaux', 'Lille', 'Nantes'];
const leadSources = [
  'Site web', 'Réseaux sociaux', 'Salon professionnel',
  'Recommandation', 'Appel entrant',
];
const leadStatuses: LeadStatus[] = ['NEW', 'CONTACTED', 'INTERESTED', 'NEGOTIATING', 'CONVERTED'];
const dealStages: DealStage[] = ['PROSPECT', 'QUALIFIED', 'PROPOSAL', 'NEGOTIATION', 'WON', 'LOST'];

const callSubjects = [
  'Appel de suivi', 'Premier contact téléphonique',
  'Point hebdomadaire', 'Relance téléphonique',
];
const emailSubjects = [
  'Envoi de la proposition', 'Relance par email',
  'Confirmation de rendez-vous', 'Documentation envoyée',
];
const meetingSubjects = [
  'Réunion de présentation', 'Atelier de cadrage',
  'Démo produit', 'Négociation tarifaire',
];

const taskTitles = [
  'Rappeler le client', 'Envoyer la facture',
  'Préparer la proposition commerciale', 'Planifier une démonstration',
  'Faire suivre le contrat', 'Mettre à jour la fiche client',
  'Relancer le prospect', 'Vérifier les disponibilités',
];
const taskDueOffsets = [-4, -2, -1, 0, 0, 1, 2, 3];

const noteContents = [
  'Client privilégié : privilégier un suivi mensuel rapproché.',
  'Sensible au rapport qualité/prix, proposer une offre adaptée.',
  'Décideur principal, impliquer dans toutes les négociations.',
  'Société en croissance, fort potentiel de développement.',
  'Demande un devis détaillé pour comparaison concurrents.',
  'Rencontre prévue lors du prochain salon professionnel.',
  'Budget limité ce trimestre, recontacter au T3.',
  "Excellent relationnel, opportunité d'upsell sur les modules avancés.",
];

const pick = <T>(arr: T[], i: number): T => arr[i % arr.length];

async function main() {
  const hash = (p: string) => bcrypt.hashSync(p, 10);

  const users: Prisma.UserCreateManyInput[] = [
    {
      id: 'u-admin-1', firstname: 'Alice', lastname: 'Admin',
      email: 'admin@crm.com', phone: '+33 6 11 22 33 44',
      role: 'ADMIN', status: UserStatus.ACTIVE, password: hash('admin123'),
      createdAt: iso(120, 2), updatedAt: iso(120, 2),
    },
    {
      id: 'u-comm-1', firstname: 'Bruno', lastname: 'Commercial',
      email: 'commercial@crm.com', phone: '+33 6 22 33 44 55',
      role: 'COMMERCIAL', status: UserStatus.ACTIVE, password: hash('commercial123'),
      createdAt: iso(100, 1), updatedAt: iso(100, 1),
    },
    {
      id: 'u-comm-2', firstname: 'Claire', lastname: 'Vente',
      email: 'claire@crm.com', phone: '+33 6 33 44 55 66',
      role: 'COMMERCIAL', status: UserStatus.ACTIVE, password: hash('claire123'),
      createdAt: iso(90, 3), updatedAt: iso(90, 3),
    },
    {
      id: 'u-comm-3', firstname: 'David', lastname: 'Prospect',
      email: 'david@crm.com', phone: '+33 6 44 55 66 77',
      role: 'COMMERCIAL', status: UserStatus.DISABLED, password: hash('david123'),
      createdAt: iso(60, 0), updatedAt: iso(60, 0),
    },
  ];

  const customers: Prisma.CustomerCreateManyInput[] = [];
  for (let i = 0; i < 18; i++) {
    const fn = pick(firstNames, i);
    const ln = pick(lastNames, i + 3);
    const company = pick(companies, i);
    const ownerId = i % 3 === 0 ? 'u-comm-2' : 'u-comm-1';
    customers.push({
      id: `c-${i + 1}`,
      firstname: fn.trim(),
      lastname: ln,
      company,
      email: i % 4 === 0 ? '' : `client${i + 1}@${company.toLowerCase().replace(/[^a-z]/g, '')}.com`,
      phone: `+33 6 ${String(10 + i).padStart(2, '0')} ${String(20 + i).padStart(2, '0')} ${String(30 + i).padStart(2, '0')} ${String(40 + i).padStart(2, '0')}`,
      address: `${i + 1} rue du Commerce`,
      city: pick(cities, i),
      country: 'France',
      tags: i % 5 === 0 ? ['VIP'] : i % 7 === 0 ? ['À relancer'] : [],
      ownerId,
      createdAt: iso(i * 9, 5),
      updatedAt: iso(i * 9, 5),
    });
  }

  const leads: Prisma.LeadCreateManyInput[] = [];
  for (let i = 0; i < 22; i++) {
    const fn = pick(firstNames, i + 5);
    const ln = pick(lastNames, i + 7);
    const ownerId = i % 2 === 0 ? 'u-comm-1' : 'u-comm-2';
    leads.push({
      id: `l-${i + 1}`,
      firstname: fn.trim(),
      lastname: ln,
      company: pick(companies, i + 2),
      email: i % 5 === 0 ? '' : `prospect${i + 1}@${pick(companies, i + 4).toLowerCase().replace(/[^a-z]/g, '')}.com`,
      phone: `+33 6 ${String(50 + i).padStart(2, '0')} ${String(60 + i).padStart(2, '0')} ${String(70 + i).padStart(2, '0')} ${String(80 + i).padStart(2, '0')}`,
      source: pick(leadSources, i),
      status: pick(leadStatuses, i),
      tags: i % 6 === 0 ? ['Hot'] : i % 8 === 0 ? ['Stratégique'] : [],
      ownerId,
      createdAt: iso(i * 7, 4),
      updatedAt: iso(i * 7, 4),
    });
  }

  const deals: Prisma.DealCreateManyInput[] = [];
  for (let i = 0; i < 15; i++) {
    const customer = customers[i % 18];
    deals.push({
      id: `d-${i + 1}`,
      title: `Contrat ${customer.company}`,
      customerId: customer.id!,
      amount: ((i % 5) + 1) * 2500 + 1000,
      stage: pick(dealStages, i),
      expectedCloseDate: iso(i * 5, 8),
      notes: '',
      ownerId: customer.ownerId as string,
      createdAt: iso(i * 11, 3),
      updatedAt: iso(i * 11, 3),
    });
  }

  const activities: Prisma.ActivityCreateManyInput[] = [];
  const types: ActivityType[] = ['CALL', 'EMAIL', 'MEETING'];
  const subjectPool: Record<ActivityType, string[]> = {
    CALL: callSubjects, EMAIL: emailSubjects, MEETING: meetingSubjects, EVENT: [],
  };
  let actIdx = 0;
  const attach = (
    relatedType: RelatedEntityType,
    relatedId: string,
    ownerId: string | null,
    baseDaysAgo: number,
  ) => {
    const type = pick(types, actIdx);
    activities.push({
      id: `a-${activities.length + 1}`,
      type,
      subject: pick(subjectPool[type], actIdx),
      description: actIdx % 3 === 0 ? 'Échange positif, à retenir dans le suivi du compte.' : '',
      relatedType,
      relatedId,
      ownerId,
      occurredAt: iso(baseDaysAgo, actIdx),
      createdAt: iso(baseDaysAgo, actIdx),
    });
    actIdx++;
  };

  for (let i = 0; i < 8; i++) {
    attach(RelatedEntityType.CUSTOMER, `c-${i + 1}`, customers[i].ownerId as string, i * 3 + 1);
    if (i % 2 === 0) attach(RelatedEntityType.CUSTOMER, `c-${i + 1}`, customers[i].ownerId as string, i * 3);
  }
  for (let i = 0; i < 8; i++) {
    attach(RelatedEntityType.LEAD, `l-${i + 1}`, leads[i].ownerId as string, i * 2 + 1);
    if (i % 3 === 0) attach(RelatedEntityType.LEAD, `l-${i + 1}`, leads[i].ownerId as string, i * 2);
  }
  for (let i = 0; i < 8; i++) {
    attach(RelatedEntityType.DEAL, `d-${i + 1}`, deals[i].ownerId as string, i * 4 + 2);
  }

  const tasks: Prisma.TaskCreateManyInput[] = [];
  for (let i = 0; i < taskTitles.length; i++) {
    const done = i >= 5;
    let relatedType: RelatedEntityType | null = null;
    let relatedId: string | null = null;
    if (i < 4) {
      relatedType = RelatedEntityType.CUSTOMER;
      relatedId = `c-${i + 1}`;
    } else if (i < 7) {
      relatedType = RelatedEntityType.LEAD;
      relatedId = `l-${i - 3}`;
    }
    const owner = i % 2 === 0 ? 'u-comm-1' : 'u-comm-2';
    tasks.push({
      id: `t-${i + 1}`,
      title: taskTitles[i],
      description: '',
      dueDate: iso(taskDueOffsets[i], 0),
      priority: (['HIGH', 'MEDIUM', 'LOW'] as TaskPriority[])[i % 3],
      status: done ? 'DONE' : 'OPEN',
      relatedType,
      relatedId,
      ownerId: owner,
      completedAt: done ? iso(2, 2) : null,
      createdAt: iso(i * 2 + 1, 1),
      updatedAt: done ? iso(2, 2) : iso(i * 2 + 1, 1),
    });
  }

  const notes: Prisma.NoteCreateManyInput[] = [];
  for (let i = 0; i < noteContents.length; i++) {
    const isCustomer = i % 2 === 0;
    const relatedType: RelatedEntityType = isCustomer
      ? RelatedEntityType.CUSTOMER
      : RelatedEntityType.LEAD;
    const relatedId = isCustomer ? `c-${(i % 18) + 1}` : `l-${(i % 22) + 1}`;
    const authorId = isCustomer
      ? (customers[i % 18].ownerId as string)
      : (leads[i % 22].ownerId as string);
    notes.push({
      id: `n-${i + 1}`,
      content: noteContents[i],
      relatedType,
      relatedId,
      authorId,
      createdAt: iso(i * 3, 3),
      updatedAt: iso(i * 3, 3),
    });
  }

  await prisma.$transaction([
    prisma.note.deleteMany(),
    prisma.activity.deleteMany(),
    prisma.task.deleteMany(),
    prisma.deal.deleteMany(),
    prisma.lead.deleteMany(),
    prisma.customer.deleteMany(),
    prisma.user.deleteMany(),
  ]);

  await prisma.user.createMany({ data: users });
  await prisma.customer.createMany({ data: customers });
  await prisma.lead.createMany({ data: leads });
  await prisma.deal.createMany({ data: deals });
  await prisma.activity.createMany({ data: activities });
  await prisma.task.createMany({ data: tasks });
  await prisma.note.createMany({ data: notes });

  console.log(
    `Seed terminé : ${users.length} users, ${customers.length} clients, ${leads.length} prospects, ${deals.length} affaires, ${activities.length} activités, ${tasks.length} tâches, ${notes.length} notes.`,
  );
  console.log(`Date du seed : ${now().toISOString()}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
