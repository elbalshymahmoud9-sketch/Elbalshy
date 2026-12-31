import { setRole } from './role';
import { supabase } from './supabase';
import { open } from './suppliers';

const LOCAL = 'elbalshy-local';
const iso = (ms: number) => new Date(ms).toISOString();
const ms = (t: string | null) => (t ? Date.parse(t) : null);

function ok<T extends { error: { message: string } | null }>(r: T) {
  if (r.error) throw new Error(r.error.message);
  return r;
}

async function fetchAll(table: string, tenant: string, order: string[]) {
  const all: any[] = [];
  for (let from = 0; ; from += 500) {
    let q = supabase.from(table).select('*').eq('tenant_id', tenant);
    for (const column of order) q = q.order(column);
    const { data } = ok(await q.range(from, from + 499));
    all.push(...data!);
    if (data!.length < 500) return all;
  }
}

async function run() {
  const { data: auth } = await supabase.auth.getSession();
  if (!auth.session) return false;
  const { data: me } = ok(await supabase.from('members').select('tenant_id, role').single());
  setRole(me!.role);
  const tenant_id: string = me!.tenant_id;

  const d = await open();
  await d.execAsync('CREATE TABLE IF NOT EXISTS sent (k TEXT PRIMARY KEY, v TEXT)');
  const sent = new Map((await d.getAllAsync<{ k: string; v: string }>('SELECT * FROM sent')).map((x) => [x.k, x.v]));
  const mark = (k: string, v: unknown = '1') => d.runAsync('INSERT OR REPLACE INTO sent VALUES (?,?)', k, String(v));
  const add = async (table: string, rows: object | object[], onConflict = 'id') =>
    ok(await supabase.from(table).upsert(rows, { onConflict, ignoreDuplicates: true }));
  const patch = async (table: string, values: object, id: string) =>
    ok(await supabase.from(table).update(values).eq('id', id));

  // رفع
  for (const p of await d.getAllAsync<any>('SELECT * FROM products WHERE tenant_id=?', LOCAL)) {
    if (sent.get('p:' + p.id) === String(p.price)) continue;
    await add('products', { id: p.id, tenant_id, model: p.model, color: p.color,
      category: p.category, price: p.price, created_at: iso(p.created_at) });
    await patch('products', { price: p.price }, p.id);
    await mark('p:' + p.id, p.price);
  }
  for (const r of await d.getAllAsync<any>('SELECT * FROM receipts')) {
    if (!sent.has('r:' + r.id)) {
      await add('receipts', { id: r.id, tenant_id, product_id: r.product_id,
        supplier: r.supplier, cost: r.cost, created_at: iso(r.created_at) });
      const lines = await d.getAllAsync<any>('SELECT * FROM receipt_lines WHERE receipt_id=?', r.id);
      await add('receipt_lines', lines.map((l) => ({ tenant_id, receipt_id: r.id, size: String(l.size), qty: l.qty })),
        'receipt_id,size');
      await mark('r:' + r.id);
    }
    if (r.voided_at && !sent.has('rv:' + r.id)) {
      await patch('receipts', { voided_at: iso(r.voided_at) }, r.id);
      await mark('rv:' + r.id);
    }
  }
  for (const e of await d.getAllAsync<any>('SELECT * FROM supplier_entries WHERE tenant_id=?', LOCAL)) {
    if (!sent.has('e:' + e.id)) {
      await add('supplier_entries', { id: e.id, tenant_id, supplier: e.supplier, kind: e.kind,
        amount: e.amount, note: e.note, from_drawer: !!e.from_drawer, created_at: iso(e.created_at) });
      await mark('e:' + e.id);
    }
    if (e.voided_at && !sent.has('ev:' + e.id)) {
      await patch('supplier_entries', { voided_at: iso(e.voided_at) }, e.id);
      await mark('ev:' + e.id);
    }
  }
  for (const x of await d.getAllAsync<any>('SELECT * FROM sales WHERE tenant_id=?', LOCAL)) {
    if (!sent.has('s:' + x.id)) {
      await add('sales', { id: x.id, tenant_id, total: x.total, created_at: iso(x.created_at) });
      const items = await d.getAllAsync<any>('SELECT * FROM sale_lines WHERE sale_id=?', x.id);
      await add('sale_lines', items.map((l) => ({ tenant_id, sale_id: x.id, product_id: l.product_id,
        size: String(l.size), qty: l.qty, price: l.price })), 'sale_id,product_id,size');
      await mark('s:' + x.id);
    }
    if (x.voided_at && !sent.has('sv:' + x.id)) {
      await patch('sales', { voided_at: iso(x.voided_at) }, x.id);
      await mark('sv:' + x.id);
    }
  }

  // تنزيل
  const products = await fetchAll('products', tenant_id, ['id']);
  const receipts = await fetchAll('receipts', tenant_id, ['id']);
  const lines = await fetchAll('receipt_lines', tenant_id, ['receipt_id', 'size']);
  const entries = await fetchAll('supplier_entries', tenant_id, ['id']);
  const sales = await fetchAll('sales', tenant_id, ['id']);
  const saleLines = await fetchAll('sale_lines', tenant_id, ['sale_id', 'product_id', 'size']);
  const returns = await fetchAll('returns', tenant_id, ['id']);
  await d.withTransactionAsync(async () => {
    for (const r of returns)
      await d.runAsync('INSERT OR IGNORE INTO returns VALUES (?,?,?,?,?,?,?)',
        r.id, r.sale_id, r.product_id, Number(r.size), r.qty, r.refund, ms(r.created_at));
    for (const p of products) {
      await d.runAsync('INSERT OR IGNORE INTO products VALUES (?,?,?,?,?,?,?)',
        p.id, LOCAL, p.model, p.color, p.category, p.price ?? 0, ms(p.created_at));
      await d.runAsync('UPDATE products SET price=? WHERE id=?', p.price ?? 0, p.id);
      await mark('p:' + p.id, p.price ?? 0);
      if (p.code) await d.runAsync('INSERT OR REPLACE INTO product_codes VALUES (?,?)', p.id, p.code);
    }
    for (const r of receipts) {
      await d.runAsync('INSERT OR IGNORE INTO receipts VALUES (?,?,?,?,?,?)',
        r.id, r.product_id, r.supplier, r.cost, ms(r.created_at), ms(r.voided_at));
      if (r.voided_at) {
        await d.runAsync('UPDATE receipts SET voided_at=? WHERE id=?', ms(r.voided_at), r.id);
        await mark('rv:' + r.id);
      }
      await mark('r:' + r.id);
    }
    for (const l of lines)
      await d.runAsync(`INSERT INTO receipt_lines SELECT ?,?,? WHERE NOT EXISTS
        (SELECT 1 FROM receipt_lines WHERE receipt_id=? AND size=?)`,
        l.receipt_id, Number(l.size), l.qty, l.receipt_id, Number(l.size));
    for (const e of entries) {
      await d.runAsync('INSERT OR IGNORE INTO supplier_entries VALUES (?,?,?,?,?,?,?,?,?)',
        e.id, LOCAL, e.supplier, e.kind, e.amount, e.note, e.from_drawer ? 1 : 0, ms(e.created_at), ms(e.voided_at));
      if (e.voided_at) {
        await d.runAsync('UPDATE supplier_entries SET voided_at=? WHERE id=?', ms(e.voided_at), e.id);
        await mark('ev:' + e.id);
      }
      await mark('e:' + e.id);
    }
    for (const x of sales) {
      await d.runAsync('INSERT OR IGNORE INTO sales VALUES (?,?,?,?,?)',
        x.id, LOCAL, x.total, ms(x.created_at), ms(x.voided_at));
      if (x.voided_at) {
        await d.runAsync('UPDATE sales SET voided_at=? WHERE id=?', ms(x.voided_at), x.id);
        await mark('sv:' + x.id);
      }
      await mark('s:' + x.id);
    }
    for (const l of saleLines)
      await d.runAsync(`INSERT INTO sale_lines SELECT ?,?,?,?,? WHERE NOT EXISTS
        (SELECT 1 FROM sale_lines WHERE sale_id=? AND product_id=? AND size=?)`,
        l.sale_id, l.product_id, Number(l.size), l.qty, l.price, l.sale_id, l.product_id, Number(l.size));
  });
  return true;
}

let running: Promise<boolean> | null = null;
export const sync = () => (running ??= run().finally(() => { running = null; }));