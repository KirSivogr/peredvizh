import type { HistoryEntry, Product, TransferItem, Warehouse } from '../types';
import { formatAmount, formatDate } from './format';
import { SECTION_LABELS } from './labels';

/** Человекочитаемый список изменений для записи истории. */
export function describeChanges(
    entry: HistoryEntry,
    products: Map<string, Product>,
    warehouses: Map<string, Warehouse>,
): string[] {
    const productName = (id: string) => products.get(id)?.name ?? 'Товар удалён из справочника';
    const amount = (item: TransferItem) => formatAmount(item.quantity, products.get(item.product)?.unit);
    const warehouseName = (id: string) => warehouses.get(id)?.name ?? '—';
    const { before, after } = entry;

    if (entry.action === 'delete') {
        return [];
    }

    if (entry.action === 'create' || !before) {
        return after.items.map((item) => `${productName(item.product)}: ${amount(item)}`);
    }

    const changes: string[] = [];

    if (before.date !== after.date) {
        changes.push(`Дата: ${formatDate(before.date)} → ${formatDate(after.date)}`);
    }
    if (before.section !== after.section) {
        changes.push(`Раздел: ${SECTION_LABELS[before.section]} → ${SECTION_LABELS[after.section]}`);
    }
    if (before.from_warehouse !== after.from_warehouse) {
        changes.push(`Откуда: ${warehouseName(before.from_warehouse)} → ${warehouseName(after.from_warehouse)}`);
    }
    if (before.to_warehouse !== after.to_warehouse) {
        changes.push(`Куда: ${warehouseName(before.to_warehouse)} → ${warehouseName(after.to_warehouse)}`);
    }

    const beforeItems = new Map(before.items.map((item) => [item.product, item]));
    const afterItems = new Map(after.items.map((item) => [item.product, item]));
    const productIds = new Set([...beforeItems.keys(), ...afterItems.keys()]);

    for (const id of productIds) {
        const previous = beforeItems.get(id);
        const next = afterItems.get(id);

        if (!previous && next) {
            changes.push(`Добавлено — ${productName(id)}: ${amount(next)}`);
        } else if (previous && !next) {
            changes.push(`Убрано — ${productName(id)}: ${amount(previous)}`);
        } else if (previous && next && previous.quantity !== next.quantity) {
            changes.push(`${productName(id)}: ${amount(previous)} → ${amount(next)}`);
        }
    }

    if (before.comment !== after.comment) {
        changes.push(`Комментарий: «${before.comment || '—'}» → «${after.comment || '—'}»`);
    }

    return changes;
}
