import type { DecorDef, LevelData, PropDef, SolidDef } from './types';

/**
 * Chinatown Level 1, as plain data. Units are metres; Jack is 1.75 tall.
 * The route: alley (toward -Z) -> yard and wall-jump shaft (toward +X) ->
 * canal crossing -> restaurant -> kitchen yard climb -> rooftop gate.
 */

const FRONT = -30; // near edge of everything after the alley
const BACK = -38;

const alley: SolidDef[] = [
  { min: [-6, -1, BACK], max: [6, 0, 9], tex: 'asphalt', tile: 4 },
  // The street Jack arrives from, only ever seen on the title screen.
  { min: [-16, -1, 9], max: [16, 0, 15], tex: 'asphalt', tile: 4, ghost: true },
  { min: [-16, 0, 15], max: [16, 11, 16], tex: 'brickTan', tile: 3, ghost: true },
  // Left wall, with a low hole for the secret room behind the bakery.
  { min: [-6, 0, -19.1], max: [-5, 9, 9], tex: 'brick', tile: 3 },
  { min: [-6, 0, BACK], max: [-5, 9, -20.9], tex: 'brick', tile: 3 },
  { min: [-6, 1.1, -20.9], max: [-5, 9, -19.1], tex: 'brick', tile: 3 },
  // Right wall.
  { min: [5, 0, FRONT], max: [6, 9, 9], tex: 'brickTan', tile: 3, tag: 'alleyRight' },
  // Invisible stop behind the start barricades.
  { min: [-6, 0, 7], max: [6, 4, 8], hidden: true, noLedge: true },
  // Bakery: stacked cargo to climb and the sign platform.
  { min: [-5, 0, -16.6], max: [-3.5, 1.15, -15.1], tex: 'crate', tile: 1.15 },
  { min: [-5, 2.05, -23], max: [-2.9, 2.3, -17], tex: 'awning', tile: 1.2, noLedge: false },
  // Secret room.
  { min: [-12, -1, -23], max: [-6, 0, -17], tex: 'planks', tile: 2 },
  { min: [-12.4, 0, -23], max: [-12, 3.4, -17], tex: 'wallpaper', tile: 2 },
  { min: [-12.4, 0, -23.4], max: [-6, 3.4, -23], tex: 'wallpaper', tile: 2 },
  { min: [-12.4, 0, -17], max: [-6, 3.4, -16.6], tex: 'brickDark', tile: 3, tag: 'secretNear' },
  { min: [-12.4, 3.4, -23.4], max: [-6, 3.6, -16.6], tex: 'roof', tile: 3, tag: 'secretNear' },
];

const yard: SolidDef[] = [
  // Back wall for the alley end and the whole platforming stretch.
  { min: [-6, 0, -39], max: [14, 11, BACK], tex: 'brickDark', tile: 3 },
  { min: [14, 0, -39.4], max: [30, 14, BACK], tex: 'brick', tile: 3 },
  { min: [30, -2, -39.2], max: [46, 12.5, BACK], tex: 'brickTan', tile: 3 },
  { min: [46, 0, -39], max: [52, 11, BACK], tex: 'brickDark', tile: 3 },
  // Yard floor and the pavement in front of it.
  { min: [6, -1, BACK], max: [24, 0, FRONT], tex: 'pavement', tile: 3 },
  { min: [6, -1, FRONT], max: [24, 0, -20], tex: 'asphalt', tile: 4, ghost: true },
  // Near-side stop for the whole side-view stretch.
  { min: [5, -3, FRONT], max: [52, 20, FRONT + 0.6], hidden: true, noLedge: true },
  // Wall-jump shaft.
  { min: [12.3, 2.5, BACK], max: [13.1, 8.6, FRONT], tex: 'graffiti', tile: 3, wallJump: true, noLedge: true },
  { min: [16.7, -2, BACK], max: [24, 5.2, FRONT], tex: 'graffiti', topTex: 'roof', tile: 3, wallJump: true },
  // Scaffold reached by ladder.
  { min: [19.6, 7.95, BACK], max: [31, 8.2, -34.6], tex: 'planks', tile: 1.6, oneWay: true },
  // Canal.
  { min: [24, -4, BACK], max: [39, -1.6, -20], tex: 'water', tile: 4, ghost: true },
  { min: [16.7, -4, FRONT], max: [24, 0, -29.6], tex: 'concrete', tile: 3, ghost: true },
  // Far bank warehouse.
  { min: [39, -4, BACK], max: [46, 7.8, FRONT], tex: 'brick', topTex: 'roof', tile: 3 },
  // Awnings down to the restaurant door.
  { min: [46, 5.0, BACK], max: [48.4, 5.2, -33.4], tex: 'awning', tile: 1.2, oneWay: true, bounce: 0 },
  { min: [48.6, 2.5, BACK], max: [51.4, 2.7, -34], tex: 'awningGreen', tile: 1.2, oneWay: true, bounce: 0 },
  { min: [46, -1, BACK], max: [52, 0, FRONT], tex: 'pavement', tile: 3 },
  { min: [46, -1, FRONT], max: [82, 0, -20], tex: 'asphalt', tile: 4, ghost: true },
];

