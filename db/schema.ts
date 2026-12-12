import { sqliteTable, text, integer, primaryKey, index, uniqueIndex, check } from 'drizzle-orm/sqlite-core';
import { sql } from 'drizzle-orm';
export * from './auth-schema';
export const tournaments = sqliteTable('tournaments', {
  ownerId: text('owner_id').notNull(), id: text('id').notNull(), name: text('name').notNull(),
  eventDate: text('event_date').notNull(), status: text('status').notNull(), data: text('data').notNull(),
  revision: integer('revision').notNull().default(1), updatedAt: text('updated_at').notNull(),
}, t=>[primaryKey({columns:[t.ownerId,t.id]}),index('tournaments_month_idx').on(t.ownerId,t.status,t.eventDate)]);
export const stores=sqliteTable('stores',{id:text('id').primaryKey(),owner:text('owner').notNull(),data:text('data').notNull(),revision:integer('revision').notNull().default(1)});
export const members=sqliteTable('store_members',{store:text('store').notNull(),user:text('user').notNull(),role:text('role').notNull()},t=>[primaryKey({columns:[t.store,t.user]})]);
export const invitations=sqliteTable('store_invites',{hash:text('hash').primaryKey(),store:text('store').notNull(),role:text('role').notNull(),expires:text('expires').notNull(),used:text('used')});
export const registrations=sqliteTable('registrations',{store:text('store').notNull(),event:text('event').notNull(),user:text('user').notNull(),rankingId:text('ranking_id').notNull(),name:text('name').notNull(),status:text('status').notNull(),created:text('created').notNull(),checked:text('checked'),paid:integer('paid').notNull().default(0)},t=>[primaryKey({columns:[t.store,t.event,t.user]}),index('registration_event_idx').on(t.store,t.event)]);
export const storeRecords=sqliteTable('store_records',{store:text('store').notNull(),kind:text('kind').notNull(),id:text('id').notNull(),data:text('data').notNull()},t=>[primaryKey({columns:[t.store,t.kind,t.id]})]);
export const ledger=sqliteTable('loyalty_ledger',{store:text('store').notNull(),user:text('user').notNull(),id:text('id').notNull(),points:integer('points').notNull(),description:text('description').notNull(),created:text('created').notNull()},t=>[primaryKey({columns:[t.store,t.user,t.id]})]);

// Estoque e créditos são isolados por loja. Saldos só mudam junto com o extrato.
export const products = sqliteTable('shop_products', {
  store: text('store').notNull(), id: text('id').notNull(),
  sku: text('sku').notNull(), name: text('name').notNull(),
  game: text('game').notNull(), category: text('category').notNull(),
  cost: integer('cost').notNull(), price: integer('price').notNull(),
  stock: integer('stock').notNull().default(0), minimum: integer('minimum').notNull().default(0),
  active: integer('active').notNull().default(1), revision: integer('revision').notNull().default(1),
  updated: text('updated').notNull(),
}, t => [primaryKey({columns:[t.store,t.id]}), uniqueIndex('shop_sku_idx').on(t.store,t.sku),
  check('shop_stock_nonnegative', sql`${t.stock} >= 0 AND ${t.stock} <= 1000000000`)]);

export const wallets = sqliteTable('shop_wallets', {
  store: text('store').notNull(), id: text('id').notNull(),
  name: text('name').notNull(), user: text('user'), unit: text('unit').notNull(),
  balance: integer('balance').notNull().default(0),
  revision: integer('revision').notNull().default(1), updated: text('updated').notNull(),
}, t => [primaryKey({columns:[t.store,t.id]}), uniqueIndex('shop_wallet_user_idx').on(t.store,t.user),
  check('shop_balance_nonnegative', sql`${t.balance} >= 0 AND ${t.balance} <= 1000000000`)]);

export const shopMovements = sqliteTable('shop_movements', {
  store: text('store').notNull(), id: text('id').notNull(),
  entity: text('entity').notNull(), unit: text('unit').notNull(),
  delta: integer('delta').notNull(), reason: text('reason').notNull(),
  actor: text('actor').notNull(), created: text('created').notNull(),
  fingerprint: text('fingerprint').notNull(), applied: integer('applied').notNull().default(0),
}, t => [primaryKey({columns:[t.store,t.id]}), index('shop_movement_history_idx').on(t.store,t.created)]);
