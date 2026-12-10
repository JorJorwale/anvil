/* Fanuc (31i-B style) program interpreter for the NHP 5000 simulator.
 *
 * Reads programs the way the control does and turns them into a list of machine moves.
 * Covers what this shop's horizontal programs use: G0 G1 G2 G3 G4 G10 G17-19 G20 G21 G28 G30 G40-42 G43 G49 G52 G53
 * G54-G59 G54.1 G65 G73 G76 G80-G86 G89 G90 G91 G92 G94 G98 G99, M0 M1 M2 M3 M4 M5 M6 M7 M8 M9 M19 M29 M30 M60 M98 M99,
 * sub-programs, and custom macro B (#variables, expressions, IF / GOTO / WHILE, work-offset variables #5221.. #7001..).
 *
 * Machine facts come from the `machine` object (machine.json); nothing about the NHP 5000 is hard-coded here except
 * what its own tool-change (O9001) and pallet-change (O9021) macros do, copied from the control's memory backup.
 *
 * Works in the browser (window.Fanuc) and in node (module.exports).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Fanuc = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const IN = 25.4;
  const LETTER_TO_LOCAL = { A: 1, B: 2, C: 3, I: 4, J: 5, K: 6, D: 7, E: 8, F: 9, H: 11, M: 13, Q: 17, R: 18, S: 19, T: 20, U: 21, V: 22, W: 23, X: 24, Y: 25, Z: 26 };
  const FUNCS = ['SIN', 'COS', 'TAN', 'ATAN', 'ASIN', 'ACOS', 'SQRT', 'ABS', 'ROUND', 'FIX', 'FUP', 'LN', 'EXP', 'BIN', 'BCD'];
  const BINOPS = ['EQ', 'NE', 'GT', 'GE', 'LT', 'LE', 'AND', 'OR', 'XOR', 'MOD'];
  const rad = d => d * Math.PI / 180, deg = r => r * 180 / Math.PI;

  // ------------------------------------------------------------------ parsing
  function stripComments(line) {
    let out = '', com = [], depth = 0, cur = '';
    for (const ch of line) {
      if (ch === '(') { depth++; if (depth === 1) { cur = ''; continue; } }
      if (ch === ')' && depth > 0) { depth--; if (depth === 0) { com.push(cur.trim()); continue; } }
      if (depth > 0) cur += ch; else out += ch;
    }
    const semi = out.indexOf(';');
    if (semi >= 0) out = out.slice(0, semi);
    return { code: out.toUpperCase().replace(/\s+/g, ''), comments: com };
  }

  /** Split loaded files into programs.  A file may hold several O-numbers (a memory dump). */
  function splitPrograms(files) {
    const progs = [];
    files.forEach((f, fi) => {
      const lines = f.text.replace(/\r\n?/g, '\n').split('\n');
      let cur = null;
      lines.forEach((raw, li) => {
        const { code, comments } = stripComments(raw);
        const m = /^[O:](\d+)/.exec(code);
        if (m && (!cur || cur.hasCode)) {
          cur = { o: parseInt(m[1], 10), file: fi, fileName: f.name, title: comments[0] || '', first: li, lines: [], hasCode: false };
          progs.push(cur);
        } else if (m && cur && !cur.hasCode) { cur.o = parseInt(m[1], 10); cur.title = comments[0] || cur.title; }
        if (!cur) { cur = { o: null, file: fi, fileName: f.name, title: '', first: li, lines: [], hasCode: false }; progs.push(cur); }
        const rest = m ? code.slice(m[0].length) : code;
        if (rest && rest !== '%') cur.hasCode = true;
        cur.lines.push({ li, raw, code: rest === '%' ? '' : rest, comments });
      });
    });
    for (const p of progs) {
      if (p.o === null) { const m = /(?:^|[^\d])O?(\d{1,8})\.[A-Z]+$/i.exec(p.fileName); p.o = m ? parseInt(m[1], 10) : null; }
      p.nIndex = null;
    }
    return progs.filter(p => p.hasCode || p.o !== null);
  }

  // ------------------------------------------------------------------ expressions (custom macro B)
  class Expr {
    constructor(src, vars) { this.s = src; this.i = 0; this.vars = vars; }
    peek() { return this.s[this.i]; }
    err(msg) { const e = new Error(msg + ' in "' + this.s + '"'); e.macro = true; throw e; }
    word(list) { for (const w of list) if (this.s.startsWith(w, this.i)) { this.i += w.length; return w; } return null; }
    // comparison / logic lowest, then + -, then * / MOD, then unary, then primary
    parse() { const v = this.logic(); return v; }
    logic() {
      let a = this.sum();
      for (;;) {
        const op = this.word(['EQ', 'NE', 'GT', 'GE', 'LT', 'LE', 'AND', 'XOR', 'OR']);
        if (!op) return a;
        const b = this.sum(), x = a === null ? 0 : a, y = b === null ? 0 : b;
        switch (op) {
          case 'EQ': a = (a === null || b === null) ? (a === b ? 1 : 0) : (Math.abs(x - y) < 1e-9 ? 1 : 0); break;
          case 'NE': a = (a === null || b === null) ? (a === b ? 0 : 1) : (Math.abs(x - y) < 1e-9 ? 0 : 1); break;
          case 'GT': a = x > y ? 1 : 0; break; case 'GE': a = x >= y ? 1 : 0; break;
          case 'LT': a = x < y ? 1 : 0; break; case 'LE': a = x <= y ? 1 : 0; break;
          case 'AND': a = (x && y) ? 1 : 0; break; case 'OR': a = (x || y) ? 1 : 0; break; case 'XOR': a = ((!!x) !== (!!y)) ? 1 : 0; break;
        }
      }
    }
    sum() {
      let a = this.term();
      for (;;) {
        const c = this.peek();
        if (c === '+') { this.i++; a = (a || 0) + (this.term() || 0); }
        else if (c === '-') { this.i++; a = (a || 0) - (this.term() || 0); }
        else return a;
      }
    }
    term() {
      let a = this.unary();
      for (;;) {
        const c = this.peek();
        if (c === '*') { this.i++; a = (a || 0) * (this.unary() || 0); }
        else if (c === '/') { this.i++; const b = this.unary() || 0; if (b === 0) this.err('divide by zero'); a = (a || 0) / b; }
        else if (this.s.startsWith('MOD', this.i)) { this.i += 3; const b = this.unary() || 0; a = b === 0 ? 0 : (a || 0) % b; }
        else return a;
      }
    }
    unary() {
      const c = this.peek();
      if (c === '-') { this.i++; const v = this.unary(); return v === null ? null : -v; }
      if (c === '+') { this.i++; return this.unary(); }
      return this.primary();
    }
    primary() {
      const c = this.peek();
      if (c === '[') { this.i++; const v = this.logic(); if (this.peek() !== ']') this.err('missing ]'); this.i++; return v; }
      if (c === '#') {
        this.i++;
        const n = this.peek() === '[' || this.peek() === '#' ? this.primary() : this.number(true);
        return this.vars.get(Math.round(n));
      }
      const f = this.word(FUNCS);
      if (f) {
        if (this.peek() !== '[') this.err(f + ' needs [');
        const a = this.primary() || 0;
        switch (f) {
          case 'SIN': return Math.sin(rad(a)); case 'COS': return Math.cos(rad(a)); case 'TAN': return Math.tan(rad(a));
          case 'ASIN': return deg(Math.asin(a)); case 'ACOS': return deg(Math.acos(a));
          case 'ATAN': {
            if (this.peek() === '/') { this.i++; const b = this.primary() || 0; let r = deg(Math.atan2(a, b)); if (r < 0) r += 360; return r; }
            return deg(Math.atan(a));
          }
          case 'SQRT': return Math.sqrt(a); case 'ABS': return Math.abs(a);
          case 'ROUND': return Math.sign(a) * Math.round(Math.abs(a)); case 'FIX': return Math.trunc(a);
          case 'FUP': return a >= 0 ? Math.ceil(a) : Math.floor(a);
          case 'LN': return Math.log(a); case 'EXP': return Math.exp(a);
          default: return a;
        }
      }
      return this.number(false);
    }
    number(intOnly) {
      const m = (intOnly ? /^\d+/ : /^(\d+\.?\d*|\.\d+)/).exec(this.s.slice(this.i));
      if (!m) this.err('number expected at ' + this.i);
      this.i += m[0].length;
      return parseFloat(m[0]);
    }
  }

  // ------------------------------------------------------------------ variables
  class Vars {
    constructor(sim) { this.sim = sim; this.common = new Map(); this.locals = [new Map()]; }
    push(map) { this.locals.push(map || new Map()); }
    pop() { if (this.locals.length > 1) this.locals.pop(); }
    get(n) {
      const s = this.sim;
      if (n === 0) return null;
      if (n >= 1 && n <= 33) { const v = this.locals[this.locals.length - 1].get(n); return v === undefined ? null : v; }
      if ((n >= 100 && n <= 199) || (n >= 500 && n <= 999)) { const v = this.common.get(n); return v === undefined ? null : v; }
      const wo = this.woRef(n);
      if (wo) return wo.axis === 3 ? s.wo[wo.idx][3] : s.wo[wo.idx][wo.axis] / s.unit;
      if (n >= 2001 && n <= 2200) return (s.H[n - 2000] || 0) / s.unit;
      if (n >= 10001 && n <= 10999) return 0;                                  // H wear
      if (n >= 11001 && n <= 11999) return (s.H[n - 11000] || 0) / s.unit;    // H geometry
      if (n >= 12001 && n <= 12999) return 0;                                  // D wear
      if (n >= 13001 && n <= 13999) return (s.D[n - 13000] || 0) / s.unit;    // D geometry
      if (n >= 5021 && n <= 5024) return n === 5024 ? s.mb(s.pos[3]) : s.pos[n - 5021] / s.unit;
      if ((n >= 5041 && n <= 5044) || (n >= 5001 && n <= 5004)) { const a = (n - 1) % 20; const w = s.workPos(); return w[a]; }
      switch (n) {
        case 4001: return s.motion; case 4003: return s.abs ? 90 : 91; case 4006: return s.unit === IN ? 20 : 21;
        case 4007: return s.comp; case 4008: return s.tlo ? 43 : 49; case 4009: return s.cycle || 80; case 4010: return s.retR ? 99 : 98;
        case 4014: return s.woIdx <= 6 ? 53 + s.woIdx : 54.1; case 4130: return s.woIdx > 6 ? s.woIdx - 6 : 0;
        case 4107: return s.dNum; case 4109: return s.feed / s.unit; case 4111: return s.hNum; case 4119: return s.rpm; case 4120: return s.tSel;
        case 3901: case 3902: return 0;
      }
      if (n >= 1000 && n <= 1135) return 0;          // interface signals: all off
      if (n >= 3000 && n <= 3999) return 0;
      const v = this.common.get(n); return v === undefined ? null : v;
    }
    woRef(n) {
      if (n >= 5201 && n <= 5328 && (n - 5201) % 20 < 4) return { idx: Math.floor((n - 5201) / 20), axis: (n - 5201) % 20 };
      if (n >= 7001 && n <= 7944 && (n - 7001) % 20 < 4) return { idx: 7 + Math.floor((n - 7001) / 20), axis: (n - 7001) % 20 };
      if (n >= 14001 && n <= 19984 && (n - 14001) % 20 < 4) return { idx: 7 + Math.floor((n - 14001) / 20), axis: (n - 14001) % 20 };
      return null;
    }
    set(n, v) {
      const s = this.sim;
      if (n >= 1 && n <= 33) { this.locals[this.locals.length - 1].set(n, v); return; }
      const wo = this.woRef(n);
      if (wo) { s.ensureWo(wo.idx); s.wo[wo.idx][wo.axis] = wo.axis === 3 ? (v || 0) : (v || 0) * s.unit; s.offsetsTouched.add(wo.idx); return; }
      if (n >= 2001 && n <= 2200) { s.H[n - 2000] = (v || 0) * s.unit; return; }
      if (n >= 11001 && n <= 11999) { s.H[n - 11000] = (v || 0) * s.unit; return; }
      if (n >= 13001 && n <= 13999) { s.D[n - 13000] = (v || 0) * s.unit; return; }
      if (n === 3000) { s.msg('alarm', 'MC' + (3000 + (v || 0)), 'Macro alarm #3000=' + v); s.halt = true; return; }
      if (n === 3006) { s.event({ k: 'STOP', text: 'Macro message stop #3006=' + v }); return; }
      this.common.set(n, v);
    }
  }

  // ------------------------------------------------------------------ the control
  class Control {
    /**
     * machine: machine.json (axes limits, home, toolChange, ...)
     * opts: { inch: true|false (power-on unit), optionalStop: false, blockSkip: true,
     *         tools: { [T]: { length (mm), dia (mm) } }, workOffsets: { 'G54': [x,y,z,b] in mm }, ... }
     */
    constructor(machine, opts) {
      this.M = machine; this.o = Object.assign({ inch: true, optionalStop: false, blockSkip: true, maxBlocks: 3e6 }, opts || {});
      this.lim = ['X', 'Y', 'Z'].map(a => [machine.axes[a].min, machine.axes[a].max]);
      this.home = machine.ref.home.slice(); this.tc = machine.ref.toolChange.slice();
      this.rapid = ['X', 'Y', 'Z'].map(a => machine.axes[a].rapid); this.rapidB = machine.b.rapid;
      // non-linear (dogleg) rapids: parameter 1401 bit 1 (LRP) = 0 on this machine - each axis runs at its own rapid
      // rate, so a multi-axis G0 is a bent line. Set opts.dogleg = false (or control.dogleg = false) for straight rapids.
      this.dogleg = this.o.dogleg !== false;
      this.reset();
    }
    reset() {
      this.unit = this.o.inch ? IN : 1;
      this.pos = [this.home[0], this.home[1], this.home[2], 0];          // machine position: mm, mm, mm, deg (continuous)
      this.wo = []; for (let i = 0; i <= 54; i++) this.wo.push([0, 0, 0, 0]);   // 0 EXT, 1-6 G54-G59, 7.. G54.1 P1..
      this.local = [0, 0, 0, 0]; this.g92 = [0, 0, 0, 0];
      this.H = {}; this.D = {};
      this.woIdx = 1; this.abs = true; this.motion = 0; this.plane = 17; this.comp = 40; this.tlo = false; this.hNum = 0; this.dNum = 0;
      this.cycle = 0; this.cyc = {}; this.retR = false; this.feed = 0; this.rpm = 0; this.spin = 0; this.coolant = 0;
      this.tool = this.o.toolInSpindle || 0; this.tSel = 0;
      this.moves = []; this.messages = []; this.blocksRun = 0; this.halt = false; this.ended = false;
      this.offsetsTouched = new Set(); this.unknown = new Set(); this.toolsUsed = new Map(); this.offsetsUsed = new Set();
      this.vars = new Vars(this);
      this.stack = []; this.curBlock = null; this.pallet = 1; this.setterUp = false;
      this.tapMode = false; this.firstMoveAfterTC = false;
      // D registers (radius, mm): only what the caller gives - with the shop's wear comp they hold the wear, normally 0
      if (this.o.tools) for (const t in this.o.tools) { const d = this.o.tools[t]; if (d.length != null) this.H[t] = d.length; if (d.d != null) this.D[t] = d.d; }
      if (this.o.dRegs) for (const n in this.o.dRegs) this.D[n] = this.o.dRegs[n];
      this.cOn = false; this.cPend = null; this.cProg = null; this.cNoted = new Set(); this.cResync = false; this.dUsed = new Map();
      if (this.o.workOffsets) for (const k in this.o.workOffsets) { const i = this.woIndexOfName(k); if (i != null) { this.ensureWo(i); this.wo[i] = this.o.workOffsets[k].slice(); } }
    }
    woIndexOfName(k) {
      let m = /^G5([4-9])$/.exec(k); if (m) return parseInt(m[1], 10) - 3;
      m = /^G54\.1P(\d+)$/.exec(k.replace(/\s+/g, '')); if (m) return 6 + parseInt(m[1], 10);
      if (k === 'EXT') return 0; return null;
    }
    woName(i) { return i === 0 ? 'EXT' : i <= 6 ? 'G5' + (i + 3) : 'G54.1 P' + (i - 6); }
    ensureWo(i) { while (this.wo.length <= i) this.wo.push([0, 0, 0, 0]); }
    mb(b) { let r = b % 360; if (r < 0) r += 360; return Math.abs(r - 360) < 1e-9 ? 0 : r; }

    msg(sev, code, text) {
      const b = this.curBlock;
      this.messages.push({ sev, code, text, prog: b ? b.prog : null, li: b ? b.li : null, file: b ? b.file : null, move: this.moves.length });
    }
    event(e) { if (this.cOn) this.cFlush(); this.push(Object.assign({ m: this.pos.slice() }, e)); }
    push(mv) {
      const b = this.curBlock;
      mv.file = b ? b.file : -1; mv.li = b ? b.li : -1; mv.t = this.tool; mv.s = this.spin * this.rpm; mv.c = this.coolant;
      mv.wo = this.woIdx; mv.h = this.tlo ? this.hNum : 0; mv.pal = this.pallet; mv.w = this.workPos(); mv.ts = this.setterUp ? 1 : 0;
      // the work offset values in force (jobs reuse G54.. with other values for the next part): one shared array per value set
      const wv = this.wo[this.woIdx] || [0, 0, 0, 0], wk = this.woIdx + ':' + wv.join(',');
      if (wk !== this._wk) { this._wk = wk; this._wv = wv.slice(); } mv.wv = this._wv;
      this.moves.push(mv);
    }

    // total offset from program coordinates to machine coordinates (mm, mm, mm, deg)
    offset() {
      const w = this.wo[this.woIdx] || [0, 0, 0, 0], e = this.wo[0];
      const o = [0, 0, 0, 0];
      for (let i = 0; i < 4; i++) o[i] = w[i] + e[i] + this.local[i] + this.g92[i];
      if (this.tlo) o[2] += (this.H[this.hNum] || 0);
      return o;
    }
    workPos() { const o = this.offset(); return [(this.pos[0] - o[0]) / this.unit, (this.pos[1] - o[1]) / this.unit, (this.pos[2] - o[2]) / this.unit, this.mb(this.pos[3] - o[3])]; }

    checkLimits(p, what) {
      const names = 'XYZ';
      for (let i = 0; i < 3; i++) {
        if (p[i] > this.lim[i][1] + 1e-6) { this.overTravel(names[i], '+', p[i] - this.lim[i][1], p[i]); return false; }
        if (p[i] < this.lim[i][0] - 1e-6) { this.overTravel(names[i], '-', this.lim[i][0] - p[i], p[i]); return false; }
      }
      return true;
    }
    overTravel(ax, sign, by, at) {
      const key = ax + sign + (this.curBlock ? this.curBlock.file + ':' + this.curBlock.li : '');
      if (this._otKey === key) return; this._otKey = key;
      this.msg('alarm', sign === '+' ? 'OT0500' : 'OT0501',
        `OVER TRAVEL : ${sign}${ax}  -  machine ${ax} would be ${at.toFixed(3)} mm (${(at / IN).toFixed(4)} in), ${by.toFixed(3)} mm past the stored limit`);
    }

    // straight move in machine coordinates
    lineTo(target, kind, extra) {
      const from = this.pos.slice(), to = target.slice();
      const d = [to[0] - from[0], to[1] - from[1], to[2] - from[2], to[3] - from[3]];
      if (Math.abs(d[0]) + Math.abs(d[1]) + Math.abs(d[2]) + Math.abs(d[3]) < 1e-9) { this.pos = to; return; }
      this.checkLimits(to);
      if (kind === 'R' && this.dogleg) {
        // every axis starts together at its own rapid rate; the shortest finishes first -> up to 4 straight segments.
        // Intermediate segments carry dl: 1, 2, ... ; the last one has none. Total time = slowest axis, as before.
        const rate = [this.rapid[0], this.rapid[1], this.rapid[2], this.rapidB];
        const ta = d.map((v, i) => Math.abs(v) < 1e-12 ? 0 : this.rapidAxisTime(v, rate[i], i));
        const stops = ta.filter(t => t > 1e-12).sort((p, q) => p - q).filter((t, i, s) => i === 0 || t - s[i - 1] > 1e-9);
        stops[stops.length - 1] = Math.max(...ta);
        const at = t => from.map((v, i) => ta[i] <= t ? to[i] : v + d[i] * (t / ta[i]));
        let prev = 0, a = from;
        for (let s = 0; s < stops.length; s++) {
          const last = s === stops.length - 1, m = last ? to : at(stops[s]);
          this.pos = m;
          const mv = { k: 'R', m, a, f: 0, d: stops[s] - prev };
          if (!last) mv.dl = s + 1;
          this.push(Object.assign(mv, extra || {}));
          prev = stops[s]; a = m;
        }
        return;
      }
      let time;
      const lin = Math.hypot(d[0], d[1], d[2]);
      if (kind === 'R') time = Math.max(this.rapidAxisTime(d[0], this.rapid[0], 0), this.rapidAxisTime(d[1], this.rapid[1], 1), this.rapidAxisTime(d[2], this.rapid[2], 2), this.rapidAxisTime(d[3], this.rapidB, 3));
      else {
        const f = this.feed > 0 ? this.feed : 0;
        if (!f) { if (!this._noFeed) { this._noFeed = true; this.msg('alarm', 'PS0011', 'FEED ZERO ( COMMAND ) - cutting move with no F'); } }
        time = f ? (lin > 1e-9 ? lin / f : Math.abs(d[3]) / (f / this.unit)) * 60 : 0;
        if (this.spin === 0 && !this.tapMode && !this._noSpin && lin > 0) { this._noSpin = this.tool; this.msg('warn', 'SPINDLE', `Cutting feed with the spindle stopped (T${this.tool})`); }
      }
      this.pos = to;
      this.push(Object.assign({ k: kind, m: to, a: from, f: kind === 'R' ? 0 : this.feed, d: time }, extra || {}));
    }

    /** Seconds for one axis of a G0 (parameter 1401#1 LRP=0: each axis runs at its own rapid, the slowest sets the
     *  time). Ramp from the control backup CNC-PARA.TXT: 1620 linear T1 + 1621 bell T2 (ms) = X 110+60, Y 120+30,
     *  Z 120+60, B 300+250. Long move: L/V + T; short move that never reaches full rapid: 2*sqrt(L*T/V). */
    rapidAxisTime(dist, rate, ax) {
      const L = Math.abs(dist); if (L < 1e-9 || !(rate > 0)) return 0;
      const V = rate / 60, T = [0.17, 0.15, 0.18, 0.55][ax];
      return L >= V * T ? L / V + T : 2 * Math.sqrt(L * T / V);
    }

    // ---------------------------------------------------------------- running
    load(files) { this.files = files; this.programs = splitPrograms(files); return this.programs; }
    findProgram(o) { return this.programs.find(p => p.o === o) || null; }

    /** setup: programs that only load data (offset files punched from the control); they run first and leave no moves. */
    run(mainProg, setup) {
      this.reset();
      for (const sp of setup || []) {
        this.runFrames({ prog: sp, pc: 0, loops: [], repeat: 1, macro: false });
        this.stack = []; this.halt = false; this.ended = false; this.moves = []; this.pos = [this.home[0], this.home[1], this.home[2], 0];
        this.messages = this.messages.filter(m => m.sev === 'alarm');
      }
      this.offsetsTouched = new Set(); this.blocksRun = 0;
      this.woIdx = 1; this.abs = true; this.motion = 0; this.tlo = false; this.hNum = 0; this.local = [0, 0, 0, 0];
      const main = typeof mainProg === 'object' ? mainProg : this.findProgram(mainProg);
      if (!main) { this.msg('alarm', 'PS0078', 'Main program not found'); return this.result(); }
      this.main = main;
      this.runFrames({ prog: main, pc: 0, loops: [], repeat: 1, macro: false });
      if (this.cOn) this.cFlush();
      if (!this.ended && !this.halt) this.msg('warn', 'END', 'Program ran off its end without M30 / M02');
      return this.result();
    }
    runFrames(frame) {
      try {
        while (frame && !this.halt && !this.ended) {
          if (frame.pc >= frame.prog.lines.length) {            // ran off the end: acts like M99 in a sub, M30 in main
            if (this.stack.length) { frame = this.ret(frame); continue; }
            break;
          }
          const ln = frame.prog.lines[frame.pc++];
          if (!ln.code) continue;
          if (++this.blocksRun > this.o.maxBlocks) { this.msg('alarm', 'SIM', 'Stopped: more than ' + this.o.maxBlocks + ' blocks run (endless loop?)'); break; }
          this.curBlock = { prog: frame.prog.o, file: frame.prog.file, li: ln.li };
          frame = this.exec(frame, ln) || null;
        }
      } catch (e) {
        if (!e.macro) throw e;
        this.msg('alarm', 'PS', e.message);
      }
    }
    result() {
      let t = 0; for (const m of this.moves) { m.t0 = t; t += m.d || 0; }
      return { moves: this.moves, messages: this.messages, time: t, programs: this.programs, main: this.main,
        toolsUsed: this.toolsUsed, offsetsUsed: [...this.offsetsUsed].map(i => ({ idx: i, name: this.woName(i), v: this.wo[i].slice() })),
        offsetsSetByProgram: [...this.offsetsTouched].map(i => this.woName(i)), H: Object.assign({}, this.H), unknown: [...this.unknown], dUsed: this.dUsed };
    }
    ret(frame) {
      if (frame.macro) this.vars.pop();
      if (--frame.repeat > 0) { frame.pc = 0; frame.loops = []; if (frame.macro) this.vars.push(new Map(frame.args)); return frame; }
      return this.stack.pop();
    }
    call(frame, o, repeat, args) {
      const p = this.findProgram(o);
      if (!p) { this.msg('alarm', 'PS0078', `SEQUENCE NUMBER NOT FOUND - program O${String(o).padStart(4, '0')} is not among the loaded files`); return frame; }
      if (this.stack.length >= 15) { this.msg('alarm', 'PS0077', 'TOO MANY SUB,MACRO NESTING'); this.halt = true; return frame; }
      this.stack.push(frame);
      if (args) this.vars.push(new Map(args));
      return { prog: p, pc: 0, loops: [], repeat: Math.max(1, repeat || 1), macro: !!args, args };
    }
    gotoN(frame, n) {
      const p = frame.prog;
      if (!p.nIndex) { p.nIndex = new Map(); p.lines.forEach((l, i) => { const m = /^N(\d+)/.exec(l.code); if (m && !p.nIndex.has(+m[1])) p.nIndex.set(+m[1], i); }); }
      if (!p.nIndex.has(n)) { this.msg('alarm', 'PS0078', 'SEQUENCE NUMBER NOT FOUND - N' + n); this.halt = true; return; }
      frame.pc = p.nIndex.get(n);
    }
    ev(src) { const e = new Expr(src, this.vars); const v = e.parse(); if (e.i < src.length) e.err('unexpected "' + src.slice(e.i) + '"'); return v; }

    exec(frame, ln) {
      let code = ln.code;
      if (code[0] === '/') { if (this.o.blockSkip) return frame; code = code.replace(/^\/\d?/, ''); }
      let m = /^N(\d+)/.exec(code); if (m) code = code.slice(m[0].length);
      if (!code) return frame;
      // ---- macro statements
      if ((m = /^IF(\[.*\])GOTO(\d+|#\d+|\[.*\])$/.exec(code))) { if (this.ev(m[1])) this.gotoN(frame, Math.round(this.ev(m[2]))); return frame; }
      if ((m = /^IF(\[.*\])THEN(.*)$/.exec(code))) { if (this.ev(m[1])) this.assign(m[2]); return frame; }
      if ((m = /^GOTO(\d+|#\d+|\[.*\])$/.exec(code))) { this.gotoN(frame, Math.round(this.ev(m[1]))); return frame; }
      if ((m = /^WHILE(\[.*\])DO(\d)$/.exec(code))) {
        if (this.ev(m[1])) frame.loops.push({ id: m[2], pc: frame.pc - 1 });
        else {      // skip to the matching END
          let depth = 0;
          for (; frame.pc < frame.prog.lines.length; frame.pc++) {
            const c = frame.prog.lines[frame.pc].code.replace(/^N\d+/, '');
            if (/^WHILE.*DO\d$/.test(c) || /^DO\d$/.test(c)) depth++;
            if (/^END\d$/.test(c)) { if (depth === 0) { frame.pc++; break; } depth--; }
          }
        }
        return frame;
      }
      if ((m = /^END(\d)$/.exec(code))) { const l = frame.loops.pop(); if (l) frame.pc = l.pc; return frame; }
      if (/^#/.test(code) && code.includes('=')) { this.assign(code); return frame; }
      // ---- words
      const words = [];
      const re = /([A-Z])(\[[^\]]*(?:\[[^\]]*\][^\]]*)*\]|-?#\d+|[-+]?(?:\d+\.?\d*|\.\d+))/g;
      let last = 0, w;
      while ((w = re.exec(code))) {
        if (w.index !== last) break;
        last = re.lastIndex;
        let v = w[2];
        if (v[0] === '[' || v.includes('#')) { v = this.ev(v); if (v === null) continue; } else v = parseFloat(v);
        words.push([w[1], v, w[2]]);
      }
      if (last !== code.length) {
        this.msg('warn', 'SYNTAX', 'Could not read "' + code.slice(last) + '" - rest of the block ignored');
      }
      return this.block(frame, words);
    }
    assign(src) {
      const m = /^#(\d+|\[.*?\]|#\d+)=(.*)$/.exec(src);
      if (!m) { this.msg('warn', 'SYNTAX', 'Macro statement not understood: ' + src); return; }
      const n = /^\d+$/.test(m[1]) ? parseInt(m[1], 10) : Math.round(this.ev(m[1][0] === '#' ? m[1] : m[1]));
      this.vars.set(n, this.ev(m[2]));
    }

    block(frame, words) {
      const g = [], mc = [], v = {};
      let has = false;
      for (const [L, val] of words) {
        if (L === 'G') g.push(val); else if (L === 'M') mc.push(val); else { v[L] = val; has = true; }
      }
      const U = this.unit;
      // ---- macro call G65 takes the whole block
      if (g.includes(65)) {
        const args = []; let p = null, l = 1;
        for (const [L, val] of words) { if (L === 'P') p = val; else if (L === 'L') l = val; else if (L !== 'G' && L !== 'N' && L !== 'O' && LETTER_TO_LOCAL[L]) args.push([LETTER_TO_LOCAL[L], val]); }
        return this.call(frame, Math.round(p), l, args);
      }
      if (v.F != null) this.feed = v.F * U;
      if (v.S != null) this.rpm = v.S;
      if (v.T != null) { this.tSel = Math.round(v.T); }
      // ---- G codes, in an order that matches what the control does within one block
      let nonModal = null, newMotion = null, p54 = false;
      for (const c of g) {
        switch (c) {
          case 0: case 1: case 2: case 3: newMotion = c; break;
          case 4: nonModal = 4; break; case 10: nonModal = 10; break; case 28: nonModal = 28; break; case 30: nonModal = 30; break;
          case 53: nonModal = 53; break; case 52: nonModal = 52; break; case 92: nonModal = 92; break; case 31: newMotion = 1; break;
          case 17: case 18: case 19: this.plane = c; break;
          case 20: this.unit = IN; break; case 21: this.unit = 1; break;
          case 40: this.comp = 40; break;
          case 41: case 42: this.comp = c; if (v.D != null) this.dNum = Math.round(v.D); break;
          case 43: this.tlo = true; if (v.H != null) this.hNum = Math.round(v.H); this.checkH(); break;
          case 44: this.tlo = true; if (v.H != null) this.hNum = Math.round(v.H); this.msg('warn', 'G44', 'G44 (negative length offset) treated as G43'); break;
          case 49: this.tlo = false; break;
          case 54: case 55: case 56: case 57: case 58: case 59: this.woIdx = c - 53; this.offsetsUsed.add(this.woIdx); break;
          case 54.1: p54 = true; break;
          case 80: this.cycle = 0; this.tapMode = false; if (newMotion === null && this.motion > 3) this.motion = 0; break;
          case 73: case 74: case 76: case 81: case 82: case 83: case 84: case 85: case 86: case 87: case 88: case 89:
            this.startCycle(c, v); break;
          case 90: this.abs = true; break; case 91: this.abs = false; break;
          case 94: break; case 95: this.msg('warn', 'G95', 'G95 feed per revolution is not simulated; F is read as per minute'); break;
          case 98: this.retR = false; break; case 99: this.retR = true; break;
          case 5.1: case 8: case 9: case 61: case 64: case 15: case 50: case 50.1: case 69: case 67: case 13.1: case 49.1: case 5: break;   // no effect on the path
          default: if (!this.unknown.has('G' + c)) { this.unknown.add('G' + c); this.msg('warn', 'G' + c, 'G' + c + ' is not simulated - ignored'); }
        }
      }
      if (p54) {
        if (v.P == null) this.msg('alarm', 'PS0033', 'G54.1 without P');
        else { this.woIdx = 6 + Math.round(v.P); this.ensureWo(this.woIdx); this.offsetsUsed.add(this.woIdx); }
      }
      if (v.H != null && !g.includes(43) && !g.includes(44) && nonModal !== 10 && this.tlo) { this.hNum = Math.round(v.H); this.checkH(); }
      if (v.D != null && this.comp !== 40) this.dNum = Math.round(v.D);
      if (newMotion !== null) { this.motion = newMotion; this.cycle = 0; this.tapMode = false; }

      // ---- M codes that act before the move
      let sub = null, after = [];
      for (const c of mc) {
        switch (c) {
          case 3: this.spin = 1; break; case 4: this.spin = -1; break;
          case 7: case 8: this.coolant = c; break;
          case 29: this.tapMode = true; break;
          case 98: sub = c; break;
          case 0: case 1: case 2: case 30: case 5: case 9: case 6: case 60: case 99: case 19: after.push(c); break;
          case 76: this.setterUp = true; this.event({ k: 'TS', up: true }); break;
          case 77: this.setterUp = false; this.event({ k: 'TS', up: false }); break;
          default: if (!this.unknown.has('M' + c)) { this.unknown.add('M' + c); this.msg('info', 'M' + c, 'M' + c + ' has no effect in the simulation'); }
        }
      }

      // ---- the motion / non-modal part
      const hasAxis = v.X != null || v.Y != null || v.Z != null || v.B != null || v.A != null;
      if (v.A != null && !this._aWarn) { this._aWarn = true; this.msg('warn', 'A', 'A-axis word found: this machine has no A axis (the control would alarm) - ignored'); }
      // anything that moves the machine outside the programmed contour ends the look-ahead of the cutter compensation
      if (this.cOn && (nonModal === 28 || nonModal === 30 || nonModal === 53 || nonModal === 52 || nonModal === 92 || this.cycle)) { this.cFlush(); this.cResync = true; }
      if (nonModal === 4) this.event({ k: 'DW', d: v.X != null ? v.X : v.U != null ? v.U : v.P != null ? (String(v.P).includes('.') ? v.P : v.P / 1000) : 0 });
      else if (nonModal === 10) this.g10(v);
      else if (nonModal === 52) { for (const [L, i] of [['X', 0], ['Y', 1], ['Z', 2]]) if (v[L] != null) this.local[i] = v[L] * U; if (v.B != null) this.local[3] = v.B; }
      else if (nonModal === 92) { const w = this.workPos(); for (const [L, i] of [['X', 0], ['Y', 1], ['Z', 2]]) if (v[L] != null) this.g92[i] += (w[i] - v[L]) * U; }
      else if (nonModal === 28 || nonModal === 30) this.reference(nonModal, v);
      else if (nonModal === 53) {
        if (!this.abs) this.msg('warn', 'G53', 'G53 in G91 is ignored by the control');
        else { const t = this.pos.slice(); for (const [L, i] of [['X', 0], ['Y', 1], ['Z', 2]]) if (v[L] != null) t[i] = v[L] * U; if (v.B != null) t[3] = this.bTarget(v.B, 0, true); this.lineTo(t, 'R'); }
      }
      else if (this.cycle && (v.X != null || v.Y != null || v.Z != null || v.R != null || g.some(c => c >= 73 && c <= 89 && c !== 80))) this.runCycle(v);
      else if (hasAxis) this.move(v);

      // ---- M codes that act after the move
      for (const c of after) {
        switch (c) {
          case 5: this.spin = 0; break; case 9: this.coolant = 0; break; case 19: break;
          case 6: this.toolChange(); break;
          case 60: this.palletChange(); break;
          case 0: this.event({ k: 'STOP', text: 'M00 program stop' }); break;
          case 1: if (this.o.optionalStop) this.event({ k: 'STOP', text: 'M01 optional stop' }); break;
          case 2: case 30: this.spin = 0; this.coolant = 0; this.ended = true; this.event({ k: 'END' }); return frame;
          case 99:
            if (!this.stack.length) { this.ended = true; this.msg('info', 'M99', 'M99 in the main program: the control would start over; the simulation ends here'); this.event({ k: 'END' }); return frame; }
            { const parent = this.ret(frame); if (parent !== frame && v.P != null) this.gotoN(parent, Math.round(v.P)); return parent; }
        }
      }
      if (sub === 98) {
        if (v.P == null) { this.msg('alarm', 'PS0076', 'M98 without P'); return frame; }
        let p = Math.round(v.P), l = v.L != null ? Math.round(v.L) : 1;
        if (p > 9999 && v.L == null) { l = Math.floor(p / 10000); p = p % 10000; }
        return this.call(frame, p, l, null);
      }
      return frame;
    }

    checkH() {
      if (this.H[this.hNum] == null) {
        if (!this._hMiss) this._hMiss = new Set();
        if (!this._hMiss.has(this.hNum)) { this._hMiss.add(this.hNum); this.msg('warn', 'H' + this.hNum, `No length set for H${this.hNum} - 0 used. Enter the tool's gauge length in the tool table.`); }
      }
      if (this.hNum !== this.tool && this.tool) this.msg('warn', 'H', `H${this.hNum} called with T${this.tool} in the spindle (shop rule: H = tool number)`);
    }

    bTarget(b, off, absolute) {
      // roll-over axis, shortest way round in absolute (parameter 1008 = 101)
      const cur = this.pos[3];
      if (!absolute) return cur + b;
      const want = this.mb(b + off), now = this.mb(cur);
      let d = want - now; if (d > 180) d -= 360; if (d <= -180) d += 360;
      return cur + d;
    }
    // program words -> machine target
    target(v) {
      // with cutter compensation on, the programmed point (not the offset one the tool is at) is the base
      const base = this.cOn && !this.cResync ? this.cProg : this.pos;
      const U = this.unit, o = this.offset(), t = base.slice();
      const ax = [['X', 0], ['Y', 1], ['Z', 2]];
      for (const [L, i] of ax) if (v[L] != null) t[i] = this.abs ? v[L] * U + o[i] : base[i] + v[L] * U;
      if (this.tlo && v.Z == null && this._tloApplied !== this.hNum + ':' + this.tlo) { /* offset takes effect with the next Z move */ }
      if (v.B != null) t[3] = this.bTarget(v.B, o[3], this.abs);
      return t;
    }
    move(v) {
      const t = this.target(v);
      if (this.firstMoveAfterTC) {
        this.firstMoveAfterTC = false;
        if (v.B == null) this.msg('warn', 'B', `First positioning move after T${this.tool} M6 has no B word (shop rule: B on the first move of every tool)`);
      }
      if (this.motion === 0) return this.out(t, 'R');
      if (this.motion === 1) return this.out(t, 'F');
      this.arc(v, t);
    }
    arc(v, t) {
      const U = this.unit, cw = this.motion === 2;
      const [a, b, c] = this.plane === 17 ? [0, 1, 2] : this.plane === 18 ? [2, 0, 1] : [1, 2, 0];
      const cl = this.plane === 17 ? ['I', 'J'] : this.plane === 18 ? ['K', 'I'] : ['J', 'K'];
      const s = this.cOn && !this.cResync ? this.cProg : this.pos, e = t;
      let ca, cb;
      if (v.R != null && v[cl[0]] == null && v[cl[1]] == null) {
        const r = v.R * U, dx = e[a] - s[a], dy = e[b] - s[b], q = Math.hypot(dx, dy);
        if (q < 1e-9) { this.msg('alarm', 'PS0020', 'Arc with R and the same start and end point'); return this.out(t, 'F'); }
        let h2 = r * r - q * q / 4; if (h2 < 0) { if (h2 < -1e-3) this.msg('alarm', 'PS0020', 'OVER TOLERANCE OF RADIUS - R too small for the end point'); h2 = 0; }
        let h = Math.sqrt(h2); if ((cw ? 1 : -1) * (r < 0 ? -1 : 1) < 0) h = -h;
        ca = (s[a] + e[a]) / 2 + h * dy / q; cb = (s[b] + e[b]) / 2 - h * dx / q;
      } else { ca = s[a] + (v[cl[0]] || 0) * U; cb = s[b] + (v[cl[1]] || 0) * U; }
      const r0 = Math.hypot(s[a] - ca, s[b] - cb), r1 = Math.hypot(e[a] - ca, e[b] - cb);
      if (Math.abs(r0 - r1) > 0.02 * U && !this._arcTol) { this._arcTol = true; this.msg('alarm', 'PS0020', `OVER TOLERANCE OF RADIUS - arc start radius ${(r0 / U).toFixed(4)} and end radius ${(r1 / U).toFixed(4)} differ`); }
      let a0 = Math.atan2(s[b] - cb, s[a] - ca), a1 = Math.atan2(e[b] - cb, e[a] - ca), sweep = a1 - a0;
      if (cw) { if (sweep >= -1e-10) sweep -= 2 * Math.PI; } else if (sweep <= 1e-10) sweep += 2 * Math.PI;
      const tol = 0.01, n = Math.max(3, Math.min(360, Math.ceil(Math.abs(sweep) / (2 * Math.acos(Math.max(0, 1 - tol / Math.max(r0, tol * 2)))))));
      const from = s.slice();
      // the arc itself (machine coordinates of its plane), shared by its chords - used to find holes and bosses
      const info = { c: [ca, cb], r: r0, sw: sweep, pl: this.plane };
      for (let i = 1; i <= n; i++) {
        const f = i / n, ang = a0 + sweep * f, r = r0 + (r1 - r0) * f, p = from.slice();
        p[a] = ca + r * Math.cos(ang); p[b] = cb + r * Math.sin(ang); p[c] = from[c] + (e[c] - from[c]) * f; p[3] = from[3] + (e[3] - from[3]) * f;
        if (i === n) { p[a] = e[a]; p[b] = e[b]; }
        this.out(p, 'F', { arc: info });
      }
    }

    // ---------------------------------------------------------------- cutter radius compensation G41 / G42 (plane G17)
    // The programmed path is moved sideways by the D register (a radius) to the left (G41) or right (G42) of the
    // direction of travel, the way the control does it, one block of look-ahead:
    //  - start-up (type A): the block with G41/G42 ends on the normal of the NEXT block;
    //  - inner corners: the two offset paths are cut at their intersection;
    //  - outer corners: the tool goes round the programmed corner on an arc of radius D (the control uses straight
    //    vectors there, but the cutter touches the same corner, which is what the cut and the check need);
    //  - G40 block: starts on the normal of the last compensated block and ends on the programmed point;
    //  - blocks without X/Y motion (plunges) are done at the corner point.
    // Arcs are offset chord by chord.  With the shop's wear comp the D register holds only the wear (normally 0) and the
    // path is cut exactly as written.
    out(p, kind, extra) {
      if (!this.cOn) {
        if (this.comp === 40) return this.lineTo(p, kind, extra);
        if (this.plane !== 17) {
          if (!this._cPlane) { this._cPlane = true; this.msg('warn', 'G' + this.comp, 'Cutter compensation in G18 / G19 is not simulated - path used as written'); }
          return this.lineTo(p, kind, extra);
        }
        const r = this.D[this.dNum] || 0;
        if (!this.dUsed.has(this.dNum)) this.dUsed.set(this.dNum, this.tool);
        this.compNote(r);
        if (!r) return this.lineTo(p, kind, extra);
        this.cOn = true; this.cR = this.comp === 41 ? r : -r; this.cPend = null; this.cStart = true; this.cProg = this.pos.slice(); this.cResync = false;
      }
      if (this.cResync) { this.cProg = this.pos.slice(); this.cStart = true; this.cResync = false; }
      if (this.comp === 40) {                                   // the G40 block: leave the offset path
        this.cFlush(); this.cOn = false; this.cProg = null;
        return this.lineTo(p, kind, Object.assign({ comp: 1 }, extra || {}));
      }
      const a = this.cProg, dx = p[0] - a[0], dy = p[1] - a[1], L = Math.hypot(dx, dy);
      const it = { p: p.slice(), k: kind, x: extra, s: this.snap(), after: [] };
      this.cProg = p.slice();
      if (L < 1e-6) { if (this.cPend) this.cPend.after.push(it); else this.cEmitZ(it); return; }
      it.d = [dx / L, dy / L];
      if (this.cPend) this.cCorner(this.cPend, it);
      it.start = this.cStart; this.cStart = false;
      this.cPend = it;
    }
    compNote(r) {
      const key = this.comp + ':' + this.dNum; if (this.cNoted.has(key)) return; this.cNoted.add(key);
      const U = this.unit, u = U === IN ? 'in' : 'mm', side = this.comp === 41 ? 'left' : 'right';
      if (!r) this.msg('info', 'G' + this.comp, `G${this.comp} D${this.dNum}: D${this.dNum} is 0 - the path is cut as written (wear comp: the program is already at the tool centre)`);
      else this.msg('info', 'G' + this.comp, `G${this.comp} D${this.dNum}: path moved ${(Math.abs(r) / U).toFixed(4)} ${u} to the ${side} of the direction of travel`);
    }
    snap() { return { cb: this.curBlock, feed: this.feed, spin: this.spin, rpm: this.rpm, coolant: this.coolant, tap: this.tapMode }; }
    unsnap(s) { this.curBlock = s.cb; this.feed = s.feed; this.spin = s.spin; this.rpm = s.rpm; this.coolant = s.coolant; this.tapMode = s.tap; }
    cEmit(xy, it, kind, extra) {
      const keep = this.snap(); this.unsnap(it.s);
      const t = it.p.slice(); t[0] = xy[0]; t[1] = xy[1];
      this.lineTo(t, kind || it.k, Object.assign({ comp: 1 }, extra || it.x || {}));
      this.unsnap(keep);
    }
    cEmitZ(it) { this.cEmit([this.pos[0], this.pos[1]], it); }
    cAfter(it) { for (const z of it.after) this.cEmitZ(z); it.after = []; }
    cCorner(P, S) {
      const R = this.cR, c = P.p;
      const n1 = [-P.d[1] * R, P.d[0] * R], n2 = [-S.d[1] * R, S.d[0] * R];
      const A = [c[0] + n1[0], c[1] + n1[1]], B = [c[0] + n2[0], c[1] + n2[1]];
      if (P.start) { this.cEmit(B, P); this.cAfter(P); return; }       // start-up block ends on the next block's normal
      const cross = P.d[0] * S.d[1] - P.d[1] * S.d[0], dot = P.d[0] * S.d[0] + P.d[1] * S.d[1];
      const ang = Math.atan2(Math.abs(cross), dot);                     // how far the path turns, 0..pi
      if (ang < 1e-4) { this.cEmit(A, P); this.cAfter(P); return; }
      const inner = cross * R > 0;
      if (inner || ang < 0.17) {                                       // offset lines cut each other (small outer turns too)
        const t = ((B[0] - A[0]) * S.d[1] - (B[1] - A[1]) * S.d[0]) / cross;
        const X = [A[0] + P.d[0] * t, A[1] + P.d[1] * t];
        if (inner && (X[0] - this.pos[0]) * P.d[0] + (X[1] - this.pos[1]) * P.d[1] < -1e-6) {
          const key = P.s.cb ? P.s.cb.file + ':' + P.s.cb.li : '';
          if (this._cInt !== key) { this._cInt = key; const keep = this.curBlock; this.curBlock = P.s.cb;
            this.msg('alarm', 'PS0041', 'INTERFERENCE IN CRC - with this D the offset path runs backwards (step or inside radius smaller than the cutter radius): the tool would cut into the wall'); this.curBlock = keep; }
        }
        this.cEmit(X, P); this.cAfter(P); return;
      }
      this.cEmit(A, P); this.cAfter(P);                                 // outer corner: round the programmed corner
      const r = Math.abs(R), a0 = Math.atan2(n1[1], n1[0]);
      let sw = Math.atan2(n2[1], n2[0]) - a0; while (sw <= -Math.PI) sw += 2 * Math.PI; while (sw > Math.PI) sw -= 2 * Math.PI;
      const mid = a0 + sw / 2; if (Math.cos(mid) * P.d[0] + Math.sin(mid) * P.d[1] < 0) sw -= Math.sign(sw || 1) * 2 * Math.PI;
      const n = Math.max(2, Math.min(90, Math.ceil(Math.abs(sw) / (2 * Math.acos(Math.max(0, 1 - 0.01 / Math.max(r, 0.02)))))));
      const corner = { p: this.pos.slice(), k: S.k, x: { comp: 1, arc: 1 }, s: S.s };
      for (let i = 1; i <= n; i++) {
        const an = a0 + sw * i / n;
        this.cEmit(i === n ? B : [c[0] + r * Math.cos(an), c[1] + r * Math.sin(an)], corner);
      }
    }
    /** End the look-ahead: the waiting block ends on its own normal (G40 block, events, end of program). */
    cFlush() {
      const P = this.cPend; if (!P) return;
      const R = this.cR, c = P.p;
      this.cEmit([c[0] - P.d[1] * R, c[1] + P.d[0] * R], P); this.cAfter(P);
      this.cPend = null; this.cStart = true;
    }
    reference(code, v) {
      // G28 / G30: through the intermediate point given in the block, then to the reference position, for the axes named
      const ref = code === 28 ? this.home : this.tc;
      const any = v.X != null || v.Y != null || v.Z != null || v.B != null;
      if (!any) return;
      const mid = this.target(v);
      this.lineTo(mid, 'R');
      const t = this.pos.slice();
      for (const [L, i] of [['X', 0], ['Y', 1], ['Z', 2]]) if (v[L] != null) t[i] = ref[i];
      if (v.B != null) { const cur = this.mb(this.pos[3]); t[3] = this.pos[3] - (cur > 180 ? cur - 360 : cur); }
      this.lineTo(t, 'R', { ref: code });
      if (code === 28 && v.Z != null && this.tlo) { /* the control keeps G43 active; position display changes only */ }
    }
    g10(v) {
      const U = this.unit, L = v.L != null ? Math.round(v.L) : null, P = v.P != null ? Math.round(v.P) : null;
      if (L === 2 || L === 20) {
        const i = L === 2 ? P : 6 + P; if (i == null || i < 0) return; this.ensureWo(i);
        for (const [A, k] of [['X', 0], ['Y', 1], ['Z', 2]]) if (v[A] != null) this.wo[i][k] = this.abs ? v[A] * U : this.wo[i][k] + v[A] * U;
        if (v.B != null) this.wo[i][3] = this.abs ? v.B : this.wo[i][3] + v.B;
        this.offsetsTouched.add(i);
      } else if (L === 10 || L === 11 || L === 1) { if (L !== 11 && P != null && v.R != null) this.H[P] = this.abs ? v.R * U : (this.H[P] || 0) + v.R * U; }
      else if (L === 12 || L === 13) { if (L === 12 && P != null && v.R != null) this.D[P] = v.R * U; }
      else if (!this.unknown.has('G10L' + L)) { this.unknown.add('G10L' + L); this.msg('info', 'G10', 'G10 L' + L + ' is not simulated'); }
    }

    // ---------------------------------------------------------------- canned cycles (tool along Z)
    startCycle(c, v) {
      this.cycle = c; this.motion = c;
      this.cyc = { initZ: this.pos[2] };
      if (c === 84 || c === 74) { if (!this.tapMode && !this._floatTap) { this._floatTap = true; this.msg('info', 'TAP', 'G' + c + ' without M29: floating tap cycle'); } }
    }
    runCycle(v) {
      const U = this.unit, o = this.offset(), q = this.cyc;
      if (v.R != null) q.R = this.abs ? v.R * U + o[2] : q.initZ + v.R * U;
      if (v.Z != null) q.Z = this.abs ? v.Z * U + o[2] : (q.R != null ? q.R : q.initZ) + v.Z * U;
      if (v.Q != null) q.Q = Math.abs(v.Q) * U;
      if (v.P != null) q.P = v.P / 1000;
      if (q.R == null || q.Z == null) { if (!this._cycWarn) { this._cycWarn = true; this.msg('alarm', 'PS', 'Canned cycle without R or Z'); } return; }
      const reps = v.K != null ? Math.round(v.K) : v.L != null ? Math.round(v.L) : 1;
      if (v.X == null && v.Y == null && v.Z == null && v.R == null && reps === 1) return;
      for (let k = 0; k < reps; k++) {
        const t = this.pos.slice();
        for (const [L, i] of [['X', 0], ['Y', 1]]) if (v[L] != null) t[i] = this.abs ? v[L] * U + o[i] : this.pos[i] + v[L] * U;
        if (v.B != null) t[3] = this.bTarget(v.B, o[3], this.abs);
        if (this.firstMoveAfterTC) this.firstMoveAfterTC = false;
        this.lineTo(t, 'R');                                             // position over the hole
        const at = z => { const p = this.pos.slice(); p[2] = z; return p; };
        this.lineTo(at(q.R), 'R');
        const c = this.cycle, back = this.retR ? q.R : Math.max(q.initZ, q.R);
        if ((c === 83 || c === 73) && q.Q) {
          let z = q.R; const clr = 0.5;                                  // parameter 5114/5115 retract amount, typical
          while (z - q.Q > q.Z + 1e-9) {
            z -= q.Q; this.lineTo(at(z), 'F', { cyc: c });
            if (c === 83) { this.lineTo(at(q.R), 'R'); this.lineTo(at(z + clr), 'R'); } else this.lineTo(at(z + clr), 'R');
          }
          this.lineTo(at(q.Z), 'F', { cyc: c });
        } else this.lineTo(at(q.Z), 'F', { cyc: c });
        if (q.P && (c === 82 || c === 89 || c === 84 || c === 74 || c === 76)) this.event({ k: 'DW', d: q.P });
        if (c === 84 || c === 74 || c === 85 || c === 89) { this.lineTo(at(q.R), 'F', { cyc: c, out: 1 }); if (back > q.R) this.lineTo(at(back), 'R'); }
        else this.lineTo(at(back), 'R');
      }
    }

    // ---------------------------------------------------------------- what the machine's own macros do
    toolChange() {
      // O9001 (TOOL CHANGE-NH45BA00 STD.):  G91 G30 Z0.  /  G91 G30 X0. Y0. M222 M19  /  M06
      if (this.cOn) { this.cFlush(); this.cResync = true; }
      const next = this.tSel;
      if (next === this.tool) { this.msg('info', 'M6', `M6 with T${next} already in the spindle`); }
      const n0 = this.moves.length;
      const z = this.pos.slice(); z[2] = this.tc[2]; this.lineTo(z, 'R', { ref: 30 });
      const xy = this.pos.slice(); xy[0] = this.tc[0]; xy[1] = this.tc[1]; this.lineTo(xy, 'R', { ref: 30 });
      this.spin = 0;
      const from = this.tool; this.tool = next;
      // Instruction Manual p.324, NHP 5000: chip-to-chip 2.8 s (<8 kg tool; 3.2 s over 8 kg), tool-to-tool 0.9 s.
      // The G30 rapids above are timed on their own, so the swap gets what is left of 2.8 s, never under 0.9 s.
      let g30 = 0; for (let i = n0; i < this.moves.length; i++) g30 += this.moves[i].d || 0;
      this.event({ k: 'TC', from, to: next, d: Math.max(0.9, 2.8 - g30) });
      if (!this.toolsUsed.has(next)) this.toolsUsed.set(next, { first: this.moves.length - 1 });
      this.firstMoveAfterTC = true; this._noSpin = null;
      if (this.tlo && this.hNum !== next) { /* G43 of the previous tool stays active until the next G43 */ }
    }
    palletChange() {
      // O9021 (PALLET CHANGE-NH45BA16):  G91 G30 X0. Y0. Z0. M19  /  G91 G28 B0.  /  APC up, turn 180, down
      if (this.cOn) { this.cFlush(); this.cResync = true; }
      const t = this.pos.slice(); t[0] = this.tc[0]; t[1] = this.tc[1]; t[2] = this.tc[2]; this.lineTo(t, 'R', { ref: 30 });
      const b = this.pos.slice(), cur = this.mb(b[3]); b[3] = b[3] - (cur > 180 ? cur - 360 : cur); this.lineTo(b, 'R', { ref: 28 });
      this.spin = 0; this.coolant = 0;
      this.pallet = this.pallet === 1 ? 2 : 1;
      this.event({ k: 'PC', to: this.pallet, d: 9.0 });   // Instruction Manual p.326: min. pallet change time NHP 5000 = 9 s
    }
  }

  return { Control, splitPrograms, stripComments, Expr, IN };
});
