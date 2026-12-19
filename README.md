# Compass Organiser

Scout group organiser for notice-board posts, events, skill-matched tasks, and members. Hosted as a Next.js App Router app on Vercel Hobby, with Neon Postgres and Clerk for identity.

**Live:** [https://compass-organiser.vercel.app](https://compass-organiser.vercel.app)

Public group pages live at `/groups/{slug}` (sample: `/groups/default`). Signed-out visitors to `/` see the landing page; signed-in users are sent to `/dashboard`.

## Features added for group roll-out

> **Database changes apply themselves** on deploy (see [Database migrations](#database-migrations)).
> This version adds `groups.public_reports_enabled`,
> `groups.require_member_report_approval`, `tasks.completed_at`,
> `tasks.completed_by_user_id`, `tasks.origin`, the `reports` and
> `app_feedback` tables, and several indexes (`db/migrations/0001_roll_out.sql`).

- **Dashboard** (`/dashboard`): My tasks across every group you belong to,
  "Up for grabs" (skill-matched open tasks across your groups), weekly stats,
  and a "Who's pitching in" panel for leaders. Completed tasks are hidden
  unless you tick "Show completed".
- **Group filter:** people in more than one group get "All groups / Group A /
  Group B" chips on the dashboard (`/dashboard?group=slug`, remembered for the
  session). Picking a group also makes it the active group, so notices and
  events match. Scanning a group's QR code opens the dashboard filtered to
  that group.
- **Over-capacity flag:** My tasks shows a banner when your open assigned
  tasks exceed your availability (set on `/tasks#availability`).
- **QR code for the hall** (`/settings/qr`, leaders): printable poster, PNG
  download and link. The code opens `/r/{slug}`:
  - members see open tasks and can report a fault or idea, which becomes a
    task straight away and is assigned to them unless they untick it
    (they can hand it back later from My tasks);
  - anyone else can submit a report, which waits for leader approval on
    `/settings/qr`.
  - Toggles on that page: allow public reports, and require approval for
    members' reports too.
- **App feedback** (`/feedback`): any signed-in user can send a bug report or
  feature request. Platform admins (`GROUP_ADMIN_EMAILS`) review them at
  `/admin/feedback` (Platform menu) and mark them planned, done or declined.
- **Installable app (PWA):** manifest, icons in `public/icons`, a service
  worker (`public/sw.js`, registered in production only) and an install
  prompt (Android/desktop native prompt; iOS "Add to Home Screen" hint).
  The service worker caches only static assets; pages always come from the
  network, with `public/offline.html` as the offline fallback.
- **Speed:** batched task queries (no per-task lookups), client-side
  navigation, Apollo cache-and-network, self-hosted Lato (no Google Fonts
  request), and `optimizePackageImports` for Semantic UI and Apollo.
- **Teams:** leaders add members to units/teams in Settings → Units.

## Stack

- Next.js App Router (TypeScript)
- Apollo GraphQL at `/api/graphql`
- Neon Postgres + Drizzle ORM
- Clerk for sign-in / sign-up (scout groups and roles stay in Neon)

## Local setup

1. Install dependencies: `npm install`
2. Link the Vercel project: `vercel link`
3. Provision Neon: `vercel integration add neon` (finish any browser claim step)
4. Provision Clerk: `npx vercel@latest integration add clerk` (Free plan is enough)
5. Set remaining secrets (names only here):

```bash
vercel env add JWT_SECRET development preview production
vercel env add JWT_EXPIRY development preview production
vercel env add DEFAULT_GROUP_SLUG development preview production
```

Use a long random value for `JWT_SECRET`, `7d` for `JWT_EXPIRY`, and `default` for `DEFAULT_GROUP_SLUG`. Clerk keys come from the Marketplace install.

6. Pull env: `vercel env pull .env.local --yes`
7. Create the tables and seed (never run seed as a Vercel build hook):

```bash
npm run db:migrate
npm run db:seed
```

8. Start the app: `npm run dev`

Create a Clerk account with `alex.leader@example.com` to pick up the seeded group-leader membership. New emails get a Neon user and are joined to the default group until invites exist.

## Environment variables

| Name | Purpose |
|------|---------|
| `DATABASE_URL` | Neon connection string (Marketplace-provisioned) |
| `CLERK_SECRET_KEY` | Clerk server key (Marketplace-provisioned) |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | Clerk publishable key |
| `NEXT_PUBLIC_CLERK_SIGN_IN_FALLBACK_REDIRECT_URL` | `/dashboard` after Account Portal sign-in |
| `NEXT_PUBLIC_CLERK_SIGN_UP_FALLBACK_REDIRECT_URL` | `/dashboard` after Account Portal sign-up |
| `JWT_SECRET` | Still used by leftover GraphQL password mutations |
| `JWT_EXPIRY` | Token lifetime, e.g. `7d` |
| `DEFAULT_GROUP_SLUG` | Seed/bootstrap slug for the first group only (not live tenancy) |
| `GROUP_ADMIN_EMAILS` | Platform admins (`/admin/groups`); also GroupLeader bootstrap |

Copy [`.env.example`](.env.example) for the list. Do not commit `.env.local`.

Preview deployments currently share the same Neon database as development unless you add a Neon branch later.

## Scripts

- `npm run dev` — Next.js dev server
- `npm run build` / `npm run typecheck`
- `npm run db:generate` — write a migration after changing `db/schema.ts` (commit it)
- `npm run db:migrate` — apply pending migrations to the database in `.env.local`
- `npm run db:push` — push the schema directly, bypassing migrations (only for fixing drift by hand)
- `npm run db:seed` — seed the default group (CLI only)

## Database migrations

Schema changes ship as SQL files in `db/migrations` and are applied by
`scripts/migrate.ts`, which `npm run build` runs before `next build` on Vercel.

1. Change `db/schema.ts`.
2. Run `npm run db:generate` and commit the new file in `db/migrations`.
3. Push. The deploy applies it.

Rules the build follows:

- **Preview and production share one database** (the Neon integration gives
  both the same `DATABASE_URL`). So a preview build only applies migrations
  that *add* things: tables, columns, indexes, constraints. If a pending
  migration drops, renames or changes anything, the preview build fails with
  a list of the statements, and the production build applies it after merge.
  Keep destructive changes in their own PR, merged after the code that stops
  using the old column has shipped.
- Each migration is recorded as soon as it succeeds, and "already exists"
  errors are ignored, so re-runs and two builds at once are safe.
- Any other failure fails the build, so code never goes live without the
  columns it needs.
- The first run on the existing database (made with `db:push`) marks
  `0000_baseline.sql` as applied rather than running it.
- Set `SKIP_DB_MIGRATE=1` in Vercel to switch it off.

`drizzle-kit push` and its `pushSchema` API aren't used in the build:
`push` can't safely run unattended, and `pushSchema` (0.31.x) drops query
parameters when it reads composite primary keys, so it fails on this schema.

## Auth (Clerk + Neon)

Clerk is identity only. Scout groups and roles stay in Neon:

- `users.externalAuthId` — Clerk user id; `passwordHash` is unused for Clerk accounts
- First session upserts the Neon user by Clerk id, then by email
- `groups` + `memberships` + `membership_roles` — UnitLeader, Treasurer, and the rest live here
- `requireUser()` / `requireMembership()` still gate GraphQL after the Clerk session is mapped
- Cookie `compass_group` stores **this user's** active group slug (from their memberships, or any group for platform admins)
- Self-signups are **orphans** (no membership) until invited or assigned by a platform admin

Do **not** use Clerk Organizations as the source of truth for scout roles.

### Multi-group / platform admin

Emails in `GROUP_ADMIN_EMAILS` are platform admins. They can open **Groups** in the
nav (`/admin/groups`) to:

- Create, rename, activate/deactivate groups
- View members of a group and remove them
- Assign orphaned users (no active membership) into a group

Everyone else only sees groups they belong to. The nav dropdown switches the
active group for that session via `POST /api/active-group` (sets `compass_group`).

### Inviting new members

From the Members page, an admin with `GroupLeader` / `AssistGroupLeader` / `Secretary`
can invite someone by email and (optionally) pre-assign roles:

- If the email already has a Neon or Clerk account, they're added to the group
  immediately (no email sent).
- Otherwise a placeholder Neon user + membership + roles are created, and Clerk
  emails them an invitation link (`clerkClient().invitations.createInvitation`).
  The invitation sets `redirectUrl` to `${NEXT_PUBLIC_APP_URL}/sign-up` so the
  invitee lands on this app's own sign-up page (not Clerk's `*.accounts.dev`
  Account Portal, which is confusing for users). Set `NEXT_PUBLIC_APP_URL` in
  every environment (see [`.env.example`](.env.example)).
  When they create their account, the existing Clerk-to-Neon sync links it by
  email and their roles are already in place.
- Members who haven't created their account yet show an "Invited" badge and can
  have their invite resent from the member detail modal.

Clerk sends the invitation email itself — there's no separate transactional
email provider configured in this app.

Sign-in always stays on the deployment you're using (preview or production).
The middleware, `ClerkProvider` and the sign-in/up pages use relative URLs
(`/sign-in`, `/sign-up`, `/dashboard`), which override any absolute
`NEXT_PUBLIC_CLERK_*` URL set in Vercel. A `redirect_url` is only followed if it
points at the same host, so a QR scan that asks you to sign in returns you to
that group's page.

Clerk production instances cannot use a `*.vercel.app` hostname. This Hobby deploy uses the Clerk development instance, with sign-in on the app's own `/sign-in` and `/sign-up` pages (not the `*.accounts.dev` Account Portal). Remove any `compass-organiser.vercel.app` production domain from the Clerk dashboard if sign-in tries to use `accounts.compass-organiser.vercel.app`. A custom domain you own is required before switching to live keys.

## Hobby notes

- Fluid Compute / Node.js runtime (no Edge — Drizzle and JWT need Node)
- No crons, Blob, or image transformation pipeline
- Semantic UI assets are static files, not `next/image`
- Seed is a local CLI command only
