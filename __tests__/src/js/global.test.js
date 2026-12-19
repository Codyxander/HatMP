// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import jquery from 'jquery';

/**
 * Characterization test of the `g` game object (src/js/global.js).
 *
 * It was written against the legacy classic script (src/legacy/global.js) BEFORE the modernization,
 * to pin its behaviour. The modernization then went in two stages, and this file followed it:
 *   Stage 1 (middle) : still a classic script, same behaviour; only wording fixes changed the expectations.
 *   Stage 2 (modern) : ES module (`export const g`); the bugs listed in report-for-author.md are fixed and
 *                      their tests now pin the corrected behaviour (look for "FIXED").
 * A test that still says "KNOWN BUG" describes a behaviour that was kept on purpose; see the report.
 */

const globalScope = /** @type {any} */ (globalThis);
/** Imports a fresh copy of the module (its state is rebuilt) and returns its exports. */
async function loadModule() {
  vi.resetModules();
  return /** @type {Promise<any>} */ (import('../../../src/js/global.js'));
}

/** Chainable fake jQuery element. `visible` drives `.is(':visible')`, `length` the match count. */
function makeFakeElement({ visible = false, length = 1 } = {}) {
  /** @type {Record<string, any>} */
  const element = { length };
  for (const name of ['stop', 'html', 'show', 'fadeIn', 'fadeOut', 'css']) {
    element[name] = vi.fn(() => element);
  }
  element.is = vi.fn(() => visible);
  return element;
}

/** Number typed loosely: `between` is added by global.js. */
/** String typed loosely: `capitalize` is added by global.js. */
const str = (/** @type {string} */ v) => /** @type {any} */ (v);
const num = (/** @type {number} */ n) => /** @type {any} */ (n);

/** @type {any} */
let g;

/** Spies standing in for the globals defined by the other legacy files (gv, char, sstat, cl, $). */
/** @type {Record<string, any>} */
const stubs = {};

beforeEach(async () => {
  // Collaborators of g that live in other legacy files: replaced by spies.
  stubs.gv = { get: vi.fn(), i: vi.fn(() => -1), init: vi.fn() };
  stubs.char = {
    addMinutes: vi.fn((date, minutes) => new Date(date.getTime() + minutes * 60000)),
    addDays: vi.fn(),
    room: vi.fn(),
    makeWalk: vi.fn(),
  };
  stubs.sstat = { makeGraph: vi.fn() };
  stubs.cl = { energydisplay: vi.fn(), cockDisplay: vi.fn() };
  // `$` must stay a vi.fn: the shared setup file calls `$.mockReset()` after each test.
  stubs.$ = vi.fn((...args) => /** @type {any} */ (jquery)(...args));
  stubs.$.extend = /** @type {any} */ (jquery).extend;
  for (const [name, value] of Object.entries(stubs)) vi.stubGlobal(name, value);
  // global.js does `import $ from 'jquery'`, and the shared setup file maps that module to the real
  // library under jsdom: without this, the spy above is never called and the fake elements are unused.
  vi.doMock('jquery', () => ({ default: stubs.$ }));
  ({ g } = await loadModule());
});

afterEach(() => {
  vi.useRealTimers();
});

describe('initial state', () => {
  it('exposes the documented default values', () => {
    expect(g.ratio).toBe(1);
    expect(g.version).toBe(28.2);
    expect(g.versionText).toBe('0.1.0 - DEC 2026');
    expect(g.roomID).toBe(1);
    expect(g.tview).toBe('f');
    expect(g.cockDisplay).toBe('c');
    expect(g.newLoad).toBe(true);
    expect(g.back).toBe(false);
    expect(g.altview).toBe(false);
    expect(g.statpage).toBe(0);
    expect(g.nextRoomId).toBe(0);
    expect(g.noticeCounter).toBe(0);
    expect(g.noticeQueues).toEqual({});
    expect(g.popArray).toEqual([]);
    expect(g.roomMap).toEqual([]);
    expect(g.st).toEqual([]);
    expect(g.pastSaves).toEqual([]);
  });

  it('starts with null placeholders and undefined declarations', () => {
    for (const key of ['roomTimeout', 'roomTimeout2', 'pass', 'internal', 'fight', 'map', 'saveState', 'walk', 'prevview']) {
      expect(g[key]).toBeNull();
    }
    expect(g.prevRoom).toBeUndefined();
    expect(g.fmap).toBeUndefined();
  });

  it('FIXED: starts the game clock on 2012-01-01 00:00 with its own Date, so moving the clock never moves the start date', () => {
    expect(g.startDate.getTime()).toBe(new Date(2012, 0, 1, 0, 0, 0, 0).getTime());
    expect(g.dt.getTime()).toBe(g.startDate.getTime());
    expect(g.dt).not.toBe(g.startDate);
    g.dt.setHours(9);
    expect(g.startDate.getHours()).toBe(0);
  });

  it('starts with offsetX at 0 (the alignment shift)', () => {
    expect(g.offsetX).toBe(0);
  });

  it('keeps the passtime and roomChange lookup tables', () => {
    expect(g.passtime).toHaveLength(30);
    expect(g.passtime[0]).toBe(0);
    expect(g.passtime.at(-1)).toBe(902);
    expect(g.roomChange).toHaveLength(22);
    expect(g.roomChange[0]).toBe(10);
    expect(g.roomChange.at(-1)).toBe(903);
  });

  it('exposes the expected public API', () => {
    const expected = [
      'gt', 'checkPop', 'renderNoticeQueue', 'showNotice', 'popUpNotice', 'popUpNoticeBottom',
      'popupNoticeHistory', 'gethourdecimal', 'fr', 'roomMapInit', 'roomMapAccess', 'roomMapAccessAll',
      'hasAccess', 'getRoomMap', 'setRatio', 'applyAlignment', 'error', 'dow', 'hourBetween',
      'diffDatesByDays', 'diffDateByMinutes', 'room', 'getRooms', 'shuffleArray', 'isNight', 'cleanText',
      'rand', 'randn_bm', 'limitRange', 'makeCss', 'cssText', 'makeSingular', 'trunc', 'newLine', 'save',
      'load', 'initGame', 'dtstring', 'removeItemByValue', 'sleep', 'linebreak', 'getDiceRollPercentage',
      'getSingleRoll', 'getGrade',
    ];
    for (const name of expected) {
      expect(typeof g[name], name).toBe('function');
    }
  });
});

