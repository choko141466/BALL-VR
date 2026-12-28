// Cosmetic catalog, coins and inventory rules. No browser drawing here; the server imports it too.
export const RARITIES = [
  { id: 'common',    name: 'Common',    color: '#aab0c4', price: 60 },
  { id: 'uncommon',  name: 'Uncommon',  color: '#4ade80', price: 120 },
  { id: 'rare',      name: 'Rare',      color: '#3b82f6', price: 250 },
  { id: 'epic',      name: 'Epic',      color: '#a855f7', price: 500 },
  { id: 'legendary', name: 'Legendary', color: '#fbbf24', price: 1000 },
  { id: 'mythic',    name: 'Mythic',    color: '#ff4fd8', price: 2000 },
];
export const rarityOf = id => RARITIES.find(r => r.id === id);
export const SLOTS = { hat: 'Hat', eyes: 'Eyes', glasses: 'Glasses', mask: 'Mask', mustache: 'Mustache', sticker: 'Sticker', mouth: 'Expression',
  accessory: 'Accessory', aura: 'Glow & sparkle', trail: 'Trail', handTrail: 'Hand trail', landing: 'Landing' };
export const CATEGORIES = ['Head', 'Face', 'Effects', 'Special'];

const list = [];
const add = (cat, slot, rows, extra = {}) => { for (const [id, name, rarity, desc, more] of rows)
  list.push({ id, name, cat, slot, rarity, desc, price: rarityOf(rarity).price, ...extra, ...more }); };

add('Head', 'hat', [
  ['cap', 'Baseball Cap', 'common', 'A classic cap with a flat brim.'],
  ['cap_blue', 'Night Cap', 'uncommon', 'Deep blue cap for night games.'],
  ['beanie', 'Cozy Beanie', 'common', 'Warm knit with a bobble on top.'],
  ['party', 'Party Hat', 'common', 'Every jump is a celebration.'],
  ['headphones', 'Headphones', 'uncommon', 'Tune out the chasers.'],
  ['cat', 'Cat Ears', 'uncommon', 'Land on your feet. Metaphorically.'],
  ['cowboy', 'Cowboy Hat', 'rare', 'This platform is not big enough for both of us.'],
  ['tophat', 'Top Hat', 'rare', 'Very formal climbing attire.'],
  ['viking', 'Viking Helmet', 'epic', 'Horns included.'],
  ['wizard', 'Wizard Hat', 'epic', 'Pointy, starry and mysterious.'],
  ['crown', 'Golden Crown', 'legendary', 'Rule the highest box.'],
]);
add('Face', 'eyes', [
  ['eyes_big', 'Big Eyes', 'common', 'Surprised by everything.'],
  ['eyes_sleepy', 'Sleepy Eyes', 'common', 'Five more minutes.'],
  ['eyes_angry', 'Angry Eyes', 'uncommon', 'Nobody tags me.'],
  ['eyes_cyclops', 'Cyclops', 'rare', 'One big eye sees all.'],
  ['eyes_star', 'Star Eyes', 'epic', 'Starstruck.'],
]);
add('Face', 'glasses', [
  ['shades', 'Sunglasses', 'common', 'Too cool for gravity.'],
  ['heart_glasses', 'Heart Glasses', 'uncommon', 'Lovely view from up here.'],
  ['nerd', 'Round Specs', 'uncommon', 'For calculating jump arcs.'],
  ['glasses3d', '3D Glasses', 'rare', 'As if VR was not 3D enough.'],
  ['visor', 'Neon Visor', 'epic', 'A glowing strip from the future.'],
  ['monocle', 'Monocle', 'rare', 'Indeed.'],
]);
add('Face', 'mask', [
  ['mask_med', 'Cloth Mask', 'common', 'Simple and tidy.'],
  ['mask_ninja', 'Ninja Mask', 'rare', 'Silent hands, silent landings.'],
  ['mask_robot', 'Robot Jaw', 'epic', 'Beep. Boing.'],
]);
add('Face', 'mustache', [
  ['stache', 'Handlebar', 'common', 'Distinguished.'],
  ['stache_big', 'Walrus', 'uncommon', 'Mostly mustache.'],
]);
add('Face', 'sticker', [
  ['blush', 'Rosy Cheeks', 'common', 'Aww.'],
  ['bandage', 'Bandage', 'common', 'From that one missed jump.'],
  ['warpaint', 'War Paint', 'uncommon', 'Ready for infection rounds.'],
  ['star_sticker', 'Gold Star', 'rare', 'You did great.'],
]);
add('Face', 'mouth', [
  ['smile', 'Smile', 'common', 'Friendly face.'],
  ['surprised', 'Surprised', 'common', 'Oh!'],
  ['frown', 'Grumpy', 'common', 'Hmph.'],
  ['tongue', 'Tongue Out', 'uncommon', 'Cannot catch me.'],
  ['grin', 'Big Grin', 'rare', 'All teeth.'],
]);
add('Effects', 'trail', [
  ['trail_purple', 'Violet Trail', 'uncommon', 'A soft purple streak.'],
  ['trail_rainbow', 'Rainbow Trail', 'legendary', 'Every colour, right behind you.'],
]);
add('Effects', 'aura', [
  ['glow', 'Soft Glow', 'rare', 'A gentle light around your head.'],
  ['sparkle', 'Sparkles', 'rare', 'Tiny stars orbit you.'],
  ['bubbles', 'Bubble Particles', 'uncommon', 'Little bubbles float upwards.'],
  ['embers', 'Ember Particles', 'epic', 'Warm sparks rise from you.'],
]);
add('Effects', 'handTrail', [
  ['hands_blue', 'Blue Hand Streaks', 'uncommon', 'See every swing.'],
  ['hands_fire', 'Fire Hands', 'epic', 'Hot hands.'],
  ['hands_rainbow', 'Rainbow Hands', 'legendary', 'Paint the air.'],
]);
add('Effects', 'landing', [
  ['land_dust', 'Dust Puff', 'common', 'A small puff when you land.'],
  ['land_stars', 'Star Burst', 'rare', 'Stars fly on impact.'],
  ['land_shock', 'Shockwave', 'epic', 'A glowing ring spreads out.'],
]);
// Special: animated, legendary, seasonal and limited pieces
add('Special', 'hat', [
  ['propeller', 'Propeller Cap', 'epic', 'Animated: the blades really spin.'],
  ['halo', 'Floating Halo', 'legendary', 'Animated: hovers and pulses.'],
  ['santa', 'Winter Hat', 'rare', 'Seasonal: December to February.', { months: [12, 1, 2] }],
  ['pumpkin', 'Pumpkin Lid', 'rare', 'Seasonal: October.', { months: [10] }],
  ['flower', 'Spring Bloom', 'rare', 'Seasonal: March to May.', { months: [3, 4, 5] }],
  ['sunhat', 'Beach Hat', 'rare', 'Seasonal: June to August.', { months: [6, 7, 8] }],
  ['ny2027', 'New Year 2027', 'legendary', 'Limited edition: until 10 January 2027.', { until: '2027-01-10' }],
]);
add('Special', 'accessory', [
  ['wings', 'Box Wings', 'legendary', 'Animated wings. Purely for style.'],
  ['orbit', 'Orbiting Cubes', 'mythic', 'Three cubes circle your head.'],
  ['founder', 'Founder Gem', 'mythic', 'Limited edition: until 31 January 2027.', { until: '2027-01-31' }],
]);
export const ITEMS = list;
export const BY_ID = new Map(list.map(i => [i.id, i]));

