/* «Lee la jugada»: reel vertical en 3D con jugadoras animadas (Mixamo) sobre el motor 3D de la pizarra.
   Jugada (plano general) -> pausa con pregunta A/B/C, primer plano y cuenta atrás -> respuesta a cámara lenta -> cierre.
   node tools/reel3d.js spec.json salida.mp4 [--frame ms]   (--frame: solo una imagen de prueba)
   Necesita tools/3d/three/mixamo/*.fbx (van cifradas en el repo: ver generar.yml). */
const {chromium} = require('playwright');
const fs = require('fs'), path = require('path'), os = require('os'), {execFileSync, spawn} = require('child_process');
const spec = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const OUTF = process.argv[3];
const ONLY = process.argv.indexOf('--frame') > 0 ? +process.argv[process.argv.indexOf('--frame') + 1] : null;
const FPS = 30, W = 1080, H = 1920;
const TOOLS = __dirname;
const MARCA = path.join(TOOLS, 'marca');
const fonts = JSON.parse(fs.readFileSync(path.join(MARCA, 'fonts.json'), 'utf8'));
const b64 = f => 'data:image/png;base64,' + fs.readFileSync(path.join(MARCA, f)).toString('base64');
const MODEL = process.env.PIPER_MODEL || path.join(TOOLS, 'voz', 'es_ES-davefx-medium.onnx');
const THREE_DIR = path.join(__dirname, '3d', 'three');

let html = fs.readFileSync(process.env.PIZARRA || path.join(__dirname, '..', 'app', 'pizarra.html'), 'utf8')
  .replace('const BETA = false;', 'const BETA = true;')
  // cámara nueva «jug»: baja, detrás del balón, como si fueras la base
  .replace('cenital:[0, Math.sin(1.45), Math.cos(1.45)]}', `cenital:[0, Math.sin(1.45), Math.cos(1.45)], jug:[0, Math.sin(${spec.camAngle || .38}), Math.cos(${spec.camAngle || .38})]}`)
  .replace('function placeCam(ms, dt){', 'function placeCam(ms, dt){ if(camMode === "jug" && window.__camJ) return window.__camJ({cam, offA, ball, camState, dt});');
// ---- defensa más humana (solo para los reels; si gusta, se pasa a la pizarra) ----
const DEF_OLD = `  if(st.mode === "def"){ const sh = clamp(sp/3, 0, 1);
    P.hLz = -.3 - Math.sin(ph)*.1*sh; P.hRz = .3 + Math.sin(ph)*.1*sh; P.hLx = P.hRx = -.55; P.kL = P.kR = 1.05; P.drop = .2; P.spX = .42;
    P.sLz = -1.0; P.sRz = 1.0; P.sLx = -.45; P.sRx = st.onBall ? -2.1 : -.5; P.eL = -.55; P.eR = st.onBall ? -.25 : -.55;
    if(sp > 2.6) run(clamp((sp - 2.6)/1.2, 0, 1)); }`;
const DEF_NEW = `  if(st.mode === "def"){ const sh = clamp(sp/3, 0, 1), s = A.seed || 0, t = A.phase, role = st.role || "help", act = role !== "help";
    // piernas: flexión distinta según el rol, pies que no paran (chop) y un pie adelantado
    const chop = (1 - sh)*Math.sin(t*2.3 + s*7);
    P.kL = (act ? .95 : .62) + Math.sin(t*1.7 + s)*.05 + chop*(act ? .07 : .03); P.kR = (act ? .9 : .58) + Math.cos(t*1.9 + s)*.05 - chop*(act ? .07 : .03);
    P.hLx = (act ? -.62 : -.38) + Math.sin(t*1.3 + s)*.04; P.hRx = (act ? -.36 : -.3); P.hLz = -.26 - Math.sin(ph)*.08*sh; P.hRz = .26 + Math.sin(ph)*.08*sh;
    P.drop = (act ? .19 : .09) + Math.abs(chop)*.02; P.spX = act ? .36 : .2;
    if(role === "trap"){ const w = Math.sin(t*2.6 + s*5); P.sLx = -2.45 + w*.3; P.sRx = -2.55 - w*.3; P.sLz = -.5; P.sRz = .5; P.eL = -.3; P.eR = -.25; P.spX = .28; }
    else if(role === "ball"){ const w = Math.sin(t*2.1 + s*3); P.sRx = -1.5 + w*.4; P.sRz = .4; P.eR = -.55; P.sLx = -.3; P.sLz = -.7; P.eL = -.95; }
    else { P.sLx = -.95 + Math.sin(t*1.1 + s)*.08; P.sLz = -.5; P.eL = -.3; P.sRx = -.55; P.sRz = .55; P.eR = -.7; }
    if(sp > 2.6) run(clamp((sp - 2.6)/1.2, 0, 1)); }`;
