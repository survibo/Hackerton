import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // 브라우저에 내려가도 되는 공개 값만 이 접두어로 시작한다. SUPABASE_SERVICE_ROLE_KEY는 해당하지 않는다.
  envPrefix: ['VITE_', 'SUPABASE_URL', 'SUPABASE_ANON_KEY'],
  server: { proxy: { '/api': `http://localhost:${process.env.API_PORT ?? 3001}` } },
  test: { include: ['test/**/*.test.ts'] },
});
