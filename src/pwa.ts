import { registerSW } from 'virtual:pwa-register';

const UPDATE_CHECK_INTERVAL_MS = 60 * 60 * 1000;
const FORM_PATH = /^\/transfers\/(new|[^/]+\/edit)$/;

/**
 * Установленное на телефон приложение может неделями не перезапускаться и жить на старой версии.
 * Поэтому проверяем обновление при каждом возвращении в приложение и раз в час,
 * а когда новая версия установлена — перезагружаемся.
 */
export function setupPwa(): void {
    registerSW({
        immediate: true,
        onNeedReload() {
            if (!FORM_PATH.test(window.location.pathname)) {
                window.location.reload();
                return;
            }
            // посреди ввода не перебиваем: перезагрузимся, когда приложение свернут (черновик сохранится)
            document.addEventListener(
                'visibilitychange',
                () => {
                    if (document.visibilityState === 'hidden') {
                        window.location.reload();
                    }
                },
                { once: true },
            );
        },
        onRegisteredSW(_url, registration) {
            if (!registration) {
                return;
            }
            const checkForUpdate = () => {
                if (navigator.onLine) {
                    registration.update().catch(() => {
                        // нет сети или сервер недоступен — проверим в следующий раз
                    });
                }
            };
            setInterval(checkForUpdate, UPDATE_CHECK_INTERVAL_MS);
            document.addEventListener('visibilitychange', () => {
                if (document.visibilityState === 'visible') {
                    checkForUpdate();
                }
            });
        },
    });
}
