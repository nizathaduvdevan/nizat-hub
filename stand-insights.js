/* ============================================================
   stand-insights.js — "הבמות שלי" (ינואר 2027)
   ------------------------------------------------------------
   מה הסניף רואה: אילו מוצרים בבמות 1+2 חלשים או חזקים אצלו, מה אפשר
   לשנות, ואם שינוי שעשה עזר. הסניף לא מחליף מוצר במוצר שמחוץ לרשימה.

   מאיפה הנתונים:
   - standInsights/current            מצב החודש (נכתב ע"י promo_sales_auto.py)
   - standInsights/{חודש}__{סניף}     הנתונים של סניף אחד (נכתב ע"י הסקריפט)
   - standInsights/settings           {open} — האם המסך פתוח לסניפים
   - standChanges                     שינויים שהסניף סימן + סימוני במות רבעון

   עד שלוחצים "פתיחה לסניפים" רק צוות רכש ומנהלי-על רואים את המסך.
   בחודש SALE אין המלצות.
============================================================ */

const SI_OPEN_KEY = 'nizatHubStandsOpen';
const SI_MIN_AFTER_DAYS = 5;      /* ימי מסחר אחרי שינוי, עד שמציגים תוצאה */
const SI_MIN_BEFORE_DAYS = 3;
const SI_PRIOR = 25;              /* משקל הצפי לעומת המכר בפועל, כויל על נתוני נובמבר 2026 */
const SI_FIRST_ITEMS = 3;         /* כמה מוצרים מוצגים לפני "עוד" */
const SI_CACHE_MS = 10 * 60 * 1000;

const SI_KINDS = [
  {id:'move', label:'הזזתי למקום אחר בסניף', done:'הוזז למקום אחר בסניף'},
  {id:'more', label:'הגדלתי את הכמות על הבמה', done:'הוגדלה הכמות על הבמה'},
  {id:'less', label:'הקטנתי את הכמות על הבמה', done:'הוקטנה הכמות על הבמה'},
  {id:'swap', label:'החלפתי עם מוצר אחר מהרשימה', done:'הוחלף עם'}
];

/* במות הרבעון. בתחילת רבעון מוסיפים כאן רשומה חדשה. */
const SI_QUARTERS = {
  '2027-Q1': {
    title:'במות רבעון 1', period:'ינואר עד מרץ',
    must:[['q01','שימורי חומוס ושעועית'],['q02','שמן קוקוס 950 מ"ל'],['q03','רסק תפוחים'],['q04','מלח הימלאיה 1 ק"ג'],
          ['q05','ערמונים'],['q06','בייגלה כוסמין השדה'],['q07','קרם קוקוס קוקומי'],['q08','משקאות דה ברידג\'']],
    extra:[['q09','טונה גרין פין'],['q10','סוכר קנים'],['q11','קמח שקדים'],['q12','שמן זית 750 מ"ל'],
           ['q13','כוסמת ירוקה 1 ק"ג'],['q14','פריכיות כוסמת'],['q15','שקדית 650 גרם']]
  }
};

let siOpen = (function(){ try { return localStorage.getItem(SI_OPEN_KEY) === '1'; } catch(e){ return false; } })();
let si = {
  tab:'main', code:null, pick:null, more:{},
  key:null, loadedAt:0, loading:false, error:null, req:0,
  current:null, month:null, doc:null, changes:[], oldDocs:{}, monthChanges:null,
  form:{kind:null, withCode:'', date:''}, saving:false
};

/* ---------- הרשאות ---------- */
function siIsInternalViewer(){
  const email = typeof currentUserEmail !== 'undefined' ? currentUserEmail : null;
  return !!email && staffDepartments(email).indexOf('purchasing') !== -1;
}
function siIsVisibleToCurrentUser(){ return siOpen || siIsInternalViewer(); }
/* פתיחה/סגירה לסניפים: רק מי שיש לו גישה מלאה, ולא בזמן "צפייה כמשתמש". */
function siCanOpen(){
  return session.role === 'marketing' && staffDepartments(currentUserEmail).length === Object.keys(DEPARTMENTS).length;
}
function siApplyOpen(val){
  const changed = siOpen !== val;
  siOpen = val;
  try { localStorage.setItem(SI_OPEN_KEY, val ? '1' : '0'); } catch(e){}
  if(changed && session.role){
    renderNav();
    if(ui.view === 'standInsights' || (ui.view === 'dashboard' && ui.department === 'purchasing')) renderContent();
  }
}
if(typeof fbAuth !== 'undefined' && fbAuth){
  fbAuth.onAuthStateChanged(function(user){
    if(!user) return;
    db.collection('standInsights').doc('settings').get().then(function(d){
      siApplyOpen(!!(d.exists && d.data().open));
    }).catch(function(err){ console.warn('standInsights/settings:', err); });
  });
}
function siToggleOpen(){
  const next = !siOpen;
  if(!confirm(next ? 'לפתוח את "הבמות שלי" לכל הסניפים?' : 'להסתיר את "הבמות שלי" מהסניפים?')) return;
  db.collection('standInsights').doc('settings').set({
    open: next, updatedBy: currentUserEmail, updatedAt: firebase.firestore.FieldValue.serverTimestamp()
  }).then(function(){ siApplyOpen(next); toast(next ? 'המסך פתוח לסניפים' : 'המסך מוסתר מהסניפים'); })
    .catch(function(err){ toast('לא נשמר: ' + err.message); });
}

