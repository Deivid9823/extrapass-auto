/* Jugadoras con animaciones de Mixamo encima del motor 3D de la pizarra.
   El motor calcula posiciones, rumbo y estado (bote, pase, defensa, tiro…);
   aquí se pone el muñeco (X Bot) con equipación de baloncesto, la animación que toca
   y los brazos colocados a mano donde Mixamo no tiene la postura de baloncesto. */
window.__mx = (() => {
  const T = THREE, B = 'https://cdn.jsdelivr.net/npm/three@0.147.0/mixamo/';
  const FILES = {idle: 'Breathing Idle', jog: 'Jog Forward', run: 'Run', drib: 'Dribble', gk: 'Goalkeeper Idle', side: 'Goalkeeper Sidestep',
    strafeL: 'Left Strafe', back: 'Running Backward', throw: 'Throw'};
  const LOWER = /Hips|UpLeg|Leg|Foot|Toe/;
  const SKIN = ['#8D5A3B', '#C68E68', '#E5B898', '#6B4228', '#D9A17E'], HAIR = ['#1B1410', '#3A2618', '#5C3A1E', '#1B1410', '#B48A54'];
  let base = null, dribMins = null; const clips = {};
  const inPlace = c => { c.tracks.forEach(t => { if(!/Hips\.position$/.test(t.name)) return; const v = t.values; for(let i = 0; i < v.length; i += 3){ v[i] = 0; v[i + 2] = 0; } }); return c; };
  const part = (c, lower, name) => { const k = c.clone(); k.name = name; k.tracks = k.tracks.filter(t => LOWER.test(t.name.split('.')[0]) === lower); return k; };
  async function load(){
    const L = new T.FBXLoader();
    base = await L.loadAsync(B + encodeURIComponent(window.__mxModel || 'X Bot') + '.fbx');
    for(const [k, f] of Object.entries(FILES)){ const o = await L.loadAsync(B + encodeURIComponent(f) + '.fbx'); clips[k] = inPlace(o.animations[0]); clips[k].name = k; }
    clips.dribU = part(clips.drib, false, 'dribU'); clips.idleU = part(clips.idle, false, 'idleU');
    ['jog', 'run', 'strafeL', 'back', 'gk', 'side'].forEach(k => { clips[k + 'L'] = part(clips[k], true, k + 'L'); });
    // momentos del bote en que la mano derecha está más baja (contacto con el balón)
    const o = T.SkeletonUtils.clone(base), m = new T.AnimationMixer(o), a = m.clipAction(clips.drib); a.play();
    const hand = o.getObjectByName('mixamorigRightHand'), ys = [], N = 120, D = clips.drib.duration, v = new T.Vector3();
    for(let i = 0; i < N; i++){ m.setTime(i*D/N); o.updateMatrixWorld(true); ys.push(hand.getWorldPosition(v).y); }
    dribMins = []; for(let i = 0; i < N; i++){ const p = ys[(i - 1 + N) % N], n = ys[(i + 1) % N]; if(ys[i] <= p && ys[i] < n) dribMins.push(i*D/N); }
    if(dribMins.length < 2) dribMins = [0, D/3, 2*D/3];
    window.__dribMins = dribMins;
  }
  // ---- equipación: color por zona del cuerpo según el hueso que más pesa en cada vértice ----
  function paint(mesh, kit, skin){
    const g = mesh.geometry.clone(), si = g.attributes.skinIndex, sw = g.attributes.skinWeight, bones = mesh.skeleton.bones.map(b => b.name), n = si.count, pos = g.attributes.position;
    const C = {jersey: new T.Color(kit.shirt), trim: new T.Color(kit.trim), shorts: new T.Color(kit.short || kit.shirt), skin: new T.Color(skin), shoe: new T.Color(kit.shoe || '#EDEDED'), sock: new T.Color('#F4F4F4')};
    const col = new Float32Array(n*3);
    for(let i = 0; i < n; i++){
      let best = 0, bw = -1; for(let j = 0; j < 4; j++){ const w = sw.array[i*4 + j]; if(w > bw){ bw = w; best = si.array[i*4 + j]; } }
      const bn = bones[best].replace('mixamorig', ''), y = pos.getY(i); let c = C.skin;
      if(/^Spine/.test(bn)) c = C.jersey;
      else if(/Shoulder$/.test(bn)) c = C.jersey;
      else if(/^Hips$/.test(bn) || /UpLeg$/.test(bn)) c = C.shorts;
      else if(/Foot$|Toe/.test(bn)) c = C.shoe;
      else if(/Leg$/.test(bn)) c = y < 24 ? C.sock : C.skin;
      col[i*3] = c.r; col[i*3 + 1] = c.g; col[i*3 + 2] = c.b; }
    g.setAttribute('color', new T.BufferAttribute(col, 3)); mesh.geometry = g;
    mesh.material = new T.MeshStandardMaterial({vertexColors: true, roughness: .62, metalness: 0});
  }
  function numberPlane(num, kit){
    const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
    g.font = '800 92px BC, Arial Black, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 10; g.strokeStyle = kit.shirt; g.strokeText(num, 64, 70); g.fillStyle = kit.num || kit.trim; g.fillText(num, 64, 70);
    const tx = new T.CanvasTexture(c); tx.encoding = T.sRGBEncoding;
    return new T.Mesh(new T.PlaneGeometry(18, 18), new T.MeshStandardMaterial({map: tx, transparent: true, roughness: .6, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2}));
  }
  function makeBody(kit, seed, num){
    const o = T.SkeletonUtils.clone(base); o.scale.setScalar(.0092);
    const skin = SKIN[seed % SKIN.length];
    o.traverse(n => { if(!n.isSkinnedMesh) return; n.castShadow = true; n.frustumCulled = false; paint(n, kit, skin); });
    const sp = o.getObjectByName('mixamorigSpine2'), head = o.getObjectByName('mixamorigHead');
    const back = numberPlane(num, kit); back.position.set(0, 2, -14.5); back.rotation.y = Math.PI; sp.add(back);
    const front = numberPlane(num, kit); front.scale.setScalar(.65); front.position.set(0, 3, 13.5); sp.add(front);
    // pelo recogido (coleta) y, a veces, cinta
    const hm = new T.MeshStandardMaterial({color: HAIR[seed % HAIR.length], roughness: .85});
    const cap = new T.Mesh(new T.SphereGeometry(11.6, 18, 12, 0, Math.PI*2, 0, Math.PI*.5), hm); cap.position.set(0, 10, -1.5); cap.rotation.x = -.3; head.add(cap);
    const tail = new T.Mesh(new T.SphereGeometry(5, 12, 10), hm); tail.scale.set(1, 1.7, 1); tail.position.set(0, 6, -13); tail.rotation.x = .4; head.add(tail);
    if(seed % 2){ const band = new T.Mesh(new T.TorusGeometry(11, 1.2, 6, 24), new T.MeshStandardMaterial({color: kit.trim, roughness: .5})); band.rotation.x = Math.PI/2 - .3; band.position.set(0, 10, -1); head.add(band); }
    head.children.forEach(m => { m.castShadow = true; });
    const mixer = new T.AnimationMixer(o), acts = {};
    Object.keys(clips).forEach(k => { const a = mixer.clipAction(clips[k]); a.play(); a.setEffectiveWeight(0); a.time = (seed*0.37 + k.length*.11) % clips[k].duration; acts[k] = a; });
    const bone = n => o.getObjectByName('mixamorig' + n);
    return {o, mixer, acts, seed, hand: {R: bone('RightHand'), L: bone('LeftHand')}, arm: {R: [bone('RightArm'), bone('RightForeArm'), bone('RightHand')], L: [bone('LeftArm'), bone('LeftForeArm'), bone('LeftHand')]}};
  }
  let W = null;
  async function setup(){
    if(!base) await load();
    const {scene, offA, defA} = window.__b3, kits = window.__mxKits;
    const all = offA.map((A, i) => ({A, def: false, i})).concat(defA.map((A, i) => ({A, def: true, i})));
    all.forEach(x => { x.body = makeBody(x.def ? kits.rival : kits.local, x.i + (x.def ? 5 : 0), String(x.i + 1)); scene.add(x.body.o);
      x.A.root.traverse(n => { if(n.isMesh) n.visible = false; }); x.prev = null; });
    W = all; return all.length;
  }
  // ---- brazos colocados: apuntar hombro->codo y codo->mano a direcciones del cuerpo ----
  const v1 = new T.Vector3(), v2 = new T.Vector3(), q1 = new T.Quaternion(), q2 = new T.Quaternion(), q3 = new T.Quaternion();
  function aimBone(bone, child, dir, w){
    bone.updateWorldMatrix(true, false); child.updateWorldMatrix(false, false);
    bone.getWorldPosition(v1); child.getWorldPosition(v2); const cur = v2.sub(v1).normalize();
    q1.setFromUnitVectors(cur, dir); bone.getWorldQuaternion(q2); q1.multiply(q2);
    bone.parent.getWorldQuaternion(q3); q3.invert().multiply(q1); bone.quaternion.slerp(q3, w); bone.updateMatrixWorld(true);
  }
  const toWorld = (h, x, y, z) => new T.Vector3(x*Math.cos(h) + z*Math.sin(h), y, -x*Math.sin(h) + z*Math.cos(h)).normalize();
  // dirección [brazo, antebrazo] en ejes de la jugadora: x>0 su izquierda, y arriba, z delante
  const POSES = {
    ball: {R: [[-.3, -.6, .74], [-.08, .3, .95]], L: [[.4, -.82, .4], [.25, -.4, .88]]},   // mano activa al balón, la otra baja
    trap: {R: [[-.25, .5, .83], [-.05, .93, .36]], L: [[.25, .5, .83], [.05, .93, .36]]},    // manos arriba cerrando el pase
    help: {R: [[-.25, -.9, .35], [-.05, -.5, .86]], L: [[.25, -.9, .35], [.1, -.35, .93]]},  // brazos sueltos, listas
    hold: {R: [[-.28, -.75, .6], [.62, .2, .76]], L: [[.28, -.75, .6], [-.62, .2, .76]]},    // balón al pecho
    recv: {R: [[-.22, -.3, .93], [.12, .18, .97]], L: [[.22, -.3, .93], [-.12, .18, .97]]},   // manos al frente para recibir
    set:  {R: [[-.25, .15, .95], [.15, .95, .25]], L: [[.32, .05, .95], [-.35, .9, .25]]},   // armado del tiro
    rel:  {R: [[-.08, .93, .36], [0, .97, .25]], L: [[.25, .7, .66], [-.2, .9, .38]]}};      // soltar
  function arms(x, pose, w, t){
    const b = x.body, h = x.A.heading || 0, P = POSES[pose];
    const wob = pose === 'trap' ? Math.sin(t*8 + b.seed)*.16 : pose === 'ball' ? Math.sin(t*4.5 + b.seed)*.12 : 0;
    ['R', 'L'].forEach((s, j) => { const [u, f] = P[s], A = b.arm[s], o = j ? -wob : wob;
      aimBone(A[0], A[1], toWorld(h, u[0], u[1] + o*.5, u[2]), w); aimBone(A[1], A[2], toWorld(h, f[0], f[1] + o, f[2]), w); });
  }
  function want(x, dt){
    const A = x.A, st = A.lastSt || {}, p = A.root.position, h = A.heading || 0;
    const v = x.prev ? [(p.x - x.prev[0])/Math.max(dt, 1e-3), (p.z - x.prev[1])/Math.max(dt, 1e-3)] : [0, 0]; x.prev = [p.x, p.z];
    x.vs = x.vs ? [x.vs[0] + (v[0] - x.vs[0])*Math.min(1, dt*8), x.vs[1] + (v[1] - x.vs[1])*Math.min(1, dt*8)] : v;
    const sp = Math.hypot(x.vs[0], x.vs[1]), fwd = x.vs[0]*Math.sin(h) + x.vs[1]*Math.cos(h), left = x.vs[0]*Math.cos(h) - x.vs[1]*Math.sin(h);
    const W = {}, ts = {}; let pose = null;
    const legs = () => { if(sp > 3.6){ W.runL = 1; ts.runL = Math.min(1.4, sp/4.6); } else if(sp > .6){ W.jogL = 1; ts.jogL = Math.min(1.4, Math.max(.6, sp/2.8)); } else W.gkL = 1; };
    if(!x.def){
      if(st.mode === 'drib'){ if(sp > .7){ W.dribU = 1; legs(); } else W.drib = 1; }
      else if(st.mode === 'catch'){ W.idleU = 1; legs(); pose = 'recv'; }   // «Receiver Catch» es una recepción en plancha: aquí, de pie
      else if(st.mode === 'pass') W.throw = 1;
      else if(st.mode === 'shot'){ W.idle = 1; pose = (st.q || 0) < .42 ? 'set' : 'rel'; }
      else if(st.mode === 'hold'){ W.idleU = 1; W.gkL = 1; ts.gkL = .5; pose = 'hold'; }
      else if(st.mode === 'screen'){ W.idle = 1; ts.idle = .6; }
      else if(sp > 3.6){ W.run = 1; ts.run = Math.min(1.4, sp/4.6); }
      else if(sp > .6){ W.jog = 1; ts.jog = Math.min(1.4, Math.max(.6, sp/2.8)); }
      else W.idle = 1;
    } else {
      const role = st.role || 'help';
      if(sp > 3.6 && fwd > 0){ W.run = 1; ts.run = Math.min(1.4, sp/4.6); }
      else {
        pose = role === 'trap' ? 'trap' : role === 'ball' ? 'ball' : 'help'; W.idleU = 1;
        if(sp < .5){ W.gkL = 1; ts.gkL = role === 'trap' ? 1.4 : 1; }
        else if(Math.abs(left) > Math.abs(fwd)*.8){ const k = left < 0 ? 'sideL' : 'strafeLL'; W[k] = 1; ts[k] = Math.min(1.5, Math.max(.7, sp/2.2)); }
        else if(fwd < 0){ W.backL = 1; ts.backL = Math.min(1.4, Math.max(.7, -fwd/2.6)); }
        else { W.jogL = 1; ts.jogL = Math.min(1.4, Math.max(.6, sp/2.8)); }
      }
    }
    return {W, ts, pose};
  }
  let clock = 0;
  function update(dt){
    if(!W) return; clock += dt;
    W.forEach(x => { const b = x.body, A = x.A, r = want(x, dt), k = x.init ? Math.min(1, dt*6) : 1; x.init = true;
      Object.entries(b.acts).forEach(([n, a]) => { const t = r.W[n] || 0, w = a.getEffectiveWeight(); a.setEffectiveWeight(w + (t - w)*k); a.timeScale = r.ts[n] || 1; });
      b.mixer.update(dt);
      b.o.position.set(A.root.position.x, A.root.position.y, A.root.position.z); b.o.rotation.y = A.heading || 0; b.o.updateMatrixWorld(true);
      x.pw = x.pw == null ? (r.pose ? 1 : 0) : x.pw + ((r.pose ? 1 : 0) - x.pw)*Math.min(1, dt*8);
      if(r.pose) x.lastPose = r.pose; if(x.lastPose && x.pw > .02) arms(x, x.lastPose, Math.min(1, x.pw), clock);
    });
  }
  // balón: en la mano derecha de quien bota, botando al ritmo de su brazo
  function ball(ballObj, holderIdx, mode){
    if(!W || holderIdx < 0) return;
    const x = W[holderIdx], b = x.body;
    const hR = b.hand.R.getWorldPosition(new T.Vector3()), hL = b.hand.L.getWorldPosition(new T.Vector3());
    if(mode === 'drib'){
      const act = b.acts.drib.getEffectiveWeight() >= b.acts.dribU.getEffectiveWeight() ? b.acts.drib : b.acts.dribU, D = clips.drib.duration, t = ((act.time % D) + D) % D;
      const m = dribMins; let t0 = m[m.length - 1] - D, t1 = m[0];
      for(let i = 0; i < m.length; i++){ if(m[i] > t){ t1 = m[i]; t0 = i ? m[i - 1] : m[m.length - 1] - D; break; } if(i === m.length - 1){ t0 = m[i]; t1 = m[0] + D; } }
      const u = (t - t0)/(t1 - t0), s = Math.sin(Math.PI*Math.min(1, Math.max(0, u)));
      const fwd = toWorld(x.A.heading || 0, 0, 0, 1);
      ballObj.position.set(hR.x + fwd.x*.05, (hR.y - .12)*(1 - s) + .12*s, hR.z + fwd.z*.05);
    } else if(mode === 'hold' || mode === 'catch' || mode === 'shot'){
      ballObj.position.set((hR.x + hL.x)/2, (hR.y + hL.y)/2 + .04, (hR.z + hL.z)/2);
    }
  }
  return {setup, update, ball};
})();
