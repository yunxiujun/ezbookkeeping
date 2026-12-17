import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
export default defineConfig({
    plugins: [vue()],
    build: {
        rollupOptions: {
            input: { index: 'index.html', bridge: 'bridge.js' },
            output: {
                entryFileNames: (chunk) =>
                    chunk.name === 'bridge' ? 'bridge.js' : 'assets/[name]-[hash].js',
            },
        },
    },
})
