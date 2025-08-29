// Aurora Reader — offline library with Markdown/HTML/TXT/PDF support + delete.
// IndexedDB helpers
const DB_NAME = 'aurora-reader';
const DB_VER = 1;
let db;
function openDB(){
  return new Promise((resolve,reject)=>{
    const req = indexedDB.open(DB_NAME, DB_VER);
    req.onupgradeneeded = (e)=>{
      const d = e.target.result;
      if(!d.objectStoreNames.contains('docs')){
        const store = d.createObjectStore('docs',{keyPath:'id'});
        store.createIndex('by_title','title',{unique:false});
      }
      if(!d.objectStoreNames.contains('prefs')) d.createObjectStore('prefs',{keyPath:'key'});
      if(!d.objectStoreNames.contains('progress')) d.createObjectStore('progress',{keyPath:'id'});
    };
    req.onsuccess = ()=>{ db = req.result; resolve(db); };
    req.onerror = ()=>reject(req.error);
  });
}
function tx(store, mode='readonly'){ return db.transaction(store, mode).objectStore(store); }
function put(store, val){ return new Promise((res,rej)=>{ const r = tx(store,'readwrite').put(val); r.onsuccess=()=>res(val); r.onerror=()=>rej(r.error); });}
function get(store, key){ return new Promise((res,rej)=>{ const r = tx(store).get(key); r.onsuccess=()=>res(r.result); r.onerror=()=>rej(r.error); });}
function getAll(store){ return new Promise((res,rej)=>{ const r = tx(store).getAll(); r.onsuccess=()=>res(r.result||[]); r.onerror=()=>rej(r.error); });}
function del(store, key){ return new Promise((res,rej)=>{ const r = tx(store,'readwrite').delete(key); r.onsuccess=()=>res(); r.onerror=()=>rej(r.error); });}

