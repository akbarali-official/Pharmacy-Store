import { AsyncLocalStorage } from 'async_hooks';
import { Prisma, PrismaClient } from '@prisma/client';

// ---------------------------------------------------------------
// Multi-tenant support
// Every signed-in request runs inside a "tenant context" (set in middleware.ts auth()).
// The extension below then adds  tenantId = <current pharmacy>  to every query on the
// tenant tables and stamps tenantId on every create.
// Raw SQL ($queryRaw) is NOT filtered: raw queries must filter by tenantId / branchId themselves.
// "prismaGlobal" is the UNFILTERED client: only for login, tenant lookup and platform admin code.
// ---------------------------------------------------------------
export const tenantStore = new AsyncLocalStorage<{ tenantId: number }>();
export const currentTenantId = (): number | undefined => tenantStore.getStore()?.tenantId;
export const runWithTenant = <T>(tenantId: number, fn: () => T): T => tenantStore.run({ tenantId }, fn);

// Must match the models that have a tenantId column in prisma/schema.prisma
export const TENANT_MODELS = new Set<string>([
  'Branch', 'User', 'Category', 'Medicine', 'Batch', 'StockMovement', 'Supplier', 'Purchase',
  'Customer', 'CashSession', 'Sale', 'SaleReturn', 'Expense', 'AuditLog', 'OnlineOrder',
  'SupplierPayment', 'PurchaseReturn', 'CustomerLedger', 'StockCount', 'StockTransfer', 'PrescriptionLog',
]);

export function applyTenant(model: string, operation: string, args: any, tid: number | undefined): any {
  if (tid == null || !TENANT_MODELS.has(model)) return args;
  const a: any = { ...(args || {}) };
  switch (operation) {
    case 'findFirst':
    case 'findFirstOrThrow':
    case 'findMany':
    case 'count':
    case 'aggregate':
    case 'groupBy':
    case 'updateMany':
    case 'deleteMany':
    case 'findUnique':
    case 'findUniqueOrThrow':
    case 'update':
    case 'delete':
      a.where = { ...(a.where || {}), tenantId: tid };
      break;
    case 'create':
      a.data = { ...(a.data || {}), tenantId: tid };
      break;
    case 'createMany':
    case 'createManyAndReturn':
      a.data = Array.isArray(a.data) ? a.data.map((d: any) => ({ ...d, tenantId: tid })) : { ...(a.data || {}), tenantId: tid };
      break;
    case 'upsert':
      a.where = { ...(a.where || {}), tenantId: tid };
      a.create = { ...(a.create || {}), tenantId: tid };
      break;
  }
  return a;
}

const base = new PrismaClient();
export const prismaGlobal: PrismaClient = base;
export const prisma: PrismaClient = base.$extends({
  query: {
    $allModels: {
      async $allOperations({ model, operation, args, query }: any) {
        return query(applyTenant(model, operation, args, currentTenantId()));
      },
    },
  },
}) as unknown as PrismaClient;

export const D = (v: any) => new Prisma.Decimal(v ?? 0);
export type Tx = Prisma.TransactionClient;
