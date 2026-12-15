import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';

const TOAST_DURATION_MS = 2500;

const ToastContext = createContext<(message: string) => void>(() => {});

/** Короткие сообщения о результате действия («Перемещение сохранено»). */
export function ToastProvider({ children }: { children: ReactNode }) {
    const [message, setMessage] = useState<string | null>(null);
    const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

    const show = useCallback((text: string) => {
        clearTimeout(timer.current);
        setMessage(text);
        timer.current = setTimeout(() => setMessage(null), TOAST_DURATION_MS);
    }, []);

    useEffect(() => () => clearTimeout(timer.current), []);

    return (
        <ToastContext.Provider value={show}>
            {children}
            <div role="status" aria-live="polite">
                {message && <div className="toast">{message}</div>}
            </div>
        </ToastContext.Provider>
    );
}

export function useToast(): (message: string) => void {
    return useContext(ToastContext);
}