describe('module exports', () => {
  it('exposes `g` and bridges it on the global scope for the legacy scripts', async () => {
    const mod = await loadModule();
    expect(globalScope.g).toBe(mod.g);
  });

  it('pad2() zero-pads to two digits and always returns a string', async () => {
    const { pad2 } = await loadModule();
    expect(pad2(0)).toBe('00');
    expect(pad2(9)).toBe('09');
    expect(pad2(10)).toBe('10');
    expect(pad2(59)).toBe('59');
  });

  it('exports the pure helpers, shared with the matching `g` members', async () => {
    const mod = await loadModule();
    for (const name of ['rand', 'randn_bm', 'limitRange', 'shuffleArray', 'removeItemByValue', 'cleanText', 'makeSingular', 'trunc', 'newLine', 'linebreak', 'getDiceRollPercentage', 'getSingleRoll', 'getGrade']) {
      expect(mod[name], name).toBe(mod.g[name]);
    }
  });
});

describe('prototype extensions', () => {
  it('Number.prototype.between is exclusive on the lower bound and inclusive on the upper one', () => {
    expect(num(5).between(1, 10)).toBe(true);
    expect(num(1).between(1, 10)).toBe(false);
    expect(num(10).between(1, 10)).toBe(true);
    expect(num(11).between(1, 10)).toBe(false);
  });

  it('Number.prototype.between accepts reversed bounds', () => {
    expect(num(5).between(10, 1)).toBe(true);
    expect(num(10).between(10, 1)).toBe(true);
  });

  it('the prototype extensions are not enumerable, so they never show up in for...in loops', () => {
    expect(Object.keys(Number.prototype)).not.toContain('between');
    expect(Object.keys(String.prototype)).not.toContain('capitalize');
  });

  it('String.prototype.capitalize upper-cases the first character only', () => {
    expect(str('hello world').capitalize()).toBe('Hello world');
    expect(str('').capitalize()).toBe('');
    expect(str('éa').capitalize()).toBe('Éa');
  });
});

describe('rooms table', () => {
  it('lists every room with the expected shape', () => {
    expect(g.rooms).toHaveLength(244);
    for (const room of g.rooms) {
      expect(typeof room.roomID).toBe('number');
      expect(typeof room.name).toBe('string');
      expect(typeof room.image).toBe('string');
      expect(typeof room.houseID).toBe('number');
      expect(room.btn).toMatch(/^(roomBtn_.+\.png|bg\.jpg)$/);
    }
  });

  it('has unique roomIDs sorted in ascending order', () => {
    const ids = g.rooms.map((/** @type {any} */ room) => room.roomID);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toEqual([...ids].sort((a, b) => a - b));
  });

  it('fr() returns the matching room', () => {
    expect(g.fr(10)).toEqual({
      roomID: 10, name: 'My Room', image: '10_mainchar/10_bedroom.png',
      nightImage: '10_mainchar/10_bedroomNight.png', houseID: 16, btn: 'roomBtn_10.png',
    });
  });

  it('fr() falls back on the room stored at index 8 when the id is unknown', () => {
    expect(g.fr(123456)).toBe(g.rooms[8]);
    expect(g.rooms[8].name).toBe('My Wardrobe');
  });

  it('getRooms() returns the matching room, or null when unknown', () => {
    expect(g.getRooms(1)).toBe(g.rooms[1]);
    expect(g.getRooms(123456)).toBeNull();
  });

  it('room 453 (Stall) has no nightImage', () => {
    expect(g.fr(453).nightImage).toBeUndefined();
  });
});

