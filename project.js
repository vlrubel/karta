'use strict';
const TITLE = 'Путешествие Петра Гринёва';
const MiB = 1048576;
let project = {
  schemaVersion: 1, mapId: 'grinev-v1',
  cover: {title: TITLE, subtitle: 'По страницам повести А. С. Пушкина „Капитанская дочка“', author:'', grade:'8 класс', school:''},
  stops: [], conclusion: ''
};
const coverFields = {title:['Название проекта',200], subtitle:['Подзаголовок',200], author:['Автор',200], grade:['Класс',40], school:['Школа',200]};
const stopFields = {name:['Название этапа',150], description:['Описание событий',5000], quote:['Цитата',5000], chapter:['Глава',150], history:['Историческая справка',5000]};
const lengthOf = value => Array.from(value).length;
const bytes = value => new Blob([JSON.stringify(value)]).size;
function checkSize(size) {
  if (size > 50*MiB) throw Error('Проект больше 50 МиБ. Уменьшите изображения.');
}
function checkFields(obj, schema) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) throw Error('Неверная структура проекта.');
  for (const [key,[label,max]] of Object.entries(schema)) {
    if (typeof obj[key] !== 'string' || lengthOf(obj[key]) > max) throw Error('Проверьте поле «'+label+'» (до '+max+' символов).');
  }
}
async function checkImage(url) {
  if (typeof url !== 'string' || !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(url)) throw Error('Требуется встроенное изображение JPEG, PNG или WebP.');
  const raw = url.split(',')[1];
  if (raw.length%4 || raw.length*0.75-(raw.match(/=*$/)[0].length)>5*MiB) throw Error('Неверный Base64 или файл больше 5 МиБ.');
  const head = atob(raw.slice(0,16));
  const type = head.startsWith('\x89PNG\r\n\x1a\n')?'png':head.startsWith('\xff\xd8\xff')?'jpeg':head.startsWith('RIFF') && head.slice(8)==='WEBP'?'webp':null;
  if (!type || !url.startsWith('data:image/'+type+';')) throw Error('Файл повреждён или формат не совпадает.');
  const img = new Image();
  img.src = url;
  try { await img.decode(); } catch { throw Error('Не удалось прочитать изображение.'); }
  if (img.naturalWidth*img.naturalHeight>16000000) throw Error('Разрешение больше 16 мегапикселей.');
}
async function validate(p) {
  if (p?.schemaVersion!==1 || p.mapId!=='grinev-v1') throw Error('Неизвестная версия проекта или карты.');
  checkSize(bytes(p));
  checkFields(p,{conclusion:['Выводы',10000]});
  checkFields(p.cover,coverFields);
  if (!Array.isArray(p.stops)) throw Error('Нет списка этапов.');
  const ids = new Set();
  for (const [i,s] of p.stops.entries()) {
    try {
      checkFields(s,{...stopFields,id:['Идентификатор',64]});
      if (!s.id.trim() || ids.has(s.id)) throw Error('Пустой или повторный идентификатор.');
      ids.add(s.id);
      if (!['real','fictional'].includes(s.kind) || ![s.x,s.y].every(n=>Number.isFinite(n)&&n>=0&&n<=1)) throw Error('Проверьте тип места и координаты.');
      if (!Array.isArray(s.images)) throw Error('Нет галереи.');
      for (const image of s.images) {
        checkFields(image,{caption:['Подпись',300]});
        await checkImage(image.dataUrl);
      }
    } catch (e) { throw Error('Этап '+(i+1)+'. '+e.message); }
  }
  return p;
}
function readImage(file) {
  return new Promise((resolve,reject)=>{
    if (file.size>5*MiB) return reject(Error('Файл больше 5 МиБ.'));
    const reader = new FileReader();
    reader.onerror = ()=>reject(Error('Ошибка чтения.'));
    reader.onload = ()=>resolve(reader.result);
    reader.readAsDataURL(file);
  });
}
let db, timer, version=0, saved=0, writing=false, readFailed=false;
const storageKey = location.pathname;
function connect() {
  return new Promise((resolve,reject)=>{
    const req = indexedDB.open('grinev-v1',1);
    req.onupgradeneeded = ()=>req.result.createObjectStore('projects');
    req.onerror = req.onblocked = ()=>reject(Error('Хранилище недоступно.'));
    req.onsuccess = ()=>resolve(req.result);
  });
}
function transaction(snapshot) {
  return new Promise((resolve,reject)=>{
    const tx = db.transaction('projects',snapshot?'readwrite':'readonly');
    const store = tx.objectStore('projects');
    const req = snapshot?store.put(snapshot,storageKey):store.get(storageKey);
    tx.oncomplete = ()=>resolve(req.result);
    tx.onabort = ()=>reject(tx.error);
  });
}
function change(next, immediate=false) {
  checkSize(bytes(next));
  project=next;
  version++;
  clearTimeout(timer);
  statusText('Сохраняем…');
  if (immediate) save();
  else timer=setTimeout(save,500);
}
async function save() {
  clearTimeout(timer);
  if (writing || version===saved) return;
  if (readFailed) return storageWarning();
  writing=true;
  const target=version, snapshot=project;
  try {
    db ||= await connect();
    await transaction(snapshot);
    saved=target;
    if (target===version) {
      statusText('Сохранено в этом браузере');
      $('warning').hidden=true;
    }
  } catch { storageWarning(); }
  finally {
    writing=false;
    if (version!==target) save();
  }
}
function statusText(message) { if ($('status')) $('status').textContent=message; }
function storageWarning() {
  statusText('Изменения только в памяти');
  $('warning').hidden=false;
}
