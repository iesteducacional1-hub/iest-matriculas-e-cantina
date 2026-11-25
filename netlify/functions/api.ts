import serverless from 'serverless-http';
import { createApiApp } from '../../serverApp.ts';

const apiApp = createApiApp();

export const handler = serverless(apiApp, {
  binary: [
    'application/pdf',
    'image/*',
    'application/octet-stream',
  ],
});
