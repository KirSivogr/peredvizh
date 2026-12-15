import { ClientResponseError } from 'pocketbase';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { resetReferenceCache } from './lib/api';
import { pb } from './lib/pb';
import type { User } from './types';

interface AuthContextValue {
    user: User | null;
    login: (username: string, password: string) => Promise<void>;
    logout: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function readUser(): User | null {
    const record = pb.authStore.record;
    if (!pb.authStore.isValid || !record || record.collectionName !== 'users') {
        return null;
    }
    return record as User;
}

export function AuthProvider({ children }: { children: ReactNode }) {
    const [user, setUser] = useState<User | null>(readUser);

    useEffect(() => {
        const unsubscribe = pb.authStore.onChange(() => setUser(readUser()));

        if (pb.authStore.isValid) {
            // продлеваем сессию и получаем актуальные роль/склад
            pb.collection('users')
                .authRefresh()
                .catch((error: unknown) => {
                    const isAuthError = error instanceof ClientResponseError && error.status >= 400 && error.status < 500;
                    if (isAuthError) {
                        pb.authStore.clear();
                    }
                });
        }

        return unsubscribe;
    }, []);

    const login = useCallback(async (username: string, password: string) => {
        const { record } = await pb.collection<User>('users').authWithPassword(username, password);

        if (record.role !== 'admin' && record.role !== 'staff') {
            pb.authStore.clear();
            throw new Error('У пользователя не задана роль. Обратитесь к администратору.');
        }
        if (record.role === 'staff' && !record.warehouse) {
            pb.authStore.clear();
            throw new Error('Пользователь не привязан к складу. Обратитесь к администратору.');
        }
    }, []);

    const logout = useCallback(() => {
        resetReferenceCache();
        pb.authStore.clear();
    }, []);

    const value = useMemo(() => ({ user, login, logout }), [user, login, logout]);

    return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
    const context = useContext(AuthContext);
    if (!context) {
        throw new Error('useAuth используется вне AuthProvider');
    }
    return context;
}

/** Для экранов внутри авторизованной части приложения: пользователь там всегда есть. */
export function useUser(): User {
    const { user } = useAuth();
    if (!user) {
        throw new Error('useUser вызван без авторизации');
    }
    return user;
}