// Funny combinations: buy the missing pieces together at 30% off.
export const SETS = [
  { id: 'gentleman', name: 'Sir Bounces', desc: 'Top hat, monocle and a fine mustache.', items: ['tophat', 'monocle', 'stache'] },
  { id: 'goofball', name: 'Goofball', desc: 'Propeller cap, 3D glasses, tongue out.', items: ['propeller', 'glasses3d', 'tongue'] },
  { id: 'catninja', name: 'Cat Ninja', desc: 'Cat ears with a ninja mask.', items: ['cat', 'mask_ninja', 'eyes_angry'] },
  { id: 'royal', name: 'Royal Nonsense', desc: 'A crown, a walrus mustache and hearts.', items: ['crown', 'stache_big', 'heart_glasses'] },
];

export const available = (item, now = new Date()) =>
  (!item.months || item.months.includes(now.getMonth() + 1)) && (!item.until || localDay(now) <= item.until);
export const localDay = d => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;

// Same picks for everyone on the same date.
function pick(seed, pool, n) {
  let h = 2166136261;
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  const rest = pool.slice(), out = [];
  while (out.length < n && rest.length) { h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0; out.push(rest.splice(h % rest.length, 1)[0]); }
  return out;
}
export const daily = (now = new Date()) => pick('daily' + localDay(now), ITEMS.filter(i => available(i, now)), 6);
export function featured(now = new Date()) {
  const special = ITEMS.filter(i => (i.months || i.until) && available(i, now));
  const week = Math.floor(now.getTime() / 6048e5);
  return [...special, ...pick('week' + week, ITEMS.filter(i => !special.includes(i) && ['epic','legendary','mythic'].includes(i.rarity)), 3)].slice(0, 6);
}
export const priceOf = (item, now = new Date()) => daily(now).includes(item) ? Math.round(item.price * 0.75) : item.price;

// Keep only real items in their correct slot.
export function cleanLook(look) {
  const out = {};
  for (const slot in SLOTS) { const id = look?.[slot]; if (typeof id === 'string' && BY_ID.get(id)?.slot === slot) out[slot] = id; }
  return out;
}

