/// <reference path="../pb_data/types.d.ts" />

/**
 * Пересчёт единиц при выгрузке в Excel: товар можно учитывать в одной единице (порции спиртного),
 * а выгружать в другой (литры). Пусто — выгружается как в приложении.
 */
migrate(
    (app) => {
        const products = app.findCollectionByNameOrId('products');
        products.fields.add(
            new SelectField({
                name: 'export_unit',
                maxSelect: 1,
                values: ['kg', 'l', 'pcs', 'portion', 'bottle', 'can', 'slice'],
                help: 'Единица в выгрузке Excel; пусто — как в приложении',
            }),
        );
        products.fields.add(
            new NumberField({
                name: 'export_factor',
                min: 0,
                help: 'Сколько единиц выгрузки в одной единице товара. Порция спиртного → литры: 0.05',
            }),
        );
        app.save(products);
    },
    (app) => {
        const products = app.findCollectionByNameOrId('products');
        products.fields.removeByName('export_unit');
        products.fields.removeByName('export_factor');
        app.save(products);
    },
);