describe('room map', () => {
  beforeEach(() => {
    g.roomMapInit();
  });

  it('roomMapInit() builds a fresh map each call', () => {
    const first = g.roomMap;
    g.roomMapInit();
    expect(g.roomMap).not.toBe(first);
    expect(g.roomMap.length).toBe(first.length);
    expect(g.roomMap.length).toBeGreaterThan(40);
  });

  it('getRoomMap() returns the entry, or null when unknown', () => {
    expect(g.getRoomMap(16)).toMatchObject({ roomID: 16, display: 'My House', access: true, darkAccess: true, map: 1 });
    expect(g.getRoomMap(999999)).toBeNull();
  });

  it('hasAccess() reads the flags, and defaults to no access for unknown rooms', () => {
    expect(g.hasAccess(16)).toEqual({ access: true, darkAccess: true });
    expect(g.hasAccess(100)).toEqual({ access: false, darkAccess: false });
    expect(g.hasAccess(41)).toEqual({ access: true, darkAccess: false });
    expect(g.hasAccess(999999)).toEqual({ access: false, darkAccess: false });
  });

  it('roomMapAccess() updates both flags of every matching entry', () => {
    g.roomMapAccess(100, true, true);
    expect(g.hasAccess(100)).toEqual({ access: true, darkAccess: true });
    g.roomMapAccess(100, false, true);
    expect(g.hasAccess(100)).toEqual({ access: false, darkAccess: true });
  });

  it('roomMapAccess() ignores unknown rooms', () => {
    const before = JSON.stringify(g.roomMap);
    g.roomMapAccess(999999, true, true);
    expect(JSON.stringify(g.roomMap)).toBe(before);
  });

  it('roomMapAccessAll() unlocks everything', () => {
    g.roomMapAccessAll();
    expect(g.roomMap.every((/** @type {any} */ entry) => entry.access && entry.darkAccess)).toBe(true);
  });

  it('roomMapAccessAll() and getRoomMap() no longer leak their loop counter as an implicit global', () => {
    delete globalScope.i;
    g.roomMapAccessAll();
    g.getRoomMap(16);
    expect(globalScope.i).toBeUndefined();
  });
});

describe('save / load / initGame', () => {
  it('dtstring() zero-pads each field and uses a 1-based month', () => {
    expect(g.dtstring()).toBe('2012|01|01|00|00|00');
    g.dt = new Date(2013, 11, 25, 7, 5, 9);
    expect(g.dtstring()).toBe('2013|12|25|07|05|09');
  });

  it('initGame() sets the start room and the clock to 07:05, then inits variables and map', () => {
    g.initGame();
    expect(g.roomID).toBe(7);
    expect(stubs.char.addMinutes).toHaveBeenCalledWith(g.startDate, 425);
    expect(g.dt.getHours()).toBe(7);
    expect(g.dt.getMinutes()).toBe(5);
    expect(stubs.gv.init).toHaveBeenCalledTimes(1);
    expect(g.roomMap.length).toBeGreaterThan(0);
  });

  it('save() keeps only the rooms that are reachable (day or night)', () => {
    g.roomMapInit();
    g.map = { a: { b: 1 } };
    g.popArray = ['one'];
    const saved = g.save();
    expect(saved.roomID).toBe(1);
    expect(saved.dt).toBe(g.dt);
    expect(saved.popArray).toEqual(['one']);
    expect(saved.roomMap.find((/** @type {any} */ entry) => entry.roomID === 100)).toBeUndefined();
    expect(saved.roomMap.find((/** @type {any} */ entry) => entry.roomID === 41)).toEqual({ roomID: 41, access: true, darkAccess: false });
  });

  it('save() deep-copies the map and copies the popArray', () => {
    g.map = { a: { b: 1 } };
    g.popArray = ['one'];
    const saved = g.save();
    expect(saved.map).toEqual(g.map);
    expect(saved.map).not.toBe(g.map);
    expect(saved.map.a).not.toBe(g.map.a);
    expect(saved.popArray).not.toBe(g.popArray);
  });

  it('save() with a null map still returns an (empty) object', () => {
    g.map = null;
    expect(g.save().map).toEqual({});
  });

  it('load() parses the pipe-separated date format written by dtstring() (1-based month)', () => {
    g.load({ roomID: 12, dt: '2012|03|04|05|06|07', roomMap: [] });
    expect(g.roomID).toBe(12);
    expect(g.dt.getTime()).toBe(new Date(2012, 2, 4, 5, 6, 7, 0).getTime());
    expect(g.prevview).toBeNull();
  });

  it('FIXED: dtstring() and load() round-trip without drifting by a month', () => {
    g.dt = new Date(2012, 0, 15, 10, 30, 0);
    const written = g.dtstring();
    g.load({ roomID: 1, dt: written, roomMap: [] });
    expect(g.dt.getTime()).toBe(new Date(2012, 0, 15, 10, 30, 0).getTime());
  });

  it('load() parses a plain date string', () => {
    g.load({ roomID: 1, dt: '2012-06-15T10:00:00', roomMap: [] });
    expect(g.dt.getTime()).toBe(new Date('2012-06-15T10:00:00').getTime());
  });

  it('FIXED: load() accepts the Date instance that save() produces', () => {
    const when = new Date(2013, 5, 6, 7, 8, 9);
    g.load({ roomID: 1, dt: when, roomMap: [] });
    expect(g.dt.getTime()).toBe(when.getTime());
    expect(g.dt).not.toBe(when);
  });

  it('load() accepts a timestamp', () => {
    g.load({ roomID: 1, dt: 1_000_000, roomMap: [] });
    expect(g.dt.getTime()).toBe(1_000_000);
  });

  it('save() then load() restores the clock and the room', () => {
    g.roomID = 40;
    g.dt = new Date(2012, 4, 5, 6, 7, 8);
    const saved = JSON.parse(JSON.stringify(g.save()));
    g.load(saved);
    expect(g.roomID).toBe(40);
    expect(g.dt.getTime()).toBe(new Date(2012, 4, 5, 6, 7, 8).getTime());
  });

  it('load() restores map and popArray copies when provided, and resets popArray otherwise', () => {
    const map = { x: { y: 2 } };
    const popArray = ['a', 'b'];
    g.load({ roomID: 1, dt: '2012-01-01', roomMap: [], map, popArray });
    expect(g.map).toEqual(map);
    expect(g.map).not.toBe(map);
    expect(g.popArray).toEqual(popArray);
    expect(g.popArray).not.toBe(popArray);

    g.load({ roomID: 1, dt: '2012-01-01', roomMap: [] });
    expect(g.popArray).toEqual([]);
    expect(g.map).toEqual(map);
  });

  it('load() only ever switches access flags ON from the saved rooms', () => {
    g.load({
      roomID: 1,
      dt: '2012-01-01',
      roomMap: [
        { roomID: 100, access: true, darkAccess: false },
        { roomID: 150, access: false, darkAccess: true },
        { roomID: 16, access: false, darkAccess: false },
        { roomID: 999999, access: true, darkAccess: true },
      ],
    });
    expect(g.hasAccess(100)).toEqual({ access: true, darkAccess: false });
    expect(g.hasAccess(150)).toEqual({ access: false, darkAccess: true });
    expect(g.hasAccess(16)).toEqual({ access: true, darkAccess: true });
  });

  it('load() calls initGame() first (stubs.gv.init and a fresh room map)', () => {
    g.load({ roomID: 5, dt: '2012-01-01', roomMap: [] });
    expect(stubs.gv.init).toHaveBeenCalledTimes(1);
  });
});

