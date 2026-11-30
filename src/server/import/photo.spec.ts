import { sniffPhoto } from './photo';

describe('sniffPhoto', () => {
  const bytes = (...b: number[]) => new Uint8Array(b);
  const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));

  it('knows JPEG, PNG and WebP by their first bytes', () => {
    expect(sniffPhoto(bytes(0xff, 0xd8, 0xff, 0xdb))).toBe('image/jpeg');
    expect(sniffPhoto(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0))).toBe('image/png');
    expect(sniffPhoto(bytes(...ascii('RIFF'), 1, 2, 3, 4, ...ascii('WEBPVP8 ')))).toBe(
      'image/webp',
    );
  });

  it('refuses anything else, whatever the site called it', () => {
    expect(sniffPhoto(new TextEncoder().encode('<!doctype html>'))).toBeNull();
    expect(sniffPhoto(bytes(...ascii('GIF89a')))).toBeNull();
    expect(sniffPhoto(bytes())).toBeNull();
  });
});
