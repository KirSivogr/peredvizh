import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router';
import { useUser } from '../auth';
import { QuantityInput } from '../components/QuantityInput';
import { SectionBadge } from '../components/SectionBadge';
import { ErrorMessage, Loader } from '../components/Status';
import { useToast } from '../components/Toast';
import {
    createTransfer,
    errorMessage,
    fetchTransfer,
    fetchTransfers,
    loadReference,
    updateTransfer,
    type Reference,
} from '../lib/api';
import { clearDraft, readDraft, writeDraft } from '../lib/draft';
import { formatDate, formatDateWithWeekday, formatNumber, formatTime, parseQuantity, todayISO } from '../lib/format';
import { isDecimalUnit, SECTION_LABELS, UNIT_LABELS } from '../lib/labels';
import { allowedSections, canEditTransfer, isAdmin } from '../lib/permissions';
import { indexById } from '../lib/report';
import { useAsync } from '../lib/useAsync';
import type { Product, Section, Transfer, TransferItem, User, Warehouse } from '../types';

/** Сколько последних перемещений смотреть, чтобы найти частые товары и «прошлое» перемещение. */
const RECENT_LIMIT = 50;
const FREQUENT_LIMIT = 10;

type InputValues = Record<string, string>;

interface FormState {
    date: string;
    section: Section;
    from: string;
    to: string;
    comment: string;
    values: InputValues;
}

interface StoredDraft extends FormState {
    savedAt: number;
    /** `updated` редактируемого перемещения: если запись с тех пор изменили, черновик устарел */
    base: string | null;
}

export function TransferFormPage() {
    const { id } = useParams();
    const user = useUser();
    const data = useAsync(async () => {
        const [reference, transfer, recent] = await Promise.all([
            loadReference(),
            id ? fetchTransfer(id) : null,
            fetchTransfers(RECENT_LIMIT),
        ]);
        return { reference, transfer, recent: recent.items };
    }, [id]);

    if (data.error) {
        return <ErrorMessage message={data.error} onRetry={data.reload} />;
    }
    if (!data.data) {
        return <Loader />;
    }
    if (data.data.transfer && !canEditTransfer(user, data.data.transfer)) {
        return <ErrorMessage message="Это перемещение изменить нельзя: оно удалено или создано другим складом." />;
    }

    return (
        <TransferForm
            key={id ?? 'new'}
            reference={data.data.reference}
            transfer={data.data.transfer}
            recent={data.data.recent}
        />
    );
}

/** Поле, при фокусе на котором на телефоне открывается клавиатура. */
function isTextField(target: EventTarget | null): boolean {
    return target instanceof HTMLElement && target.matches('input[type="text"], input[type="search"], textarea');
}

/**
 * iOS не поднимает fixed-элементы над клавиатурой: панель «плавает» посреди экрана, поэтому на время ввода прячем её.
 * На Android страница ужимается под клавиатуру (interactive-widget в index.html), и панель стоит прямо над ней.
 */
function isIOS(): boolean {
    return typeof CSS !== 'undefined' && CSS.supports('-webkit-touch-callout', 'none');
}

function toInputValue(quantity: number): string {
    return String(quantity).replace('.', ',');
}

/** Для нового перемещения: склад точки обычно получает с главного, главный — отдаёт. */
function initialState(user: User, warehouses: Warehouse[], transfer: Transfer | null, sections: readonly Section[]): FormState {
    if (transfer) {
        return {
            date: transfer.date,
            section: transfer.section,
            from: transfer.from_warehouse,
            to: transfer.to_warehouse,
            comment: transfer.comment,
            values: Object.fromEntries(transfer.items.map((item) => [item.product, toInputValue(item.quantity)])),
        };
    }

    const main = warehouses.find((warehouse) => warehouse.main && !warehouse.archived);
    let from = '';
    let to = '';
    if (isAdmin(user)) {
        from = main?.id ?? '';
    } else if (main && main.id !== user.warehouse) {
        from = main.id;
        to = user.warehouse;
    } else {
        from = user.warehouse;
    }

    return { date: todayISO(), section: sections[0], from, to, comment: '', values: {} };
}

