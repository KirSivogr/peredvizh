import { formatNumber } from '../lib/format';
import { UNIT_LABELS } from '../lib/labels';
import type { Product, TransferItem } from '../types';

export function ItemsTable({ items, products }: { items: TransferItem[]; products: Map<string, Product> }) {
    return (
        <div className="table-wrap">
            <table className="table">
                <thead>
                    <tr>
                        <th>Товар</th>
                        <th className="num">Количество</th>
                        <th>Ед.</th>
                    </tr>
                </thead>
                <tbody>
                    {items.map((item) => {
                        const product = products.get(item.product);
                        return (
                            <tr key={item.product}>
                                <td>{product?.name ?? 'Товар удалён из справочника'}</td>
                                <td className="num">{formatNumber(item.quantity)}</td>
                                <td>{product ? UNIT_LABELS[product.unit] : ''}</td>
                            </tr>
                        );
                    })}
                </tbody>
            </table>
        </div>
    );
}
