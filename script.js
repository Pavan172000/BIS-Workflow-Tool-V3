/* v2.8.2 – Stable Export (XLSX if available → XLS (offline) → CSV), bug fixes, modal wiring */
window.__BIS_VER__ = '2.8.2';

(function () {
  if (!Array.from) {
    Array.from = function (a, f, t) {
      var r = [].slice.call(a);
      return f ? r.map(f, t) : r;
    };
  }
})();

const STORAGE_KEY = 'bisWorkflowData';
const EDIT_ID_KEY = 'bisWorkflowEditId';
const SEQ_KEY = 'bisWorkflowSeq';

const RESEARCHERS = [
  'All','New','Aishwarya','Aditya','Arun','Bijesh','Charan','Deepak','David','Hatim',
  'Jayasurya','Megha','Mellissa','Pavan','Pratik','Priya','Subheesha','Sanjana','Shaneza',
  'Udit','Vikas','Vaishnavi','Vivek'
];
const RESEARCHERS_NO_ALL = RESEARCHERS.filter(n => n !== 'All');

const DATABASE_SOURCES = [
  'Beauhurst','Bloomberg','Broker','S&P',"Moody's",'Fitch','MSCI','Capital IQ','Orbis','FactSet',
  'Factiva','Dealogic DCM','Dealogic Loans','Dealogic M&A','Dealogic MTN','Dealogic Strategy',
  'Internet','IBISworld'
];

function loadData() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr : [];
  } catch (e) {
    localStorage.removeItem(STORAGE_KEY);
    return [];
  }
}
function saveData(arr) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(arr || []));
}
function normStatus(v) { return String(v || '').trim().toLowerCase(); }
function isCompleted(x) { return normStatus(x.status) === 'completed'; }

function normalizeStatusesInStorage() {
  const data = loadData();
  let changed = false;
  for (let i = 0; i < data.length; i++) {
    const s = normStatus(data[i].status);
    const desired =
      s === 'completed' ? 'Completed' :
      s === 'in progress' ? 'In progress' :
      s === 'yet to assign' ? 'Yet to Assign' :
      s === 'on hold' ? 'On Hold' :
      (data[i].status || '');
    if (data[i].status !== desired) { data[i].status = desired; changed = true; }
  }
  if (changed) saveData(data);
}

function parseSeqFromId(id, prefix) {
  if (typeof id !== 'string' || !id.startsWith(prefix)) return null;
  const tail = id.slice(prefix.length);
  return /^\d{4}$/.test(tail) ? parseInt(tail, 10) : null;
}
function nextSequence(yyMM) {
  let m = {};
  try { m = JSON.parse(localStorage.getItem(SEQ_KEY) || '{}'); } catch (e) { m = {}; }
  let stored = m[yyMM] || 0, max = 0;
  loadData().forEach(it => {
    const s = parseSeqFromId(it.id || '', 'B' + yyMM);
    if (s && s > max) max = s;
  });
  const nxt = Math.max(stored, max) + 1;
  m[yyMM] = nxt;
  localStorage.setItem(SEQ_KEY, JSON.stringify(m));
  return nxt;
}
function generateUniqueId() {
  const d = new Date(), yy = ('' + d.getFullYear()).slice(-2), mm = ('' + (d.getMonth() + 1)).padStart(2, '0');
  const yyMM = yy + mm;
  const n = nextSequence(yyMM);
  return 'B' + yyMM + ('' + n).padStart(4, '0');
}

const REQUEST_TYPES = {
  "1":["Biography","Broker Research","Company Information","Datasets","Economic Information","News Run + Article Search","Ratings","ESG Information","IBIS Report + Other Direct Report"],
  "2":["Briefing Memo","Company Screening","Corporate Docs","Datasets","Economic Information","ESG information","InfoPack","News Run + Article Search","TravelBook"],
  "3":["Industry Research","News Run (Industry)","Deals/Issues","Datasets","Company Profiles","ESG Information","Projects"],
  "Alerts":["Alerts","Newsletters","Real Time"],
  "NRA":["Meeting","Intranet Mngt","Evaluation","Training / Education","Workflow Mngt"]
};

