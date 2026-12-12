import {
  sqliteTable,
  text,
  integer,
  index,
  uniqueIndex,
  primaryKey,
  customType,
} from 'drizzle-orm/sqlite-core';
const date = customType<{ data: string; driverData: string }>({ dataType: () => 'date' });
export const avalonIdentityTransitions=sqliteTable('avalon_identity_transitions',{
  legacyId:text('legacy_id').primaryKey(),userId:text('user_id').notNull().unique(),createdAt:text('created_at').notNull(),
});
export const avalonUser = sqliteTable('avalon_user', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  emailVerified: integer('emailVerified').notNull(),
  image: text('image'),
  createdAt: date('createdAt').notNull(),
  updatedAt: date('updatedAt').notNull(),
});
export const avalonSession = sqliteTable(
  'avalon_session',
  {
    id: text('id').primaryKey(),
    expiresAt: date('expiresAt').notNull(),
    token: text('token').notNull().unique(),
    createdAt: date('createdAt').notNull(),
    updatedAt: date('updatedAt').notNull(),
    ipAddress: text('ipAddress'),
    userAgent: text('userAgent'),
    userId: text('userId')
      .notNull()
      .references(() => avalonUser.id, { onDelete: 'cascade' }),
  },
  (t) => [index('avalon_session_userId_idx').on(t.userId)],
);
export const avalonAccount = sqliteTable(
  'avalon_account',
  {
    id: text('id').primaryKey(),
    accountId: text('accountId').notNull(),
    providerId: text('providerId').notNull(),
    userId: text('userId')
      .notNull()
      .references(() => avalonUser.id, { onDelete: 'cascade' }),
    accessToken: text('accessToken'),
    refreshToken: text('refreshToken'),
    idToken: text('idToken'),
    accessTokenExpiresAt: date('accessTokenExpiresAt'),
    refreshTokenExpiresAt: date('refreshTokenExpiresAt'),
    scope: text('scope'),
    password: text('password'),
    createdAt: date('createdAt').notNull(),
    updatedAt: date('updatedAt').notNull(),
  },
  (t) => [index('avalon_account_userId_idx').on(t.userId)],
);
export const avalonVerification = sqliteTable(
  'avalon_verification',
  {
    id: text('id').primaryKey(),
    identifier: text('identifier').notNull(),
    value: text('value').notNull(),
    expiresAt: date('expiresAt').notNull(),
    createdAt: date('createdAt').notNull(),
    updatedAt: date('updatedAt').notNull(),
  },
  (t) => [index('avalon_verification_identifier_idx').on(t.identifier)],
);
export const avalonRateLimit = sqliteTable('avalon_rate_limit', {
  id: text('id').primaryKey(),
  key: text('key').notNull().unique(),
  count: integer('count').notNull(),
  lastRequest: integer('lastRequest').notNull(),
});
export const avalonPlayerLinks = sqliteTable(
  'avalon_player_links',
  {
    store: text('store').notNull(),
    rankingId: text('ranking_id').notNull(),
    userId: text('user_id')
      .notNull()
      .references(() => avalonUser.id),
    walletId: text('wallet_id'),
    linkedAt: text('linked_at').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.store, t.rankingId] }),
    uniqueIndex('avalon_link_store_user').on(t.store, t.userId),
    uniqueIndex('avalon_link_store_wallet').on(t.store, t.walletId),
    index('avalon_link_user').on(t.userId),
  ],
);
export const avalonPlayerInvites = sqliteTable(
  'avalon_player_invites',
  {
    hash: text('hash').primaryKey(),
    store: text('store').notNull(),
    rankingId: text('ranking_id').notNull(),
    walletId: text('wallet_id'),
    createdBy: text('created_by')
      .notNull()
      .references(() => avalonUser.id),
    expiresAt: text('expires_at').notNull(),
    usedBy: text('used_by').references(() => avalonUser.id),
    usedAt: text('used_at'),
  },
  (t) => [index('avalon_invite_store').on(t.store)],
);