/* ---------- עזרים ---------- */
function siSafe(s){ return String(s).replace(/[\/\s]/g, '_'); }   /* זהה ל-_safe_doc_part בסקריפט */
function siToday(){
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth()+1).padStart(2,'0') + '-' + String(d.getDate()).padStart(2,'0');
}
function siDate(iso){ const p = String(iso||'').split('-'); return p.length === 3 ? (+p[2]) + '.' + (+p[1]) : ''; }
function siMonthName(m){
  return ['ינואר','פברואר','מרץ','אפריל','מאי','יוני','יולי','אוגוסט','ספטמבר','אוקטובר','נובמבר','דצמבר'][+String(m).split('-')[1]-1] || '';
}
function siQuarterKey(){
  const t = siToday(), key = t.slice(0,4) + '-Q' + (Math.floor((+t.slice(5,7)-1)/3)+1);
  if(SI_QUARTERS[key]) return key;
  /* לפני תחילת הרבעון מציגים את הבא בתור */
  return Object.keys(SI_QUARTERS).sort().filter(function(k){ return k > key; })[0] || null;
}
function siBranchName(){
  if(session.branchInfo) return session.branchInfo.name;
  const list = (si.current && si.current.branches) || [];
  return si.pick || list[0] || null;
}
/* רק סניף (או "צפייה כמשתמש" על סניף) יכול לסמן */
function siBranchEmail(){ return session.branchInfo ? (session.branchInfo.email || currentUserEmail) : null; }
function siItem(code){ return ((si.doc && si.doc.items) || []).find(function(i){ return i.code === code; }); }

/* ---------- טעינה ---------- */
function siEnsureLoaded(){
  const key = (session.branchInfo ? session.branchInfo.name : 'office:' + (si.pick||'')) + '|' + currentUserEmail;
  if(si.loading && si.key === key) return;
  if(si.key === key && Date.now() - si.loadedAt < SI_CACHE_MS) return;
  if(si.key !== key){ si.doc = null; si.changes = []; si.code = null; si.oldDocs = {}; }
  si.key = key; si.loading = true; si.error = null;
  const req = ++si.req;
  const stale = function(){ return req !== si.req; };
  const col = db.collection('standInsights');
  col.doc('current').get().then(function(d){
    if(stale()) return null;
    si.current = d.exists ? d.data() : null;
    const cur = si.current;
    si.month = cur ? ((cur.state === 'ok' || cur.state === 'collecting') ? cur.month
                     : (siIsInternalViewer() && !session.branchInfo ? cur.lastDataMonth || null : null)) : null;
    const name = siBranchName(), email = siBranchEmail();
    const pickedEmail = email || siEmailOf(name);
    return Promise.all([
      si.month && name ? col.doc(si.month + '__' + siSafe(name)).get() : null,
      pickedEmail ? db.collection('standChanges').where('branchEmail','==',pickedEmail).get() : null,
      !session.branchInfo && si.month ? db.collection('standChanges').where('month','==',si.month).get() : null
    ]);
  }).then(function(r){
    if(!r || stale()) return null;
    si.doc = r[0] && r[0].exists ? r[0].data() : null;
    si.changes = [];
    if(r[1]) r[1].forEach(function(d){ si.changes.push(Object.assign({id:d.id}, d.data())); });
    si.monthChanges = null;
    if(r[2]){
      const who = {}; let n = 0;
      r[2].forEach(function(d){ who[d.data().branchEmail] = 1; n++; });
      si.monthChanges = {n:n, branches:Object.keys(who).length};
    }
    /* שינויים מהחודש הקודם: צריך את הנתונים של אותו חודש */
    const name = siBranchName(), prev = siPrevMonth(siToday().slice(0,7));
    const need = siStandChanges().some(function(c){ return c.month === prev && c.month !== si.month; });
    if(!need || !name) return null;
    return col.doc(prev + '__' + siSafe(name)).get().then(function(d){ if(!stale() && d.exists) si.oldDocs[prev] = d.data(); });
  }).then(function(){
    if(stale()) return;
    si.loading = false; si.loadedAt = Date.now(); siRender();
  }).catch(function(err){
    if(stale()) return;
    console.error('stand-insights:', err);
    si.loading = false; si.loadedAt = Date.now(); si.error = err.message || String(err); siRender();
  });
}
function siEmailOf(name){
  const b = (typeof BRANCH_DIRECTORY !== 'undefined' ? BRANCH_DIRECTORY : []).find(function(x){ return x.name === name; });
  return b ? b.email : null;
}
function siPrevMonth(m){
  const y = +m.slice(0,4), n = +m.slice(5,7);
  return n === 1 ? (y-1) + '-12' : y + '-' + String(n-1).padStart(2,'0');
}
function siReload(){ si.loadedAt = 0; si.key = null; siRender(); }
function siRender(){ if(ui.view === 'standInsights') renderContent(); }

