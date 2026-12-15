import type { RecordModel } from 'pocketbase';

export type Unit = 'kg' | 'l' | 'pcs' | 'portion' | 'bottle' | 'can' | 'slice';
export type Section = 'kitchen' | 'bar';
export type Role = 'admin' | 'staff';

export interface Warehouse extends RecordModel {
    name: string;
    main: boolean;
    code: string;
    sort: number;
    archived: boolean;
}

export interface Product extends RecordModel {
    name: string;
    section: Section;
    unit: Unit;
    code: string;
    sort: number;
    archived: boolean;
    /** единица в выгрузке Excel; пусто — как `unit` */
    export_unit: Unit | '';
    /** сколько единиц выгрузки в одной единице товара (порция → литры: 0.05) */
    export_factor: number;
}

export interface User extends RecordModel {
    username: string;
    name: string;
    role: Role;
    warehouse: string;
    /** пусто — оба раздела */
    section: Section | '';
}

export interface TransferItem {
    product: string;
    quantity: number;
}

export interface Transfer extends RecordModel {
    /** ГГГГ-ММ-ДД */
    date: string;
    section: Section;
    from_warehouse: string;
    to_warehouse: string;
    items: TransferItem[];
    comment: string;
    deleted: boolean;
    created_by: string;
    updated_by: string;
    created: string;
    updated: string;
}

export interface TransferSnapshot {
    date: string;
    section: Section;
    from_warehouse: string;
    to_warehouse: string;
    comment: string;
    deleted: boolean;
    items: TransferItem[];
}

export type HistoryAction = 'create' | 'update' | 'delete';

export interface HistoryEntry extends RecordModel {
    transfer: string;
    action: HistoryAction;
    user: string;
    actor: string;
    before: TransferSnapshot | null;
    after: TransferSnapshot;
    created: string;
}
