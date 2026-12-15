// Генерирует иконки PWA без внешних зависимостей: PNG (растеризация со сглаживанием) и favicon.svg
// из одного описания фигур. Иконка: две встречные стрелки — перемещение между складами.
// Запуск: npm run icons
import { writeFileSync } from 'node:fs';
import { deflateSync, crc32 } from 'node:zlib';

const NAVY = [12, 35, 64];
const ORANGE = [242, 106, 27];
const WHITE = [255, 255, 255];

// Координаты в долях стороны (0…1). Всё важное — в центральных 60%, чтобы влезть в maskable-иконку.
const SHAPES = [
    // верхняя стрелка вправо: древко + наконечник
    { color: ORANGE, points: [[0.22, 0.355], [0.6, 0.355], [0.6, 0.275], [0.79, 0.4], [0.6, 0.525], [0.6, 0.445], [0.22, 0.445]] },
    // нижняя стрелка влево
    { color: WHITE, points: [[0.78, 0.555], [0.4, 0.555], [0.4, 0.475], [0.21, 0.6], [0.4, 0.725], [0.4, 0.645], [0.78, 0.645]] },
];

function insidePolygon(x, y, points) {
    let inside = false;
    for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
        const [xi, yi] = points[i];
        const [xj, yj] = points[j];
        if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) {
            inside = !inside;
        }
    }
    return inside;
}

function colorAt(u, v) {
    for (let i = SHAPES.length - 1; i >= 0; i--) {
        if (insidePolygon(u, v, SHAPES[i].points)) {
            return SHAPES[i].color;
        }
    }
    return NAVY;
}

function chunk(type, data) {
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const typeAndData = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(typeAndData));
    return Buffer.concat([length, typeAndData, crc]);
}

function png(size, samples = 4) {
    const rows = [];
    for (let y = 0; y < size; y++) {
        const row = Buffer.alloc(1 + size * 3);
        for (let x = 0; x < size; x++) {
            let r = 0;
            let g = 0;
            let b = 0;
            // суперсэмплинг samples×samples — сглаженные края
            for (let sy = 0; sy < samples; sy++) {
                for (let sx = 0; sx < samples; sx++) {
                    const [cr, cg, cb] = colorAt((x + (sx + 0.5) / samples) / size, (y + (sy + 0.5) / samples) / size);
                    r += cr;
                    g += cg;
                    b += cb;
                }
            }
            const n = samples * samples;
            row[1 + x * 3] = Math.round(r / n);
            row[2 + x * 3] = Math.round(g / n);
            row[3 + x * 3] = Math.round(b / n);
        }
        rows.push(row);
    }

    const header = Buffer.alloc(13);
    header.writeUInt32BE(size, 0);
    header.writeUInt32BE(size, 4);
    header[8] = 8; // bit depth
    header[9] = 2; // RGB

    return Buffer.concat([
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
        chunk('IHDR', header),
        chunk('IDAT', deflateSync(Buffer.concat(rows))),
        chunk('IEND', Buffer.alloc(0)),
    ]);
}

function svg() {
    const hex = ([r, g, b]) => `#${[r, g, b].map((c) => c.toString(16).padStart(2, '0')).join('')}`;
    const polygons = SHAPES.map(
        ({ color, points }) =>
            `  <polygon fill="${hex(color)}" points="${points.map(([x, y]) => `${+(x * 64).toFixed(2)},${+(y * 64).toFixed(2)}`).join(' ')}"/>`,
    );
    return [
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">',
        `  <rect width="64" height="64" rx="14" fill="${hex(NAVY)}"/>`,
        ...polygons,
        '</svg>',
        '',
    ].join('\n');
}

const targets = [
    ['public/icon-192.png', 192],
    ['public/icon-512.png', 512],
    ['public/apple-touch-icon.png', 180],
];

for (const [path, size] of targets) {
    writeFileSync(path, png(size));
    console.log(`${path} (${size}×${size})`);
}
writeFileSync('public/favicon.svg', svg());
console.log('public/favicon.svg');
