// Portico live light. All directions and lighting come from the visitor's clock.
const radians = Math.PI / 180;
const sin = (degrees) => Math.sin(degrees * radians);
const cos = (degrees) => Math.cos(degrees * radians);
const wrap = (degrees) => ((degrees % 360) + 360) % 360;
const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const mix = (a, b, weight) => a + (b - a) * weight;
const smooth = (low, high, value) => {
  const t = clamp((value - low) / (high - low), 0, 1);
  return t * t * (3 - 2 * t);
};

const latitude = 43.4799;
const longitude = -110.7624;
const sunset = -.833;
const clock = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/Denver', hour: 'numeric', minute: '2-digit', hour12: true,
});

// Leading terms of Meeus's lunar longitude and latitude series.
function lunarOrbit(t, m, eccentricity) {
  const l = wrap(218.3164477 + 481267.88123421 * t - .0015786 * t * t);
  const d = wrap(297.8501921 + 445267.1114034 * t - .0018819 * t * t);
  const p = wrap(134.9633964 + 477198.8675055 * t + .0087414 * t * t);
  const f = wrap(93.2720950 + 483202.0175233 * t - .0036539 * t * t);
  const e = eccentricity;
  return {
    lon: l + 6.288774 * sin(p) + 1.274027 * sin(2 * d - p) + .658314 * sin(2 * d)
      + .213618 * sin(2 * p) - .185116 * e * sin(m) - .114332 * sin(2 * f)
      + .058793 * sin(2 * d - 2 * p) + .057066 * e * sin(2 * d - m - p)
      + .053322 * sin(2 * d + p) + .045758 * e * sin(2 * d - m)
      - .040923 * e * sin(m - p) - .034720 * sin(d) - .030383 * e * sin(m + p)
      + .015327 * sin(2 * d - 2 * f) - .012528 * sin(p + 2 * f)
      + .010980 * sin(p - 2 * f) + .010675 * sin(4 * d - p),
    lat: 5.128122 * sin(f) + .280602 * sin(p + f) + .277693 * sin(p - f)
      + .173237 * sin(2 * d - f) + .055413 * sin(2 * d - p + f)
      + .046271 * sin(2 * d - p - f) + .032573 * sin(2 * d + f)
      + .017198 * sin(2 * p + f) + .009266 * sin(2 * d + p - f)
      + .008822 * sin(2 * p - f) + .008216 * e * sin(2 * d - m - f),
    distance: 385000.56 - 20905.355 * cos(p) - 3699.111 * cos(2 * d - p)
      - 2955.968 * cos(2 * d) - 569.925 * cos(2 * p) + 246.158 * cos(2 * p - 2 * d)
      - 204.586 * e * cos(m - 2 * d) - 170.733 * cos(p + 2 * d),
  };
}

// Convert ecliptic coordinates to the observer's east, north and up axes.
function localVector(lon, lat, distance, tilt, sidereal) {
  const x = cos(lat) * cos(lon);
  const y = cos(lat) * sin(lon) * cos(tilt) - sin(lat) * sin(tilt);
  const z = cos(lat) * sin(lon) * sin(tilt) + sin(lat) * cos(tilt);
  const meridian = x * cos(sidereal) + y * sin(sidereal);
  return [
    distance * (y * cos(sidereal) - x * sin(sidereal)),
    distance * (z * cos(latitude) - meridian * sin(latitude)),
    distance * (z * sin(latitude) + meridian * cos(latitude)) - 6371,
  ];
}

function horizontal([east, north, up]) {
  return {
    altitude: Math.atan2(up, Math.hypot(east, north)) / radians,
    azimuth: wrap(Math.atan2(east, north) / radians),
  };
}

