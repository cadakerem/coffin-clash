// The only network listener. Game input and the invitation stay on the child process pipes.
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { isIPv4 } from 'node:net';
import { createInterface } from 'node:readline';
import { pathToFileURL } from 'node:url';
import { ControllerHost, serveControllerAssets } from './sdk/adapters/node-host.mjs';
import { SDK_VERSION } from './sdk/src/protocol.mjs';

const files = new Map([
    ['/join', ['phone.html', 'text/html']],
    ['/phone.css', ['phone.css', 'text/css']],
    ['/phone.mjs', ['phone.mjs', 'text/javascript']],
    ['/LICENSE.md', ['sdk/LICENSE.md', 'text/plain']]
]);

async function serve(req, res, address) {
    res.setHeader('Content-Security-Policy', "default-src 'none'; script-src 'self'; style-src 'self'; " +
        "frame-ancestors 'none'; base-uri 'none'; connect-src ws://" + address);
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Cache-Control', 'no-store');
    if (req.headers.host === address && req.method === 'GET') {
        const file = files.get(req.url);
        if (file) {
            const body = await readFile(new URL(file[0], import.meta.url));
            res.writeHead(200, { 'Content-Type': file[1] + '; charset=utf-8' });
            return res.end(body);
        }
        if (/^\/sdk\/(src|vendor)\/[\w-]+\.mjs$/.test(req.url) && await serveControllerAssets(req, res)) return;
    }
    res.writeHead(404).end();
}

export async function openHost(ip, send, port = 49511) {
    if (SDK_VERSION !== '0.40.5' || !isIPv4(ip) ||
        !(ip === '127.0.0.1' || /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip)))
        throw new Error('Check SDK version and private IPv4 address.');

    const server = createServer((req, res) => {
        serve(req, res, address).catch(() => res.writeHead(500).end());
    });
    await new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(port, ip, resolve);
    });
    const address = ip + ':' + server.address().port;
    const host = new ControllerHost({
        server, origin: 'http://' + address, maxPlayers: 2,
        game: { id: 'coffin-clash', name: 'Coffin Clash', controls: {} }
    });
    const phones = new Map();
    const seats = [null, null];
    let turn, phase, target;

    function actions(seat) {
        if (!seat) return seats.map((id, i) => id ? null : 'p' + (i + 1)).filter(Boolean);
        if (phase === 'Combat' || (phase === 'Invasion' && seat === target)) return ['fire'];
        if (phase === 'Shop') return ['upgrade', 'confirm'];
        if (phase === 'Menu' || phase === 'GameOver') return ['confirm'];
        return [];
    }

    function refresh() {
        const status = seats.map(id => {
            if (!id) return '-';
            const letter = phones.get(id);
            return host.players.get(id)?.socket ? letter : letter.toLowerCase();
        });
        send('seats ' + status.join(' '));
        for (const [id, phone] of phones) {
            const seat = seats.indexOf(id) + 1;
            host.setView(id, { kind: 'coffin', phone, seat, turn, phase, actions: actions(seat) });
        }
    }

    host.on('join', ({ playerId }) => {
        if (!phones.has(playerId)) phones.set(playerId, [...phones.values()].includes('A') ? 'B' : 'A');
        refresh();
    });
    host.on('leave', ({ playerId }) => {
        if (!seats.includes(playerId)) host.remove(playerId);
        else refresh(); // Keep a dropped phone's tower until resume or SDK expiry.
    });
    host.on('removed', ({ playerId }) => {
        phones.delete(playerId);
        const index = seats.indexOf(playerId);
        if (index !== -1) seats[index] = null;
        refresh();
    });
    host.on('event', ({ playerId, event, payload }) => {
        if (!host.players.get(playerId)?.socket) return;
        if (event === 'controller-leave') return host.remove(playerId);
        const seat = seats.indexOf(playerId) + 1;
        if (!turn || payload?.turn !== turn || !actions(seat).includes(event)) return;
        if (!seat) {
            seats[event === 'p1' ? 0 : 1] = playerId;
            refresh();
        } else {
            send(['press', turn, seat, event].join(' '));
        }
    });

    return {
        host,
        update(line) {
            const [revision, state, side] = line.split(' ');
            turn = revision;
            phase = state;
            target = Number(side);
            refresh();
        },
        async close() {
            await host.close();
            server.closeAllConnections();
            await new Promise(resolve => server.close(resolve));
        }
    };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
    const send = line => process.stdout.write(line + '\n');
    const game = await openHost(process.argv[2], send);
    let generation = 0;
    async function invite() {
        const current = ++generation;
        send('clear');
        const png = await game.host.qrPNG();
        if (current === generation) send('qr ' + png.toString('base64'));
    }
    game.host.on('invitation', invite);
    const input = createInterface({ input: process.stdin });
    const pulse = setInterval(() => {
        if (Date.now() >= game.host.expires) input.close();
        else send('alive');
    }, 1000);
    input.on('line', game.update);
    input.on('close', async () => {
        clearInterval(pulse);
        await game.close();
    });
    await invite();
}
