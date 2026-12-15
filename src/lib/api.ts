import { ClientResponseError } from 'pocketbase';
import type { HistoryEntry, Product, Section, Transfer, TransferItem, Warehouse } from '../types';
import { SECTIONS } from './labels';
import { pb } from './pb';

export const PAGE_SIZE = 30;

export interface Reference {
    /** по разделам (кухня, бар), внутри — по полю sort */
    products: Product[];
    warehouses: Warehouse[];
}

// Справочники меняются редко — держим в памяти, но не дольше REFERENCE_TTL_MS:
// приложение на телефоне может не перезапускаться днями, а товары правят в админке.
const REFERENCE_TTL_MS = 5 * 60 * 1000;
let referenceCache: { promise: Promise<Reference>; loadedAt: number } | null = null;

function sortProducts(products: Product[]): Product[] {
    return [...products].sort(
        (a, b) =>
            SECTIONS.indexOf(a.section) - SECTIONS.indexOf(b.section) ||
            a.sort - b.sort ||
            a.name.localeCompare(b.name, 'ru'),
    );
}

/** `fresh` — загрузить заново, например перед выгрузкой в Excel. */
export function loadReference(options: { fresh?: boolean } = {}): Promise<Reference> {
    const expired = !referenceCache || Date.now() - referenceCache.loadedAt > REFERENCE_TTL_MS;
    if (!referenceCache || expired || options.fresh) {
        const request = Promise.all([
            pb.collection<Product>('products').getFullList(),
            pb.collection<Warehouse>('warehouses').getFullList({ sort: 'sort,name' }),
        ]).then(([products, warehouses]) => ({ products: sortProducts(products), warehouses }));

        request.catch(() => {
            if (referenceCache?.promise === request) {
                referenceCache = null;
            }
        });
        referenceCache = { promise: request, loadedAt: Date.now() };
    }
    return referenceCache.promise;
}

export function resetReferenceCache(): void {
    referenceCache = null;
}

export function fetchTransfer(id: string): Promise<Transfer> {
    return pb.collection<Transfer>('transfers').getOne(id);
}

export function fetchTransferHistory(transferId: string): Promise<HistoryEntry[]> {
    return pb.collection<HistoryEntry>('transfer_history').getFullList({
        filter: pb.filter('transfer = {:transferId}', { transferId }),
        sort: '-created',
    });
}

export type ListFilter = {
    /** входящие/исходящие относительно склада warehouse */
    direction?: 'in' | 'out';
    warehouse?: string;
    section?: Section;
};

/** Последние перемещения (склад видит только свои — ограничение в правилах доступа на сервере). */
export function fetchTransfers(limit: number, filter: ListFilter = {}) {
    const conditions = ['deleted = false'];
    if (filter.direction === 'in' && filter.warehouse) {
        conditions.push('to_warehouse = {:warehouse}');
    }
    if (filter.direction === 'out' && filter.warehouse) {
        conditions.push('from_warehouse = {:warehouse}');
    }
    if (filter.section) {
        conditions.push('section = {:section}');
    }

    return pb.collection<Transfer>('transfers').getList(1, limit, {
        filter: pb.filter(conditions.join(' && '), filter),
        sort: '-date,-created',
    });
}

export type ReportFilter = {
    from: string;
    to: string;
    /** пусто — все склады */
    warehouse: string;
    /** пусто — оба раздела */
    section: Section | '';
    includeDeleted: boolean;
};

export function fetchReportTransfers(filter: ReportFilter): Promise<Transfer[]> {
    const conditions = ['date >= {:from}', 'date <= {:to}'];
    if (filter.warehouse) {
        conditions.push('(from_warehouse = {:warehouse} || to_warehouse = {:warehouse})');
    }
    if (filter.section) {
        conditions.push('section = {:section}');
    }
    if (!filter.includeDeleted) {
        conditions.push('deleted = false');
    }

    return pb.collection<Transfer>('transfers').getFullList({
        filter: pb.filter(conditions.join(' && '), filter),
        sort: 'date,created',
    });
}

export interface TransferInput {
    date: string;
    section: Section;
    from_warehouse: string;
    to_warehouse: string;
    comment: string;
    items: TransferItem[];
}

export function createTransfer(input: TransferInput): Promise<Transfer> {
    return pb.collection<Transfer>('transfers').create(input);
}

export function updateTransfer(id: string, input: TransferInput): Promise<Transfer> {
    return pb.collection<Transfer>('transfers').update(id, input);
}

/** Мягкое удаление: запись и её история остаются. */
export function deleteTransfer(id: string): Promise<Transfer> {
    return pb.collection<Transfer>('transfers').update(id, { deleted: true });
}

export function errorMessage(error: unknown): string {
    if (error instanceof ClientResponseError) {
        if (error.status === 0) {
            return 'Нет связи с сервером. Проверьте интернет и попробуйте ещё раз.';
        }
        if (error.status === 404) {
            return 'Запись не найдена или нет доступа.';
        }
        const fieldMessages = Object.values<{ message?: string }>(error.response?.data ?? {})
            .map((fieldError) => fieldError?.message)
            .filter(Boolean);
        return [error.response?.message, ...fieldMessages].filter(Boolean).join(' ') || 'Ошибка сервера';
    }
    return error instanceof Error ? error.message : String(error);
}
