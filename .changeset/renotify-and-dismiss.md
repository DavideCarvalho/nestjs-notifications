---
"@dudousxd/nestjs-notifications-database": minor
"@dudousxd/nestjs-notifications-database-typeorm": minor
"@dudousxd/nestjs-notifications-database-mikro-orm": minor
"@dudousxd/nestjs-notifications-database-drizzle": minor
"@dudousxd/nestjs-notifications-database-prisma": minor
"@dudousxd/nestjs-notifications-client": minor
"@dudousxd/nestjs-notifications-react": minor
"@dudousxd/nestjs-notifications-codegen": minor
---

Quiet updates and dismissed notifications, for rows that are updated in place with `databaseKey`.

- **`renotify()`** on a notification: return `false` and the update keeps a read row read. Without it, every update still makes the row unread again.
- **`dismiss`** hides a notification for good: it leaves the lists and the unread count, and later updates never bring it back. Available as `POST /notifications/:id/dismiss`, `NotificationsQueryService.dismiss()`, `client.dismiss()`, `useNotifications().dismiss`, the new `dismissible` prop and `renderItem` context of `<Inbox/>`, `notificationMutations.dismiss` and the generated client.
- **`prune({ onlyRead: true })`** also deletes dismissed rows.
- **Custom stores** keep working: `NotificationStore.dismiss` is optional, and the route answers `501` without it.

**New column.** The SQL adapters store it in a nullable `dismissed_at` (`dismissedAt` in TypeORM). With `autoCreateSchema` the next boot adds it (TypeORM, MikroORM, Drizzle). **If you run your own migrations, add the column before deploying this version**, because every inbox query reads it. With Prisma nothing changes until you add `dismissedAt DateTime?` to the model and pass `dismissals: true`.
