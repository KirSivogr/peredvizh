import { ClientResponseError } from 'pocketbase';
import { useState, type FormEvent } from 'react';
import { useAuth } from '../auth';
import { AppVersion } from '../components/Layout';
import { ErrorMessage } from '../components/Status';
import { errorMessage } from '../lib/api';

export function LoginPage() {
    const { login } = useAuth();
    const [username, setUsername] = useState('');
    const [password, setPassword] = useState('');
    const [error, setError] = useState<string | null>(null);
    const [submitting, setSubmitting] = useState(false);

    async function handleSubmit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        setSubmitting(true);
        setError(null);
        try {
            await login(username.trim().toLowerCase(), password);
        } catch (err) {
            const isWrongCredentials = err instanceof ClientResponseError && err.status === 400;
            setError(isWrongCredentials ? 'Неверный логин или пароль' : errorMessage(err));
            setSubmitting(false);
        }
    }

    return (
        <main className="login">
            <form className="login__form" onSubmit={handleSubmit}>
                <img className="login__logo" src="/apple-touch-icon.png" alt="" />
                <h1>Перемещения</h1>
                <label className="field">
                    <span className="field__label">Логин</span>
                    <input
                        type="text"
                        autoComplete="username"
                        autoCapitalize="none"
                        autoCorrect="off"
                        spellCheck={false}
                        required
                        value={username}
                        onChange={(event) => setUsername(event.target.value)}
                    />
                </label>
                <label className="field">
                    <span className="field__label">Пароль</span>
                    <input
                        type="password"
                        autoComplete="current-password"
                        required
                        value={password}
                        onChange={(event) => setPassword(event.target.value)}
                    />
                </label>
                {error && <ErrorMessage message={error} />}
                <button type="submit" className="button button--primary button--block" disabled={submitting}>
                    {submitting ? 'Вход…' : 'Войти'}
                </button>
                <AppVersion />
            </form>
        </main>
    );
}
