'use strict';
/* FitScan – the body figure in 3D (WebGL, no library). A real human mesh: the MakeHuman base model (CC0), a young adult
   with ideal proportions, built into body/m.bin and body/f.bin by tools/body_build.py. Each file carries the body and
   five shapes to blend – muscle average/max × weight min/average/max – plus a soft map of the 14 muscle groups.
   Every muscle region grows with its own score (the real muscle shape, only where that muscle is), the body fat sets
   the weight shape. Everybody starts above average – a fit figure that looks good at any stage.
   Shading like a studio body scan: the person's skin tone, navy sports shorts (and a top for women), soft key light,
   cool fill, a faint blue rim, ambient occlusion from the creases. A drawn face: painted eyes with the lid's shadow and a
   catchlight, brows in the hair colour, a lash line, the features a little smoothed. The muscles are tinted by level, growth, or where fat came
   and went. Hair in the style and colour the person picked (hair3d.js), sculpted like the body, with a soft sheen.
   Drawn only when something changes (turning, a tap, the intro spin, the time-lapse). One canvas and one WebGL context
   for the whole app, moved into each new card. No WebGL or no file: the flat figure stays. */
const B3 = (() => {
  const MAIN = ['chest', 'back', 'shoulders', 'biceps', 'triceps', 'quads', 'hams', 'glutes', 'calves', 'abs'];
  let cv = null, gl = null, pr = null, loc = {}, failed = false, raf = 0, zraf = 0, ro = null, M = null, host = null, Hm = null;
  const MB = {}, HB = {};   // the buffers of the body and of the hair
  const st = { yaw: 0.35, sel: -1, vals: [], mode: 'lv', fat: 0, body: null, onPick: null, fast: false, bodyKey: '', hair: null, hairKey: '', zoom: 0 };
  const files = {};
  const c01 = x => Math.min(1, Math.max(0, x));
  const sstep = (a, b, x) => { const k = c01((x - a) / (b - a)); return k * k * (3 - 2 * k); };
  const BLUE = [0.16, 0.46, 1.0], GREEN = [0.08, 0.76, 0.5], ORANGE = [1.0, 0.42, 0.12], AMBER = [1.0, 0.68, 0.2], CYAN = [0.25, 0.78, 0.95];

  // ---------- The model file ----------
  const load = sex => files[sex] ||= fetch(`body/${sex}.bin`).then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.arrayBuffer(); }).then(parse);
  function parse(buf) {
    const dv = new DataView(buf);
    if (String.fromCharCode(...new Uint8Array(buf, 0, 4)) !== 'FSB2') throw new Error('format');
    const n = dv.getUint32(4, true), nt = dv.getUint32(8, true), nd = dv.getUint32(12, true), sc = dv.getFloat32(16, true);
    const marks = Array.from({ length: 8 }, (_, i) => dv.getFloat32(20 + 4 * i, true));
    let o = 52;
    const vec = () => { const a = new Int16Array(buf, o, n * 3), r = new Float32Array(n * 3); o += n * 6; for (let i = 0; i < r.length; i++) r[i] = a[i] * sc; return r; };
    const base = vec(), D = Array.from({ length: nd }, vec);
    const idx = new Uint16Array(buf, o, nt * 3); o += nt * 6;
    const mid = new Uint8Array(buf, o, n * 3); o += n * 3;
    const mw = new Uint8Array(buf, o, n * 3); o += n * 3;
    const part = new Uint8Array(buf, o, n);
    // where fat goes on: how far the heavy shape moves each point, 0–1
    const fatv = new Float32Array(n), F = D[3]; let fmax = 0;
    for (let i = 0; i < n; i++) { fatv[i] = Math.hypot(F[3 * i], F[3 * i + 1], F[3 * i + 2]); fmax = Math.max(fmax, fatv[i]); }
    for (let i = 0; i < n; i++) fatv[i] = sstep(0.12, 0.85, fatv[i] / fmax);
    const id = new Float32Array(n);
    for (let i = 0; i < n; i++) id[i] = mid[3 * i] !== 255 && mw[3 * i] > 70 ? mid[3 * i] : 254;
    const cen = f => { const c = [0, 0, 0]; let k = 0; for (let i = 0; i < n; i++) if (f(i)) { c[0] += base[3 * i]; c[1] += base[3 * i + 1]; c[2] += base[3 * i + 2]; k++; } return c.map(x => x / (k || 1)); };
    const eL = cen(i => part[i] === 1 && base[3 * i] > 0), eR = cen(i => part[i] === 1 && base[3 * i] < 0), hc = cen(i => part[i] === 2 && base[3 * i + 1] > marks[7] - 2);
    let eRad = 0; for (let i = 0; i < n; i++) if (part[i] === 1) { const c = base[3 * i] > 0 ? eL : eR; eRad = Math.max(eRad, Math.hypot(base[3 * i] - c[0], base[3 * i + 1] - c[1], base[3 * i + 2] - c[2])); }
    eRad *= 1.08;
    return { eL, eR, hc, eRad, n, nt, base, D, idx, mid, mw, part, marks, fatv, id, pos: new Float32Array(n * 3), nor: new Float32Array(n * 3), ao: new Float32Array(n), tint: new Float32Array(n * 4) };
  }

  // ---------- The shape: muscle per region, fat for the whole body ----------
  const mparam = s => 0.62 + 0.38 * c01(s / 0.85);   // 0.5: average muscle, 1: the most
  function wparam(b) {
    if (b.bf == null) return 0.45;
    const c = b.sex === 'f' ? 26 : 17;
    return Math.min(0.78, Math.max(0.18, 0.5 + (b.bf - c) / 30));
  }
  function shape() {
    const { n, base, D, mid, mw, pos } = M, b = st.body, mu = b.mu || {};
    const avg = MAIN.reduce((a, k) => a + (mu[k] || 0), 0) / MAIN.length;
    const mp = GX_MU.map(([k]) => mparam(mu[k] || 0)), mg = mparam(0.7 * avg + 0.3 * (b.base ?? 0.3));
    const wt = wparam(b), wl = Math.max(0, (0.5 - wt) * 2), wh = Math.max(0, (wt - 0.5) * 2), wa = 1 - wl - wh;
    const [D0, D1, D2, D3, D4] = D;
    for (let i = 0; i < n; i++) {
      let s = 0, ws = 0;
      for (let j = 0; j < 3; j++) { const k = mid[3 * i + j]; if (k !== 255) { const w = mw[3 * i + j] / 255; s += w * mp[k]; ws += w; } }
      const t = c01(((s + (1 - Math.min(1, ws)) * mg) - 0.5) * 2);
      const c0 = (1 - t) * wl, c1 = t * wl, c2 = t * wa, c3 = (1 - t) * wh, c4 = t * wh;
      for (let a = 3 * i; a < 3 * i + 3; a++) pos[a] = base[a] + c0 * D0[a] + c1 * D1[a] + c2 * D2[a] + c3 * D3[a] + c4 * D4[a];
    }
    // the face a little simpler, closer to the drawn style of the body; the hair sits on the head as it was
    M.pos0 = pos.slice(); smoothFace(5);
    normals(M);
  }
  // the face simplified: Taubin smoothing (no shrinking) of the front of the head, fading out to the ears, chin and brow
  function smoothFace(it) {
    const { n, nt, idx, base, part, pos, hc } = M;
    if (!M.adj) {
      const deg = new Uint32Array(n + 1);
      for (let f = 0; f < nt * 3; f++) deg[idx[f] + 1] += 2;
      for (let i = 0; i < n; i++) deg[i + 1] += deg[i];
      const nb = new Uint32Array(deg[n]), fill = deg.slice(0, n);
      for (let f = 0; f < nt; f++) for (let e = 0; e < 3; e++) { const a = idx[3 * f + e], b = idx[3 * f + (e + 1) % 3]; nb[fill[a]++] = b; nb[fill[b]++] = a; }
      const fv = [], fw = [];
      for (let i = 0; i < n; i++) {
        if (part[i] === 1) continue;
        const y = base[3 * i + 1], z = base[3 * i + 2], x = base[3 * i];
        const w = sstep(hc[1] - 1.5, hc[1] - 1.2, y) * sstep(hc[2] - 0.05, hc[2] + 0.45, z) * (1 - sstep(0.55, 0.8, Math.abs(x)));
        if (w > 0.01) { fv.push(i); fw.push(w); }
      }
      M.adj = { deg, nb }; M.fv = Uint32Array.from(fv); M.fw = Float32Array.from(fw);
    }
    const { deg, nb } = M.adj, fv = M.fv, fw = M.fw, tmp = new Float32Array(fv.length * 3);
    for (let r = 0; r < it * 2; r++) {
      const lam = r % 2 ? -0.53 : 0.5;
      for (let j = 0; j < fv.length; j++) {
        const i = fv[j]; let ax = 0, ay = 0, az = 0; const k0 = deg[i], k1 = deg[i + 1];
        for (let k = k0; k < k1; k++) { const q = 3 * nb[k]; ax += pos[q]; ay += pos[q + 1]; az += pos[q + 2]; }
        const c = k1 - k0 || 1, w = lam * fw[j];
        tmp[3 * j] = pos[3 * i] + w * (ax / c - pos[3 * i]); tmp[3 * j + 1] = pos[3 * i + 1] + w * (ay / c - pos[3 * i + 1]); tmp[3 * j + 2] = pos[3 * i + 2] + w * (az / c - pos[3 * i + 2]);
      }
      for (let j = 0; j < fv.length; j++) { const i = fv[j]; pos[3 * i] = tmp[3 * j]; pos[3 * i + 1] = tmp[3 * j + 1]; pos[3 * i + 2] = tmp[3 * j + 2]; }
    }
  }
  // smooth normals, and ambient occlusion from how deep each point lies between its neighbours (body or hair)
  function normals(G) {
    const { n, nt, idx, pos, nor, ao } = G, sum = new Float32Array(n * 3), cnt = new Float32Array(n);
    nor.fill(0);
    for (let f = 0; f < nt; f++) {
      const a = 3 * idx[3 * f], b = 3 * idx[3 * f + 1], c = 3 * idx[3 * f + 2];
      const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      nor[a] += nx; nor[a + 1] += ny; nor[a + 2] += nz; nor[b] += nx; nor[b + 1] += ny; nor[b + 2] += nz; nor[c] += nx; nor[c + 1] += ny; nor[c + 2] += nz;
      sum[a] += pos[b] + pos[c]; sum[a + 1] += pos[b + 1] + pos[c + 1]; sum[a + 2] += pos[b + 2] + pos[c + 2];
      sum[b] += pos[a] + pos[c]; sum[b + 1] += pos[a + 1] + pos[c + 1]; sum[b + 2] += pos[a + 2] + pos[c + 2];
      sum[c] += pos[a] + pos[b]; sum[c + 1] += pos[a + 1] + pos[b + 1]; sum[c + 2] += pos[a + 2] + pos[b + 2];
      cnt[a / 3] += 2; cnt[b / 3] += 2; cnt[c / 3] += 2;
    }
    for (let i = 0; i < n; i++) {
      const p = 3 * i, l = Math.hypot(nor[p], nor[p + 1], nor[p + 2]) || 1;
      nor[p] /= l; nor[p + 1] /= l; nor[p + 2] /= l;
      const k = cnt[i] || 1, dx = sum[p] / k - pos[p], dy = sum[p + 1] / k - pos[p + 1], dz = sum[p + 2] / k - pos[p + 2];
      const e = Math.hypot(dx, dy, dz) + 0.02, cav = (dx * nor[p] + dy * nor[p + 1] + dz * nor[p + 2]) / e;
      ao[i] = 1 - 0.55 * sstep(0.02, 0.55, cav);
    }
    // a little smoother
    const a2 = ao.slice(), s2 = new Float32Array(n), c2 = new Float32Array(n);
    for (let f = 0; f < nt * 3; f++) { const i = idx[f], j = idx[f - (f % 3) + ((f + 1) % 3)]; s2[i] += a2[j]; c2[i]++; s2[j] += a2[i]; c2[j]++; }
    for (let i = 0; i < n; i++) ao[i] = 0.5 * a2[i] + 0.5 * (c2[i] ? s2[i] / c2[i] : a2[i]);
  }

  // ---------- The colours ----------
  function muCol(k) {
    const v = st.vals[k] ?? 0;
    let c, a;
    if (st.mode === 'gr') { const x = Math.max(-1, Math.min(1, v / 0.15)); c = x >= 0 ? GREEN : ORANGE; a = 0.04 + 0.66 * sstep(0, 1, Math.abs(x)); }
    else { c = BLUE; a = 0.62 * sstep(0.2, 0.88, v) ** 1.25; }
    if (st.sel >= 0) a = k === st.sel ? Math.max(a, 0.8) : a * 0.12;
    return [c, a];
  }
  function colors() {
    const { n, mid, mw, tint, fatv } = M;
    if (st.mode === 'ft') {
      const k = c01(Math.abs(st.fat) / 4) * 0.9, c = st.fat >= 0 ? AMBER : CYAN;
      for (let i = 0; i < n; i++) { tint[4 * i] = c[0]; tint[4 * i + 1] = c[1]; tint[4 * i + 2] = c[2]; tint[4 * i + 3] = fatv[i] * k; }
      return;
    }
    const C = GX_MU.map((_, k) => muCol(k));
    for (let i = 0; i < n; i++) {
      let r = 0, g = 0, b = 0, w = 0;
      for (let j = 0; j < 3; j++) {
        const k = mid[3 * i + j]; if (k === 255) continue;
        const [c, a] = C[k], q = mw[3 * i + j] / 255 * a; r += q * c[0]; g += q * c[1]; b += q * c[2]; w += q;
      }
      const p = 4 * i; tint[p] = w ? r / w : 0; tint[p + 1] = w ? g / w : 0; tint[p + 2] = w ? b / w : 0; tint[p + 3] = Math.min(1, w);
    }
  }

  // ---------- WebGL ----------
  const VS = `attribute vec3 aPos,aNor,aRef;attribute vec4 aTint;attribute float aAo,aId,aPart;
uniform mat4 uVP;varying vec3 vN,vP,vR;varying vec4 vT;varying float vAo,vId,vPart;
void main(){vN=aNor;vP=aPos;vR=aRef;vT=aTint;vAo=aAo;vId=aId;vPart=aPart;gl_Position=uVP*vec4(aPos,1.);}`;
  const FS = `precision highp float;
varying vec3 vN,vP,vR;varying vec4 vT;varying float vAo,vId,vPart;
uniform vec3 uEye,uKey,uFill,uSkin,uEL,uER,uHC,uBrow;uniform vec4 uCl,uHair;uniform vec2 uSh;uniform float uPick,uERad,uBrowW;
float band(float y,float lo,float hi){return smoothstep(lo-.03,lo+.03,y)*(1.-smoothstep(hi-.03,hi+.03,y));}
void main(){
  if(uPick>.5){gl_FragColor=vId>253.5?vec4(0.,1.,0.,1.):vec4((floor(vId+.5)+1.)/15.,1.,0.,1.);return;}
  vec3 n=normalize(vN),v=normalize(uEye-vP);
  // the body is closed: a back face in view pokes through (the nostril walls through the cheeks) – leave it out, the skin
  // in front shows. The hair's inside is lit as itself; a body normal turned away turns to the silhouette, no jump.
  if(uHair.w<.5&&!gl_FrontFacing)discard;
  float nv=dot(n,v);if(nv<0.)n=uHair.w>.5?-n:normalize(n-v*nv*1.05);
  float fre=pow(1.-max(dot(n,v),0.),3.);
  if(uHair.w>.5){
    // hair: the colour in soft strands (vR: around, along, kind – 0 cap, 1 ponytail, 2 bun), a sheen along the strands
    vec3 T=vT.xyz-n*dot(vT.xyz,n);T=dot(T,T)>1e-6?normalize(T):vec3(0.,1.,0.);
    float u=vR.x*6.2832,str=.5+.5*sin(u*31.+sin(u*7.+vR.y*5.)*1.9+vR.y*2.),str2=.5+.5*sin(u*83.+sin(u*13.)*2.+vR.y*9.);
    vec3 alb=uHair.rgb*mix(.92,1.03,str)*mix(.98,1.02,str2);
    alb*=1.-.6*(step(.5,vR.z)-step(1.5,vR.z))*band(vR.y,.035,.085);
    vec3 a=alb*alb;
    float d1=max((dot(n,uKey)+.35)/1.35,0.),d2=max(dot(n,uFill),0.),hem=.5+.5*n.y,ao=vAo;
    vec3 h=normalize(uKey+v);float t1=dot(T,h),t2=dot(normalize(T+n*.3),h);
    float s1=pow(sqrt(max(1.-t1*t1,0.)),90.),s2=pow(sqrt(max(1.-t2*t2,0.)),22.);
    vec3 c=a*(vec3(1.,.97,.93)*d1*1.08+vec3(.45,.52,.7)*d2*.26+mix(vec3(.05,.06,.08),vec3(.25,.28,.36),hem))*ao
      +(vec3(.16)*mix(.55,1.,str)*s1+a*.5*s2)*ao*d1+vec3(.35,.55,1.)*fre*.16*ao;
    gl_FragColor=vec4(pow(clamp(c,0.,1.),vec3(.4545)),1.);return;
  }
  vec3 ec=distance(vR,uEL)<distance(vR,uER)?uEL:uER;
  float eye=step(distance(vR,ec),uERad);
  float tor=1.-step(.5,vPart);
  // the top: up to the shoulders, a round neckline (deeper at the front)
  float ax=abs(vR.x),fr=smoothstep(-.2,.6,vR.z);
  float hi=uSh.y-mix(.55,1.05,fr)*exp(-ax*ax/mix(.5,.62,fr));
  float top=band(vR.y,uCl.z,hi)*smoothstep(uSh.x+.06,uSh.x-.06,ax+max(vR.y-uCl.z-.9,0.)*.35)*(1.-step(1.5,vPart));
  // the waistband rises towards the back, over the whole seat
  float cl=clamp(tor*band(vR.y,uCl.x,uCl.y+.22*(1.-fr))+top,0.,1.);
  vec3 alb=mix(uSkin,vec3(.1,.15,.3),cl);
  // the eyes: iris and pupil looking ahead, the upper lid's shadow, a catchlight (below)
  if(eye>.5){
    vec3 qe=normalize(vR-ec);float fz=qe.z,ir=smoothstep(.875,.895,fz),pu=smoothstep(.962,.972,fz);
    alb=mix(mix(vec3(.88,.86,.84),mix(vec3(.3,.19,.11),vec3(.42,.28,.16),smoothstep(.9,.95,fz)),ir),vec3(.02),pu);
    alb*=mix(1.,.5,smoothstep(.1,.5,qe.y));
  } else {
    // drawn on: brows in the hair colour, a lash line along the upper lid
    float r=uERad/1.08;vec3 q=(vR-ec)/r;float u=q.x*sign(ec.x),front=smoothstep(.2,.9,q.z+1.2);
    float bc=1.62+.28*(1.-pow((u-.15)/1.35,2.)),th=uBrowW*mix(.3,.13,smoothstep(-.7,1.4,u));
    float br=smoothstep(th,th*.55,abs(q.y-bc))*smoothstep(-1.25,-.95,u)*smoothstep(1.7,1.4,u)*front;
    alb=mix(alb,uBrow,br*.92);
    float ln=(1.-smoothstep(1.06,1.3,length(q)))*mix(.08,1.,smoothstep(-.1,.35,q.y))*step(-.2,q.z);
    alb*=1.-.75*ln;
  }
  // the muscles tinted by level (or growth, or fat): the colour as a filter over skin or cloth, so blue stays blue on any tone
  float mt=clamp(vT.a,0.,1.);
  alb=mix(alb,clamp(alb*vT.rgb*1.5+vT.rgb*.22,0.,1.),mt*.85);
  vec3 a=alb*alb;
  float d1=max((dot(n,uKey)+.3)/1.3,0.),d2=max(dot(n,uFill),0.),hem=.5+.5*n.y;
  vec3 hk=normalize(uKey+v);
  float sp=pow(max(dot(n,hk),0.),mix(30.,12.,cl))*mix(.09,.06,cl)+eye*pow(max(dot(n,hk),0.),260.)*1.4;
  float ao=vAo,face=smoothstep(uHC.y-1.5,uHC.y-1.2,vR.y)*smoothstep(uHC.z,uHC.z+.4,vR.z);
  vec3 c=a*(vec3(1.,.97,.93)*d1*1.05*mix(1.,ao,.5)+vec3(.45,.52,.7)*d2*.26+mix(vec3(.06,.07,.1),vec3(.26,.29,.38),hem)*ao)
    +sp*ao+vec3(.35,.55,1.)*fre*.32*ao*(1.-face);
  // skin warms where the light turns into shadow
  c+=a*vec3(.2,.05,.01)*(1.-cl)*(1.-eye)*d1*(1.-d1)*2.*ao;
  // ... and glow in their colour, so they read on every skin tone and on the navy clothes
  c+=vT.rgb*vT.rgb*mt*.22*(.55+.45*d1)*ao;
  gl_FragColor=vec4(pow(clamp(c,0.,1.),vec3(.4545)),1.);
}`;
  function init() {
    if (gl || failed) return !!gl;
    cv = document.createElement('canvas'); cv.className = 'bd-cv'; cv.setAttribute('role', 'img');
    gl = cv.getContext('webgl', { antialias: false, alpha: true, premultipliedAlpha: true, preserveDrawingBuffer: false, powerPreference: 'low-power' });
    if (!gl) { failed = true; return false; }
    try {
      const sh = (type, s) => { const o = gl.createShader(type); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; };
      pr = gl.createProgram(); gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pr);
      if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(pr));
    } catch (e) { console.warn('3D figure:', e.message); failed = true; gl = null; return false; }
    gl.useProgram(pr);
    loc = {};
    for (const a of ['aPos', 'aNor', 'aRef', 'aTint', 'aAo', 'aId', 'aPart']) loc[a] = gl.getAttribLocation(pr, a);
    for (const u of ['uVP', 'uEye', 'uKey', 'uFill', 'uCl', 'uSh', 'uPick', 'uHair', 'uSkin', 'uEL', 'uER', 'uHC', 'uERad', 'uBrowW', 'uBrow']) loc[u] = gl.getUniformLocation(pr, u);
    cv.addEventListener('webglcontextlost', e => { e.preventDefault(); failed = true; gl = null; cv.closest('.bd-stage')?.classList.remove('gl'); });
    return true;
  }
  // the buffers of a mesh (B: MB or HB): positions, normals, occlusion and colours change, the rest stays
  const SIZE = { aPos: 3, aNor: 3, aRef: 3, aTint: 4, aAo: 1, aId: 1, aPart: 1 };
  function buf(B, name, data, dyn) { B[name] ||= gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, B[name]); gl.bufferData(gl.ARRAY_BUFFER, data, dyn ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW); }
  function bind(B) {
    for (const a in SIZE) if (loc[a] >= 0) { gl.bindBuffer(gl.ARRAY_BUFFER, B[a]); gl.enableVertexAttribArray(loc[a]); gl.vertexAttribPointer(loc[a], SIZE[a], gl.FLOAT, false, 0, 0); }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, B.idx);
  }
  function upload(what) {
    if (what.all) {
      buf(MB, 'aRef', M.base); buf(MB, 'aId', M.id); buf(MB, 'aPart', new Float32Array(M.part));
      MB.idx ||= gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, MB.idx); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, M.idx, gl.STATIC_DRAW);
    }
    if (what.all || what.shape) { buf(MB, 'aPos', M.pos, true); buf(MB, 'aNor', M.nor, true); buf(MB, 'aAo', M.ao, true); }
    buf(MB, 'aTint', M.tint, true);
  }
  // the hair: built anew when the style (or the body's sex) changes, moved along when the body changes
  function hair(shapeChanged) {
    const h = st.hair, key = `${st.body?.sex}:${h?.s || 'none'}`;
    let all = false;
    if (key !== st.hairKey) { st.hairKey = key; Hm = typeof HAIR !== 'undefined' && h ? HAIR.build(M.pos0 ? { ...M, pos: M.pos0 } : M, h.s) : null; all = !!Hm; }
    if (!Hm || !(all || shapeChanged)) return;
    HAIR.place(Hm, M.pos0 ? { ...M, pos: M.pos0 } : M); normals(Hm);
    if (all) {
      buf(HB, 'aRef', Hm.uv); buf(HB, 'aId', Hm.id); buf(HB, 'aPart', Hm.part);
      HB.idx ||= gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, HB.idx); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, Hm.idx, gl.STATIC_DRAW);
    }
    buf(HB, 'aPos', Hm.pos, true); buf(HB, 'aNor', Hm.nor, true); buf(HB, 'aAo', Hm.ao, true); buf(HB, 'aTint', Hm.tan, true);
  }
  // camera: around the figure, at the height of its middle, so it stands tall; zoomed (st.zoom 1) on head and shoulders
  function matrices(w, h) {
    const H = M.marks[7], zm = st.zoom, ty = H * (0.5 + 0.37 * zm), dist = H * 2.7 * (1 - 0.66 * zm), eye = [Math.sin(st.yaw) * dist, ty + H * 0.02, Math.cos(st.yaw) * dist];
    const f = 2.7 / 0.56, asp = w / h, near = dist * 0.5, far = dist * 1.6, fx = f / Math.max(asp, 0.001);
    const z = [eye[0], eye[1] - ty, eye[2]], zl = Math.hypot(...z), Z = z.map(x => x / zl);
    const X = [Z[2], 0, -Z[0]], xl = Math.hypot(...X); X[0] /= xl; X[2] /= xl;
    const Y = [Z[1] * X[2] - Z[2] * X[1], Z[2] * X[0] - Z[0] * X[2], Z[0] * X[1] - Z[1] * X[0]];
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const V = [X[0], Y[0], Z[0], 0, X[1], Y[1], Z[1], 0, X[2], Y[2], Z[2], 0, -dot(X, eye), -dot(Y, eye), -dot(Z, eye), 1];
    const P = [fx, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) / (near - far), -1, 0, 0, 2 * far * near / (near - far), 0];
    const VP = new Float32Array(16);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += P[k * 4 + r] * V[c * 4 + k]; VP[c * 4 + r] = s; }
    // the lights turn with the camera: the key from the upper left in front, the fill from the right
    const L = (x, y, zz) => { const v = [X[0] * x + Y[0] * y + Z[0] * zz, X[1] * x + Y[1] * y + Z[1] * zz, X[2] * x + Y[2] * y + Z[2] * zz], l = Math.hypot(...v); return v.map(q => q / l); };
    return { VP, eye, key: L(-0.55, 0.75, 0.65), fill: L(0.9, -0.05, 0.3) };
  }
  function draw(pick = false) {
    if (!gl || !M || !cv.isConnected) return;
    // at least twice the screen's resolution, shrunk by the browser: smooth edges without multisampling
    const dpr = Math.min(Math.max(window.devicePixelRatio || 1, 2), 3), w = Math.round(cv.clientWidth * dpr), h = Math.round(cv.clientHeight * dpr);
    if (!w || !h) return;
    if (!pick && (cv.width !== w || cv.height !== h)) { cv.width = w; cv.height = h; }
    gl.viewport(0, 0, cv.width, cv.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.enable(gl.DEPTH_TEST);
    const m = matrices(cv.width, cv.height), K = M.marks, f = st.body?.sex === 'f';
    gl.uniformMatrix4fv(loc.uVP, false, m.VP); gl.uniform3fv(loc.uEye, m.eye); gl.uniform3fv(loc.uKey, m.key); gl.uniform3fv(loc.uFill, m.fill);
    // shorts from mid-thigh to below the navel (women: high-waisted, their seat sits higher); a top over the chest for women
    gl.uniform4f(loc.uCl, K[1] - (f ? 0.95 : 1.15), K[3] - (f ? 0.3 : 0.5), f ? K[4] - 0.25 : 99, f ? K[5] + 0.35 : 99);
    gl.uniform2f(loc.uSh, 1.42, f ? K[6] + 0.9 : 99);
    gl.uniform1f(loc.uPick, pick ? 1 : 0);
    const lk = typeof HAIR !== 'undefined' ? HAIR.of(st.hair, st.body?.sex) : null, sk = lk ? HAIR.skin(lk.k) : [0.9, 0.72, 0.6];
    const hcol = st.hair && st.hair.s !== 'none' ? HAIR.hex(st.hair.c) : lk ? HAIR.hex(lk.c) : [0.25, 0.18, 0.12];
    gl.uniform3fv(loc.uSkin, sk); gl.uniform3fv(loc.uEL, M.eL); gl.uniform3fv(loc.uER, M.eR); gl.uniform3fv(loc.uHC, M.hc); gl.uniform1f(loc.uERad, M.eRad);
    gl.uniform1f(loc.uBrowW, f ? 0.9 : 1.2); gl.uniform3f(loc.uBrow, hcol[0] * 0.72, hcol[1] * 0.68, hcol[2] * 0.66);
    gl.uniform4f(loc.uHair, 0, 0, 0, 0); bind(MB);
    gl.drawElements(gl.TRIANGLES, M.nt * 3, gl.UNSIGNED_SHORT, 0);
    if (Hm) {
      const c = HAIR.hex(st.hair.c); gl.uniform4f(loc.uHair, c[0], c[1], c[2], 1); bind(HB);
      gl.drawElements(gl.TRIANGLES, Hm.nt * 3, gl.UNSIGNED_SHORT, 0);
    }
  }
  // which muscle is under a point of the screen (index into GX_MU, −1: none): one frame that draws ids instead of light
  // (drawn into a framebuffer of its own, so the picture on screen stays as it is)
  let fb = null, fbW = 0, fbH = 0;
  function probe(x, y) {
    if (!gl || !M) return -1;
    const r = cv.getBoundingClientRect(), dpr = cv.width / r.width, px = new Uint8Array(4), w = cv.width, h = cv.height;
    if (!fb || fbW !== w || fbH !== h) {
      if (fb) { gl.deleteFramebuffer(fb.f); gl.deleteRenderbuffer(fb.c); gl.deleteRenderbuffer(fb.d); }
      const f = gl.createFramebuffer(), c = gl.createRenderbuffer(), d = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, c); gl.renderbufferStorage(gl.RENDERBUFFER, gl.RGBA4, w, h);
      gl.bindRenderbuffer(gl.RENDERBUFFER, d); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, w, h);
      gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, c); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, d);
      fb = { f, c, d }; fbW = w; fbH = h;
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb.f); draw(true);
    gl.readPixels(Math.round((x - r.left) * dpr), Math.round((r.bottom - y) * dpr), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    // RGBA4: ids in steps of 17
    const id = Math.round(px[0] / 17);
    return px[1] > 127 && id > 0 && id <= GX_MU.length ? id - 1 : -1;
  }
  // bring the state into the buffers: the shape only when the body changed
  function refresh(all = false) {
    if (!M) return;
    const k = JSON.stringify(st.body), sh = k !== st.bodyKey;
    if (sh) { shape(); st.bodyKey = k; }
    colors(); upload({ all, shape: sh }); hair(sh || all);
  }
  const ease = k => 1 - (1 - k) ** 3;
  function animate(to, ms) {
    cancelAnimationFrame(raf);
    const from = st.yaw, t0 = performance.now();
    const step = now => { const k = Math.min(1, Math.max(0, (now - t0) / ms)); st.yaw = from + (to - from) * ease(k); st.fast = k < 1; draw(); if (k < 1) raf = requestAnimationFrame(step); };
    raf = requestAnimationFrame(step);
  }
  const reduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const face = a => a + Math.round((st.yaw - a) / (2 * Math.PI)) * 2 * Math.PI;
  const r3 = x => Math.round(x * 1000) / 1000;
  const bodyOf = D => ({ sex: D.sex === 'f' ? 'f' : 'm', bf: D.bf == null ? null : r3(D.bf), base: r3(D.base ?? 0.3), mu: Object.fromEntries(GX_MU.map(([k]) => [k, r3(D.mu?.[k] || 0)])) });

  // Put the figure into a stage: vals per muscle (GX_MU order) and the mode – 'lv' level, 'gr' growth, 'ft' fat (fat:
  // the change in body fat points). false: no WebGL – the caller keeps the flat figure. The model loads in the
  // background; until then (or when it cannot load) the flat figure shows.
  function mount(stage, D, { vals, mode = 'lv', fat = 0, hair = null, zoom = 0 }, onPick) {
    if (!init()) return false;
    host = stage; st.vals = vals; st.mode = mode; st.fat = fat; st.onPick = onPick; st.sel = -1; st.body = bodyOf(D); st.hair = hair; st.zoom = zoom; cancelAnimationFrame(zraf);
    const intro = $('#view')?.classList.contains('enter') && !reduce();
    load(st.body.sex).then(m => {
      if (host !== stage || !stage.isConnected || !gl) return;
      const fresh = M !== m; if (fresh) { M = m; st.bodyKey = ''; st.hairKey = ''; }
      refresh(fresh);
      cv.setAttribute('aria-label', t('Deine Muskeln in 3D – wischen zum Drehen, tippen für Details'));
      stage.prepend(cv); stage.classList.add('gl');
      ro?.disconnect(); ro = new ResizeObserver(() => draw()); ro.observe(cv);
      bindPointer();
      st.yaw = 0.35; draw();
      if (intro) { st.yaw = 0.35 - 2 * Math.PI; draw(); animate(0.35, 1700); }
    }).catch(e => console.warn('3D figure:', e.message));
    return true;
  }
  // turn by dragging; a tap without moving picks a muscle
  function bindPointer() {
    let x0 = null, y0 = 0, yaw0 = 0, moved = false, vx = 0, lt = 0, lx = 0;
    cv.onpointerdown = e => { x0 = e.clientX; y0 = e.clientY; yaw0 = st.yaw; moved = false; vx = 0; lt = performance.now(); lx = e.clientX; cancelAnimationFrame(raf); cv.setPointerCapture(e.pointerId); };
    cv.onpointermove = e => {
      if (x0 == null) return; const dx = e.clientX - x0;
      if (!moved && Math.abs(dx) < 6 && Math.abs(e.clientY - y0) < 6) return; moved = true;
      const now = performance.now(); vx = (e.clientX - lx) / Math.max(1, now - lt); lt = now; lx = e.clientX;
      st.yaw = yaw0 - dx * 0.011; st.fast = true; draw();
    };
    cv.onpointerup = e => {
      if (x0 == null) return; x0 = null;
      if (moved) { if (Math.abs(vx) > 0.25 && !reduce()) animate(st.yaw - vx * 0.011 * 260, 700); else { st.fast = false; draw(); } return; }
      st.onPick?.(probe(e.clientX, e.clientY));
    };
    cv.onpointercancel = () => { x0 = null; st.fast = false; draw(); };
  }
  // highlight one muscle (index into GX_MU, −1: none) and turn so it can be seen
  function select(i, view) {
    st.sel = i; if (M && gl) { colors(); upload({}); }
    if (view != null && !reduce()) animate(face(view), 650); else if (view != null) { st.yaw = face(view); draw(); } else draw();
  }
  const turnTo = view => reduce() ? (st.yaw = face(view), draw()) : animate(face(view), 750);
  // colours, body and angle at once, one frame (the time-lapse)
  function set({ vals, mode, fat, body, yaw, hair, fast = false }) {
    if (vals) st.vals = vals; if (mode) st.mode = mode; if (fat != null) st.fat = fat; if (body) st.body = bodyOf({ ...body, sex: st.body?.sex });
    if (hair !== undefined) st.hair = hair;
    if (yaw != null) { cancelAnimationFrame(raf); st.yaw = yaw; }
    st.fast = fast; if (!gl || !M) return; refresh(); draw();
  }
  // zoom in on head and shoulders (1) or out to the whole figure (0), turning to face the front
  function zoomTo(z) {
    cancelAnimationFrame(zraf); const z0 = st.zoom, y0 = st.yaw, y1 = face(z ? 0.3 : 0.35), t0 = performance.now(), ms = reduce() ? 0 : 520;
    const step = now => { const k = ms ? Math.min(1, (now - t0) / ms) : 1, e = ease(k); st.zoom = z0 + (z - z0) * e; if (z) st.yaw = y0 + (y1 - y0) * e; draw(); if (k < 1) zraf = requestAnimationFrame(step); };
    zraf = requestAnimationFrame(step);
  }
  return { mount, select, turnTo, set, zoomTo, probe, yaw: () => st.yaw, ok: () => !failed, ready: () => !!(M && cv?.isConnected), _pick: () => draw(true) };
})();
