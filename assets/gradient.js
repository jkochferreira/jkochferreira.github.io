/*
  Moving background gradient.
  The same six colour blobs as the static CSS background, drawn with WebGL so they drift slowly,
  with a light film grain. The white fade at the bottom scrolls with the page, as before.
  Options on the script tag:
    data-fade="320,600,880,1150,1400"  white fade stops, px from the top (or % of the canvas: "35%,…"), or "none"
    data-target=".intro__stage"        paint inside that element (its CSS gradient is replaced) instead of the page top
    data-fixed                         a full-screen canvas that stays put while the page moves (Playground)
  With reduced motion it is drawn once and stays still; without WebGL the static CSS background stays.
*/
(function () {
  var script = document.currentScript;
  var opts = (script && script.dataset) || {};
  var fadeRaw = (opts.fade || '320,600,880,1150,1400');
  var fixed = 'fixed' in opts;
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)');

  var canvas = document.createElement('canvas');
  canvas.className = 'bg-gradient';
  canvas.setAttribute('aria-hidden', 'true');
  var gl = canvas.getContext('webgl', { antialias: false, premultipliedAlpha: false });
  if (!gl) return;

  var css = document.createElement('style');
  css.textContent =
    '.bg-gradient{position:absolute;top:0;left:0;width:100%;z-index:-1;pointer-events:none;display:block}' +
    '.bg-gradient--fill{height:100%}' +
    '.bg-gradient--fixed{position:fixed;height:100%}' +
    'html.has-bg-gradient body{background:#fff !important}' +
    '.bg-gradient-host{background-image:none !important}' +
    'body{position:relative}';
  document.head.appendChild(css);

  var vert = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}';
  var frag = [
    'precision highp float;',
    'uniform vec2 uCanvas;   // canvas size in css px',
    'uniform vec2 uBody;     // page size in css px (the CSS gradients are sized to it)',
    'uniform float uTime;',
    'uniform vec4 uFade;     // white fade stops: 0, .25, .6, .88',
    'uniform float uFadeEnd; // 1.0 (white)',
    'float hash(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}',
    // one blob: centre and radii as % of the page, drifting slowly
    'vec4 blob(vec2 px, vec3 col, float a, vec2 c, vec2 r, vec2 drift, float speed, float seed){',
    '  float t = uTime*speed*3. + seed;',
    '  vec2 cc = c + drift*vec2(sin(t), cos(t*.8+seed));',
    '  vec2 rr = r * (1. + .06*sin(t*1.3+seed*2.));',
    '  vec2 d = (px/uBody*100. - cc) / rr;',
    '  float k = clamp(1. - length(d), 0., 1.);',
    '  return vec4(col, a*k);',
    '}',
    'vec3 over(vec3 dst, vec4 s){return mix(dst, s.rgb, s.a);}',
    'void main(){',
    '  vec2 px = vec2(gl_FragCoord.x, uCanvas.y - gl_FragCoord.y);',
    // travelling waves bend the colours, so they roll across the page like a slow swell
    '  vec2 q = px/uCanvas.x;',
    '  float T = uTime*.5;',
    '  vec2 w1 = vec2(sin(q.y*2.2 + T), cos(q.x*1.8 - T*.8));',
    '  q += .26*w1;',
    '  vec2 w2 = vec2(sin(q.y*3.7 - T*1.3 + 1.7), cos(q.x*3.1 + T*1.1 + .6));',
    '  q += .13*w2;',
    '  px = q*uCanvas.x;',
    '  vec3 c = vec3(199.,194.,208.)/255.;',
    // painted bottom layer first (CSS lists the top layer first)
    '  c = over(c, blob(px, vec3(217.,238.,223.)/255., 1.,  vec2(4.,-6.),  vec2(56.,35.), vec2(7.,4.),  .045, 0.0));',
    '  c = over(c, blob(px, vec3(185.,239.,227.)/255., 1.,  vec2(-6.,70.), vec2(19.,80.), vec2(5.,8.),  .035, 1.7));',
    '  c = over(c, blob(px, vec3(196.,184.,239.)/255., .9,  vec2(104.,91.),vec2(42.,65.), vec2(6.,7.),  .04,  3.1));',
    '  c = over(c, blob(px, vec3(162.,180.,250.)/255., 1.,  vec2(55.,112.),vec2(58.,30.), vec2(9.,5.),  .03,  4.4));',
    '  c = over(c, blob(px, vec3(212.,187.,244.)/255., .85, vec2(108.,13.),vec2(37.,80.), vec2(6.,6.),  .05,  5.9));',
    '  c = over(c, blob(px, vec3(242.,201.,217.)/255., .95, vec2(51.,-10.),vec2(54.,34.), vec2(10.,5.), .04,  2.3));',
    // fade to white down the page
    '  float y = gl_FragCoord.y; y = uCanvas.y - y;',
    '  float w = y < uFade.y ? .25*smoothstep(uFade.x,uFade.y,y)',
    '          : y < uFade.z ? mix(.25,.6,(y-uFade.y)/(uFade.z-uFade.y))',
    '          : y < uFade.w ? mix(.6,.88,(y-uFade.z)/(uFade.w-uFade.z))',
    '          : mix(.88,1.,clamp((y-uFade.w)/(uFadeEnd-uFade.w),0.,1.));',
    '  c = mix(c, vec3(1.), w);',
    // fine grain, fading out with the colour
    '  c += (hash(gl_FragCoord.xy + fract(uTime)*100.) - .5) * .035 * (1.-w);',
    '  gl_FragColor = vec4(c, 1.);',
    '}'
  ].join('\n');

  function sh(type, src) {
    var s = gl.createShader(type);
    gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { console.warn(gl.getShaderInfoLog(s)); return null; }
    return s;
  }
  var vs = sh(gl.VERTEX_SHADER, vert), fs = sh(gl.FRAGMENT_SHADER, frag);
  if (!vs || !fs) return;
  var prog = gl.createProgram();
  gl.attachShader(prog, vs); gl.attachShader(prog, fs); gl.linkProgram(prog);
  gl.useProgram(prog);
  var buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  var loc = gl.getAttribLocation(prog, 'p');
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  var u = {};
  ['uCanvas', 'uBody', 'uTime', 'uFade', 'uFadeEnd'].forEach(function (n) { u[n] = gl.getUniformLocation(prog, n); });

  // Drawn at reduced resolution: the image is soft, so it scales up without showing it
  var SCALE = 0.5;
  var W = 0, H = 0, host = null, fade = [];
  function size() {
    if (host) { W = host.clientWidth; H = host.clientHeight; }
    else if (fixed) { W = document.documentElement.clientWidth; H = window.innerHeight; }
    else {
      W = document.documentElement.clientWidth;
      H = Math.min(parseFloat(fadeRaw.split(',').pop()) + 40, document.body.scrollHeight);
      canvas.style.height = H + 'px';
    }
    fade = fadeRaw === 'none' ? [1e6, 2e6, 3e6, 4e6, 5e6] : fadeRaw.split(',').map(function (v) {
      return v.indexOf('%') > -1 ? parseFloat(v) / 100 * H : parseFloat(v);
    });
    canvas.width = Math.round(W * SCALE);
    canvas.height = Math.round(H * SCALE);
    gl.viewport(0, 0, canvas.width, canvas.height);
  }

  var start = performance.now(), last = 0, raf = 0, visible = true;
  function draw(now) {
    // shader works in css px; gl_FragCoord is in canvas px, so pass the canvas size and scale the page
    var t = (now - start) / 1000;
    gl.uniform2f(u.uCanvas, canvas.width, canvas.height);
    // the colour masses are sized to the area they paint; on a page top that is about 1.6 screens,
    // not the whole page, so they are small enough for the waves to visibly bend them
    var refH = (host || fixed) ? H : Math.max(window.innerHeight * 1.6, 1100);
    gl.uniform2f(u.uBody, W * SCALE, refH * SCALE);
    gl.uniform1f(u.uTime, t);
    gl.uniform4f(u.uFade, fade[0] * SCALE, fade[1] * SCALE, fade[2] * SCALE, fade[3] * SCALE);
    gl.uniform1f(u.uFadeEnd, fade[4] * SCALE);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  function loop(now) {
    raf = requestAnimationFrame(loop);
    if (now - last < 33) return; // ~30fps is plenty for a slow drift
    last = now;
    draw(now);
  }
  function play() {
    cancelAnimationFrame(raf);
    if (reduce.matches || !visible) draw(performance.now());
    else raf = requestAnimationFrame(loop);
  }

  function init() {
    host = opts.target ? document.querySelector(opts.target) : null;
    if (opts.target && !host) return;
    if (host) {
      canvas.classList.add('bg-gradient--fill');
      host.classList.add('bg-gradient-host');
      host.prepend(canvas);
    } else {
      if (fixed) canvas.classList.add('bg-gradient--fixed');
      document.body.prepend(canvas);
      document.documentElement.classList.add('has-bg-gradient');
    }
    size(); play();
    window.addEventListener('resize', function () { size(); draw(performance.now()); });
    window.addEventListener('load', function () { size(); draw(performance.now()); });
    reduce.addEventListener && reduce.addEventListener('change', play);
    // stop when the gradient is scrolled out of view or the tab is hidden
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (e) { visible = e[0].isIntersecting; play(); }).observe(canvas);
    }
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) cancelAnimationFrame(raf); else play();
    });
  }
  if (document.body) init(); else document.addEventListener('DOMContentLoaded', init);
})();
