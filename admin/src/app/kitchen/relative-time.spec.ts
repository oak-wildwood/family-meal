import { capitalize, historyGroup, lastHadLine, lastHadWords } from './relative-time';

const now = new Date('2030-06-30T18:00:00Z');
const ago = (days: number) => new Date(now.getTime() - days * 86_400_000).toISOString();

describe('lastHadWords', () => {
  it('says new for a meal never cooked', () => {
    expect(lastHadWords(null, now)).toBe('new');
  });

  it('uses loose words, never dates', () => {
    expect(lastHadWords(ago(0), now)).toBe('this week');
    expect(lastHadWords(ago(6), now)).toBe('this week');
    expect(lastHadWords(ago(9), now)).toBe('last week');
    expect(lastHadWords(ago(14), now)).toBe('2 weeks ago');
    expect(lastHadWords(ago(36), now)).toBe('5 weeks ago');
    expect(lastHadWords(ago(62), now)).toBe('2 months ago');
    expect(lastHadWords(ago(200), now)).toBe('7 months ago');
    expect(lastHadWords(ago(400), now)).toBe('over a year ago');
  });

  it('treats a time in the future as now', () => {
    expect(lastHadWords(ago(-3), now)).toBe('this week');
  });
});

describe('lastHadLine', () => {
  it('reads as a sentence', () => {
    expect(lastHadLine(ago(36), now)).toBe('Last had 5 weeks ago');
    expect(lastHadLine(null, now)).toBe('New');
  });
});

describe('historyGroup', () => {
  it('groups by relative time', () => {
    expect(historyGroup(ago(2), now)).toBe('This week');
    expect(historyGroup(ago(10), now)).toBe('Last week');
    expect(historyGroup(ago(15), now)).toBe('2 weeks ago');
    expect(historyGroup(ago(25), now)).toBe('3 weeks ago');
    expect(historyGroup(ago(40), now)).toBe('Last month');
    expect(historyGroup(ago(90), now)).toBe('Earlier');
  });
});

describe('capitalize', () => {
  it('capitalizes the first letter', () => {
    expect(capitalize('last week')).toBe('Last week');
    expect(capitalize('')).toBe('');
  });
});
