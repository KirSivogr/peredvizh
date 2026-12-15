import { toISODate } from './format';

export type PeriodPreset = 'today' | 'week' | 'month' | 'prevMonth';

export const PERIOD_PRESETS: readonly { id: PeriodPreset; label: string }[] = [
    { id: 'today', label: 'Сегодня' },
    { id: 'week', label: '7 дней' },
    { id: 'month', label: 'Этот месяц' },
    { id: 'prevMonth', label: 'Прошлый месяц' },
];

/** Границы периода включительно, в формате ГГГГ-ММ-ДД. */
export function presetRange(preset: PeriodPreset, now = new Date()): { from: string; to: string } {
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

    switch (preset) {
        case 'today':
            return { from: toISODate(today), to: toISODate(today) };
        case 'week': {
            const from = new Date(today);
            from.setDate(today.getDate() - 6);
            return { from: toISODate(from), to: toISODate(today) };
        }
        case 'month':
            return { from: toISODate(new Date(today.getFullYear(), today.getMonth(), 1)), to: toISODate(today) };
        case 'prevMonth':
            return {
                from: toISODate(new Date(today.getFullYear(), today.getMonth() - 1, 1)),
                to: toISODate(new Date(today.getFullYear(), today.getMonth(), 0)),
            };
    }
}

export function matchPreset(from: string, to: string, now = new Date()): PeriodPreset | null {
    const match = PERIOD_PRESETS.find(({ id }) => {
        const range = presetRange(id, now);
        return range.from === from && range.to === to;
    });
    return match?.id ?? null;
}