const restaurant: SolidDef[] = [
  { min: [52, -1, -42], max: [70, 0, FRONT], tex: 'tileFloor', tile: 2 },
  { min: [70, -1, -42], max: [79, 0, FRONT], tex: 'metal', tile: 2 },
  { min: [52, 0, -42.6], max: [70, 6.8, -42], tex: 'tileWall', tile: 3.4 },
  { min: [70, 0, -42.6], max: [78.6, 6.8, -42], tex: 'kitchenWall', tile: 2 },
  // Left wall with a doorway.
  { min: [52, 0, -42.6], max: [52.6, 6.8, -36.4], tex: 'tileWall', tile: 3.4 },
  { min: [52, 0, -33.2], max: [52.6, 6.8, FRONT], tex: 'tileWall', tile: 3.4 },
  { min: [52, 2.8, -36.4], max: [52.6, 6.8, -33.2], tex: 'tileWall', tile: 3.4 },
  // Right wall with a doorway.
  { min: [78, 0, -42.6], max: [78.6, 6.8, -36.4], tex: 'kitchenWall', tile: 2 },
  { min: [78, 0, -33.2], max: [78.6, 6.8, FRONT], tex: 'kitchenWall', tile: 2 },
  { min: [78, 2.8, -36.4], max: [78.6, 6.8, -33.2], tex: 'kitchenWall', tile: 2 },
  { min: [52, 0, FRONT], max: [79, 8, FRONT + 0.6], hidden: true, noLedge: true },
  // Kitchen counter.
  { min: [71.4, 0, -41.9], max: [77.6, 1.0, -40.7], tex: 'metal', tile: 1.2, noLedge: true },
];

const backyard: SolidDef[] = [
  { min: [78.6, -1, -42], max: [89, 0, FRONT], tex: 'pavement', tile: 3 },
  { min: [78.6, 0, -42.8], max: [89, 14, -42], tex: 'brickDark', tile: 3 },
  { min: [78.6, 0, FRONT], max: [89, 20, FRONT + 0.6], hidden: true, noLedge: true },
  { min: [78, 6.8, -42.8], max: [79.2, 14, FRONT], tex: 'brick', tile: 3, tag: 'yardLeft' },
  // Climb: dumpster, fire escape, ladder, fire escape, roof edge.
  { min: [84.2, 0, -41.9], max: [86.8, 1.5, -39.9], tex: 'dumpster', tile: 2 },
  { min: [79.6, 3.15, -42], max: [84, 3.4, -39.4], tex: 'metal', tile: 1.4, oneWay: true },
  { min: [79.6, 6.35, -42], max: [85.6, 6.6, -40.7], tex: 'metal', tile: 1.4, oneWay: true },
  // Rooftop.
  { min: [88, -1, -42], max: [113, 9, FRONT], tex: 'brick', topTex: 'roof', tile: 3 },
  { min: [88, 9, -42.4], max: [113, 9.9, -42], tex: 'concrete', tile: 2, noLedge: true },
  { min: [89, 9, FRONT], max: [113, 16, FRONT + 0.6], hidden: true, noLedge: true },
  { min: [112, 9, -42], max: [113, 14, -37.6], tex: 'brickDark', tile: 3 },
  { min: [112, 9, -34.4], max: [113, 14, FRONT], tex: 'brickDark', tile: 3 },
  { min: [112.8, 9, -37.6], max: [113, 14, -34.4], hidden: true, noLedge: true },
  // Water-tank plinth hiding a dragon.
  { min: [96.4, 9, -42], max: [99.4, 11.4, -39.4], tex: 'concrete', tile: 2 },
];

