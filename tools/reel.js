/* Genera un reel vertical (1080x1920, MP4) animando jugadas reales de Extra Pass,
   con voz automática (Piper, sin conexión) y subtítulos palabra a palabra.
   node reel.js spec.json salida.mp4
   Voz: PIPER_MODEL=ruta/al/modelo.onnx (por defecto tools/voz/es_ES-davefx-medium.onnx).
   Si no hay voz disponible, el reel sale igual pero sin narración. */
const {chromium} = require('playwright');
const fs = require('fs'), path = require('path'), os = require('os'), {execFileSync} = require('child_process');
const spec = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const OUTF = process.argv[3];
const FPS = 30, W = 1080, H = 1920;
const MARCA = path.join(__dirname, 'marca');
const fonts = JSON.parse(fs.readFileSync(path.join(MARCA, 'fonts.json'), 'utf8'));
const b64 = f => 'data:image/png;base64,' + fs.readFileSync(path.join(MARCA, f)).toString('base64');
const MODEL = process.env.PIPER_MODEL || path.join(__dirname, 'voz', 'es_ES-davefx-medium.onnx');
const FIN = spec.cierre || 'Comenta pizarra y te paso esta jugada.';

let html = fs.readFileSync(process.env.PIZARRA || path.join(__dirname, '..', 'app', 'pizarra.html'), 'utf8').replace('const BETA = false;', 'const BETA = true;');
const hook = `window.__reel = {
 find:(name)=>ALL.findIndex(p=>p.name===name),
 seg:(name,cov,from,to)=>{const i=ALL.findIndex(p=>p.name===name); if(i<0) throw new Error('No existe '+name); let p=clone(ALL[i]); p.def=true; if(cov){p.cov=cov; const q=counterPlay(p); if(!q) throw new Error('Sin respuesta '+name+' '+cov); p=q;}
   const n=p.steps.length; from=from??1; to=to??n-1; const out=[]; for(let k=from;k<=to;k++) out.push({k,dur:withPlay(p,()=>stepDur(k)),note:p.steps[k].note||'',ctr:p._cu!=null&&k>p._cu});
   window.__plays=window.__plays||[]; window.__plays.push(p); return {pid:window.__plays.length-1,steps:out};},
 draw:(g,pid,k,t)=>{const p=window.__plays[pid]; withPlay(p,()=>drawFrame(g,k,t,colors()));},
 WW:WW,HH:HH,setView:(g,w)=>setView(g,w)};
window.pizarraPDF = {`;
html = html.replace('window.pizarraPDF = {', hook);

