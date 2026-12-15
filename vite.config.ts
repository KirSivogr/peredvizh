import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

const POCKETBASE_URL = 'http://127.0.0.1:8090';

export default defineConfig({
    define: {
        // время сборки — показывается в приложении, чтобы видеть, какая версия открыта на телефоне
        __APP_BUILD__: JSON.stringify(new Date().toISOString()),
    },
    plugins: [
        react(),
        VitePWA({
            registerType: 'autoUpdate',
            // регистрируем сами (src/pwa.ts): нужна перезагрузка на новую версию и регулярная проверка обновлений
            injectRegister: false,
            includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
            manifest: {
                name: 'Силичи — перемещения',
                short_name: 'Перемещения',
                lang: 'ru',
                start_url: '/',
                display: 'standalone',
                background_color: '#F2F4F8',
                theme_color: '#0C2340',
                icons: [
                    { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
                    { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
                    { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
                ],
            },
            workbox: {
                // новая версия активируется сразу и берёт под управление открытые страницы
                // (плагин включает это сам только при injectRegister: 'auto', а у нас регистрация своя)
                skipWaiting: true,
                clientsClaim: true,
                // шрифты (Golos Text) тоже кладём в кеш — приложение открывается без сети и без подмены шрифта
                globPatterns: ['**/*.{js,css,html,woff2,png,svg}'],
                // API и админку PocketBase service worker не трогает
                navigateFallbackDenylist: [/^\/api\//, /^\/_\//],
                // exceljs грузится отдельным чанком ~1 МБ
                maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
            },
        }),
    ],
    build: {
        // PocketBase раздаёт статику из pb_public — фронт и API на одном домене
        outDir: 'pb/pb_public',
        emptyOutDir: true,
        // exceljs (~940 КБ) — отдельный чанк, грузится только при выгрузке в Excel
        chunkSizeWarningLimit: 1000,
    },
    server: {
        host: true,
        proxy: {
            '/api': POCKETBASE_URL,
            '/_': POCKETBASE_URL,
        },
    },
});