function updateRequestType() {
  const cx = document.getElementById('complexity');
  const rt = document.getElementById('requestType');
  if (!cx || !rt) return;
  if (!cx.value) cx.value = '1';
  const opts = REQUEST_TYPES[cx.value] || [];
  rt.innerHTML = '';
  opts.forEach(o => {
    const op = document.createElement('option');
    op.value = o; op.textContent = o;
    rt.appendChild(op);
  });
  if (rt.dataset.prefillValue) {
    const v = rt.dataset.prefillValue;
    const match = Array.prototype.some.call(rt.options, x => x.value === v);
    if (match) rt.value = v;
    delete rt.dataset.prefillValue;
  }
  applyWorkflowNameFreeze();
}

function applyWorkflowNameFreeze() {
  const cx  = document.getElementById('complexity');
  const wf  = document.getElementById('workflowName');
  const rdt = document.getElementById('receivedDateTime');
  const ddl = document.getElementById('deadline');
  if (!cx) return;
  const isNRA = (cx.value === 'NRA');
  function setFrozen(el, freeze) {
    if (!el) return;
    if (freeze) {
      el.readOnly = true;
      el.classList.add('readonly');
      el.removeAttribute('required');
      if (el.tagName === 'INPUT' && el.type === 'text' && !el.placeholder) { el.placeholder = 'Not required for NRA'; }
    } else {
      el.readOnly = false;
      el.classList.remove('readonly');
      if (['workflowName','receivedDateTime','deadline'].includes(el.id)) el.setAttribute('required','');
      if (el.placeholder === 'Not required for NRA') el.placeholder = '';
    }
  }
  setFrozen(wf,  isNRA);
  setFrozen(rdt, isNRA);
  setFrozen(ddl, isNRA);
}

const BASE_COLUMNS = ['id','workflowName','clientEmail','receivedDateTime','researcher','status'];
const OPTIONAL_COLUMNS = ['requestDetails','deadline','complexity','requestType','foa','noOfCompanies','timeStarted','timeEnded','timeSpent'];
const DB_COLUMNS = Array.from({length:10}, (_,i)=>'database'+(i+1));
const PAGES_COLUMNS = Array.from({length:10}, (_,i)=>'pages'+(i+1));

function computeVisibleColumns(items) {
  const v = BASE_COLUMNS.slice();
  OPTIONAL_COLUMNS.forEach(k => {
    if (items.some(x => ((x[k] || '') !== ''))) v.push(k);
  });
  for (let i=1;i<=10;i++){
    const hasDB = items.some(x => ((x['database'+i] || '') !== ''));
    const hasPG = items.some(x => ((x['pages'+i]    || '') !== ''));
    if (hasDB) v.push('database'+i);
    if (hasPG) v.push('pages'+i);
  }
  return v;
}
function titleFor(key) {
  const m = {
    id:'Request ID', workflowName:'Workflow Name', clientEmail:'Client Email',
    receivedDateTime:'Received Date/Time', researcher:'Researcher', status:'Status',
    requestDetails:'Request Details', deadline:'Deadline', complexity:'Complexity',
    requestType:'Request Type', foa:'FOA', noOfCompanies:'No. of Companies',
    timeStarted:'Time Started', timeEnded:'Time Ended', timeSpent:'Time Spent'
  };
  if (m[key]) return m[key];
  if (key.indexOf('database')===0) return key.replace('database','Database ');
  if (key.indexOf('pages')===0)    return key.replace('pages','Pages ');
  return key;
}

function makeTruncatedCell(text, lines) {
  const el = document.createElement('div');
  el.className = lines>1 ? 'truncate-3' : 'truncate-1';
  el.title = (text || '');
  el.textContent = (text || '');
  return el;
}

function openModal(title, content) {
  const m = document.getElementById('modal'),
        b = document.getElementById('modalBody'),
        t = document.getElementById('modalTitle');
  if (!m || !b || !t) return;
  t.textContent = title || 'Full Content';
  b.textContent = content || '';
  m.style.display = 'block';
  m.setAttribute('aria-hidden','false');
}
function closeModal() {
  const m = document.getElementById('modal');
  if (m) { m.style.display='none'; m.setAttribute('aria-hidden','true'); }
}