function skyAt(ms) {
  if (!Number.isFinite(ms)) return null;
  const days = ms / 86400000 - 10957.5;
  const t = days / 36525;
  const meanAnomaly = wrap(357.5291092 + 35999.0502909 * t - .0001536 * t * t);
  const meanLongitude = wrap(280.46646 + 36000.76983 * t + .0003032 * t * t);
  const equation = (1.914602 - .004817 * t - .000014 * t * t) * sin(meanAnomaly)
    + (.019993 - .000101 * t) * sin(2 * meanAnomaly) + .000289 * sin(3 * meanAnomaly);
  const node = wrap(125.04 - 1934.136 * t);
  const nutation = -.00478 * sin(node);
  const tilt = 23.439291 - .0130042 * t + .00256 * cos(node);
  const sidereal = wrap(280.46061837 + 360.98564736629 * days
    + .000387933 * t * t + longitude + nutation * cos(tilt));
  const orbitEccentricity = .016708634 - .000042037 * t;
  const sunDistance = 149597870.7 * 1.000001018 * (1 - orbitEccentricity ** 2)
    / (1 + orbitEccentricity * cos(meanAnomaly + equation));
  const solar = localVector(meanLongitude + equation - .00569 + nutation, 0, sunDistance, tilt, sidereal);
  const moon = lunarOrbit(t, meanAnomaly, 1 - .002516 * t - .0000074 * t * t);
  const lunar = localVector(moon.lon + nutation, moon.lat, moon.distance, tilt, sidereal);
  const sun = horizontal(solar);
  const position = horizontal(lunar);
  const [east, north, up] = solar.map((axis, index) => axis - lunar[index]);
  const length = Math.hypot(east, north, up);
  const { altitude: h, azimuth: a } = position;

  // Project moon-to-sun light into the moon disc's right, up and front axes.
  const right = east * cos(a) - north * sin(a);
  const upOnDisc = up * cos(h) - (east * sin(a) + north * cos(a)) * sin(h);
  return {
    sunAlt: sun.altitude,
    sunAz: sun.azimuth,
    moonAlt: h,
    moonAz: a,
    lightAngle: Math.atan2(upOnDisc, right) / radians,
    lightZ: -(lunar[0] * east + lunar[1] * north + lunar[2] * up) / (Math.hypot(...lunar) * length),
  };
}

const vertexSource = `
attribute vec2 aPoint;
varying vec2 vScreen;
void main() {
  vScreen = vec2(aPoint.x * .5 + .5, .5 - aPoint.y * .5);
  gl_Position = vec4(aPoint, 0., 1.);
}`;

