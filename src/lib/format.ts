import type { Product, TransferItem, Unit } from '../types';
import { UNIT_LABELS } from './labels';

const numberFormat = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 3 });
const weekdayFormat = new Intl.DateTimeFormat('ru-RU', { weekday: 'short', timeZone: 'UTC' });
const dayFormat = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', weekday: 'short', timeZone: 'UTC' });
const timeFormat = new Intl.DateTimeFormat('ru-RU', { hour: '2-digit', minute: '2-digit' });
const dateTimeFormat = new Intl.DateTimeFormat('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
});

export function formatNumber(value: number): string {
    return numberFormat.format(value);
}

export function formatAmount(quantity: number, unit: Unit | undefined): string {
    return unit ? `${formatNumber(quantity)} ${UNIT_LABELS[unit]}` : formatNumber(quantity);
}

/** '2026-12-01' → '01.12.2026' (без перевода через Date — чтобы не сдвигалась таймзона) */
export function formatDate(isoDate: string): string {
    const [year, month, day] = isoDate.split('-');
    return year && month && day ? `${day}.${month}.${year}` : isoDate;
}

export function formatDateWithWeekday(isoDate: string): string {
    const date = new Date(`${isoDate}T00:00:00Z`);
    return Number.isNaN(date.getTime()) ? isoDate : `${formatDate(isoDate)}, ${weekdayFormat.format(date)}`;
}

/** Системные даты PocketBase ('2026-12-01 10:00:00.000Z', UTC) → локальное время */
export function formatDateTime(pbDate: string): string {
    const date = new Date(pbDate.replace(' ', 'T'));
    return Number.isNaN(date.getTime()) ? pbDate : dateTimeFormat.format(date);
}

/** Подпись дня в ленте: «Сегодня», «Вчера» или «пт, 5 декабря». */
export function formatDayLabel(isoDate: string, now = new Date()): string {
    const today = toISODate(now);
    const yesterday = new Date(now);
    yesterday.setDate(now.getDate() - 1);

    if (isoDate === today) {
        return 'Сегодня';
    }
    if (isoDate === toISODate(yesterday)) {
        return 'Вчера';
    }
    const date = new Date(`${isoDate}T00:00:00Z`);
    return Number.isNaN(date.getTime()) ? formatDate(isoDate) : dayFormat.format(date);
}

export function formatTime(timestamp: number): string {
    return timeFormat.format(new Date(timestamp));
}

export function toISODate(date: Date): string {
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${date.getFullYear()}-${month}-${day}`;
}

export function todayISO(): string {
    return toISODate(new Date());
}

export function firstDayOfMonthISO(): string {
    const now = new Date();
    return toISODate(new Date(now.getFullYear(), now.getMonth(), 1));
}

export function wasEdited(record: { created: string; updated: string }): boolean {
    const created = Date.parse(record.created.replace(' ', 'T'));
    const updated = Date.parse(record.updated.replace(' ', 'T'));
    return updated - created > 1000;
}

export function summarizeItems(items: TransferItem[], products: Map<string, Product>, limit = 3): string {
    const shown = items.slice(0, limit).map((item) => {
        const product = products.get(item.product);
        return `${product?.name ?? '…'} — ${formatAmount(item.quantity, product?.unit)}`;
    });
    const rest = items.length - shown.length;
    return rest > 0 ? `${shown.join('; ')} и ещё ${rest}` : shown.join('; ');
}

export type ParsedQuantity = { ok: true; value: number | null } | { ok: false };

/** Разбирает ввод: пусто → null, запятая как разделитель; дробные — до 3 знаков, иначе только целые. */
export function parseQuantity(raw: string, decimal: boolean): ParsedQuantity {
    const text = raw.replace(/\s/g, '').replace(',', '.');
    if (!text) {
        return { ok: true, value: null };
    }
    const pattern = decimal ? /^\d+(\.\d{1,3})?$/ : /^\d+$/;
    if (!pattern.test(text)) {
        return { ok: false };
    }
    return { ok: true, value: Number(text) };
}
