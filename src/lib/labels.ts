import type { Section, Unit } from '../types';

export const SECTIONS: readonly Section[] = ['kitchen', 'bar'];

export const SECTION_LABELS: Record<Section, string> = {
    kitchen: 'Кухня',
    bar: 'Бар',
};

export const UNIT_LABELS: Record<Unit, string> = {
    kg: 'кг',
    l: 'л',
    pcs: 'шт',
    portion: 'порц.',
    bottle: 'бут.',
    can: 'ж/б',
    slice: 'кус.',
};

/** Вес и объём — дробные (до 3 знаков), остальные единицы — целые. */
export function isDecimalUnit(unit: Unit): boolean {
    return unit === 'kg' || unit === 'l';
}