const fragmentSource = `
precision highp float;

varying vec2 vScreen;
uniform sampler2D uPhoto;
uniform vec2 uCover, uCenter, uPointer;
uniform vec3 uSun, uMoon; // Art-space x and y, then degrees above the horizon.
uniform vec3 uMoonLight;
uniform float uAspect, uTexel, uDrift;

float luma(vec3 rgb) {
  return dot(rgb, vec3(.2126, .7152, .0722));
}

vec2 roundSpace(vec2 p) {
  return p * vec2(uAspect, 1.);
}

float bloom(vec2 p, vec2 stretch) {
  vec2 q = p / stretch;
  return exp(-dot(q, q));
}

float hash(vec2 p) {
  vec3 q = fract(p.xyx * vec3(.1031, .1030, .0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

float chimneyClearance(vec2 p, vec2 sides, float top) {
  float side = max(sides.x - p.x, p.x - sides.y) * uAspect;
  return max(side, top - p.y);
}

float skyAperture(vec2 p) {
  // Measure clearance from the silhouettes in the photographed sky.
  float gable = .190 + abs(p.x - .576) * 1.35;
  float roof = .236 + abs(p.x - .752) * .29;
  float clearance = min(.294, min(gable, roof)) - p.y;
  clearance = min(clearance, chimneyClearance(p, vec2(.486, .536), .181));
  clearance = min(clearance, chimneyClearance(p, vec2(.800, .849), .155));
  return smoothstep(.0, .012, clearance)
    * smoothstep(.36, .49, p.x) * (1. - smoothstep(.878, .963, p.x));
}

vec3 featheredPhoto(vec2 p, vec3 photo) {
  // Filter the branch key in art space at each output pixel.
  vec2 dx = vec2(.004 / uAspect, 0.);
  vec2 dy = vec2(0., .004);
  return (4. * photo
    + texture2D(uPhoto, p + dx).rgb + texture2D(uPhoto, p - dx).rgb
    + texture2D(uPhoto, p + dy).rgb + texture2D(uPhoto, p - dy).rgb) * .125;
}

float openSkyMatch(vec2 p, vec3 rgb) {
  // The original sky lightens toward the horizon and loses blue contrast.
  float height = smoothstep(.062, .252, p.y);
  vec3 delta = rgb - mix(vec3(23., 35., 59.), vec3(48., 55., 73.), height) / 255.;
  float luminanceError = abs(luma(delta)) / (8.5 / 255.);
  float chromaError = length(delta.gb - delta.rg) / (7.5 / 255.);
  return 1. - smoothstep(.38, 1.25, max(luminanceError, chromaError));
}

float starField(vec2 p) {
  vec2 tiles = roundSpace(p) * 195.;
  vec2 cell = floor(tiles);
  float seed = hash(cell);
  vec2 center = vec2(hash(cell + 17.9), hash(cell + 68.4)) * .68 + .16;
  vec2 point = abs(fract(tiles) - center);
  float radius = mix(.049, .178, pow(seed, 5.));
  float pixel = max(.06, uTexel * 195.);
  float core = 1. - smoothstep(radius * .4, radius + pixel, length(point));
  float glint = max(exp(-point.x * 55. - point.y * 11.), exp(-point.y * 55. - point.x * 11.));
  return step(.76, seed) * (core * (.24 + .68 * seed) + step(.986, seed) * glint * .30);
}

vec3 moonDisc(vec2 offset, vec3 light, float night) {
  const float radius = .014;
  vec2 p = offset / radius;
  float rr = dot(p, p);
  float edge = max(uTexel / radius, .022);
  float disc = 1. - smoothstep(1. - edge, 1. + edge, sqrt(rr));
  if (disc <= 0.) return vec3(0.);
  vec3 surface = vec3(p.x, -p.y, sqrt(max(0., 1. - rr)));
  float incidence = dot(surface, light);
  float lit = smoothstep(-edge * .42, edge * .42, incidence);
  float detail = .92 + .05 * sin(p.x * 21. + p.y * 17.) * sin(p.y * 14.)
    - .12 * bloom(p - vec2(.27, -.28), vec2(.38, .27))
    - .10 * bloom(p + vec2(.26, -.34), vec2(.21, .32));
  return disc * mix(vec3(.06, .086, .12) * night, vec3(.96, .91, .77) * detail, lit);
}

float pane(vec2 p, vec2 low, vec2 high) {
  vec2 inside = min(p - low, high - p);
  return smoothstep(0., .003, min(inside.x, inside.y));
}

vec3 houseLights(vec2 p, vec3 photo, float lum) {
  float glass = 0.;
  if (p.x > .74) {
    glass = max(pane(p, vec2(.757, .369), vec2(.784, .497)),
                pane(p, vec2(.793, .369), vec2(.818, .497)));
    glass = max(glass, max(pane(p, vec2(.757, .587), vec2(.784, .753)),
                          pane(p, vec2(.793, .587), vec2(.818, .753))));
  } else if (p.x < .52) {
    float left = max(pane(p, vec2(.457, .425), vec2(.474, .518)),
                     pane(p, vec2(.492, .425), vec2(.507, .518)));
    float ground = max(pane(p, vec2(.458, .599), vec2(.471, .743)),
                       pane(p, vec2(.490, .599), vec2(.506, .743)));
    glass = .41 * max(left, ground);
  }

  vec2 door = roundSpace(p - vec2(.612, .604));
  vec2 upper = roundSpace(p - vec2(.806, .472));
  vec2 lower = roundSpace(p - vec2(.777, .706));
  float lantern = bloom(door, vec2(.008, .014));
  float room = max(bloom(upper, vec2(.054, .078)), bloom(lower, vec2(.052, .091)));
  float practical = lantern + .52 * bloom(upper, vec2(.013, .019))
    + .56 * bloom(lower, vec2(.013, .021));
  float glow = .13 * bloom(door, vec2(.046, .056)) + .045 * room;
  float textureLight = smoothstep(.085, .54, lum);
  float panes = glass * (.14 + .59 * room) * (.36 + .64 * textureLight);
  float flame = practical * (.16 + .60 * smoothstep(.17, .81, photo.r));
  return vec3(1., .58, .24) * (glow + panes + .72 * practical)
    + vec3(1., .81, .52) * flame;
}

void main() {
  vec2 art = (vScreen - .5) * uCover + uCenter;
  vec2 front = art + uPointer;
  vec2 air = art + .30 * uPointer;
  vec3 photo = texture2D(uPhoto, front).rgb;
  float lum = luma(photo);

  float darkness = 1. - smoothstep(-6.4, ${sunset}, uSun.z);
  float blue = smoothstep(-16., -6., uSun.z) * darkness;
  float gold = smoothstep(-10., -.7, uSun.z) * (1. - smoothstep(5., 21., uSun.z));
  float highSun = smoothstep(0., 70., uSun.z);
  float night = 1. - smoothstep(-15., -5., uSun.z);
  float moonUp = smoothstep(${sunset}, 3.5, uMoon.z);
  float moonVisible = moonUp * (1. - smoothstep(-7., -2., uSun.z));
  float phase = .5 + .5 * uMoonLight.z;

  vec2 moonlight = roundSpace(air - uMoon.xy);
  float direction = clamp(1. - abs(front.x - uSun.x) * 1.4, .18, 1.);
  float grain = max(lum - .047, 0.);
  vec3 dark = photo * vec3(.46, .66, .99) + grain * vec3(.09, .108, .15);
  vec3 cool = mix(vec3(1.06, 1.035, 1.015), vec3(1.025, 1.04, 1.045), highSun);
  vec3 daylight = photo * mix(cool, vec3(1.16, 1.085, .985), gold * direction) * (1. + .03 * direction);
  vec3 color = mix(daylight, dark, darkness);
  color += vec3(.039, .068, .125) * blue * (.42 + .58 * direction);
  color += vec3(.038, .055, .093) * moonVisible * night * phase * max(0., 1. - abs(moonlight.x));

  if (front.y < .294 && (gold > 0. || darkness > 0.)) {
    float aperture = skyAperture(front);
    if (aperture > 0.) {
      vec3 softPhoto = featheredPhoto(front, photo);
      float sky = aperture * smoothstep(.55, .73, softPhoto.r / max(softPhoto.g, .01));
      float drift = sin(air.x * 15. - uDrift) * .013 + sin(air.x * 7. + 2. * uDrift) * .007;
      float veil = exp(-abs(air.y - .166 - drift) * 25.);
      if (darkness > 0.) {
        float farLuma = luma(texture2D(uPhoto, air).rgb);
        float height = smoothstep(.02, .27, air.y);
        vec3 nightSky = vec3(.037, .062, .115) * (.75 + 1.5 * farLuma);
        nightSky += vec3(.052, .098, .166) * blue * (.37 + .63 * height);
        nightSky += vec3(.09, .11, .15) * veil * (blue * .23 + gold * .24);
        color = mix(color, nightSky, sky * darkness);
      }
      float horizon = smoothstep(.085, .26, air.y);
      float sunward = bloom(roundSpace(air - uSun.xy), vec2(.59, .13));
      color += vec3(.12, .067, .028) * sky * gold * horizon * sunward * (.87 + .13 * veil);
      if (night > 0. && sky > 0.) {
        float clear = openSkyMatch(front, softPhoto);
        float stars = starField(air) * smoothstep(.70, .95, clear);
        color += vec3(.66, .77, .99) * sky * stars * night
          * (1. - .65 * moonVisible * phase * bloom(moonlight, vec2(.17, .15)));
      }
      if (moonVisible > 0. && sky > 0.) {
        float aureole = bloom(moonlight, vec2(.075, .059));
        color += vec3(.19, .27, .42) * sky * aureole * moonVisible * phase * (.11 + .45 * night) * night;
        vec3 disc = moonDisc(moonlight, uMoonLight, night);
        color += disc * sky * moonVisible * (.56 + .39 * night) * mix(.22, 1., night) * smoothstep(.006, .09, phase);
      }
    }
  }

  if (darkness > 0. && front.x > .42 && front.x < .89 && front.y > .30 && front.y < .86) {
    color += darkness * houseLights(front, photo, lum);
  }

  // Limit night highlights while retaining the photographed daylight contrast.
  color = mix(color, color / (1. + .20 * color), darkness);
  gl_FragColor = vec4(color, 1.);
}`;