describe('time helpers', () => {
  it('gethourdecimal() returns hours plus fractional minutes', () => {
    g.dt = new Date(2012, 0, 1, 13, 30);
    expect(g.gethourdecimal()).toBe(13.5);
  });

  it('dow() returns the English weekday name', () => {
    expect(g.dow(new Date(2012, 0, 1))).toBe('Sunday');
    expect(g.dow(new Date(2012, 0, 2))).toBe('Monday');
    expect(g.dow(new Date(2012, 0, 7))).toBe('Saturday');
  });

  it('hourBetween() is inclusive on both bounds and reads g.dt', () => {
    g.dt = new Date(2012, 0, 1, 10, 59);
    expect(g.hourBetween(10, 12)).toBe(true);
    expect(g.hourBetween(9, 10)).toBe(true);
    expect(g.hourBetween(11, 12)).toBe(false);
    expect(g.hourBetween(8, 9)).toBe(false);
  });

  it('isNight() is true before 06:00 and from 20:00', () => {
    const check = (/** @type {number} */ hour) => {
      g.dt = new Date(2012, 0, 1, hour, 0);
      return g.isNight();
    };
    expect(check(5)).toBe(true);
    expect(check(6)).toBe(false);
    expect(check(19)).toBe(false);
    expect(check(20)).toBe(true);
    expect(check(0)).toBe(true);
  });

  it('diffDatesByDays() counts calendar days, ignoring the time and the order', () => {
    const a = new Date(2012, 0, 1, 23, 59);
    const b = new Date(2012, 0, 4, 0, 1);
    expect(g.diffDatesByDays(a, b)).toBe(3);
    expect(g.diffDatesByDays(b, a)).toBe(3);
    expect(g.diffDatesByDays(a, a)).toBe(0);
  });

  it('diffDateByMinutes() is start minus end, floored to whole minutes', () => {
    const early = new Date(2012, 0, 1, 10, 0, 0);
    const late = new Date(2012, 0, 1, 10, 45, 30);
    expect(g.diffDateByMinutes(late, early)).toBe(45);
    expect(g.diffDateByMinutes(early, late)).toBe(-46);
  });

  it('sleep() advances days only when asked, remembers the room and enters room 28', () => {
    g.roomID = 10;
    g.sleep();
    expect(stubs.char.addDays).not.toHaveBeenCalled();
    expect(g.pass).toBe(10);
    expect(stubs.char.room).toHaveBeenCalledWith(28);

    g.sleep(2);
    expect(stubs.char.addDays).toHaveBeenCalledWith(2);
  });
});

describe('gt / room / error', () => {
  it('gt() compares two game variables through gv.get', () => {
    stubs.gv.get.mockImplementation((/** @type {string} */ key) => /** @type {Record<string, number>} */ ({ a: 5, b: 3 })[key]);
    expect(g.gt('a', 'b')).toBe(true);
    expect(g.gt('b', 'a')).toBe(false);
    expect(g.gt('a', 'a')).toBe(false);
  });

  it('room() builds the room function name', () => {
    expect(g.room(12)).toBe('room12');
  });

  it('error() logs the id and the details', () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    g.error('E1', 'boom');
    expect(log).toHaveBeenCalledWith('id: E1 -- boom');
  });
});

