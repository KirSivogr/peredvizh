import type { Workbook, Worksheet } from 'exceljs';
import type { Product, Transfer, Unit, Warehouse } from '../types';
import { formatDate, formatDateTime, formatNumber } from './format';
import { isDecimalUnit, SECTION_LABELS, UNIT_LABELS } from './labels';
import { amountOf, buildReport, indexById, warehouseAmount, type ReportData } from './report';

const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const HEADER_FILL = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE5E7EB' } } as const;

export interface ExcelExportParams {
    from: string;
    to: string;
    /** пусто — сводный отчёт по всем складам */
    warehouse: string;
    scopeLabel: string;
    transfers: Transfer[];
    products: Product[];
    warehouses: Warehouse[];
}

type ExcelJSModule = typeof import('exceljs');
type CellValue = string | number | Date | null;

// exceljs тяжёлый (~1 МБ) — грузим только по нажатию кнопки
async function loadExcelJS(): Promise<ExcelJSModule> {
    const module = await import('exceljs');
    // браузерная (UMD) сборка приходит как default-экспорт
    return ('default' in module ? module.default : module) as ExcelJSModule;
}

function numberFormat(unit: Unit | undefined): string {
    return unit && isDecimalUnit(unit) ? '#,##0.000' : '#,##0';
}

/** Единица и коэффициент выгрузки: например, порции спиртного выгружаются в литрах (×0,05). */
function exportUnit(product: Product | undefined): { unit: Unit | undefined; factor: number } {
    if (product?.export_unit && product.export_factor > 0) {
        return { unit: product.export_unit, factor: product.export_factor };
    }
    return { unit: product?.unit, factor: 1 };
}

function convert(value: number | null, factor: number): number | null {
    return value === null ? null : Math.round(value * factor * 1000) / 1000;
}

/** «1 порц. = 0,05 л» — по товарам, которые есть в выгрузке и пересчитываются. */
function conversionNote(params: ExcelExportParams): string | null {
    const products = indexById(params.products);
    const rules = new Set<string>();
    for (const transfer of params.transfers) {
        for (const item of transfer.items) {
            const product = products.get(item.product);
            const target = exportUnit(product);
            if (product && target.unit && target.factor !== 1) {
                rules.add(`1 ${UNIT_LABELS[product.unit]} = ${formatNumber(target.factor)} ${UNIT_LABELS[target.unit]}`);
            }
        }
    }
    return rules.size > 0 ? `Пересчёт единиц: ${[...rules].join('; ')}` : null;
}

function excelDate(isoDate: string): Date {
    const [year, month, day] = isoDate.split('-').map(Number);
    return new Date(Date.UTC(year, month - 1, day));
}

function addHeaderRow(sheet: Worksheet, values: string[]): void {
    const row = sheet.addRow(values);
    row.font = { bold: true };
    row.eachCell((cell) => {
        cell.fill = HEADER_FILL;
        cell.alignment = { vertical: 'middle', wrapText: true };
    });
    sheet.views = [{ state: 'frozen', ySplit: row.number, xSplit: 3 }];
}

function addTitle(sheet: Worksheet, params: ExcelExportParams, title: string): void {
    sheet.addRow([title]).font = { bold: true, size: 14 };
    sheet.addRow([`Период: ${formatDate(params.from)} — ${formatDate(params.to)}`]);
    sheet.addRow([params.scopeLabel]);
    const note = conversionNote(params);
    if (note) {
        sheet.addRow([note]).font = { italic: true };
    }
    sheet.addRow([]);
}

/** Строка «раздел | товар | ед. | числа…» в единицах выгрузки товара. */
function addProductRow(sheet: Worksheet, product: Product | undefined, productId: string, values: (number | null)[]) {
    const target = exportUnit(product);
    const row = sheet.addRow([
        product ? SECTION_LABELS[product.section] : '',
        product?.name ?? productId,
        target.unit ? UNIT_LABELS[target.unit] : '',
        ...values.map((value) => convert(value, target.factor)),
    ]);
    for (let column = 4; column < 4 + values.length; column++) {
        row.getCell(column).numFmt = numberFormat(target.unit);
    }
}

