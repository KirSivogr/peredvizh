import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useUser } from '../auth';
import { ProductTable, type ProductColumn } from '../components/ProductTable';
import { SectionBadge } from '../components/SectionBadge';
import { ErrorMessage, Loader } from '../components/Status';
import { errorMessage, fetchReportTransfers, loadReference, type ReportFilter } from '../lib/api';
import { exportReportToExcel } from '../lib/excel';
import { firstDayOfMonthISO, formatDate, todayISO, wasEdited } from '../lib/format';
import { SECTION_LABELS, SECTIONS } from '../lib/labels';
import { matchPreset, PERIOD_PRESETS, presetRange } from '../lib/periods';
import { allowedSections, isAdmin } from '../lib/permissions';
import { amountOf, buildReport, indexById, warehouseAmount } from '../lib/report';
import { useAsync } from '../lib/useAsync';
import type { Section } from '../types';

type ReportView = 'summary' | 'incoming' | 'outgoing' | 'list';

const VIEW_LABELS: Record<ReportView, string> = {
    summary: 'Итого',
    incoming: 'Приход по складам',
    outgoing: 'Расход по складам',
    list: 'Список',
};

function parseSection(value: string | null): Section | '' {
    return SECTIONS.find((section) => section === value) ?? '';
}

export function ReportPage() {
    const user = useUser();
    const admin = isAdmin(user);
    const sections = allowedSections(user);
    const [searchParams, setSearchParams] = useSearchParams();
    const [exporting, setExporting] = useState(false);
    const [exportError, setExportError] = useState<string | null>(null);

    // склад видит отчёт только по себе (и своему разделу) — это же проверяет сервер
    function readParams(params: URLSearchParams): ReportFilter & { view: string | null } {
        return {
            from: params.get('from') ?? firstDayOfMonthISO(),
            to: params.get('to') ?? todayISO(),
            warehouse: admin ? (params.get('warehouse') ?? '') : user.warehouse,
            section: sections.length === 1 ? sections[0] : parseSection(params.get('section')),
            includeDeleted: params.get('deleted') === '1',
            view: params.get('view'),
        };
    }

    // Фильтры — в состоянии страницы (меняются сразу) и дублируются в URL, чтобы пережить возврат из карточки.
    // Только из URL нельзя: React Router меняет его в фоновом переходе, и управляемый чекбокс не успевает отметиться.
    const [state, setState] = useState(() => readParams(searchParams));
    const urlKey = searchParams.toString();
    useEffect(() => {
        // URL поменялся извне (кнопки «назад/вперёд»)
        setState(readParams(new URLSearchParams(urlKey)));
    }, [urlKey]);

    const filter: ReportFilter = {
        from: state.from,
        to: state.to,
        warehouse: state.warehouse,
        section: state.section,
        includeDeleted: state.includeDeleted,
    };

    // по одному складу — приход/расход в одной таблице, сводный — по вкладкам
    const views: ReportView[] = filter.warehouse ? ['summary', 'list'] : ['summary', 'incoming', 'outgoing', 'list'];
    const view = views.find((value) => value === state.view) ?? 'summary';

    function updateParams(patch: Partial<ReportFilter> & { view?: ReportView }) {
        const next = { ...filter, view, ...patch };
        setState(next);
        const params = new URLSearchParams({ from: next.from, to: next.to });
        if (admin && next.warehouse) {
            params.set('warehouse', next.warehouse);
        }
        if (sections.length > 1 && next.section) {
            params.set('section', next.section);
        }
        if (next.includeDeleted) {
            params.set('deleted', '1');
        }
        if (next.view !== 'summary') {
            params.set('view', next.view);
        }
        setSearchParams(params, { replace: true });
    }

    const reference = useAsync(loadReference, []);
    const transfers = useAsync(
        () => fetchReportTransfers(filter),
        [filter.from, filter.to, filter.warehouse, filter.section, filter.includeDeleted],
    );

    const report = useMemo(
        () =>
            transfers.data && reference.data
                ? buildReport(transfers.data, reference.data.products, reference.data.warehouses)
                : null,
        [transfers.data, reference.data],
    );
    const products = useMemo(() => indexById(reference.data?.products ?? []), [reference.data]);
    const warehouses = useMemo(() => indexById(reference.data?.warehouses ?? []), [reference.data]);
    const warehouseName = (id: string) => warehouses.get(id)?.name ?? '…';

    const scopeLabel = [
        `Склад: ${filter.warehouse ? warehouseName(filter.warehouse) : 'все склады'}`,
        `Раздел: ${filter.section ? SECTION_LABELS[filter.section] : 'кухня и бар'}`,
    ].join(' · ');
    const invalidPeriod = filter.from > filter.to;

    function productColumns(): ProductColumn[] {
        if (!report) {
            return [];
        }
        if (filter.warehouse) {
            return [
                {
                    key: 'in',
                    title: 'Получено',
                    value: (id) => warehouseAmount(report.incoming, id, filter.warehouse),
                },
                {
                    key: 'out',
                    title: 'Отдано',
                    value: (id) => warehouseAmount(report.outgoing, id, filter.warehouse),
                },
            ];
        }
        if (view === 'incoming' || view === 'outgoing') {
            return report.warehouseIds.map((warehouseId) => ({
                key: warehouseId,
                title: warehouseName(warehouseId),
                value: (id) => warehouseAmount(report[view], id, warehouseId),
            }));
        }
        return [{ key: 'total', title: 'Перемещено', value: (id) => amountOf(report.total.get(id)) }];
    }

    async function handleExport() {
        if (!transfers.data || !reference.data) {
            return;
        }
        setExporting(true);
        setExportError(null);
        try {
            // справочник — свежий: пересчёт единиц (порции → литры) могли поменять в админке
            const fresh = await loadReference({ fresh: true });
            await exportReportToExcel({
                from: filter.from,
                to: filter.to,
                warehouse: filter.warehouse,
                scopeLabel,
                transfers: transfers.data,
                products: fresh.products,
                warehouses: fresh.warehouses,
            });
        } catch (err) {
            setExportError(errorMessage(err));
        } finally {
            setExporting(false);
        }
    }

    const error = reference.error ?? transfers.error;

    return (
        <div className="report">
            <div className="page-head">
                <h1>Отчёт</h1>
                <button
                    type="button"
                    className="button button--primary"
                    disabled={!report || exporting}
                    onClick={handleExport}
                >
                    {exporting ? 'Формирование…' : 'Выгрузить в Excel'}
                </button>
            </div>

            <div className="chips" role="group" aria-label="Период">
                {PERIOD_PRESETS.map(({ id, label }) => (
                    <button
                        key={id}
                        type="button"
                        className="chip"
                        aria-pressed={matchPreset(filter.from, filter.to) === id}
                        onClick={() => updateParams(presetRange(id))}
                    >
                        {label}
                    </button>
                ))}
            </div>

            <div className="filters">
                <label className="field">
                    <span className="field__label">С</span>
                    <input type="date" value={filter.from} onChange={(event) => updateParams({ from: event.target.value })} />
                </label>
                <label className="field">
                    <span className="field__label">По</span>
                    <input type="date" value={filter.to} onChange={(event) => updateParams({ to: event.target.value })} />
                </label>
                {admin ? (
                    <label className="field">
                        <span className="field__label">Склад</span>
                        <select value={filter.warehouse} onChange={(event) => updateParams({ warehouse: event.target.value })}>
                            <option value="">Все склады</option>
                            {reference.data?.warehouses.map((warehouse) => (
                                <option key={warehouse.id} value={warehouse.id}>
                                    {warehouse.name}
                                </option>
                            ))}
                        </select>
                    </label>
                ) : (
                    <div className="field">
                        <span className="field__label">Склад</span>
                        <div className="field__static">{warehouseName(user.warehouse)}</div>
                    </div>
                )}
                {sections.length > 1 ? (
                    <label className="field">
                        <span className="field__label">Раздел</span>
                        <select
                            value={filter.section}
                            onChange={(event) => updateParams({ section: parseSection(event.target.value) })}
                        >
                            <option value="">Кухня и бар</option>
                            {SECTIONS.map((section) => (
                                <option key={section} value={section}>
                                    {SECTION_LABELS[section]}
                                </option>
                            ))}
                        </select>
                    </label>
                ) : (
                    <div className="field">
                        <span className="field__label">Раздел</span>
                        <div className="field__static">{SECTION_LABELS[sections[0]]}</div>
                    </div>
                )}
                <label className="checkbox">
                    <input
                        type="checkbox"
                        checked={filter.includeDeleted}
                        onChange={(event) => updateParams({ includeDeleted: event.target.checked })}
                    />
                    Показать удалённые
                </label>
            </div>

            {invalidPeriod && <div className="alert alert--warning">Начало периода позже конца</div>}
            {error && (
                <ErrorMessage
                    message={error}
                    onRetry={() => {
                        reference.reload();
                        transfers.reload();
                    }}
                />
            )}
            {exportError && <ErrorMessage message={exportError} />}
            {!report && !error && <Loader />}

            {report && transfers.data && (
                <div className={transfers.loading ? 'report__body report__body--loading' : 'report__body'}>
                    <div className="tabs" role="tablist">
                        {views.map((value) => (
                            <button
                                key={value}
                                type="button"
                                role="tab"
                                aria-selected={value === view}
                                className="tabs__item"
                                onClick={() => updateParams({ view: value })}
                            >
                                {value === 'summary' && filter.warehouse ? 'Приход и расход' : VIEW_LABELS[value]}
                            </button>
                        ))}
                    </div>

                    <p className="muted">
                        Перемещений за период: {report.transferCount}
                        {transfers.loading && ' · обновление…'}
                    </p>

                    {view !== 'list' &&
                        (report.productIds.length === 0 ? (
                            <p className="muted">Нет данных за выбранный период</p>
                        ) : (
                            <ProductTable
                                productIds={report.productIds}
                                products={products}
                                groupBySection={!filter.section}
                                columns={productColumns()}
                            />
                        ))}

                    {view === 'list' &&
                        (transfers.data.length === 0 ? (
                            <p className="muted">Нет перемещений</p>
                        ) : (
                            <div className="table-wrap">
                                <table className="table">
                                    <thead>
                                        <tr>
                                            <th>Дата</th>
                                            <th>Раздел</th>
                                            <th>Откуда → куда</th>
                                            <th className="num">Позиций</th>
                                            <th>Статус</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {transfers.data.map((transfer) => (
                                            <tr key={transfer.id} className={transfer.deleted ? 'row--deleted' : undefined}>
                                                <td>
                                                    <Link to={`/transfers/${transfer.id}`}>{formatDate(transfer.date)}</Link>
                                                </td>
                                                <td>
                                                    <SectionBadge section={transfer.section} />
                                                </td>
                                                <td>
                                                    {warehouseName(transfer.from_warehouse)} →{' '}
                                                    {warehouseName(transfer.to_warehouse)}
                                                </td>
                                                <td className="num">{transfer.items.length}</td>
                                                <td>
                                                    {transfer.deleted && <span className="badge badge--delete">удалено</span>}
                                                    {!transfer.deleted && wasEdited(transfer) && (
                                                        <span className="badge badge--update">изменено</span>
                                                    )}
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        ))}
                </div>
            )}
        </div>
    );
}