describe('random and array helpers', () => {
  it('rand() returns an integer in [lower, upper)', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    expect(g.rand(0, 10)).toBe(5);
    expect(g.rand(5, 10)).toBe(7);
    /** @type {any} */ (Math.random).mockReturnValue(0.999999);
    expect(g.rand(0, 10)).toBe(9);
    /** @type {any} */ (Math.random).mockReturnValue(0);
    expect(g.rand(3, 10)).toBe(3);
  });

  it('randn_bm() returns a value in [0, 1] centered on 0.5', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    const value = g.randn_bm();
    expect(value).toBeGreaterThanOrEqual(0);
    expect(value).toBeLessThanOrEqual(1);
    // u = v = 0.5: sqrt(-2 ln 0.5) * cos(pi) / 10 + 0.5
    expect(value).toBeCloseTo(0.5 - Math.sqrt(-2 * Math.log(0.5)) / 10, 10);
  });

  it('randn_bm() skips zero draws', () => {
    const draws = [0, 0.5, 0, 0.5];
    vi.spyOn(Math, 'random').mockImplementation(() => draws.shift() ?? 0.5);
    expect(() => g.randn_bm()).not.toThrow();
    expect(draws).toEqual([]);
  });

  it('FIXED: randn_bm() resamples an out-of-range value instead of calling an undefined function', () => {
    // u tiny and v ~ 0 gives a number far above 1: it must be drawn again.
    const draws = [1e-300, 1e-9, 0.5, 0.5];
    vi.spyOn(Math, 'random').mockImplementation(() => draws.shift() ?? 0.5);
    const value = g.randn_bm();
    expect(draws).toEqual([]);
    expect(value).toBeGreaterThanOrEqual(0);
    expect(value).toBeLessThanOrEqual(1);
  });

  it('limitRange() clamps a number between both bounds', () => {
    expect(g.limitRange(5, 0, 10)).toBe(5);
    expect(g.limitRange(-5, 0, 10)).toBe(0);
    expect(g.limitRange(15, 0, 10)).toBe(10);
  });

  it('shuffleArray() is a Fisher-Yates shuffle that works in place and returns the same array', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0);
    const array = [1, 2, 3, 4];
    const result = g.shuffleArray(array);
    expect(result).toBe(array);
    expect(array).toEqual([2, 3, 4, 1]);
  });

  it('shuffleArray() keeps every element', () => {
    const array = Array.from({ length: 50 }, (_, index) => index);
    expect([...g.shuffleArray([...array])].sort((a, b) => a - b)).toEqual(array);
  });

  it('FIXED: shuffleArray() has a single definition, and returns null for a missing array', () => {
    expect(g.shuffleArray(null)).toBeNull();
    expect(g.shuffleArray(undefined)).toBeNull();
    expect(g.shuffleArray([])).toEqual([]);
  });

  it('removeItemByValue() removes the first occurrence in place', () => {
    const array = ['a', 'b', 'a', 'c'];
    expect(g.removeItemByValue(array, 'a')).toBe(array);
    expect(array).toEqual(['b', 'a', 'c']);
  });

  it('removeItemByValue() leaves the array untouched when the value is absent', () => {
    expect(g.removeItemByValue([1, 2], 3)).toEqual([1, 2]);
  });
});

describe('text helpers', () => {
  it('cleanText() escapes HTML and both kinds of quotes', () => {
    expect(g.cleanText('<b>"hi" & \'bye\'</b>')).toBe('&lt;b&gt;&quot;hi&quot; &amp; &apos;bye&apos;&lt;/b&gt;');
  });

  it('cleanText() escapes non-breaking spaces and copes with missing or non-text input', () => {
    expect(g.cleanText('a\u00A0b')).toBe('a&nbsp;b');
    expect(g.cleanText(undefined)).toBe('');
    expect(g.cleanText(null)).toBe('');
    expect(g.cleanText(42)).toBe('42');
  });

  it('makeSingular() trims and removes one trailing "s", case-insensitively', () => {
    expect(g.makeSingular('  Cats ')).toBe('Cat');
    expect(g.makeSingular('DOGS')).toBe('DOG');
    expect(g.makeSingular('bus')).toBe('bu');
    expect(g.makeSingular('cat')).toBe('cat');
  });

  it('trunc() shortens long strings to maxLength characters with a ".." suffix', () => {
    expect(g.trunc('abcdef', 4)).toBe('abc..');
    expect(g.trunc('abcd', 4)).toBe('abcd');
    expect(g.trunc('ab', 4)).toBe('ab');
  });

  it('FIXED: newLine() wraps words with a valid <br /> tag and keeps a trailing space', () => {
    expect(g.newLine('aa bb cc', 5)).toBe('aa bb <br />cc ');
    expect(g.newLine('short', 50)).toBe('short ');
    expect(g.newLine('', 5)).toBe(' ');
  });

  it('linebreak() replaces the first space after `limit` characters with <br/>', () => {
    expect(g.linebreak('aaa bbb ccc', 3)).toBe('aaa<br/>bbb<br/>ccc');
    expect(g.linebreak('no break here', 100)).toBe('no break here');
    expect(g.linebreak('', 3)).toBe('');
  });
});

describe('css helpers', () => {
  it('makeCss() scales every value by g.ratio, in height/width/top/left order', () => {
    g.ratio = 2;
    expect(g.makeCss(10, 20, 30, 40)).toBe(' height:20px; width:40px; top:60px; left:80px; ');
  });

  it('cssText() picks the font size by key and scales it by g.ratio', () => {
    g.ratio = 0.5;
    expect(g.cssText()).toBe(' font-size: 12px; ');
    expect(g.cssText('s')).toBe(' font-size: 8px; ');
    expect(g.cssText('l')).toBe(' font-size: 32px; ');
    expect(g.cssText('super')).toBe(' font-size: 64px; ');
    expect(g.cssText('unknown')).toBe(' font-size: 12px; ');
    expect(g.cssText('constructor')).toBe(' font-size: 12px; ');
  });
});