/* ---------- שינויים ותוצאות ---------- */
function siStandChanges(){
  return si.changes.filter(function(c){ return c.kind !== 'quarter'; })
    .sort(function(a,b){ return a.date < b.date ? 1 : a.date > b.date ? -1 : 0; });
}
function siChangesOf(code, month){
  return siStandChanges().filter(function(c){ return c.month === month && (c.code === code || c.withCode === code); });
}
/* באיזו במה המוצר עומד עכשיו, אחרי ההחלפות שהסניף סימן */
function siStandNow(){
  const map = {};
  ((si.doc && si.doc.items) || []).forEach(function(i){ map[i.code] = i.stand; });
  siStandChanges().filter(function(c){ return c.month === si.month && c.kind === 'swap'; }).reverse().forEach(function(c){
    if(!(c.code in map) || !(c.withCode in map)) return;
    const t = map[c.code]; map[c.code] = map[c.withCode]; map[c.withCode] = t;
  });
  return map;
}
/* לפני ואחרי, מול מה שקרה באותם ימים בשאר הסניפים. יום השינוי עצמו לא נספר. */
function siResult(doc, code, change, all){
  const it = ((doc && doc.items) || []).find(function(i){ return i.code === code; });
  if(!it) return null;
  const dates = all.filter(function(c){ return c.id !== change.id; }).map(function(c){ return c.date; });
  const prev = dates.filter(function(d){ return d < change.date; }).sort().pop() || '';
  const next = dates.filter(function(d){ return d > change.date; }).sort()[0] || '9999';
  const r = {before:0, after:0, bDays:0, aDays:0, cBefore:0, cAfter:0, replaced: next !== '9999'};
  doc.days.forEach(function(day, i){
    const t = doc.trading[i] ? 1 : 0;
    if(day < change.date && day > prev){ r.before += it.d[i]; r.cBefore += it.chain[i]; r.bDays += t; }
    if(day > change.date && day < next){ r.after += it.d[i]; r.cAfter += it.chain[i]; r.aDays += t; }
  });
  r.ready = r.aDays >= SI_MIN_AFTER_DAYS;
  if(!r.ready){ r.verdict = null; return r; }
  if(r.bDays < SI_MIN_BEFORE_DAYS || r.cBefore <= 0 || !it.share){ r.verdict = 'few'; return r; }
  const chainRatio = (r.cAfter / r.aDays) / (r.cBefore / r.bDays);
  r.chainPct = Math.round((chainRatio - 1) * 100);
  /* מה היה נמכר בלי השינוי: הקצב של הסניף לפני השינוי, משוקלל עם מה שצפוי
     לסניף בגודל הזה. בלי השקלול, מוצר חלש שמתאושש מעצמו היה נראה כהצלחה:
     בנתוני נובמבר זה קרה בשליש מהמוצרים החלשים גם בלי שינוי מדווח; עם השקלול כ-10%. */
  const exp = (r.before + SI_PRIOR) / (r.cBefore + SI_PRIOR / it.share) * r.cAfter;
  const gap = r.after - exp;
  if(Math.max(exp, r.after) < 8) r.verdict = 'few';
  else if(gap >= .35 * exp && gap >= 3 * Math.sqrt(Math.max(exp, 1))) r.verdict = 'up';
  else if(gap <= -.35 * exp && -gap >= 3 * Math.sqrt(Math.max(exp, 1))) r.verdict = 'down';
  else r.verdict = 'same';
  return r;
}
/* שינוי שעדיין מחכה לתוצאה */
function siPending(code){
  const all = siChangesOf(code, si.month);
  if(!all.length) return null;
  const r = siResult(si.doc, code, all[0], all);
  return r && !r.ready ? {change:all[0], days:r.aDays} : null;
}

