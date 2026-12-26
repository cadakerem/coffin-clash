import { Session } from '/sdk/src/client.mjs';
import { parseJoinURL } from '/sdk/src/protocol.mjs';

const seat = document.querySelector('#seat');
const title = document.querySelector('h1');
const hint = document.querySelector('#hint');
const actions = document.querySelector('#actions');
const leave = document.querySelector('#leave');
const colors = ['#ffd57e', '#00ffff', '#ff6347'];
const key = 'coffin-clash';
let session, view, saved;

function show(heading, text) {
    title.textContent = heading;
    hint.textContent = text;
    actions.replaceChildren();
    view = null;
}

function button(label, detail, color, press, immediate = false) {
    const key = document.createElement('button');
    key.textContent = label;
    key.style.setProperty('--accent', color);
    if (detail) {
        const sub = document.createElement('small');
        sub.textContent = detail;
        key.append(sub);
    }
    // Fire on contact, once. Keep keyboard and assistive clicks working.
    if (immediate) key.onpointerdown = e => { if (e.button === 0) press(); };
    key.onclick = e => { if (!immediate || !e.detail) press(); };
    key.onkeydown = e => { if (e.repeat) e.preventDefault(); };
    actions.append(key);
}

function render(next) {
    if (next.kind !== 'coffin' || !session?.ready) return;
    if (view?.seat && view.seat === next.seat && view.turn === next.turn) return;
    const { seat: number, phase, phone, turn } = next;
    const tower = number === 1 ? 'P1 Left' : 'P2 Right';
    const color = colors[number];
    document.body.style.setProperty('--accent', color);
    seat.textContent = 'Phone ' + phone + (number ? '  /  ' + tower : '  /  Connected');
    leave.textContent = 'Leave';
    const fire = next.actions.includes('fire');
    const tips = {
        Menu: 'Both towers need a player. Either can start.',
        Combat: 'Tap once per arrow to push the coffin.',
        Shop: 'Check your gold on screen. Summon ends shopping for both.',
        Invasion: fire ? 'Defend your tower. Tap once per shot.' : 'Stand by. Your tower is safe this wave.',
        GameOver: 'Return together, then start another match.'
    };
    show(number ? (phase === 'GameOver' ? 'Game over' : phase) : 'Choose a tower',
        number ? tips[phase] : phase + ' / Keyboard controls stay active.');
    view = next;
    for (const action of next.actions) {
        const send = () => {
            if (view === next && session.ready) session.event(action, { turn });
        };
        if (action === 'p1') button('P1', 'Left tower', colors[1], send);
        if (action === 'p2') button('P2', 'Right tower', colors[2], send);
        if (action === 'fire') button('Fire', '', color, send, true);
        if (action === 'upgrade') button('Upgrade', '500 gold', color, send);
        if (action === 'confirm') {
            const label = { Menu: 'Start', Shop: 'Summon', GameOver: 'To menu' }[phase];
            button(label, 'Both players', colors[0], send);
        }
    }
}

// The SDK normally reports changes in network type. Local play needs no such reports.
class LocalSession extends Session {
    setNetwork() {}
}

function stop() {
    session?.close();
    session = null;
    try { sessionStorage.removeItem(key); } catch { /* Storage unavailable. */ }
    leave.hidden = true;
    seat.textContent = 'Disconnected';
    show('Phone controls off', 'Scan the current code on the computer to join again.');
}

leave.onclick = () => {
    if (session?.ready) session.event('controller-leave');
    stop();
};

function failed() {
    show('Could not join', 'Check Wi-Fi, a free seat and the current QR. Try again or scan a new code.');
    button('Retry', '', colors[0], () => location.reload());
}

try {
    const link = location.href;
    history.replaceState(null, '', location.pathname);
    saved = JSON.parse(sessionStorage.getItem(key) || '{}');
    const invite = link.includes('#') ? link : saved.invite;
    const qr = parseJoinURL(invite);
    if (qr.origin !== location.origin || qr.endpoint !== 'ws://' + location.host + '/ws') throw new Error();
    if (saved.room !== qr.room) saved = { room: qr.room };
    saved.invite = invite;
    sessionStorage.setItem(key, JSON.stringify(saved));
    session = new LocalSession({ ...qr, resume: saved.resume, features: [], peer: false, relayMove: false });
    session.on('welcome', ({ resume }) => {
        saved.resume = resume;
        sessionStorage.setItem(key, JSON.stringify(saved));
    });
    session.on('view', ({ view }) => render(view));
    session.on('error', ({ code }) => {
        if (code === 'invalid_resume') {
            delete saved.resume;
            sessionStorage.setItem(key, JSON.stringify(saved));
        }
    });
    session.on('disconnected', () => {
        if (!session) return;
        leave.textContent = 'Cancel';
        if (!session.established || !session.reconnect) failed();
        else show('Reconnecting', 'Keep this tab open. Keyboard controls still work.');
    });
    addEventListener('pagehide', () => session?.close());
    addEventListener('pageshow', e => { if (e.persisted) location.reload(); });
    await session.connect();
} catch {
    if (!leave.hidden) failed();
}