function addSummarySheet(workbook: Workbook, report: ReportData, params: ExcelExportParams): void {
    const products = indexById(params.products);
    const sheet = workbook.addWorksheet('Итого');
    const header = params.warehouse
        ? ['Раздел', 'Товар', 'Ед.', 'Получено', 'Отдано']
        : ['Раздел', 'Товар', 'Ед.', 'Перемещено'];
    sheet.columns = header.map((_, index) => ({ width: index === 1 ? 36 : index === 2 ? 8 : 14 }));

    addTitle(sheet, params, 'Перемещения — итого');
    addHeaderRow(sheet, header);

    for (const productId of report.productIds) {
        const values = params.warehouse
            ? [
                  warehouseAmount(report.incoming, productId, params.warehouse),
                  warehouseAmount(report.outgoing, productId, params.warehouse),
              ]
            : [amountOf(report.total.get(productId))];
        addProductRow(sheet, products.get(productId), productId, values);
    }
}

function addByWarehouseSheet(
    workbook: Workbook,
    report: ReportData,
    params: ExcelExportParams,
    kind: 'incoming' | 'outgoing',
): void {
    const products = indexById(params.products);
    const warehouses = indexById(params.warehouses);
    const sheet = workbook.addWorksheet(kind === 'incoming' ? 'Приход по складам' : 'Расход по складам');
    const header = [
        'Раздел',
        'Товар',
        'Ед.',
        ...report.warehouseIds.map((id) => warehouses.get(id)?.name ?? id),
    ];
    sheet.columns = header.map((_, index) => ({ width: index === 1 ? 36 : index === 2 ? 8 : 14 }));

    addTitle(sheet, params, kind === 'incoming' ? 'Получено складами' : 'Отдано складами');
    addHeaderRow(sheet, header);

    for (const productId of report.productIds) {
        addProductRow(
            sheet,
            products.get(productId),
            productId,
            report.warehouseIds.map((warehouseId) => warehouseAmount(report[kind], productId, warehouseId)),
        );
    }
}

function addDetailsSheet(workbook: Workbook, params: ExcelExportParams): void {
    const products = indexById(params.products);
    const warehouses = indexById(params.warehouses);
    const sheet = workbook.addWorksheet('Детально');
    const header = [
        'Дата',
        'Раздел',
        'Откуда',
        'Куда',
        'Товар',
        'Код товара',
        'Ед.',
        'Количество',
        'Комментарий',
        'Создано',
        'Изменено',
        'Удалено',
    ];
    sheet.columns = [12, 8, 20, 20, 36, 12, 8, 12, 30, 18, 18, 10].map((width) => ({ width }));
    addHeaderRow(sheet, header);
    sheet.views = [{ state: 'frozen', ySplit: 1 }];

    for (const transfer of params.transfers) {
        for (const item of transfer.items) {
            const product = products.get(item.product);
            const target = exportUnit(product);
            const values: CellValue[] = [
                excelDate(transfer.date),
                SECTION_LABELS[transfer.section],
                warehouses.get(transfer.from_warehouse)?.name ?? transfer.from_warehouse,
                warehouses.get(transfer.to_warehouse)?.name ?? transfer.to_warehouse,
                product?.name ?? item.product,
                product?.code ?? '',
                target.unit ? UNIT_LABELS[target.unit] : '',
                convert(item.quantity, target.factor),
                transfer.comment,
                formatDateTime(transfer.created),
                formatDateTime(transfer.updated),
                transfer.deleted ? 'да' : '',
            ];
            const row = sheet.addRow(values);
            row.getCell(1).numFmt = 'dd.mm.yyyy';
            row.getCell(8).numFmt = numberFormat(target.unit);
        }
    }

    sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: header.length } };
}

function downloadBlob(blob: Blob, fileName: string): void {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function exportReportToExcel(params: ExcelExportParams): Promise<void> {
    const ExcelJS = await loadExcelJS();
    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'Перемещения';
    workbook.created = new Date();

    const report = buildReport(params.transfers, params.products, params.warehouses);
    addSummarySheet(workbook, report, params);
    if (!params.warehouse) {
        addByWarehouseSheet(workbook, report, params, 'incoming');
        addByWarehouseSheet(workbook, report, params, 'outgoing');
    }
    addDetailsSheet(workbook, params);

    const buffer = await workbook.xlsx.writeBuffer();
    downloadBlob(new Blob([buffer], { type: XLSX_MIME }), `peremeshcheniya_${params.from}_${params.to}.xlsx`);
}