if(!html.includes(DEF_OLD)) throw new Error('No encuentro la pose de defensa');
html = html.replace(DEF_OLD, DEF_NEW)
  .replace('separate(pts, [0,0,0,0,0,1,1,1,1,1], .8, 8);', `separate(pts, [0,0,0,0,0,1,1,1,1,1], .8, 8);
      const hp = (!b.air && S.holderIdx >= 0) ? [offA[S.holderIdx].root.position.x, offA[S.holderIdx].root.position.z] : null;
      const dd = pts.slice(5).map(c => hp ? Math.hypot(c[0] - hp[0], c[1] - hp[1]) : 99), near = dd.filter(d => d < 1.8).length;
      const ROLE = dd.map((d, n) => d < 1.8 && near >= 2 ? "trap" : (d < 1.8 || n === S.holderIdx) ? "ball" : "help");`)
  .replace('defA.forEach((A, n) => { A.cur = pts[5+n];', 'defA.forEach((A, n) => { A.seed = A.seed || (n*1.37 + .4); A.cur = pts[5+n];')
  .replace('onBall:n === S.holderIdx, q:(b.shot - .3)/.5}', 'onBall:n === S.holderIdx, role:ROLE[n], q:(b.shot - .3)/.5}')
  .replace('wb = fm !== n ? 0 : .25;', 'wb = fm !== n ? 0 : .45;')
  .replace('const k = Math.min(1, dt*7.5), px = A.cur[0]', 'const k = Math.min(1, dt*(7.2 + (n % 3)*.6)), px = A.cur[0]')
  .replace('lines.forEach((l, i) => { l.visible = i === f.i && f.i > 0; });', 'lines.forEach(l => { l.visible = false; });')
  .replace('function targetPose(A, st){', 'function targetPose(A, st){ A.lastSt = st;')
  .replace('const TL = timeline(), v3 = new T.Vector3();', 'window.__b3 = {scene, offA, defA, ball}; const TL = timeline(), v3 = new T.Vector3();')
  .replace('\n    placeCam(ms, dt);', '\n    if(window.__mxOn){ window.__mx.update(dt); if(!b.air && S.holderIdx >= 0 && (b.shot == null || b.shot < .5)) window.__mx.ball(ball, S.holderIdx, (offA[S.holderIdx].lastSt || {}).mode); }\n    placeCam(ms, dt);');
html = html.replace('window.pizarraPDF = {', `window.__r3 = {
  prep:(name,cov,kit,style)=>{const i=ALL.findIndex(p=>p.name===name); if(i<0) throw new Error('No existe '+name); let p=clone(ALL[i]); p.def=true;
    if(cov){p.cov=cov; const q=counterPlay(p); if(!q) throw new Error('Sin respuesta'); p=q;} store.kit=kit||'naranja'; store.style=style||'fut'; if(window.__kits){ KITS.cA=Object.assign({}, window.__kits.local, {rival:'cB'}); KITS.cB=window.__kits.rival; store.kit='cA'; } window.__p=p;
    return withPlay(p,()=>{const TL=timeline(); return {total:TL.total, segs:TL.segs, notes:p.steps.map(s=>s.note||'')};});},
  build:async(cv,cam)=>{const T=await loadThree(); return withPlay(window.__p,()=>{window.__v=build3D(T,cv,cv.width,cv.height,cam); return window.__v.total;});},
  render:ms=>withPlay(window.__p,()=>window.__v.renderAt(ms))};
window.__camJ = ({cam, offA, ball, camState, dt}) => { const C = window.__camCfg; if(window.__camCut){ camState.jx = camState.jz = null; window.__camCut = false; }
  let bx = ball.position.x, bz = ball.position.z; if(bx*bx + bz*bz < .01){ bx = offA[0].root.position.x; bz = offA[0].root.position.z; }
  // mira un poco por delante del balón, hacia el aro; la cámara va detrás y algo abierta hacia el centro
  const tx = bx*(1 - C.pull) , tz = bz - C.ahead;
  const k = camState.jx == null ? 1 : Math.min(1, dt*C.follow);
  camState.jx = camState.jx == null ? tx : camState.jx + (tx - camState.jx)*k; camState.jz = camState.jz == null ? tz : camState.jz + (tz - camState.jz)*k;
  cam.fov = C.fov; cam.up.set(0, 1, 0);
  cam.position.set(camState.jx, Math.sin(C.ang)*C.dist, camState.jz + Math.cos(C.ang)*C.dist); cam.lookAt(camState.jx, C.look, camState.jz); cam.updateProjectionMatrix(); };
window.pizarraPDF = {`);

