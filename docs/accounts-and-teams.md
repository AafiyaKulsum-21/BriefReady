# Accounts and teams: architecture proposal

Status: **proposal only. No code yet.** This document answers roadmap item 14.
Read it, change what you disagree with, then say yes before implementation starts.

## What this must solve

Today a brief lives in one browser, under `localStorage`. That is good for
privacy and bad for three real cases:

1. A freelancer opens BriefReady on a laptop and a phone and wants the same
   briefs.
2. A small studio wants two people to see and edit the same brief.
3. A client replies with a link, and the studio wants the reply saved with the
   brief, not emailed back as a code.

The goal is to keep the current guest flow exactly as it is, and add accounts as
an option. Nobody should be forced to sign up to get a brief.

## Recommendation

**Supabase**: hosted Postgres, email magic-link auth, row-level security (RLS),
file storage if we ever need it, and an EU region. One vendor for the database
and the login means less code to write and no separate session service.

Why it fits:

- The data is relational (workspace → members → briefs → shares). Postgres and
  RLS keep the access rules in one place, next to the data.
- RLS is the guard: every table gets a policy, so a bug in the app cannot return
  another workspace's rows.
- The current engine stays client-side. The server only stores snapshots and
  memberships, so a database outage degrades to guest mode instead of breaking
  the builder.
- Free tier covers early use. Cost grows with the number of briefs, not with
  traffic spikes.

Considered and not chosen:

- **Clerk + Postgres**: nicer login UI, but two vendors, more cost, and the same
  RLS work stays. Revisit only if login polish becomes a sales problem.
- **WorkOS**: enterprise SSO (SAML, SCIM). Too early. Add later only for a
  larger customer.
- **Custom auth**: passwords, resets, sessions, breach handling. Not worth the
  risk for a small product.

## Data model

```
auth.users                 (Supabase managed)
profiles      id (= user id), display_name, created_at
workspaces    id, name, plan ('free' | 'pro' | 'team'), created_by, created_at
memberships   workspace_id, user_id, role ('owner' | 'editor' | 'viewer'), joined_at
invites       id, workspace_id, email, role, token_hash, expires_at, invited_by, accepted_at
briefs        id, workspace_id, title, request_text, draft jsonb, readiness,
              created_by, updated_at, revision (int)
brief_versions id, brief_id, revision, draft jsonb, saved_by, saved_at
shares        id, brief_id, token_hash, kind ('answer' | 'view' | 'edit'),
              expires_at, revoked_at, created_by
events        id, workspace_id (nullable), name, route, props jsonb, created_at
```

Rules:

- A user can be in more than one workspace. The header gets a workspace picker
  only when the count is above one.
- `owner` can invite, rename, remove members and switch the plan. `editor` can
  create and edit briefs. `viewer` can read and download.
- `briefs.draft` is the whole `Draft` object, versioned on every save. The
  client keeps editing the shared engine output; the server never re-runs the
  rules.
- `revision` guards against two editors overwriting each other. Every save sends
  the revision it read; a mismatch returns `409` with the newer draft.
- Share tokens are random 128-bit values. Only the SHA-256 hash is stored. The
  client answer page keeps working without a login, as it does today.
- `request_text` and `draft` are the only places client text can live. No
  analytics event may include either.

## Access rules (RLS)

Every table is deny-by-default, then:

- `briefs`: `select` when the caller is a member of `workspace_id`; `insert` and
  `update` when the role is `owner` or `editor`; `delete` when `owner`.
- `memberships`: a user reads their own rows and rows of workspaces they belong
  to. Only `owner` inserts or deletes.
- `invites`: readable by `owner` only. Accepting an invite is a server function
  that checks the email and the hash, not a client update.
- `shares`: created by `owner` or `editor` of the brief's workspace. The public
  answer page reads a brief through a server function that takes the raw token,
  hashes it, checks expiry and returns only the questions. It never returns the
  full draft.
- `events`: insert through the API only; no client reads.

Server functions run with the service role key. That key never reaches the
browser. The browser gets only the anon key and the user session.

## Session and guest mode

- Guest: works as today, `localStorage`, no network, no login. Nothing changes.
- Sign in: email magic link, then Google if needed. No passwords.
- First sign-in with a local draft: offer **Import this draft**. The import
  happens once, in the background, and is stored as revision 1. If the user says
  no, the local draft stays and is never uploaded.
- After import, the local copy is marked as imported and kept for offline use.
  Edits made while offline sync when the tab is next online; the revision check
  prevents overwrites.
- Sign out clears the session and returns to guest mode. It does not delete the
  local draft.

## API shape

Keep `/api/analyze` exactly as it is. Add:

```
POST /api/invites              create or resend an invite
POST /api/invites/accept       accept with token + signed-in email
POST /api/briefs               create (returns id + revision)
PUT  /api/briefs/:id           save with expected revision
POST /api/briefs/:id/shares    create a share link (returns raw token once)
POST /api/shares/:token/revoke revoke
GET  /public/ask/:token        public questions for the client page
```

All responses are `no-store`. The API host question must be settled first: the
live Vercel site cannot reach the Cloudflare Worker today, so `/api/analyze`
already falls back in the browser. Accounts need a real server, so this decides
where the app is hosted.

## Plans

- **Free**: guest mode plus one workspace, 5 saved briefs, 1 member.
- **Pro** (£8–12 a month): unlimited briefs, 2 members, brief history.
- **Team** (£6 per seat): invites, roles, viewer seats, shared templates,
  priority support.

Keep the guest flow free forever. It is the demo, the SEO page and the trust
signal.

## Work plan

| Step | Work | Estimate |
| --- | --- | --- |
| 1 | Decide API host; deploy `/api/analyze` where the app can reach it | 0.5 day |
| 2 | Supabase project, schema, RLS policies, server functions | 2 days |
| 3 | Magic-link sign-in, session context, workspace picker | 1.5 days |
| 4 | Brief list, save, revision check, guest import | 2 days |
| 5 | Invites, roles, member list | 1.5 days |
| 6 | Share links through the server, revoke | 1 day |
| 7 | Billing, plan limits, empty and error states | 1.5 days |

That is about two weeks of focused work, plus testing.

## Risks and open questions

- **Analytics and privacy:** today counts are first-party and contain no client
  text. Once accounts exist, keep the same rule: events may carry ids and names
  of actions, never request text or draft content.
- **Deletion:** a user must be able to delete a workspace and all briefs. Add a
  hard delete job and a short retention window. Decide the window.
- **Region:** choose EU (Frankfurt) if most users are in the UK/EU. Changing
  later means a migration.
- **Pricing:** confirm the numbers above before billing code starts.
- **Share links:** keep them token-only and client-readable, or require the
  client to enter an email? Token-only is simpler and matches today.

## Decision needed

1. Approve Supabase as the database and login provider, or name another.
2. Confirm the API host (Cloudflare Worker, Vercel functions, or Supabase Edge
   Functions).
3. Confirm the plan limits and the EU region.
4. Confirm that the guest flow stays free and unchanged.

When these four are answered, implementation can start at step 1.