function makeRenderer(canvas) {
  const gl = canvas.getContext('webgl', {
    alpha: false, antialias: false, depth: false, stencil: false,
  });
  if (!gl || !gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER, gl.HIGH_FLOAT)?.precision) return null;

  const compile = (type, source) => {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return shader;
    gl.deleteShader(shader);
    return null;
  };
  const vertex = compile(gl.VERTEX_SHADER, vertexSource);
  const fragment = compile(gl.FRAGMENT_SHADER, fragmentSource);
  if (!vertex || !fragment) return null;
  const program = gl.createProgram();
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  gl.deleteShader(vertex);
  gl.deleteShader(fragment);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    return null;
  }
  gl.useProgram(program);

  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const point = gl.getAttribLocation(program, 'aPoint');
  gl.enableVertexAttribArray(point);
  gl.vertexAttribPointer(point, 2, gl.FLOAT, false, 0, 0);

  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  const uniforms = Object.fromEntries([
    'Photo', 'Cover', 'Center', 'Pointer', 'Sun', 'Moon', 'MoonLight', 'Aspect', 'Texel', 'Drift',
  ].map((name) => [name, gl.getUniformLocation(program, `u${name}`)]));
  gl.uniform1i(uniforms.Photo, 0);

  return {
    upload(image) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, image);
      return gl.getError() === gl.NO_ERROR;
    },
    resize(width, height, imageAspect) {
      const ratio = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(2300000 / (width * height)));
      const pixelWidth = Math.max(1, Math.round(width * ratio));
      const pixelHeight = Math.max(1, Math.round(height * ratio));
      if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
      if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
      gl.viewport(0, 0, canvas.width, canvas.height);

      const aspect = width / height;
      const x = Math.min(1, aspect / imageAspect) * .982;
      const y = Math.min(1, imageAspect / aspect) * .982;
      const center = clamp(mix(.685, .5, smooth(.58, 1.65, aspect)), x / 2 + .009, 1 - x / 2 - .009);
      gl.uniform2f(uniforms.Cover, x, y);
      gl.uniform2f(uniforms.Center, center, y / 2 + .009);
      gl.uniform1f(uniforms.Aspect, imageAspect);
      gl.uniform1f(uniforms.Texel, y / canvas.height);
      return {
        left: Math.max(.46, center - x / 2 + x * .063),
        right: Math.min(.887, center + x / 2 - x * .063),
        pointerX: 4 * x / width,
        pointerY: 3 * y / height,
      };
    },
    draw(sky, view, pointer, drift) {
      const place = (azimuth) => mix(view.left, view.right, clamp((wrap(azimuth) - 32) / 296, 0, 1));
      const height = (altitude) => .217 - clamp(altitude / 76, -.14, 1) * .143;
      gl.uniform3f(uniforms.Sun, place(sky.sunAz), height(sky.sunAlt), sky.sunAlt);
      gl.uniform3f(uniforms.Moon, place(sky.moonAz), height(sky.moonAlt), sky.moonAlt);
      const lightZ = clamp(sky.lightZ, -1, 1);
      const side = Math.sqrt(1 - lightZ * lightZ);
      gl.uniform3f(uniforms.MoonLight, side * cos(sky.lightAngle), side * sin(sky.lightAngle), lightZ);
      gl.uniform2f(uniforms.Pointer, pointer.x * view.pointerX, pointer.y * view.pointerY);
      gl.uniform1f(uniforms.Drift, drift);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
  };
}

