/// <reference path="../pb_data/types.d.ts" />

/**
 * Схема учёта перемещений между складами:
 * - warehouses        — склады (один отмечен как главный);
 * - products          — справочник товаров: раздел (кухня/бар) и единица измерения;
 * - users             — вход по логину; роль admin (бухгалтер) или staff (склад),
 *                       для staff — склад и раздел (пусто = оба раздела);
 * - transfers         — перемещения: откуда, куда, раздел, позиции (JSON), мягкое удаление;
 * - transfer_history  — история изменений перемещений (пишется только хуками).
 */
migrate(
    (app) => {
        const AUTHENTICATED = "@request.auth.id != ''";
        const IS_ADMIN = '@request.auth.role = "admin"';
        const IS_STAFF = '@request.auth.role = "staff"';

        const warehouses = new Collection({
            type: 'base',
            name: 'warehouses',
            listRule: AUTHENTICATED,
            viewRule: AUTHENTICATED,
            createRule: null,
            updateRule: null,
            deleteRule: null,
            fields: [
                { type: 'text', name: 'name', required: true, max: 200, presentable: true },
                { type: 'bool', name: 'main', help: 'Главный склад' },
                { type: 'text', name: 'code', max: 100, help: 'Код склада в 1С' },
                { type: 'number', name: 'sort', onlyInt: true, help: 'Порядок в списках (меньше — выше)' },
                { type: 'bool', name: 'archived' },
                { type: 'autodate', name: 'created', onCreate: true, onUpdate: false },
                { type: 'autodate', name: 'updated', onCreate: true, onUpdate: true },
            ],
            indexes: ['CREATE UNIQUE INDEX idx_warehouses_name ON warehouses (name)'],
        });
        app.save(warehouses);

        const products = new Collection({
            type: 'base',
            name: 'products',
            listRule: AUTHENTICATED,
            viewRule: AUTHENTICATED,
            createRule: null,
            updateRule: null,
            deleteRule: null,
            fields: [
                { type: 'text', name: 'name', required: true, max: 200, presentable: true },
                { type: 'select', name: 'section', required: true, maxSelect: 1, values: ['kitchen', 'bar'] },
                {
                    type: 'select',
                    name: 'unit',
                    required: true,
                    maxSelect: 1,
                    values: ['kg', 'l', 'pcs', 'portion', 'bottle', 'can', 'slice'],
                    help: 'kg — кг, l — литр, pcs — шт, portion — порция, bottle — бутылка, can — ж/банка, slice — кусок',
                },
                { type: 'text', name: 'code', max: 100, help: 'Код товара в 1С' },
                { type: 'number', name: 'sort', onlyInt: true, help: 'Порядок в списке (меньше — выше)' },
                { type: 'bool', name: 'archived', help: 'Скрыть из формы ввода' },
                { type: 'autodate', name: 'created', onCreate: true, onUpdate: false },
                { type: 'autodate', name: 'updated', onCreate: true, onUpdate: true },
            ],
            // «Соус барбекю» бывает и в кг, и в шт — уникальна тройка раздел + название + единица
            indexes: ['CREATE UNIQUE INDEX idx_products_name ON products (section, name, unit)'],
        });
        app.save(products);

        const users = app.findCollectionByNameOrId('users');
        // точки работают под общими логинами без почты
        users.fields.getByName('email').required = false;
        users.fields.add(new TextField({ name: 'username', required: true, min: 2, max: 50, pattern: '^[a-z0-9_-]+$' }));
        users.fields.add(new SelectField({ name: 'role', required: true, maxSelect: 1, values: ['admin', 'staff'] }));
        users.fields.add(new RelationField({ name: 'warehouse', maxSelect: 1, collectionId: warehouses.id }));
        users.fields.add(
            new SelectField({
                name: 'section',
                maxSelect: 1,
                values: ['kitchen', 'bar'],
                help: 'Раздел склада; пусто — оба раздела',
            }),
        );
        const userIndexes = [];
        for (let i = 0; i < users.indexes.length; i++) {
            userIndexes.push(users.indexes[i]);
        }
        userIndexes.push('CREATE UNIQUE INDEX idx_users_username ON users (username)');
        users.indexes = userIndexes;
        users.passwordAuth.identityFields = ['username'];
        users.authToken.duration = 30 * 24 * 60 * 60; // 30 дней, при каждом открытии продлевается
        // Регистрация закрыта, менять свои роль/склад пользователь не может — только через админку.
        users.listRule = `id = @request.auth.id || ${IS_ADMIN}`;
        users.viewRule = `id = @request.auth.id || ${IS_ADMIN}`;
        users.createRule = null;
        users.updateRule = null;
        users.deleteRule = null;
        app.save(users);

        const SECTION_OK = '(@request.auth.section = "" || section = @request.auth.section)';
        const PARTY = '(from_warehouse = @request.auth.warehouse || to_warehouse = @request.auth.warehouse)';
        const STAFF_ACCESS = `${IS_STAFF} && ${PARTY} && ${SECTION_OK}`;

        const transfers = new Collection({
            type: 'base',
            name: 'transfers',
            // склад видит перемещения, где он отправитель или получатель (в своём разделе)
            listRule: `${IS_ADMIN} || (${STAFF_ACCESS})`,
            viewRule: `${IS_ADMIN} || (${STAFF_ACCESS})`,
            createRule: `${IS_ADMIN} || (${STAFF_ACCESS})`,
            // склад правит только то, что создал сам; удалённые не правятся
            updateRule: `deleted = false && (${IS_ADMIN} || (${STAFF_ACCESS} && created_by = @request.auth.id))`,
            // физическое удаление — только суперпользователь; в приложении удаление «мягкое» (deleted = true)
            deleteRule: null,
            fields: [
                {
                    type: 'text',
                    name: 'date',
                    required: true,
                    pattern: '^\\d{4}-\\d{2}-\\d{2}$',
                    help: 'Дата перемещения, ГГГГ-ММ-ДД',
                },
                { type: 'select', name: 'section', required: true, maxSelect: 1, values: ['kitchen', 'bar'] },
                { type: 'relation', name: 'from_warehouse', required: true, maxSelect: 1, collectionId: warehouses.id },
                { type: 'relation', name: 'to_warehouse', required: true, maxSelect: 1, collectionId: warehouses.id },
                { type: 'json', name: 'items', required: true, maxSize: 200000 },
                { type: 'text', name: 'comment', max: 1000 },
                { type: 'bool', name: 'deleted' },
                { type: 'relation', name: 'created_by', maxSelect: 1, collectionId: users.id },
                { type: 'relation', name: 'updated_by', maxSelect: 1, collectionId: users.id },
                { type: 'autodate', name: 'created', onCreate: true, onUpdate: false },
                { type: 'autodate', name: 'updated', onCreate: true, onUpdate: true },
            ],
            indexes: [
                'CREATE INDEX idx_transfers_date ON transfers (date)',
                'CREATE INDEX idx_transfers_from ON transfers (from_warehouse, date)',
                'CREATE INDEX idx_transfers_to ON transfers (to_warehouse, date)',
                'CREATE INDEX idx_transfers_updated ON transfers (updated)',
            ],
        });
        app.save(transfers);

        const HISTORY_ACCESS =
            `${IS_ADMIN} || (${IS_STAFF}` +
            ' && (transfer.from_warehouse = @request.auth.warehouse || transfer.to_warehouse = @request.auth.warehouse)' +
            ' && (@request.auth.section = "" || transfer.section = @request.auth.section))';

        const history = new Collection({
            type: 'base',
            name: 'transfer_history',
            listRule: HISTORY_ACCESS,
            viewRule: HISTORY_ACCESS,
            createRule: null,
            updateRule: null,
            deleteRule: null,
            fields: [
                {
                    type: 'relation',
                    name: 'transfer',
                    required: true,
                    maxSelect: 1,
                    collectionId: transfers.id,
                    cascadeDelete: true,
                },
                {
                    type: 'select',
                    name: 'action',
                    required: true,
                    maxSelect: 1,
                    values: ['create', 'update', 'delete'],
                },
                { type: 'relation', name: 'user', maxSelect: 1, collectionId: users.id },
                // имя автора на момент изменения — история не зависит от последующих правок пользователя
                { type: 'text', name: 'actor', max: 300 },
                { type: 'json', name: 'before', maxSize: 200000 },
                { type: 'json', name: 'after', maxSize: 200000 },
                { type: 'autodate', name: 'created', onCreate: true, onUpdate: false },
            ],
            indexes: ['CREATE INDEX idx_transfer_history_transfer ON transfer_history (transfer, created)'],
        });
        app.save(history);
    },
    (app) => {
        app.delete(app.findCollectionByNameOrId('transfer_history'));
        app.delete(app.findCollectionByNameOrId('transfers'));
        app.delete(app.findCollectionByNameOrId('products'));

        const users = app.findCollectionByNameOrId('users');
        for (const name of ['username', 'role', 'warehouse', 'section']) {
            users.fields.removeByName(name);
        }
        users.fields.getByName('email').required = true;
        const userIndexes = [];
        for (let i = 0; i < users.indexes.length; i++) {
            if (users.indexes[i].indexOf('idx_users_username') === -1) {
                userIndexes.push(users.indexes[i]);
            }
        }
        users.indexes = userIndexes;
        users.passwordAuth.identityFields = ['email'];
        users.listRule = 'id = @request.auth.id';
        users.viewRule = 'id = @request.auth.id';
        users.createRule = '';
        users.updateRule = 'id = @request.auth.id';
        users.deleteRule = 'id = @request.auth.id';
        app.save(users);

        app.delete(app.findCollectionByNameOrId('warehouses'));
    },
);
