import { isDecimalUnit, UNIT_LABELS } from '../lib/labels';
import type { Product } from '../types';

interface QuantityInputProps {
    product: Product;
    value: string;
    onChange: (value: string) => void;
}

/** Количество: для кг и литров — поле с дробной клавиатурой, для штучных единиц — кнопки ±. */
export function QuantityInput({ product, value, onChange }: QuantityInputProps) {
    const label = `${product.name}, ${UNIT_LABELS[product.unit]}`;
    const unit = <span className="unit">{UNIT_LABELS[product.unit]}</span>;

    if (isDecimalUnit(product.unit)) {
        return (
            <>
                <input
                    className="qty"
                    type="text"
                    inputMode="decimal"
                    autoComplete="off"
                    placeholder="0"
                    aria-label={label}
                    value={value}
                    onChange={(event) => onChange(event.target.value)}
                />
                {unit}
            </>
        );
    }

    const current = /^\d+$/.test(value.trim()) ? Number(value.trim()) : 0;

    return (
        <>
            <span className="stepper">
                <button
                    type="button"
                    className="stepper__btn"
                    aria-label={`Уменьшить: ${product.name}`}
                    disabled={current <= 0}
                    onClick={() => onChange(current > 1 ? String(current - 1) : '')}
                >
                    −
                </button>
                <input
                    className="stepper__input"
                    type="text"
                    inputMode="numeric"
                    autoComplete="off"
                    placeholder="0"
                    aria-label={label}
                    value={value}
                    onChange={(event) => onChange(event.target.value)}
                />
                <button
                    type="button"
                    className="stepper__btn"
                    aria-label={`Увеличить: ${product.name}`}
                    onClick={() => onChange(String(current + 1))}
                >
                    +
                </button>
            </span>
            {unit}
        </>
    );
}
