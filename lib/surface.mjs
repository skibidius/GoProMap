import { DEG, clamp } from './track.mjs'
import { sample } from './elevation.mjs'
import { imagePoint } from './camera.mjs'
import { paintTile } from './maps.mjs'

const palettes = {
  glass: ['b4c9bd', 'f2f2eb', 'fcfdf9'],
  material: ['c2c7af', 'f5eedb', 'fffbf0'],
  dark: ['0f1929', '242d40', '637995'],
  alpine: ['819b75', 'd8e1c0', 'fffbed'],
  ice: ['a6b0bd', 'e9edf0', 'ffffff'],
  signal: ['101214', '282a2d', '616469'],
  forest: ['102f27', '559957', 'f6edbd'],
  stone: ['212735', '777c83', 'f8f6eb'],
  sunset: ['1b2045', 'a45260', 'ffd48b'],
  ocean: ['061839', '136092', '72f8ed'],
}
function rgb(hex) {
  const n = parseInt(hex.replace('#', ''), 16)
  return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]
}
function palette(s) {
  const name = s.reliefColor === 'theme' ? s.id : s.reliefColor
  return (Object.hasOwn(palettes, name) ? palettes[name] : palettes.glass).map(rgb)
}

// Pre-render the chosen vector layers once. Place labels in screen space later
// so they remain upright, including during banking and heading changes.
export function vectorAtlas(data, s) {
  const { rows } = data,
    n = 2 ** rows[0].z
  const xs = rows.map((r) => r.x),
    ys = rows.map((r) => r.y)
  const left = Math.min(...xs),
    top = Math.min(...ys)
  const cols = Math.max(...xs) - left + 1,
    lines = Math.max(...ys) - top + 1
  const side = Math.min(768, Math.floor(2304 / Math.max(cols, lines)))
  const bitmap = new OffscreenCanvas(cols * side, lines * side)
  const c = bitmap.getContext('2d')
  const labels = []
  for (const row of rows) {
    const part = paintTile(row.data, s, side)
    c.drawImage(part.tile, (row.x - left) * side, (row.y - top) * side)
    for (const [x, y, text, rank, kind] of part.labels)
      labels.push({ x: (x + row.x) / n, y: (y + row.y) / n, text, rank, kind })
  }
  labels.sort((a, b) => a.rank - b.rank || a.text.localeCompare(b.text))
  return { x: left / n, y: top / n, a: 1 / (side * n), b: 0, bitmap, labels }
}
const vs = `#version 300 es
precision highp float;
precision highp sampler2D;
uniform sampler2D terrain;
uniform vec3 dem;
uniform vec4 view;
uniform vec4 angles;
uniform vec4 height;
uniform vec4 camera;
uniform bool elevated;
out vec2 xy;
out vec3 normal;
out float above;

float altitude(vec2 uv) {
  ivec2 last=textureSize(terrain,0)-1;
  vec2 p=clamp(uv-.5,vec2(0),vec2(last)-.001);
  ivec2 i=ivec2(p);
  vec2 f=fract(p);
  float a=mix(texelFetch(terrain,i,0).r,texelFetch(terrain,i+ivec2(1,0),0).r,f.x);
  float b=mix(texelFetch(terrain,i+ivec2(0,1),0).r,texelFetch(terrain,i+ivec2(1),0).r,f.x);
  return mix(a,b,f.y);
}
void main() {
  // Denser samples near the centre, an extended apron towards the horizon.
  vec2 grid=vec2(gl_VertexID%193,gl_VertexID/193)/vec2(96.,80.)-1.;
  vec2 p=grid*(vec2(238.,223.)+grid*grid*vec2(445.,grid.y<0.?1150.:116.));
  if(!elevated) p=vec2(gl_VertexID%2==0?-850.:850.,gl_VertexID<2?-1720.:500.);
  xy=mat2(angles.x,-angles.y,angles.y,angles.x)*p;
  vec2 uv=dem.xy+dem.z*xy;
  above=elevated?altitude(uv):0.;
  float displacement=tanh((above-height.x)*height.y*height.z/height.w);
  float z=height.w*displacement;
  normal=vec3(0.,0.,1.);
  if(elevated){
    // Sample a smooth surface normal independent of the mesh triangles.
    float radius=max(1.,dem.z*2.5);
    vec2 gap=vec2(radius,0.);
    vec2 slope=vec2(altitude(uv-gap.xy)-altitude(uv+gap.xy),
                    altitude(uv-gap.yx)-altitude(uv+gap.yx));
    float derivative=(1.-displacement*displacement)*height.y*height.z*dem.z/(2.*radius);
    normal=normalize(vec3(slope*derivative,1.));
  }
  float depth=p.y*angles.w+z*angles.z;
  float den=1.-depth*camera.z;
  vec2 r=mat2(camera.x,camera.y,-camera.y,camera.x)*vec2(p.x,p.y*angles.z-z*angles.w);
  gl_Position=vec4(r*vec2(2.,-2.)/view.xy+view.zw*den,-depth*.00018,den);
}`
const fs = `#version 300 es
precision highp float;
in vec2 xy;
in vec3 normal;
in float above;
uniform vec3 lowColor,midColor,highColor,ink;
uniform vec4 height;
uniform vec4 layer;
uniform vec4 tex;
uniform vec2 texSize;
uniform vec3 light;
uniform vec4 lines;
uniform vec2 softness;
uniform sampler2D paper;
uniform bool elevated;
out vec4 color;
void main(){
  vec3 base=vec3(0.);
  float alpha=0.;
  float exposure=1.;
  if(elevated){
    vec3 n=normalize(normal);
    float lit=dot(n,light);
    float h=clamp((above-height.x)*height.y*.005+.46,0.,1.);
    float k=clamp(h+(lit-.57)*layer.x*.37,0.,1.);
    vec3 tone=mix(lowColor,midColor,smoothstep(.0,.56,k));
    tone=mix(tone,highColor,smoothstep(.46,1.,k));
    exposure=1.+layer.x*(lit-.572)*.42;
    base=clamp(tone*exposure,0.,1.);
    alpha=layer.y;
    if(lines.x>0.){
      float a=above/lines.x;
      float fw=max(.001,fwidth(a));
      float dist=abs(fract(a+.5)-.5);
      float contour=1.-smoothstep(.15*fw,1.08*fw,dist);
      base=mix(base,ink,contour*.24*(1.-smoothstep(.17,.56,fw))*lines.z);
    }
  }
  if(layer.w>0.){
    vec2 uv=(tex.xy+mat2(tex.z,-tex.w,tex.w,tex.z)*xy)/texSize;
    if(layer.w>1.5 || all(equal(uv,clamp(uv,0.,1.)))){
      vec4 paint=texture(paper,uv);
      paint.rgb/=max(.001,paint.a);
      if(lines.w>0.)paint.rgb*=mix(1.,exposure,.82);
      float a=paint.a*layer.z;
      float combined=a+alpha*(1.-a);
      base=mix(base,paint.rgb,a/max(combined,.0001));
      alpha=combined;
    }
  }
  if(lines.y>0.){
    vec2 d=(fract((xy+softness)/18.+.5)-.5)*18.;
    float dotAlpha=(1.-smoothstep(.5,1.4,length(d)))*.32;
    base=mix(base,ink,dotAlpha/max(.001,dotAlpha+alpha*(1.-dotAlpha)));
    alpha=dotAlpha+alpha*(1.-dotAlpha);
  }
  color=vec4(base,alpha);
}`