const props: PropDef[] = [
  // Alley
  { kind: 'barricade', pos: [-3.6, 0, 6.2] },
  { kind: 'barricade', pos: [0, 0, 6.4] },
  { kind: 'barricade', pos: [3.6, 0, 6.2] },
  { kind: 'crate', pos: [3.9, 0, -1.6], drop: 'dragon' },
  { kind: 'crate', pos: [4.2, 0, -2.9] },
  { kind: 'crate', pos: [4.1, 1.05, -2.3] },
  { kind: 'crate', pos: [-4.2, 0, -5.4], drop: 'takeout' },
  { kind: 'crate', pos: [-3.0, 0, -6.0] },
  { kind: 'barricade', pos: [3.4, 0, -10.4] },
  { kind: 'crate', pos: [4.2, 0, -19.5] },
  { kind: 'crate', pos: [4.2, 0, -20.8], drop: 'takeout' },
  { kind: 'panel', pos: [-4.9, 0, -20] },
  { kind: 'barricade', pos: [-2.4, 0, -36.9] },
  // Yard
  { kind: 'crate', pos: [8.2, 0, -37.2] },
  { kind: 'crate', pos: [9.4, 0, -37.2], drop: 'takeout' },
  // Far bank
  { kind: 'crate', pos: [42.3, 7.8, -37.1], drop: 'takeout' },
  { kind: 'crate', pos: [43.6, 7.8, -37.1] },
  { kind: 'crate', pos: [43.6, 7.8, -31.2] },
  // Restaurant
  { kind: 'table', pos: [57.2, 0, -39] },
  { kind: 'table', pos: [57.2, 0, -32.4] },
  { kind: 'table', pos: [62.4, 0, -39.4], drop: 'dragon' },
  { kind: 'table', pos: [62.8, 0, -32.6] },
  { kind: 'table', pos: [67.6, 0, -38.8], drop: 'takeout' },
  // Kitchen yard
  { kind: 'crate', pos: [80.6, 0, -31.3] },
  { kind: 'crate', pos: [81.8, 0, -31.3], drop: 'takeout' },
  // Rooftop
  { kind: 'crate', pos: [90.2, 9, -41.2], drop: 'dragon' },
  { kind: 'crate', pos: [91.4, 9, -41.2] },
  { kind: 'crate', pos: [106.8, 9, -31.2], drop: 'takeout' },
  { kind: 'crate', pos: [105.6, 9, -31.2] },
];

