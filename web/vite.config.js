import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  build: { chunkSizeWarningLimit: 1500 },
  server: {
    fs: { allow: ['..'] },
    // 로컬 개발: worker 폴더에서 npx wrangler dev를 켜 두면 /api가 그쪽으로 간다
    proxy: { '/api': 'http://127.0.0.1:8787' },
  },
});
