import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { useUser } from '../auth';
import { SectionBadge } from '../components/SectionBadge';
import { ErrorMessage, Loader } from '../components/Status';
import { fetchTransfers, loadReference, PAGE_SIZE, type ListFilter } from '../lib/api';
import { formatDayLabel, summarizeItems, wasEdited } from '../lib/format';
import { isAdmin } from '../lib/permissions';
import { indexById } from '../lib/report';
import { useAsync } from '../lib/useAsync';
import type { Transfer } from '../types';

type Chip = 'all' | 'in' | 'out' | 'kitchen' | 'bar';

const STAFF_CHIPS: { id: Chip; label: string }[] = [
    { id: 'all', label: 'Все' },
    { id: 'in', label: '↓ Получено' },
    { id: 'out', label: '↑ Отдано' },
];

const ADMIN_CHIPS: { id: Chip; label: string }[] = [
    { id: 'all', label: 'Все' },
    { id: 'kitchen', label: 'Кухня' },
    { id: 'bar', label: 'Бар' },
];

/** Подряд идущие перемещения одной даты — в одну группу (список уже отсортирован по дате). */
function groupByDate(transfers: Transfer[]): { date: string; items: Transfer[] }[] {
    const groups: { date: string; items: Transfer[] }[] = [];
    for (const transfer of transfers) {
        const last = groups.at(-1);
        if (last && last.date === transfer.date) {
            last.items.push(transfer);
        } else {
            groups.push({ date: transfer.date, items: [transfer] });
        }
    }
    return groups;
}

export function TransferListPage() {
    const user = useUser();
    const admin = isAdmin(user);
    const [limit, setLimit] = useState(PAGE_SIZE);
    const [chip, setChip] = useState<Chip>('all');

    const filter: ListFilter =
        chip === 'in' || chip === 'out'
            ? { direction: chip, warehouse: user.warehouse }
            : chip === 'kitchen' || chip === 'bar'
              ? { section: chip }
              : {};

    const reference = useAsync(loadReference, []);
    const list = useAsync(() => fetchTransfers(limit, filter), [limit, chip]);

    const products = useMemo(() => indexById(reference.data?.products ?? []), [reference.data]);
    const warehouses = useMemo(() => indexById(reference.data?.warehouses ?? []), [reference.data]);
    const warehouseName = (id: string) => warehouses.get(id)?.name ?? '…';

    /** Для склада — направление относительно себя, для админа — полный маршрут. */
    function describeRoute(transfer: Transfer): { text: string; kind: 'in' | 'out' | 'route' } {
        if (!admin && transfer.from_warehouse === user.warehouse) {
            return { text: `↑ Отдали → ${warehouseName(transfer.to_warehouse)}`, kind: 'out' };
        }
        if (!admin && transfer.to_warehouse === user.warehouse) {
            return { text: `↓ Получили ← ${warehouseName(transfer.from_warehouse)}`, kind: 'in' };
        }
        return {
            text: `${warehouseName(transfer.from_warehouse)} → ${warehouseName(transfer.to_warehouse)}`,
            kind: 'route',
        };
    }

    function selectChip(next: Chip) {
        setChip(next);
        setLimit(PAGE_SIZE);
    }

    const error = list.error ?? reference.error;
    // ленту рисуем, только когда есть и перемещения, и справочник: иначе названия сначала «…»,
    // потом подставляются — карточки меняют высоту и список прыгает
    const ready = Boolean(list.data && reference.data);
    const groups = ready ? groupByDate(list.data?.items ?? []) : [];

    return (
        <>
            <div className="page-head">
                <h1>Перемещения</h1>
            </div>

            <div className="chips" role="group" aria-label="Фильтр">
                {(admin ? ADMIN_CHIPS : STAFF_CHIPS).map(({ id, label }) => (
                    <button
                        key={id}
                        type="button"
                        className="chip"
                        aria-pressed={chip === id}
                        onClick={() => selectChip(id)}
                    >
                        {label}
                    </button>
                ))}
            </div>

            {error && (
                <ErrorMessage
                    message={error}
                    onRetry={() => {
                        list.reload();
                        reference.reload();
                    }}
                />
            )}

            {!ready && !error && <Loader />}

            {ready && list.data && list.data.items.length === 0 && (
                <div className="empty">
                    <p>{chip === 'all' ? 'Перемещений пока нет.' : 'Таких перемещений нет.'}</p>
                    {chip === 'all' && (
                        <Link to="/transfers/new" className="button button--primary">
                            Внести перемещение
                        </Link>
                    )}
                </div>
            )}

            {groups.map((group) => (
                <section key={group.date}>
                    <div className="day-label">{formatDayLabel(group.date)}</div>
                    <ul className="cards">
                        {group.items.map((transfer) => {
                            const route = describeRoute(transfer);
                            return (
                                <li key={transfer.id}>
                                    <Link to={`/transfers/${transfer.id}`} className="card">
                                        <div className="card__head">
                                            <SectionBadge section={transfer.section} />
                                            {wasEdited(transfer) && <span className="badge badge--warn">изменено</span>}
                                        </div>
                                        <div className={`card__route card__route--${route.kind}`}>{route.text}</div>
                                        <div className="card__text">{summarizeItems(transfer.items, products)}</div>
                                    </Link>
                                </li>
                            );
                        })}
                    </ul>
                </section>
            ))}

            {ready && list.data && list.data.totalItems > list.data.items.length && (
                <button
                    type="button"
                    className="button button--block load-more"
                    disabled={list.loading}
                    onClick={() => setLimit((value) => value + PAGE_SIZE)}
                >
                    {list.loading ? 'Загрузка…' : 'Показать ещё'}
                </button>
            )}
        </>
    );
}