describe('window ratio and alignment', () => {
  /** @type {any} */
  let container;
  /** @type {any} */
  let roomFull;
  /** @type {any} */
  let roomLeft;
  /** @type {any} */
  let charBg;
  /** @type {{ width: number, height: number }} */
  let size;

  beforeEach(() => {
    size = { width: 1920, height: 1080 };
    container = makeFakeElement();
    roomFull = makeFakeElement();
    roomLeft = makeFakeElement();
    charBg = makeFakeElement();
    /** @type {Record<string, any>} */
    const byKey = { '.char-container': container, '.room-full': roomFull, '.room-left': roomLeft, '#char-bg': charBg };
    stubs.$.mockImplementation((/** @type {any} */ selector) => {
      if (selector === globalScope.window) {
        return { width: () => size.width, height: () => size.height };
      }
      return byKey[selector];
    });
  });

  it('setRatio() fits a 16:9 window exactly', () => {
    g.setRatio();
    expect(g.ratio).toBe(1);
    expect(container.css).toHaveBeenCalledWith({ width: 300, height: 620 });
    expect(charBg.css).toHaveBeenCalledWith({ width: 300, height: 620 });
  });

  it('setRatio() is driven by the width on narrow windows', () => {
    size = { width: 960, height: 1000 };
    g.setRatio();
    expect(g.ratio).toBe(0.5);
    expect(container.css).toHaveBeenCalledWith({ width: 150, height: 310 });
  });

  it('setRatio() is driven by the height on wide windows', () => {
    size = { width: 3840, height: 540 };
    g.setRatio();
    expect(g.ratio).toBe(0.5);
  });

  it('applyAlignment() leaves the layout alone by default ("left")', () => {
    g.ratio = 1;
    size = { width: 3000, height: 1080 };
    g.applyAlignment();
    expect(g.offsetX).toBe(0);
    expect(roomFull.css).toHaveBeenCalledWith({ transform: '', width: '' });
    expect(roomLeft.css).toHaveBeenCalledWith('left', '');
  });

  it('applyAlignment() shifts the game right by the menu width when there is room ("right")', () => {
    g.ratio = 1;
    size = { width: 3000, height: 1080 };
    stubs.gv.i.mockReturnValue(0);
    stubs.gv.get.mockReturnValue('right');
    g.applyAlignment();
    expect(g.offsetX).toBe(300);
    expect(roomFull.css).toHaveBeenCalledWith({ transform: 'translateX(300px)', width: '1920px' });
    expect(roomLeft.css).toHaveBeenCalledWith('left', '-300px');
  });

  it('applyAlignment() shifts by the spare room only when it is smaller than the menu ("right")', () => {
    g.ratio = 1;
    size = { width: 2000, height: 1080 };
    stubs.gv.i.mockReturnValue(0);
    stubs.gv.get.mockReturnValue('right');
    g.applyAlignment();
    expect(g.offsetX).toBe(80);
  });

  it('applyAlignment() does not shift when the window has no spare width ("right")', () => {
    g.ratio = 1;
    size = { width: 1920, height: 1080 };
    stubs.gv.i.mockReturnValue(0);
    stubs.gv.get.mockReturnValue('right');
    g.applyAlignment();
    expect(g.offsetX).toBe(0);
  });
});

describe('dice roll tables', () => {
  it('getDiceRollPercentage() saturates at 100 below -12 and at 0 above 11', () => {
    expect(g.getDiceRollPercentage(0, 13)).toBe(100);
    expect(g.getDiceRollPercentage(12, 0)).toBe(0);
  });

  it('getDiceRollPercentage() follows the difficulty table', () => {
    const expected = {
      '-12': 99, '-9': 99, '-8': 98, '-5': 90, '-1': 60, 0: 50, 1: 39, 3: 22, 5: 9, 7: 3, 8: 1, 11: 1,
    };
    for (const [diff, percent] of Object.entries(expected)) {
      expect(g.getDiceRollPercentage(Number(diff), 0), `diff ${diff}`).toBe(percent);
    }
  });

  it('getDiceRollPercentage() depends on the difference only', () => {
    expect(g.getDiceRollPercentage(20, 20)).toBe(50);
    expect(g.getDiceRollPercentage(25, 22)).toBe(g.getDiceRollPercentage(3, 0));
  });

  it('KNOWN BUG: non-integer differences inside the range fall through the switch and return undefined', () => {
    expect(g.getDiceRollPercentage(0.5, 0)).toBeUndefined();
  });

  it('getSingleRoll() saturates at 100 below 6 and at 0 above 29', () => {
    expect(g.getSingleRoll(5)).toBe(100);
    expect(g.getSingleRoll(30)).toBe(0);
  });

  it('getSingleRoll() follows the same table shifted by 18', () => {
    for (let diff = -12; diff <= 11; diff++) {
      expect(g.getSingleRoll(diff + 18), `roll ${diff + 18}`).toBe(g.getDiceRollPercentage(diff, 0));
    }
  });

  it('KNOWN BUG: non-integer rolls inside the range return undefined', () => {
    expect(g.getSingleRoll(10.5)).toBeUndefined();
  });
});

describe('getGrade()', () => {
  it.each([
    [100, 'A+'], [97, 'A+'], [96, 'A'], [94, 'A'], [93, 'A-'], [90, 'A-'],
    [89, 'B+'], [87, 'B+'], [86, 'B'], [84, 'B'], [83, 'B-'], [80, 'B-'],
    [79, 'C+'], [77, 'C+'], [76, 'C'], [74, 'C'], [73, 'C-'], [70, 'C-'],
    [69, 'D+'], [67, 'D+'], [66, 'D'], [64, 'D'], [63, 'D-'], [60, 'D-'],
    [59, 'F'], [0, 'F'], [-10, 'F'],
  ])('maps %i%% to %s', (percentage, grade) => {
    expect(g.getGrade(percentage)).toBe(grade);
  });
});

