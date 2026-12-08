// Puts the household app's static build inside the site's, at /admin/ (ADR 0008), so one
// Vercel project and one origin serve both. Runs after both `ng build`s (npm run build).
// vercel.json sends any /admin/... path that is not a file to /admin/index.html.
import { cpSync, existsSync, rmSync } from 'node:fs';

const from = 'dist/admin/browser';
const to = 'dist/family-meal/browser/admin';
if (!existsSync(from)) throw new Error(`${from} is missing: run ng build admin first`);
rmSync(to, { recursive: true, force: true });
cpSync(from, to, { recursive: true });
console.log(`Copied ${from} to ${to}`);
