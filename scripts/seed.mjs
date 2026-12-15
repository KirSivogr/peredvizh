// Заполняет справочники: склады, товары, пользователи (scripts/data/reference.mjs).
//
//   npm run seed       — для продакшена: новым пользователям генерируются пароли, они печатаются один раз;
//   npm run seed:demo  — для разработки: пароль у всех demo12345 + демо-перемещения.
//
// Переменные: PB_URL (по умолчанию http://127.0.0.1:8090), PB_SUPERUSER_EMAIL, PB_SUPERUSER_PASSWORD.
// Повторный запуск безопасен: существующие записи не дублируются, пароли существующих пользователей не меняются.
import { randomInt } from 'node:crypto';
import PocketBase from 'pocketbase';
import { PRODUCTS, USERS, WAREHOUSES } from './data/reference.mjs';

const PB_URL = process.env.PB_URL ?? 'http://127.0.0.1:8090';
const { PB_SUPERUSER_EMAIL, PB_SUPERUSER_PASSWORD } = process.env;
const IS_DEMO = process.argv.includes('--demo');
const DEMO_PASSWORD = 'demo12345';

if (!PB_SUPERUSER_EMAIL || !PB_SUPERUSER_PASSWORD) {
    console.error('Задайте PB_SUPERUSER_EMAIL и PB_SUPERUSER_PASSWORD');
    process.exit(1);
}

// без похожих символов (0/O, 1/l/I) — пароли будут диктовать и переписывать с бумажки
const PASSWORD_ALPHABET = 'abcdefghijkmnpqrstuvwxyz23456789';

function generatePassword(length = 10) {
    let password = '';
    for (let i = 0; i < length; i++) {
        password += PASSWORD_ALPHABET[randomInt(PASSWORD_ALPHABET.length)];
    }
    return password;
}

const admin = new PocketBase(PB_URL);
admin.autoCancellation(false);
await admin.collection('_superusers').authWithPassword(PB_SUPERUSER_EMAIL, PB_SUPERUSER_PASSWORD);

async function findFirst(collection, filter, params) {
    try {
        return await admin.collection(collection).getFirstListItem(admin.filter(filter, params));
    } catch (error) {
        if (error?.status === 404) {
            return null;
        }
        throw error;
    }
}

const warehouseIds = new Map();
for (const [index, warehouse] of WAREHOUSES.entries()) {
    const existing = await findFirst('warehouses', 'name = {:name}', { name: warehouse.name });
    const record =
        existing ??
        (await admin.collection('warehouses').create({ main: false, ...warehouse, sort: (index + 1) * 10 }));
    warehouseIds.set(warehouse.name, record.id);
}

const productRecords = [];
for (const product of PRODUCTS) {
    const existing = await findFirst('products', 'section = {:section} && name = {:name} && unit = {:unit}', product);
    productRecords.push(existing ?? (await admin.collection('products').create(product)));
}

const createdUsers = [];
for (const user of USERS) {
    const existing = await findFirst('users', 'username = {:username}', { username: user.username });
    if (existing) {
        continue;
    }
    const password = IS_DEMO ? DEMO_PASSWORD : generatePassword();
    await admin.collection('users').create({
        username: user.username,
        name: user.name,
        role: user.role,
        warehouse: user.warehouse ? warehouseIds.get(user.warehouse) : '',
        section: user.section ?? '',
        password,
        passwordConfirm: password,
        verified: true,
    });
    createdUsers.push({ ...user, password });
}

console.log(`Склады: ${WAREHOUSES.length}, товары: ${PRODUCTS.length}, новых пользователей: ${createdUsers.length}`);
if (createdUsers.length > 0) {
    console.log('\nЛогины и пароли новых пользователей (сохраните — повторно не показываются):');
    console.table(createdUsers.map(({ name, username, password }) => ({ Пользователь: name, Логин: username, Пароль: password })));
}

if (IS_DEMO) {
    await createDemoTransfers();
}

/** Демо-перемещения с главного склада: создаются от имени складов «Кафе проката (кухня/бар)». */
async function createDemoTransfers() {
    const { totalItems } = await admin.collection('transfers').getList(1, 1);
    if (totalItems > 0) {
        return;
    }

    const mainId = warehouseIds.get(WAREHOUSES.find((warehouse) => warehouse.main).name);
    const destinations = WAREHOUSES.filter((warehouse) => !warehouse.main).map((warehouse) =>
        warehouseIds.get(warehouse.name),
    );
    const senders = [
        { username: 'prokat-kuhnya', section: 'kitchen' },
        { username: 'prokat-bar', section: 'bar' },
    ];
    const today = new Date();
    let created = 0;

    for (const sender of senders) {
        const client = new PocketBase(PB_URL);
        client.autoCancellation(false);
        await client.collection('users').authWithPassword(sender.username, DEMO_PASSWORD);
        const sectionProducts = productRecords.filter((product) => product.section === sender.section);

        for (let day = 0; day < 6; day++) {
            const date = new Date(today);
            date.setDate(today.getDate() - day * 2);
            const isoDate = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
            const destination = destinations[(day * 3 + sender.section.length) % destinations.length];
            const items = sectionProducts
                .filter((_, index) => (index + day) % 4 === 0)
                .map((product, index) => ({
                    product: product.id,
                    quantity: ['kg', 'l'].includes(product.unit)
                        ? 1 + ((index * 7 + day * 3) % 20) + 0.5
                        : 5 + ((index * 11 + day * 5) % 40),
                }));

            await client.collection('transfers').create({
                date: isoDate,
                section: sender.section,
                from_warehouse: mainId,
                to_warehouse: destination,
                comment: '',
                items,
            });
            created++;
        }
    }

    console.log(`Демо-перемещений: ${created}`);
}
