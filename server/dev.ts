// 로컬 개발용 API 서버. 배포에서는 api/index.ts가 같은 app을 Vercel 함수로 내보낸다.
import { serve } from '@hono/node-server';
import { app } from './app.js';

const port = Number(process.env.API_PORT ?? 3001);
serve({ fetch: app.fetch, port }, () => console.log(`API: http://localhost:${port}/api`));
