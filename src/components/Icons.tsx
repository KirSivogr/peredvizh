// Простые линейные иконки навигации (stroke = currentColor, наследуют цвет текста).

const COMMON = {
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 2,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true,
};

export function ListIcon() {
    return (
        <svg {...COMMON}>
            <path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01" />
        </svg>
    );
}

export function ReportIcon() {
    return (
        <svg {...COMMON}>
            <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />
        </svg>
    );
}

export function PlusIcon() {
    return (
        <svg {...COMMON} strokeWidth={2.5}>
            <path d="M12 5v14M5 12h14" />
        </svg>
    );
}