const decor: DecorDef[] = [
  // --- Alley
  { kind: 'lanternRow', from: [-5, 6.2, -1], to: [5, 5.8, -3], count: 5 },
  { kind: 'lanternRow', from: [-5, 6.6, -12], to: [5, 6.0, -13], count: 5 },
  { kind: 'lanternRow', from: [-5, 6.0, -25], to: [5, 6.4, -26], count: 5 },
  { kind: 'lantern', pos: [-4.4, 3.6, -8], light: true },
  { kind: 'lantern', pos: [4.4, 3.6, -16], light: true },
  { kind: 'laundry', from: [-5, 7.6, -7], to: [5, 7.4, -8] },
  { kind: 'laundry', from: [-5, 7.9, -19], to: [5, 7.6, -18] },
  { kind: 'sign', pos: [-4.86, 3.3, -20], size: [5.4, 1.3], text: 'BAKERY', color: '#d8262c', ink: '#ffe08a', face: 'px', glow: true },
  { kind: 'sign', pos: [4.4, 4.6, -8.5], size: [1.1, 3.4], text: '', glyphs: '金王', color: '#1d6b52', ink: '#ffe08a', face: 'z', vertical: true, glow: true },
  { kind: 'sign', pos: [-4.4, 5.0, -13.4], size: [1.1, 3.4], text: '', glyphs: '大中', color: '#c8232c', ink: '#ffe9b0', face: 'z', vertical: true, glow: true },
  { kind: 'sign', pos: [4.4, 4.8, -23.5], size: [1.1, 3.4], text: '', glyphs: '火山', color: '#274b9b', ink: '#ffd870', face: 'z', vertical: true, glow: true },
  { kind: 'window', pos: [-4.98, 5.6, -4], size: [1.6, 1.9], lit: true, face: 'px' },
  { kind: 'window', pos: [-4.98, 5.6, -10], size: [1.6, 1.9], lit: false, face: 'px' },
  { kind: 'window', pos: [-4.98, 6.2, -28], size: [1.6, 1.9], lit: true, face: 'px' },
  { kind: 'window', pos: [4.98, 5.4, -4], size: [1.6, 1.9], lit: false, face: 'nx' },
  { kind: 'window', pos: [4.98, 5.4, -13], size: [1.6, 1.9], lit: true, face: 'nx' },
  { kind: 'window', pos: [4.98, 5.4, -27], size: [1.6, 1.9], lit: true, face: 'nx' },
  { kind: 'door', pos: [-4.98, 1.2, -10], size: [1.4, 2.4], face: 'px' },
  { kind: 'door', pos: [4.98, 1.2, -6.6], size: [1.4, 2.4], face: 'nx' },
  { kind: 'door', pos: [4.98, 1.2, -24.6], size: [1.4, 2.4], face: 'nx' },
  { kind: 'poster', pos: [-4.97, 1.7, -2], face: 'px', variant: 0 },
  { kind: 'poster', pos: [-4.97, 1.7, -13.2], face: 'px', variant: 1 },
  { kind: 'poster', pos: [4.97, 1.7, -12], face: 'nx', variant: 2 },
  { kind: 'poster', pos: [4.97, 1.7, -28], face: 'nx', variant: 0 },
  { kind: 'grate', pos: [1.2, 0, -5] },
  { kind: 'grate', pos: [-1.6, 0, -17] },
  { kind: 'grate', pos: [1, 0, -29] },
  { kind: 'pipe', pos: [4.8, 0, -9.4], height: 9 },
  { kind: 'pipe', pos: [-4.8, 0, -25], height: 9 },
  { kind: 'fan', pos: [-4.7, 4.2, -26.6] },
  { kind: 'arrow', pos: [0, 3.4, -37.9], dir: 'right', face: 'z' },
  { kind: 'arrow', pos: [3, 3.4, -37.9], dir: 'right', face: 'z' },
  { kind: 'window', pos: [-2, 6.6, -37.98], size: [1.6, 1.9], lit: true, face: 'z' },
  { kind: 'window', pos: [2.4, 6.6, -37.98], size: [1.6, 1.9], lit: false, face: 'z' },
  // --- Secret room
  { kind: 'lantern', pos: [-9, 2.7, -20.5], scale: 0.7, light: true },
  { kind: 'shelf', pos: [-9, 1.6, -22.8], width: 3 },
  // --- Yard and shaft
  { kind: 'lanternRow', from: [6, 5.6, -37], to: [12.3, 5.4, -36], count: 4 },
  { kind: 'lantern', pos: [9, 3.4, -37.4], light: true },
  { kind: 'window', pos: [8, 5.8, -37.98], size: [1.6, 1.9], lit: true, face: 'z' },
  { kind: 'door', pos: [6.6, 1.2, -37.98], size: [1.4, 2.4], face: 'z' },
  { kind: 'poster', pos: [11, 1.7, -37.97], face: 'z', variant: 1 },
  { kind: 'arrow', pos: [14.9, 1.6, -37.35], dir: 'up', face: 'z' },
  { kind: 'arrow', pos: [14.9, 3.6, -37.35], dir: 'up', face: 'z' },
  { kind: 'arrow', pos: [14.9, 5.6, -37.35], dir: 'up', face: 'z' },
  { kind: 'arrow', pos: [18.6, 6.6, -37.9], dir: 'right', face: 'z' },
  { kind: 'arrow', pos: [27.5, 9.7, -37.9], dir: 'right', face: 'z' },
  { kind: 'arrow', pos: [41.4, 9.9, -37.9], dir: 'right', face: 'z' },
  { kind: 'window', pos: [22.5, 10.6, -37.98], size: [1.6, 1.9], lit: true, face: 'z' },
  { kind: 'window', pos: [25.4, 5.4, -37.98], size: [1.6, 1.9], lit: false, face: 'z' },
  { kind: 'window', pos: [28.6, 5.4, -37.98], size: [1.6, 1.9], lit: true, face: 'z' },
  { kind: 'window', pos: [33.2, 5.0, -37.98], size: [1.6, 1.9], lit: true, face: 'z' },
  { kind: 'window', pos: [36.8, 5.0, -37.98], size: [1.6, 1.9], lit: false, face: 'z' },
  { kind: 'window', pos: [33.2, 1.4, -37.98], size: [1.6, 1.9], lit: false, face: 'z' },
  { kind: 'window', pos: [36.8, 1.4, -37.98], size: [1.6, 1.9], lit: true, face: 'z' },
  { kind: 'lantern', pos: [30.6, 10.6, -35], light: true },
  { kind: 'post', from: [20, 5.2, -34.9], to: [20, 8, -34.9], size: 0.14, tex: 'metal' },
  { kind: 'post', from: [23.7, 5.2, -34.9], to: [23.7, 8, -34.9], size: 0.14, tex: 'metal' },
  { kind: 'post', from: [30.7, -2, -34.9], to: [30.7, 8, -34.9], size: 0.16, tex: 'metal' },
  { kind: 'post', from: [30.7, -2, -37.6], to: [30.7, 8, -37.6], size: 0.16, tex: 'metal' },
  { kind: 'post', from: [24.2, 5.2, -34.9], to: [30.7, 8, -34.9], size: 0.1, tex: 'metal' },
  { kind: 'post', from: [31.4, 15.2, -36.3], to: [38.6, 15.2, -36.3], size: 0.3, tex: 'metal' },
  { kind: 'post', from: [35, 15.2, -38], to: [35, 15.2, -35.6], size: 0.3, tex: 'metal' },
  { kind: 'sign', pos: [42.5, 4.4, -29.95], size: [5.2, 1.4], text: 'TEA HOUSE', color: '#20543f', ink: '#ffdf8c', face: 'z', glow: true },
  { kind: 'window', pos: [40.8, 1.8, -29.96], size: [1.8, 2], lit: true, face: 'z' },
  { kind: 'window', pos: [44.2, 1.8, -29.96], size: [1.8, 2], lit: true, face: 'z' },
  { kind: 'window', pos: [18.6, 1.9, -29.96], size: [1.8, 2], lit: true, face: 'z' },
  { kind: 'window', pos: [21.8, 1.9, -29.96], size: [1.8, 2], lit: false, face: 'z' },
  { kind: 'barrel', pos: [40, 7.8, -31] },
  { kind: 'barrel', pos: [23.2, 5.2, -37.3] },
  { kind: 'sign', pos: [51.94, 3.7, -34.8], size: [4.4, 1.2], text: 'GOLDEN WOK', color: '#c8232c', ink: '#ffe08a', face: 'nx', glow: true },
  { kind: 'arrow', pos: [49.2, 1.5, -37.9], dir: 'right', face: 'z' },
  { kind: 'lantern', pos: [51.2, 2.6, -37], light: true },
  // --- Restaurant
  { kind: 'lanternRow', from: [53.5, 5.4, -37.5], to: [69.5, 5.4, -37.5], count: 6 },
  { kind: 'lanternRow', from: [53.5, 5.6, -40.6], to: [69.5, 5.6, -40.6], count: 6 },
  { kind: 'lantern', pos: [57, 3.9, -36], light: true, scale: 1.25 },
  { kind: 'lantern', pos: [65, 3.9, -36], light: true, scale: 1.25 },
  { kind: 'lantern', pos: [74, 4.2, -37], light: true, scale: 0.9 },
  { kind: 'sign', pos: [61, 3.6, -41.95], size: [4.6, 1.5], text: '', glyphs: '大金中王', color: '#a01b22', ink: '#ffd870', face: 'z', glow: true },
  { kind: 'poster', pos: [55, 2.4, -41.97], face: 'z', variant: 2 },
  { kind: 'poster', pos: [67, 2.4, -41.97], face: 'z', variant: 0 },
  { kind: 'post', from: [58, 0, -41.8], to: [58, 6.8, -41.8], size: 0.42, tex: 'redLacquer' },
  { kind: 'post', from: [64, 0, -41.8], to: [64, 6.8, -41.8], size: 0.42, tex: 'redLacquer' },
  { kind: 'post', from: [70, 0, -41.8], to: [70, 6.8, -41.8], size: 0.42, tex: 'redLacquer' },
  { kind: 'post', from: [52.6, 6.3, -41.7], to: [78, 6.3, -41.7], size: 0.34, tex: 'redLacquer' },
  { kind: 'shelf', pos: [74.4, 2.5, -41.75], width: 5 },
  { kind: 'stove', pos: [76.4, 1.0, -41.3] },
  { kind: 'fan', pos: [73, 4.6, -41.8] },
  { kind: 'arrow', pos: [77.2, 3.7, -41.9], dir: 'right', face: 'z' },
  // --- Kitchen yard
  { kind: 'lantern', pos: [83, 5.2, -41], light: true },
  { kind: 'arrow', pos: [82, 1.8, -41.9], dir: 'up', face: 'z' },
  { kind: 'arrow', pos: [82.8, 4.8, -41.9], dir: 'up', face: 'z' },
  { kind: 'arrow', pos: [87.2, 8.2, -41.9], dir: 'right', face: 'z' },
  { kind: 'window', pos: [81.4, 9.4, -41.98], size: [1.6, 1.9], lit: true, face: 'z' },
  { kind: 'window', pos: [85.4, 11.4, -41.98], size: [1.6, 1.9], lit: false, face: 'z' },
  { kind: 'pipe', pos: [79.4, 0, -41.7], height: 12 },
  { kind: 'window', pos: [90.4, 4, -29.96], size: [1.8, 2], lit: true, face: 'z' },
  { kind: 'window', pos: [94, 4, -29.96], size: [1.8, 2], lit: false, face: 'z' },
  // --- Rooftop
  { kind: 'lanternRow', from: [89, 13.4, -41.6], to: [99, 13.2, -41.4], count: 6 },
  { kind: 'lanternRow', from: [99, 13.2, -41.4], to: [111, 13.6, -41.6], count: 6 },
  { kind: 'post', from: [89, 9, -41.7], to: [89, 13.5, -41.7], size: 0.16, tex: 'metal' },
  { kind: 'post', from: [99, 9, -41.7], to: [99, 13.4, -41.7], size: 0.16, tex: 'metal' },
  { kind: 'post', from: [111, 9, -41.7], to: [111, 13.7, -41.7], size: 0.16, tex: 'metal' },
  { kind: 'tank', pos: [104, 9, -45.5] },
  { kind: 'fan', pos: [93.8, 9.7, -41.4] },
  { kind: 'barrel', pos: [101.2, 9, -41.2] },
  { kind: 'barrel', pos: [102.1, 9, -41.3] },
  { kind: 'lantern', pos: [97.9, 12.6, -40.7], light: true },
  { kind: 'lantern', pos: [108.6, 12.2, -40.2], light: true },
  { kind: 'paifang', pos: [111.9, 9, -36] },
];