/* ---------- voz ---------- */
const NUM = ['cero', 'uno', 'dos', 'tres', 'cuatro', 'cinco'];
// Texto pensado para leer en voz alta (los subtítulos muestran el original).
const hablado = t => String(t)
  .replace(/[«»()"]/g, '')
  .replace(/\b(\d)x(\d)\b/gi, (_, a, b) => `${NUM[a] || a} contra ${NUM[b] || b}`)
  .replace(/\b(\d)-(\d)-(\d)\b/g, (_, a, b, c) => `${NUM[a]} ${NUM[b]} ${NUM[c]}`)
  .replace(/\b(\d)-(\d)\b/g, (_, a, b) => `${NUM[a]} ${NUM[b]}`)
  .replace(/\bvs\.?\s/gi, 'contra ')
  .replace(/\bX(\d)\b/g, 'la defensora del $1')
  // términos en inglés escritos como suenan (la voz es castellana; los subtítulos siguen con la grafía original)
  .replace(/\bpick and roll\b/gi, 'pic an rol').replace(/\bpick and pop\b/gi, 'pic an pop').replace(/\bpick\b/gi, 'pic')
  .replace(/\bshow\b/gi, 'chou').replace(/\bswitch\b/gi, 'suich').replace(/\bice\b/gi, 'áis').replace(/\bblitz\b/gi, 'blits')
  .replace(/\bdrop\b/gi, 'drop').replace(/\bflare\b/gi, 'fler').replace(/\bstagger\b/gi, 'stáguer').replace(/\bshuffle\b/gi, 'sháfel')
  .replace(/\bhorns\b/gi, 'jorns').replace(/\bfloppy\b/gi, 'flópi').replace(/\beagle\b/gi, 'ígol').replace(/\bzipper\b/gi, 'síper')
  .replace(/\bhammer\b/gi, 'jámer').replace(/\bpistol\b/gi, 'pístol').replace(/\bweave\b/gi, 'uív').replace(/\btwirl\b/gi, 'tuérl')
  .replace(/\bbackdoor\b/gi, 'bacdor').replace(/\btrailer\b/gi, 'tréiler').replace(/\bslip\b/gi, 'slip').replace(/\bflash\b/gi, 'flash')
  .replace(/\blift\b/gi, 'lift').replace(/\bspain\b/gi, 'spéin').replace(/\bUCLA\b/g, 'u ce ele a').replace(/\bNBA\b/g, 'ene be a')
  .replace(/\bIverson\b/g, 'Áiverson').replace(/\bWarriors\b/g, 'uórriors').replace(/\bCeltics\b/g, 'Séltics').replace(/\bSpurs\b/g, 'Spers')
  .replace(/\bSuns\b/g, 'Sans').replace(/\bGrizzlies\b/g, 'Grísliss').replace(/\bPrinceton\b/g, 'Prínston').replace(/\bCarolina\b/g, 'Carolina')
  .replace(/\belevator doors\b/gi, 'élevéitor dors').replace(/\bdrag\b/gi, 'drag').replace(/\bpinch post\b/gi, 'pinch post')
  .replace(/\bstack\b/gi, 'stac').replace(/\bbox\b/gi, 'box').replace(/\bflex\b/gi, 'flex').replace(/\bRam\b/g, 'Ram')
  .replace(/\bVarejao\b/g, 'Varejáo').replace(/\bD'Antoni\b/g, 'Dantóni').replace(/\bNash\b/g, 'Nash').replace(/\bCurry\b/g, 'Curri')
  .replace(/\bextra pass\b/gi, 'extra pas').replace(/\bExtra Pass\b/g, 'Extra Pas')
  .replace(/\bATO\b/g, 'a te o')
  .replace(/…/g, '.')
  .replace(/\s+/g, ' ').trim();
let PIPER = null;
for(const c of [['piper'], ['python3', '-m', 'piper'], ['python', '-m', 'piper']]){
  try { execFileSync(c[0], c.slice(1).concat(['--help']), {stdio: 'ignore'}); PIPER = c; break; } catch(e){}
}
if(!fs.existsSync(MODEL)) PIPER = null;
if(!PIPER) console.warn('Sin voz (no encuentro piper o el modelo): el reel saldrá sin narración.');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'reelv_'));
let nVoz = 0;
function wavRead(f){ const b = fs.readFileSync(f); let o = 12, rate = 22050, data = null;
  while(o + 8 <= b.length){ const id = b.toString('ascii', o, o + 4), sz = b.readUInt32LE(o + 4);
    if(id === 'fmt ') rate = b.readUInt32LE(o + 12); if(id === 'data'){ data = b.subarray(o + 8, o + 8 + sz); break; } o += 8 + sz + (sz & 1); }
  return {rate, pcm: new Int16Array(data.buffer.slice(data.byteOffset, data.byteOffset + data.length))}; }
function voz(texto){ // -> {ms, pcm, rate} o null
  if(!PIPER || !texto) return null;
  const f = path.join(TMP, `v${nVoz++}.wav`);
  try { execFileSync(PIPER[0], PIPER.slice(1).concat(['-m', MODEL, '-f', f, '--length-scale', String(spec.voiceSpeed || 0.92), '--sentence-silence', '0.15']), {input: hablado(texto), stdio: ['pipe', 'ignore', 'ignore']});
    const w = wavRead(f); return {ms: Math.round(w.pcm.length / w.rate * 1000), pcm: w.pcm, rate: w.rate}; }
  catch(e){ console.warn('Fallo de voz:', e.message); return null; }
}

(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({viewport: {width: 600, height: 900}});
  await p.route('https://fonts.googleapis.com/**', r => r.fulfill({body: '', contentType: 'text/css'}));
  await p.route('https://fonts.gstatic.com/**', r => r.abort());
  await p.setContent('<body>' + html + '</body>'); await p.waitForTimeout(400);
  // 1) jugadas y textos
  const segs = await p.evaluate(spec => spec.segments.map(s => window.__reel.seg(s.play, s.cov, s.from, s.to)), spec);
  // 2) voz de cada texto
  const Q = spec.quiz, LET = ['A', 'B', 'C', 'D'];
  const V = {hook: voz(spec.hook.join(' ')), fin: voz(FIN),
    q: Q ? voz(`${Q.question} ¿A, B o C? Comenta tu letra.`) : null,
    r: Q ? voz(`Respuesta ${LET[Q.correct]}. ${Q.options[Q.correct]}.`) : null, seg: segs.map((r, i) => ({title: spec.segments[i].title ? voz(spec.segments[i].title) : null,
    steps: r.steps.map((st, j) => voz((spec.segments[i].notes && spec.segments[i].notes[j]) || st.note))}))};
  const ms = v => v ? v.ms : 0;
  // 3) línea de tiempo (cada paso dura al menos lo que tarda la voz)
  const items = []; let t = 0; const clips = [];
  const add = (o, d, v, lead = 120) => { items.push({...o, t0: t, d, vms: ms(v), lead}); if(v) clips.push({at: t + lead, v}); t += d; };
  const intro = Math.max(spec.introDur || 1500, ms(V.hook) + 450);
  if(V.hook) clips.push({at: 150, v: V.hook});
  let first = null;
  segs.forEach((r, i) => { const s = spec.segments[i]; if(!first) first = {pid: r.pid, k: r.steps[0].k};
    if(s.title) add({type: 'title', text: s.title, pid: r.pid, k: r.steps[0].k}, Math.max(s.titleDur || 1400, ms(V.seg[i].title) + 400), V.seg[i].title);
    r.steps.forEach((st, j) => { const anim = Math.round(st.dur * (spec.speed || 1.15));
      add({type: 'step', pid: r.pid, k: st.k, anim, note: (s.notes && s.notes[j]) || st.note, ctr: st.ctr, n: (s.numStart || 1) + j}, Math.max(anim + 650, ms(V.seg[i].steps[j]) + 450), V.seg[i].steps[j]); });
    if(Q && i === (Q.after || 0)){ const last = r.steps[r.steps.length - 1];
      // pausa para pensar: la voz pregunta y deja 2,5 s antes de la respuesta
      add({type: 'quiz', pid: r.pid, k: last.k, question: Q.question, options: Q.options, correct: Q.correct, reveal: false}, Math.max(4800, ms(V.q) + 2400), V.q);
      add({type: 'quiz', pid: r.pid, k: last.k, question: Q.question, options: Q.options, correct: Q.correct, reveal: true}, Math.max(2200, ms(V.r) + 500), V.r); }
  });
  add({type: 'end', note: spec.cierreTxt || 'Comenta «PIZARRA» y te paso esta jugada'}, Math.max(3000, ms(V.fin) + 900), V.fin, 300);
  const total = intro + t; clips.forEach(c => { if(c.v !== V.hook) c.at += intro; });

  await p.evaluate(async ({spec, fonts, escudo, sello, items, intro, total, first, W, H}) => {
    for(const [w, u] of Object.entries(fonts)){ const f = new FontFace('BC', `url(${u})`, {weight: w}); await f.load(); document.fonts.add(f); }
    const img = async u => { const i = new Image(); i.src = u; await i.decode(); return i; };
    const ESC = await img(escudo), SEL = await img(sello);
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d');
    const cw = 1000, chFull = Math.round(cw * window.__reel.HH / window.__reel.WW), crop = .86;
    const court = document.createElement('canvas'); court.width = cw; court.height = chFull; const cg = court.getContext('2d');
    const O = '#F05A24', D = '#10161A', L = '#F6F2E9', G = '#8A96A3', P = '#1B2530';
    const ease = x => 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), 3);
    const bg = () => { g.fillStyle = D; g.fillRect(0, 0, W, H); g.save(); g.globalAlpha = .035; g.strokeStyle = '#fff'; g.lineWidth = 40; for(let x = -H; x < W + H; x += 110){ g.beginPath(); g.moveTo(x, 0); g.lineTo(x - H * .7, H); g.stroke(); } g.restore(); };
    const hookText = a => { const lines = spec.hook; g.save(); g.globalAlpha = a; g.textAlign = 'center';
      lines.forEach((ln, j) => { const y = 300 + j * 120; g.save(); g.translate(W / 2, y); g.transform(1, 0, -.14, 1, 0, 0); g.font = '800 116px BC';
        g.fillStyle = 'rgba(0,0,0,.45)'; g.fillText(ln.toUpperCase(), 6, 8); g.fillStyle = j === lines.length - 1 ? O : L; g.fillText(ln.toUpperCase(), 0, 0); g.restore(); });
      g.restore(); };
    const drawCourt = (pid, k, tt, y0) => { cg.setTransform(1, 0, 0, 1, 0, 0); cg.clearRect(0, 0, cw, chFull); window.__reel.setView(cg, cw); window.__reel.draw(cg, pid, k, tt);
      const ch = Math.round(chFull * crop); g.save(); g.shadowColor = 'rgba(0,0,0,.5)'; g.shadowBlur = 50; g.shadowOffsetY = 20; g.fillStyle = P; g.beginPath(); g.roundRect(40 - 8, y0 - 8, cw + 16, ch + 16, 34); g.fill(); g.restore();
      g.save(); g.beginPath(); g.roundRect(40, y0, cw, ch, 28); g.clip(); g.drawImage(court, 0, 0, cw, ch, 40, y0, cw, ch); g.restore(); return ch; };
    /* Subtítulos estilo TikTok: frases cortas, la palabra que suena en naranja. */
    const FONT = '800 78px BC';
    const chunks = txt => { const w = txt.split(/\s+/).filter(Boolean), out = []; let cur = [];
      for(const x of w){ cur.push(x); const s = cur.join(' '); if(cur.length >= 5 || s.length >= 26 || /[.:;!?]$/.test(x)){ out.push(cur); cur = []; } }
      if(cur.length) out.push(cur); return out; };
    const subs = (txt, prog, n) => { if(!txt) return; const cs = chunks(txt), all = cs.flat();
      const tot = all.reduce((s, x) => s + x.length + 1, 0); let acc = 0, wi = all.length - 1;
      for(let i = 0; i < all.length; i++){ acc += all[i].length + 1; if(acc / tot >= prog){ wi = i; break; } }
      let ci = 0, base = 0; for(; ci < cs.length; ci++){ if(wi < base + cs[ci].length) break; base += cs[ci].length; } ci = Math.min(ci, cs.length - 1);
      const words = cs[ci]; g.save(); g.font = FONT; g.textBaseline = 'middle'; g.lineJoin = 'round';
      // reparto en 1-2 líneas
      const maxW = 920, lines = [[]]; for(const x of words){ const l = lines[lines.length - 1]; const tw = g.measureText([...l, x].join(' ')).width; if(tw > maxW && l.length) lines.push([x]); else l.push(x); }
      const y0 = 1460 - (lines.length - 1) * 46; let k = base;
      if(n){ g.fillStyle = O; g.beginPath(); g.arc(W / 2, y0 - 92, 30, 0, 7); g.fill(); g.fillStyle = D; g.font = '800 40px BC'; g.textAlign = 'center'; g.fillText(String(n), W / 2, y0 - 90); g.font = FONT; }
      g.textAlign = 'left';
      lines.forEach((l, li) => { const y = y0 + li * 92; const tw = g.measureText(l.join(' ')).width; let x = (W - tw) / 2;
        for(const wd of l){ const ww = g.measureText(wd).width, sp = g.measureText(' ').width, on = k === wi;
          g.lineWidth = 12; g.strokeStyle = 'rgba(0,0,0,.85)'; g.strokeText(wd, x, y);
          g.fillStyle = on ? O : L; g.fillText(wd, x, y); x += ww + sp; k++; } });
      g.restore(); };
    const wrapT = (txt, maxW, font) => { g.font = font; const out = []; let cur = ''; for(const w of txt.split(' ')){ const tt = cur ? cur + ' ' + w : w; if(g.measureText(tt).width > maxW && cur){ out.push(cur); cur = w; } else cur = tt; } if(cur) out.push(cur); return out; };
    const quiz = (it, lt) => { const LET = ['A', 'B', 'C', 'D'];
      // pregunta arriba (sustituye al titular)
      g.save(); g.textAlign = 'center'; const ql = wrapT(it.question.toUpperCase(), 960, '800 84px BC').slice(0, 3);
      const y0 = 250 + (3 - ql.length) * 45; g.font = '800 84px BC';
      ql.forEach((ln, j) => { g.save(); g.translate(W / 2, y0 + j * 92); g.transform(1, 0, -.12, 1, 0, 0); g.fillStyle = 'rgba(0,0,0,.45)'; g.fillText(ln, 5, 7); g.fillStyle = L; g.fillText(ln, 0, 0); g.restore(); });
      g.restore();
      drawCourt(it.pid, it.k, 1, 560);
      // opciones sobre la parte baja de la pista
      const n = it.options.length, h = 84, gap = 14, top = 1374;
      it.options.forEach((o, j) => { const y = top + j * (h + gap), ok = j === it.correct, a = ease((lt - j * 180) / 300);
        g.save(); g.globalAlpha = it.reveal ? (ok ? 1 : .35) : a;
        g.fillStyle = it.reveal && ok ? '#2FA35B' : P; g.beginPath(); g.roundRect(80, y, 920, h, 22); g.fill();
        g.strokeStyle = it.reveal && ok ? '#7BE0A0' : O; g.lineWidth = 4; g.stroke();
        g.fillStyle = it.reveal && ok ? '#fff' : O; g.beginPath(); g.arc(80 + 56, y + h / 2, 32, 0, 7); g.fill();
        g.fillStyle = it.reveal && ok ? '#2FA35B' : D; g.font = '800 46px BC'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(LET[j], 136, y + h / 2 + 2);
        g.textAlign = 'left'; g.fillStyle = L; g.font = '700 44px BC'; let t = o; while(g.measureText(t).width > 760 && t.length > 4) t = t.slice(0, -2); if(t !== o) t = t.replace(/\s*\S*$/, '') + '…';
        g.fillText(t, 190, y + h / 2 + 2); g.restore(); });
      // cuenta atrás / respuesta
      g.save(); g.textAlign = 'center'; g.textBaseline = 'middle';
      const cx = 960, cy = 650;
      if(!it.reveal){ const left = Math.ceil((it.d - lt) / 1000);
        g.fillStyle = O; g.font = '800 58px BC'; g.fillText('COMENTA A, B O C', W / 2, 515);
        if(left <= 3){ g.fillStyle = O; g.beginPath(); g.arc(cx, cy, 56, 0, 7); g.fill(); g.fillStyle = D; g.font = '800 72px BC'; g.fillText(String(left), cx, cy + 4); } }
      else { g.fillStyle = '#2FA35B'; g.beginPath(); g.roundRect(cx - 190, cy - 48, 300, 96, 48); g.fill(); g.fillStyle = '#fff'; g.font = '800 56px BC'; g.fillText('RESPUESTA ' + LET[it.correct], cx - 40, cy + 4); }
      g.restore(); };
    window.__frame = f => {
      const ms = f * 1000 / 30; bg();
      if(ms < intro){ hookText(ease(ms / 500)); drawCourt(first.pid, first.k, 0, 560); return cv.toDataURL('image/jpeg', .9); }
      const m = ms - intro; const it = items.find(x => m >= x.t0 && m < x.t0 + x.d) || items[items.length - 1]; const lt = m - it.t0;
      const prog = it.vms ? Math.min(1, Math.max(0, (lt - it.lead) / it.vms)) : Math.min(1, lt / Math.max(1, it.d - 400));
      if(it.type === 'end'){ const a = ease(lt / 450); g.save(); g.globalAlpha = a; const s = 480; g.drawImage(ESC, (W - s) / 2, 330, s, s);
        g.textAlign = 'center'; g.save(); g.translate(W / 2, 990); g.transform(1, 0, -.14, 1, 0, 0); g.font = '800 120px BC'; g.fillStyle = L; g.fillText('BETA ', -110, 0); g.fillStyle = O; g.fillText('GRATIS', 150, 0); g.restore();
        g.font = '500 44px Inter, sans-serif'; g.fillStyle = '#C9D0D6'; g.fillText('La pizarra donde la defensa reacciona', W / 2, 1080);
        g.fillStyle = O; g.beginPath(); g.roundRect(W / 2 - 330, 1140, 660, 110, 55); g.fill(); g.fillStyle = D; g.font = '800 60px BC'; g.fillText('ENLACE EN LA BIO', W / 2, 1217);
        g.fillStyle = G; g.font = '700 40px BC'; g.fillText((spec.handle || '@EXTRAPASS.HOOP').toUpperCase(), W / 2, 1320); g.restore();
        subs(it.note, prog, null); return cv.toDataURL('image/jpeg', .9); }
      if(it.type === 'quiz'){ quiz(it, lt); return cv.toDataURL('image/jpeg', .9); }
      hookText(1);
      if(it.type === 'title'){ drawCourt(it.pid, it.k, 0, 560); const a = ease(lt / 300);
        g.save(); g.globalAlpha = a * .82; g.fillStyle = D; g.fillRect(0, 560, W, 800); g.globalAlpha = a; g.textAlign = 'center'; g.save(); g.translate(W / 2, 1020); g.transform(1, 0, -.14, 1, 0, 0); g.font = '800 104px BC'; g.fillStyle = O; g.fillText(it.text.toUpperCase(), 0, 0); g.restore(); g.restore();
        return cv.toDataURL('image/jpeg', .9); }
      drawCourt(it.pid, it.k, Math.min(1, lt / Math.max(1, it.anim)), 560); subs(it.note, prog, it.n);
      return cv.toDataURL('image/jpeg', .9);
    };
  }, {spec, fonts, escudo: b64('escudo.png'), sello: b64('sello.png'), items, intro, total, first, W, H});

  const N = Math.ceil(total / 1000 * FPS);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'reelf_'));
  for(let f = 0; f < N; f++){ const d = await p.evaluate(f => window.__frame(f), f); fs.writeFileSync(path.join(dir, String(f).padStart(5, '0') + '.jpg'), Buffer.from(d.split(',')[1], 'base64')); }
  await b.close();
  // pista de voz
  const args = ['-y', '-framerate', String(FPS), '-i', path.join(dir, '%05d.jpg')];
  if(clips.length){ const rate = clips[0].v.rate, buf = new Int16Array(Math.ceil(total / 1000 * rate) + rate);
    for(const c of clips){ const o = Math.round(c.at / 1000 * rate); for(let i = 0; i < c.v.pcm.length && o + i < buf.length; i++) buf[o + i] = c.v.pcm[i]; }
    const data = Buffer.from(buf.buffer), hdr = Buffer.alloc(44);
    hdr.write('RIFF', 0); hdr.writeUInt32LE(36 + data.length, 4); hdr.write('WAVEfmt ', 8); hdr.writeUInt32LE(16, 16); hdr.writeUInt16LE(1, 20); hdr.writeUInt16LE(1, 22);
    hdr.writeUInt32LE(rate, 24); hdr.writeUInt32LE(rate * 2, 28); hdr.writeUInt16LE(2, 32); hdr.writeUInt16LE(16, 34); hdr.write('data', 36); hdr.writeUInt32LE(data.length, 40);
    const wf = path.join(TMP, 'narracion.wav'); fs.writeFileSync(wf, Buffer.concat([hdr, data]));
    args.push('-i', wf, '-af', 'aresample=44100,pan=stereo|c0=c0|c1=c0,loudnorm=I=-16:TP=-1.5', '-shortest');
  } else args.push('-f', 'lavfi', '-i', 'anullsrc=channel_layout=stereo:sample_rate=44100', '-shortest');
  args.push('-c:a', 'aac', '-b:a', '128k', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-profile:v', 'high', '-crf', '19', '-movflags', '+faststart', OUTF);
  execFileSync('ffmpeg', args, {stdio: 'ignore'});
  fs.rmSync(dir, {recursive: true}); fs.rmSync(TMP, {recursive: true});
  console.log('OK', OUTF, (N / FPS).toFixed(1) + ' s', clips.length ? 'con voz' : 'sin voz');
})();
