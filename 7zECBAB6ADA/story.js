(() => {
  'use strict';
  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const rand = (a, b) => a + Math.random() * (b - a);
  const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const easeIO = (t) => t * t * (3 - 2 * t);
  const easeOut = (t) => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const nowS = () => performance.now() / 1000;
  const GLY = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789#$%&@+=<>*/[]{}?!';
  const rch = () => GLY[(Math.random() * GLY.length) | 0];
  const COL = ['#ff2d3f', '#ff646c', '#c51a31', '#ffe1dd', '#8a1022'];

  let overlay = null, cvs = null, ctx = null, whisperEl = null, hintEl = null, soundHintEl = null;
  let W = 0, H = 0, CX = 0, CY = 0, DPR = 1;
  let active = false, stage = 'idle', onDone = null, rafId = 0, lastTs = 0;
  let starState = null, galaxyState = null, codeStar = null, heartState = null, waveState = null, textState = null;
  let bursts = [], bgStars = [];
  let clickResolve = null, scriptDone = false;

  const getBridge = () => window.KiraApp;
  function enableAudio() {
    const b = getBridge();
    if (!b || !b.enableAudio) return;
    const a = b.getAudio ? b.getAudio() : null;
    if (!a || !a.started) b.enableAudio();
  }
  function getAudio() {
    const b = getBridge();
    return b && b.getAudio ? b.getAudio() : null;
  }

  function makeGlow(r, g, b) {
    const s = 64, c = document.createElement('canvas'); c.width = c.height = s;
    const x = c.getContext('2d'), h = s / 2, gr = x.createRadialGradient(h, h, 0, h, h, h);
    gr.addColorStop(0, 'rgba(255,255,255,.95)');
    gr.addColorStop(.13, `rgba(${r},${g},${b},.95)`);
    gr.addColorStop(.42, `rgba(${r},${g},${b},.34)`);
    gr.addColorStop(1, `rgba(${r},${g},${b},0)`);
    x.fillStyle = gr; x.fillRect(0, 0, s, s); return c;
  }
  const GLOWS = [makeGlow(255, 46, 64), makeGlow(224, 22, 48), makeGlow(160, 16, 40), makeGlow(255, 200, 204)];
  function makeOrb(r, g, b) {
    const s = 48, c = document.createElement('canvas'); c.width = c.height = s;
    const x = c.getContext('2d'), cx0 = s * .43, cy0 = s * .4, rad = s * .5;
    const gr = x.createRadialGradient(cx0, cy0, 0, s / 2, s / 2, rad);
    gr.addColorStop(0, 'rgba(255,255,255,.98)');
    gr.addColorStop(.16, `rgba(${r},${g},${b},.94)`);
    gr.addColorStop(.46, `rgba(${r},${g},${b},.34)`);
    gr.addColorStop(1, `rgba(${r},${g},${b},0)`);
    x.fillStyle = gr; x.fillRect(0, 0, s, s); return c;
  }
  const ORBS = [makeOrb(255, 78, 96), makeOrb(255, 46, 68), makeOrb(255, 196, 204), makeOrb(188, 20, 44)];
  function dot(x, y, r, a, ci) {
    if (a <= .004 || r <= .2) return;
    ctx.globalAlpha = clamp(a, 0, 1);
    const s = r * 4.6;
    ctx.drawImage(GLOWS[ci & 3], x - s / 2, y - s / 2, s, s);
  }
  function glyph(ch, x, y, px, a, ci) {
    if (a <= .008) return;
    ctx.globalAlpha = clamp(a, 0, 1);
    ctx.font = `bold ${Math.max(6, Math.round(px))}px Consolas,"Courier New",monospace`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = COL[ci % COL.length];
    ctx.fillText(ch, x, y);
  }

  function ensureDOM() {
    if (overlay) return;
    const st = document.createElement('style');
    st.textContent = `#story{position:fixed;inset:0;z-index:80;background:#000;opacity:1;transition:opacity 1.3s ease;overflow:hidden;cursor:pointer;touch-action:none;-webkit-tap-highlight-color:transparent}
#story.fade{opacity:0;pointer-events:none}
#story canvas{position:absolute;inset:0;width:100%;height:100%;display:block}
#whisper{position:absolute;left:clamp(18px,4vw,56px);bottom:clamp(24px,7vh,66px);max-width:min(74vw,560px);font-family:Georgia,"Times New Roman",serif;font-style:italic;font-size:clamp(15px,2vw,22px);line-height:1.5;letter-spacing:.02em;color:#ffb6bd;text-shadow:0 0 10px rgba(255,50,75,.8),0 0 28px rgba(255,25,55,.4);opacity:0;transition:opacity .35s ease;white-space:pre-wrap;pointer-events:none;z-index:2}
#whisper.on{opacity:.94}
#storyHint{position:absolute;left:50%;top:calc(50% + min(16vh,140px));transform:translateX(-50%);font-family:Consolas,"Courier New",monospace;font-size:clamp(11px,1.3vw,14px);letter-spacing:.14em;color:rgba(255,105,116,.85);text-shadow:0 0 10px rgba(255,40,62,.55);opacity:0;transition:opacity .25s;pointer-events:none;white-space:nowrap;z-index:2}
#storyHint.on{opacity:1}
#storySoundHint{position:absolute;right:clamp(14px,3vw,36px);bottom:clamp(18px,4vh,32px);font-family:Consolas,"Courier New",monospace;font-size:11px;letter-spacing:.12em;color:rgba(255,95,110,.55);opacity:0;transition:opacity .4s;pointer-events:none;z-index:2}
#storySoundHint.on{opacity:.9}`;
    document.head.appendChild(st);
    overlay = document.createElement('div'); overlay.id = 'story';
    cvs = document.createElement('canvas'); overlay.appendChild(cvs);
    whisperEl = document.createElement('div'); whisperEl.id = 'whisper'; overlay.appendChild(whisperEl);
    hintEl = document.createElement('div'); hintEl.id = 'storyHint'; overlay.appendChild(hintEl);
    soundHintEl = document.createElement('div'); soundHintEl.id = 'storySoundHint';
    soundHintEl.textContent = 'нажми, чтобы включить звук'; overlay.appendChild(soundHintEl);
    document.body.appendChild(overlay);
    ctx = cvs.getContext('2d');
    overlay.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('resize', onResize);
    soundHintEl.classList.add('on');
  }

  function typeWhisper(text, ms = 30) {
    return new Promise((res) => {
      whisperEl.textContent = ''; whisperEl.classList.add('on');
      const a = Array.from(text); let i = 0;
      const iv = setInterval(() => {
        i++; whisperEl.textContent = a.slice(0, i).join('');
        if (i >= a.length) { clearInterval(iv); res(); }
      }, ms);
    });
  }
  async function say(text, hold = 1800) {
    await typeWhisper(text);
    await wait(Math.round(hold * 1.45));
    whisperEl.classList.remove('on');
    await wait(420);
  }
  function hideWhisper() { whisperEl.classList.remove('on'); }

  function makeBg() {
    const n = Math.min(W, H) < 560 ? 46 : 86;
    bgStars = Array.from({ length: n }, () => {
      const z = rand(.32, 1);
      return {
        x: Math.random(), y: Math.random(), z,
        r: rand(.75, 2.2) * (.6 + z * .75),
        a: rand(.2, .58) * (.55 + z * .5),
        ph: rand(0, TAU), sp: rand(.5, 1.7),
        glyph: Math.random() < .07, ch: rch(), ci: (Math.random() * 4) | 0
      };
    });
  }
  function drawBg(now) {
    const g = ctx.createRadialGradient(CX, CY, 0, CX, CY, Math.max(W, H) * .62);
    g.addColorStop(0, 'rgba(70,5,16,.35)'); g.addColorStop(.55, 'rgba(28,2,8,.2)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    ctx.globalCompositeOperation = 'lighter';
    for (const s of bgStars) {
      const a = s.a * (.58 + .42 * Math.sin(now * s.sp + s.ph));
      const x = s.x * W + Math.sin(now * .17 + s.ph) * 2.2 * s.z;
      const y = s.y * H + Math.cos(now * .14 + s.ph) * 1.8 * s.z;
      if (s.glyph) glyph(s.ch, x, y, 8 + s.z * 2, a * .55, 2);
      else {
        const sz = s.r * 7.4;
        ctx.globalAlpha = clamp(a * 1.15, 0, 1);
        ctx.drawImage(ORBS[s.ci], x - sz / 2, y - sz / 2, sz, sz);
      }
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }

  // ─── звезда ───
  function traceStar4(x, y, r, waist) {
    const w = r * waist;
    ctx.beginPath();
    ctx.moveTo(x, y - r);
    ctx.quadraticCurveTo(x + w, y - w, x + r * .9, y);
    ctx.quadraticCurveTo(x + w, y + w, x, y + r);
    ctx.quadraticCurveTo(x - w, y + w, x - r * .9, y);
    ctx.quadraticCurveTo(x - w, y - w, x, y - r);
    ctx.closePath();
  }
  function drawStar(now) {
    const baseR = clamp(Math.min(W, H) * .072, 25, 50);
    const kick = starState ? starState.kick : 0;
    const eng = starState ? clamp(starState.energy || 0, 0, 1) : 0;
    const R = baseR * (.95 + .05 * Math.sin(now * 2.2) + kick * .16);
    const x = CX, y = CY;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const halo = ctx.createRadialGradient(x, y, 0, x, y, R * (4.6 + eng * 1.1));
    halo.addColorStop(0, `rgba(255,195,200,${.34 + .28 * kick + .12 * eng})`);
    halo.addColorStop(.22, `rgba(255,55,80,${.3 + .22 * kick + .12 * eng})`);
    halo.addColorStop(.58, 'rgba(170,14,40,.15)');
    halo.addColorStop(1, 'rgba(120,5,25,0)');
    ctx.fillStyle = halo; ctx.fillRect(x - R * 5.8, y - R * 5.8, R * 11.6, R * 11.6);

    // энергия частиц вокруг звезды — растёт с каждым тапом
    if (eng > .015) {
      const ringR = R * (1.55 + .38 * eng);
      const eg = ctx.createRadialGradient(x, y, R * .55, x, y, ringR * 1.55);
      eg.addColorStop(0, 'rgba(255,120,135,0)');
      eg.addColorStop(.55, `rgba(255,65,90,${.07 * eng})`);
      eg.addColorStop(.82, `rgba(255,130,142,${.18 * eng})`);
      eg.addColorStop(1, 'rgba(255,50,75,0)');
      ctx.fillStyle = eg; ctx.beginPath(); ctx.arc(x, y, ringR * 1.55, 0, TAU); ctx.fill();
      for (let k = 0; k < 2; k++) {
        ctx.beginPath();
        const a0 = now * (.75 + eng * 1.9) + k * Math.PI;
        for (let j = 0; j <= 48; j++) {
          const t = j / 48, a = a0 + t * 1.72;
          const rr = ringR * (1 + .075 * Math.sin(t * 9 + now * 3 + k));
          const px = x + Math.cos(a) * rr, py = y + Math.sin(a) * rr * (.8 + .1 * Math.sin(a * 2 + now));
          if (j === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
        ctx.strokeStyle = `rgba(255,${140 - k * 32},${155 - k * 32},${.15 + .34 * eng})`;
        ctx.lineWidth = 1.3 + 1.3 * eng;
        ctx.shadowColor = 'rgba(255,50,80,.85)'; ctx.shadowBlur = 11;
        ctx.stroke(); ctx.shadowBlur = 0;
      }
    }
    const nOrb = Math.floor(eng * 38) + (eng > 0 ? 4 : 0);
    for (let i = 0; i < nOrb; i++) {
      const s = (i * 0.6180339) % 1;
      const dir = i % 2 ? 1 : -1;
      const a = now * (.65 + eng * 2.2) * dir + i * 2.399;
      const rr = R * (1.28 + .82 * s + .07 * Math.sin(now * 2.4 + i));
      const yy = rr * (.72 + .18 * s);
      const px = x + Math.cos(a) * rr, py = y + Math.sin(a) * yy;
      const ta = a + dir * .24;
      const tx = x + Math.cos(ta) * rr, ty = y + Math.sin(ta) * yy;
      ctx.strokeStyle = `rgba(255,95,118,${.12 + .26 * eng})`;
      ctx.lineWidth = .75 + .85 * eng;
      ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(px, py); ctx.stroke();
      dot(px, py, baseR * (.06 + .05 * s), .42 + .42 * eng, i % 4);
    }
    for (let i = 0; i < 7; i++) {
      const a = now * .24 + i * TAU / 7, rr = R * (1.75 + .25 * Math.sin(now * 1.6 + i));
      dot(x + Math.cos(a) * rr, y + Math.sin(a) * rr, baseR * .055, .55 + .2 * Math.sin(now * 2 + i), 3);
    }

    // объёмная звезда: задние слои, грани, блик и сфера в центре
    const ang = now * .65;
    const gr = ctx.createLinearGradient(x - Math.cos(ang) * R, y - Math.sin(ang) * R, x + Math.cos(ang) * R, y + Math.sin(ang) * R);
    gr.addColorStop(0, '#fff1f2'); gr.addColorStop(.25, '#ff7d88'); gr.addColorStop(.55, '#ff243d');
    gr.addColorStop(.8, '#a00f25'); gr.addColorStop(1, '#ff5a6a');
    const rot = Math.sin(now * .34) * .09;
    for (let l = 3; l >= 1; l--) {
      ctx.save();
      ctx.translate(x + l * R * .035, y + l * R * .05);
      ctx.rotate(rot + l * .04);
      traceStar4(0, 0, R * (1 - l * .025), .2);
      ctx.fillStyle = `rgba(84,4,20,${.36 - l * .05})`;
      ctx.fill();
      ctx.restore();
    }
    ctx.save();
    ctx.translate(x, y); ctx.rotate(rot);
    traceStar4(0, 0, R, .2);
    ctx.shadowColor = 'rgba(255,50,75,.95)'; ctx.shadowBlur = R * .85;
    ctx.fillStyle = gr; ctx.fill();
    ctx.shadowBlur = 0;
    ctx.save(); traceStar4(0, 0, R, .2); ctx.clip();
    const fg = ctx.createLinearGradient(-R, -R, R, R);
    fg.addColorStop(0, 'rgba(255,255,255,.62)');
    fg.addColorStop(.42, 'rgba(255,170,180,.12)');
    fg.addColorStop(.62, 'rgba(40,0,10,.06)');
    fg.addColorStop(1, 'rgba(20,0,8,.5)');
    ctx.fillStyle = fg; ctx.fillRect(-R * 1.6, -R * 1.6, R * 3.2, R * 3.2);
    ctx.restore();
    ctx.rotate(Math.PI / 4);
    ctx.save(); ctx.translate(-R * .04, -R * .035);
    traceStar4(0, 0, R * .44, .18);
    ctx.fillStyle = 'rgba(255,232,236,.92)'; ctx.fill();
    ctx.restore();
    const core = ctx.createRadialGradient(-R * .1, -R * .12, 0, 0, 0, R * .64);
    core.addColorStop(0, 'rgba(255,255,255,.98)'); core.addColorStop(.32, 'rgba(255,198,206,.72)');
    core.addColorStop(.7, 'rgba(255,70,95,.2)'); core.addColorStop(1, 'rgba(255,60,80,0)');
    ctx.fillStyle = core; ctx.fillRect(-R * .72, -R * .72, R * 1.44, R * 1.44);
    ctx.restore();
    ctx.restore();
  }
  function updateHint() {
    if (!starState) return;
    hintEl.textContent = 'быстро нажимай на звезду · ' + starState.clicks + ' / 15';
  }
  function spawnBurst(x, y, n, big) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU, sp = big ? rand(80, 420) : rand(30, 160);
      bursts.push({
        x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - (big ? 20 : 0),
        life: 0, max: big ? rand(.5, 1.2) : rand(.3, .7),
        size: big ? rand(.8, 2) : rand(.4, 1), ci: (Math.random() * 4) | 0,
        glyph: Math.random() < (big ? .35 : .15), ch: rch()
      });
    }
  }
  function updateBursts(dt, now) {
    for (let i = bursts.length - 1; i >= 0; i--) {
      const b = bursts[i]; b.life += dt;
      if (b.life >= b.max) { bursts.splice(i, 1); continue; }
      b.x += b.vx * dt; b.y += b.vy * dt; b.vx *= Math.exp(-1.6 * dt); b.vy *= Math.exp(-1.6 * dt);
      const a = (1 - b.life / b.max) * .9;
      if (b.glyph) glyph(b.ch, b.x, b.y, 8 + b.size * 3, a, 0);
      else dot(b.x, b.y, b.size, a, b.ci);
    }
  }
  // ─── галактика ───
  const galR = () => Math.min(W * (Math.min(W, H) < 560 ? .58 : .56), H * .50, 470);
  function makeGalaxy(now) {
    const small = Math.min(W, H) < 560;
    const N = small ? 720 : 1140;
    const parts = [];
    for (let i = 0; i < N; i++) {
      const core = Math.random() < .14;
      const arm = (Math.random() * 3) | 0;
      const rn = core ? Math.pow(Math.random(), .82) * .2 : .08 + .92 * Math.pow(Math.random(), .56);
      const a0 = core
        ? Math.random() * TAU
        : arm * TAU / 3 + rn * 8.4 + rand(-.085, .085) * (1 - rn * .3);
      parts.push({ rn, a0, glyph: Math.random() < .32, ch: rch(), size: rand(.007, .017), ci: (Math.random() * 5) | 0, tw: rand(0, TAU), twS: rand(.7, 2.2), speed: rand(.82, 1.2), yOff: rand(-.045, .045) });
    }
    galaxyState = { parts, start: now };
    spawnBurst(CX, CY, 74, true);
  }
  function bez(p0, p1, p2, p3, t) {
    const u = 1 - t, a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t;
    return [a * p0[0] + b * p1[0] + c * p2[0] + d * p3[0], a * p0[1] + b * p1[1] + c * p2[1] + d * p3[1]];
  }
  function galCenterY(now) {
    const p = heartState ? easeIO(clamp((now - heartState.start) / 2.4, 0, 1)) : 0;
    return CY + H * .20 * p;
  }
  function drawBlackHole(x, y, Rg, now, alpha) {
    if (alpha <= .015) return;
    const r = Math.max(15, Rg * .11);
    const tilt = -.18;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const hg = ctx.createRadialGradient(x, y, r * .5, x, y, r * 3.8);
    hg.addColorStop(0, `rgba(255,196,146,${.42 * alpha})`);
    hg.addColorStop(.26, `rgba(255,92,70,${.3 * alpha})`);
    hg.addColorStop(.64, `rgba(190,25,45,${.12 * alpha})`);
    hg.addColorStop(1, 'rgba(100,5,20,0)');
    ctx.fillStyle = hg; ctx.beginPath(); ctx.arc(x, y, r * 3.8, 0, TAU); ctx.fill();
    const rr = r * 2.85, rrY = rr * .3;
    for (let k = 0; k < 3; k++) {
      ctx.beginPath();
      ctx.ellipse(x, y, rr * (1 - k * .12), rrY * (1 - k * .14), tilt, Math.PI * 1.02, Math.PI * 1.98);
      ctx.strokeStyle = k === 0 ? `rgba(255,122,82,${.42 * alpha})` : k === 1 ? `rgba(255,200,152,${.38 * alpha})` : `rgba(255,62,72,${.3 * alpha})`;
      ctx.lineWidth = r * (.22 - k * .045);
      ctx.shadowColor = 'rgba(255,80,60,.85)'; ctx.shadowBlur = 16; ctx.stroke();
    }
    ctx.shadowBlur = 0;
    // горизонт событий
    ctx.globalCompositeOperation = 'source-over';
    const sg = ctx.createRadialGradient(x - r * .18, y - r * .2, 0, x, y, r * 1.36);
    sg.addColorStop(0, 'rgba(0,0,0,1)'); sg.addColorStop(.6, 'rgba(0,0,0,1)');
    sg.addColorStop(.82, 'rgba(16,0,4,.98)'); sg.addColorStop(.93, 'rgba(84,12,10,.5)'); sg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = sg; ctx.beginPath(); ctx.arc(x, y, r * 1.36, 0, TAU); ctx.fill();
    // фотонное кольцо
    ctx.globalCompositeOperation = 'lighter';
    ctx.beginPath(); ctx.arc(x, y, r * 1.06, 0, TAU);
    ctx.strokeStyle = `rgba(255,216,174,${.85 * alpha})`;
    ctx.lineWidth = Math.max(1.2, r * .085);
    ctx.shadowColor = 'rgba(255,110,70,.95)'; ctx.shadowBlur = 18; ctx.stroke(); ctx.shadowBlur = 0;
    ctx.beginPath(); ctx.arc(x, y, r * 1.4, Math.PI * 1.1, Math.PI * 1.9);
    ctx.strokeStyle = `rgba(255,174,124,${.36 * alpha})`; ctx.lineWidth = Math.max(1, r * .06); ctx.stroke();
    ctx.beginPath(); ctx.arc(x, y, r * 1.36, Math.PI * .1, Math.PI * .9);
    ctx.strokeStyle = `rgba(255,112,82,${.26 * alpha})`; ctx.lineWidth = Math.max(1, r * .07); ctx.stroke();
    // вращающиеся горячие сгустки и передняя дуга диска
    const spin = now * .9;
    for (let k = 0; k < 5; k++) {
      const a0 = spin + k * TAU / 5;
      ctx.beginPath(); ctx.ellipse(x, y, rr * .92, rrY * .9, tilt, a0, a0 + .52);
      ctx.strokeStyle = `rgba(255,${168 - k * 18},${108 - k * 10},${(.28 + .12 * Math.sin(now * 2 + k)) * alpha})`;
      ctx.lineWidth = r * .15; ctx.lineCap = 'round'; ctx.stroke();
    }
    ctx.beginPath(); ctx.ellipse(x, y, rr * .98, rrY * .96, tilt, Math.PI * .08, Math.PI * .92);
    ctx.strokeStyle = `rgba(255,192,138,${.42 * alpha})`;
    ctx.lineWidth = r * .14; ctx.shadowColor = 'rgba(255,90,60,.8)'; ctx.shadowBlur = 12; ctx.stroke(); ctx.shadowBlur = 0;
    ctx.restore();
  }
  function drawGalaxy(now) {
    const G = galaxyState; if (!G) return;
    const Rg = galR(), age = now - G.start, form = easeOut(age / 1.6);
    const hf = heartState ? easeIO(clamp((now - heartState.start) / 2.2, 0, 1)) : 0;
    const alpha = (1 - .8 * hf) * (textState ? .55 : 1);
    const gcx = CX, gcy = galCenterY(now), tilt = -.14, sq = .34;
    const ct = Math.cos(tilt), st = Math.sin(tilt), rot = age * .15;
    const gl = ctx.createRadialGradient(gcx, gcy, 0, gcx, gcy, Rg * .7);
    gl.addColorStop(0, `rgba(255,180,185,${.46 * alpha})`);
    gl.addColorStop(.22, `rgba(255,48,70,${.4 * alpha})`);
    gl.addColorStop(.6, `rgba(160,12,36,${.16 * alpha})`);
    gl.addColorStop(1, 'rgba(90,4,20,0)');
    ctx.fillStyle = gl; ctx.fillRect(gcx - Rg, gcy - Rg, Rg * 2, Rg * 2);
    if (age < 1.8) {
      const p = clamp(age / 1.8, 0, 1);
      ctx.globalAlpha = (1 - p) * .5; ctx.strokeStyle = '#ff9aa2'; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.ellipse(gcx, gcy, Rg * (.25 + p * 1.3), Rg * (.12 + p * .55), 0, 0, TAU); ctx.stroke();
      ctx.globalAlpha = 1;
    }
    for (const p of G.parts) {
      const spin = rot * p.speed * (1.4 / (.45 + p.rn));
      const ang = p.a0 + spin + (1 - form) * 2.6;
      const rad = Rg * p.rn * form;
      const lx = Math.cos(ang) * rad, ly = Math.sin(ang) * rad * sq + p.yOff * Rg;
      const x = gcx + lx * ct - ly * st, y = gcy + lx * st + ly * ct;
      const depth = .5 + .5 * Math.sin(ang);
      const tw = .7 + .3 * Math.sin(now * p.twS + p.tw);
      const a = (.2 + .8 * depth) * alpha * tw * form;
      if (p.glyph) glyph(p.ch, x, y, clamp(Rg * .029 + p.size * 190, 7, 12), a, p.ci);
      else dot(x, y, clamp(Rg * .012 * (p.size * 85 + .42), .65, 3.3) * (.7 + .55 * depth), a, p.ci);
    }
    drawBlackHole(gcx, gcy, Rg, now, form * alpha);
  }

  // ─── звезда из кода ───
  function spawnCodeStar() {
    const Rg = galR();
    const n = Math.min(W, H) < 560 ? 110 : 160;
    const pts = [];
    for (let i = 0; i < n; i++) {
      const th = Math.random() * TAU;
      const lobe = Math.pow(Math.abs(Math.cos(2 * th)), 2.2);
      const rr = Math.pow(Math.random(), .55) * (.12 + .88 * lobe);
      pts.push({ dx: Math.cos(th) * rr, dy: Math.sin(th) * rr, glyph: Math.random() < .78, ch: rch(), size: rand(.55, 1), ci: (Math.random() * 5) | 0, tw: rand(0, TAU), twS: rand(1, 2.5) });
    }
    codeStar = { pts, start: nowS(), cx: CX, cy: CY - Rg * .58, R: clamp(Rg * .22, 28, 60) };
  }
  function drawCodeStar(now) {
    if (!codeStar) return;
    const age = now - codeStar.start, grow = easeOut(age / 1.2);
    const fade = heartState ? 1 - easeIO(clamp((now - heartState.start) / 1.5, 0, 1)) : 1;
    if (fade <= .01) return;
    const R = codeStar.R * (.25 + .75 * grow);
    const x = codeStar.cx, y = codeStar.cy, a0 = now * .35;
    const gl = ctx.createRadialGradient(x, y, 0, x, y, R * 2.4);
    gl.addColorStop(0, `rgba(255,185,190,${.42 * grow * fade})`);
    gl.addColorStop(.3, `rgba(255,45,68,${.32 * grow * fade})`);
    gl.addColorStop(1, 'rgba(140,8,30,0)');
    ctx.fillStyle = gl; ctx.fillRect(x - R * 2.4, y - R * 2.4, R * 4.8, R * 4.8);
    const pulse = 1 + .06 * Math.sin(now * 2.3), ca = Math.cos(a0), sa = Math.sin(a0);
    for (const p of codeStar.pts) {
      const rx = p.dx * ca - p.dy * sa, ry = p.dx * sa + p.dy * ca;
      const px = x + rx * R * pulse, py = y + ry * R * pulse;
      const tw = .65 + .35 * Math.sin(now * p.twS + p.tw);
      const a = grow * fade * tw * (.55 + .45 * (1 - Math.abs(p.dx)));
      if (p.glyph) glyph(p.ch, px, py, clamp(R * .1 * p.size, 7, 13), a, p.ci);
      else dot(px, py, R * .016 * p.size, a, p.ci);
    }
    ctx.save(); ctx.translate(x, y); ctx.globalCompositeOperation = 'lighter';
    traceStar4(0, 0, R * .55 * pulse, .18);
    ctx.fillStyle = `rgba(255,235,237,${.75 * grow * fade})`; ctx.fill();
    ctx.restore();
  }

  // ─── 3D-сердце из кода ───
  function buildHeart3D(n) {
    const pts = [];
    for (let i = 0; i < n; i++) {
      const t = Math.random() * TAU, s = Math.sin(t);
      const bx = 16 * s * s * s;
      const by = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
      const r = Math.sqrt(Math.random());
      const x = (bx / 16) * r, y = ((by + 2.6) / 16) * r;
      const zmax = .42 * Math.sqrt(Math.max(0, 1 - r * r));
      const z = Math.random() < .6 ? (Math.random() < .5 ? 1 : -1) * zmax : rand(-1, 1) * zmax * .85;
      pts.push({ x, y, z, glyph: Math.random() < .62, ch: rch(), size: rand(.7, 1.3), ci: (Math.random() * 5) | 0, tw: rand(0, TAU), twS: rand(.8, 2.2), next: 0 });
    }
    return pts;
  }
  function heartCenter() { return { x: CX, y: H * .26 }; }
  function heartScale() { return Math.min(W * .38, H * .25, 240); }
  function startHeartPhase() {
    const n = Math.min(W, H) < 560 ? 600 : 900;
    heartState = { pts: buildHeart3D(n), start: nowS() };
  }
  function heartProject(now) {
    const S = heartScale() * (1 + .022 * Math.sin(now * 2.4));
    const ang = .4 + (now - heartState.start) * .55;
    return { S, ca: Math.cos(ang), sa: Math.sin(ang) };
  }
  function drawHeart(now) {
    const Hs = heartState; if (!Hs) return;
    const age = now - Hs.start, form = easeIO(clamp(age / 2.5, 0, 1));
    const { S, ca, sa } = heartProject(now);
    const Rg = galR();
    const HC = heartCenter();
    const gl = ctx.createRadialGradient(HC.x, HC.y, 0, HC.x, HC.y, S * 1.8);
    gl.addColorStop(0, `rgba(255,95,110,${.22 * form})`);
    gl.addColorStop(.5, `rgba(190,20,46,${.1 * form})`);
    gl.addColorStop(1, 'rgba(80,4,18,0)');
    ctx.fillStyle = gl; ctx.fillRect(HC.x - S * 1.8, HC.y - S * 1.8, S * 3.6, S * 3.6);
    const csx = codeStar ? codeStar.cx : HC.x, csy = codeStar ? codeStar.cy : CY - Rg * .58;
    const r0 = Math.hypot(csx - HC.x, csy - HC.y), th0 = Math.atan2(csy - HC.y, csx - HC.x);
    for (const p of Hs.pts) {
      const xr = p.x * ca + p.z * sa, zr = -p.x * sa + p.z * ca, yr = p.y;
      const per = 1 + zr * .16;
      const tx = HC.x + xr * S * per, ty = HC.y - yr * S * per;
      let x = tx, y = ty;
      if (form < 1) {
        const r1 = Math.hypot(tx - HC.x, ty - HC.y), th1 = Math.atan2(ty - HC.y, tx - HC.x);
        const rr = r0 + (r1 - r0) * form;
        const th = th0 + (th1 - th0) * form + Math.sin(Math.PI * form) * .55 * (p.x >= 0 ? 1 : -1);
        x = HC.x + Math.cos(th) * rr; y = HC.y + Math.sin(th) * rr;
      }
      const front = clamp((zr + .4) / .8, 0, 1);
      const tw = .78 + .22 * Math.sin(now * p.twS + p.tw);
      const a = (.25 + .75 * front) * (.35 + .65 * form) * tw;
      if (p.glyph) {
        if (now > p.next) { p.next = now + rand(.5, 1.6); p.ch = rch(); }
        glyph(p.ch, x, y, clamp(S * .046 * p.size * (.65 + .6 * front), 7, 15), a, p.ci);
      } else dot(x, y, clamp(S * .012 * p.size * (.6 + .8 * front), .6, 3.2), a, p.ci);
    }
  }

  // ─── звуковая волна под голосовое ───
  function startWavePhase() {
    const st = { start: nowS(), analyser: null, mode: 'synthetic', freq: new Uint8Array(128), duration: 7000, ended: false, endAt: 0, fallback: null, voice: null };
    st.done = new Promise((res) => { st.resolve = res; });
    waveState = st;
    const fin = () => {
      if (st.ended) return;
      st.ended = true; st.endAt = nowS();
      if (st.fallback) { clearTimeout(st.fallback); st.fallback = null; }
      const aud = getAudio(); if (aud && aud.bgm) aud.bgm.volume = .3;
      st.resolve();
    };
    st.fallback = setTimeout(fin, 7000);
    try {
      const a = new Audio('voice.mp3'); a.preload = 'auto'; st.voice = a;
      let ok = false;
      a.addEventListener('canplaythrough', () => {
        if (ok) return; ok = true;
        const aud = getAudio();
        if (aud && aud.ctx) {
          try {
            const src = aud.ctx.createMediaElementSource(a);
            const an = aud.ctx.createAnalyser(); an.fftSize = 256; an.smoothingTimeConstant = .82;
            const g = aud.ctx.createGain(); g.gain.value = .9;
            src.connect(an); an.connect(g); g.connect(aud.master || aud.ctx.destination);
            st.analyser = an; st.mode = 'voice'; st.freq = new Uint8Array(an.frequencyBinCount);
          } catch (e) { a.volume = .9; }
        } else a.volume = .9;
        if (aud && aud.bgm) aud.bgm.volume = .07;
        const dur = isFinite(a.duration) && a.duration > 1 ? a.duration * 1000 : 7000;
        st.duration = dur;
        if (st.fallback) clearTimeout(st.fallback);
        st.fallback = setTimeout(fin, Math.min(Math.max(dur + 1500, 5000), 45000));
        a.addEventListener('ended', fin, { once: true });
        a.play().catch(() => {});
      }, { once: true });
      a.addEventListener('error', () => {}, { once: true });
      a.load();
    } catch (e) {}
  }
  function drawWave(now) {
    const Wv = waveState; if (!Wv) return;
    const t = now - Wv.start;
    const fadeOut = Wv.ended ? 1 - smooth(.2, 1.6, now - Wv.endAt) : 1;
    if (fadeOut <= .01) return;
    const al = smooth(0, .7, t) * fadeOut;
    const N = 84, vals = new Float32Array(N);
    if (Wv.analyser && Wv.mode === 'voice') {
      Wv.analyser.getByteFrequencyData(Wv.freq);
      const L = Wv.freq.length;
      for (let i = 0; i < N; i++) {
        const idx = Math.min(L - 1, Math.floor(Math.pow(i / (N - 1), 1.5) * L * .72));
        vals[i] = clamp(Wv.freq[idx] / 190, 0, 1);
      }
    } else {
      for (let i = 0; i < N; i++) {
        const x = i / (N - 1);
        const env = .45 + .32 * Math.sin(t * 1.4 + x * 2.6);
        vals[i] = clamp(env * (.34 + .34 * Math.sin(x * 27 + t * 4.1) * Math.sin(x * 11 - t * 2.2) + .16 * Math.sin(x * 55 + t * 6.5)), 0, 1);
      }
    }
    const bw = W / N;
    for (let i = 0; i < N; i++) {
      const v = vals[i], h = (v * .2 + .02) * H;
      ctx.globalAlpha = al * (.1 + v * .3); ctx.fillStyle = '#ff2e46';
      ctx.fillRect(i * bw, CY - h, Math.max(1, bw * .52), h * 2);
    }
    for (let k = 0; k < 3; k++) {
      ctx.globalAlpha = al * (.44 - k * .1);
      ctx.strokeStyle = k === 1 ? '#ff9aa2' : '#ff334b';
      ctx.lineWidth = k === 1 ? 1.8 : 1.2;
      ctx.beginPath();
      for (let i = 0; i < N; i++) {
        const x = i / (N - 1) * W, v = vals[i], amp = (v * .16 + .015) * H;
        const y = CY + Math.sin(i * .33 + t * (2 + k) + k * 1.8) * amp * (1.2 - k * .25);
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  // ─── финальная надпись «с новым годом)» ───
  function buildTextTargets(text, count) {
    const cw = 1000, ch = 280, c = document.createElement('canvas'); c.width = cw; c.height = ch;
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
    let fs = 150; const fam = 'Georgia,"Times New Roman",serif';
    g.font = `bold italic ${fs}px ${fam}`;
    while (fs > 40 && g.measureText(text).width > 880) { fs -= 4; g.font = `bold italic ${fs}px ${fam}`; }
    g.fillText(text, cw / 2, ch / 2);
    const data = g.getImageData(0, 0, cw, ch).data;
    const at = (x, y) => (x < 0 || y < 0 || x >= cw || y >= ch) ? 0 : data[(y * cw + x) * 4 + 3];
    const edges = [];
    for (let y = 0; y < ch; y += 3) for (let x = 0; x < cw; x += 3) {
      if (at(x, y) < 170) continue;
      if (at(x + 4, y) < 140 || at(x - 4, y) < 140 || at(x, y + 4) < 140 || at(x, y - 4) < 140) edges.push(x, y);
    }
    const targets = [], et = edges.length / 2, ec = Math.min(count, Math.floor(count * .42));
    for (let i = 0; i < ec && et; i++) {
      const k = ((Math.random() * et) | 0) * 2;
      targets.push({ u: (edges[k] + rand(-2, 2) - cw / 2) / (cw / 2), v: (edges[k + 1] + rand(-2, 2) - ch / 2) / (cw / 2) });
    }
    let guard = 0;
    while (targets.length < count && guard < 20000) {
      guard++;
      const x = (Math.random() * cw) | 0, y = (Math.random() * ch) | 0;
      if (at(x, y) < 120) continue;
      targets.push({ u: (x - cw / 2) / (cw / 2), v: (y - ch / 2) / (cw / 2) });
    }
    while (targets.length < count) targets.push({ u: rand(-.1, .1), v: rand(-.05, .05) });
    return targets;
  }
  function startTextPhase() {
    if (!heartState) { textState = { start: nowS(), targets: [], from: [], tw: Math.min(W * .9, 900) }; return; }
    const n = heartState.pts.length;
    const targets = buildTextTargets('с новым годом)', n);
    const { S, ca, sa } = heartProject(nowS());
    const HC = heartCenter();
    const from = heartState.pts.map((p) => {
      const xr = p.x * ca + p.z * sa, zr = -p.x * sa + p.z * ca, yr = p.y, per = 1 + zr * .16;
      return { x: HC.x + xr * S * per, y: HC.y - yr * S * per };
    });
    textState = { start: nowS(), targets, from, tw: Math.min(W * .9, 900) };
  }
  function drawText(now) {
    const Ts = textState; if (!Ts || !heartState) return;
    const age = now - Ts.start, e = easeIO(clamp(age / 3.2, 0, 1));
    const tw = Ts.tw, pts = heartState.pts;
    const gl = ctx.createRadialGradient(CX, CY, 0, CX, CY, tw * .55);
    gl.addColorStop(0, `rgba(255,70,90,${.16 * e})`); gl.addColorStop(1, 'rgba(90,4,18,0)');
    ctx.fillStyle = gl; ctx.fillRect(CX - tw * .55, CY - tw * .55, tw * 1.1, tw * 1.1);
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i], tg = Ts.targets[i], fr = Ts.from[i];
      if (!tg) continue;
      const tx = CX + tg.u * tw / 2, ty = CY + tg.v * tw / 2;
      let x = fr.x + (tx - fr.x) * e, y = fr.y + (ty - fr.y) * e;
      if (e < 1) { const s = Math.sin(Math.PI * e) * .12; x += (fr.y - CY) * s; y -= (fr.x - CX) * s; }
      const jit = e >= 1 ? Math.sin(now * p.twS + p.tw) * .6 : 0;
      const a = (.4 + .6 * e) * (.7 + .3 * Math.sin(now * p.twS + p.tw));
      if (p.glyph) {
        if (now > p.next) { p.next = now + rand(.5, 1.5); p.ch = rch(); }
        glyph(p.ch, x + jit, y + jit, clamp(tw * .036 * p.size, 7, 15), a, p.ci);
      } else dot(x + jit, y + jit, clamp(tw * .009 * p.size, .6, 3), a, p.ci);
    }
  }
  // ─── цикл и сценарий ───
  function onResize() {
    W = window.innerWidth; H = window.innerHeight;
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    if (!cvs) return;
    cvs.width = Math.round(W * DPR); cvs.height = Math.round(H * DPR);
    if (ctx) ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    CX = W / 2; CY = H / 2;
    if (codeStar) { const Rg = galR(); codeStar.cx = CX; codeStar.cy = CY - Rg * .58; }
  }
  function render(now, dt) {
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
    drawBg(now);
    ctx.globalCompositeOperation = 'lighter';
    if (galaxyState) drawGalaxy(now);
    if (waveState) drawWave(now);
    if (codeStar && (!heartState || now - heartState.start < 1.6)) drawCodeStar(now);
    if (heartState && !textState) drawHeart(now);
    if (textState) drawText(now);
    if (!galaxyState && starState) drawStar(now);
    updateBursts(dt, now);
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }
  function loop(ts) {
    if (!active) return;
    const now = ts / 1000;
    const dt = Math.min(.05, Math.max(0, now - lastTs)); lastTs = now;
    if (stage === 'star' && starState) {
      if (starState.kick > 0) starState.kick *= Math.exp(-dt * 7);
      if (starState.clicks > 0 && ts - starState.lastTap > 950) { starState.clicks = 0; updateHint(); }
    }
    render(now, dt);
    rafId = requestAnimationFrame(loop);
  }
  function boomSound() {
    const aud = getAudio(); if (!aud || !aud.ctx || !aud.on) return;
    try {
      const c = aud.ctx, t = c.currentTime;
      const o = c.createOscillator(), g = c.createGain();
      o.type = 'sine'; o.frequency.setValueAtTime(95, t); o.frequency.exponentialRampToValueAtTime(30, t + .45);
      g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(.22, t + .02); g.gain.exponentialRampToValueAtTime(.0001, t + .7);
      o.connect(g); g.connect(aud.master || c.destination); o.start(t); o.stop(t + .75);
    } catch (e) {}
  }
  function triggerExplosion() {
    if (stage !== 'star') return;
    stage = 'galaxy';
    hintEl.classList.remove('on');
    hideWhisper();
    makeGalaxy(nowS());
    spawnBurst(CX, CY, 90, true);
    boomSound();
    if (clickResolve) { const r = clickResolve; clickResolve = null; r(); }
  }
  function handleStarTap(x, y) {
    if (!starState) return;
    const R = clamp(Math.min(W, H) * .068, 24, 46);
    if (Math.hypot(x - CX, y - CY) > Math.max(78, R * 2.8)) return;
    const t = performance.now();
    if (t - starState.lastTap < 900) starState.clicks++; else starState.clicks = 1;
    starState.lastTap = t; starState.kick = 1;
    starState.energy = clamp((starState.energy || 0) + 1 / 15, 0, 1);
    spawnBurst(x, y, 10, false);
    updateHint();
    if (starState.clicks >= 15) triggerExplosion();
  }
  function onPointerDown(e) {
    if (!active) return;
    e.preventDefault(); e.stopPropagation();
    enableAudio();
    soundHintEl.classList.remove('on');
    if (stage === 'star') handleStarTap(e.clientX, e.clientY);
    else if (stage === 'intro' && starState) {
      const R = clamp(Math.min(W, H) * .072, 25, 50);
      if (Math.hypot(e.clientX - CX, e.clientY - CY) <= Math.max(86, R * 2.8)) {
        starState.energy = clamp((starState.energy || 0) + 1 / 15, 0, 1);
        starState.kick = 1;
        spawnBurst(e.clientX, e.clientY, 8, false);
      }
    }
  }
  function onKeyDown(e) {
    if (!active) return;
    e.stopPropagation();
    if (stage === 'star' && (e.code === 'Space' || e.code === 'Enter')) {
      e.preventDefault(); enableAudio(); handleStarTap(CX, CY);
    }
  }
  async function runScript() {
    await wait(650);
    await say('сегодня 15 сентября, 2026 год...', 1600);
    await say('сегодня ты создаёшь совершенно новую вселенную...', 2000);
    await say('ты', 800);
    await say('и я...', 1200);
    stage = 'star';
    hintEl.classList.add('on'); updateHint();
    await typeWhisper('быстро нажимай на звезду. Нужно не меньше 15-и быстрых кликов!', 24);
    await new Promise((res) => { clickResolve = res; });
    hideWhisper();
    await wait(1000);
    await say('ты создал новую вселенную', 2000);
    await say('позволь добавить в твою жизнь человека, чтобы тебе не было так одиноко...', 2800);
    spawnCodeStar();
    await wait(900);
    await say('Его зовут Korvin', 1900);
    await say('Правда при создании этой вселенной произошла ошибка, из-за которой вас разделяет 5 960 км...', 3200);
    await say('но всё это исправимо', 2200);
    startHeartPhase();
    await wait(2400);
    await say('кажется Korvin хочет тебе что-то передать...', 2000);
    startWavePhase();
    await waveState.done;
    startTextPhase();
    await wait(3400);
    await wait(2200);
    overlay.classList.add('fade');
    await wait(1400);
    finish();
  }
  function finish() {
    if (!active) return;
    active = false;
    cancelAnimationFrame(rafId);
    window.removeEventListener('keydown', onKeyDown, true);
    window.removeEventListener('resize', onResize);
    if (waveState && waveState.voice) { try { waveState.voice.pause(); } catch (e) {} }
    if (overlay && overlay.parentNode) overlay.parentNode.removeChild(overlay);
    overlay = null; cvs = null; ctx = null;
    const cb = onDone; onDone = null;
    if (cb) cb();
  }
  function start(done) {
    if (active) return;
    onDone = done; active = true; stage = 'intro';
    ensureDOM();
    onResize();
    makeBg();
    starState = { clicks: 0, lastTap: 0, kick: 0, energy: 0 };
    galaxyState = null; codeStar = null; heartState = null; waveState = null; textState = null;
    bursts = [];
    lastTs = performance.now() / 1000;
    rafId = requestAnimationFrame(loop);
    soundHintEl.classList.add('on');
    setTimeout(() => { if (active && soundHintEl) soundHintEl.classList.remove('on'); }, 7000);
    runScript().catch(() => finish());
  }
  window.KiraStory = { start, isActive: () => active };
})();