export const LEVEL_1: LevelData = {
  id: 'chinatown-1',
  name: 'CHINATOWN',
  spawn: [0, 0, 3.4],
  killY: -1.5,
  parSeconds: 300,
  solids: [...alley, ...yard, ...restaurant, ...backyard],
  ladders: [
    { x: 21.6, z: -34.55, y0: 5.2, y1: 8.2, face: 'nz' },
    { x: 80.7, z: -40.65, y0: 3.4, y1: 6.6, face: 'nz' },
  ],
  props,
  weapons: [
    { kind: 'broom', pos: [-4.2, 0, -30.5], yaw: 0.6 },
    { kind: 'chair', pos: [55.6, 0, -39], yaw: 1.57 },
    { kind: 'chair', pos: [58.8, 0, -39], yaw: -1.57 },
    { kind: 'chair', pos: [55.6, 0, -32.4], yaw: 1.57 },
    { kind: 'chair', pos: [58.8, 0, -32.4], yaw: -1.57 },
    { kind: 'chair', pos: [60.8, 0, -39.4], yaw: 1.57 },
    { kind: 'chair', pos: [64, 0, -39.4], yaw: -1.57 },
    { kind: 'chair', pos: [64.4, 0, -32.6], yaw: -1.57 },
    { kind: 'pan', pos: [72.4, 1.0, -41.0], yaw: 0.4 },
    { kind: 'pan', pos: [70.8, 0, -33], yaw: 1.4 },
    { kind: 'pot', pos: [74.2, 1.0, -41.0] },
    { kind: 'broom', pos: [69, 0, -41.2], yaw: 1.2 },
    { kind: 'broom', pos: [92.6, 9, -31.4], yaw: 1.4 },
    { kind: 'pan', pos: [100, 9, -31.4], yaw: 0.4 },
  ],
  pickups: [
    { kind: 'dragon', pos: [-4.3, 0.6, 5.0] },
    { kind: 'dragon', pos: [-4.0, 2.9, -22] },
    { kind: 'dragon', pos: [-10.6, 0.6, -20] },
    { kind: 'takeout', pos: [-8.6, 0.6, -21.8] },
    { kind: 'dragon', pos: [23.2, 5.8, -31.2] },
    { kind: 'dragon', pos: [35, 9.6, -36.3] },
    { kind: 'dragon', pos: [85, 7.2, -41.4] },
    { kind: 'dragon', pos: [97.9, 12, -40.7] },
  ],
  swings: [{ pivot: [35, 15, -36.3], length: 7.3, amplitude: 0.27, period: 4, size: [2.2, 1, 2.4] }],
  gates: [
    { id: 'entry', min: [52.1, 0, -36.4], max: [52.5, 2.8, -33.2], tex: 'shutter', closed: false },
    { id: 'kitchen', min: [78.1, 0, -36.4], max: [78.5, 2.8, -33.2], tex: 'shutter', closed: true },
    { id: 'exit', min: [111.6, 9, -37.6], max: [111.9, 12, -34.4], tex: 'redLacquer', closed: true },
  ],
  encounters: [
    {
      id: 'alley',
      trigger: { min: [-6, -1, -38], max: [6, 5, -5.5] },
      area: { min: [-5, 0, -30], max: [5, 5, 4] },
      waves: [[{ kind: 'thug', pos: [-1.8, 0, -12.5] }, { kind: 'thug', pos: [1.9, 0, -13.5] }]],
      attackers: 1,
    },
    {
      id: 'yard',
      trigger: { min: [2.5, -1, -38], max: [16, 5, -30] },
      area: { min: [2, 0, -38], max: [16.6, 5, -30.2] },
      waves: [[{ kind: 'thug', pos: [9, 0, -34.5] }, { kind: 'thug2', pos: [10.8, 0, -32.6] }]],
      attackers: 1,
    },
    {
      id: 'restaurant',
      trigger: { min: [54.4, -1, -42], max: [78, 5, -30] },
      area: { min: [52.6, 0, -42], max: [78, 5, -30] },
      waves: [
        [{ kind: 'thug', pos: [61, 0, -36] }, { kind: 'thug', pos: [64, 0, -35] }, { kind: 'thug2', pos: [66, 0, -36.5] }],
        [{ kind: 'redcap', pos: [76, 0, -35] }, { kind: 'redcap', pos: [76.5, 0, -37] }, { kind: 'thug', pos: [54, 0, -34] }],
        [{ kind: 'redcap', pos: [76, 0, -34], weapon: 'pan' }, { kind: 'redcap', pos: [76.8, 0, -36] }, { kind: 'thug2', pos: [54, 0, -35] }],
      ],
      lock: true,
      closes: ['entry'],
      opens: ['kitchen'],
      attackers: 2,
      banner: 'RESTAURANT BRAWL!',
    },
    {
      id: 'rooftop',
      trigger: { min: [92.6, 8, -42], max: [112, 14, -30] },
      area: { min: [89, 9, -42], max: [111.4, 14, -30] },
      waves: [
        [{ kind: 'redcap', pos: [99, 9, -35] }, { kind: 'thug2', pos: [101, 9, -37] }],
        [{ kind: 'chef', pos: [107, 9, -36] }, { kind: 'redcap', pos: [105, 9, -33] }],
      ],
      lock: true,
      opens: ['exit'],
      attackers: 2,
      banner: 'ROOFTOP SHOWDOWN!',
    },
  ],
  checkpoints: [
    { id: 'start', name: 'THE ALLEY', pos: [0, 0, 3.4], r: 6, cleared: 0 },
    { id: 'yard', name: 'BACK YARD', pos: [2.5, 0, -34], r: 3.5, cleared: 1 },
    { id: 'shaft', name: 'TAGGED ROOF', pos: [19, 5.2, -33.4], r: 3.5, cleared: 2 },
    { id: 'scaffold', name: 'SCAFFOLD', pos: [27.5, 8.2, -36.3], r: 2, cleared: 2 },
    { id: 'bank', name: 'TEA HOUSE ROOF', pos: [41.4, 7.8, -35], r: 3.5, cleared: 2 },
    { id: 'restaurant', name: 'GOLDEN WOK', pos: [53.8, 0, -34.8], r: 1.6, cleared: 2 },
    { id: 'kitchenyard', name: 'KITCHEN YARD', pos: [80.6, 0, -35], r: 2.4, cleared: 3 },
    { id: 'rooftop', name: 'ROOFTOP', pos: [90.4, 9, -36], r: 4, cleared: 3 },
  ],
  cameras: [
    {
      id: 'secret', min: [-13, -1, -23.6], max: [-5.5, 4, -16.4], yaw: 0, pitch: 24, dist: 6.6, look: [0, 1.1, 0],
      clampMin: [-9.6, 0, -20.6], clampMax: [-8.2, 2, -20], hide: ['secretNear'],
    },
    {
      id: 'alley', min: [-6, -2, -29], max: [6, 12, 10], yaw: 0, pitch: 17, dist: 7.6, look: [0, 1.35, -1.4],
      clampMin: [-3.4, 0, -40], clampMax: [2.6, 8, 10],
    },
    {
      id: 'corner', min: [-6, -2, -40], max: [5.2, 12, -29], yaw: -8, pitch: 18, dist: 9.4, look: [1.4, 1.4, 0],
      clampMin: [-1.5, 0, -36], clampMax: [6, 8, -33], hide: ['alleyRight'],
    },
    {
      id: 'yard', min: [5.2, -4, -40], max: [18, 20, -29], yaw: -6, pitch: 15, dist: 10.6, look: [0.8, 2.3, 0],
      clampMin: [5, 0, -36], clampMax: [15.6, 14, -33.6], hide: ['alleyRight'],
    },
    {
      id: 'canal', min: [18, -4, -40], max: [46, 20, -29], yaw: 5, pitch: 16, dist: 11, look: [1.6, 1.5, 0],
      clampMin: [18, 3, -36], clampMax: [45, 14, -34], hide: ['alleyRight'],
    },
    {
      id: 'street', min: [46, -4, -40], max: [52.6, 20, -29], yaw: 8, pitch: 15, dist: 10.5, look: [1, 1.5, 0],
      clampMin: [46, 0, -35.5], clampMax: [54, 12, -34],
    },
    {
      id: 'restaurant', min: [52.6, -4, -43], max: [78.4, 20, -29], yaw: 0, pitch: 23, dist: 10.8, look: [0, 1.2, 0],
      clampMin: [56.5, 0, -37.4], clampMax: [74, 3, -34.4], hide: ['yardLeft'],
    },
    {
      id: 'kitchenyard', min: [78.4, -4, -43], max: [88, 20, -29], yaw: -5, pitch: 14, dist: 10.8, look: [0.6, 1.8, 0],
      clampMin: [82, 0, -38.5], clampMax: [87, 14, -35], hide: ['yardLeft'],
    },
    {
      id: 'rooftop', min: [88, 6, -43], max: [114, 30, -29], yaw: 0, pitch: 17, dist: 10.8, look: [0.4, 1.4, 0],
      clampMin: [92, 9, -37.6], clampMax: [108.4, 13, -34.4],
    },
  ],
  hints: [
    { id: 'move', min: [-6, -1, -4.6], max: [6, 4, 8], text: '{move} TO RUN,  {punch} OR {kick} TO SMASH CRATES' },
    { id: 'combo', min: [-6, -1, -14], max: [6, 4, -4.6], text: '{punch}{punch}{kick}{kick} = BUTT-BUMP!   {counter} WHEN THEY FLASH' },
    { id: 'panel', min: [-5, -1, -23.5], max: [-0.6, 1.9, -16.7], text: 'LOOSE PANEL...  {kick} IT, THEN {roll} THROUGH' },
    { id: 'signs', min: [-5, -1, -16.7], max: [0, 4, -14], text: '{jump} UP THE CARGO TO THE AWNING' },
    { id: 'crawl', min: [-13, -1, -23.6], max: [-5.5, 3, -16.4], text: '{roll} TO CRAWL BACK OUT' },
    { id: 'grab', min: [-6, -1, -31], max: [5, 4, -23.5], text: '{action} A WEAPON OR A GOON' },
    { id: 'shaft', min: [12, -1, -38], max: [16.8, 9, -30], text: '{jump} AT THE WALL, THEN {jump} AGAIN OFF EACH ONE' },
    { id: 'ladder', min: [18.5, 5, -38], max: [24, 7.6, -30], text: 'PUSH INTO THE LADDER TO CLIMB' },
    { id: 'swing', min: [26, 8, -38], max: [33, 12, -34], text: 'TIME YOUR {jump} ONTO THE CRATE' },
    { id: 'charge', min: [46, -1, -38], max: [54, 5, -30], text: 'HOLD {punch} TO STUN,  HOLD {kick} TO LAUNCH' },
    { id: 'climb', min: [79, -1, -42], max: [88, 3, -30], text: 'DUMPSTER, FIRE ESCAPE, LADDER, ROOF!' },
  ],
  decor,
  exit: { min: [109.6, 8.5, -37.6], max: [112.8, 13, -34.4], needs: 'rooftop' },
  goldPos: [109.6, 9.7, -36],
};