/* ---------- voz (igual que reel.js) ---------- */
// misma pronunciación que reel.js (pic an rol, chou, suich…): se lee de allí para no duplicarla
const hablado = (() => { const src = fs.readFileSync(path.join(__dirname, 'reel.js'), 'utf8'), m = src.match(/const NUM = \[[\s\S]*?\.replace\(\/\\s\+\/g, ' '\)\.trim\(\);/);
  return new Function(m[0] + '\nreturn hablado;')(); })();
let PIPER = ['piper'];
for(const c of [['piper'], ['python3', '-m', 'piper'], ['python', '-m', 'piper']]){ try { execFileSync(c[0], c.slice(1).concat(['--help']), {stdio: 'ignore'}); PIPER = c; break; } catch(e){} }
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'r3d_')); let nV = 0;
function wavRead(f){ const b = fs.readFileSync(f); let o = 12, rate = 22050, data = null;
  while(o + 8 <= b.length){ const id = b.toString('ascii', o, o + 4), sz = b.readUInt32LE(o + 4);
    if(id === 'fmt ') rate = b.readUInt32LE(o + 12); if(id === 'data'){ data = b.subarray(o + 8, o + 8 + sz); break; } o += 8 + sz + (sz & 1); }
  return {rate, pcm: new Int16Array(data.buffer.slice(data.byteOffset, data.byteOffset + data.length))}; }
function voz(t){ if(!t || ONLY != null) return null; const f = path.join(TMP, `v${nV++}.wav`);
  execFileSync(PIPER[0], PIPER.slice(1).concat(['-m', MODEL, '-f', f, '--length-scale', String(spec.voiceSpeed || 0.9), '--sentence-silence', '0.12']), {input: hablado(t), stdio: ['pipe', 'ignore', 'ignore']});
  const w = wavRead(f); return {ms: Math.round(w.pcm.length / w.rate * 1000), pcm: w.pcm, rate: w.rate, text: t}; }