describe('notifications', () => {
  /** @type {any} */
  let alert;
  /** @type {any} */
  let alertBottom;

  beforeEach(() => {
    vi.useFakeTimers();
    alert = makeFakeElement();
    alertBottom = makeFakeElement();
    stubs.$.mockImplementation((/** @type {any} */ selector) => {
      if (selector === '#char_alert') return alert;
      if (selector === '#char_alert_bottom') return alertBottom;
      if (selector === '#room_left_walk_sub') return makeFakeElement({ visible: false });
      return makeFakeElement({ length: 0 });
    });
  });

  describe('popupNoticeHistory()', () => {
    it('prepends the newest notice', () => {
      g.popupNoticeHistory('first');
      g.popupNoticeHistory('second');
      expect(g.popArray).toEqual(['second', 'first']);
    });

    it('keeps at most 20 notices, dropping the oldest', () => {
      for (let n = 0; n < 25; n++) g.popupNoticeHistory('n' + n);
      expect(g.popArray).toHaveLength(20);
      expect(g.popArray[0]).toBe('n24');
      expect(g.popArray.at(-1)).toBe('n5');
    });

    it('refreshes the walk panel only when it is visible', () => {
      g.popupNoticeHistory('x');
      expect(stubs.char.makeWalk).not.toHaveBeenCalled();
      stubs.$.mockImplementation(() => makeFakeElement({ visible: true }));
      g.popupNoticeHistory('y');
      expect(stubs.char.makeWalk).toHaveBeenCalledTimes(1);
    });
  });

  describe('renderNoticeQueue()', () => {
    const config = { selector: '#char_alert', fadeIn: 200, fadeOut: 300 };

    it('fades the element out when the queue is empty', () => {
      g.renderNoticeQueue(config);
      expect(alert.stop).toHaveBeenCalledWith(true, true);
      expect(alert.fadeOut).toHaveBeenCalledWith(300);
      expect(alert.html).not.toHaveBeenCalled();
    });

    it('joins the queued notices with <hr /> and fades in a hidden element', () => {
      g.noticeQueues['#char_alert'] = [{ id: 1, notice: 'a' }, { id: 2, notice: 'b' }];
      g.renderNoticeQueue(config);
      expect(alert.html).toHaveBeenCalledWith('a<hr />b');
      expect(alert.fadeIn).toHaveBeenCalledWith(200);
      expect(alert.show).not.toHaveBeenCalled();
    });

    it('shows a visible element immediately instead of fading in', () => {
      alert.is.mockReturnValue(true);
      g.noticeQueues['#char_alert'] = [{ id: 1, notice: 'a' }];
      g.renderNoticeQueue(config);
      expect(alert.show).toHaveBeenCalled();
      expect(alert.fadeIn).not.toHaveBeenCalled();
    });
  });

  describe('showNotice()', () => {
    const config = { selector: '#char_alert', notice: 'hello', fadeIn: 200, fadeOut: 2200, delay: 0 };

    it('queues the notice with an incrementing id, renders it and records it in the history', () => {
      g.showNotice(config);
      expect(g.noticeCounter).toBe(1);
      expect(g.noticeQueues['#char_alert']).toEqual([{ id: 1, notice: 'hello' }]);
      expect(alert.html).toHaveBeenCalledWith('hello');
      expect(g.popArray).toEqual(['hello']);
    });

    it('keeps at most 3 queued notices, dropping the oldest', () => {
      for (const text of ['a', 'b', 'c', 'd']) g.showNotice({ ...config, notice: text });
      expect(g.noticeQueues['#char_alert'].map((/** @type {any} */ entry) => entry.notice)).toEqual(['b', 'c', 'd']);
      expect(alert.html).toHaveBeenLastCalledWith('b<hr />c<hr />d');
    });

    it('removes the notice after fadeOut when delay is 0', () => {
      g.showNotice(config);
      vi.advanceTimersByTime(2199);
      expect(g.noticeQueues['#char_alert']).toHaveLength(1);
      vi.advanceTimersByTime(1);
      expect(g.noticeQueues['#char_alert']).toHaveLength(0);
      expect(alert.fadeOut).toHaveBeenCalledWith(2200);
    });

    it('removes the notice after `delay` when it is positive', () => {
      g.showNotice({ ...config, delay: 500 });
      vi.advanceTimersByTime(500);
      expect(g.noticeQueues['#char_alert']).toHaveLength(0);
    });

    it('keeps each selector in its own queue', () => {
      g.showNotice(config);
      g.showNotice({ ...config, selector: '#char_alert_bottom', notice: 'bottom' });
      expect(g.noticeQueues['#char_alert']).toHaveLength(1);
      expect(g.noticeQueues['#char_alert_bottom']).toHaveLength(1);
    });
  });

  describe('popUpNotice() / popUpNoticeBottom()', () => {
    it('popUpNotice() targets #char_alert with the long fade', () => {
      const spy = vi.spyOn(g, 'showNotice').mockImplementation(() => {});
      g.popUpNotice('hi');
      expect(spy).toHaveBeenCalledWith({ selector: '#char_alert', notice: 'hi', fadeIn: 200, fadeOut: 2200, delay: 0 });
    });

    it('popUpNoticeBottom() targets the bottom alert by default', () => {
      const spy = vi.spyOn(g, 'showNotice').mockImplementation(() => {});
      g.popUpNoticeBottom('hi');
      expect(spy).toHaveBeenCalledWith({ selector: '#char_alert_bottom', notice: 'hi', fadeIn: 200, fadeOut: 700, delay: 1200 });
    });

    it('popUpNoticeBottom() falls back on #char_alert when room 1003 is on screen', () => {
      stubs.$.mockImplementation(() => makeFakeElement({ length: 1 }));
      const spy = vi.spyOn(g, 'showNotice').mockImplementation(() => {});
      g.popUpNoticeBottom('hi');
      expect(/** @type {any} */ (spy.mock.calls[0])[0].selector).toBe('#char_alert');
    });
  });

  describe('checkPop()', () => {
    /** @type {any} */
    let popUp;
    /** @type {any} */
    let popUpBottom;

    beforeEach(() => {
      popUp = vi.spyOn(g, 'popUpNotice').mockImplementation(() => {});
      popUpBottom = vi.spyOn(g, 'popUpNoticeBottom').mockImplementation(() => {});
    });

    it('money: announces spending and income, and stays silent for 0', () => {
      g.checkPop('money', -5);
      expect(popUp).toHaveBeenLastCalledWith('You spent<br />$5');
      g.checkPop('money', 12);
      expect(popUp).toHaveBeenLastCalledWith('You received<br />$12');
      popUp.mockClear();
      g.checkPop('money', 0);
      expect(popUp).not.toHaveBeenCalled();
    });

    it('jobConstructionPay: announces a raise only below 40', () => {
      g.checkPop('jobConstructionPay', 25);
      expect(popUp).toHaveBeenCalledWith('You got a<br />$25 raise');
      popUp.mockClear();
      g.checkPop('jobConstructionPay', 40);
      expect(popUp).not.toHaveBeenCalled();
    });

    it('hormone: announces only positive changes but always redraws the graph', () => {
      g.checkPop('hormone', 1);
      expect(popUp).toHaveBeenCalledWith('You feel more feminine');
      popUp.mockClear();
      g.checkPop('hormone', -1);
      expect(popUp).not.toHaveBeenCalled();
      expect(stubs.sstat.makeGraph).toHaveBeenCalledTimes(2);
    });

    it('cheerleader: only redraws the graph', () => {
      g.checkPop('cheerleader', 1);
      expect(popUp).not.toHaveBeenCalled();
      expect(stubs.sstat.makeGraph).toHaveBeenCalledTimes(1);
    });

    it('energy: gains go on top, losses at the bottom, and the display is refreshed', () => {
      g.checkPop('energy', 3);
      expect(popUp).toHaveBeenCalledWith('You gained 3 energy');
      g.checkPop('energy', -4);
      expect(popUpBottom).toHaveBeenCalledWith('You lost 4 energy');
      g.checkPop('energy', 0);
      expect(popUp).toHaveBeenCalledTimes(1);
      expect(popUpBottom).toHaveBeenCalledTimes(1);
      expect(stubs.cl.energydisplay).toHaveBeenCalledTimes(3);
    });

    it('arousal: only refreshes the cock display', () => {
      g.checkPop('arousal', 50);
      expect(stubs.cl.cockDisplay).toHaveBeenCalledTimes(1);
      expect(popUp).not.toHaveBeenCalled();
    });

    it('FIXED: fitness builds a well-formed message', () => {
      g.checkPop('fitness', 5);
      expect(popUp).toHaveBeenLastCalledWith('Your fitness increased by 5');
      g.checkPop('fitness', -5);
      expect(popUp).toHaveBeenLastCalledWith('Your fitness decreased by 5');
      expect(stubs.sstat.makeGraph).toHaveBeenCalledTimes(2);
    });

    it('fitnessLevel: always announces the level up', () => {
      g.checkPop('fitnessLevel', 1);
      expect(popUp).toHaveBeenCalledWith('Your fitness level has INCREASED!!');
      expect(stubs.sstat.makeGraph).toHaveBeenCalledTimes(1);
    });

    it('leg and body: pick "stronger" or "weaker" from the sign', () => {
      g.checkPop('leg', 1);
      expect(popUp).toHaveBeenLastCalledWith('Your legs are stronger');
      g.checkPop('leg', -1);
      expect(popUp).toHaveBeenLastCalledWith('Your legs are weaker');
      g.checkPop('body', 1);
      expect(popUp).toHaveBeenLastCalledWith('Your arms are stronger');
      g.checkPop('body', -1);
      expect(popUp).toHaveBeenLastCalledWith('Your arms are weaker');
      expect(stubs.sstat.makeGraph).toHaveBeenCalledTimes(4);
    });

    it('fame: distinguishes a big gain (above 20) from a small one', () => {
      g.checkPop('fame', 21);
      expect(popUp).toHaveBeenLastCalledWith('You became a lot more famous in this town. ');
      g.checkPop('fame', 20);
      expect(popUp).toHaveBeenLastCalledWith('You gained a little notoriety');
    });

    it('ignores unknown names', () => {
      g.checkPop('nothing', 1);
      expect(popUp).not.toHaveBeenCalled();
      expect(popUpBottom).not.toHaveBeenCalled();
    });
  });
});
