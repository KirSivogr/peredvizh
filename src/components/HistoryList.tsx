import { formatDateTime } from '../lib/format';
import { describeChanges } from '../lib/history';
import type { HistoryAction, HistoryEntry, Product, Warehouse } from '../types';

const ACTION_LABELS: Record<HistoryAction, string> = {
    create: 'Создано',
    update: 'Изменено',
    delete: 'Удалено',
};

const ACTION_BADGES: Record<HistoryAction, string> = {
    create: 'badge badge--create',
    update: 'badge badge--warn',
    delete: 'badge badge--danger',
};

interface HistoryListProps {
    entries: HistoryEntry[];
    products: Map<string, Product>;
    warehouses: Map<string, Warehouse>;
}

export function HistoryList({ entries, products, warehouses }: HistoryListProps) {
    if (entries.length === 0) {
        return <p className="muted">История пуста</p>;
    }

    return (
        <ol className="history">
            {entries.map((entry) => {
                const changes = describeChanges(entry, products, warehouses);
                return (
                    <li key={entry.id} className="history__item">
                        <div className="history__head">
                            <span className={ACTION_BADGES[entry.action]}>{ACTION_LABELS[entry.action]}</span>
                            <span>{formatDateTime(entry.created)}</span>
                            {entry.actor && <span className="muted">{entry.actor}</span>}
                        </div>
                        {changes.length > 0 && (
                            <ul className="history__changes">
                                {changes.map((change, index) => (
                                    <li key={index}>{change}</li>
                                ))}
                            </ul>
                        )}
                    </li>
                );
            })}
        </ol>
    );
}
