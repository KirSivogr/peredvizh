import { useCallback, useEffect, useState, type DependencyList } from 'react';
import { errorMessage } from './api';

interface AsyncState<T> {
    data: T | undefined;
    error: string | null;
    loading: boolean;
}

/**
 * Загрузка данных с отменой устаревших ответов.
 * При перезагрузке предыдущие данные остаются на экране, пока не придут новые.
 */
export function useAsync<T>(load: () => Promise<T>, deps: DependencyList) {
    const [state, setState] = useState<AsyncState<T>>({ data: undefined, error: null, loading: true });
    const [version, setVersion] = useState(0);

    useEffect(() => {
        let cancelled = false;
        setState((prev) => ({ ...prev, loading: true, error: null }));

        load().then(
            (data) => {
                if (!cancelled) {
                    setState({ data, error: null, loading: false });
                }
            },
            (error: unknown) => {
                if (!cancelled) {
                    setState((prev) => ({ data: prev.data, error: errorMessage(error), loading: false }));
                }
            },
        );

        return () => {
            cancelled = true;
        };
    }, [...deps, version]);

    const reload = useCallback(() => setVersion((value) => value + 1), []);

    return { ...state, reload };
}