export const PRESETS = 5;
export class Wardrobe {
  constructor(store) {
    this.store = store;
    let d = {};
    try { d = JSON.parse(store?.getItem('ballvr-cosmetics') || '{}') || {}; } catch { /* start fresh */ }
    this.coins = Number.isFinite(d.coins) && d.coins >= 0 ? Math.floor(d.coins) : 150;
    this.owned = {};
    for (const [id, t] of Object.entries(d.owned || {})) if (BY_ID.has(id)) this.owned[id] = t;
    this.equipped = this.onlyOwned(cleanLook(d.equipped));
    this.favorites = (d.favorites || []).filter(id => BY_ID.has(id));
    this.presets = Array.from({ length: PRESETS }, (_, i) => d.presets?.[i] || null);
    this.lastBonus = d.lastBonus || '';
    this.version = 0;
  }
  save() {
    this.version++;
    const { coins, owned, equipped, favorites, presets, lastBonus } = this;
    try { this.store?.setItem('ballvr-cosmetics', JSON.stringify({ coins, owned, equipped, favorites, presets, lastBonus })); } catch { /* storage blocked */ }
  }
  onlyOwned(look) { return Object.fromEntries(Object.entries(look).filter(([, id]) => this.owned[id])); }
  earn(n) { this.coins += n; this.save(); }
  dailyBonus(now = new Date()) {
    if (this.lastBonus === localDay(now)) return 0;
    this.lastBonus = localDay(now); this.earn(50); return 50;
  }
  owns(id) { return !!this.owned[id]; }
  // returns null on success, otherwise the reason
  buy(id, now = new Date()) {
    const item = BY_ID.get(id);
    if (!item) return 'Unknown item';
    if (this.owns(id)) return 'Already owned';
    if (!available(item, now)) return 'Not available at this time of year';
    const price = priceOf(item, now);
    if (this.coins < price) return `You need ${price - this.coins} more coins`;
    this.coins -= price; this.owned[id] = now.getTime(); this.save();
    return null;
  }
  setInfo(set, now = new Date()) {
    const missing = set.items.filter(id => !this.owns(id)).map(id => BY_ID.get(id));
    return { missing, price: Math.round(missing.reduce((s, i) => s + i.price, 0) * 0.7), available: missing.every(i => available(i, now)) };
  }
  buySet(set, now = new Date()) {
    const info = this.setInfo(set, now);
    if (!info.available) return 'Part of this set is out of season';
    if (this.coins < info.price) return `You need ${info.price - this.coins} more coins`;
    this.coins -= info.price;
    for (const i of info.missing) this.owned[i.id] = now.getTime();
    for (const id of set.items) this.equipped[BY_ID.get(id).slot] = id;
    this.save();
    return null;
  }
  isEquipped(id) { return this.equipped[BY_ID.get(id)?.slot] === id; }
  toggleEquip(id) {
    if (!this.owns(id)) return;
    const slot = BY_ID.get(id).slot;
    if (this.equipped[slot] === id) delete this.equipped[slot]; else this.equipped[slot] = id;
    this.save();
  }
  unequipAll() { this.equipped = {}; this.save(); }
  toggleFavorite(id) {
    const i = this.favorites.indexOf(id);
    i < 0 ? this.favorites.push(id) : this.favorites.splice(i, 1);
    this.save();
  }
  savePreset(i, colors) { this.presets[i] = { equipped: { ...this.equipped }, colors: { ...colors } }; this.save(); }
  loadPreset(i) {
    const p = this.presets[i];
    if (!p) return null;
    this.equipped = this.onlyOwned(cleanLook(p.equipped)); this.save();
    return p.colors;
  }
  randomize(rand = Math.random) {
    this.equipped = {};
    for (const slot in SLOTS) {
      const mine = ITEMS.filter(i => i.slot === slot && this.owns(i.id));
      const n = Math.floor(rand() * (mine.length + (slot === 'hat' || slot === 'eyes' ? 0 : 1)));
      if (mine[n]) this.equipped[slot] = mine[n].id;
    }
    this.save();
  }
  inventory({ filter = 'all', cat = null, rarity = null, search = '' } = {}) {
    const q = search.trim().toLowerCase();
    let out = ITEMS.filter(i => this.owns(i.id) && (!cat || i.cat === cat) && (!rarity || i.rarity === rarity) && (!q || (i.name + ' ' + SLOTS[i.slot]).toLowerCase().includes(q)));
    if (filter === 'equipped') out = out.filter(i => this.isEquipped(i.id));
    if (filter === 'favorites') out = out.filter(i => this.favorites.includes(i.id));
    if (filter === 'recent') out = out.sort((a, b) => this.owned[b.id] - this.owned[a.id]).slice(0, 9);
    return out;
  }
}
