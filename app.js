'use strict';
const $=id=>document.getElementById(id);
const root=$('screen'), modal=$('modal');
const escapeText=value=>String(value).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const icon=id=>`<svg class="icon" aria-hidden="true"><use href="#${id}"/></svg>`;
const button=(id,label,primary=false,disabled=false)=>`<button id="${id}" class="${primary?'primary':''}" ${disabled?'disabled':''}>${label}</button>`;
const stopName=i=>project.stops[i].name.trim()||'Этап '+(i+1);
const title=()=>project.cover.title.trim()||TITLE;
let editing=false, preview=false, current=0, selected=0, tab=0, page='', loadingImages=false, importing=false;
let noticeTimer;
function notice(message) {
  clearTimeout(noticeTimer);
  $('notice').textContent=message;
  $('notice').hidden=false;
  noticeTimer=setTimeout(()=>$('notice').hidden=true,6000);
}
function dialog(label,actions,backup=false) {
  modal.className='';
  modal.innerHTML='<h2>'+escapeText(label)+'</h2><div class="actions"></div>';
  const list=modal.lastChild;
  for (const [name,fn] of [...actions,...(backup?[['Экспорт текущей версии',exportFile]]:[]),['Отмена',()=>{}]]) {
    const b=document.createElement('button');
    b.textContent=name;
    b.onclick=()=>{if(fn!==exportFile) modal.close();fn();};
    list.append(b);
  }
  modal.showModal();
}
function missing() {
  const result=[];
  for(const key of ['title','author','grade']) if(!project.cover[key].trim()) result.push(coverFields[key][0]);
  if(!project.stops.length) result.push('Добавьте точку');
  project.stops.forEach((s,i)=>{
    const fields=['name','description','quote','history'].filter(k=>!s[k].trim()).map(k=>stopFields[k][0].toLowerCase());
    if(!s.images.length) fields.push('иллюстрация');
    if(fields.length) result.push('Этап '+(i+1)+' — '+fields.join(', '));
  });
  if(!project.conclusion.trim()) result.push('Выводы');
  return result;
}
function header(label) {
  return `<header><div class="brand">${icon('compass')}<span>${label}</span></div><div class="actions">${preview?button('return','Вернуться в редактор'):''}${button('full','')}</div></header>`;
}
function fullLabel() {
  if ($('full')) $('full').innerHTML=icon('expand')+(document.fullscreenElement?'Выйти из полного экрана':'Во весь экран');
}
document.onfullscreenchange=fullLabel;
function show(screen,html) {
  page=screen;
  editing=false;
  resetMap();
  root.className=screen;
  root.innerHTML=html;
  window.scrollTo(0,0);
  fullLabel();
  if (preview) $('return').onclick=()=>{if(!moving) editor();};
  $('full').onclick=async()=>{
    const b=$('full');
    b.disabled=true;
    try {
      if(document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {notice('Полный экран недоступен. Нажмите F11.');}
    finally {b.disabled=false;fullLabel();}
  };
}
function material(value,hint,tag='p') {
  if(value.trim()) return `<${tag}>${escapeText(value)}</${tag}>`;
  return preview?'<p class="hint">'+hint+'</p>':'';
}
function cover() {
  save();
  current=0;
  const c=project.cover,empty=!project.stops.length;
  const heading=title()===TITLE?'Путешествие<br><em>Петра Гринёва</em>':escapeText(title());
  show('cover',header('Интерактивная карта')+`
    <article><h1>${heading}</h1>
    <div class="ornament"><i></i>✦<i></i></div>
    ${!c.title.trim()&&preview?'<p class="hint">Введите название проекта</p>':''}
    <div class="subtitle">${material(c.subtitle,'Введите подзаголовок')}</div>
    <div class="byline">${['author','grade','school'].map(k=>c[k].trim()?escapeText(c[k]):preview?coverFields[k][0]:'').filter(Boolean).join(' · ')}</div>
    <div class="actions">${button('start','Начать путешествие '+icon('arrow'),true,empty)}${preview?'':button('edit',icon('pen')+'Редактор')}</div>
    ${empty?'<p class="help">Создайте маршрут или импортируйте проект в редакторе.</p>':''}</article>`);
  if(!preview) $('edit').onclick=editor;
  $('start').onclick=()=>{
    if(!preview && missing().length) dialog(missing().length===1 && !project.cover.author.trim()?'На титуле не указано имя автора проекта.':'Проект заполнен не полностью',[['Редактировать',editor],['Продолжить показ',()=>route(0)]]);
    else route(0);
  };
}
function navigation(last=false) {
  return '<footer>'+button('home','К началу')+'<div class="actions">'+button('prev','Назад')+button('next',last?'Повторить':'Далее',true)+'</div></footer>';
}
function bindNav() {
  $('home').onclick=()=>{if(!moving) cover();};
  $('prev').onclick=()=>go(current-1);
  $('next').onclick=()=>go(current+1);
}
function finish() {
  current=project.stops.length;
  show('finish',header(escapeText(title()))+'<article><h1>'+(project.conclusion.trim()?'Выводы':'Путешествие завершено')+'</h1>'+material(project.conclusion,'Введите текст выводов')+'</article>'+navigation(true));
  bindNav();
  $('next').onclick=()=>route(0);
}
function route(i) {
  if(!project.stops.length) return cover();
  current=i;
  show('route',header(escapeText(title()))+'<div class="spread">'+mapLayout()+'<article id="card"></article></div>'+navigation());
  $('full').insertAdjacentHTML('beforebegin','<strong id="counter"></strong>');
  bindNav();
  mountMap();
  card();
}
function go(i) {
  if(moving || current===i || modal.open) return;
  if(i<0) return cover();
  if(i>=project.stops.length) return finish();
  if(page==='finish') return route(i);
  const old=current;
  current=i;
  card();
  travel(old,i);
}
function picture(image,i) {
  const img=new Image();
  img.alt=image.caption.trim()||'Иллюстрация '+(i+1);
  img.onerror=()=>img.replaceWith('Иллюстрация повреждена');
  img.src=image.dataUrl;
  return img;
}
function card() {
  const s=project.stops[current];
  $('counter').textContent=`Этап ${current+1} из ${project.stops.length}`;
  $('next').textContent=current===project.stops.length-1?'К выводам':'Далее';
  const panel=$('card');
  panel.innerHTML=`<small>Этап ${current+1}</small><h2>${escapeText(stopName(current))}</h2>
    ${!s.name.trim()&&preview?'<p class="hint">Введите название этапа</p>':''}
    ${material(s.description,'Опишите события')}
    ${material(s.quote,'Введите цитату из повести','blockquote')}
    ${material(s.chapter,'Укажите главу','cite')}
    ${s.history.trim()||preview?'<h3>Историческая справка</h3>':''}
    ${material(s.history,'Добавьте историческую справку')}
    <div class="gallery">${!s.images.length&&preview?'Добавьте иллюстрацию':''}</div>`;
  s.images.forEach((img,i)=>{
    const b=document.createElement('button');
    b.append(picture(img,i));
    b.onclick=()=>gallery(s.images,i,b);
    panel.lastChild.append(b);
  });
  panel.scrollTop=0;
}
function gallery(images,i,origin) {
  modal.className='viewer';
  modal.innerHTML='<div></div><footer>'+button('left','Назад')+'<span></span>'+button('right','Далее')+button('close','Закрыть ×')+'</footer>';
  function display() {
    modal.firstChild.replaceChildren(picture(images[i],i));
    modal.querySelector('span').textContent=images[i].caption.trim()||(preview?'Введите подпись':'');
    $('left').disabled=i===0;
    $('right').disabled=i===images.length-1;
  }
  $('left').onclick=()=>{i--;display();};
  $('right').onclick=()=>{i++;display();};
  $('close').onclick=()=>modal.close();
  modal.onclose=()=>{modal.onclose=null;origin.focus();};
  display();
  modal.showModal();
}
document.addEventListener('keydown',e=>{
  if(e.key==='Escape' && adding) {adding=false;editor();return;}
  if(!['ArrowLeft','ArrowRight'].includes(e.key)||e.target.matches('input,textarea,select')) return;
  const right=e.key==='ArrowRight';
  if(modal.open) {
    if(modal.className==='viewer') $(right?'right':'left').click();
    return;
  }
  if(page==='route'||(page==='finish'&&!right)) {
    e.preventDefault();
    if(!e.repeat) go(current+(right?1:-1));
  }
});
function commit(next,immediate=false) {
  try {change(next,immediate);return true;}
  catch(e) {notice(e.message);return false;}
}
function replaceStop(i,patch) {
  const stops=project.stops.slice();
  stops[i]={...stops[i],...patch};
  return commit({...project,stops});
}
function readiness() {
  const items=missing();
  $('missing').textContent=items.length?'Осталось заполнить — '+items.join(' • '):'Все материалы готовы к показу';
  $('missing').className=items.length?'error':'';
  document.querySelectorAll('[data-stop]').forEach((el,i)=>{
    el.textContent=(i+1)+'. '+(project.stops[i].name.trim()||'Без названия');
    el.classList.toggle('incomplete',items.some(item=>item.startsWith('Этап '+(i+1)+' —')));
  });
}
function field(key,[label,max],value,required,write) {
  const wrap=document.createElement('label');
  const input=document.createElement('textarea');
  input.rows=max>500?5:1;
  input.value=value;
  input.placeholder=key==='quote'?'Введите цитату из повести':'Введите '+label.toLowerCase();
  const count=document.createElement('span'),error=document.createElement('span');
  error.className='error';
  wrap.append(label+(required?' *':''),count,input,error);
  function refresh() {
    count.textContent=lengthOf(value)+' / '+max;
    input.classList.toggle('invalid',required&&!value.trim());
  }
  input.oninput=()=>{
    const next=input.value;
    if(lengthOf(next)>max || !write(next)) {
      input.value=value;
      error.textContent=lengthOf(next)>max?'Ввод отклонён. Максимум '+max+' символов.':'Уменьшите изображения. Лимит проекта — 50 МиБ.';
    } else {
      value=next;
      error.textContent='';
      readiness();
    }
    refresh();
  };
  refresh();
  $('fields').append(wrap);
}
function editor() {
  if(!editing) resetMap();
  const status=$('status')?.textContent || (!$('warning').hidden?'Изменения только в памяти':saved===version?(saved?'Сохранено в этом браузере':'Нет изменений'):'Сохраняем…');
  if(!editing) window.scrollTo(0,0);
  editing=true;preview=false;page='editor';
  root.className='editor';
  root.innerHTML=`<header><div class="brand">${icon('compass')}Редактор</div><div class="actions">
    ${button('import',importing?'Проверяем файл…':'Импорт',false,importing||loadingImages)}
    ${button('export','Экспорт')}${button('exit','На титул')}${button('preview','Предпросмотр',true)}</div></header>
    <div class="tabs"><div class="actions">${['Титул','Маршрут','Выводы'].map((t,i)=>button('tab'+i,t,i===tab)).join('')}</div>
    <span id="status" role="status">${status}</span></div>
    <p id="missing"></p><div id="workspace"><section id="fields"></section></div>
    <p class="help">При перемещении папки, очистке данных или смене браузера черновик может стать недоступен. Сохраните копию через «Экспорт».</p>`;
  $('exit').onclick=cover;
  $('preview').onclick=()=>{preview=true;cover();};
  $('export').onclick=exportFile;
  $('import').onclick=()=>pick('.json,application/json',false,importFile);
  for(let i=0;i<3;i++) $('tab'+i).onclick=()=>{adding=false;tab=i;editor();};
  if(tab===0) {
    for(const [key,schema] of Object.entries(coverFields)) field(key,schema,project.cover[key],!['subtitle','school'].includes(key),v=>commit({...project,cover:{...project.cover,[key]:v}}));
  } else if(tab===2) field('conclusion',['Выводы',10000],project.conclusion,true,v=>commit({...project,conclusion:v}));
  else routeEditor();
  readiness();
}
function selectStop(i) {
  selected=i;
  adding=false;
  editor();
}
function addStop(x,y) {
  if(![x,y].every(n=>Number.isFinite(n)&&n>=0&&n<=1)) return notice('Укажите место внутри рамки карты.');
  const stop={id:crypto.randomUUID(),x,y,kind:'real',name:'',description:'',quote:'',chapter:'',history:'',images:[]};
  if(commit({...project,stops:[...project.stops,stop]})) selectStop(project.stops.length-1);
}
function updatePosition(i,x,y) {
  if(replaceStop(i,{x,y})) selectStop(i);
}
function reorder(delta) {
  const stops=project.stops.slice(),i=selected+delta;
  [stops[selected],stops[i]]=[stops[i],stops[selected]];
  if(commit({...project,stops})) selectStop(i);
}
function routeEditor() {
  const stops=project.stops,s=stops[selected];
  $('workspace').className='spread';
  $('fields').insertAdjacentHTML('beforebegin','<section>'+mapLayout()+'<div class="actions">'+button('add',adding?'Укажите место на карте':'Добавить точку',true)+(adding?'Esc — отмена':'')+'</div><div id="list"></div></section>');
  mountMap();
  $('add').onclick=()=>{adding=!adding;editor();};
  $('viewport')?.classList.toggle('adding',adding);
  stops.forEach((stop,i)=>{
    const b=document.createElement('button');
    b.dataset.stop=i;
    b.className=selected===i?'primary':'';
    b.onclick=()=>selectStop(i);
    $('list').append(b);
  });
  if(!s) {
    $('fields').textContent='Нажмите «Добавить точку», затем выберите место на карте.';
    return;
  }
  $('fields').innerHTML='<div class="actions">'+button('up','Выше',false,!selected)+button('down','Ниже',false,selected===stops.length-1)+button('delete','Удалить',false,loadingImages)+'</div>';
  $('up').onclick=()=>reorder(-1);
  $('down').onclick=()=>reorder(1);
  $('delete').onclick=()=>dialog('Удалить «'+stopName(selected)+'» вместе с иллюстрациями?',[['Удалить',()=>{
    const rest=project.stops.filter((_,i)=>i!==selected);
    if(commit({...project,stops:rest})) selectStop(Math.max(0,Math.min(selected,rest.length-1)));
  }]]);
  for(const [key,schema] of Object.entries(stopFields)) {
    field(key,schema,s[key],key!=='chapter',v=>replaceStop(selected,{[key]:v}));
    if(key==='name') {
      $('fields').insertAdjacentHTML('beforeend','<label>Тип места<select id="kind"><option value="real">Реальное</option><option value="fictional">Вымышленное</option></select></label>');
      $('kind').value=s.kind;
      $('kind').onchange=e=>{
        if(!replaceStop(selected,{kind:e.target.value})) e.target.value=project.stops[selected].kind;
        if($('map')) drawPins();
      };
    }
  }
  $('fields').insertAdjacentHTML('beforeend','<h3>Иллюстрации *</h3>'+button('upload',loadingImages?'Обработка…':'Выбрать файлы',false,loadingImages||importing)+'<p class="help">JPEG, PNG, WebP · до 5 МиБ и 16 Мп</p><div id="fileErrors" class="error"></div>');
  $('upload').onclick=()=>pick('image/jpeg,image/png,image/webp',true,files=>upload(files,s.id));
  s.images.forEach((img,j)=>{
    const row=document.createElement('div');
    row.className='actions';
    row.append(picture(img,j));
    const b=document.createElement('button');
    b.textContent='Удалить иллюстрацию';
    b.onclick=()=>dialog('Удалить иллюстрацию «'+(project.stops[selected].images[j].caption||j+1)+'»?',[['Удалить',()=>{
      replaceStop(selected,{images:project.stops[selected].images.filter((_,k)=>k!==j)});
      editor();
    }]]);
    row.append(b);
    $('fields').append(row);
    field('caption',['Подпись',300],img.caption,false,caption=>{
      const images=project.stops[selected].images.slice();
      images[j]={...images[j],caption};
      return replaceStop(selected,{images});
    });
  });
}
function pick(accept,multiple,callback) {
  const input=document.createElement('input');
  input.type='file';input.multiple=multiple;input.accept=accept;
  input.onchange=()=>{if(input.files.length) callback([...input.files]);};
  input.click();
}
async function upload(files,id) {
  loadingImages=true;
  $('upload').disabled=$('import').disabled=$('delete').disabled=true;
  const errors=[];
  for(const [j,file] of files.entries()) {
    if($('upload')) $('upload').textContent='Обработано '+j+' из '+files.length;
    try {
      const dataUrl=await readImage(file);
      await checkImage(dataUrl);
      const i=project.stops.findIndex(s=>s.id===id);
      if(!replaceStop(i,{images:[...project.stops[i].images,{dataUrl,caption:''}]})) throw Error('Проект больше 50 МиБ.');
    } catch(e) {errors.push(file.name+' — '+e.message);}
  }
  loadingImages=false;
  if(editing) {
    const scroll=$('fields').scrollTop;
    editor();
    $('fields').scrollTop=scroll;
  }
  if($('fileErrors')) $('fileErrors').textContent=errors.join('\n');
  else if(errors.length) notice(errors.join('\n'));
}
function exportFile() {
  const b=$('export')||$('backup');
  b.textContent='Готовим файл…';
  try {
    const a=document.createElement('a');
    a.href=URL.createObjectURL(new Blob([JSON.stringify(project)],{type:'application/json'}));
    a.download='grinev-project.json';
    a.click();
    setTimeout(()=>URL.revokeObjectURL(a.href),60000);
  } catch {notice('Ошибка экспорта. Проверьте разрешение на скачивание и повторите.');}
  finally {b.textContent='Экспорт';}
}
async function importFile([file]) {
  importing=true;
  $('import').disabled=true;
  $('import').textContent='Проверяем файл…';
  if($('upload')) $('upload').disabled=true;
  try {
    checkSize(file.size);
    const raw=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer());
    let data;
    try {data=JSON.parse(raw);} catch {throw Error('Повреждённый JSON. Выберите файл проекта.');}
    const p=await validate(data);
    dialog('Заменить проект на «'+(p.cover.title.trim()||TITLE)+'»? Этапов — '+p.stops.length,[['Заменить',()=>{
      readFailed=false;
      resetMap();
      selected=tab=0;
      commit(p,true);
      editor();
    }]],true);
  } catch(e) {notice(e instanceof DOMException || e instanceof TypeError?'Не удалось прочитать файл UTF-8.':e.message);}
  finally {
    importing=false;
    if($('import')) { $('import').disabled=false;$('import').textContent='Импорт'; }
    if($('upload')) $('upload').disabled=false;
  }
}
$('backup').onclick=exportFile;
async function restore() {
  root.textContent='Открываем проект…';
  try {
    db=await connect();
    const data=await transaction();
    if(data!==undefined) project=await validate(data);
    readFailed=false;
    $('warning').hidden=true;
    cover();
  } catch {
    readFailed=true;
    storageWarning();
    cover();
    dialog('Не удалось открыть черновик. Автосохранение отключено.',[['Повторить',restore],['Импорт',()=>{editor();$('import').click();}],['Открыть редактор',editor]]);
  }
}
restore();