(async () => {
  const b = await chromium.launch({args: ['--use-gl=angle', '--use-angle=swiftshader', '--ignore-gpu-blocklist']});
  const p = await b.newPage({viewport: {width: 600, height: 900}});
  p.on('pageerror', e => console.log('ERR', e.message));
  await p.route('https://fonts.googleapis.com/**', r => r.fulfill({body: '', contentType: 'text/css'}));
  await p.route('https://fonts.gstatic.com/**', r => r.abort());
  await p.route('https://cdn.jsdelivr.net/npm/three@0.147.0/**', r => { const rel = decodeURIComponent(r.request().url().split('three@0.147.0/')[1]);
    const f = path.join(THREE_DIR, rel); fs.existsSync(f) ? r.fulfill({body: fs.readFileSync(f), contentType: 'application/javascript'}) : r.abort(); });
  await p.setContent('<body>' + html + '</body>'); await p.waitForTimeout(400);
  if(spec.mixamo){ const TB = 'https://cdn.jsdelivr.net/npm/three@0.147.0/';
    for(const f of ['build/three.min.js', 'examples/js/libs/fflate.min.js', 'examples/js/curves/NURBSUtils.js', 'examples/js/curves/NURBSCurve.js', 'examples/js/loaders/FBXLoader.js', 'examples/js/utils/SkeletonUtils.js']) await p.addScriptTag({url: TB + f});
    await p.addScriptTag({path: path.join(__dirname, '3d', 'mx.js')}); }
  if(spec.kits) await p.evaluate(k => { window.__kits = k; }, spec.kits);
  const info = await p.evaluate(s => window.__r3.prep(s.play, s.cov, s.kit, s.style), spec);
  // momento de la pausa: al final del movimiento del paso «pausaTras»
  const segMove = k => info.segs.find(s => s.i === k && !s.hold);
  const pauseMs = segMove(spec.pausaTras).t0 + segMove(spec.pausaTras).dur;
  const respIni = segMove(spec.pausaTras + 1).t0, respFin = info.total;

  // voces
  const V = {hook: voz(spec.voz.hook), mira: voz(spec.voz.mira), q: voz(spec.voz.pregunta), r: voz(spec.voz.respuesta), fin: voz(spec.voz.cierre)};
  const ms = v => v ? v.ms : 0;
  // línea de tiempo del reel
  const tl = []; let t = 0; const clips = [];
  const add = (o, d, v, lead = 100) => { tl.push({...o, t0: t, d}); if(v) clips.push({at: t + lead, v}); t += d; };
  add({k: 'hook'}, Math.max(2200, ms(V.hook) + 350), V.hook, 120);
  const jugar = pauseMs; // la jugada a velocidad real hasta la pausa
  add({k: 'jugar', a: 0, b: pauseMs}, Math.max(jugar, ms(V.mira) + 200), V.mira, 150);
  add({k: 'pausa'}, Math.max(4600, ms(V.q) + 2600), V.q, 250);
  const lento = spec.lento || .6, dResp = Math.round((respFin - respIni) / lento);
  add({k: 'resp', a: pauseMs, b: respFin, rev: true}, Math.max(dResp, ms(V.r) + 300), V.r, 200);
  add({k: 'fin'}, Math.max(2600, ms(V.fin) + 700), V.fin, 250);
  const total = t;
  console.log('Duración', (total / 1000).toFixed(1), 's · pausa en', pauseMs, 'ms de la jugada');

  await p.evaluate(async ({spec, fonts, escudo, tl, total, W, H}) => {
    for(const [w, u] of Object.entries(fonts)){ const f = new FontFace('BC', `url(${u})`, {weight: w}); await f.load(); document.fonts.add(f); }
    const ESC = new Image(); ESC.src = escudo; await ESC.decode();
    const gl = document.createElement('canvas'); gl.width = W; gl.height = H; document.body.appendChild(gl);
    window.__camCfg = Object.assign({fov: 58, dist: 9.5, ang: .36, ahead: 2.6, pull: .25, look: .6, follow: 2.2}, spec.camCfg || {});
    window.__camBase = window.__camCfg;
    await window.__r3.build(gl, spec.cam || 'jug');
    if(spec.mixamo){ window.__mxKits = spec.kits; window.__mxModel = spec.modelo || 'X Bot'; await window.__mx.setup(); window.__mxOn = true; }
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d');
    const O = '#F05A24', D = '#10161A', L = '#F6F2E9', G = '#9AA6B2';
    const cl = x => Math.min(1, Math.max(0, x)), ease = x => 1 - Math.pow(1 - cl(x), 3);
    const wrap = (txt, maxW, font) => { g.font = font; const out = []; let line = '';
      txt.split(' ').forEach(w => { const tst = line ? line + ' ' + w : w; if(g.measureText(tst).width > maxW && line){ out.push(line); line = w; } else line = tst; }); if(line) out.push(line); return out; };
    const shade = () => { let gr = g.createLinearGradient(0, 0, 0, 640); gr.addColorStop(0, 'rgba(10,14,18,.92)'); gr.addColorStop(.62, 'rgba(10,14,18,.55)'); gr.addColorStop(1, 'rgba(10,14,18,0)'); g.fillStyle = gr; g.fillRect(0, 0, W, 640);
      gr = g.createLinearGradient(0, H - 560, 0, H); gr.addColorStop(0, 'rgba(10,14,18,0)'); gr.addColorStop(1, 'rgba(10,14,18,.9)'); g.fillStyle = gr; g.fillRect(0, H - 560, W, 560); };
    const tag = (extra) => { g.save(); g.font = '700 30px BC'; g.textBaseline = 'middle'; const t1 = 'EXTRA PASS', t2 = spec.serie;
      g.drawImage(ESC, 54, 64, 64, 64); g.fillStyle = L; g.fillText(t1, 134, 84); g.fillStyle = O; g.fillText(t2, 134, 116);
      if(extra){ g.font = '800 30px BC'; const tw = g.measureText(extra.t).width + 56; g.fillStyle = extra.c; g.beginPath(); g.roundRect(W - 54 - tw, 70, tw, 56, 28); g.fill(); g.fillStyle = extra.fc || D; g.fillText(extra.t, W - 54 - tw + 28, 99); }
      g.restore(); };
    const big = (lines, y, a, sz = 92) => { g.save(); g.globalAlpha = a; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
      lines.forEach((ln, j) => { const txt = typeof ln === 'string' ? ln : ln.t; g.font = `800 ${sz}px BC`; g.fillStyle = 'rgba(0,0,0,.5)'; g.fillText(txt, W/2 + 5, y + j*sz*1.08 + 6); g.fillStyle = ln.c || L; g.fillText(txt, W/2, y + j*sz*1.08); }); g.restore(); };
    const sub = (txt, a) => { if(!txt) return; const lines = wrap(txt, W - 160, '700 50px BC'); g.save(); g.globalAlpha = a; g.textAlign = 'center';
      const y0 = H - 250 - (lines.length - 1) * 62; lines.forEach((ln, j) => { g.font = '700 50px BC'; const w = g.measureText(ln).width + 40; g.fillStyle = 'rgba(10,14,18,.78)'; g.fillRect(W/2 - w/2, y0 + j*62 - 46, w, 60); g.fillStyle = L; g.fillText(ln, W/2, y0 + j*62); }); g.restore(); };
    const bars = (x, y, s, c) => { g.fillStyle = c; g.fillRect(x, y, s*.32, s); g.fillRect(x + s*.56, y, s*.32, s); };
    const findItem = ms => tl.find(it => ms < it.t0 + it.d) || tl[tl.length - 1];
    window.__frame = ms => {
      const it = findItem(ms), lt = ms - it.t0;
      // planos: general en la jugada, primer plano que se acerca en la pausa, medio bajo en la respuesta
      const SH = Object.assign({hook: {}, jugar: {}, pausa: {dist: 10.6, fov: 44, ang: .32, ahead: 1.0, look: .85}, resp: {dist: 10.5, fov: 50, ang: .34, ahead: 3.0, follow: 2.6}, fin: {}}, spec.planos || {});
      const shot = it.k === 'hook' ? 'jugar' : it.k;
      if(window.__shot !== shot){ window.__shot = shot; window.__camCut = true; }
      window.__camCfg = Object.assign({}, window.__camBase, SH[shot] || {});
      if(it.k === 'pausa') window.__camCfg.dist = (SH.pausa.dist || 10.6) - 1.4*ease(lt/it.d);
      // 1) 3D
      let m3 = 0;
      if(it.k === 'jugar') m3 = it.a + Math.min(it.b - it.a, lt);
      else if(it.k === 'pausa') m3 = tl.find(x => x.k === 'jugar').b;
      else if(it.k === 'resp') m3 = it.a + Math.min(it.b - it.a, lt * (spec.lento || .6));
      else if(it.k === 'fin') m3 = tl.find(x => x.k === 'resp').b;
      window.__r3.render(m3);
      g.drawImage(gl, 0, 0);
      shade();
      if(it.k === 'hook'){ tag(); const a = ease(lt / 400); big(spec.hook.map((t, j) => j === spec.hook.length - 1 ? {t, c: O} : t), 330, a, 100); }
      if(it.k === 'jugar'){ tag(); big([spec.mira], 300, ease(lt / 300), 64); }
      if(it.k === 'pausa'){
        g.fillStyle = 'rgba(10,14,18,' + (.5 * ease(lt / 250)) + ')'; g.fillRect(0, 0, W, H); tag({t: 'PAUSA', c: L});
        if(it.d - lt >= 3300 || lt < 900) bars(W/2 - 46, 284, 92, O);
        big(Array.isArray(spec.pregunta) ? spec.pregunta : wrap(spec.pregunta, W - 170, '800 76px BC'), 530, ease(lt / 300), Array.isArray(spec.pregunta) ? 84 : 76);
        const qd = it.d, left = Math.min(3, Math.max(0, Math.ceil((qd - lt - 300) / 1000)));
        spec.opciones.forEach((op, j) => { const y = 1430 - (spec.opciones.length - 2) * 165 + j * 165, a = ease((lt - 350 - j*200) / 300); g.save(); g.globalAlpha = a;
          g.fillStyle = 'rgba(16,22,26,.92)'; g.strokeStyle = 'rgba(246,242,233,.25)'; g.lineWidth = 3; g.beginPath(); g.roundRect(90, y, W - 180, 145, 30); g.fill(); g.stroke();
          g.fillStyle = O; g.beginPath(); g.arc(170, y + 75, 46, 0, 7); g.fill(); g.fillStyle = D; g.font = '800 56px BC'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('ABC'[j], 170, y + 78);
          g.textAlign = 'left'; g.fillStyle = L; const ls = wrap(op, W - 400, '700 46px BC'); ls.forEach((ln, i) => { g.font = '700 46px BC'; g.fillText(ln, 250, y + 75 + (i - (ls.length - 1)/2) * 52); }); g.restore(); });
        if(left > 0 && left <= 3 && qd - lt < 3300){ g.save(); g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '800 120px BC'; g.fillStyle = L; g.globalAlpha = .95; g.fillText(String(left), W/2, 330);
          g.strokeStyle = O; g.lineWidth = 10; g.beginPath(); g.arc(W/2, 330, 92, -Math.PI/2, -Math.PI/2 + 2*Math.PI * (((qd - lt - 300) % 1000) / 1000)); g.stroke(); g.restore(); } }
      if(it.k === 'resp'){ tag({t: 'A CÁMARA LENTA', c: O, fc: D}); const ok = spec.opciones[spec.correcta];
        g.save(); g.globalAlpha = ease(lt / 300); g.fillStyle = O; g.beginPath(); g.roundRect(90, 220, W - 180, 150, 30); g.fill();
        g.fillStyle = D; g.font = '800 56px BC'; g.textBaseline = 'middle'; g.textAlign = 'left'; g.fillText('ABC'[spec.correcta] + ' ✓', 130, 297);
        const ls = wrap(ok, W - 420, '700 44px BC'); ls.forEach((ln, i) => { g.font = '700 44px BC'; g.fillText(ln, 270, 297 + (i - (ls.length - 1)/2) * 50); }); g.restore();
        sub(spec.subRespuesta, ease(lt / 400)); }
      if(it.k === 'fin'){ g.fillStyle = 'rgba(10,14,18,' + (.78 * ease(lt / 400)) + ')'; g.fillRect(0, 0, W, H);
        g.save(); g.globalAlpha = ease(lt / 400); g.drawImage(ESC, W/2 - 110, 520, 220, 220); g.restore();
        big([{t: 'Comenta', c: L}, {t: '«PIZARRA»', c: O}], 920, ease((lt - 150) / 400), 104);
        big(spec.finSub, 1200, ease((lt - 350) / 400), 52); }
      return cv.toDataURL('image/jpeg', .9);
    };
  }, {spec, fonts, escudo: b64('escudo.png'), tl, total, W, H});

  if(ONLY != null){ for(let w = 0; w < ONLY; w += 66) await p.evaluate(ms => { window.__frame(ms); }, w); const d = await p.evaluate(ms => window.__frame(ms), ONLY); fs.writeFileSync(OUTF, Buffer.from(d.split(',')[1], 'base64')); await b.close(); return; }
  // vídeo
  const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-i', '-', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '20', '-preset', 'medium', path.join(TMP, 'v.mp4')]);
  const n = Math.ceil(total / 1000 * FPS); const t0 = Date.now();
  for(let i = 0; i < n; i++){ const d = await p.evaluate(ms => window.__frame(ms), i * 1000 / FPS);
    if(!ff.stdin.write(Buffer.from(d.split(',')[1], 'base64'))) await new Promise(r => ff.stdin.once('drain', r));
    if(i % 90 === 0) console.log(`frame ${i}/${n} · ${((Date.now() - t0)/1000).toFixed(0)} s`); }
  ff.stdin.end(); await new Promise(r => ff.on('close', r)); await b.close();
  // audio
  const rate = 22050, pcm = new Int16Array(Math.ceil(total / 1000 * rate) + rate);
  clips.forEach(c => { const o = Math.round(c.at / 1000 * rate); c.v.pcm.forEach((s, i) => { if(o + i < pcm.length) pcm[o + i] = s; }); });
  const hdr = Buffer.alloc(44); hdr.write('RIFF', 0); hdr.writeUInt32LE(36 + pcm.length*2, 4); hdr.write('WAVEfmt ', 8); hdr.writeUInt32LE(16, 16); hdr.writeUInt16LE(1, 20); hdr.writeUInt16LE(1, 22);
  hdr.writeUInt32LE(rate, 24); hdr.writeUInt32LE(rate*2, 28); hdr.writeUInt16LE(2, 32); hdr.writeUInt16LE(16, 34); hdr.write('data', 36); hdr.writeUInt32LE(pcm.length*2, 40);
  fs.writeFileSync(path.join(TMP, 'a.wav'), Buffer.concat([hdr, Buffer.from(pcm.buffer)]));
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', path.join(TMP, 'v.mp4'), '-i', path.join(TMP, 'a.wav'), '-af', 'loudnorm=I=-15:TP=-1.5', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '128k', '-shortest', '-movflags', '+faststart', OUTF]);
  console.log('OK', OUTF);
})();