function makeRenderer() {
  const target = new OffscreenCanvas(2, 2)
  const gl = target.getContext('webgl2', {
    alpha: true,
    antialias: false,
    premultipliedAlpha: false,
    depth: true,
    preserveDrawingBuffer: true,
  })
  if (!gl) return null
  const program = gl.createProgram()
  for (const [type, src] of [
    [gl.VERTEX_SHADER, vs],
    [gl.FRAGMENT_SHADER, fs],
  ]) {
    const shader = gl.createShader(type)
    gl.shaderSource(shader, src)
    gl.compileShader(shader)
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader))
    gl.attachShader(program, shader)
    gl.deleteShader(shader)
  }
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program))
  gl.useProgram(program)
  const uniforms = {}
  for (let i = 0; i < gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS); i++) {
    const name = gl.getActiveUniform(program, i).name
    uniforms[name] = gl.getUniformLocation(program, name)
  }
  const u = uniforms
  const indices = new Uint16Array(192 * 160 * 6)
  let n = 0
  for (let y = 0; y < 160; y++)
    for (let x = 0; x < 192; x++) {
      const a = 193 * y + x
      indices.set([a, a + 1, a + 193, a + 1, a + 194, a + 193], n)
      n += 6
    }
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW)
  gl.enable(gl.DEPTH_TEST)
  gl.uniform1i(u.terrain, 0)
  gl.uniform1i(u.paper, 1)
  for (const i of [0, 1]) {
    gl.activeTexture(gl.TEXTURE0 + i)
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture())
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, i ? gl.LINEAR : gl.NEAREST)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, i ? gl.LINEAR_MIPMAP_LINEAR : gl.NEAREST)
    for (const axis of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T])
      gl.texParameteri(gl.TEXTURE_2D, axis, gl.CLAMP_TO_EDGE)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
  }
  let previousDEM = null,
    previousMap = null
  target.addEventListener('webglcontextlost', (event) => {
    event.preventDefault()
    gpu = undefined
  })
  let previousState
  return function paint(c, v, s, dem, atlas) {
    if (gl.isContextLost()) return false
    const width = clamp(Math.round(v.w * c.getTransform().a), 288, 1500)
    const height = Math.round((width * v.h) / v.w)
    // A fixed camera reuses its last framebuffer. Position, progress, speed,
    // marker and the glass beneath this surface still update every frame.
    const state = [
      width,
      height,
      v.cx,
      v.cy,
      v.scale,
      v.centerY,
      v.angle,
      v.cp,
      v.bank,
      v.focal,
      s.id,
      s.base,
      s.reliefColor,
      s.exaggeration,
      s.sun,
      s.hillshade,
      s.shade,
      s.terrainAlpha,
      s.contourSpacing,
      s.grid,
      s.imageAlpha,
      s.ink,
      dem,
      atlas?.bitmap,
    ]
    if (previousState && state.every((value, i) => value === previousState[i])) {
      c.drawImage(target, 0, 0, v.w, v.h)
      return true
    }
    previousState = state
    if (target.width !== width) target.width = width
    if (target.height !== height) target.height = height
    gl.viewport(0, 0, width, height)
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
    gl.uniform4f(u.view, v.w, v.h, 0, 1 - (v.centerY * 2) / v.h)
    gl.uniform4f(u.angles, v.ca, v.sa, v.cp, v.sp)
    gl.uniform4f(u.height, v.origin, v.scale, v.strength, v.limit)
    gl.uniform4f(u.camera, v.cb, v.sb, v.focal, 0)
    gl.uniform1i(u.elevated, dem ? 1 : 0)
    const perUnit = 1 / (v.scale * v.factor)
    if (dem) {
      if (previousDEM !== dem) {
        gl.activeTexture(gl.TEXTURE0)
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, dem.width, dem.height, 0, gl.RED, gl.FLOAT, dem.heights)
        previousDEM = dem
      }
      gl.uniform3f(u.dem, (v.cx - dem.x) / dem.step, (v.cy - dem.y) / dem.step, perUnit / dem.step)
    }
    const [lo, mid, hi] = palette(s)
    gl.uniform3fv(u.lowColor, lo)
    gl.uniform3fv(u.midColor, mid)
    gl.uniform3fv(u.highColor, hi)
    gl.uniform3fv(u.ink, rgb(s.ink))
    const sun = s.sun * DEG
    gl.uniform3f(u.light, Math.sin(sun) * 0.82, -Math.cos(sun) * 0.82, 0.572)
    gl.uniform4f(
      u.layer,
      s.hillshade / 100,
      s.terrainAlpha / 100,
      (s.base === 'image' ? s.imageAlpha : s.shade) / 100,
      atlas ? (atlas.repeat ? 2 : 1) : 0,
    )
    gl.uniform4f(
      u.lines,
      s.base === 'contours' || (s.id === 'alpine' && s.base === 'vector') ? s.contourSpacing : 0,
      s.base === 'grid' || s.grid ? 1 : 0,
      s.shade / 100,
      s.base === 'vector' ? 1 : 0,
    )
    gl.uniform2f(u.softness, (v.x * v.scale) % 18, (v.y * v.scale) % 18)
    if (atlas) {
      const { bitmap, a, b } = atlas
      if (previousMap !== bitmap) {
        gl.activeTexture(gl.TEXTURE1)
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true)
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bitmap)
        gl.generateMipmap(gl.TEXTURE_2D)
        for (const axis of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T])
          gl.texParameteri(gl.TEXTURE_2D, axis, atlas.repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE)
        previousMap = bitmap
      }
      gl.uniform2f(u.texSize, bitmap.width, bitmap.height)
      if (atlas.repeat) {
        const k = bitmap.width / 420
        gl.uniform4f(u.tex, ((v.x * v.scale) % 420) * k, ((v.y * v.scale) % 420) * k, k, 0)
      } else {
        const uv = imagePoint(atlas, v.cx, v.cy),
          k = perUnit / (a * a + b * b)
        gl.uniform4f(u.tex, uv.x, uv.y, a * k, b * k)
      }
    }
    if (dem) gl.drawElements(gl.TRIANGLES, indices.length, gl.UNSIGNED_SHORT, 0)
    else gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
    c.drawImage(target, 0, 0, v.w, v.h)
    return true
  }
}
let gpu
export function drawSurface(c, v, s, dem, atlas) {
  if (s.base === 'none' || (!dem && !atlas && s.base !== 'grid' && !s.grid)) return
  try {
    if (gpu === undefined) gpu = makeRenderer()
    if (gpu && gpu(c, v, s, dem, atlas)) return
  } catch (error) {
    console.warn('3D · Резервный режим Canvas', error)
    gpu = null
  }
  software(c, v, s, dem, atlas)
}