/* ---------- טקסטים ---------- */
function siAboveText(it){
  const half = si.doc.branches / 2;
  if(it.status === 'none') return 'לא נמכר החודש. לבדוק אם הוא על הבמה ויש מלאי';
  if(it.status === 'stopped') return 'לא נמכר מאז ' + siDate(it.lastSale) + '. קודם לבדוק מלאי';
  /* סניף גדול יכול להיות חלש גם כשרוב הרשת מכרה פחות ממנו, ולהפך. שם ההשוואה לכל הרשת מטעה */
  if(it.status === 'weak' && it.above < half && it.peers > it.sold) return `מכרתם ${it.sold}. סניפים דומים מכרו ${it.peers}`;
  if(it.status === 'strong' && it.above > 20 && it.peers < it.sold) return `מכרתם ${it.sold}. סניפים דומים מכרו ${it.peers}`;
  if(it.above === 0) return `מכרתם ${it.sold}. אף סניף לא מכר יותר`;
  if(it.above === 1) return `מכרתם ${it.sold}. רק סניף אחד מכר יותר`;
  return `מכרתם ${it.sold}. ${it.status === 'strong' && it.above <= 10 ? 'רק ' : ''}${it.above} סניפים מכרו יותר`;
}
function siKindText(c, code){
  const k = SI_KINDS.find(function(x){ return x.id === c.kind; });
  if(c.kind === 'swap') return 'הוחלף עם ' + (c.code === code ? c.withTitle : c.title);
  return k ? k.done : c.kind;
}
function siIsWeak(i){ return i.status === 'weak' || i.status === 'stopped' || i.status === 'none'; }
function siSuggestion(){
  const stand = siStandNow();
  const free = si.doc.items.filter(function(i){ return !siPending(i.code); });
  const weak = free.filter(function(i){ return i.status === 'weak'; }).sort(function(a,b){ return a.score - b.score; });
  const strong = free.filter(function(i){ return i.status === 'strong'; }).sort(function(a,b){ return b.score - a.score; });
  const w1 = weak.find(function(i){ return stand[i.code] === 1; }), s2 = strong.find(function(i){ return stand[i.code] === 2; });
  if(w1 && s2) return `${w1.title} עומד בבמה 1 ו${s2.title} בבמה 2. נסו להחליף ביניהם.`;
  for(const w of weak){
    const s = strong.find(function(x){ return stand[x.code] === stand[w.code]; });
    if(s) return `${s.title} ו${w.title} עומדים שניהם בבמה ${stand[w.code]}. נסו לתת יותר מקום לראשון ופחות לשני.`;
  }
  return null;
}

/* ---------- מסכים ---------- */
function siInjectStyleOnce(){
  if(document.getElementById('si-style')) return;
  const s = document.createElement('style');
  s.id = 'si-style';
  s.textContent = `
    .si{max-width:640px;font-size:17px;line-height:1.45;color:var(--text-primary);}
    .si h1{margin:0;font-size:24px;font-weight:700;}
    .si h2{margin:24px 0 0;padding-bottom:6px;border-bottom:1px solid var(--muted);font-size:17px;font-weight:700;}
    .si p{margin:0;}
    .si .si-sub{color:var(--text-secondary);}
    .si-tabs{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));border-bottom:1px solid var(--gridline);margin-bottom:18px;}
    .si-tabs button{min-height:46px;padding:0 2px;border:0;border-bottom:3px solid transparent;background:none;color:inherit;font:inherit;font-size:16px;cursor:pointer;}
    .si-tabs button[aria-current]{border-bottom-color:var(--brand-primary);font-weight:700;}
    .si-row{display:flex;align-items:center;justify-content:space-between;gap:12px;width:100%;min-height:48px;padding:11px 0;border:0;border-bottom:1px solid var(--gridline);background:none;color:inherit;font:inherit;text-align:right;}
    button.si-row{cursor:pointer;}
    .si-row b{display:block;font-weight:700;}
    .si-row .si-line{display:block;font-size:16px;color:var(--text-secondary);}
    .si-row svg{flex-shrink:0;color:var(--muted);}
    .si-box{margin-top:22px;padding:12px 14px;border:1px solid var(--brand-primary);border-radius:6px;}
    .si-more{min-height:44px;padding:0;border:0;background:none;color:inherit;font:inherit;font-size:16px;text-decoration:underline;cursor:pointer;}
    .si-table{width:100%;border-collapse:collapse;margin-top:14px;}
    .si-table th,.si-table td{padding:10px 0 10px 8px;border-bottom:1px solid var(--gridline);text-align:right;font-weight:400;}
    .si-table thead th{border-bottom-color:var(--muted);font-weight:700;}
    .si-table td{width:64px;} .si-table td:last-child{width:104px;}
    .si-table tr.si-w th,.si-table tr.si-w td{font-weight:700;}
    .si-opt{display:flex;align-items:center;gap:12px;min-height:48px;border-bottom:1px solid var(--gridline);cursor:pointer;}
    .si-opt input{width:20px;height:20px;margin:0;flex-shrink:0;accent-color:var(--brand-primary);}
    .si-field{display:flex;flex-direction:column;gap:6px;margin-top:14px;font-weight:700;}
    .si-field select,.si-field input,.si-office select{width:100%;min-height:46px;padding:0 10px;border:1px solid var(--muted);border-radius:6px;background:var(--surface-1);color:inherit;font:inherit;font-weight:400;box-sizing:border-box;}
    .si-save{width:100%;min-height:48px;margin-top:18px;border:0;border-radius:6px;background:#375f18;color:#fff;font:inherit;font-weight:700;cursor:pointer;}
    .si-save:disabled{opacity:.45;cursor:default;}
    .si-kv{display:flex;justify-content:space-between;gap:12px;padding:9px 0;border-bottom:1px solid var(--gridline);}
    .si-kv span:last-child{font-weight:700;text-align:left;}
    .si-office{margin-bottom:20px;padding:12px 14px;border:1px solid var(--gridline);border-radius:6px;font-size:15px;}
    .si-office label{display:block;margin-top:8px;}
    .si :focus-visible{outline:2px solid var(--brand-primary);outline-offset:2px;}
  `;
  document.head.appendChild(s);
}
const SI_ARROW = '<svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M9 2L4 7l5 5"/></svg>';

