import assert from 'node:assert/strict';
import test from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { Session } from './sdk/src/client.mjs';
import { openHost } from './host.mjs';

async function until(check) {
    for (let i = 0; i < 200; i++) {
        if (check()) return;
        await delay(10);
    }
    assert.fail('Timed out waiting for the local host');
}

async function fixture(t) {
    const lines = [];
    const game = await openHost('127.0.0.1', line => lines.push(line), 0);
    const clients = [];
    t.after(async () => {
        for (const client of clients) client.close();
        await game.close();
    });
    game.update('1 Menu 0');

    async function join(resume) {
        const client = Session.fromQR(game.host.credentials().joinURL, { resume, peer: false, reconnect: false });
        clients.push(client);
        client.on('view', ({ view }) => { if (view.kind === 'coffin') client.screen = view; });
        await client.connect();
        await until(() => client.screen);
        return client;
    }
    return { game, lines, join, presses: () => lines.filter(line => line.startsWith('press ')) };
}

test('seats are explicit, private and independent of connection order', async t => {
    const { game, join, presses } = await fixture(t);
    const a = await join();
    const b = await join();
    assert.deepEqual(a.screen.actions, ['p1', 'p2']);
    a.event('confirm', { turn: '1' });
    a.event('p2', { turn: '1' });
    await until(() => a.screen.seat === 2 && b.screen.actions.length === 1);
    assert.deepEqual(b.screen.actions, ['p1']);
    b.event('p2', { turn: '1' });
    b.event('p1', { turn: '1' });
    await until(() => b.screen.seat === 1);
    await assert.rejects(join());
    assert.equal(game.host.players.size, 2);
    assert.deepEqual(Object.keys(b.screen).sort(), ['actions', 'kind', 'phase', 'phone', 'seat', 'turn']);
    a.event('confirm', { turn: '1', seat: 1 });
    await until(() => presses().length);
    assert.deepEqual(presses(), ['press 1 2 confirm']);

    game.update('2 Combat 0');
    await until(() => a.screen.phase === 'Combat' && b.screen.phase === 'Combat');
    a.event('fire', { turn: '2' });
    b.event('fire', { turn: '2' });
    await until(() => presses().length === 3);
    assert.deepEqual(presses().slice(1).sort(), ['press 2 1 fire', 'press 2 2 fire']);

    game.update('3 Shop 0');
    await until(() => a.screen.phase === 'Shop');
    assert.deepEqual(a.screen.actions, ['upgrade', 'confirm']);
    a.event('fire', { turn: '3' });
    a.event('confirm', { turn: '1' });
    a.event('upgrade', { turn: '3' });
    a.event('confirm', { turn: '3' });
    await until(() => presses().length >= 5);
    assert.deepEqual(presses().slice(3), ['press 3 2 upgrade', 'press 3 2 confirm']);

    game.update('4 Invasion 1');
    await until(() => a.screen.turn === '4' && b.screen.turn === '4');
    assert.deepEqual(a.screen.actions, []);
    assert.deepEqual(b.screen.actions, ['fire']);
    a.event('fire', { turn: '4' });
    b.event('fire', { turn: '2' });
    b.event('fire', { turn: '4' });
    await until(() => presses().length >= 6);
    game.update('5 GameOver 0');
    await until(() => a.screen.turn === '5');
    a.event('confirm', { turn: '5' });
    await until(() => presses().length >= 7);
    assert.deepEqual(presses().slice(5), ['press 4 1 fire', 'press 5 2 confirm']);
});

test('drop reserves the tower, resume never repeats, leave rotates the invitation', async t => {
    const { game, lines, join, presses } = await fixture(t);
    const a = await join();
    a.event('p1', { turn: '1' });
    await until(() => a.screen.seat === 1);
    game.update('2 Combat 0');
    a.event('fire', { turn: '2' });
    await until(() => presses().length === 1);
    a.close();
    await until(() => lines.includes('seats a -'));
    const b = await join();
    assert.deepEqual(b.screen.actions, ['p2']);
    b.event('p2', { turn: '2' });
    await until(() => b.screen.seat === 2);
    const back = await join(a.resume);
    assert.equal(back.playerId, a.playerId);
    assert.equal(back.screen.seat, 1);
    assert.equal(back.screen.phase, 'Combat');
    const invite = game.host.credentials().joinURL;
    back.event('controller-leave');
    await until(() => lines.includes('seats - B'));
    assert.ok(invite !== game.host.credentials().joinURL);
    const replacement = await join();
    assert.deepEqual(replacement.screen.actions, ['p1']);
    b.event('fire', { turn: '2' });
    await until(() => presses().length === 2);
    assert.deepEqual(presses(), ['press 2 1 fire', 'press 2 2 fire']);
});

test('never bind to a public or wildcard address', async () => {
    for (const ip of ['0.0.0.0', '192.0.2.1', 'localhost', '10.0.0.256'])
        await assert.rejects(openHost(ip, () => {}, 0), /private IPv4/);
});
