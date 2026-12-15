/// <reference path="../../pb_data/types.d.ts" />

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const SECTIONS = ['kitchen', 'bar'];
// в этих единицах допускаются дробные значения (до граммов/миллилитров), в остальных — только целые
const DECIMAL_UNITS = ['kg', 'l'];
// поля, которые меняет пользователь; при удалении они откатываются к исходным
const EDITABLE_FIELDS = ['date', 'section', 'from_warehouse', 'to_warehouse', 'items', 'comment'];

function parseJSON(raw, fallback) {
    if (!raw) {
        return fallback;
    }
    try {
        return JSON.parse(raw);
    } catch (_) {
        return fallback;
    }
}

function containsValue(list, value) {
    for (let i = 0; i < list.length; i++) {
        if (list[i] === value) {
            return true;
        }
    }
    return false;
}

// фиксированный порядок ключей — снимки «до» и «после» сравниваются через JSON.stringify
function toSnapshotItem(item) {
    return {
        product: item && typeof item.product === 'string' ? item.product : '',
        quantity: item && typeof item.quantity === 'number' ? item.quantity : null,
    };
}

function readSnapshot(record) {
    const items = parseJSON(record.getString('items'), []);
    return {
        date: record.getString('date'),
        section: record.getString('section'),
        from_warehouse: record.getString('from_warehouse'),
        to_warehouse: record.getString('to_warehouse'),
        comment: record.getString('comment'),
        deleted: record.getBool('deleted'),
        items: Array.isArray(items) ? items.map(toSnapshotItem) : [],
    };
}

function validateHeader(record, auth, isAdmin) {
    if (!DATE_PATTERN.test(record.getString('date'))) {
        throw new BadRequestError('Укажите дату перемещения');
    }

    const section = record.getString('section');
    if (!containsValue(SECTIONS, section)) {
        throw new BadRequestError('Выберите раздел: кухня или бар');
    }

    const from = record.getString('from_warehouse');
    const to = record.getString('to_warehouse');
    if (!from || !to) {
        throw new BadRequestError('Укажите склады «откуда» и «куда»');
    }
    if (from === to) {
        throw new BadRequestError('Склады «откуда» и «куда» должны различаться');
    }

    if (isAdmin) {
        return;
    }

    const ownWarehouse = auth.getString('warehouse');
    if (!ownWarehouse) {
        throw new ForbiddenError('Пользователь не привязан к складу');
    }
    if (from !== ownWarehouse && to !== ownWarehouse) {
        throw new BadRequestError('Один из складов должен быть вашим');
    }

    const ownSection = auth.getString('section');
    if (ownSection && ownSection !== section) {
        throw new BadRequestError('Нет доступа к этому разделу');
    }
}

function normalizeItems(app, rawItems, section) {
    if (!Array.isArray(rawItems) || rawItems.length === 0) {
        throw new BadRequestError('Добавьте хотя бы одну позицию');
    }

    const seen = {};
    const result = [];

    for (let i = 0; i < rawItems.length; i++) {
        const raw = rawItems[i];
        const productId = raw && typeof raw.product === 'string' ? raw.product : '';
        if (!productId) {
            throw new BadRequestError('Позиция без товара');
        }
        if (seen[productId]) {
            throw new BadRequestError('Один и тот же товар указан дважды');
        }
        seen[productId] = true;

        let product;
        try {
            product = app.findRecordById('products', productId);
        } catch (_) {
            throw new BadRequestError('Товар не найден');
        }

        const name = product.getString('name');
        if (product.getString('section') !== section) {
            throw new BadRequestError(`${name}: товар из другого раздела`);
        }

        const quantity = typeof raw.quantity === 'number' ? raw.quantity : Number(raw.quantity);
        if (!isFinite(quantity) || quantity <= 0) {
            throw new BadRequestError(`${name}: укажите количество больше нуля`);
        }

        const isDecimal = containsValue(DECIMAL_UNITS, product.getString('unit'));
        if (!isDecimal && Math.floor(quantity) !== quantity) {
            throw new BadRequestError(`${name}: количество должно быть целым`);
        }

        result.push({
            product: productId,
            quantity: isDecimal ? Math.round(quantity * 1000) / 1000 : quantity,
        });
    }

    return result;
}

function describeActor(auth) {
    if (!auth) {
        return '';
    }
    if (auth.isSuperuser()) {
        return `Администратор (${auth.email()})`;
    }
    return auth.getString('name') || auth.getString('username');
}

/**
 * Общая обработка создания/изменения перемещения:
 * проверяет склады, раздел и позиции, проставляет автора и в одной транзакции
 * с сохранением перемещения пишет запись в transfer_history.
 */
function handleTransferWrite(e, action) {
    const record = e.record;
    const auth = e.auth;
    const isSuperuser = !!auth && auth.isSuperuser();
    const isAdmin = isSuperuser || (!!auth && auth.getString('role') === 'admin');
    const userId = auth && !isSuperuser ? auth.id : '';
    const original = action === 'update' ? record.original() : null;
    const isBeingDeleted = !!original && !original.getBool('deleted') && record.getBool('deleted');

    if (isBeingDeleted) {
        // удаление — отдельное действие, вместе с ним ничего не меняем
        for (let i = 0; i < EDITABLE_FIELDS.length; i++) {
            record.set(EDITABLE_FIELDS[i], original.get(EDITABLE_FIELDS[i]));
        }
    } else {
        validateHeader(record, auth, isAdmin);
        record.set('items', normalizeItems(e.app, parseJSON(record.getString('items'), null), record.getString('section')));
    }

    if (original) {
        record.set('created_by', original.getString('created_by'));
    } else {
        record.set('deleted', false);
        record.set('created_by', userId);
    }
    record.set('updated_by', userId);

    const before = original ? readSnapshot(original) : null;
    const after = readSnapshot(record);

    if (before && JSON.stringify(before) === JSON.stringify(after)) {
        // ничего не изменилось — сохраняем без записи в историю
        e.next();
        return;
    }

    const historyAction = isBeingDeleted ? 'delete' : action;
    const actor = describeActor(auth);

    e.app.runInTransaction((txApp) => {
        // сохранение перемещения и запись истории — в одной транзакции
        e.app = txApp;
        e.next();

        const entry = new Record(txApp.findCollectionByNameOrId('transfer_history'));
        entry.set('transfer', record.id);
        entry.set('action', historyAction);
        entry.set('user', userId);
        entry.set('actor', actor);
        entry.set('before', before);
        entry.set('after', after);
        txApp.save(entry);
    });
}

module.exports = {
    handleTransferWrite,
    parseJSON,
};
