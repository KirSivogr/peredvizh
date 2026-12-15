export function Loader() {
    return <p className="muted">Загрузка…</p>;
}

export function ErrorMessage({ message, onRetry }: { message: string; onRetry?: () => void }) {
    return (
        <div className="alert alert--error" role="alert">
            <span>{message}</span>
            {onRetry && (
                <button type="button" className="button button--ghost" onClick={onRetry}>
                    Повторить
                </button>
            )}
        </div>
    );
}
