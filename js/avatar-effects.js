// Transparent overlay. Portrait bounds are -50…50, with 25 units for the halo.
const tau = Math.PI * 2;
const { sin, cos } = Math;
const motion = matchMedia("(prefers-reduced-motion: reduce)");
const visible = new Set();
const frames = new Map();
let request = 0, last = -Infinity;

function stroke(c, color, width, glow = 0) {
  c.shadowBlur = glow;
  c.shadowColor = c.strokeStyle = color;
  c.lineWidth = width;
  c.stroke();
  c.shadowBlur = 0;
}

function flare(c, x, y, size, color) {
  c.save();
  c.translate(x, y);
  c.scale(size, size);
  c.beginPath();
  c.moveTo(0, -1.3);
  for (let i = 0; i < 4; i++) {
    c.quadraticCurveTo(.1, -.1, i % 2 ? 1.3 : 1, 0);
    c.rotate(Math.PI / 2);
  }
  c.fillStyle = color;
  c.fill();
  c.restore();
}

function frame(c, effect, round, t) {
  const edge = (r = 51) => {
    c.beginPath();
    c.roundRect(-r, -r, 2*r, 2*r, round ? r : r*.43);
  };
  // Follow the silhouette on both round leaderboard icons and square portraits.
  const point = (angle, r) => {
    const x = cos(angle), y = sin(angle);
    const scale = round ? r : r / Math.pow(x**4 + y**4, .25);
    return [x*scale, y*scale];
  };
  if (effect === "neon") {
    edge();
    stroke(c, "#005dae", 5);
    for (let i = 0; i < 2; i++) {
      const color = i ? "#ff33b1" : "#00eaff";
      const head = t*1.65 + i*Math.PI;
      for (let j = 0; j < 11; j++) {
        c.beginPath();
        c.moveTo(...point(head - j*.18, 53));
        c.lineTo(...point(head - (j+1)*.18, 53));
        stroke(c, color, 7 - j*.55, 6);
      }
      flare(c, ...point(head, 53), 7, "white");
    }
  } else if (effect === "sparks") {
    edge();
    stroke(c, "#ffb739", 2);
    for (let i = 0; i < 16; i++) {
      const size = 2 + 11 * Math.pow(.5+.5*sin(t*3+i*8), 3);
      const pos = point(i*tau/16 + t*.18, 50+sin(i*4+t)*7);
      flare(c, ...pos, size, "#ff9d19");
      flare(c, ...pos, size*.67, "#fff6cf");
    }
  } else if (effect === "emerald") {
    edge();
    stroke(c, "#007856", 6);
    c.setLineDash([6, 5]);
    c.lineDashOffset = -t*15;
    stroke(c, "#73ffab", 4);
    c.setLineDash([]);
    for (let i = 0; i < 18; i++) {
      const phase = (t*.47 + i*.381) % 1;
      const [x,y] = point(i*tau/18, 50 + phase*10);
      const s = 4 + 8*sin(phase*Math.PI);
      c.globalAlpha = sin(phase*Math.PI);
      c.fillStyle = "#00bf74";
      c.fillRect(x-s/2, y-s/2-9*phase, s, s);
      c.fillStyle = "#baffbe";
      c.fillRect(x-s/2, y-s/2-9*phase, s*.55, s*.55);
    }
    c.globalAlpha = 1;
  } else if (effect === "portal") {
    edge();
    stroke(c, "#a447ff", 6, 16);
    for (let i = 0; i < 3; i++) {
      const a = i*tau/3 + t*1.5;
      c.beginPath();
      for (let j = 0; j <= 30; j++) c.lineTo(...point(a-j*.085, 59-j*.55));
      stroke(c, "#8226ff", 7, 9);
      stroke(c, "#f9caff", 2);
      flare(c, ...point(a,59), 6, "white");
    }
    // Tilted orbital track crossing the lower edge.
    c.save();
    c.rotate(-.43);
    c.beginPath();
    c.ellipse(0,0,74,40,0,-.55,Math.PI+.55);
    stroke(c,"#992bff",5,8);
    stroke(c,"#edccff",1.7);
    const orbit = (t*1.6) % tau;
    if (orbit < Math.PI) flare(c,74*cos(orbit),40*sin(orbit),9,"white");
    c.restore();
    for (let i = 0; i < 12; i++) {
      const [x,y] = point(i*2.4 - t, 60+sin(i+t)*3);
      c.fillStyle = "#d799ff";
      c.fillRect(x-2,y-2,4,4);
    }
  } else if (effect === "storm") {
    edge();
    stroke(c, "#484bff", 4, 12);
    // Keep the bolts continuous between pulses. Branches point away from the face.
    for (let i = 0; i < 4; i++) {
      const a = i*Math.PI/2 + t*.38;
      const pulse = sin(5*t+i*3);
      c.beginPath();
      for (let j = 0; j < 12; j++) {
        const angle = a+j*.13;
        const radius = 52 + (j%2 ? 1 : -1)*(5+3*sin(j*77+t*8+i));
        const p = point(angle,radius);
        c.lineTo(...p);
        if (j === 4 || j === 8) {
          c.lineTo(...point(angle+.08,62));
          c.lineTo(...point(angle+.03,61));
          c.lineTo(...point(angle+.14,68));
          c.moveTo(...p);
        }
      }
      stroke(c, "#2446ff", 7, 9);
      stroke(c, "#52cbff", 4);
      stroke(c, "white", 2 + pulse*.8);
    }
  } else if (effect === "rage") {
    edge();
    stroke(c, "#ff3700", 5, 14);
    // Layer entire bands of flame, so neighbouring tongues merge at the base.
    for (const [color, scale] of [["#ed2108",1],["#ff8400",.74],["#fff79a",.42]]) {
      c.fillStyle = color;
      for (let i = 0; i < 25; i++) {
        const a = -.63 + i*(Math.PI+1.26)/24;
        const [x,y] = point(a, 51);
        const h = 12 + 19*(.5+.5*sin(t*5+i*4.2)) + 6*cos(a)**2;
        const sway = sin(t*5+i*3)*7;
        c.save();
        c.translate(x,y);
        c.rotate(cos(a)*.38);
        c.scale(.5+scale*.5,scale);
        c.beginPath();
        c.moveTo(-10,1);
        c.bezierCurveTo(-9,-h*.5,6+sway,-h*.65,sway,-h);
        c.bezierCurveTo(14+sway,-h*.52,0,-h*.37,10,0);
        c.quadraticCurveTo(0,14,-10,1);
        c.fill();
        c.restore();
      }
    }
    for (let i = 0; i < 12; i++) {
      const p = (t*.85+i*.39)%1;
      c.fillStyle = i%2 ? "#ffda41" : "#ff5015";
      c.fillRect((i%2 ? 1 : -1)*(48+sin(i+p*5)*9), 23-p*85, 3, 5);
    }
  } else if (effect === "chroma") {
    const wheel = c.createConicGradient(t*1.4,0,0);
    for (let i = 0; i <= 12; i++) wheel.addColorStop(i/12, "hsl("+i*30+" 100% 60%)");
    edge(53);
    stroke(c, wheel, 10);
    edge(49);
    stroke(c,"#ffffffb0",1.5);
    // Glossy diagonal reflection travels over the portrait.
    c.save();
    c.clip();
    const x = (t*.32%1)*260-130;
    const gloss = c.createLinearGradient(x-18,0,x+18,18);
    gloss.addColorStop(0,"#fff0");
    gloss.addColorStop(.5,"#ffffff66");
    gloss.addColorStop(1,"#fff0");
    c.fillStyle = gloss;
    c.fillRect(-60,-60,120,120);
    c.restore();
  } else if (effect === "legend") {
    const gold = c.createLinearGradient(0,-62,0,56);
    ["#fff7ac","#ed8400","#fffac3","#ffac11","#ffec85"].forEach((color,i)=>gold.addColorStop(i/4,color));
    edge();
    stroke(c,"#914719",9);
    stroke(c,gold,6);
    for (const side of [-1,1]) {
      c.save();
      c.scale(side,1);
      for (let i=0;i<6;i++) {
        const a = 1.24-i*.26;
        const [x,y] = point(a,53);
        c.beginPath();
        c.moveTo(x,y);
        c.quadraticCurveTo(x+2,y-14,x+17,y-18);
        c.quadraticCurveTo(x+15,y-4,x,y);
        c.fillStyle = gold;
        c.fill();
        stroke(c,"#a66209",1);
      }
      c.restore();
    }
    c.beginPath();
    c.moveTo(-22,-42);
    c.lineTo(-29,-66);
    c.lineTo(-12,-55);
    c.lineTo(0,-73);
    c.lineTo(12,-55);
    c.lineTo(29,-66);
    c.lineTo(22,-42);
    c.closePath();
    c.fillStyle = gold;
    c.fill();
    stroke(c,"#ab5806",2);
    flare(c,0,-55,7,"#da1941");
    flare(c,20*cos(t*2),-46,6,"white");
  }
}

