import { Fragment } from 'react';
import { formatAmount } from '../lib/format';
import { SECTION_LABELS } from '../lib/labels';
import type { Product } from '../types';

export interface ProductColumn {
    key: string;
    title: string;
    value: (productId: string) => number | null;
}

interface ProductTableProps {
    productIds: string[];
    products: Map<string, Product>;
    columns: ProductColumn[];
    /** вставлять строки-заголовки «Кухня» / «Бар» */
    groupBySection: boolean;
}

/** Таблица «товар × числовые колонки» с количеством в единицах товара. */
export function ProductTable({ productIds, products, columns, groupBySection }: ProductTableProps) {
    let previousSection: string | null = null;

    return (
        <div className="table-wrap table-wrap--sticky">
            <table className="table">
                <thead>
                    <tr>
                        <th>Товар</th>
                        {columns.map((column) => (
                            <th key={column.key} className="num">
                                {column.title}
                            </th>
                        ))}
                    </tr>
                </thead>
                <tbody>
                    {productIds.map((productId) => {
                        const product = products.get(productId);
                        const showGroup = groupBySection && !!product && product.section !== previousSection;
                        previousSection = product?.section ?? previousSection;

                        return (
                            <Fragment key={productId}>
                                {showGroup && product && (
                                    <tr className="row--group" data-section={product.section}>
                                        <td colSpan={columns.length + 1}>{SECTION_LABELS[product.section]}</td>
                                    </tr>
                                )}
                                <tr>
                                    <td>{product?.name ?? productId}</td>
                                    {columns.map((column) => {
                                        const value = column.value(productId);
                                        return (
                                            <td key={column.key} className="num nowrap">
                                                {value !== null ? formatAmount(value, product?.unit) : ''}
                                            </td>
                                        );
                                    })}
                                </tr>
                            </Fragment>
                        );
                    })}
                </tbody>
            </table>
        </div>
    );
}
