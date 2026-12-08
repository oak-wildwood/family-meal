import { forwardUrl } from './share-forward';

describe('forwardUrl', () => {
  it('keeps the share query', () => {
    expect(forwardUrl('?url=https%3A%2F%2Fexample.test%2Fsoup&title=Soup')).toBe(
      '/admin/share?url=https%3A%2F%2Fexample.test%2Fsoup&title=Soup',
    );
  });

  it('forwards an empty share without a dangling question mark', () => {
    expect(forwardUrl('')).toBe('/admin/share');
    expect(forwardUrl('?')).toBe('/admin/share');
  });
});
