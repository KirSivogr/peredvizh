import PocketBase from 'pocketbase';

// Фронт и API на одном домене: в проде фронт раздаёт PocketBase, в dev — прокси Vite.
export const pb = new PocketBase('/');

// Иначе SDK отменяет одинаковые параллельные запросы (например, при двойном эффекте в StrictMode).
pb.autoCancellation(false);
