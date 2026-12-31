import * as Crypto from 'expo-crypto';
import { db } from './inventory';

const TENANT = 'elbalshy-local';

export async function open() {
  const d = await db();
  await d.execAsync(`CREATE TABLE IF NOT EXISTS supplier_entries (id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL, supplier TEXT NOT NULL, kind TEXT NOT NULL, amount INTEGER NOT NULL,
    note TEXT NOT NULL, from_drawer INTEGER NOT NULL, created_at INTEGER NOT NULL, voided_at INTEGER)`);
  return d;
}

export type Kind = 'payment' | 'old' | 'visit';

export async function addEntry(supplier: string, kind: Kind, amount: number, note: string, fromDrawer: boolean) {
  await (await open()).runAsync('INSERT INTO supplier_entries VALUES (?,?,?,?,?,?,?,?,NULL)',
    Crypto.randomUUID(), TENANT, supplier, kind, amount, note, fromDrawer ? 1 : 0, Date.now());
}

export async function voidEntry(id: string) {
  await (await open()).runAsync('UPDATE supplier_entries SET voided_at=? WHERE id=?', Date.now(), id);
}

export type Line = { id: string; supplier: string; kind: Kind | 'goods'; amount: number;
  note: string; from_drawer: number; created_at: number };

export async function allLines(): Promise<Line[]> {
  return (await open()).getAllAsync<Line>(
    `SELECT id, supplier, kind, amount, note, from_drawer, created_at FROM supplier_entries
       WHERE tenant_id=? AND voided_at IS NULL
     UNION ALL
     SELECT r.id, r.supplier, 'goods', r.cost * SUM(l.qty),
       p.model || ' - ' || p.color || '، ' || SUM(l.qty) || ' قطعة', 0, r.created_at
     FROM receipts r JOIN products p ON p.id=r.product_id JOIN receipt_lines l ON l.receipt_id=r.id
       WHERE p.tenant_id=? AND r.voided_at IS NULL AND r.supplier<>'' GROUP BY r.id
     ORDER BY created_at DESC`, TENANT, TENANT);
}

export const balance = (lines: Line[]) => lines.reduce((n, l) =>
  n + (l.kind === 'payment' ? -l.amount : l.kind === 'visit' ? 0 : l.amount), 0);