function renderTable(sel, items, opts) {
  opts = opts || {};
  const actions = opts.actions || [];
  const table = document.querySelector(sel.table),
        thead = document.querySelector(sel.thead),
        tbody = document.querySelector(sel.tbody);
  if (!table || !thead || !tbody) return;

  items = Array.isArray(items) ? items : [];
  const cols = computeVisibleColumns(items);

  // header
  thead.innerHTML = '';
  const trh = document.createElement('tr');
  cols.forEach(c=>{
    const th = document.createElement('th');
    th.textContent = titleFor(c);
    if (c==='id' || c==='status') th.className='nowrap';
    trh.appendChild(th);
  });
  if (actions.length){
    actions.forEach(a=>{
      const th=document.createElement('th');
      th.className='nowrap actions-col';
      th.textContent = a.header || 'Action';
      trh.appendChild(th);
    });
  }
  thead.appendChild(trh);

  // body
  tbody.innerHTML = '';
  if (items.length===0){
    const td=document.createElement('td');
    td.colSpan = cols.length + (actions.length || 0);
    td.textContent='No records to display';
    td.style.color='#666';
    const tr=document.createElement('tr');
    tr.appendChild(td);
    tbody.appendChild(tr);
    return cols;
  }

  items.forEach(item=>{
    const tr = document.createElement('tr');
    cols.forEach(c=>{
      const td = document.createElement('td');
      td.dataset.col = c;
      if (c==='id' || c==='status') td.classList.add('nowrap');

      if (c==='status' && opts.statusAsDropdown){
        const sel = document.createElement('select');
        ['In progress','Completed','Yet to Assign','On Hold'].forEach(v=>{
          const op=document.createElement('option'); op.value=v; op.textContent=v; sel.appendChild(op);
        });
        sel.value = item.status || 'In progress';
        sel.addEventListener('change', ()=> onStatusChange(item.id, sel.value, opts.onStatusChanged));
        td.appendChild(sel);
      } else if (c==='status' && !opts.statusAsDropdown){
        const s = normStatus(item[c]);
        const badge = document.createElement('span');
        badge.className = 'status-badge ' + (
          s==='in progress' ? 'status-in-progress' :
          s==='completed'   ? 'status-completed'   :
          s==='yet to assign'? 'status-yet-to-assign': 'status-on-hold'
        );
        badge.textContent = item[c] || '';
        td.appendChild(badge);
      } else if (c==='requestDetails'){
        td.appendChild(makeTruncatedCell(item[c],3));
        const view=document.createElement('button');
        view.type='button'; view.className='linklike table-btn'; view.textContent='View';
        view.addEventListener('click', ()=> openModal('Request Details', item[c] || ''));
        td.appendChild(view);
      } else if (['clientEmail','workflowName','requestType'].indexOf(c)>=0){
        td.appendChild(makeTruncatedCell(item[c],1));
      } else {
        td.textContent = item[c] || '';
        td.title = item[c] || '';
      }
      tr.appendChild(td);
    });

    if (actions.length){
      actions.forEach(a=>{
        const td = document.createElement('td');
        td.className='nowrap actions-cell';
        const btn=document.createElement('button');
        btn.type='button';
        btn.className = a.className ? ('table-btn ' + a.className) : 'table-btn';
        const labelText = a.title || a.label || 'Action';
        btn.setAttribute('aria-label', labelText);
        btn.title = labelText;

        if (!a.className || a.className.indexOf('btn-icon')===-1){
          btn.textContent = a.label || 'Action';
        }

        btn.addEventListener('click', ()=> a.handler(item.id));
        td.appendChild(btn);
        tr.appendChild(td);
      });
    }

    tbody.appendChild(tr);
  });

  return cols;
}

function onStatusChange(id, newStatus, rerenderCb) {
  const all = loadData();
  const idx = all.findIndex(x => x.id===id);
  if (idx<0) return;
  all[idx].status = newStatus;
  if (normStatus(newStatus)==='completed' && !all[idx].timeSpent && all[idx].timeStarted && all[idx].timeEnded){
    all[idx].timeSpent = computeTimeSpent(all[idx].timeStarted, all[idx].timeEnded);
  }
  saveData(all);
  if (typeof rerenderCb==='function') rerenderCb();
}

