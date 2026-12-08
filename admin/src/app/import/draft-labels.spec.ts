import { importedWhen, sourceLabel } from './draft-labels';

describe('sourceLabel', () => {
  it('names the site by its domain, without www', () => {
    expect(sourceLabel('site', 'https://www.example.com/recipes/x')).toBe('example.com');
  });

  it('names recipe cards and pasted text', () => {
    expect(sourceLabel('claude-card', 'https://claude.ai/public/artifacts/x')).toBe(
      'Recipe card from Claude',
    );
    expect(sourceLabel('pasted', null)).toBe('Pasted text');
    expect(sourceLabel('go-to', null)).toBe('Go-to');
  });
});

describe('importedWhen', () => {
  const now = new Date(2026, 10, 29, 9, 30);

  it('counts calendar days for the last week', () => {
    expect(importedWhen(new Date(2026, 10, 29, 0, 5).toISOString(), now)).toBe('imported today');
    expect(importedWhen(new Date(2026, 10, 28, 23, 50).toISOString(), now)).toBe('yesterday');
    expect(importedWhen(new Date(2026, 10, 27, 12).toISOString(), now)).toBe('2 days ago');
  });

  it('shows the date for anything older', () => {
    expect(importedWhen(new Date(2026, 10, 14, 12).toISOString(), now)).toBe('Nov 14');
  });

  it('shows nothing for a date it cannot read', () => {
    expect(importedWhen('not a date', now)).toBe('');
  });
});
