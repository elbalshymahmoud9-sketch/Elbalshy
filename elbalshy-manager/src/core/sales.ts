import { db } from './inventory';

const TENANT = 'elbalshy-local';

export type Sale = { id: string; total: number; pieces: number; created_at: number };

export async function todaySales(): Promise<Sale[]> {
  return (await db()).getAllAsync<Sale>(
    `SELECT s.id, s.total, s.created_at, SUM(l.qty) AS pieces
     FROM sales s JOIN sale_lines l ON l.sale_id=s.id
     WHERE s.tenant_id=? AND s.voided_at IS NULL AND s.created_at>=?
     GROUP BY s.id ORDER BY s.created_at DESC`, TENANT, new Date().setHours(0, 0, 0, 0));
}

export async function voidSale(id: string) {
  await (await db()).runAsync('UPDATE sales SET voided_at=? WHERE id=?', Date.now(), id);
}
