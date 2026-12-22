---
"@dudousxd/nestjs-notifications-core": patch
"@dudousxd/nestjs-notifications-database": patch
"@dudousxd/nestjs-notifications-database-typeorm": patch
"@dudousxd/nestjs-notifications-database-mikro-orm": patch
"@dudousxd/nestjs-notifications-database-drizzle": patch
"@dudousxd/nestjs-notifications-database-prisma": patch
"@dudousxd/nestjs-notifications-bullmq": patch
"@dudousxd/nestjs-notifications-redis": patch
"@dudousxd/nestjs-notifications-sse": patch
---

Faster sends to many recipients, unread counts and tenant inboxes. No API is removed or changed; the new store members are optional.

- **database:** an inline send to many recipients inserts its rows in batches of up to 50 (new optional `NotificationStore.insertMany`), not one statement per recipient. A row the database refuses fails its recipient only, and a batch whose reply was lost is checked by id, so nothing is lost or stored twice.
- **Subclasses of a bundled store** keep their behaviour: an overridden `save()` still runs for every recipient, and tenant filters still arrive as a plain `tenantId`. Set `matchesTenants = true` in the subclass to filter shared and tenantless inboxes in the query.
- **All SQL adapters:** new index `notifications_unread_idx` on `(notifiable_type, notifiable_id, read_at)`. The unread count reads the index alone instead of every notification of the user. With `autoCreateSchema` the next boot creates it (TypeORM, MikroORM, Drizzle); with migrations, generate one; with Prisma, add `@@index([notifiableType, notifiableId, readAt])`. On a large Postgres table, create it beforehand with `CREATE INDEX CONCURRENTLY`.
- **All adapters:** with tenancy on and `nullRows: 'shared'`, or for a request with no tenant, inbox lists, pages, unread counts and "mark all read" are done in the query instead of loading every row.
- **typeorm, mikro-orm:** `save()` is a single `INSERT`, without a `SELECT` or a transaction around it. Subscribers still see it.
- **redis:** a send to many recipients is one `LPUSH` per 500 jobs. Due scheduled jobs move to the ready list in one atomic script, so a worker that dies between the two steps no longer loses one.
- **bullmq:** when one job of a large send can't be serialized, or one `addBulk` fails, the other recipients' jobs are still enqueued before the error is thrown.
- **sse:** a node decodes a Redis message only when one of its own connections listens to that key.