function collectItems(products: Product[], values: InputValues): { items: TransferItem[] } | { error: string } {
    const items: TransferItem[] = [];

    for (const product of products) {
        const raw = values[product.id];
        if (!raw) {
            continue;
        }
        const decimal = isDecimalUnit(product.unit);
        const parsed = parseQuantity(raw, decimal);
        if (!parsed.ok) {
            return {
                error: decimal
                    ? `${product.name}: число, не больше 3 знаков после запятой`
                    : `${product.name}: только целое число`,
            };
        }
        if (parsed.value) {
            items.push({ product: product.id, quantity: parsed.value });
        }
    }

    return { items };
}

function TransferForm({ reference, transfer, recent }: { reference: Reference; transfer: Transfer | null; recent: Transfer[] }) {
    const user = useUser();
    const navigate = useNavigate();
    const toast = useToast();
    const sections = allowedSections(user);
    const draftKey = `${user.id}:${transfer?.id ?? 'new'}`;
    const draftBase = transfer?.updated ?? null;

    const [initial] = useState(() => initialState(user, reference.warehouses, transfer, sections));
    const [restoredDraft] = useState(() => {
        const draft = readDraft<StoredDraft>(draftKey);
        if (!draft || draft.base !== draftBase || !sections.includes(draft.section)) {
            return null;
        }
        return draft;
    });
    const [form, setForm] = useState<FormState>(() =>
        restoredDraft
            ? {
                  date: restoredDraft.date,
                  section: restoredDraft.section,
                  from: restoredDraft.from,
                  to: restoredDraft.to,
                  comment: restoredDraft.comment,
                  values: restoredDraft.values,
              }
            : initial,
    );
    const [showDraftNotice, setShowDraftNotice] = useState(restoredDraft !== null);
    const [search, setSearch] = useState('');
    const [error, setError] = useState<string | null>(null);
    const [review, setReview] = useState<TransferItem[] | null>(null);
    const [submitting, setSubmitting] = useState(false);
    const [saveError, setSaveError] = useState<string | null>(null);
    const [typing, setTyping] = useState(false);

    const isDirty = JSON.stringify(form) !== JSON.stringify(initial);

    // черновик пишется с небольшой задержкой после каждого изменения
    useEffect(() => {
        const timer = setTimeout(() => {
            if (isDirty) {
                writeDraft<StoredDraft>(draftKey, { ...form, savedAt: Date.now(), base: draftBase });
            } else {
                clearDraft(draftKey);
            }
        }, 400);
        return () => clearTimeout(timer);
    }, [form, isDirty, draftKey, draftBase]);

    // архивные товары/склады показываем, только если они уже есть в редактируемом перемещении
    const usedProductIds = new Set(transfer?.items.map((item) => item.product));
    const sectionProducts = reference.products.filter(
        (product) => product.section === form.section && (!product.archived || usedProductIds.has(product.id)),
    );
    const warehouseOptions = reference.warehouses.filter(
        (warehouse) => !warehouse.archived || warehouse.id === form.from || warehouse.id === form.to,
    );
    const filledCount = sectionProducts.filter((product) => form.values[product.id]).length;

    const frequency = useMemo(() => {
        const counts = new Map<string, number>();
        for (const item of recent.filter((t) => t.section === form.section).flatMap((t) => t.items)) {
            counts.set(item.product, (counts.get(item.product) ?? 0) + 1);
        }
        return counts;
    }, [recent, form.section]);

    const frequentProducts = sectionProducts
        .filter((product) => frequency.has(product.id))
        .sort((a, b) => (frequency.get(b.id) ?? 0) - (frequency.get(a.id) ?? 0))
        .slice(0, FREQUENT_LIMIT);
    const frequentIds = new Set(frequentProducts.map((product) => product.id));

    const query = search.trim().toLowerCase();
    const searchResults = query
        ? sectionProducts.filter(
              (product) => product.name.toLowerCase().includes(query) || product.code.toLowerCase().includes(query),
          )
        : null;

    const lastTransfer = transfer ? null : (recent.find((t) => t.section === form.section) ?? null);
    const warehouses = useMemo(() => indexById(reference.warehouses), [reference.warehouses]);
    const warehouseName = (id: string) => warehouses.get(id)?.name ?? '—';

    function update(patch: Partial<FormState>) {
        setForm((prev) => ({ ...prev, ...patch }));
    }

    function setValue(productId: string, value: string) {
        setForm((prev) => {
            const values = { ...prev.values };
            if (value.trim()) {
                values[productId] = value;
            } else {
                delete values[productId];
            }
            return { ...prev, values };
        });
    }

    function changeSection(next: Section) {
        if (next === form.section) {
            return;
        }
        if (filledCount > 0 && !window.confirm('Сменить раздел? Заполненные количества будут очищены.')) {
            return;
        }
        setSearch('');
        update({ section: next, values: {} });
    }

    function repeatLast() {
        if (!lastTransfer) {
            return;
        }
        if (filledCount > 0 && !window.confirm('Заменить заполненное данными прошлого перемещения?')) {
            return;
        }
        const available = new Set(sectionProducts.map((product) => product.id));
        update({
            from: lastTransfer.from_warehouse,
            to: lastTransfer.to_warehouse,
            values: Object.fromEntries(
                lastTransfer.items
                    .filter((item) => available.has(item.product))
                    .map((item) => [item.product, toInputValue(item.quantity)]),
            ),
        });
    }

    function discardDraft() {
        clearDraft(draftKey);
        setForm(initial);
        setShowDraftNotice(false);
    }

    function cancel() {
        if (isDirty && !window.confirm('Выйти без сохранения? Заполненное будет удалено.')) {
            return;
        }
        clearDraft(draftKey);
        navigate(transfer ? `/transfers/${transfer.id}` : '/transfers');
    }

    function openReview(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();

        if (!form.date) {
            setError('Укажите дату');
            return;
        }
        if (!form.from || !form.to) {
            setError('Укажите склады «откуда» и «куда»');
            return;
        }
        if (form.from === form.to) {
            setError('Склады «откуда» и «куда» должны различаться');
            return;
        }
        if (!isAdmin(user) && form.from !== user.warehouse && form.to !== user.warehouse) {
            setError('Один из складов должен быть вашим');
            return;
        }

        const result = collectItems(sectionProducts, form.values);
        if ('error' in result) {
            setError(result.error);
            return;
        }
        if (result.items.length === 0) {
            setError('Заполните хотя бы одну позицию');
            return;
        }

        setError(null);
        setSaveError(null);
        setReview(result.items);
    }

    async function save(items: TransferItem[]) {
        setSubmitting(true);
        setSaveError(null);
        try {
            const input = {
                date: form.date,
                section: form.section,
                from_warehouse: form.from,
                to_warehouse: form.to,
                comment: form.comment.trim(),
                items,
            };
            const saved = transfer ? await updateTransfer(transfer.id, input) : await createTransfer(input);
            clearDraft(draftKey);
            toast(transfer ? 'Изменения сохранены' : 'Перемещение сохранено');
            navigate(`/transfers/${saved.id}`, { replace: true });
        } catch (err) {
            setSaveError(errorMessage(err));
            setSubmitting(false);
        }
    }

    function renderRows(products: Product[]) {
        return (
            <ul className="product-list">
                {products.map((product) => (
                    <li
                        key={product.id}
                        className={form.values[product.id] ? 'product-row product-row--filled' : 'product-row'}
                    >
                        <span className="product-row__name">
                            {product.name}
                            {product.archived && <span className="badge"> архив</span>}
                        </span>
                        <QuantityInput
                            product={product}
                            value={form.values[product.id] ?? ''}
                            onChange={(value) => setValue(product.id, value)}
                        />
                    </li>
                ))}
            </ul>
        );
    }

    const otherProducts = sectionProducts.filter((product) => !frequentIds.has(product.id));

    return (
        <form
            className="transfer-form"
            data-section={form.section}
            onSubmit={openReview}
            onFocus={(event) => setTyping(isIOS() && isTextField(event.target))}
            onBlur={(event) => {
                if (!isTextField(event.relatedTarget)) {
                    setTyping(false);
                }
            }}
        >
            <div className="page-head">
                <h1>{transfer ? 'Изменение перемещения' : 'Новое перемещение'}</h1>
            </div>

            {showDraftNotice && restoredDraft && (
                <div className="alert alert--info">
                    <span>Восстановлен черновик от {formatTime(restoredDraft.savedAt)}</span>
                    <button type="button" className="button button--ghost" onClick={discardDraft}>
                        Начать заново
                    </button>
                </div>
            )}

            <div className="form-row">
                <label className="field">
                    <span className="field__label">Дата</span>
                    <input
                        type="date"
                        required
                        value={form.date}
                        max={todayISO()}
                        onChange={(event) => update({ date: event.target.value })}
                    />
                </label>

                <div className="field">
                    <span className="field__label">Раздел</span>
                    {sections.length > 1 ? (
                        <div className="segmented" role="radiogroup" aria-label="Раздел">
                            {sections.map((value) => (
                                <button
                                    key={value}
                                    type="button"
                                    role="radio"
                                    aria-checked={value === form.section}
                                    className="segmented__item"
                                    data-section={value}
                                    onClick={() => changeSection(value)}
                                >
                                    {SECTION_LABELS[value]}
                                </button>
                            ))}
                        </div>
                    ) : (
                        <div>
                            <span className="section-static">{SECTION_LABELS[form.section]}</span>
                        </div>
                    )}
                </div>
            </div>

            <div className="route">
                <RoutePlate
                    label="Откуда"
                    value={form.from}
                    user={user}
                    warehouses={warehouseOptions}
                    onChange={(value) => update({ from: value })}
                />
                <button
                    type="button"
                    className="route__swap"
                    aria-label="Поменять склады местами"
                    onClick={() => update({ from: form.to, to: form.from })}
                >
                    ⇄
                </button>
                <RoutePlate
                    label="Куда"
                    value={form.to}
                    user={user}
                    warehouses={warehouseOptions}
                    onChange={(value) => update({ to: value })}
                />
            </div>

            {/* кнопка не прячется после первого ввода — иначе весь список прыгает вверх под пальцем */}
            {lastTransfer && (
                <button type="button" className="repeat" onClick={repeatLast}>
                    <b>↻ Как в прошлый раз</b>
                    <span>
                        {formatDate(lastTransfer.date)} · {warehouseName(lastTransfer.from_warehouse)} →{' '}
                        {warehouseName(lastTransfer.to_warehouse)} · {lastTransfer.items.length} поз.
                    </span>
                </button>
            )}

            <label className="field">
                <span className="field__label">Поиск товара</span>
                <input
                    type="search"
                    placeholder="Название или код"
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                />
            </label>

            {searchResults ? (
                searchResults.length > 0 ? (
                    renderRows(searchResults)
                ) : (
                    <p className="muted">Ничего не найдено</p>
                )
            ) : frequentProducts.length > 0 ? (
                <>
                    <div className="group-title">Часто перемещаете</div>
                    {renderRows(frequentProducts)}
                    <div className="group-title">Все товары</div>
                    {renderRows(otherProducts)}
                </>
            ) : (
                renderRows(sectionProducts)
            )}

            <label className="field">
                <span className="field__label">Комментарий</span>
                <textarea
                    rows={2}
                    maxLength={1000}
                    value={form.comment}
                    onChange={(event) => update({ comment: event.target.value })}
                />
            </label>

            {/* на iPhone, пока открыта клавиатура, панель прячется: иначе она «плавает» посреди экрана */}
            <div className={typing ? 'sticky-actions sticky-actions--hidden' : 'sticky-actions'}>
                {error && (
                    <div className="sticky-actions__error" role="alert">
                        {error}
                    </div>
                )}
                <div className="sticky-actions__row">
                    <button type="button" className="button button--ghost" onClick={cancel}>
                        Отмена
                    </button>
                    <button type="submit" className="button button--primary">
                        {filledCount > 0 ? `Проверить (${filledCount})` : 'Проверить'}
                    </button>
                </div>
            </div>

            {review && (
                <ReviewSheet
                    form={form}
                    items={review}
                    products={reference.products}
                    warehouseName={warehouseName}
                    submitting={submitting}
                    error={saveError}
                    onBack={() => setReview(null)}
                    onConfirm={() => save(review)}
                />
            )}
        </form>
    );
}

