import * as Crypto from 'expo-crypto';
import * as SQLite from 'expo-sqlite';

const TENANT = 'elbalshy-local';
let ready: Promise<SQLite.SQLiteDatabase> | null = null;

export function db() {
  ready ??= (async () => {
    const d = await SQLite.openDatabaseAsync('elbalshy-v2.db');
    await d.execAsync(`
      CREATE TABLE IF NOT EXISTS products (id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL,
        model TEXT NOT NULL, color TEXT NOT NULL, category TEXT NOT NULL,
        price INTEGER NOT NULL, created_at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS receipts (id TEXT PRIMARY KEY, product_id TEXT NOT NULL,
        supplier TEXT NOT NULL, cost INTEGER NOT NULL, created_at INTEGER NOT NULL, voided_at INTEGER);
      CREATE TABLE IF NOT EXISTS receipt_lines (receipt_id TEXT NOT NULL,
        size INTEGER NOT NULL, qty INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS sales (id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL,
        total INTEGER NOT NULL, created_at INTEGER NOT NULL, voided_at INTEGER);
      CREATE TABLE IF NOT EXISTS sale_lines (sale_id TEXT NOT NULL, product_id TEXT NOT NULL,
        size INTEGER NOT NULL, qty INTEGER NOT NULL, price INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS returns (id TEXT PRIMARY KEY, sale_id TEXT NOT NULL, product_id TEXT NOT NULL,
        size INTEGER NOT NULL, qty INTEGER NOT NULL, refund INTEGER NOT NULL, created_at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS product_codes (product_id TEXT PRIMARY KEY, code INTEGER NOT NULL);
    `);
    return d;
  })();
  return ready;
}

export type NewStock = {
  supplier: string; category: string; model: string; color: string;
  cost: number; price: number; lines: { size: number; qty: number }[];
};

export async function addStock(s: NewStock) {
  const d = await db();
  await d.withTransactionAsync(async () => {
    const found = await d.getFirstAsync<{ id: string }>(
      'SELECT id FROM products WHERE tenant_id=? AND model=? AND color=? AND category=?',
      TENANT, s.model, s.color, s.category);
    const id = found?.id ?? Crypto.randomUUID();
    if (found) await d.runAsync('UPDATE products SET price=? WHERE id=?', s.price, id);
    else await d.runAsync('INSERT INTO products VALUES (?,?,?,?,?,?,?)',
      id, TENANT, s.model, s.color, s.category, s.price, Date.now());
    const receipt = Crypto.randomUUID();
    await d.runAsync('INSERT INTO receipts VALUES (?,?,?,?,?,NULL)',
      receipt, id, s.supplier, s.cost, Date.now());
    for (const l of s.lines)
      await d.runAsync('INSERT INTO receipt_lines VALUES (?,?,?)', receipt, l.size, l.qty);
  });
}

// كمية جديدة من صنف متسجل، بكوده. المورد الفاضي يعني بضاعة قديمة مش محسوبة على حد.
export async function addToProduct(code: number, supplier: string, lines: NewStock['lines']) {
  const d = await db();
  const found = await d.getFirstAsync<{ product_id: string }>('SELECT product_id FROM product_codes WHERE code=?', code);
  if (!found) throw new Error('مفيش صنف بالكود ده. اعمل مزامنة من الرئيسية وجرب تاني');
  await d.withTransactionAsync(async () => {
    const last = await d.getFirstAsync<{ cost: number }>(
      'SELECT cost FROM receipts WHERE product_id=? AND voided_at IS NULL ORDER BY created_at DESC LIMIT 1', found.product_id);
    const receipt = Crypto.randomUUID();
    await d.runAsync('INSERT INTO receipts VALUES (?,?,?,?,?,NULL)',
      receipt, found.product_id, supplier, last?.cost ?? 0, Date.now());
    for (const l of lines)
      await d.runAsync('INSERT INTO receipt_lines VALUES (?,?,?)', receipt, l.size, l.qty);
  });
}

export type Item = {
  id: string; model: string; color: string; category: string; price: number; code: number | null;
  sizes: { size: number; qty: number }[];
};

export async function listStock(): Promise<Item[]> {
  const rows = await (await db()).getAllAsync<Omit<Item, 'sizes'> & { size: number; qty: number }>(
    `SELECT p.id, p.model, p.color, p.category, p.price, (SELECT code FROM product_codes c WHERE c.product_id=p.id) AS code, l.size, SUM(l.qty) - COALESCE((SELECT SUM(sl.qty) FROM sale_lines sl
         JOIN sales s ON s.id=sl.sale_id AND s.voided_at IS NULL
         WHERE sl.product_id=p.id AND sl.size=l.size), 0)
         + COALESCE((SELECT SUM(rt.qty) FROM returns rt JOIN sales s2 ON s2.id=rt.sale_id AND s2.voided_at IS NULL
         WHERE rt.product_id=p.id AND rt.size=l.size), 0) AS qty
     FROM products p
     JOIN receipts r ON r.product_id=p.id AND r.voided_at IS NULL
     JOIN receipt_lines l ON l.receipt_id=r.id
     WHERE p.tenant_id=? GROUP BY p.id, l.size ORDER BY p.created_at DESC, l.size`, TENANT);
  const items = new Map<string, Item>();
  for (const { size, qty, ...p } of rows) {
    if (!items.has(p.id)) items.set(p.id, { ...p, sizes: [] });
    items.get(p.id)!.sizes.push({ size, qty });
  }
  return [...items.values()];
}

export async function voidLastReceipt(productId: string) {
  const d = await db();
  await d.withTransactionAsync(async () => {
    const last = await d.getFirstAsync<{ id: string }>(
      'SELECT id FROM receipts WHERE product_id=? AND voided_at IS NULL ORDER BY created_at DESC LIMIT 1',
      productId);
    if (!last) return;
    const lines = await d.getAllAsync<{ size: number; qty: number }>(
      'SELECT size, qty FROM receipt_lines WHERE receipt_id=?', last.id);
    const sizes = (await listStock()).find((i) => i.id === productId)?.sizes ?? [];
    if (lines.some((l) => (sizes.find((x) => x.size === l.size)?.qty ?? 0) < l.qty))
      throw new Error('فيه قطع اتباعت من البضاعة دي، الغي الفاتورة الأول');
    await d.runAsync('UPDATE receipts SET voided_at=? WHERE id=?', Date.now(), last.id);
  });
}
