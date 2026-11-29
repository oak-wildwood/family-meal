// The Vercel Function that runs the Angular SSR server (ADR 0002).
//
// Vercel's Angular preset deploys only the browser build as static files, so on its own
// it never runs src/server.ts: every recipe URL 404s and Home is the client-only shell
// with no JSON-LD. vercel.json serves the static files first and rewrites every other
// path here, so each page is rendered by the same Express app `npm run recipe:check` tests.
//
// The import path is the build output of `ng build`, which runs before Vercel bundles
// this function; vercel.json's `includeFiles` keeps the whole server bundle in it.
export { reqHandler as default } from '../dist/family-meal/server/server.mjs';
