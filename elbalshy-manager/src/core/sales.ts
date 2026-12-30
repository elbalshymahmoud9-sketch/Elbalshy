import * as Crypto from 'expo-crypto';
import { db, listStock } from './inventory';

const TENANT = 'elbalshy-local';

export type CartLine = { productId: string; size: number; qty: number; price: number; name: string };
export type Sale = { id: string; total: number; pieces: number; created_at: number };

export async function addSale(cart: CartLine[]) {
  if (!cart.length) throw new Error('الفاتورة فاضية');
  const d = await db();
  await d.withTransactionAsync(async () => {
    const stock = await listStock();
    for (const l of cart) {
      const available = stock.find((i) => i.id === l.productId)?.sizes.find((x) => x.size === l.size)?.qty ?? 0;
      if (l.qty > available) throw new Error(`${l.name} مقاس ${l.size}: المتاح ${available} بس`);
    }
    const id = Crypto.randomUUID();
    const total = cart.reduce((n, l) => n + l.price * l.qty, 0);
    await d.runAsync('INSERT INTO sales VALUES (?,?,?,?,NULL)', id, TENANT, total, Date.now());
    for (const l of cart)
      await d.runAsync('INSERT INTO sale_lines VALUES (?,?,?,?,?)', id, l.productId, l.size, l.qty, l.price);
  });
}

export async function listSales(): Promise<Sale[]> {
  return (await db()).getAllAsync<Sale>(
    `SELECT s.id, s.total, s.created_at, SUM(l.qty) AS pieces
     FROM sales s JOIN sale_lines l ON l.sale_id=s.id
     WHERE s.tenant_id=? AND s.voided_at IS NULL
     GROUP BY s.id ORDER BY s.created_at DESC LIMIT 20`, TENANT);
}

export async function voidSale(id: string) {
  await (await db()).runAsync('UPDATE sales SET voided_at=? WHERE id=?', Date.now(), id);
}
