'use strict';
const clamp = (n,min,max)=>Math.min(max,Math.max(min,n));
// Use the new spacing for unedited points in earlier saved copies as well.
const oldPositions = new Map([
  ['236,210',[175,185]], ['624,469',[538,564]], ['655,451',[789,334]]
]);
let useOldPositions=false;
function point(s) {
  const xy=[s.x*1000,s.y*700];
  if (!useOldPositions) return xy;
  return oldPositions.get(xy.join(',')) || xy;
}
let legs=[];
function buildLegs(points) {
  const seen=new Set();
  return points.slice(1).map((b,i)=>{
    const a=points[i], dx=b[0]-a[0], dy=b[1]-a[1];
    const distance=Math.hypot(dx,dy);
    // Bend a retraced segment so that the new trail remains visible.
    // A long diagonal can also retrace multiple earlier legs through a stop.
    const crossesStop=distance && points.some(p=>{
      const u=((p[0]-a[0])*dx+(p[1]-a[1])*dy)/(distance*distance);
      return u>.1 && u<.9 && Math.hypot(p[0]-a[0]-u*dx,p[1]-a[1]-u*dy)<35;
    });
    const bend=crossesStop ? -Math.min(190,distance*.56)
      : distance && seen.has(b+'|'+a) ? Math.min(68,distance*.42) : 0;
    seen.add(a+'|'+b);
    const mid=[(a[0]+b[0])/2,(a[1]+b[1])/2];
    const c=bend?[clamp(mid[0]-dy*bend/distance,0,1000),clamp(mid[1]+dx*bend/distance,0,700)]:mid;
    return {a,b,c,command:'Q'+c+' '+b};
  });
}
const lerp=(a,b,t)=>a.map((v,k)=>v+(b[k]-v)*t);
const reduced = ()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
let facing=1;
let view={z:1,x:0,y:0}, adding=false, moving=false, camera=0, drag=null;
function resetMap() {
  cancelAnimationFrame(camera);
  camera=0;
  view={z:1,x:0,y:0};
  drag=null;
  facing=1;
  adding=false;
}
function mapLayout() {
  return '<section class="atlas"><div id="viewport"></div><div class="tools"><button id="plus" aria-label="Увеличить">+</button><button id="minus" aria-label="Уменьшить">−</button><button id="fit">Вся карта</button></div><div class="legend"><span>○ Реальное место</span><span>◇ Вымышленное или условное</span></div></section>';
}
function applyView(v) {
  if (![v.z,v.x,v.y].every(Number.isFinite)) v={z:1,x:0,y:0};
  const z=clamp(v.z,1,4);
  view={z,x:clamp(v.x,1000*(1-z),0),y:clamp(v.y,700*(1-z),0)};
  $('map').setAttribute('viewBox',[-view.x/z,-view.y/z,1000/z,700/z].join(' '));
  $('plus').disabled=z>=4;
  $('minus').disabled=z<=1;
  if (!editing && !moving && $('pins').childElementCount) drawRoute(current,facing);
}
function animate(fn,ms,done) {
  const start=performance.now();
  function frame(now) {
    const t=reduced()?1:clamp((now-start)/ms,0,1);
    fn(t*t*(3-2*t));
    if (t<1) return requestAnimationFrame(frame);
    done();
    return 0;
  }
  return frame(start);
}
function panTo(dest) {
  const from=view;
  cancelAnimationFrame(camera);
  camera=animate(t=>applyView(Object.fromEntries(['x','y','z'].map(k=>[k,from[k]+(dest[k]-from[k])*t]))),210,()=>camera=0);
}
function zoom(factor,[x,y]=[(500-view.x)/view.z,(350-view.y)/view.z]) {
  if (moving || drag) return;
  const z=clamp(view.z*factor,1,4);
  panTo({z,x:view.x+x*(view.z-z),y:view.y+y*(view.z-z)});
}
function local(e) {
  const p=new DOMPoint(e.clientX,e.clientY).matrixTransform($('map').getScreenCTM().inverse());
  return [p.x,p.y];
}
function drawRoute(position, direction=1) {
  const first=project.stops[0];
  if (!first) return;
  const i=Math.floor(position), t=position-i, leg=legs[i];
  let head=i?legs[i-1].b:point(first);
  let past='M'+point(first)+legs.slice(0,i).map(l=>l.command).join('');
  let future='';
  if (leg) {
    // Split the same quadratic at the horse's hooves for both directions.
    const left=lerp(leg.a,leg.c,t), right=lerp(leg.c,leg.b,t);
    head=lerp(left,right,t);
    if (t) past+='Q'+left+' '+head;
    future='M'+head+'Q'+right+' '+leg.b+legs.slice(i+1).map(l=>l.command).join('');
  }
  $('past').setAttribute('d',past);
  $('future').setAttribute('d',future);
  facing=direction;
  const scale=1.2/view.z;
  $('rider').setAttribute('transform',`translate(${head.join(' ')}) scale(${direction*scale} ${scale}) translate(0 -23)`);
}
function drawPins() {
  const groups=new Map();
  project.stops.forEach((s,i)=>{
    const coords=point(s).join(' ');
    if (!groups.has(coords)) groups.set(coords,[]);
    groups.get(coords).push(i);
  });
  const active=editing?selected:current;
  const obstacles=[];
  $('pins').innerHTML=Array.from(groups,([coords,indices])=>{
    const [x,y]=coords.split(' ').map(Number);
    const cols=Math.min(4,indices.length),rows=Math.ceil(indices.length/cols);
    // Keep nearby labels apart while retaining each route waypoint.
    const w=cols*29,h=rows*29;
    const offsets=editing?[[0,0],[1,0],[-1,0],[0,1],[0,-1]]:[[0,.61],[1,0],[-1,0],[1.65,-0.8],[0,-2.2],[0,1],[1,-1],[-1,-1],[1,1],[-1,1]];
    if (!editing && cols>1 && y<500) offsets.unshift([1.13,.45]);
    if (!editing && indices.some(i=>project.stops[i].id==='grinev-7')) offsets.unshift([.87,0]);
    if (!editing && indices.some(i=>project.stops[i].id==='grinev-10')) offsets.unshift([-.76,0]);
    const choices=offsets.map(([dx,dy])=>[clamp(x+dx*(w+38),w,1000-w),clamp(y+dy*(h+38),h,700-h)]);
    const [cx,cy]=choices.find(([a,b])=>obstacles.every(([px,py])=>
      Math.abs(px-a)>=w+29 || Math.abs(py-b)>=h+29)) || choices[0];
    indices.forEach((_,j)=>obstacles.push([cx+(j%cols-(cols-1)/2)*58,cy+(Math.floor(j/cols)-(rows-1)/2)*58]));
    return `<g data-group="${indices.join(',')}" tabindex="0" role="button" aria-label="Этапы ${indices.map(i=>i+1).join(', ')}">
      <path d="M${x} ${y} L${cx} ${cy}" stroke="#762638" stroke-width="3"/>
      ${indices.map((i,j)=>{
        const diamond=project.stops[i].kind==='fictional';
        const shape=r=>diamond?`<path d="M0 -${r} L${r} 0 0 ${r} -${r} 0Z"/>`:`<circle r="${r}"/>`;
        return `<g transform="translate(${cx+(j%cols-(cols-1)/2)*58} ${cy+(Math.floor(j/cols)-(rows-1)/2)*58})" class="pin ${i===active?'active':!editing&&i<active?'visited':''}">${i===active?shape(28):''}${shape(21)}<text y="9" text-anchor="middle">${i+1}</text></g>`;
      }).join('')}</g>`;
  }).join('');
  // Move town names away from route numbers and the resting rider.

  if (!editing && project.stops[active]) {
    const [x,y]=point(project.stops[active]);
    obstacles.push([x,y-32/view.z]);
  }
  for (const label of document.querySelectorAll('.towns g text')) {
    const {e:x,f:y}=label.parentNode.transform.baseVal.getItem(0).matrix;
    const half=label.getComputedTextLength()/2;
    const offsets=[[0,37],[0,62],[0,-42],[half+65,8],[-half-65,8],[0,91]];
    if (x===655.5) offsets.unshift([-half-37,-64],[-half-80,-54]);
    const [dx,dy]=offsets.find(([dx,dy])=>
      x+dx>=half && x+dx<=1000-half && y+dy>=24 && y+dy<690 &&
      obstacles.every(([px,py])=>Math.abs(x+dx-px)>half+58 || Math.abs(y+dy-9-py)>43)
    ) || offsets[0];
    obstacles.push([x+dx,y+dy-9]);
    label.setAttribute('x',dx);
    label.setAttribute('y',dy);
  }
}
function choose(indices) {
  const select=i=>editing?selectStop(i):go(i);
  if (indices.length===1) return select(indices[0]);
  dialog('Выберите этап',indices.map(i=>[stopName(i),()=>select(i)]));
}
function mountMap() {
  try {
    const box=$('viewport');
    box.append($('atlas').content.cloneNode(true));
    const map=$('map');
    if (!map.getScreenCTM()) throw Error();
    useOldPositions=project.stops.some(stop=>stop.id==='grinev-4');
    const points=project.stops.map(point);
    legs=buildLegs(points);
    $('rider').style.display=editing?'none':'';
    applyView(view);
    drawPins();
    if (editing) $('future').setAttribute('d',points.length?'M'+points[0]+legs.map(l=>l.command).join(''):'');
    else drawRoute(current);
    $('plus').onclick=()=>zoom(1.25);
    $('minus').onclick=()=>zoom(.8);
    $('fit').onclick=()=>{if (!moving) panTo({z:1,x:0,y:0});};
    map.onwheel=e=>{e.preventDefault();zoom(e.deltaY<0?1.25:.8,local(e));};
    const group=e=>e.target.closest('[data-group]')?.dataset.group.split(',').map(Number);
    map.onkeydown=e=>{
      if (!moving && group(e) && ['Enter',' '].includes(e.key)) {e.preventDefault();choose(group(e));}
    };
    map.onpointerdown=e=>{
      if (moving||camera||drag||e.button!==0) return;
      map.setPointerCapture(e.pointerId);
      drag={id:e.pointerId,x:e.clientX,y:e.clientY,view,indices:group(e),el:e.target.closest('[data-group]'),scale:map.getScreenCTM().a};
    };
    map.onpointermove=e=>{
      if (drag?.id!==e.pointerId || adding) return;
      const dx=(e.clientX-drag.x)/drag.scale,dy=(e.clientY-drag.y)/drag.scale;
      if (!drag.moved && Math.hypot(dx,dy)*drag.scale<4) return;
      drag.moved=true;
      if (editing && drag.indices) {
        const i=drag.indices.includes(selected)?selected:drag.indices[0],s=project.stops[i];
        drag.move={i,x:clamp((point(s)[0]+dx)/1000,0,1),y:clamp((point(s)[1]+dy)/700,0,1)};
        drag.el.setAttribute('transform',`translate(${dx} ${dy})`);
      } else applyView({z:view.z,x:drag.view.x+dx*view.z,y:drag.view.y+dy*view.z});
    };
    map.onpointercancel=()=>{drag=null;drawPins();};
    map.onpointerup=e=>{
      if (drag?.id!==e.pointerId) return;
      const d=drag;
      drag=null;
      if (adding) {
        const [x,y]=local(e);
        const s=d.indices && project.stops[d.indices[0]];
        return addStop(s?.x??x/1000,s?.y??y/700);
      }
      if (d.move) {
        const {i,x,y}=d.move;
        if ([x,y].every(Number.isFinite)) updatePosition(i,x,y);
        else notice('Недопустимая позиция.');
        drawPins();
      } else if (!d.moved && d.indices) choose(d.indices);
    };
  } catch {
    $('viewport').parentElement.textContent='Карта недоступна';
  }
}
function travel(from,to) {
  if (!$('map')) return;
  drawPins();
  const points=project.stops.map(point),[tx,ty]=points[to],v=view;
  const x=tx*v.z+v.x,y=ty*v.z+v.y;
  const dest=x<65*v.z||x>1000-65*v.z||y<100||y>700-75*v.z?{x:500-tx*v.z,y:350-ty*v.z}:v;
  const step=Math.sign(to-from),segments=[];
  let total=0;
  for (let i=from;i!==to;i+=step) {
    const dx=points[i+step][0]-points[i][0],dy=points[i+step][1]-points[i][1];
    const len=Math.hypot(dx,dy);
    if (len) segments.push({i,len,start:total,dir:Math.sign(dx)||1});
    total+=len;
  }
  if (!total) return drawRoute(to,facing);
  cancelAnimationFrame(camera);
  camera=0;
  moving=true;
  animate(t=>{
    applyView({z:v.z,x:v.x+(dest.x-v.x)*t,y:v.y+(dest.y-v.y)*t});
    const distance=t*total;
    const segment=segments.find(s=>s.start+s.len>=distance)||segments.at(-1);
    drawRoute(segment.i+step*clamp((distance-segment.start)/segment.len,0,1),segment.dir);
  },900,()=>{moving=false;drawPins();});
}
