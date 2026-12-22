import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// 배포할 때마다 달라지는 값. version.json으로도 내보내서, 열려 있던 앱이 새 버전이 나왔는지 알 수 있다 (src/update.js)
const version = process.env.GITHUB_SHA || `local-${Date.now()}`;

export default defineConfig({
  define: { __APP_VERSION__: JSON.stringify(version) },
  plugins: [
    react(),
    { name: 'app-version', generateBundle() { this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ version }) }); } },
  ],
  build: { chunkSizeWarningLimit: 1500 },
  server: {
    fs: { allow: ['..'] },
    // 로컬 개발: worker 폴더에서 npx wrangler dev를 켜 두면 /api가 그쪽으로 간다
    proxy: { '/api': 'http://127.0.0.1:8787' },
  },
});
