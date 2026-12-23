import { stepTimerMinutes } from './step-timer';

const minutes = (text: string) => stepTimerMinutes({ text });

describe('stepTimerMinutes', () => {
  it('prefers the timer the recipe stores', () => {
    expect(stepTimerMinutes({ text: 'Simmer for 25 minutes.', timerMinutes: 20 })).toBe(20);
  });

  it('takes a stored 0 as no timer', () => {
    expect(stepTimerMinutes({ text: 'Simmer for 25 minutes.', timerMinutes: 0 })).toBe(0);
  });

  it.each([
    ['Cook on high pressure for 4 minutes.', 4],
    ['Cook until soft, 6 to 8 minutes.', 8],
    ['Roast 25–30 min.', 30],
    ['Give it a 10-minute rest.', 10],
    ['Cook 1 more minute.', 1],
    ['Cook for five minutes.', 5],
    ['Boil for 6 1/2 minutes.', 6.5],
    ['Braise for 1 hour and 15 minutes.', 75],
    ['Braise for 1 hour and fifteen minutes.', 75],
    ['Braise for 1½ hours.', 90],
    ['Bake for 45 minutes to 1 hour.', 60],
    ['Chill for 2 to 3 hours.', 180],
    ['Rest for half an hour.', 30],
    ['Rest for an hour.', 60],
    ['Rest for an hour and a half.', 90],
  ])('reads %s', (text, expected) => {
    expect(minutes(text)).toBe(expected);
  });

  it('takes the longest of several times', () => {
    expect(minutes('Brown for 3 minutes, then simmer for 25 minutes.')).toBe(25);
    expect(minutes('Simmer 20 minutes, stirring every 30 minutes at most.')).toBe(20);
  });

  it.each([
    'Boil the stock.',
    'Add {1 cup} of stock and 2 onions.',
    'Stir every 5 minutes.',
    'Refrigerate for up to 2 hours.',
    'Take it out of the fridge 30 minutes before serving.',
    'Let it stop bubbling for a minute.',
    'Roast at 425°F until browned.',
    'Toast for 30 seconds.',
  ])('offers none for %s', (text) => {
    expect(minutes(text)).toBeUndefined();
  });
});
