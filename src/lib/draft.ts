// Черновики формы в localStorage: заполненное не пропадает, если закрыть приложение посреди ввода.
// Хранилище может быть недоступно (приватный режим, переполнение) — тогда черновики просто не работают.

const PREFIX = 'transfer-draft:';

export function readDraft<T>(key: string): T | null {
    try {
        const raw = localStorage.getItem(PREFIX + key);
        return raw ? (JSON.parse(raw) as T) : null;
    } catch {
        return null;
    }
}

export function writeDraft<T>(key: string, value: T): void {
    try {
        localStorage.setItem(PREFIX + key, JSON.stringify(value));
    } catch {
        // без черновика форма работает как обычно
    }
}

export function clearDraft(key: string): void {
    try {
        localStorage.removeItem(PREFIX + key);
    } catch {
        // нечего очищать
    }
}
