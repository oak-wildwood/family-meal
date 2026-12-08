import { displayUrl, domainOf, importProgress, isClaudeLink, isHttpUrl } from './import-link.model';

describe('isHttpUrl', () => {
  it('accepts absolute http and https links', () => {
    expect(isHttpUrl('https://example.com/recipes/x')).toBe(true);
    expect(isHttpUrl('http://example.com')).toBe(true);
  });

  it('refuses other schemes, bare domains and text', () => {
    expect(isHttpUrl('ftp://example.com/x')).toBe(false);
    expect(isHttpUrl('javascript:alert(1)')).toBe(false);
    expect(isHttpUrl('example.com/recipes/x')).toBe(false);
    expect(isHttpUrl('')).toBe(false);
  });
});

describe('domainOf and displayUrl', () => {
  it('drop www, the scheme, the query and a trailing slash', () => {
    expect(domainOf('https://www.example.com/a/b?c=1')).toBe('example.com');
    expect(displayUrl('https://www.example.com/a/b/?c=1')).toBe('example.com/a/b');
  });

  it('give back what they cannot parse', () => {
    expect(domainOf('not a link')).toBe('not a link');
    expect(displayUrl('not a link')).toBe('not a link');
  });
});

describe('importProgress', () => {
  it('sits three-quarters through the current stage', () => {
    expect(importProgress(0, 3)).toBe(25);
    expect(importProgress(1, 3)).toBe(58);
    expect(importProgress(2, 3)).toBe(92);
  });

  it('stays between 0 and 100 for stages out of range', () => {
    expect(importProgress(-1, 3)).toBe(25);
    expect(importProgress(3, 3)).toBe(100);
    expect(importProgress(9, 3)).toBe(100);
  });
});

describe('isClaudeLink', () => {
  it('knows Claude card links', () => {
    expect(isClaudeLink('https://claude.ai/public/artifacts/abc')).toBe(true);
    expect(isClaudeLink('https://notclaude.ai/x')).toBe(false);
    expect(isClaudeLink('https://example.com')).toBe(false);
  });
});
