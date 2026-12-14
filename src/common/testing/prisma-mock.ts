function model() {
  return {
    findUnique: jest.fn(),
    findFirst: jest.fn(),
    findMany: jest.fn(),
    count: jest.fn(),
    create: jest.fn(),
    createMany: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
    groupBy: jest.fn(),
    aggregate: jest.fn(),
  };
}

export function createPrismaMock() {
  const prisma: Record<string, any> = {
    user: model(),
    customer: model(),
    lead: model(),
    deal: model(),
    activity: model(),
    task: model(),
    note: model(),
    $queryRaw: jest.fn(),
    $queryRawUnsafe: jest.fn(),
  };

  prisma.$transaction = jest.fn(async (arg: any) => {
    if (Array.isArray(arg)) return Promise.all(arg);
    return arg(prisma);
  });

  return prisma;
}
