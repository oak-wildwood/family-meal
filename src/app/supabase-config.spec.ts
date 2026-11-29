import { TransferState } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { SUPABASE_CONFIG, SUPABASE_CONFIG_STATE, supabaseConfigFromEnv } from './supabase-config';

describe('supabaseConfigFromEnv', () => {
  it('reads the URL and anon key, without a trailing slash', () => {
    expect(
      supabaseConfigFromEnv({ SUPABASE_URL: 'https://p.example.test/', SUPABASE_ANON_KEY: 'k' }),
    ).toEqual({ url: 'https://p.example.test', anonKey: 'k' });
  });

  it('names what is missing', () => {
    expect(() => supabaseConfigFromEnv({})).toThrow('Set SUPABASE_URL and SUPABASE_ANON_KEY');
    expect(() => supabaseConfigFromEnv({ SUPABASE_URL: 'https://p.example.test' })).toThrow(
      'Set SUPABASE_ANON_KEY',
    );
  });
});

describe('SUPABASE_CONFIG in the browser', () => {
  it('is the config the server put in the page', () => {
    const config = { url: 'https://p.example.test', anonKey: 'k' };
    TestBed.inject(TransferState).set(SUPABASE_CONFIG_STATE, config);
    expect(TestBed.inject(SUPABASE_CONFIG)).toEqual(config);
  });

  it('fails clearly when the page carries none', () => {
    expect(() => TestBed.inject(SUPABASE_CONFIG)).toThrow('No Supabase config');
  });
});
