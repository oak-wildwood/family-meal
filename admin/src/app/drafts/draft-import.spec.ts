import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { AuthService } from '@shared/auth/auth.service';
import { DraftImport, ImportError } from './draft-import';

const tick = () => new Promise((resolve) => setTimeout(resolve));

function setup(token: string | null = 'owner-token') {
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: AuthService, useValue: { accessToken: async () => token } },
    ],
  });
  return { client: TestBed.inject(DraftImport), http: TestBed.inject(HttpTestingController) };
}

describe('DraftImport', () => {
  it('posts a link with the owner token and returns the answer', async () => {
    const { client, http } = setup();
    const result = client.fromLink('https://recipes.example.test/stew');
    await tick();
    const req = http.expectOne('/api/import');
    expect(req.request.body).toEqual({ url: 'https://recipes.example.test/stew' });
    expect(req.request.headers.get('Authorization')).toBe('Bearer owner-token');
    req.flush({ result: 'created', draftId: 'd1' });
    expect(await result).toEqual({ result: 'created', draftId: 'd1' });
  });

  it('posts pasted text with the card it came from', async () => {
    const { client, http } = setup();
    const result = client.fromText('Soup…', 'https://claude.ai/public/artifacts/abc');
    await tick();
    const req = http.expectOne('/api/import');
    expect(req.request.body).toEqual({
      text: 'Soup…',
      url: 'https://claude.ai/public/artifacts/abc',
    });
    req.flush({ result: 'unreadable_text' });
    expect(await result).toEqual({ result: 'unreadable_text' });
  });

  it('turns a refusal into an ImportError with the server message', async () => {
    const { client, http } = setup();
    const result = client.fromLink('https://intranet.example.test');
    await tick();
    http
      .expectOne('/api/import')
      .flush(
        { error: 'bad_url', message: 'That address is not on the public internet' },
        { status: 400, statusText: 'Bad Request' },
      );
    await expect(result).rejects.toMatchObject({
      code: 'bad_url',
      message: 'That address is not on the public internet',
    });
  });

  it('refuses when signed out, without calling the server', async () => {
    const { client, http } = setup(null);
    await expect(client.fromLink('https://x.example.test')).rejects.toBeInstanceOf(ImportError);
    http.expectNone('/api/import');
  });
});