function viewStandInsights(){
  siInjectStyleOnce();
  if(!siIsVisibleToCurrentUser()) return '<div class="si"><h1>הבמות שלי</h1><p>המסך עוד לא נפתח לסניפים.</p></div>';
  siEnsureLoaded();
  const office = session.branchInfo ? '' : siOfficeHtml();
  const it = si.code ? siItem(si.code) : null;
  if(it) return `<div class="si">${office}${siProductHtml(it)}</div>`;
  const tabs = [['main','מה לשנות'],['changes','שינויים'],['all','כל הבמות'],['quarter','הרבעון']];
  const body = {main:siMainHtml, changes:siChangesHtml, all:siAllHtml, quarter:siQuarterHtml}[si.tab]();
  return `<div class="si">${office}
    <nav class="si-tabs" aria-label="הבמות שלי">${tabs.map(function(t){
      return `<button type="button" ${si.tab===t[0]?'aria-current="page"':''} onclick="siGo('${t[0]}')">${t[1]}</button>`; }).join('')}</nav>
    ${body}</div>`;
}
function siGo(tab){ si.tab = tab; si.code = null; renderContent(); window.scrollTo(0,0); }
function siOpenItem(code){ si.code = code; si.form = {kind:null, withCode:'', date:siToday()}; renderContent(); window.scrollTo(0,0); }
function siCloseItem(){ si.code = null; renderContent(); window.scrollTo(0,0); }
function siShowMore(k){ si.more[k] = true; renderContent(); }

function siHead(title, sub){ return `<h1>${title}</h1><p class="si-sub">${sub}</p>`; }
/* אין נתונים להצגה: מחזיר הסבר, או null כשאפשר להציג */
function siBlocked(title){
  if(si.doc) return null;
  const c = si.current, thisMonth = siToday().slice(0,7);
  let msg;
  if(si.loading) msg = 'טוען...';
  else if(si.error) msg = 'הנתונים לא נטענו. <button type="button" class="si-more" onclick="siReload()">לנסות שוב</button>';
  else if(!c) msg = 'עוד אין נתונים.';
  else if(c.month !== thisMonth) msg = `הנתונים של ${siMonthName(thisMonth)} יעלו אחרי קובץ המכר הראשון של החודש.`;
  else if(c.state === 'sale') msg = 'החודש SALE, לכן אין המלצות לבמות.';
  else if(c.state === 'ok' || c.state === 'collecting') msg = 'אין נתוני מכר לסניף הזה.';
  else msg = 'הנתונים של החודש עוד לא מוכנים.';
  return siHead(title, esc(siBranchName() || '')) + `<p style="margin-top:18px">${msg}</p>`;
}

