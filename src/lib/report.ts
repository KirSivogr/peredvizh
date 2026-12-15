import type { Product, Transfer, Warehouse } from '../types';

type Totals = Map<string, number>;
type TotalsByWarehouse = Map<string, Totals>;

export interface ReportData {
    /** товары, встречающиеся в отчёте, в порядке справочника */
    productIds: string[];
    /** склады, встречающиеся в отчёте, в порядке справочника */
    warehouseIds: string[];
    /** товар → всего перемещено (в тысячных долях единицы, чтобы суммы не копили ошибку float) */
    total: Totals;
    /** товар → склад-получатель → количество */
    incoming: TotalsByWarehouse;
    /** товар → склад-отправитель → количество */
    outgoing: TotalsByWarehouse;
    transferCount: number;
}

export function indexById<T extends { id: string }>(list: readonly T[]): Map<string, T> {
    return new Map(list.map((item) => [item.id, item]));
}

function add(totals: Totals, key: string, milli: number): void {
    totals.set(key, (totals.get(key) ?? 0) + milli);
}

function addByWarehouse(totals: TotalsByWarehouse, productId: string, warehouseId: string, milli: number): void {
    let perWarehouse = totals.get(productId);
    if (!perWarehouse) {
        perWarehouse = new Map();
        totals.set(productId, perWarehouse);
    }
    add(perWarehouse, warehouseId, milli);
}

/** Количество из отчёта в обычных единицах; null — движения не было. */
export function amountOf(milli: number | undefined): number | null {
    return milli === undefined ? null : milli / 1000;
}

export function warehouseAmount(totals: TotalsByWarehouse, productId: string, warehouseId: string): number | null {
    return amountOf(totals.get(productId)?.get(warehouseId));
}

/** Удалённые перемещения в итоги не входят. */
export function buildReport(transfers: Transfer[], products: Product[], warehouses: Warehouse[]): ReportData {
    const total: Totals = new Map();
    const incoming: TotalsByWarehouse = new Map();
    const outgoing: TotalsByWarehouse = new Map();
    const usedWarehouses = new Set<string>();
    let transferCount = 0;

    for (const transfer of transfers) {
        if (transfer.deleted) {
            continue;
        }
        transferCount++;
        usedWarehouses.add(transfer.from_warehouse);
        usedWarehouses.add(transfer.to_warehouse);

        for (const item of transfer.items) {
            const milli = Math.round(item.quantity * 1000);
            add(total, item.product, milli);
            addByWarehouse(incoming, item.product, transfer.to_warehouse, milli);
            addByWarehouse(outgoing, item.product, transfer.from_warehouse, milli);
        }
    }

    const productOrder = new Map(products.map((product, index) => [product.id, index]));
    const productIds = [...total.keys()].sort(
        (a, b) => (productOrder.get(a) ?? Infinity) - (productOrder.get(b) ?? Infinity),
    );

    const warehouseOrder = new Map(warehouses.map((warehouse, index) => [warehouse.id, index]));
    const warehouseIds = [...usedWarehouses].sort(
        (a, b) => (warehouseOrder.get(a) ?? Infinity) - (warehouseOrder.get(b) ?? Infinity),
    );

    return { productIds, warehouseIds, total, incoming, outgoing, transferCount };
}