const directions = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'];
const compass = (azimuth) => directions[Math.round(wrap(azimuth) / 45) % directions.length];

function describeSky(sky) {
  if (sky.sunAlt > 16) return `The sun is up in the ${compass(sky.sunAz)}.`;
  if (sky.sunAlt > sunset) return `The sun is low in the ${compass(sky.sunAz)}.`;
  if (sky.sunAlt > -12) {
    return sin(sky.sunAz) > 0 ? 'The sky is brightening in the east.' : 'The last light is fading in the west.';
  }
  const phase = (1 + sky.lightZ) / 2;
  if (sky.moonAlt <= .5 || phase < .018) return 'The sky is dark.';
  const height = sky.moonAlt < 12 ? 'low' : sky.moonAlt > 35 ? 'high' : 'up';
  const moon = phase < .28 ? 'A thin moon' : phase > .97 ? 'A nearly full moon' : 'The moon';
  return `${moon} is ${height} in the ${compass(sky.moonAz)}.`;
}

function start(hero) {
  const canvas = hero.querySelector('.live-canvas');
  const image = hero.querySelector('.hero-img');
  const time = hero.querySelector('time');
  const description = hero.querySelector('[data-sky-description]');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const pointer = { x: 0, y: 0 };
  const pointerTarget = { x: 0, y: 0 };
  let renderer, current, target, view, frameId, lastFrame, lastSample, source;
  let resized = true;
  let lost = false;
  let drift = 0;
  let imageAspect;
  let lastMinute;

  function stop() {
    cancelAnimationFrame(frameId);
    frameId = 0;
    lastFrame = undefined;
  }

  function fallback() {
    stop();
    delete hero.dataset.lit;
  }

  function setPointer(event) {
    if (event.pointerType !== 'mouse' && event.pointerType !== 'pen') return;
    const box = hero.getBoundingClientRect();
    pointerTarget.x = clamp(2 * (event.clientX - box.left) / box.width - 1, -1, 1);
    pointerTarget.y = clamp(2 * (event.clientY - box.top) / box.height - 1, -1, 1);
  }

  function centerPointer() {
    pointerTarget.x = 0;
    pointerTarget.y = 0;
  }

  function render(now) {
    frameId = 0;
    if (document.hidden || reduced.matches || lost) return;
    const dt = lastFrame === undefined ? 0 : clamp((now - lastFrame) / 1000, 0, .05);
    lastFrame = now;
    const ms = Date.now();
    if (!target || lastSample === undefined || now - lastSample >= 8000) {
      const next = skyAt(ms);
      if (!next || !Object.values(next).every(Number.isFinite)) {
        fallback();
        return;
      }
      // Refresh the first visible frame if the sun crossed the horizon while hidden.
      const crossedHorizon = current && (current.sunAlt < sunset) !== (next.sunAlt < sunset);
      if (!current || (lastSample === undefined && crossedHorizon)) {
        current = { ...next };
      }
      for (const axis of ['sunAz', 'moonAz', 'lightAngle']) {
        next[axis] = current[axis] + wrap(next[axis] - current[axis] + 180) - 180;
      }
      target = next;
      lastSample = now;
    }

    const settle = 1 - Math.exp(-dt * .028);
    for (const key in current) current[key] += (target[key] - current[key]) * settle;
    const follow = 1 - Math.exp(-dt * 3.4);
    pointer.x += (pointerTarget.x - pointer.x) * follow;
    pointer.y += (pointerTarget.y - pointer.y) * follow;
    drift = (drift + dt * .037) % (2 * Math.PI);

    const minute = Math.floor(ms / 60000);
    if (lastMinute !== minute) {
      const date = new Date(ms);
      time.dateTime = date.toISOString();
      time.textContent = clock.format(date).toLowerCase().replace(/\s/g, ' ');
      lastMinute = minute;
    }
    const text = describeSky(current);
    if (description.textContent !== text) description.textContent = text;

    if (resized) {
      view = renderer.resize(Math.max(1, hero.clientWidth), Math.max(1, hero.clientHeight), imageAspect);
      resized = false;
    }
    renderer.draw(current, view, pointer, drift);
    frameId = requestAnimationFrame(render);
  }

  function resume() {
    if (document.hidden || reduced.matches || lost || !image.complete || !image.naturalWidth) return;
    if (frameId && source === image.currentSrc) return;
    try {
      renderer ??= makeRenderer(canvas);
      if (!renderer) return;
      if (source !== image.currentSrc) {
        if (!renderer.upload(image)) {
          fallback();
          return;
        }
        source = image.currentSrc;
        imageAspect = image.naturalWidth / image.naturalHeight;
      }
      stop();
      lastSample = undefined;
      resized = true;
      hero.dataset.lit = '';
      render(performance.now());
    } catch {
      fallback();
    }
  }

  const resize = () => { resized = true; };
  if ('ResizeObserver' in window) new ResizeObserver(resize).observe(hero);
  addEventListener('resize', resize, { passive: true });
  hero.addEventListener('pointermove', setPointer, { passive: true });
  hero.addEventListener('pointerleave', centerPointer);
  canvas.addEventListener('webglcontextlost', () => {
    lost = true;
    fallback();
  });
  image.addEventListener('load', resume);
  reduced.addEventListener('change', () => {
    if (reduced.matches) {
      centerPointer();
      fallback();
    } else {
      current = undefined;
      resume();
    }
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      centerPointer();
      stop();
    } else {
      resume();
    }
  });
  resume();
}

const hero = document.querySelector('[data-live-light]');
if (hero) start(hero);
