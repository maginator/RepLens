// Executed by Playwright only. Paint a synthetic camera frame behind RepLens's
// real overlay, using the same joint locations as the counter.
export function illustrateSquat() {
  const layer = document.querySelector('#layer');
  const canvas = document.createElement('canvas');
  canvas.width = layer.width * 2;
  canvas.height = layer.height * 2;
  layer.before(canvas);
  const ctx = canvas.getContext('2d');
  const width = 1000 * layer.width / layer.height;
  ctx.scale(canvas.height / 1000, canvas.height / 1000);
  const points = window.__replensScreenshot.points.map(p => [width * p.x, 1000 * p.y]);
  const [hip, knee, ankle, shoulder, elbow, hand, nose] = [23,25,27,11,13,15,0].map(i => points[i]);
  function shape([x,y], color, path) {
    ctx.save();
    ctx.translate(x,y);
    ctx.fillStyle = color;
    ctx.fill(new Path2D(path));
    ctx.restore();
  }
  function limb([x,y], [u,v], color, top, bottom) {
    ctx.save();
    ctx.translate(x,y);
    ctx.rotate(Math.atan2(v-y,u-x));
    const length = Math.hypot(u-x,v-y);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(0,0,top,Math.PI/2,1.5*Math.PI);
    ctx.arc(length,0,bottom,-Math.PI/2,Math.PI/2);
    ctx.fill();
    ctx.restore();
  }

  const light = ctx.createRadialGradient(width*.54,510,10,width*.54,510,680);
  light.addColorStop(0,'#284448');
  light.addColorStop(1,'#101216');
  ctx.fillStyle = light;
  ctx.fillRect(0,0,width,1000);
  ctx.fillStyle = '#b8fff610';
  for (let x=width/2; x<width; x+=100) {
    ctx.fillRect(x,0,1,930);
    ctx.fillRect(width-x,0,1,930);
  }
  for (let y=30; y<=930; y+=100) ctx.fillRect(0,y,width,1);
  ctx.fillStyle = '#7ce2ce44';
  ctx.fillRect(0,930,width,2);
  ctx.fillStyle = '#0b151ace';
  ctx.beginPath();
  ctx.ellipse(ankle[0],939,274,16,0,0,Math.PI*2);
  ctx.fill();

  // Rear leg and shoe, then the foreground leg, shorts and upper body.
  ctx.save();
  ctx.translate(-48,-12);
  limb(hip,knee,'#1c2431',67,44);
  limb(knee,ankle,'#885444',44,25);
  shape(ankle,'#809699','M-33 -12 L16 -7 L111 25 Q130 33 120 51 H-39Z');
  ctx.restore();
  limb(knee,ankle,'#d58b69',42,23);
  shape(ankle,'#b8d5d3','M-5 -76 L49 -54 L18 16 L-27 4Z');
  shape(ankle,'#16212e','M-35 -13 Q-15 4 22 -10 L55 11 L114 24 Q130 30 125 48 H-42Z');
  shape(ankle,'#e1ece6','M-42 33 Q30 43 127 32 V51 H-42Z');
  shape(ankle,'#ff8159','M-15 6 L35 21 L75 21 L29 29Z');
  limb(hip,knee,'#de9873',65,43);
  const shorts = [hip[0]+(knee[0]-hip[0])*.65, hip[1]+(knee[1]-hip[1])*.65];
  limb(hip,shorts,'#293849',80,53);
  limb(hip,shorts,'#394d61',57,31);
  limb(hip,shoulder,'#bc533a',71,67);
  limb([hip[0]+12,hip[1]-13],shoulder,'#ee7651',53,65);
  limb(shoulder,[nose[0]-40,nose[1]],'#b26953',33,35);
  shape(nose,'#ecaa82','M-91 -12 Q-92 -84 -17 -53 Q-3 -46 -6 -27 L6 -2 L-4 3 L-9 24 Q-11 38 -34 32 L-61 25Z');
  shape(nose,'#13232a','M-82 14 Q-124 -40 -85 -67 Q-70 -80 -34 -72 L-8 -78 Q17 -69 -6 -46 L-45 -38 L-57 -6 Q-70 -26 -70 -1Z');
  shape(nose,'#25323a','M-62 -6 Q-40 23 -6 14 Q-8 43 -33 39 L-55 28Z M-28 -20 L-12 -22 L-17 -17Z');
  limb(shoulder,elbow,'#dc906c',39,29);
  limb(shoulder,[shoulder[0]+30,shoulder[1]+52],'#ff8b60',46,44);
  limb(elbow,hand,'#f1ae83',29,19);
  shape(hand,'#14212a','M1 -8 H25 V90 H1Z M-30 -35 H55 V4 H-30Z M-30 65 H55 V104 H-30Z');
  shape(hand,'#81979f','M-32 -36 H53 V-27 H-32Z M-32 65 H53 V73 H-32Z M6 2 H14 V65 H6Z');
  shape(hand,'#ff8059','M-28 -24 H-14 V3 H-28Z M-28 76 H-14 V103 H-28Z');
  limb(hand,[hand[0]+29,hand[1]-1],'#f4b38c',21,15);
}