interface RoutePlateProps {
    label: string;
    value: string;
    user: User;
    warehouses: Warehouse[];
    onChange: (value: string) => void;
}

/** Крупная плашка склада; нажатие открывает системный список выбора. */
function RoutePlate({ label, value, user, warehouses, onChange }: RoutePlateProps) {
    const selected = warehouses.find((warehouse) => warehouse.id === value);
    const own = !!value && value === user.warehouse;

    return (
        <label className={own ? 'route__plate route__plate--own' : 'route__plate'}>
            <span className="route__label">
                {label}
                {own && ' · мой'}
            </span>
            <span className="route__value">{selected ? selected.name : 'Выберите склад'}</span>
            <select
                className="route__select"
                aria-label={label}
                value={value}
                onChange={(event) => onChange(event.target.value)}
            >
                <option value="">— выберите склад —</option>
                {warehouses.map((warehouse) => (
                    <option key={warehouse.id} value={warehouse.id}>
                        {warehouse.name}
                        {warehouse.main ? ' (главный)' : ''}
                        {warehouse.id === user.warehouse ? ' — мой' : ''}
                    </option>
                ))}
            </select>
        </label>
    );
}

interface ReviewSheetProps {
    form: FormState;
    items: TransferItem[];
    products: Product[];
    warehouseName: (id: string) => string;
    submitting: boolean;
    error: string | null;
    onBack: () => void;
    onConfirm: () => void;
}