function draw(time) {
  request = 0;
  if (!motion.matches && visible.size) request = requestAnimationFrame(draw);
  if (time - last < 1000/24) return;
  last = time;
  // All pupils with the same effect share a single rendered frame.
  for (const canvas of visible) {
    const { effect, round } = canvas;
    const key = effect + round;
    if (!frames.has(key)) {
      const tile = document.createElement("canvas");
      tile.width = tile.height = round ? 108 : 240;
      const ctx = tile.getContext("2d");
      ctx.translate(tile.width/2,tile.height/2);
      ctx.scale(tile.width/150,tile.height/150);
      ctx.lineJoin = ctx.lineCap = "round";
      frames.set(key, { tile, ctx });
    }
    const cached = frames.get(key);
    if (cached.time !== time) {
      cached.ctx.clearRect(-75,-75,150,150);
      frame(cached.ctx, effect, round, motion.matches ? .65 : time/1000);
      cached.time = time;
    }
    const context = canvas.getContext("2d");
    context.clearRect(0,0,canvas.width,canvas.height);
    context.drawImage(cached.tile,0,0,canvas.width,canvas.height);
  }
}

function refresh() {
  last = -Infinity;
  if (!request) request = requestAnimationFrame(draw);
}
const observer = new IntersectionObserver(entries => {
  for (const {target, isIntersecting} of entries) {
    if (isIntersecting && target.isConnected) visible.add(target);
    else visible.delete(target);
    if (!target.isConnected) observer.unobserve(target);
  }
  refresh();
});
motion.addEventListener("change", refresh);

export function decorate(node, effect) {
  if (node.querySelector(".avatar-fx")) return;
  const canvas = document.createElement("canvas");
  canvas.className = "avatar-fx";
  canvas.setAttribute("aria-hidden", "true");
  canvas.effect = effect;
  canvas.round = node.matches(".leaderboard-avatar,.portal-nav-avatar");
  canvas.width = canvas.height = canvas.round ? 108 : node.id === "current-avatar" ? 240 : 156;
  node.append(canvas);
  observer.observe(canvas);
}
