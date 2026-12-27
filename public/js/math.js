export const perspective = (fov, aspect, near, far) => {
  const f = 1 / Math.tan(fov / 2), n = 1 / (near - far);
  return new Float32Array([f/aspect,0,0,0, 0,f,0,0, 0,0,(far+near)*n,-1, 0,0,2*far*near*n,0]);
};
export const mul = (a, b) => {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++)
    o[c*4+r] = a[r]*b[c*4] + a[4+r]*b[c*4+1] + a[8+r]*b[c*4+2] + a[12+r]*b[c*4+3];
  return o;
};
export const qmul = (a, b) => [
  a[3]*b[0]+a[0]*b[3]+a[1]*b[2]-a[2]*b[1], a[3]*b[1]-a[0]*b[2]+a[1]*b[3]+a[2]*b[0],
  a[3]*b[2]+a[0]*b[1]-a[1]*b[0]+a[2]*b[3], a[3]*b[3]-a[0]*b[0]-a[1]*b[1]-a[2]*b[2]];
export const qrot = (q, v) => {
  const [x,y,z,w] = q, tx = 2*(y*v[2]-z*v[1]), ty = 2*(z*v[0]-x*v[2]), tz = 2*(x*v[1]-y*v[0]);
  return [v[0]+w*tx+y*tz-z*ty, v[1]+w*ty+z*tx-x*tz, v[2]+w*tz+x*ty-y*tx];
};
export const qyaw = a => [0, Math.sin(a/2), 0, Math.cos(a/2)];
export const qpitch = a => [Math.sin(a/2), 0, 0, Math.cos(a/2)];
export const model = (p, q, s = [1,1,1]) => {
  const X = qrot(q, [s[0],0,0]), Y = qrot(q, [0,s[1],0]), Z = qrot(q, [0,0,s[2]]);
  return new Float32Array([...X,0, ...Y,0, ...Z,0, p[0],p[1],p[2],1]);
};
export const viewFrom = (p, q) => {
  const c = [-q[0], -q[1], -q[2], q[3]], t = qrot(c, [-p[0], -p[1], -p[2]]);
  return model(t, c);
};
export const rgb = hex => [1,3,5].map(i => parseInt(hex.slice(i, i+2), 16) / 255);
export const hsl = (h, s = 0.85, l = 0.6) => {
  const f = n => { const k = (n + h*12) % 12; return l - s*Math.min(l,1-l)*Math.max(-1, Math.min(k-3, 9-k, 1)); };
  return '#' + [f(0), f(8), f(4)].map(v => Math.round(v*255).toString(16).padStart(2,'0')).join('');
};
