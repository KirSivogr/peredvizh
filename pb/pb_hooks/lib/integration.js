/// <reference path="../../pb_data/types.d.ts" />

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const DATETIME_PATTERN = /^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}:\d{2}:\d{2})(\.\d{1,3})?)?Z?$/;

/** '2026-12-01T10:00:00Z' → '2026-12-01 10:00:00.000Z' (формат хранения дат в PocketBase, UTC) */
function normalizeDateTime(value) {
    const match = DATETIME_PATTERN.exec(value);
    if (!match) {
        return null;
    }
    const time = match[2] || '00:00:00';
    const millis = ((match[3] || '.') + '000').slice(0, 4);
    return `${match[1]} ${time}${millis}Z`;
}

function indexWarehouses(records) {
    const result = {};
    for (let i = 0; i < records.length; i++) {
        const record = records[i];
        result[record.id] = { id: record.id, name: record.getString('name'), code: record.getString('code') };
    }
    return result;
}

function indexProducts(records) {
    const result = {};
    for (let i = 0; i < records.length; i++) {
        const record = records[i];
        result[record.id] = {
            id: record.id,
            name: record.getString('name'),
            code: record.getString('code'),
            unit: record.getString('unit'),
        };
    }
    return result;
}

function checkApiKey(e) {
    const expectedKey = $os.getenv('INTEGRATION_API_KEY');
    if (!expectedKey) {
        throw new ApiError(503, 'Интеграция отключена: на сервере не задан INTEGRATION_API_KEY');
    }
    const providedKey = e.request.header.get('X-Api-Key');
    if (!providedKey || !$security.equal(providedKey, expectedKey)) {
        throw new UnauthorizedError('Неверный API-ключ');
    }
}

/**
 * GET /api/integration/transfers?from=ГГГГ-ММ-ДД&to=ГГГГ-ММ-ДД&updated_since=ГГГГ-ММ-ДДTчч:мм:ссZ
 * Заголовок: X-Api-Key: <INTEGRATION_API_KEY>
 *
 * Удалённые перемещения тоже возвращаются (deleted: true), чтобы 1С могла снять их у себя.
 */
function listTransfers(e) {
    checkApiKey(e);

    const { parseJSON } = require(`${__hooks}/lib/transfers.js`);
    const query = e.request.url.query();
    const from = query.get('from');
    const to = query.get('to');
    const updatedSinceRaw = query.get('updated_since');

    const filters = [];
    const params = {};

    if (from) {
        if (!DATE_PATTERN.test(from)) {
            throw new BadRequestError('from: ожидается дата ГГГГ-ММ-ДД');
        }
        filters.push('date >= {:from}');
        params.from = from;
    }
    if (to) {
        if (!DATE_PATTERN.test(to)) {
            throw new BadRequestError('to: ожидается дата ГГГГ-ММ-ДД');
        }
        filters.push('date <= {:to}');
        params.to = to;
    }
    if (updatedSinceRaw) {
        const updatedSince = normalizeDateTime(updatedSinceRaw);
        if (!updatedSince) {
            throw new BadRequestError('updated_since: ожидается дата-время в UTC, например 2026-12-01T10:00:00Z');
        }
        // >= а не >: записи с тем же временем не потеряются, повторы 1С обрабатывает по id
        filters.push('updated >= {:updatedSince}');
        params.updatedSince = updatedSince;
    }
    if (filters.length === 0) {
        throw new BadRequestError('Укажите период (from/to) и/или updated_since');
    }

    const records = e.app.findRecordsByFilter('transfers', filters.join(' && '), 'updated,id', 0, 0, params);
    const warehouses = indexWarehouses(e.app.findAllRecords('warehouses'));
    const products = indexProducts(e.app.findAllRecords('products'));
    const unknownWarehouse = (id) => ({ id: id, name: '', code: '' });

    const transfers = [];
    let lastUpdated = '';

    for (let i = 0; i < records.length; i++) {
        const record = records[i];
        const fromId = record.getString('from_warehouse');
        const toId = record.getString('to_warehouse');
        const items = parseJSON(record.getString('items'), []);
        const lines = [];

        for (let j = 0; j < items.length; j++) {
            const item = items[j];
            lines.push({
                product: products[item.product] || { id: item.product, name: '', code: '', unit: '' },
                quantity: item.quantity,
            });
        }

        lastUpdated = record.getString('updated');
        transfers.push({
            id: record.id,
            date: record.getString('date'),
            section: record.getString('section'),
            from_warehouse: warehouses[fromId] || unknownWarehouse(fromId),
            to_warehouse: warehouses[toId] || unknownWarehouse(toId),
            deleted: record.getBool('deleted'),
            comment: record.getString('comment'),
            created: record.getString('created'),
            updated: lastUpdated,
            lines: lines,
        });
    }

    return e.json(200, {
        count: transfers.length,
        // передайте это значение в updated_since при следующей синхронизации
        next_updated_since: lastUpdated || updatedSinceRaw || null,
        transfers: transfers,
    });
}

module.exports = {
    listTransfers,
};
