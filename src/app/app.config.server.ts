import { mergeApplicationConfig, ApplicationConfig, TransferState, inject } from '@angular/core';
import { provideServerRendering, withRoutes } from '@angular/ssr';
import { appConfig } from './app.config';
import { serverRoutes } from './app.routes.server';
import {
  SUPABASE_CONFIG,
  SUPABASE_CONFIG_STATE,
  supabaseConfigFromEnv,
} from '@shared/supabase-config';

const serverConfig: ApplicationConfig = {
  providers: [
    provideServerRendering(withRoutes(serverRoutes)),
    {
      // Read at request time, not build time, and handed to the browser in the page.
      provide: SUPABASE_CONFIG,
      useFactory: () => {
        const config = supabaseConfigFromEnv(process.env);
        inject(TransferState).set(SUPABASE_CONFIG_STATE, config);
        return config;
      },
    },
  ],
};

export const config = mergeApplicationConfig(appConfig, serverConfig);