function siMainHtml(){
  const blocked = siBlocked('מה לשנות בבמות');
  if(blocked) return blocked;
  const d = si.doc, head = siHead('מה לשנות בבמות', `${esc(d.branch)}, ${siDate(d.asOf)}`);
  if(d.state === 'collecting'){
    return head + `<p style="margin-top:18px">תחילת חודש, עוד אין מספיק ימים להשוות. ההמלצות יעלו אחרי ${(si.current && si.current.minTradingDays) || 5} ימי מסחר. עד עכשיו עברו ${d.tradingDays}.</p>`;
  }
  const lost = function(i){ return (i.peers||0) - i.sold; };
  const weak = d.items.filter(siIsWeak).sort(function(a,b){ return lost(b) - lost(a); });
  const strong = d.items.filter(function(i){ return i.status === 'strong'; }).sort(function(a,b){ return b.score - a.score; });
  const ok = d.items.filter(function(i){ return i.status === 'ok'; });
  const list = function(key, title, arr){
    if(!arr.length) return '';
    const show = si.more[key] ? arr : arr.slice(0, SI_FIRST_ITEMS), rest = arr.length - show.length;
    return `<h2>${title}</h2>${show.map(siRowHtml).join('')}${rest ? `<button type="button" class="si-more" onclick="siShowMore('${key}')">עוד ${rest}</button>` : ''}`;
  };
  const tip = siSuggestion();
  return head
    + list('weak', 'חלשים אצלכם', weak)
    + list('strong', 'חזקים אצלכם, אפשר לתת להם יותר מקום', strong)
    + (tip ? `<div class="si-box"><b>אפשרות אחת</b><p>${esc(tip)}</p></div>` : '')
    + (!weak.length && !strong.length ? '<p style="margin-top:18px">אין מוצר שבולט לטובה או לרעה. אין צורך לשנות.</p>'
       : ok.length ? `<h2>השאר בסדר</h2><p class="si-sub" style="padding-top:11px;font-size:16px">${ok.map(function(i){ return esc(i.title); }).join(', ')}</p>` : '');
}
function siRowHtml(it){
  const p = siPending(it.code);
  return `<button type="button" class="si-row" onclick="siOpenItem('${esc(it.code)}')"><span><b>${esc(it.title)}</b>
    <span class="si-line">${esc(siAboveText(it))}</span>
    ${p ? `<span class="si-line">שיניתם ב-${siDate(p.change.date)}. ${siWaitText(p.days)}</span>` : ''}</span>${SI_ARROW}</button>`;
}
function siWaitText(days){ return days ? `עברו ${days} מתוך ${SI_MIN_AFTER_DAYS} ימי מסחר` : `תוצאה אחרי ${SI_MIN_AFTER_DAYS} ימי מסחר`; }

function siProductHtml(it){
  const stand = siStandNow()[it.code], f = si.form;
  const others = si.doc.items.filter(function(x){ return x.code !== it.code; });
  const isPlain = /מחיר נקוב/.test(it.template);
  const sub = (isPlain && it.price ? it.price.toFixed(2) + ' ₪, ' : '') + 'במה עדיפות ' + stand;
  const canMark = !!siBranchEmail() && si.current && si.month === si.current.month;
  const p = siPending(it.code);
  const ready = f.kind && f.date && (f.kind !== 'swap' || f.withCode) && !si.saving;
  return `<button type="button" class="si-more" onclick="siCloseItem()">חזרה</button>
    ${siHead(esc(it.title), sub)}
    <p style="margin-top:14px">${esc(siAboveText(it))}.${it.tip && siIsWeak(it) ? `<br>${esc(it.tip.branch)} מכרו ${it.tip.sold}. שווה לשאול אותם איך הוא עומד אצלם.` : ''}
    ${p ? `<br>שיניתם ב-${siDate(p.change.date)}: ${esc(siKindText(p.change, it.code))}. ${siWaitText(p.days)}.` : ''}</p>
    ${canMark ? `
    <fieldset style="margin:22px 0 0;padding:0;border:0"><legend style="padding:0 0 6px;font-weight:700">מה שיניתם?</legend>
      ${SI_KINDS.map(function(k){ return `<label class="si-opt"><input type="radio" name="si-kind" value="${k.id}" ${f.kind===k.id?'checked':''} onchange="siForm('kind','${k.id}')"><span>${k.label}</span></label>`; }).join('')}
    </fieldset>
    ${f.kind === 'swap' ? `<label class="si-field">עם איזה מוצר?<select onchange="siForm('withCode',this.value)"><option value="">בחירה</option>${others.map(function(o){
      return `<option value="${esc(o.code)}" ${f.withCode===o.code?'selected':''}>${esc(o.title)}</option>`; }).join('')}</select></label>` : ''}
    <label class="si-field">מתי?<input type="date" value="${esc(f.date)}" min="${si.month}-01" max="${siToday()}" onchange="siForm('date',this.value)"></label>
    <button type="button" class="si-save" ${ready?'':'disabled'} onclick="siSaveChange()">${si.saving ? 'שומר...' : 'שמירה'}</button>
    <p class="si-sub" style="margin-top:10px">אחרי ${SI_MIN_AFTER_DAYS} ימי מסחר תראו ב"שינויים" אם זה עזר.</p>` : ''}`;
}
function siForm(k, v){ si.form[k] = v; renderContent(); }
function siSaveChange(){
  const it = siItem(si.code), f = si.form, email = siBranchEmail();
  if(!it || !email || !f.kind || si.saving) return;
  if(!f.date || f.date > siToday() || f.date.slice(0,7) !== si.month){ toast('יש לבחור תאריך מהחודש, עד היום'); return; }
  const other = f.kind === 'swap' ? siItem(f.withCode) : null;
  if(f.kind === 'swap' && !other){ toast('יש לבחור עם איזה מוצר החלפתם'); return; }
  const id = siSafe([si.month, email, it.code, f.date].join('__'));
  const rec = {branchEmail:email, branch:siBranchName(), month:si.month, code:it.code, title:it.title,
    kind:f.kind, withCode:other ? other.code : null, withTitle:other ? other.title : null, date:f.date, createdBy:currentUserEmail};
  si.saving = true; renderContent();
  db.collection('standChanges').doc(id).set(Object.assign({updatedAt: firebase.firestore.FieldValue.serverTimestamp()}, rec))
    .then(function(){
      si.changes = si.changes.filter(function(c){ return c.id !== id; }).concat([Object.assign({id:id}, rec)]);
      si.saving = false; toast('נשמר'); siGo('changes');
    }).catch(function(err){ si.saving = false; toast('לא נשמר: ' + err.message); siRender(); });
}
function siDeleteChange(id){
  if(!confirm('למחוק את השינוי הזה?')) return;
  db.collection('standChanges').doc(id).delete().then(function(){
    si.changes = si.changes.filter(function(c){ return c.id !== id; }); siRender();
  }).catch(function(err){ toast('לא נמחק: ' + err.message); });
}

