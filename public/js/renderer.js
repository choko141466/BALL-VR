import { rgb } from './math.js';

const VS = `#version 300 es
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNorm;
layout(location=2) in vec3 iPos; layout(location=3) in vec3 iScale; layout(location=4) in vec3 iColor;
uniform mat4 uProj, uView;
out vec3 vNorm, vColor, vLocal, vHalf, vWorld;
void main(){
  vec3 w = aPos*iScale + iPos;
  vNorm = aNorm; vColor = iColor; vLocal = aPos*iScale; vHalf = iScale*0.5; vWorld = w;
  gl_Position = uProj*uView*vec4(w,1.0);
}`;
const FS = `#version 300 es
precision mediump float;
in vec3 vNorm, vColor, vLocal, vHalf, vWorld;
uniform vec3 uFog, uEye; uniform float uEdge, uFogAmt;
out vec4 o;
void main(){
  vec3 n = normalize(vNorm);
  float light = 0.55 + 0.45*max(dot(n, normalize(vec3(0.4,0.9,0.25))),0.0) + 0.08*n.x;
  vec3 c = vColor*light;
  if (uEdge > 0.5) {
    vec3 d = vHalf - abs(vLocal);
    float e = d.x+d.y+d.z - max(d.x,max(d.y,d.z));   // distance to nearest box edge
    c = mix(c, min(c*1.7+0.08, vec3(1.0)), 1.0-smoothstep(0.02,0.045,e));
  }
  float fog = smoothstep(18.0, 60.0, distance(vWorld,uEye))*uFogAmt;
  o = vec4(mix(c,uFog,fog),1.0);
}`;
const QVS = `#version 300 es
layout(location=0) in vec2 aPos; uniform mat4 uProj,uView,uModel; out vec2 vUv;
void main(){ vUv = vec2(aPos.x+0.5, 0.5-aPos.y); gl_Position = uProj*uView*uModel*vec4(aPos,0.0,1.0); }`;
const QFS = `#version 300 es
precision mediump float; in vec2 vUv; uniform sampler2D uTex; uniform float uAlpha; out vec4 o;
void main(){ vec4 c = texture(uTex,vUv); o = vec4(c.rgb, c.a*uAlpha); }`;
const VVS = `#version 300 es
out vec2 v; void main(){ vec2 p = vec2((gl_VertexID<<1)&2, gl_VertexID&2)*2.0-1.0; v=p; gl_Position=vec4(p,0.0,1.0); }`;
const VFS = `#version 300 es
precision mediump float; in vec2 v; uniform float uAmt, uFlash; out vec4 o;
void main(){ o = uFlash > 0.0 ? vec4(1.0,1.0,1.0,uFlash) : vec4(0.0,0.0,0.0, smoothstep(0.45,1.0,length(v))*uAmt); }`;

function cube() {
  const v = [];
  for (let axis = 0; axis < 3; axis++) for (const s of [-1, 1]) {
    const u = (axis+1)%3, w = (axis+2)%3;
    const corner = (a, b) => { const p=[0,0,0], n=[0,0,0]; p[axis]=s*0.5; p[u]=a*0.5; p[w]=b*0.5; n[axis]=s; return [...p, ...n]; };
    const q = s > 0 ? [[-1,-1],[1,-1],[1,1],[-1,1]] : [[-1,-1],[-1,1],[1,1],[1,-1]];
    for (const i of [0,1,2,0,2,3]) v.push(...corner(...q[i]));
  }
  return new Float32Array(v);
}
function sphere(lat, lon) {
  const v = [], at = (i, j) => {
    const t = Math.PI*i/lat, p = 2*Math.PI*j/lon;
    const n = [Math.sin(t)*Math.cos(p), Math.cos(t), -Math.sin(t)*Math.sin(p)];
    return [n[0]*0.5, n[1]*0.5, n[2]*0.5, ...n];
  };
  for (let i = 0; i < lat; i++) for (let j = 0; j < lon; j++)
    for (const [a,b] of [[0,0],[1,0],[1,1],[0,0],[1,1],[0,1]]) v.push(...at(i+a, j+b));
  return new Float32Array(v);
}