/** Последний взгляд перед сохранением: что, откуда, куда и сколько. */
function ReviewSheet({ form, items, products, warehouseName, submitting, error, onBack, onConfirm }: ReviewSheetProps) {
    const sheetRef = useRef<HTMLDivElement>(null);
    const productsById = useMemo(() => indexById(products), [products]);

    useEffect(() => {
        sheetRef.current?.focus();
    }, []);

    useEffect(() => {
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape' && !submitting) {
                onBack();
            }
        };
        document.addEventListener('keydown', onKeyDown);
        return () => document.removeEventListener('keydown', onKeyDown);
    }, [onBack, submitting]);

    return (
        <div className="sheet-backdrop" onClick={(event) => event.target === event.currentTarget && !submitting && onBack()}>
            <div
                ref={sheetRef}
                className="sheet"
                role="dialog"
                aria-modal="true"
                aria-labelledby="review-title"
                tabIndex={-1}
                data-section={form.section}
            >
                <div className="sheet__head">
                    <h2 id="review-title" style={{ margin: 0 }}>
                        Проверьте перемещение
                    </h2>
                </div>
                <div className="sheet__body">
                    <div className="card__head">
                        <SectionBadge section={form.section} />
                        <span className="muted">{formatDateWithWeekday(form.date)}</span>
                    </div>
                    <div className="route-view">
                        <span>{warehouseName(form.from)}</span>
                        <span className="route-view__arrow">→</span>
                        <span>{warehouseName(form.to)}</span>
                    </div>
                    <ul className="summary">
                        {items.map((item) => {
                            const product = productsById.get(item.product);
                            return (
                                <li key={item.product}>
                                    <span>{product?.name ?? '—'}</span>
                                    <b>
                                        {formatNumber(item.quantity)} {product ? UNIT_LABELS[product.unit] : ''}
                                    </b>
                                </li>
                            );
                        })}
                    </ul>
                    {form.comment.trim() && <p className="muted">Комментарий: {form.comment.trim()}</p>}
                    {error && <ErrorMessage message={error} />}
                </div>
                <div className="sheet__actions">
                    <button type="button" className="button" disabled={submitting} onClick={onBack}>
                        Исправить
                    </button>
                    <button type="button" className="button button--primary" disabled={submitting} onClick={onConfirm}>
                        {submitting ? 'Сохранение…' : 'Сохранить'}
                    </button>
                </div>
            </div>
        </div>
    );
}