function loadDashboard() {
  const data = loadData().filter(x => !isCompleted(x));
  renderTable(
    { table:'#dashboardTable', thead:'#dashboardTable thead', tbody:'#dashboardBody' },
    data,
    {
      statusAsDropdown:true,
      onStatusChanged:()=>{ filterDashboard(); },
      actions:[{ header:'Action', label:'Edit', title:'Edit', className:'btn-icon btn-edit', handler:editItem }]
    }
  );
}
function filterDashboard() {
  const sEl = document.getElementById('statusFilter'),
        rEl = document.getElementById('researcherFilter');
  const s = sEl ? sEl.value : 'All';
  const r = rEl ? rEl.value : 'All';

  let data = loadData().filter(x => !isCompleted(x));
  data = data.filter(it => {
    const sOk = (s==='All' || it.status===s);
    const rOk = (r==='All' || it.researcher===r);
    return sOk && rOk;
  });

  renderTable(
    { table:'#dashboardTable', thead:'#dashboardTable thead', tbody:'#dashboardBody' },
    data,
    {
      statusAsDropdown:true,
      onStatusChanged:()=>{ filterDashboard(); },
      actions:[{ header:'Action', label:'Edit', title:'Edit', className:'btn-icon btn-edit', handler:editItem }]
    }
  );
}

function editItem(id) {
  localStorage.setItem(EDIT_ID_KEY, id);
  location.href = 'workflow_form.html';
}

function loadCompleted() {
  const data = loadData().filter(isCompleted);
  renderTable(
    { table:'#completedTable', thead:'#completedTable thead', tbody:'#completedBody' },
    data,
    { actions:[{ header:'Action', label:'Delete', title:'Delete', className:'btn-icon btn-delete', handler:deleteItem }] }
  );
}
function filterCompleted() {
  const { items } = getCompletedFilteredData();
  renderTable(
    { table:'#completedTable', thead:'#completedTable thead', tbody:'#completedBody' },
    items,
    { actions:[{ header:'Action', label:'Delete', title:'Delete', className:'btn-icon btn-delete', handler:deleteItem }] }
  );
}

/* -------- Stable Export: data-driven (not DOM-driven) -------- */

function getCompletedFilteredData() {
  const cEl = document.getElementById('complexityFilter');
  const rEl = document.getElementById('completedResearcherFilter');
  const startEl = document.getElementById('dateRangeStart');
  const endEl   = document.getElementById('dateRangeEnd');

  const c = cEl ? cEl.value : 'All';
  const r = rEl ? rEl.value : 'All';

  const startRaw = startEl ? startEl.value : '';
  const endRaw   = endEl ? endEl.value : '';

  const start = startRaw ? new Date(startRaw) : null;
  const end   = endRaw   ? new Date(endRaw)   : null;
  if (end) end.setHours(23,59,59,999);

  let data = loadData().filter(isCompleted);
  data = data.filter(it => {
    const cmpOk = (c==='All' || it.complexity===c);
    const rOk   = (r==='All' || it.researcher===r);
    const dt    = it.receivedDateTime ? new Date(it.receivedDateTime) : null;
    const sOk   = (!start || (dt && dt >= start));
    const eOk   = (!end   || (dt && dt <= end));
    return cmpOk && rOk && sOk && eOk;
  });

  const cols = computeVisibleColumns(data);
  return { items: data, cols };
}

