// The whole world is axis-aligned boxes. {id,x,y,z (centre),w,h,d,c (colour role),t (type),float}
export const PALETTES = [
  { name: 'Neon Dusk', sky: [0.055,0.045,0.11], floor:'#343a5e', a:'#6c4bd8', b:'#3d6fe0', c:'#2bb3c9', d:'#8a5cf0' },
  { name: 'Candy',     sky: [0.16,0.07,0.13],  floor:'#6b4a6e', a:'#e8649b', b:'#f2a154', c:'#6fd0c0', d:'#b77bea' },
  { name: 'Forest UI', sky: [0.03,0.08,0.08],  floor:'#2c4a43', a:'#3f9d6b', b:'#86b84a', c:'#38a3a5', d:'#d0b04a' },
  { name: 'Mono',      sky: [0.06,0.06,0.07],  floor:'#3a3a42', a:'#8a8a96', b:'#b4b4c0', c:'#6a6a78', d:'#d8d8e4' },
];
const FIXED = { bounce:'#ff4fd8', start:'#3ddc84', check:'#ffd23f', finish:'#ff5a4f' };

export function buildMap() {
  const boxes = [];
  // x, bottom y, z, width, height, depth
  const add = (x, y, z, w, h, d, c, extra = {}) =>
    boxes.push({ id: boxes.length, x, y: y + h / 2, z, w, h, d, c, t: 'solid', ...extra });
  const plat = (x, top, z, w, d, c = 'b', extra = {}) =>
    add(x, top - 0.4, z, w, 0.4, d, c, { float: true, ...extra });

  add(0, -1, 0, 28, 1, 28, 'floor');                       // hub floor, top at y=0

  // Stacked boxes near spawn
  add(-3.5, 0, -3, 1.2, 0.6, 1.2, 'a'); add(-3.5, 0.6, -3, 0.8, 0.6, 0.8, 'c');
  add(4, 0, -2.5, 1.6, 0.9, 1.6, 'b'); add(4.3, 0.9, -2.7, 0.8, 0.8, 0.8, 'd');
  add(3, 0, 3.5, 0.9, 0.5, 0.9, 'c'); add(-4, 0, 4, 2.4, 1.2, 1.0, 'd');

  // Climbing tower (north-west)
  [[-6,-7,1.0],[-8,-8,1.9],[-10,-9,2.8],[-11,-11,3.7],[-9,-11.5,4.6]].forEach(([x,z,h],i) =>
    add(x, 0, z, 1.8, h, 1.8, 'abcd'[i % 4]));
  add(-6.3, 0, -11.5, 2.4, 5.5, 2.4, 'd');
  plat(-6.3, 7.0, -8, 3, 2.5, 'c');

  // Big-block maze (west) for chases
  add(-10, 0, 0, 1, 2.2, 6, 'b'); add(-7, 0, 4, 4, 2.2, 1, 'a');
  add(-11.5, 0, 6.5, 2, 3, 2, 'd'); add(-8, 0, 9, 1.5, 1.2, 1.5, 'c');
  add(-4.5, 0, 9.5, 1, 1.8, 3, 'b'); add(-12, 0, -4, 2, 1.4, 2, 'c');

  // Bounce pads (south-east)
  add(9, 0, 9, 2.6, 0.25, 2.6, 'bounce', { t: 'bounce' });
  add(5, 0, 11, 1.8, 0.25, 1.8, 'bounce', { t: 'bounce' });
  plat(11, 4.2, 5.5, 3, 3, 'a');

  // Floating islands (east)
  plat(16, 1.0, 8, 3, 3, 'a'); plat(19.5, 1.8, 6, 2, 2, 'c'); plat(22.5, 2.6, 8.5, 2, 2, 'b');
  plat(23, 3.4, 4.5, 1.8, 1.8, 'd'); plat(20, 4.2, 2, 2.4, 2.4, 'a'); plat(23.5, 4.2, -0.5, 1.4, 1.4, 'c');
  plat(27, 4.8, 1, 4, 4, 'd'); add(27, 4.8, 1, 1.2, 1.2, 1.2, 'b', { float: true });

  // Low steps (south)
  for (let i = 0; i < 4; i++) add(-2 + i * 1.5, 0, 12, 1.3, 0.35 * (i + 1), 1.6, 'abcd'[i]);

  // Parkour / time-trial course (north, then east)
  add(0, 0, -12, 3, 0.1, 3, 'start', { t: 'start' });
  plat(0, 0.4, -16.4, 2.5, 2.5); plat(0, 0.9, -20, 2, 2, 'a');
  plat(2.6, 1.4, -23, 2, 2, 'c');
  plat(6, 1.8, -25, 3, 3, 'check', { t: 'check', cp: 1 });
  plat(9.8, 2.2, -25, 1.8, 1.8, 'd'); plat(13, 2.2, -23, 1.8, 1.8, 'a');
  plat(16, 2.8, -20.3, 3, 3, 'check', { t: 'check', cp: 2 });
  plat(16, 3.4, -16.5, 1.6, 1.6, 'c'); plat(16, 4.2, -13.2, 1.6, 1.6, 'd');
  plat(18.6, 5.1, -11, 1.4, 1.4, 'b');
  plat(16, 6.0, -8.4, 3, 3, 'finish', { t: 'finish' });
  return boxes;
}

export const CHECKPOINT_COUNT = 2;
export const LANDMARKS = {
  'Spawn': [0, 0.1, 0], 'Tower top': [-6.3, 7.1, -8], 'Bounce pads': [7, 0.1, 7],
  'Islands': [16, 1.1, 8], 'Course start': [0, 0.2, -12],
};
export const colorFor = (box, palette) => FIXED[box.c] || PALETTES[palette][box.c] || box.c;