// A lower-density painter's mesh keeps perspective and elevation available on
// devices where WebGL is disabled. Texture coordinates are solved per triangle.
function software(c, v, s, dem, atlas) {
  const [lo, mid, hi] = palette(s)
  const { ca, sa, scale, factor } = v,
    dx = 1 / (scale * factor)
  const pattern = atlas && c.createPattern(atlas.bitmap, atlas.repeat ? 'repeat' : 'no-repeat')
  const angle = s.sun * DEG
  const sunX = Math.sin(angle) * ca + Math.cos(angle) * sa,
    sunY = Math.sin(angle) * sa - Math.cos(angle) * ca
  function vertex(x, y) {
    const u = x * ca + y * sa,
      r = -x * sa + y * ca
    const px = v.cx + u * dx,
      py = v.cy + r * dx
    const z = sample(dem, px, py)
    const p = v.screen(x, y, z)
    p.z = z
    if (pattern) {
      const uv = atlas.repeat
        ? {
            x: ((v.x * scale + u) * atlas.bitmap.width) / 420,
            y: ((v.y * scale + r) * atlas.bitmap.height) / 420,
          }
        : imagePoint(atlas, px, py)
      p.u = uv.x
      p.v = uv.y
    }
    return p
  }
  function triangle(a, b, d) {
    const x = b.x - a.x,
      y = b.y - a.y,
      xx = d.x - a.x,
      yy = d.y - a.y
    const u = b.u - a.u,
      r = b.v - a.v,
      uu = d.u - a.u,
      rr = d.v - a.v
    const k = 1 / (u * rr - r * uu)
    c.save()
    c.beginPath()
    c.moveTo(a.x, a.y)
    c.lineTo(b.x, b.y)
    c.lineTo(d.x, d.y)
    c.closePath()
    c.translate(a.x, a.y)
    c.transform(
      (x * rr - xx * r) * k,
      (y * rr - yy * r) * k,
      (xx * u - x * uu) * k,
      (yy * u - y * uu) * k,
      0,
      0,
    )
    c.translate(-a.u, -a.v)
    c.fillStyle = pattern
    c.fill()
    c.restore()
  }
  let prev
  c.save()
  const n = dem ? 44 : 22,
    m = dem ? 36 : 20
  for (let j = 0; j <= m; j++) {
    const t = (j / m) * 2 - 1,
      y = t * (200 + t * t * (t < 0 ? 790 : 100))
    const row = []
    for (let i = 0; i <= n; i++) {
      const l = (i / n) * 2 - 1,
        x = l * (230 + l * l * 300)
      const d = vertex(x, y)
      row.push(d)
      if (!prev || !i) continue
      const a = prev[i - 1],
        b = prev[i],
        e = row[i - 1]
      if (a.behind || b.behind || d.behind || e.behind) continue
      if (
        Math.max(a.x, b.x, d.x, e.x) < 0 ||
        Math.min(a.x, b.x, d.x, e.x) > v.w ||
        Math.max(a.y, b.y, d.y, e.y) < 0 ||
        Math.min(a.y, b.y, d.y, e.y) > v.h
      )
        continue
      if (dem) {
        const light = clamp(
          -((b.z - a.z) * sunX + (e.z - a.z) * sunY) * 0.045 * scale * v.strength,
          -0.42,
          0.42,
        )
        const h = clamp((a.z - v.origin) * scale * 0.005 + 0.46 + (light * s.hillshade) / 100, 0, 1)
        const color = mid.map((v, i) =>
          Math.round((v + ((h > 0.5 ? hi : lo)[i] - v) * Math.abs(h * 2 - 1)) * 255),
        )
        c.globalAlpha = s.terrainAlpha / 100
        c.fillStyle = c.strokeStyle = 'rgb(' + color.join(',') + ')'
        c.lineWidth = 0.6
        c.beginPath()
        c.moveTo(a.x, a.y)
        c.lineTo(b.x, b.y)
        c.lineTo(d.x, d.y)
        c.lineTo(e.x, e.y)
        c.closePath()
        c.fill()
        c.stroke()
        if (
          s.base === 'contours' &&
          Math.floor(a.z / s.contourSpacing) !== Math.floor(e.z / s.contourSpacing)
        ) {
          c.strokeStyle = s.ink
          c.globalAlpha = (0.25 * s.shade) / 100
          c.beginPath()
          c.moveTo((a.x + e.x) / 2, (a.y + e.y) / 2)
          c.lineTo((b.x + d.x) / 2, (b.y + d.y) / 2)
          c.stroke()
        }
      }
      if (pattern) {
        c.globalAlpha = (s.base === 'image' ? s.imageAlpha : s.shade) / 100
        triangle(a, b, d)
        triangle(a, d, e)
      }
    }
    prev = row
  }
  if (s.base === 'grid' || s.grid) {
    c.globalAlpha = 0.3
    c.fillStyle = s.ink
    for (let x = -405; x < 405; x += 18)
      for (let y = -405; y < 405; y += 18) {
        const X = x - ((v.x * scale) % 18),
          Y = y - ((v.y * scale) % 18)
        const p = vertex(X * ca - Y * sa, Y * ca + X * sa)
        if (!p.behind) c.fillRect(p.x, p.y, 1.8, 1.8)
      }
  }
  c.restore()
}
