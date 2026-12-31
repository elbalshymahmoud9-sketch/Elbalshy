import { db } from './inventory';

const TENANT = 'elbalshy-local';

export type Sale = { id: string; total: number; pieces: number; created_at: number };

export async function salesSince(from: number): Promise<Sale[]> {
  return (await db()).getAllAsync<Sale>(
    `SELECT s.id, s.total - COALESCE((SELECT SUM(refund) FROM returns WHERE sale_id=s.id), 0) AS total, s.created_at,
       SUM(l.qty) - COALESCE((SELECT SUM(qty) FROM returns WHERE sale_id=s.id), 0) AS pieces
     FROM sales s JOIN sale_lines l ON l.sale_id=s.id
     WHERE s.tenant_id=? AND s.voided_at IS NULL AND s.created_at>=?
     GROUP BY s.id ORDER BY s.created_at DESC`, TENANT, from);
}

export async function voidSale(id: string) {
  await (await db()).runAsync('UPDATE sales SET voided_at=? WHERE id=?', Date.now(), id);
}
