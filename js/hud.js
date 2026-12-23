// Everything drawn over the world, in plain DOM.
import { THREE, clamp } from './engine.js';
const $ = s => document.querySelector(s), el = (t, c, h) => { const e = document.createElement(t); if (c) e.className = c; if (h !== undefined) e.textContent = h; return e; };
const WN = { rifle: 'Rifle', rpg: 'Rocket launcher', mark: 'Airstrike', pole: 'Lamplighter’s pole', none: '' };
export class HUD {
  constructor(touch) { this.touch = touch; this.v = new THREE.Vector3(); this.t = {}; this.tid = 0; this.root = $('#hud'); this.root.classList.toggle('touch', touch); this.pr = -1; this.last = {}; }
  k(a, b) { return this.touch ? b : a; }
  txt(id, s) { if (this.last[id] === s) return; this.last[id] = s; $(id).textContent = s; }
  on(id, on, c = 'on') { const k = id + c; if (this.last[k] === on) return; this.last[k] = on; $(id).classList.toggle(c, !!on); }
  timed(id, d) { this.on(id, true); this.t[id] = d; }
  reset() { for (const i of ['#goal', '#marker', '#sub', '#whisper', '#title', '#fact', '#loss', '#obit', '#note', '#prompt', '#hold', '#dead', '#card', '#hint', '#toast']) this.on(i, false); this.t = {}; this.pos = null; this.ph = null; this.sky(false); this.weapon(); this.hq = []; }
  show(n) { for (const s of document.querySelectorAll('.screen')) s.classList.toggle('on', s.id === n); document.body.classList.toggle('inmenu', !!n); this.scr = n; }
  hide(b) { this.on('#play', !b); }
  goal(t, p) { if (t) this.txt('#goal span', t); this.on('#goal', !!t); this.pos = t ? p : null; }
  toast(t, d = 4) { this.txt('#toast', t); this.timed('#toast', d); }
  whisper(t, d = 6.5) { this.txt('#whisper', t); this.timed('#whisper', d); }
  sub(t, who, d, p) { if (!this.G.set.subs && p > 1) return; if (this.t['#sub'] > .4 && this.sp > p) return; this.sp = p; this.txt('#sub b', who || ''); this.txt('#sub span', t); this.timed('#sub', d); }
  title(n, a, b) { this.txt('#title i', n); this.txt('#title h2', a); this.txt('#title p', b); this.timed('#title', 6.2); }
  fact(a, b, c) { this.txt('#fact b', a); this.txt('#fact i', b); this.txt('#fact span', c); this.timed('#fact', 7.5); }
  loss(a, b, n) { this.txt('#loss h3', a); this.txt('#loss p', b); this.txt('#loss i', 'Gone'); this.timed('#loss', 7); }
  obit(t) { this.txt('#obit', t); this.timed('#obit', 4.2); }
  note(t, by, n, of) { this.txt('#note p', t); this.txt('#note i', by); this.txt('#note span', `Note ${n} of ${of}`); this.timed('#note', 4 + t.length * .055); }
  card(a, b) { this.txt('#card b', a); this.txt('#card p', b); this.timed('#card', 4.2); }
  prompt(t) { this.on('#prompt', !!t); if (t) this.txt('#prompt span', t); }
  hold(v) { this.on('#hold', v > .01); const q = Math.round(clamp(v) * 100); if (q !== this.hq2) { this.hq2 = q; $('#hold i').style.backgroundSize = `${q}% 100%`; } }
  dead(on) { this.on('#dead', on); }
  hit(a, yaw) { const e = el('div', 'dmg'); e.style.transform = `rotate(${(Math.PI - a + yaw)}rad)`; $('#play').append(e); setTimeout(() => e.remove(), 900); }
  mark(kill) { const e = $('#cross'); e.classList.remove('hit', 'kill'); void e.offsetWidth; e.classList.add(kill ? 'kill' : 'hit'); }
  weapon() { const G = this.G, P = G.player; if (!P) return; const w = P.flag ? 'White cloth' : WN[P.weapon]; this.txt('#weapon b', w || ''); this.txt('#weapon span', P.flag || P.weapon === 'pole' || P.weapon === 'none' ? '' : P.weapon === 'mark' ? (G.free ? '∞' : `${G.markN ?? 0} left`) : `${P.ammo[P.weapon]} / ${P.res[P.weapon] > 900 ? '∞' : P.res[P.weapon]}`); const gun = !P.flag && /rifle|rpg/.test(P.weapon); this.on('#cross', gun, 'gun'); this.on('#scope', P.weapon === 'mark' && !P.flag && !G.cineOn); document.body.classList.toggle('armed', P.have.some(k => /rifle|rpg|mark/.test(k))); document.body.classList.toggle('noflag', !!G.noFlag); }
  hint(k) { const T = { move: ['WASD to walk, mouse to look, Shift to run. E lights a lamp.', 'Left thumb walks, right thumb looks. Tap the lamp button to light a lamp.'], talk: ['Walk up to anyone and press E to say good evening.', 'Walk up to anyone and tap the button to say good evening.'], flag: ['Press F to raise your white cloth. Step in between them. Hold still.', 'Tap the cloth button. Step in between them. Hold still.'], gun: ['Click to fire, right click to aim, R to reload. F still raises the white cloth.', 'Tap fire. The cloth button still works, any time.'], rpg: ['Press 1 and 2 to change weapons. Keep your distance when you fire.', 'Tap the weapon name to change weapons.'], mark: ['Press 3 for the airstrike sight. Click on a building to call it in.', 'Tap the weapon name to reach the airstrike sight, then fire at a building.'] }[k]; if (T && this.t['#title'] > 0) { this.ph = k; return; } if (T) { this.txt('#hint', this.k(...T)); this.timed('#hint', 8.5); } }
  sky(on) { this.on('#sky', on); this.on('#play', !on, 'nosky'); if (on) this.txt('#sky .help', this.k('Move the mouse. Click to release.', 'Drag to move. Tap fire to release.')); }
  over(peace, S, W, notes) {
    this.show('over'); $('#over h2').textContent = peace ? 'A war did not happen' : 'There are no victors'; $('#over .lead').textContent = peace ? 'You stood in the way, and nobody fired. This is the only version of the story where everyone goes home.' : 'The city is dark, and the people who are left are sharing one flame. It did not have to go this way. It never does.'; const t = $('#over dl'); t.textContent = ''; const L = S.lost.filter(n => !/walls|gates|minarets|riwaq|qanatir|kas/.test(n)).length;
    for (const [a, b] of peace ? [['Homes destroyed', 0], ['Landmarks lost', 0], ['People killed', 0], ['Gunmen who went home', S.quit], ['Lamps lit', 'all of them'], ['Notes found', `${notes} / 12`]] : [['Homes destroyed', W.houses], ['Landmarks lost', L], ['Gang members killed', S.kills + S.gang], ['Killed by you', S.kills], ['Neighbours killed', S.civ], ['Laid down their weapon', S.quit], ['Notes found', `${notes} / 12`]]) { t.append(el('dt', '', a), el('dd', '', String(b))); }
    $('#over .tip').textContent = peace ? 'Nobody will write a song about this evening. It was the best one.' : 'Next time, when the two gangs step out into the street, stand between them with the white cloth.'; $('#rebuild').hidden = peace;
  }
  update(dt) { const wk = this.G.player && this.G.player.weapon + this.G.player.flag + this.G.markN; if (wk !== this.wk) { this.wk = wk; this.weapon(); }
    const G = this.G, P = G.player; if (this.ph && !this.t['#title']) { const k = this.ph; this.ph = null; this.hint(k); } for (const k in this.t) { this.t[k] -= dt; if (this.t[k] <= 0) { delete this.t[k]; this.on(k, false); } } const l = Math.round(G.light * 100); if (l !== this.last.l) { this.last.l = l; $('#light i').style.transform = `scaleX(${l / 100})`; } const h = Math.round(P.hp); if (h !== this.last.h) { this.last.h = h; $('#hp i').style.transform = `scaleX(${h / 100})`; this.on('#hp', h < 99); }
    if (this.pos && !G.cineOn && !G.sky) { const v = this.v.copy(this.pos).project(G.eng.camera), W = innerWidth, H = innerHeight, b = v.z > 1; let x = v.x, y = v.y; if (b) { x = -x; y = -.8; } const m = Math.max(Math.abs(x) / .86, Math.abs(y) / .74); if (m > 1 || b) { const k = Math.max(m, b ? 1 : 0) || 1; x /= k; y /= k; } const d = Math.round(this.pos.distanceTo(G.eye)); $('#marker').style.transform = `translate(${(x * .5 + .5) * W}px,${(.5 - y * .5) * H}px)`; this.txt('#marker span', d + ' m'); this.on('#marker', d > 2); } else this.on('#marker', false);
    if (G.sky) { const s = G.sky; this.txt('#sky .n', `RELEASES LEFT  ${s.n}`); this.txt('#sky .alt', `ALT 4800   ${Math.floor(s.t / 60)}:${String(Math.floor(s.t % 60)).padStart(2, '0')}`); const near = G.crowd.agents.filter(a => a.alive && Math.hypot(a.pos.x - s.at?.x, a.pos.z - s.at?.z) < 27).length; this.txt('#sky .ppl', `UNKNOWN PERSONS IN VIEW  ${near}`); s.T.forEach((t, i) => { const e = $(`#sky .t${i}`); if (!e) return; const v = this.v.set(t.cx, t.h, t.cz).project(G.eng.camera); e.style.transform = `translate(${(v.x * .5 + .5) * innerWidth}px,${(.5 - v.y * .5) * innerHeight}px)`; e.classList.toggle('done', !!t.down); }); }
    if (P.weapon === 'mark' && !G.cineOn) { if ((this.rg = (this.rg || 0) - dt) < 0) { this.rg = .2; const r = G.world.ray(G.eng.camera.position, P.dir(), 520, 1.2); this.txt('#scope span', r ? `${Math.round(r.t)} m` : '— m'); } }
  }
}