function siChangesHtml(){
  if(si.loading && !si.doc) return siBlocked('שינויים שעשיתם');
  const prev = siPrevMonth(siToday().slice(0,7));
  const list = siStandChanges().filter(function(c){ return c.month === si.month || c.month === prev; });
  const head = siHead('שינויים שעשיתם', 'האם זה עזר?');
  if(!list.length) return head + '<p style="margin-top:18px">עוד לא סימנתם שינוי. נכנסים למוצר ב"מה לשנות" או ב"כל הבמות" ומסמנים מה שיניתם.</p>';
  return head + list.map(function(c){
    const doc = c.month === si.month ? si.doc : si.oldDocs[c.month];
    const codes = c.kind === 'swap' ? [c.code, c.withCode] : [c.code];
    return `<h2>${esc(c.title)}</h2>
      <div class="si-kv"><span>מה שיניתם</span><span>${esc(siKindText(c, c.code))}</span></div>
      <div class="si-kv"><span>מתי</span><span>${siDate(c.date)}</span></div>
      ${codes.map(function(code){ return siResultHtml(doc, code, c, codes.length > 1); }).join('')}
      ${siBranchEmail() ? `<button type="button" class="si-more" onclick="siDeleteChange('${esc(c.id)}')">מחיקה</button>` : ''}`;
  }).join('');
}
function siResultHtml(doc, code, c, named){
  const title = c.code === code ? c.title : c.withTitle;
  const r = siResult(doc, code, c, siChangesOf(code, c.month));
  const pre = named ? `<p style="padding-top:12px;font-weight:700">${esc(title)}</p>` : '';
  if(!r) return pre + '<p class="si-sub" style="padding:9px 0">אין נתונים למוצר הזה.</p>';
  const per = function(n, days){ return days === 1 ? `${n} ביום מסחר אחד` : `${n} ב-${days} ימי מסחר`; };
  let end;
  if(!r.ready){
    end = r.replaced ? `שיניתם שוב לפני שעברו ${SI_MIN_AFTER_DAYS} ימי מסחר, לכן אין תוצאה.`
      : c.month !== si.month || doc.asOf >= siMonthEnd(c.month) ? `החודש נגמר לפני שעברו ${SI_MIN_AFTER_DAYS} ימי מסחר, לכן אין תוצאה.`
      : siWaitText(r.aDays) + '.';
  } else {
    end = {up:'נראה שזה עזר. כדאי להשאיר ככה.', down:'נראה שזה לא עזר. אפשר להחזיר או לנסות משהו אחר.',
           same:'עוד אין הבדל ברור.', few:'אין מספיק נתונים, קשה לדעת.'}[r.verdict];
  }
  const chain = r.chainPct == null ? '' : `<div class="si-kv"><span>שאר הסניפים באותם ימים</span><span>${Math.abs(r.chainPct) < 5 ? 'בלי שינוי' : (r.chainPct > 0 ? 'עלו ' : 'ירדו ') + Math.abs(r.chainPct) + '%'}</span></div>`;
  return `${pre}<div class="si-kv"><span>לפני השינוי</span><span>${per(r.before, r.bDays)}</span></div>
    ${r.ready ? `<div class="si-kv"><span>אחרי השינוי</span><span>${per(r.after, r.aDays)}</span></div>${chain}` : ''}
    <p style="padding:9px 0">${end}</p>`;
}
function siMonthEnd(m){ return m + '-' + String(new Date(+m.slice(0,4), +m.slice(5,7), 0).getDate()).padStart(2,'0'); }

