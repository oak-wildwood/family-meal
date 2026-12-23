import { recallTimers, rememberTimers } from './timer-memory';

const HOUR = 60 * 60_000;

describe('timer memory', () => {
  beforeEach(() => localStorage.clear());

  it('brings back running and paused timers, each recipe on its own', () => {
    const timers = {
      0: { status: 'running', endsAt: HOUR },
      2: { status: 'paused', remainingMs: 5_000 },
    } as const;
    rememberTimers('soup', timers, 0);
    expect(recallTimers('soup', 1_000)).toEqual(timers);
    expect(recallTimers('bread', 1_000)).toEqual({});
  });

  it('forgets finished timers and clears up after the last one', () => {
    rememberTimers('soup', { 0: { status: 'running', endsAt: HOUR } }, 0);
    rememberTimers('soup', { 0: { status: 'done' } }, HOUR);
    expect(localStorage.length).toBe(0);
  });

  it('keeps a timer that ended while away, but not one from an earlier meal', () => {
    rememberTimers('soup', { 0: { status: 'running', endsAt: HOUR } }, 0);
    expect(recallTimers('soup', 2 * HOUR)[0]).toEqual({ status: 'running', endsAt: HOUR });
    expect(recallTimers('soup', 14 * HOUR)).toEqual({});
  });

  it('keeps a running timer longer than the cutoff, and drops an old paused one', () => {
    rememberTimers(
      'dough',
      { 0: { status: 'running', endsAt: 24 * HOUR }, 1: { status: 'paused', remainingMs: 1 } },
      0,
    );
    expect(Object.keys(recallTimers('dough', 20 * HOUR))).toEqual(['0']);
  });

  it('ignores anything it did not write', () => {
    localStorage.setItem('family-meal.cook-timers.v1.soup', '{oops');
    expect(recallTimers('soup', 0)).toEqual({});
    localStorage.setItem(
      'family-meal.cook-timers.v1.soup',
      '{"savedAt":0,"timers":{"0":null,"1":{"status":"running"}}}',
    );
    expect(recallTimers('soup', 0)).toEqual({});
  });
});
