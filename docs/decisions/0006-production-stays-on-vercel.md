# 0006: Production stays on Vercel; Kubernetes is local practice

- **Status:** Accepted
- **Date:** 2026-12-07
- **Supersedes:** [0003](0003-host-on-doks-with-opentofu-and-helm.md) for where production runs

## Context

[0003](0003-host-on-doks-with-opentofu-and-helm.md) chose DigitalOcean Kubernetes for
production, partly to run the site and partly to learn Kubernetes, Helm and OpenTofu. Since
then the site has gone live on Vercel's Hobby plan (PR #50) with hosted Supabase on the Free
plan, and the DigitalOcean account was never opened.

The goals now are:

- **Pay nothing while this is a personal site.**
- **Keep learning Postgres, SSR and Kubernetes.** Kubernetes can be learned on a laptop.
- **Have a plan that scales if the site ever sells subscriptions.**

Both free plans are enough for a family recipe site (prices and limits as of December 2026):

| | Free | Paid |
|---|---|---|
| Vercel | Hobby: 1M CDN requests, 100 GB transfer, 1M function calls a month. Personal, non-commercial use only | Pro, $20/month: 1M CDN requests, 1 TB transfer, $20 of usage credit |
| Supabase | Free: 500 MB database, 5 GB egress, 50k monthly signed-in users. Pauses after about a week of low activity | Pro, $25/month: 8 GB disk, 250 GB egress, 100k monthly signed-in users, daily backups, no pausing |

## Decision

- **Production stays on Vercel Hobby and Supabase Free.** No cluster, no cloud account to pay
  for.
- **Kubernetes is practice on a local k3d cluster.** The Helm chart (#30) is still built and
  kept cloud-neutral, so it runs on k3d, a home k3s or any cloud. It never serves production.
- **A cloud cluster is optional practice, not a host.** If a lesson needs one (a real load
  balancer, DNS, managed node pools), it is created with OpenTofu and destroyed when done,
  on a new account's credit, with a billing alert set on day one.
- **A daily Vercel cron keeps Supabase awake.** It calls `GET /api/keep-awake`, which reads one
  recipe id with the anon key. 0003 planned this as a Kubernetes CronJob; with no cluster in
  production, Vercel runs it instead (Hobby allows one run a day, at an imprecise time within
  the hour).

## Consequences

- **Selling subscriptions means upgrading both plans,** about $45 a month: Vercel's Hobby plan
  doesn't allow commercial use, and a paid product shouldn't risk a paused database.
- **The way out stays open.** The schema is plain Postgres with RLS, and the SSR server is an
  ordinary Node app, so either half can move to another host if the bills grow.
- **Photos are the first free limit to watch.** They are served from Supabase Storage, and 5 GB of
  egress is very roughly 20k to 40k photo views a month. A CDN in front of the bucket is the
  cheap fix.
- **Self-hosting all of Supabase is not the plan.** Its Docker setup is about a dozen services
  and asks for 4 GB of RAM; running Postgres and PostgREST on k3d is a fine lesson, not a host.
- 0003's issues change scope: the DigitalOcean and Cloudflare sign-up (#37), the cutover (#38),
  the DigitalOcean cluster phase (#31) and the off-ramp choice (#32) become optional practice or
  are closed.