// Simple Markdown renderer (very small — not full spec)
function mdToHtml(md){
  if(!md) return '';
  let s = md;
  s = s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
  s = s.replace(/^###### (.*)$/gm,'<h6>$1</h6>');
  s = s.replace(/^##### (.*)$/gm,'<h5>$1</h5>');
  s = s.replace(/^#### (.*)$/gm,'<h4>$1</h4>');
  s = s.replace(/^### (.*)$/gm,'<h3>$1</h3>');
  s = s.replace(/^## (.*)$/gm,'<h2>$1</h2>');
  s = s.replace(/^# (.*)$/gm,'<h1>$1</h1>');
  s = s.replace(/\*\*(.*?)\*\*/g,'<strong>$1</strong>');
  s = s.replace(/\*(.*?)\*/g,'<em>$1</em>');
  s = s.replace(/`([^`]+)`/g,'<code>$1</code>');
  s = s.replace(/\[(.+?)\]\((.+?)\)/g,'<a href="$2" target="_blank" rel="noopener">$1</a>');
  // lists
  s = s.replace(/^\s*[-*]\s+(.*)$/gm,'<li>$1</li>');
  s = s.replace(/(<li>.*<\/li>)(\s*(<li>.*<\/li>))+?/gs, m => '<ul>'+m+'</ul>');
  // paragraphs
  s = s.replace(/^(?!<h\d|<ul>|<li>|<p>|<blockquote>)(.+)$/gm,'<p>$1</p>');
  return s;
}

// UI & state
const $ = sel => document.querySelector(sel);
const grid = $('#grid');
const empty = $('#empty');
const q = $('#q');
const fileInput = $('#fileInput');
const btnImport = $('#btnImport');
const btnTheme = $('#btnTheme');
const btnSettings = $('#btnSettings');
const library = $('#library');
const reader = $('#reader');
const viewer = $('#viewer');
const pdfFrame = $('#pdfFrame');
const btnBack = $('#btnBack');
const incFont = $('#incFont');
const decFont = $('#decFont');
const btnLh = $('#lh');
const btnTts = $('#ttsToggle');
const btnEink = $('#eink');
const btnDelete = $('#deleteDoc');
const progressNote = $('#progressNote');

let currentDoc = null;
let fontSize = parseFloat(localStorage.getItem('fontSize')||'18');
let lineHeightMode = localStorage.getItem('lh')||'normal';
let theme = localStorage.getItem('theme') || 'dark';

function setTheme(t){
  theme = t; localStorage.setItem('theme', t);
  document.body.setAttribute('data-theme', t);
}
function toggleTheme(){
  setTheme(theme==='dark' ? 'light' : 'dark');
}
function toggleEink(){
  setTheme(theme==='eink' ? 'dark' : 'eink');
}

function applyTypography(){
  viewer.style.fontSize = fontSize + 'px';
  viewer.style.lineHeight = lineHeightMode==='loose' ? '1.85' : '1.6';
}
function changeFont(delta){
  fontSize = Math.max(12, Math.min(26, fontSize + delta));
  localStorage.setItem('fontSize', fontSize);
  applyTypography();
}

function humanSize(bytes){
  if(bytes==null) return '';
  const units = ['B','KB','MB','GB']; let i=0; let b=bytes;
  while(b>=1024&&i<units.length-1){ b/=1024; i++; }
  return b.toFixed(b>=10?0:1)+' '+units[i];
}

async function renderLibrary(filter=''){
  const docs = await getAll('docs');
  const items = docs.filter(d => (d.title||'').toLowerCase().includes(filter.toLowerCase()) || (d.text||'').toLowerCase().includes(filter.toLowerCase()));
  grid.innerHTML = '';
  if(!items.length){ empty.classList.remove('hidden'); return; } else empty.classList.add('hidden');
  items.sort((a,b)=> (a.title||'').localeCompare(b.title||''));
  for(const d of items){
    const card = document.createElement('div');
    card.className = 'card';
    const type = d.type || 'text/plain';
    const progress = await get('progress', d.id) || {id:d.id, pos:0, total:0};
    const pct = progress.total ? Math.min(100, Math.round(progress.pos/progress.total*100)) : 0;
    card.innerHTML = `
      <h3>${d.title || '(Không tiêu đề)'}</h3>
      <div class="meta">
        <span class="chip">${type.split('/')[1].toUpperCase()}</span>
        <span class="chip">${humanSize(d.size)}</span>
        ${pct?`<span class="chip">${pct}%</span>`:''}
        <button class="btn danger" data-id="${d.id}" style="float:right;margin-top:-4px;">Xóa</button>
      </div>
      <div class="progress"><span style="width:${pct}%;"></span></div>
    `;
    // Open on card click
    card.addEventListener('click', ()=> openDoc(d.id));
    // Handle delete button (stop bubbling)
    const delBtn = card.querySelector('button[data-id]');
    delBtn.addEventListener('click', async (ev)=>{
      ev.stopPropagation();
      await requestDelete(d.id, d.title);
    });
    grid.appendChild(card);
  }
}

async function saveProgress(id, pos, total){
  await put('progress', {id, pos, total});
  const pct = total ? Math.min(100, Math.round(pos/total*100)) : 0;
  progressNote.textContent = total ? `Tiến độ: ${pct}%` : '';
}

async function openDoc(id){
  currentDoc = await get('docs', id);
  if(!currentDoc) return;
  library.style.display='none';
  reader.style.display='block';
  viewer.innerHTML = '';
  viewer.classList.remove('hidden');
  pdfFrame.classList.add('hidden');
  applyTypography();

  if(currentDoc.type === 'application/pdf'){
    const blob = new Blob([currentDoc.blob], {type:'application/pdf'});
    const url = URL.createObjectURL(blob);
    pdfFrame.src = url;
    viewer.classList.add('hidden');
    pdfFrame.classList.remove('hidden');
    saveProgress(currentDoc.id, 0, 0);
  } else if(currentDoc.type === 'text/html'){
    viewer.innerHTML = currentDoc.text;
    restoreScroll();
  } else if(currentDoc.type?.includes('markdown') || currentDoc.name?.endsWith('.md')){
    viewer.innerHTML = mdToHtml(currentDoc.text);
    restoreScroll();
  } else {
    viewer.innerHTML = '<pre style="white-space:pre-wrap">'+(currentDoc.text||'')+'</pre>';
    restoreScroll();
  }
}

async function restoreScroll(){
  const p = await get('progress', currentDoc.id);
  requestAnimationFrame(()=>{
    if(p && p.pos) window.scrollTo({top:p.pos, behavior:'instant'});
  });
}

function collectContentText(){
  if(!currentDoc) return '';
  if(currentDoc.type==='application/pdf') return '';
  return viewer.innerText || '';
}

// TTS
let utter = null;
function toggleTTS(){
  if(speechSynthesis.speaking){ speechSynthesis.cancel(); btnTts.textContent='TTS'; return; }
  const sel = window.getSelection().toString().trim();
  const text = sel || collectContentText();
  if(!text){ alert('Không có nội dung để đọc.'); return; }
  utter = new SpeechSynthesisUtterance(text);
  const vi = speechSynthesis.getVoices().find(v=>/vi|Vietnam/i.test(v.lang));
  if(vi) utter.voice = vi;
  utter.rate = 1.0; utter.pitch = 1.0;
  speechSynthesis.speak(utter);
  btnTts.textContent='Dừng TTS';
}

// Delete API
async function requestDelete(id, title=''){
  const ok = confirm(`Xóa “${title||'tài liệu'}”? Thao tác này không thể hoàn tác.`);
  if(!ok) return;
  await del('docs', id);
  await del('progress', id);
  if(currentDoc && currentDoc.id === id){
    // back to library
    reader.style.display='none'; library.style.display='block';
    currentDoc = null;
  }
  await renderLibrary(q.value.trim());
  // update empty state
  const docs = await getAll('docs');
  if(!docs.length) empty.classList.remove('hidden'); else empty.classList.add('hidden');
}

// Import
btnImport.addEventListener('click', ()=> fileInput.click());
fileInput.addEventListener('change', async (e)=>{
  const files = Array.from(e.target.files||[]);
  if(!files.length) return;
  await openDB();
  for(const f of files){
    const id = `${Date.now()}_${Math.random().toString(36).slice(2,8)}`;
    const ext = (f.name.split('.').pop()||'').toLowerCase();
    let type = f.type || 'text/plain';
    if(ext==='md'||ext==='markdown') type = 'text/markdown';
    if(ext==='html'||ext==='htm') type = 'text/html';
    if(ext==='pdf') type = 'application/pdf';
    let rec = { id, title: f.name, name: f.name, type, size: f.size, added: Date.now() };
    if(type === 'application/pdf'){
      const buf = await f.arrayBuffer(); rec.blob = new Uint8Array(buf);
    } else {
      const text = await f.text(); rec.text = text;
    }
    await put('docs', rec);
  }
  await renderLibrary(q.value.trim());
  fileInput.value = '';
});

// Search
q.addEventListener('input', ()=> renderLibrary(q.value.trim()));

// Theme & settings
btnTheme.addEventListener('click', toggleTheme);
btnSettings.addEventListener('click', ()=>{
  alert('Tính năng: nhập tệp, đọc offline, tìm kiếm, TTS, font/giãn dòng, E-ink, **xóa tài liệu**.\nSắp tới: tag, xuất highlights, OPDS, EPUB/PDF nâng cao.');
});

// Reader controls
btnBack.addEventListener('click', ()=>{
  reader.style.display='none'; library.style.display='block'; window.scrollTo({top:0, behavior:'instant'});
  renderLibrary(q.value.trim());
});
incFont.addEventListener('click', ()=>changeFont(+2));
decFont.addEventListener('click', ()=>changeFont(-2));
btnLh.addEventListener('click', ()=>{ lineHeightMode = (lineHeightMode==='normal'?'loose':'normal'); localStorage.setItem('lh',lineHeightMode); applyTypography(); });
btnTts.addEventListener('click', toggleTTS);
btnEink.addEventListener('click', toggleEink);
btnDelete.addEventListener('click', async ()=>{
  if(!currentDoc) return;
  await requestDelete(currentDoc.id, currentDoc.title);
});

// Save scroll as progress
let saveTick = null;
window.addEventListener('scroll', ()=>{
  if(!currentDoc || currentDoc.type==='application/pdf') return;
  if(saveTick) cancelAnimationFrame(saveTick);
  saveTick = requestAnimationFrame(()=>{
    saveProgress(currentDoc.id, window.scrollY, document.body.scrollHeight - window.innerHeight);
  });
});

// Init
(async function init(){
  await openDB();
  setTheme(theme);
  applyTypography();
  await renderLibrary('');
  const docs = await getAll('docs');
  if(!docs.length) empty.classList.remove('hidden'); else empty.classList.add('hidden');
})();