function escHtml(s){ return String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }
function toCsvCell(s){ let t=String(s==null?'':s).replace(/\r?\n|\r/g,' ').trim().replace(/"/g,'""'); return `"${t}"`; }

function downloadBlob(data, mime, filename) {
  const blob = new Blob([data], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function loadScript(src) {
  return new Promise((resolve, reject) => {
    if ([...document.scripts].some(s => s.src && s.src.indexOf(src) !== -1)) return resolve();
    const s = document.createElement('script');
    s.src = src; s.async = true; s.onload = () => resolve(); s.onerror = () => reject(new Error('Failed: ' + src));
    document.head.appendChild(s);
  });
}
async function ensureXlsx() {
  if (typeof XLSX !== 'undefined' && XLSX?.utils?.aoa_to_sheet) return true;
  const cdns = [
    'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js',
    'https://unpkg.com/xlsx@0.18.5/dist/xlsx.full.min.js'
    // Optionally add './xlsx.full.min.js' for fully offline
  ];
  for (const u of cdns) {
    try { await loadScript(u); if (typeof XLSX !== 'undefined') return true; } catch(e){ /* try next */ }
  }
  return false;
}

async function exportCompleted() {
  const { items, cols } = getCompletedFilteredData();
  if (!items.length) { alert('No rows to export.'); return; }

  const headers = cols.map(c => titleFor(c));
  const rows = items.map(it => cols.map(c => it[c] ?? ''));

  // 1) Try XLSX (if reachable)
  const hasXlsx = await ensureXlsx();
  if (hasXlsx && typeof XLSX !== 'undefined' && XLSX.utils?.aoa_to_sheet) {
    try {
      const aoa = [headers, ...rows];
      const wb = XLSX.utils.book_new();
      const ws = XLSX.utils.aoa_to_sheet(aoa);
      XLSX.utils.book_append_sheet(wb, ws, 'Completed');

      // Optional: basic column widths
      ws['!cols'] = headers.map(h => ({ wch: Math.min(Math.max(10, h.length + 2), 40) }));

      const now = new Date();
      const y = now.getFullYear(), m = String(now.getMonth()+1).padStart(2,'0'), d = String(now.getDate()).padStart(2,'0');
      XLSX.writeFile(wb, `BIS_Completed_${y}${m}${d}.xlsx`);
      return;
    } catch(e){
      console.warn('XLSX export failed, switching to XLS/CSV fallback', e);
    }
  }

  // 2) XLS (Excel-compatible) via HTML table (works offline, opens in Excel)
  try {
    let html = '<!DOCTYPE html><html><head><meta charset="utf-8"><title>Completed Export</title></head><body>';
    html += '<table border="1" cellspacing="0" cellpadding="2"><thead><tr>';
    headers.forEach(h => { html += `<th>${escHtml(h)}</th>`; });
    html += '</tr></thead><tbody>';
    rows.forEach(r => {
      html += '<tr>' + r.map(v => `<td>${escHtml(v)}</td>`).join('') + '</tr>';
    });
    html += '</tbody></table></body></html>';

    const now = new Date();
    const y = now.getFullYear(), m = String(now.getMonth()+1).padStart(2,'0'), d = String(now.getDate()).padStart(2,'0');
    downloadBlob(html, 'application/vnd.ms-excel;charset=utf-8', `BIS_Completed_${y}${m}${d}.xls`);
    return;
  } catch(e){
    console.warn('XLS fallback failed, switching to CSV', e);
  }

  // 3) CSV fallback
  const csv = [headers.map(toCsvCell).join(',')]
    .concat(rows.map(r => r.map(toCsvCell).join(',')))
    .join('\r\n');
  const now = new Date();
  const y = now.getFullYear(), m = String(now.getMonth()+1).padStart(2,'0'), d = String(now.getDate()).padStart(2,'0');
  downloadBlob(csv, 'text/csv;charset=utf-8;', `BIS_Completed_${y}${m}${d}.csv`);
}

/* -------- Delete with password -------- */
function deleteItem(id){ showPasswordModal(id); }
function deleteConfirmedItem(id) {
  if (!confirm('Are you sure you want to delete this item?')) return;
  const all = loadData().filter(x => x.id !== id);
  saveData(all);
  filterCompleted();
}
function showPasswordModal(id) {
  const modal = document.getElementById('passwordModal');
  const confirmBtn = document.getElementById('confirmDelete');
  const passwordInput = document.getElementById('deletePassword');
  if (!modal || !confirmBtn || !passwordInput) { alert('Password modal elements missing!'); return; }
  modal.style.display = 'block';
  modal.setAttribute('aria-hidden','false');
  passwordInput.value = '';
  passwordInput.focus();

  confirmBtn.onclick = null;
  confirmBtn.onclick = function () {
    const password = passwordInput.value;
    if (password === 'admin123') {
      deleteConfirmedItem(id);
      closeModalPassword();
    } else {
      alert('Incorrect password');
      passwordInput.focus();
    }
  };
}
function closeModalPassword() {
  const modal = document.getElementById('passwordModal');
  if (modal) { modal.style.display='none'; modal.setAttribute('aria-hidden','true'); }
}

/* -------- Time helpers -------- */
function computeTimeSpent(a, b) {
  const s = new Date(a), e = new Date(b);
  if (isNaN(s) || isNaN(e) || e < s) return '';
  const m = Math.round((e - s)/60000);
  if (m < 60) return m + ' min';
  const h = Math.floor(m/60), mm = m % 60;
  return mm ? (h + 'h ' + mm + 'm') : (h + 'h');
}
function calculateAndSetTimeSpent() {
  const ts = document.getElementById('timeStarted'),
        te = document.getElementById('timeEnded'),
        sp = document.getElementById('timeSpent');
  if (!ts || !te || !sp) return;
  const calc = computeTimeSpent(ts.value, te.value);
  if (calc) sp.value = calc;
}

/* -------- DB rows -------- */
function ensureDbRows(count) { count = count || 1; for (let i=0;i<count;i++) addDbRow({}); }
function addDbRow(prefill) {
  prefill = prefill || {};
  const c = document.getElementById('dbRows');
  if (!c) return;
  const idx = c.querySelectorAll('.db-row').length + 1;
  if (idx > 10) return;

  const row = document.createElement('div');
  row.className = 'db-row';
  row.dataset.index = String(idx);

  const db = document.createElement('select');
  db.name = 'database'+idx; db.id = 'database'+idx;
  const first = document.createElement('option');
  first.value = ''; first.textContent = '-- Select database --';
  db.appendChild(first);
  DATABASE_SOURCES.forEach(src=>{
    const op=document.createElement('option'); op.value=src; op.textContent=src; db.appendChild(op);
  });
  if (prefill['database'+idx]) db.value = prefill['database'+idx];

  const pg = document.createElement('input');
  pg.type='number'; pg.name='pages'+idx; pg.id='pages'+idx; pg.placeholder='Pages'; pg.min='0';
  if (prefill['pages'+idx] !== undefined) pg.value = prefill['pages'+idx];

  const rm = document.createElement('button');
  rm.type='button'; rm.className='remove table-btn'; rm.textContent='Remove';
  rm.addEventListener('click', ()=>{ row.remove(); });

  row.appendChild(db); row.appendChild(pg); row.appendChild(rm);
  c.appendChild(row);
}

/* -------- Form helpers -------- */
function getFormData(form) {
  const fd = new FormData(form);
  const data = {};
  fd.forEach((v,k)=>{ data[k]=v; });
  if (data.noOfCompanies) data.noOfCompanies = String(data.noOfCompanies);
  if (data.timeStarted && data.timeEnded) {
    const calc = computeTimeSpent(data.timeStarted, data.timeEnded);
    if (calc) data.timeSpent = calc;
  }
  for (let i=1;i<=10;i++){
    data['database'+i] = data['database'+i] || '';
    data['pages'   +i] = data['pages'   +i] || '';
  }
  return data;
}
function populateForm(form, item) {
  const keys = [
    'id','workflowName','clientEmail','receivedDateTime','researcher','requestDetails','deadline',
    'status','foa','noOfCompanies','complexity','requestType','timeStarted','timeEnded','timeSpent'
  ].concat(DB_COLUMNS, PAGES_COLUMNS);

  keys.forEach(k=>{
    const el = document.getElementById(k);
    if (!el) return;
    if (k==='requestType') {
      el.dataset.prefillValue = item[k] || '';
    } else {
      el.value = item[k] || '';
    }
  });

  const present = Array.from({length:10}, (_,i)=>i+1)
    .filter(i => (item['database'+i] || item['pages'+i]))
    .length;

  const need = Math.max(1, present);
  ensureDbRows(need);

  for (let i=1;i<=need;i++){
    const db = document.getElementById('database'+i);
    const pg = document.getElementById('pages'+i);
    if (db) db.value = item['database'+i] || '';
    if (pg) pg.value = item['pages'+i] || '';
  }

  const cx = document.getElementById('complexity');
  if (cx && !cx.value) cx.value = '1';
  updateRequestType();
  applyWorkflowNameFreeze();
}
function handleSubmit(e) {
  e.preventDefault();
  const form = e.target;
  const incoming = getFormData(form);
  const all = loadData();
  const editId = localStorage.getItem(EDIT_ID_KEY);

  incoming.id = (incoming.id && incoming.id.trim()) ? incoming.id : (editId || generateUniqueId());

  const idx = all.findIndex(x => x.id===incoming.id);
  if (idx >= 0) all[idx] = Object.assign({}, all[idx], incoming);
  else all.push(incoming);

  saveData(all);
  localStorage.removeItem(EDIT_ID_KEY);
  alert('Saved successfully.');
  location.href = 'status_dashboard.html';
}

/* -------- Init -------- */
function buildOptions(select, items, opts) {
  if (!select) return;
  opts = opts || {};
  select.innerHTML = '';
  if (opts.placeholder) {
    const ph = document.createElement('option'); ph.value=''; ph.textContent=opts.placeholder; select.appendChild(ph);
  }
  items.forEach(v=>{
    const op=document.createElement('option'); op.value=v; op.textContent=v; select.appendChild(op);
  });
  if (typeof opts.defaultValue !== 'undefined') select.value = opts.defaultValue;
}

document.addEventListener('DOMContentLoaded', function () {
  try {
    normalizeStatusesInStorage();

    const page = document.body.getAttribute('data-page')
      || (location.pathname.split('/').pop().replace('.html',''))
      || 'status_dashboard';

    // Global modal close handlers + ESC
    document.addEventListener('click', (e)=>{
      const t = e.target;
      if (t && t.matches('[data-action="close-modal"]')) closeModal();
      if (t && t.matches('[data-action="close-password-modal"]')) closeModalPassword();
    });
    document.addEventListener('keydown', (e)=>{
      if (e.key === 'Escape') { closeModal(); closeModalPassword(); }
    });

    if (page === 'status_dashboard') {
      buildOptions(document.getElementById('researcherFilter'), RESEARCHERS, { defaultValue:'All' });
      loadDashboard();
      const s = document.getElementById('statusFilter');     if (s) s.addEventListener('change', filterDashboard);
      const r = document.getElementById('researcherFilter'); if (r) r.addEventListener('change', filterDashboard);
    }

    if (page === 'workflow_form') {
      const form = document.getElementById('workflowForm'); if (form) form.addEventListener('submit', handleSubmit);
      buildOptions(document.getElementById('researcher'), RESEARCHERS_NO_ALL, { defaultValue:'New' });
      buildOptions(document.getElementById('foa'), ['Yes','No'], { placeholder:'-- Select FOA --' });

      const cx = document.getElementById('complexity');
      if (cx) cx.addEventListener('change', function(){ updateRequestType(); applyWorkflowNameFreeze(); });

      ensureDbRows(1);

      const ts = document.getElementById('timeStarted'), te = document.getElementById('timeEnded');
      if (ts) ts.addEventListener('change', calculateAndSetTimeSpent);
      if (te) te.addEventListener('change', calculateAndSetTimeSpent);

      const editId = localStorage.getItem(EDIT_ID_KEY);
      if (editId) {
        const item = loadData().find(x => x.id===editId);
        if (item) {
          const idEl = document.getElementById('id'); if (idEl) idEl.value = editId;
          populateForm(form, item);
        } else {
          if (cx && !cx.value) cx.value = '1';
          updateRequestType(); applyWorkflowNameFreeze();
        }
      } else {
        if (cx && !cx.value) cx.value = '1';
        updateRequestType(); applyWorkflowNameFreeze();
      }

      const addBtn = document.getElementById('addDbRow');
      if (addBtn) addBtn.addEventListener('click', function(){ addDbRow({}); });
    }

    if (page === 'completed') {
      buildOptions(document.getElementById('completedResearcherFilter'), RESEARCHERS, { defaultValue:'All' });
      loadCompleted();
      ['complexityFilter','completedResearcherFilter','dateRangeStart','dateRangeEnd'].forEach(id=>{
        const el = document.getElementById(id); if (el) el.addEventListener('change', filterCompleted);
      });
      const btn = document.getElementById('btnExport');
      if (btn) btn.addEventListener('click', function(e){ e.preventDefault(); exportCompleted(); });
    }

    window.__BIS_READY__ = true;
  } catch (err) {
    console.error('Init error:', err);
    alert('Initialization error. Ensure all files are in the same folder and reload.');
  }
});
