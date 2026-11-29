// Vercel 함수 진입점. /api/* 요청은 vercel.json의 rewrite로 모두 여기로 온다.
import { handle } from 'hono/vercel';
import { app } from '../server/app.js';

const handler = handle(app);

export const GET = handler;
export const POST = handler;
export const PUT = handler;
