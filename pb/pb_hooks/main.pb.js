/// <reference path="../pb_data/types.d.ts" />

// Каждый обработчик PocketBase выполняется в изолированном контексте,
// поэтому общий код подключается через require() внутри обработчика.

onRecordCreateRequest((e) => {
    require(`${__hooks}/lib/transfers.js`).handleTransferWrite(e, 'create');
}, 'transfers');

onRecordUpdateRequest((e) => {
    require(`${__hooks}/lib/transfers.js`).handleTransferWrite(e, 'update');
}, 'transfers');

// API для 1С: выгрузка перемещений за период и/или изменённых после момента времени.
routerAdd('GET', '/api/integration/transfers', (e) => {
    return require(`${__hooks}/lib/integration.js`).listTransfers(e);
});