export class Renderer {
  constructor(canvas) {
    const gl = this.gl = canvas.getContext('webgl2', { antialias: true, alpha: false, xrCompatible: true, preserveDrawingBuffer: true });
    if (!gl) throw new Error('WebGL2 is not available in this browser');
    const program = (vs, fs) => {
      const p = gl.createProgram();
      for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
        const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
        gl.attachShader(p, s);
      }
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
      const u = {};
      for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) {
        const n = gl.getActiveUniform(p, i).name; u[n] = gl.getUniformLocation(p, n);
      }
      return { p, u };
    };
    this.solid = program(VS, FS); this.quad = program(QVS, QFS); this.vig = program(VVS, VFS);
    this.meshes = { cube: this.mesh(cube()), sphereLo: this.mesh(sphere(8, 12)), sphere: this.mesh(sphere(12, 18)), sphereHi: this.mesh(sphere(18, 26)) };
    this.quadVao = gl.createVertexArray(); gl.bindVertexArray(this.quadVao);
    const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-.5,-.5, .5,-.5, .5,.5, -.5,-.5, .5,.5, -.5,.5]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.empty = gl.createVertexArray();
    gl.bindVertexArray(null);
    this.lists = { cube: [], sphere: [] };
    this.colorCache = new Map();
    this.quality = 'medium';
  }

  mesh(data) {
    const gl = this.gl, vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    const vb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    for (const i of [0,1]) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 24, i*12); }
    const ib = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, ib);
    for (const i of [2,3,4]) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 36, (i-2)*12); gl.vertexAttribDivisor(i, 1); }
    return { vao, ib, count: data.length / 6 };
  }

  begin() { this.lists.cube.length = 0; this.lists.sphere.length = 0; }
  color(hex) { let c = this.colorCache.get(hex); if (!c) { if (this.colorCache.size > 500) this.colorCache.clear(); this.colorCache.set(hex, c = rgb(hex)); } return c; }
  cube(x,y,z, w,h,d, hex) { this.lists.cube.push(x,y,z, w,h,d, ...this.color(hex)); }
  sphere(p, dia, hex) { this.lists.sphere.push(p[0],p[1],p[2], dia,dia,dia, ...this.color(hex)); }

  upload() {
    const gl = this.gl;
    this.drawList = [
      [this.meshes.cube, this.lists.cube, this.quality === 'low' ? 0 : 1],
      [this.meshes[this.quality === 'low' ? 'sphereLo' : this.quality === 'high' ? 'sphereHi' : 'sphere'], this.lists.sphere, 0],
    ];
    for (const [m, list] of this.drawList) { gl.bindBuffer(gl.ARRAY_BUFFER, m.ib); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(list), gl.DYNAMIC_DRAW); }
  }

  drawScene(proj, view, eye, sky) {
    const gl = this.gl, { p, u } = this.solid;
    gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE); gl.disable(gl.BLEND); gl.depthMask(true);
    gl.useProgram(p);
    gl.uniformMatrix4fv(u.uProj, false, proj); gl.uniformMatrix4fv(u.uView, false, view);
    gl.uniform3fv(u.uFog, sky); gl.uniform3fv(u.uEye, eye); gl.uniform1f(u.uFogAmt, this.quality === 'low' ? 0 : 0.85);
    for (const [m, list, edge] of this.drawList) {
      if (!list.length) continue;
      gl.uniform1f(u.uEdge, edge); gl.bindVertexArray(m.vao);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, m.count, list.length / 9);
    }
  }

  texture(source, tex) {
    const gl = this.gl;
    tex ||= gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]])
      gl.texParameteri(gl.TEXTURE_2D, k, v);
    return tex;
  }

  drawQuad(proj, view, modelM, tex, { alpha = 1, onTop = false } = {}) {
    const gl = this.gl, { p, u } = this.quad;
    gl.useProgram(p); gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.disable(gl.CULL_FACE); gl.depthMask(false);
    onTop ? gl.disable(gl.DEPTH_TEST) : gl.enable(gl.DEPTH_TEST);
    gl.uniformMatrix4fv(u.uProj, false, proj); gl.uniformMatrix4fv(u.uView, false, view); gl.uniformMatrix4fv(u.uModel, false, modelM);
    gl.uniform1f(u.uAlpha, alpha); gl.bindTexture(gl.TEXTURE_2D, tex); gl.bindVertexArray(this.quadVao);
    gl.drawArrays(gl.TRIANGLES, 0, 6); gl.depthMask(true);
  }

  vignette(amount, flash = 0) {
    const gl = this.gl;
    gl.useProgram(this.vig.p); gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.uniform1f(this.vig.u.uAmt, amount); gl.uniform1f(this.vig.u.uFlash, flash);
    gl.bindVertexArray(this.empty); gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}
