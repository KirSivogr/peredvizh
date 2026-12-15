import type { Section, Transfer, User } from '../types';
import { SECTIONS } from './labels';

// Интерфейс только подсказывает; те же правила проверяются на сервере.

export function isAdmin(user: User): boolean {
    return user.role === 'admin';
}

export function allowedSections(user: User): readonly Section[] {
    return isAdmin(user) || !user.section ? SECTIONS : [user.section];
}

export function canEditTransfer(user: User, transfer: Transfer): boolean {
    return !transfer.deleted && (isAdmin(user) || transfer.created_by === user.id);
}
