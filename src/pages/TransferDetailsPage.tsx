import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useUser } from '../auth';
import { HistoryList } from '../components/HistoryList';
import { ItemsTable } from '../components/ItemsTable';
import { SectionBadge } from '../components/SectionBadge';
import { ErrorMessage, Loader } from '../components/Status';
import { useToast } from '../components/Toast';
import { deleteTransfer, errorMessage, fetchTransfer, fetchTransferHistory, loadReference } from '../lib/api';
import { formatDateTime, formatDateWithWeekday, wasEdited } from '../lib/format';
import { canEditTransfer } from '../lib/permissions';
import { indexById } from '../lib/report';
import { useAsync } from '../lib/useAsync';

export function TransferDetailsPage() {
    const { id = '' } = useParams();
    const user = useUser();
    const navigate = useNavigate();
    const toast = useToast();
    const [deleting, setDeleting] = useState(false);
    const [actionError, setActionError] = useState<string | null>(null);

    const data = useAsync(async () => {
        const [transfer, reference, history] = await Promise.all([
            fetchTransfer(id),
            loadReference(),
            fetchTransferHistory(id),
        ]);
        return {
            transfer,
            history,
            products: indexById(reference.products),
            warehouses: indexById(reference.warehouses),
        };
    }, [id]);

    function goBack() {
        // react-router хранит позицию в history.state.idx — возвращаемся назад, если есть куда (сохранятся фильтры отчёта)
        const historyIndex = (window.history.state as { idx?: number } | null)?.idx ?? 0;
        if (historyIndex > 0) {
            navigate(-1);
        } else {
            navigate('/transfers');
        }
    }

    if (data.error) {
        return <ErrorMessage message={data.error} onRetry={data.reload} />;
    }
    if (!data.data) {
        return <Loader />;
    }

    const { transfer, history, products, warehouses } = data.data;
    const warehouseName = (warehouseId: string) => warehouses.get(warehouseId)?.name ?? '—';

    async function handleDelete() {
        if (!window.confirm('Удалить перемещение? Оно пропадёт из отчёта, но останется в истории.')) {
            return;
        }
        setDeleting(true);
        setActionError(null);
        try {
            await deleteTransfer(transfer.id);
            toast('Перемещение удалено');
            navigate('/transfers', { replace: true });
        } catch (err) {
            setActionError(errorMessage(err));
            setDeleting(false);
        }
    }

    return (
        <>
            <button type="button" className="button button--ghost back" onClick={goBack}>
                ← Назад
            </button>

            <div className="page-head">
                <h1>Перемещение {formatDateWithWeekday(transfer.date)}</h1>
            </div>

            {transfer.deleted && (
                <div className="alert alert--warning">Перемещение удалено и не учитывается в отчёте</div>
            )}

            <div className="card__head">
                <SectionBadge section={transfer.section} />
                {wasEdited(transfer) && <span className="badge badge--warn">изменено</span>}
            </div>
            <div className="route-view">
                <span className={transfer.from_warehouse === user.warehouse ? 'route-view__own' : undefined}>
                    {warehouseName(transfer.from_warehouse)}
                </span>
                <span className="route-view__arrow">→</span>
                <span className={transfer.to_warehouse === user.warehouse ? 'route-view__own' : undefined}>
                    {warehouseName(transfer.to_warehouse)}
                </span>
            </div>

            <dl className="meta">
                <dt>Создано</dt>
                <dd>{formatDateTime(transfer.created)}</dd>
                {wasEdited(transfer) && (
                    <>
                        <dt>Изменено</dt>
                        <dd>{formatDateTime(transfer.updated)}</dd>
                    </>
                )}
                {transfer.comment && (
                    <>
                        <dt>Комментарий</dt>
                        <dd>{transfer.comment}</dd>
                    </>
                )}
            </dl>

            <ItemsTable items={transfer.items} products={products} />

            {actionError && <ErrorMessage message={actionError} />}

            {canEditTransfer(user, transfer) && (
                <div className="actions">
                    <Link to={`/transfers/${transfer.id}/edit`} className="button button--primary">
                        Редактировать
                    </Link>
                    <button type="button" className="button button--danger" disabled={deleting} onClick={handleDelete}>
                        {deleting ? 'Удаление…' : 'Удалить'}
                    </button>
                </div>
            )}

            <h2>История изменений</h2>
            <HistoryList entries={history} products={products} warehouses={warehouses} />
        </>
    );
}
