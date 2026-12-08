import { common } from './environment.common';

/**
 * Local development (`ng serve --port 4201`).
 * Uses the deployed Vercel API (dev Supabase project), so the admin buttons work
 * without running the local API. To test unpushed backend changes, switch apiUrl
 * to 'http://localhost:3000/api' and run `npm run api` in kitecab-backend.
 */
export const environment = {
  ...common,
  production: false,
  indexable: false,
  siteUrl: 'http://localhost:4200',
  apiUrl: 'https://kitecab-backend.vercel.app/api',
};