function siAllHtml(){
  const blocked = siBlocked('כמה נמכר מכל במה');
  if(blocked) return blocked;
  const d = si.doc, stand = siStandNow();
  const table = function(n){
    const rows = d.items.filter(function(i){ return stand[i.code] === n; })
      .sort(function(a,b){ return (a.score==null?9:a.score) - (b.score==null?9:b.score); });
    if(!rows.length) return '';
    return `<table class="si-table"><thead><tr><th scope="col">במה עדיפות ${n}</th><th scope="col">אתם</th><th scope="col">סניפים דומים</th></tr></thead><tbody>
      ${rows.map(function(i){ return `<tr class="${siIsWeak(i)?'si-w':''}"><th scope="row"><button type="button" class="si-more" style="min-height:0;text-align:right;font-weight:inherit;font-size:17px" onclick="siOpenItem('${esc(i.code)}')">${esc(i.title)}</button></th><td>${i.sold}</td><td>${i.peers==null?'':i.peers}</td></tr>`; }).join('')}</tbody></table>`;
  };
  return siHead('כמה נמכר מכל במה', `${siDate(d.days[0])} עד ${siDate(d.asOf)}. מהחלש לחזק`) + table(1) + table(2)
    + '<p class="si-sub" style="margin-top:12px;font-size:15px">סניפים דומים: סניפים שמוכרים במבצעים בערך כמוכם.</p>';
}

function siQuarterHtml(){
  const key = siQuarterKey(), q = key && SI_QUARTERS[key];
  if(!q) return siHead('במות הרבעון', '') + '<p style="margin-top:18px">הרשימה של הרבעון עוד לא הוזנה.</p>';
  const email = siBranchEmail(), done = {};
  si.changes.forEach(function(c){ if(c.kind === 'quarter' && c.month === key) done[c.code] = true; });
  const list = function(arr){ return arr.map(function(m){
    return `<label class="si-opt"><input type="checkbox" ${done[m[0]]?'checked':''} ${email && !si.loading?'':'disabled'} onchange="siToggleQuarter('${key}','${m[0]}',this.checked)"><span>${esc(m[1])}</span></label>`; }).join(''); };
  return siHead(q.title, `${q.period}. סמנו מה הוצב`) + `<h2>חובה</h2>${list(q.must)}<h2>אם יש מקום, רק מאלה</h2>${list(q.extra)}`;
}
function siToggleQuarter(key, code, on){
  const email = siBranchEmail();
  if(!email) return;
  const id = siSafe([key, email, code].join('__')), ref = db.collection('standChanges').doc(id);
  const before = si.changes.slice();
  const rec = {branchEmail:email, branch:siBranchName(), month:key, code:code, kind:'quarter', date:siToday(), createdBy:currentUserEmail};
  si.changes = si.changes.filter(function(c){ return c.id !== id; });
  if(on) si.changes.push(Object.assign({id:id}, rec));
  (on ? ref.set(Object.assign({updatedAt: firebase.firestore.FieldValue.serverTimestamp()}, rec)) : ref.delete())
    .catch(function(err){ si.changes = before; toast('לא נשמר: ' + err.message); siRender(); });
}

/* ---------- פס עליון למשרד: בחירת סניף, מצב הנתונים, פתיחה לסניפים ---------- */
function siOfficeHtml(){
  const c = si.current || {}, names = c.branches || [], cur = siBranchName();
  const status = !si.current ? (si.loading ? 'טוען...' : 'הסקריפט היומי עוד לא כתב נתונים.')
    : `${siMonthName(c.month)}, נכון ל-${siDate(c.asOf)}. ` + ({
        ok:`נמצאו ${c.matched} מתוך ${c.stands} מוצרי במה בקובץ המכר.`,
        collecting:`נמצאו ${c.matched} מתוך ${c.stands} מוצרי במה. עברו ${c.tradingDays} ימי מסחר.`,
        mismatch:`רק ${c.matched} מתוך ${c.stands} קודי במה נמצאו בקובץ המכר, לכן לא מוצגות המלצות.`,
        sale:'חודש SALE, אין המלצות.', 'no-booklet':'לא נמצאה חוברת לחודש הזה.'}[c.state] || c.state);
  return `<div class="si-office">
    ${siIsInternalViewer() ? `<p>${esc(status)}</p>
      ${(c.unmatchedCodes||[]).length ? `<p>קודים שלא נמצאו: ${esc(c.unmatchedCodes.join(', '))}</p>` : ''}
      ${si.month && si.month !== c.month ? `<p>מוצגים נתוני ${siMonthName(si.month)}.</p>` : ''}
      ${si.monthChanges ? `<p>שינויים שסומנו: ${si.monthChanges.n}, ב-${si.monthChanges.branches} סניפים.</p>` : ''}
      ${siCanOpen() ? `<p>${siOpen ? 'פתוח לסניפים.' : 'מוסתר מהסניפים.'} <button type="button" class="si-more" style="font-size:15px" onclick="siToggleOpen()">${siOpen ? 'הסתרה' : 'פתיחה לסניפים'}</button></p>` : ''}` : ''}
    ${names.length ? `<label>סניף<select onchange="siPick(this.value)">${names.map(function(n){ return `<option ${n===cur?'selected':''}>${esc(n)}</option>`; }).join('')}</select></label>` : ''}
  </div>`;
}
function siPick(name){ si.pick = name; si.more = {}; si.code = null; renderContent(); }
