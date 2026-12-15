import { SECTION_LABELS } from '../lib/labels';
import type { Section } from '../types';

export function SectionBadge({ section }: { section: Section }) {
    return <span className={`badge badge--${section}`}>{SECTION_LABELS[section]}</span>;
}
