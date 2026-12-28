import { MODES, MODE_NAMES } from './room.js';
import { PALETTES, LANDMARKS } from './map.js';
import { cameraRows } from './cameraui.js';

export const COLORS = ['#8a5cf0', '#3d8bff', '#22d3ee', '#4ade80', '#facc15', '#fb923c', '#f472b6', '#f8fafc', '#334155'];

export function buildTabs(app) {
  const s = app.settings, m = app.mods;
  const set = (k, v) => { s[k] = v; app.saveSettings(); };
  const clamp = (v, lo, hi) => Math.round(Math.max(lo, Math.min(hi, v)) * 100) / 100;
  const toggle = (label, obj, key, extra = {}) => ({ label, ...extra, toggle: { get: () => obj[key], set: v => { obj[key] = v; if (obj === s) app.saveSettings(); extra.after?.(v); } } });
  const stepper = (label, key, step, lo, hi, fmt = v => v.toFixed(2) + '×', extra = {}) =>
    ({ label, ...extra, stepper: { get: () => fmt(s[key]), dec: () => set(key, clamp(s[key]-step, lo, hi)), inc: () => set(key, clamp(s[key]+step, lo, hi)) } });
  const swatch = (label, key) => ({ label, swatches: { colors: COLORS, get: () => s[key], set: v => set(key, v) } });
  const choice = (label, options, get, pick, extra = {}) =>
    ({ label, ...extra, buttons: options.map(([val, text]) => ({ text, active: get() === val, fn: () => pick(val) })) });

  const movement = () => {
    const locked = !app.modsAllowed();
    const note = locked ? [{ text: 'Locked: mods work in single-player and private rooms only.' }] : [];
    const t = (label, key, after) => toggle(label, m, key, { locked, after });
    return [{ header: 'MOVEMENT MODS' }, ...note,
      t('Speed Boost', 'speed'), t('Super Jump', 'superJump'),
      t('Low Gravity', 'lowGrav', v => { if (v) m.highGrav = false; }),
      t('High Gravity', 'highGrav', v => { if (v) m.lowGrav = false; }),
      t('Air Jump (A / X button)', 'airJump'), t('Freeze Movement', 'freeze'),
      t('Fly Mode (hold trigger)', 'fly'),
      { label: 'All movement mods', buttons: [{ text: 'Turn off', fn: () => app.resetMods() }] }];
  };

  const player = () => {
    const locked = !app.modsAllowed();
    return [{ header: 'PLAYER MODS' },
      swatch('Head colour', 'headColor'), swatch('Left hand', 'leftColor'), swatch('Right hand', 'rightColor'),
      toggle('Rainbow Mode', s, 'rainbow'),
      stepper('Head size', 'headSize', 0.25, 0.5, 2.5, undefined, { locked }),
      stepper('Hand size', 'handSize', 0.25, 0.5, 2.5, undefined, { locked }),
      toggle('Invisible Mode', s, 'invisible', { locked }),
      ...(locked ? [{ text: 'Size and invisibility are locked in public rooms.' }] : [])];
  };

  const world = () => {
    const w = app.world(), locked = !app.modsAllowed(), sandbox = app.room.mode === 'sandbox';
    const act = (action, value) => app.send({ t: 'world', action, value });
    const step = (label, key, d, lo, hi) => ({ label, locked, stepper: { get: () => w[key].toFixed(2) + '×',
      dec: () => act(key, clamp(w[key]-d, lo, hi)), inc: () => act(key, clamp(w[key]+d, lo, hi)) } });
    return [{ header: 'WORLD MODS (affect everyone in the room)' },
      ...(locked ? [{ text: app.room.isPrivate ? 'Only the host can change the world.' : 'Locked in public rooms.' }] : []),
      step('World gravity', 'gravity', 0.25, 0.25, 3), step('Time scale', 'timeScale', 0.25, 0.25, 2),
      { label: 'Platform colours', locked, buttons: [{ text: PALETTES[w.palette].name + ' ›', fn: () => act('palette', (w.palette+1) % PALETTES.length) }] },
      { label: 'Crumbling platforms', locked, toggle: { get: () => w.crumble, set: v => act('crumble', v) } },
      { label: 'Platform Respawn', locked, buttons: [{ text: 'Respawn now', fn: () => act('respawn') }] },
      { label: 'Reset Map', locked, buttons: [{ text: 'Reset', fn: () => act('reset') }] },
      { header: 'SANDBOX BUILDING' },
      ...(sandbox ? [] : [{ text: 'Switch to Sandbox mode (Modes tab) to build.' }]),
      { label: 'Build', id: 'Box at right hand', locked: locked || !sandbox, buttons: [{ text: 'Spawn', fn: () => app.spawnBox() }, { text: 'Undo', fn: () => act('removeBox') }, { text: 'Clear', fn: () => act('clearBoxes') }] },
      stepper('New box size', 'boxSize', 0.2, 0.4, 2, v => v.toFixed(1) + ' m')];
  };

  const online = () => {
    const r = app.room, host = !r.offline && r.host === r.you && r.isPrivate, locked = !host;
    const room = (action) => app.join(action);
    const setRoom = settings => app.send({ t: 'settings', settings });
    const players = app.playerList().map(p => ({ id: 'player:' + p.id, label: `${p.name}${p.id === r.host ? ' ★' : ''}${p.infected ? ' (infected)' : ''}${p.me ? ' (you)' : ''}`,
      buttons: p.me ? [] : [{ text: 'Inspect', fn: () => app.inspect(p.id) }, { text: 'Go to', disabled: !app.modsAllowed(), fn: () => app.teleportToPlayer(p.id) }] }));
    return [{ header: 'ROOMS' },
      { text: r.offline ? (app.connected ? 'Single-player. Server is connected.' : 'Single-player. No server connection.') : `${r.isPrivate ? 'Private' : 'Public'} room code: ${r.code}` },
      { label: 'Public room', buttons: [{ text: 'Join', fn: () => room({ kind: 'public' }) }] },
      { label: 'Private room', buttons: [{ text: 'Create', fn: () => room({ kind: 'create' }) }, { text: 'Join code', fn: () => app.panel.openKeyboard('Enter room code', '', 4, c => c && room({ kind: 'code', code: c })) }] },
      { label: 'Single-player', buttons: [{ text: 'Leave room', fn: () => app.goOffline('Back to single-player') }] },
      { header: 'PLAYER LIST' }, ...players,
      toggle('Show Player Names', s, 'showNames'),
      { label: 'Your name: ' + s.name, id: 'name', buttons: [{ text: 'Edit', fn: () => app.panel.openKeyboard('Your name', s.name, 14, n => { if (n) { set('name', n); app.send({ t: 'name', name: n }); } }) }] },
      { header: 'CUSTOM ROOM SETTINGS (private room host)' },
      { label: 'Max players', locked, stepper: { get: () => String(r.settings.maxPlayers), dec: () => setRoom({ maxPlayers: r.settings.maxPlayers - 1 }), inc: () => setRoom({ maxPlayers: r.settings.maxPlayers + 1 }) } },
      { label: 'Guests can use mods', locked, toggle: { get: () => r.settings.guestMods, set: v => setRoom({ guestMods: v }) } },
      { label: 'Lock room', locked, toggle: { get: () => r.settings.locked, set: v => setRoom({ locked: v }) } },
      { header: 'TELEPORT (single-player / private)' },
      ...Object.keys(LANDMARKS).map(n => ({ label: n, id: 'tp:' + n, locked: !app.modsAllowed(), buttons: [{ text: 'Teleport', fn: () => app.teleport(LANDMARKS[n]) }] })),
    ];
  };

  const modes = () => {
    const r = app.room, locked = !r.offline && !(r.isPrivate && r.host === r.you);
    const about = { casual: 'Run, climb and bounce.', infection: 'Touch others to spread it. Needs 2+ players.',
      parkour: 'Follow the course north. Checkpoints save you.', sandbox: 'Build boxes from the World tab.',
      timetrial: 'Step off the green pad to start the clock.' };
    return [{ header: 'GAME MODES' },
      ...MODES.map(md => ({ label: MODE_NAMES[md], id: 'mode:' + md, buttons: [
        { text: r.mode === md ? 'Playing' : locked ? 'Find public' : 'Play', active: r.mode === md,
          fn: () => locked ? app.join({ kind: 'public', mode: md }) : app.send({ t: 'mode', mode: md }) }] })),
      { text: about[r.mode] },
      { label: 'Respawn me', buttons: [{ text: 'Respawn', fn: () => app.respawn() }] },
      { header: 'BEST TIMES' }, { text: `Your best: ${s.best ? s.best.toFixed(2) + 's' : '—'}` },
      ...r.board.map((e, i) => ({ text: `${i+1}. ${e.name}  ${e.time.toFixed(2)}s` }))];
  };

  const settings = () => [
    { header: 'GRAPHICS & SOUND' },
    choice('Graphics quality', [['low','Low'],['medium','Medium'],['high','High']], () => s.quality, v => { set('quality', v); app.applyQuality(); }),
    stepper('Sound volume', 'volume', 0.1, 0, 1, v => Math.round(v*100) + '%'),
    { header: 'PLAYER SENSITIVITY' },
    stepper('Arm reach', 'reach', 0.05, 1, 1.8),
    stepper('Jump strength', 'push', 0.05, 0.8, 1.2),
    { header: 'HANDS' },
    choice('Cosmetic effects', [['full','Full'],['reduced','Reduced'],['off','Off']], () => s.effects, v => set('effects', v)),
    toggle('Haptic feedback', s, 'haptics'), toggle('Hand shadows', s, 'handShadow'),
    { label: 'Both hands', swatches: { colors: COLORS, get: () => s.leftColor, set: v => { s.rightColor = v; set('leftColor', v); } } },
    { header: 'COMFORT' },
    choice('Turning', [['snap','Snap'],['smooth','Smooth'],['off','Off']], () => s.turn, v => set('turn', v)),
    stepper('Snap angle', 'snapAngle', 15, 15, 90, v => v + '°'),
    toggle('Speed vignette', s, 'vignette'), toggle('Seated mode', s, 'seated'),
    { header: 'MULTIPLAYER' },
    toggle('Join / leave notices', s, 'notices'),
    toggle('Player name tags', s, 'showNames'),
    { label: 'Server', buttons: [{ text: 'Reconnect', fn: () => app.connect(true) }] },
    { header: 'MOD MENU' },
    choice('Open button', [['y','Y'],['x','X'],['b','B']], () => s.menuButton, v => set('menuButton', v)),
    stepper('Menu distance', 'menuDist', 0.1, 0.6, 2, v => v.toFixed(1) + ' m'),
    stepper('Menu size', 'menuSize', 0.1, 0.7, 1.5),
    { label: 'Restore defaults', buttons: [{ text: 'Restore', fn: () => app.restoreDefaults() }] },
  ];

  return [{ name: 'Movement', rows: movement }, { name: 'Player', rows: player }, { name: 'World', rows: world },
    { name: 'Online', rows: online }, { name: 'Modes', rows: modes }, { name: 'Camera', rows: () => cameraRows(app) },
    { name: 'Cosmetics', rows: () => [], open: () => app.openWardrobe() }, { name: 'Settings', rows: settings }];
}
