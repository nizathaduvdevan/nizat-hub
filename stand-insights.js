/* ============================================================
   stand-insights.js — "המבצעים שלי" (ינואר 2027; התחיל כ"המבצעים שלי")
   ------------------------------------------------------------
   מה הסניף רואה: כל המבצעים שבחוברת לפי חלוקת התצוגה, מה לטפל בו, למה (לפי המכר היומי),
   מה לעשות, ואם שינוי שעשה עזר. הסניף לא מחליף מוצר במוצר שמחוץ לרשימה.

   מאיפה הנתונים:
   - standInsights/current            מצב החודש (נכתב ע"י promo_sales_auto.py)
   - standInsights/{חודש}__{סניף}     הנתונים של סניף אחד (נכתב ע"י הסקריפט)
   - standInsights/{חודש}__all      כמה מכר כל סניף מכל מוצר במה (מי מכר יותר)
   - standInsights/settings           {open} — האם המסך פתוח לסניפים
   - promoBookletArchive/{חודש}      במות החודש הבא, לפני שיש מכר
   - standInsights/{חודש}__items    הברקודים של כל מבצע, לתמונות מהאתר
   - standInsights/{חודש}__worked   שינויים של סניפים שהעלו את המכר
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
  {id:'more', label:'מילאתי או הגדלתי את הכמות', done:'מולאה או הוגדלה הכמות'},
  {id:'less', label:'הקטנתי את הכמות', done:'הוקטנה הכמות'},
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
  tab:'main', sec:null, code:null, pick:null, more:{},
  key:null, loadedAt:0, loading:false, error:null, req:0,
  current:null, month:null, doc:null, all:null, changes:[], oldDocs:{}, monthChanges:null,
  photos:{}, photosFor:null, plan:null, hist:null, worked:[], example:false,
  form:{kind:null, withCode:'', date:''}, saving:false
};

/* ---------- חלוקות התצוגה ----------
   display=true: תצוגה שהסניף מעמיד בעצמו, ולכן אפשר להזיז, להגדיל ולהחליף.
   במדף רגיל ובמרקחת המוצר עומד במקומו הקבוע: מתריעים רק כשהוא מפסיק להימכר. */
const SI_SECTIONS = ['במה עדיפות 1','במה עדיפות 2','שולחן טו בשבט','מבצעים','מבצעים בולט','מערום קרטונים','מקרר בולט','מקפיא בולט','קופות','מרקחת בולט','מרקחת','מדף רגיל'];
function siSec(it){ return it.section || (it.stand ? 'במה עדיפות ' + it.stand : 'אחר'); }
function siIsDisplay(sec){ return /במה|מבצעים|בולט|מערום|קופ|שולחן/.test(sec); }
function siSecName(sec){ return sec === 'שולחן טו בשבט' ? 'שולחן ט"ו בשבט' : sec.replace('במה עדיפות', 'במה'); }
function siSecList(secs){
  const rank = function(x){ const i = SI_SECTIONS.indexOf(x); return i === -1 ? 50 : i; };
  return secs.filter(function(x, i, a){ return a.indexOf(x) === i; }).sort(function(a,b){ return rank(a) - rank(b) || a.localeCompare(b, 'he'); });
}
/* סינון לפי חלוקה, בראש המסך */
function siFilterHtml(secs){
  if(secs.length < 2) return '';
  if(si.sec && secs.indexOf(si.sec) === -1) si.sec = null;
  return `<div class="si-chips" role="group" aria-label="סינון לפי חלוקה">${[null].concat(secs).map(function(x){
    return `<button type="button" aria-pressed="${si.sec === x}" onclick="siSetSec(this.dataset.s||null)" data-s="${x ? esc(x) : ''}">${x ? esc(siSecName(x)) : 'הכול'}</button>`; }).join('')}</div>`;
}
function siSetSec(x){
  const box = document.querySelector('.si-chips'), at = box ? box.scrollLeft : 0;
  si.sec = x; si.more = {}; renderContent();
  const now = document.querySelector('.si-chips'); if(now) now.scrollLeft = at;
}
/* מדף אחד לכל חלוקה. הבמות פתוחות, השאר נפתחות בלחיצה */
function siShelves(items, secOf, tile, flagged){
  return siSecList(items.map(secOf)).filter(function(x){ return !si.sec || si.sec === x; }).map(function(x){
    const list = items.filter(function(i){ return secOf(i) === x; }), n = flagged ? list.filter(flagged).length : 0;
    const key = 'sec:' + x, open = si.sec === x || (key in si.more ? si.more[key] : /^במה/.test(x));
    const head = `<span>${esc(siSecName(x))}</span><small>${list.length === 1 ? 'מבצע אחד' : list.length + ' מבצעים'}${n ? `, <em>${n} לטפל</em>` : ''}</small>`;
    let empty = ''; for(let i = list.length; i % 4; i++) empty += '<span class="si-tile" aria-hidden="true"><span class="si-stood"></span></span>';
    return `<section class="si-shelf">${si.sec === x ? `<div class="si-shead">${head}</div>`
      : `<button type="button" class="si-shead" aria-expanded="${open}" data-s="${esc(x)}" onclick="siToggleSec(this.dataset.s)">${head}<svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="${open ? 'M2 9l5-5 5 5' : 'M2 5l5 5 5-5'}"/></svg></button>`}
      ${open ? `<div class="si-map">${list.map(tile).join('')}${empty}</div>` : ''}</section>`;
  }).join('');
}
function siToggleSec(x){ const k = 'sec:' + x; si.more[k] = !(k in si.more ? si.more[k] : /^במה/.test(x)); renderContent(); }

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
  if(!confirm(next ? 'לפתוח את "המבצעים שלי" לכל הסניפים?' : 'להסתיר את "המבצעים שלי" מהסניפים?')) return;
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
function siBranchNames(){
  const b = (si.current && si.current.branches) || [];
  return b.length ? b : (typeof BRANCH_DIRECTORY !== 'undefined' ? BRANCH_DIRECTORY : []).map(function(x){ return x.name; }).filter(Boolean);
}
function siBranchName(){
  if(session.branchInfo) return session.branchInfo.name;
  const list = siBranchNames();
  return si.pick || list[0] || null;
}
/* רק סניף (או "צפייה כמשתמש" על סניף) יכול לסמן */
function siBranchEmail(){ return session.branchInfo ? (session.branchInfo.email || currentUserEmail) : null; }
function siItem(code){ return ((si.doc && si.doc.items) || []).find(function(i){ return i.code === code; }); }

/* ---------- טעינה ---------- */
function siEnsureLoaded(){
  const key = (session.branchInfo ? session.branchInfo.name : 'office:' + (si.pick||'') + (si.example ? ':example' : '')) + '|' + currentUserEmail;
  if(si.loading && si.key === key) return;
  if(si.key === key && Date.now() - si.loadedAt < SI_CACHE_MS) return;
  if(si.key !== key){ si.doc = null; si.all = null; si.hist = null; si.worked = []; si.changes = []; si.code = null; si.oldDocs = {}; }
  si.key = key; si.loading = true; si.error = null;
  const req = ++si.req;
  const stale = function(){ return req !== si.req; };
  const col = db.collection('standInsights');
  col.doc('current').get().then(function(d){
    if(stale()) return null;
    si.current = d.exists ? d.data() : null;
    const cur = si.current;
    /* רק נתונים של החודש הנוכחי הם "חיים". חודש שעבר מוצג רק כדוגמה */
    const live = cur && cur.month === siToday().slice(0,7) && (cur.state === 'ok' || cur.state === 'collecting');
    si.month = cur ? (live && !si.example ? cur.month
                     : (si.example && siIsInternalViewer() && !session.branchInfo ? cur.lastDataMonth || null : null)) : null;
    const name = siBranchName(), email = siBranchEmail(), plans = si.example ? [] : siPlanMonths(cur);
    /* החודש הרגיל האחרון שלפני החודש הנוכחי. חודש SALE אין לו מסמך, ולכן מדלגים עליו */
    const back = [];
    if(plans.length && name) for(let i = 0, m = siToday().slice(0,7); i < 3; i++){ m = siPrevMonth(m); back.push(m); }
    const pickedEmail = email || siEmailOf(name);
    return Promise.all([
      si.month && name ? col.doc(si.month + '__' + siSafe(name)).get() : null,
      pickedEmail ? db.collection('standChanges').where('branchEmail','==',pickedEmail).get() : null,
      !session.branchInfo && si.month ? db.collection('standChanges').where('month','==',si.month).get() : null,
      si.month ? col.doc(si.month + '__all').get() : null,
      Promise.all(plans.map(function(m){ return db.collection('promoBookletArchive').doc(m).get(); })),
      Promise.all(back.map(function(m){ return col.doc(m + '__' + siSafe(name)).get(); })),
      Promise.all([siToday().slice(0,7), siPrevMonth(siToday().slice(0,7))].map(function(m){ return col.doc(m + '__worked').get(); }))
    ]);
  }).then(function(r){
    if(!r || stale()) return null;
    si.doc = r[0] && r[0].exists ? r[0].data() : null;
    if(si.doc) si.doc.items.forEach(function(i){ i.title = siFixQuotes(i.title); });
    si.plan = r[4].map(function(d){ return d.exists ? siPlanFrom(d.id, d.data()) : null; }).find(Boolean) || null;
    si.hist = r[5].map(function(d){ return d.exists ? d.data() : null; }).find(function(d){ return d && d.state === 'ok'; }) || null;
    si.worked = r[6].filter(function(d){ return d.exists; }).map(function(d){ return d.data(); });
    si.all = r[3] && r[3].exists ? r[3].data() : null;
    si.changes = [];
    if(r[1]) r[1].forEach(function(d){ si.changes.push(Object.assign({id:d.id}, d.data())); });
    si.monthChanges = null;
    if(r[2]){
      const who = {}; let n = 0;
      let yes = 0, no = 0;
      r[2].forEach(function(d){ const x = d.data(); if(x.kind === 'vote'){ if(x.vote === 'yes') yes++; else no++; return; } who[x.branchEmail] = 1; n++; });
      si.monthChanges = {n:n, branches:Object.keys(who).length, yes:yes, no:no};
    }
    /* שינויים מהחודש הקודם: צריך את הנתונים של אותו חודש */
    const name = siBranchName(), prev = siPrevMonth(siToday().slice(0,7));
    const need = siStandChanges().some(function(c){ return c.month === prev && c.month !== si.month; });
    if(!need || !name) return null;
    return col.doc(prev + '__' + siSafe(name)).get().then(function(d){ if(!stale() && d.exists) si.oldDocs[prev] = d.data(); });
  }).then(function(){
    if(stale()) return;
    si.loading = false; si.loadedAt = Date.now(); siRender(); siLoadPhotos();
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
  return si.changes.filter(function(c){ return c.kind !== 'quarter' && c.kind !== 'vote'; })
    .sort(function(a,b){ return a.date < b.date ? 1 : a.date > b.date ? -1 : 0; });
}
function siChangesOf(code, month){
  return siStandChanges().filter(function(c){ return c.month === month && (c.code === code || c.withCode === code); });
}
/* באיזו חלוקה המוצר עומד עכשיו, אחרי ההחלפות שהסניף סימן */
function siStandNow(){
  const map = {};
  ((si.doc && si.doc.items) || []).forEach(function(i){ map[i.code] = siSec(i); });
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
function siKindText(c, code){
  const k = SI_KINDS.find(function(x){ return x.id === c.kind; });
  if(c.kind === 'swap') return 'הוחלף עם ' + (c.code === code ? c.withTitle : c.title);
  return k ? k.done + (c.kind === 'move' && c.where ? ': ' + c.where : '') : c.kind;
}
/* להדגשה בטבלת "כל המבצעים" */
function siIsWeak(i){ return i.status === 'weak' || i.status === 'stopped' || i.status === 'none'; }
/* ---------- מסכים ---------- */
function siInjectStyleOnce(){
  if(document.getElementById('si-style')) return;
  const s = document.createElement('style');
  s.id = 'si-style';
  s.textContent = `
    .si{--si-warm:#a94a22;--si-leaf:#457a1f;--si-line:rgba(20,24,16,.11);max-width:640px;font-size:16px;font-weight:400;line-height:1.5;color:var(--text-primary);}
    html[data-theme="dark"] .si{--si-warm:#f0a27f;--si-leaf:#9ccc6d;--si-line:rgba(255,255,255,.14);}
    .si p{margin:0;}
    .si h1{margin:0;font-size:30px;font-weight:300;line-height:1.2;}
    .si h2{margin:38px 0 4px;font-size:20px;font-weight:400;}
    .si .si-sub{color:var(--text-secondary);}
    .si-tabs{display:flex;justify-content:space-between;margin-bottom:26px;border-bottom:1px solid var(--si-line);}
    .si-tabs button{min-height:46px;margin-bottom:-1px;padding:0 4px;border:0;border-bottom:2px solid transparent;background:none;color:var(--text-secondary);font:inherit;cursor:pointer;}
    .si-tabs button[aria-current]{border-bottom-color:var(--si-leaf);color:var(--text-primary);font-weight:500;}

    /* הבמות: המוצרים עומדים על מדף */
    .si-shelf{margin-top:16px;padding:14px 10px 16px;border-radius:14px;background:var(--surface-1);}
    html:not([data-theme="dark"]) .si-shelf{background:#fff;}
    .si-shelf+.si-shelf{margin-top:12px;}
    .si-shead{display:flex;align-items:center;gap:10px;width:100%;min-height:34px;padding:0 6px;border:0;background:none;color:inherit;font:inherit;text-align:right;}
    button.si-shead{cursor:pointer;} .si-shead small{font-size:14px;color:var(--text-secondary);} .si-shead em{font-style:normal;font-weight:500;color:var(--si-warm);} .si-shead svg{margin-inline-start:auto;color:var(--muted);}
    .si-top5{margin:4px 0 0;padding:0;list-style:none;counter-reset:t;}
    .si-top5 .si-row::before{counter-increment:t;content:counter(t);flex-shrink:0;width:20px;font-size:22px;font-weight:300;color:var(--si-leaf);}
    .si-top5 strong{flex-shrink:0;font-size:20px;font-weight:500;font-variant-numeric:tabular-nums;}
    .si-row .si-line.si-warn{color:var(--si-warm);} .si-row .si-line.si-back{color:var(--si-leaf);}
    .si-insight{margin-top:22px;padding:20px 18px 16px;border-radius:14px;background:#e9efdf;}
    html[data-theme="dark"] .si-insight{background:#20281a;}
    .si-insight>p:first-child{font-size:19px;line-height:1.45;} .si-insight .si-todo{margin-top:10px;font-weight:500;}
    .si-vote{display:flex;align-items:center;flex-wrap:wrap;gap:8px;margin-top:14px;font-size:14px;color:var(--text-secondary);}
    .si-vote button{min-height:34px;padding:0 14px;border:1px solid var(--si-line);border-radius:17px;background:none;color:var(--text-primary);font:inherit;cursor:pointer;}
    .si-insight .si-vote button{border-color:rgba(69,122,31,.4);}
    .si-vote button[aria-pressed="true"]{border-color:var(--si-leaf);background:var(--si-leaf);color:#fff;}
    html[data-theme="dark"] .si-vote button[aria-pressed="true"]{color:#10130c;}
    .si-tip{margin-top:10px !important;padding-inline-start:12px;border-inline-start:3px solid var(--si-leaf);}
    .si-worked{padding:16px 0;border-bottom:1px solid var(--si-line);} .si-worked b{font-weight:500;}
    .si-worked img{display:block;width:100%;max-height:260px;margin-bottom:12px;border-radius:12px;object-fit:cover;}
    .si h3{margin:18px 0 2px;font-size:17px;font-weight:500;}
    .si-photo{margin-top:18px;} .si-photo img{display:block;max-width:180px;border-radius:10px;}
    .si-photo label{position:relative;display:inline-flex;align-items:center;} .si-photo input{position:absolute;inset:0;width:100%;opacity:0;cursor:pointer;}
    .si-photo label:focus-within{outline:2px solid var(--si-leaf);outline-offset:2px;}
    .si-chips{display:flex;gap:8px;margin:18px -14px 0;padding:2px 14px 6px;overflow-x:auto;scrollbar-width:none;}
    .si-chips::-webkit-scrollbar{display:none;}
    .si-chips button{flex-shrink:0;min-height:38px;padding:0 15px;border:1px solid var(--si-line);border-radius:19px;background:none;color:inherit;font:inherit;font-size:15px;cursor:pointer;}
    .si-chips button[aria-pressed="true"]{border-color:var(--si-leaf);background:var(--si-leaf);color:#fff;}
    html[data-theme="dark"] .si-chips button[aria-pressed="true"]{color:#10130c;}
    .si-map{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));row-gap:16px;margin-top:6px;}
    .si-tile{display:flex;flex-direction:column;align-items:stretch;min-width:0;padding:0;border:0;background:none;color:inherit;font:inherit;text-align:center;cursor:pointer;}
    .si-stood{display:flex;align-items:flex-end;justify-content:center;height:82px;padding:0 6px;border-bottom:4px solid #dfd8cb;}
    html[data-theme="dark"] .si-stood{border-bottom-color:#4a4438;}
    .si-stood img{max-width:100%;max-height:78px;object-fit:contain;}
    .si-tile>b{padding:7px 4px 0;font-size:13.5px;font-weight:400;line-height:1.25;overflow-wrap:anywhere;}
    .si-tile>span{font-size:13px;font-weight:500;line-height:1.4;}
    .si-tile .si-offer{font-weight:400;color:var(--text-secondary);}
    .si-row.si-still{cursor:default;} .si-row .si-strongline{color:var(--text-primary);font-weight:500;}
    .si-bad>span{color:var(--si-warm);} .si-good>span{color:var(--si-leaf);}
    html[data-theme="dark"] .si img{border-radius:6px;background:#fff;}

    /* לטפל עכשיו */
    .si-item{display:grid;grid-template-columns:92px minmax(0,1fr);column-gap:18px;padding:22px 0;border-bottom:1px solid var(--si-line);}
    .si-pic{display:flex;align-items:center;justify-content:center;width:92px;height:112px;border-radius:12px;background:#fff;}
    .si-pic img{max-width:80px;max-height:100px;object-fit:contain;}
    .si-nopic{display:flex;align-items:center;justify-content:center;width:64px;height:72px;padding:4px;border-radius:6px;background:#f3f0e8;color:#5d574b;font-size:12px;line-height:1.25;text-align:center;overflow:hidden;box-sizing:border-box;}
    .si-row .si-nopic{width:46px;height:54px;font-size:9.5px;padding:2px;}
    .si-item .si-name{font-size:15px;color:var(--text-secondary);line-height:1.35;}
    .si-item h3{margin:2px 0 6px;font-size:21px;font-weight:500;line-height:1.25;color:var(--si-warm);}
    .si-item .si-todo{margin-top:8px;font-weight:500;}
    .si-item .si-who{margin-top:8px;font-size:15px;color:var(--text-secondary);}
    .si-dots{display:flex;align-items:center;gap:6px;margin:10px 0 2px;}
    .si-dots i{width:9px;height:9px;border-radius:50%;background:var(--si-leaf);}
    .si-dots i.off{background:none;box-shadow:inset 0 0 0 1.5px var(--si-warm);}
    .si-act{min-height:42px;margin-top:12px;padding:0 20px;border:1px solid var(--si-leaf);border-radius:21px;background:none;color:inherit;font:inherit;font-weight:500;cursor:pointer;}
    .si-act:hover{background:rgba(69,122,31,.08);}

    .si-row{display:flex;align-items:center;gap:14px;width:100%;min-height:48px;padding:12px 0;border:0;border-bottom:1px solid var(--si-line);background:none;color:inherit;font:inherit;text-align:right;cursor:pointer;}
    .si-row>span:not(.si-pic){flex:1;min-width:0;}
    .si-row b{display:block;font-weight:500;}
    .si-row .si-line{display:block;font-size:15px;color:var(--text-secondary);}
    .si-row .si-pic{width:52px;height:60px;border-radius:9px;flex-shrink:0;} .si-row .si-pic img{max-width:44px;max-height:52px;}
    .si-row>svg{flex-shrink:0;color:var(--muted);}

    /* דף מוצר */
    .si-top{display:flex;align-items:center;gap:18px;margin-top:4px;}
    .si-top h1{font-size:25px;font-weight:400;}
    .si-lead{margin-top:20px !important;font-size:22px;font-weight:500;line-height:1.3;color:var(--si-warm);}
    .si-lead.si-ok{color:var(--si-leaf);}
    .si-days{margin:22px 0 10px;}
    .si-plot{position:relative;display:flex;align-items:flex-end;height:64px;border-bottom:1px solid var(--si-line);}
    .si-plot i{flex:1;display:flex;align-items:flex-end;justify-content:center;height:100%;}
    .si-plot i b{width:5px;min-height:5px;border-radius:3px 3px 0 0;background:var(--si-leaf);}
    .si-plot em{position:absolute;inset-inline:0;border-top:1px dashed var(--muted);pointer-events:none;}
    .si-axis{display:flex;justify-content:space-between;gap:8px;padding-top:5px;font-size:13px;color:var(--text-secondary);}
    .si-people{margin:6px 0 0;padding:0;list-style:none;}
    .si-people li{display:flex;align-items:baseline;gap:8px;padding:9px 0;border-bottom:1px solid var(--si-line);}
    .si-people small{font-size:13px;color:var(--text-secondary);}
    .si-people span{margin-inline-start:auto;font-variant-numeric:tabular-nums;}
    .si-people .si-us{font-weight:500;color:var(--si-leaf);}
    .si-det{margin-top:26px;} .si-det summary{min-height:44px;cursor:pointer;color:var(--text-secondary);}

    .si-more{min-height:44px;padding:0;border:0;background:none;color:var(--text-secondary);font:inherit;text-decoration:underline;text-underline-offset:4px;text-decoration-thickness:1px;cursor:pointer;}
    .si-table{width:100%;border-collapse:collapse;margin-top:18px;}
    .si-table th,.si-table td{padding:11px 0 11px 8px;border-bottom:1px solid var(--si-line);text-align:right;font-weight:400;}
    .si-table thead th{font-size:15px;color:var(--text-secondary);}
    .si-table .si-more{min-height:0;color:inherit;text-align:right;text-decoration:none;}
    .si-table td{width:64px;} .si-table td:last-child{width:104px;}
    .si-table tr.si-w th,.si-table tr.si-w td{font-weight:500;color:var(--si-warm);}
    .si-opt{display:flex;align-items:center;gap:12px;min-height:50px;border-bottom:1px solid var(--si-line);cursor:pointer;}
    .si-opt input{width:20px;height:20px;margin:0;flex-shrink:0;accent-color:var(--brand-primary);}
    .si-field{display:flex;flex-direction:column;gap:6px;margin-top:18px;color:var(--text-secondary);}
    .si-field select,.si-field input,.si-office select{width:100%;min-height:46px;padding:0 12px;border:1px solid var(--si-line);border-radius:10px;background:var(--surface-1);color:var(--text-primary);font:inherit;box-sizing:border-box;}
    .si-save{width:100%;min-height:50px;margin-top:20px;border:0;border-radius:25px;background:#457a1f;color:#fff;font:inherit;font-weight:500;cursor:pointer;}
    .si-save:disabled{opacity:.4;cursor:default;}
    .si-kv{display:flex;justify-content:space-between;gap:12px;padding:9px 0;border-bottom:1px solid var(--si-line);}
    .si-kv span:first-child{color:var(--text-secondary);} .si-kv span:last-child{text-align:left;}
    .si-office{margin-bottom:24px;padding-bottom:16px;border-bottom:1px solid var(--si-line);font-size:15px;color:var(--text-secondary);}
    .si-office label{display:block;margin-top:8px;}
    .si :focus-visible{outline:2px solid var(--si-leaf);outline-offset:2px;}
  `;
  document.head.appendChild(s);
}
const SI_ARROW = '<svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M9 2L4 7l5 5"/></svg>';

function viewStandInsights(){
  siInjectStyleOnce();
  if(!siIsVisibleToCurrentUser()) return '<div class="si"><h1>המבצעים שלי</h1><p>המסך עוד לא נפתח לסניפים.</p></div>';
  siEnsureLoaded();
  const office = session.branchInfo ? '' : siOfficeHtml();
  const it = si.code ? siItem(si.code) : null;
  if(it) return `<div class="si">${office}${siProductHtml(it)}</div>`;
  const tabs = [['main','מה לעשות'],['changes','מה עבד'],['all','כל המבצעים'],['quarter','הרבעון']];
  const body = {main:siMainHtml, changes:siChangesHtml, all:siAllHtml, quarter:siQuarterHtml}[si.tab]();
  return `<div class="si">${office}
    <nav class="si-tabs" aria-label="המבצעים שלי">${tabs.map(function(t){
      return `<button type="button" ${si.tab===t[0]?'aria-current="page"':''} onclick="siGo('${t[0]}')">${t[1]}</button>`; }).join('')}</nav>
    ${body}</div>`;
}
function siGo(tab){ si.tab = tab; si.code = null; renderContent(); window.scrollTo(0,0); }
function siOpenItem(code){ si.code = code; si.more.who = false; si.form = {kind:null, withCode:'', where:'', photo:'', photoBusy:false, date:siToday()}; renderContent(); window.scrollTo(0,0); }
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
  else if(!c && !si.plan) msg = 'עוד אין נתונים.';
  else if(si.plan) msg = `הנתונים של ${siMonthName(si.plan.month)} יעלו אחרי קובץ המכר הראשון של החודש.`;
  else if(c.month !== thisMonth) msg = `הנתונים של ${siMonthName(thisMonth)} יעלו אחרי קובץ המכר הראשון של החודש.`;
  else if(c.state === 'sale') msg = 'החודש SALE, לכן אין המלצות.';
  else if(c.state === 'ok' || c.state === 'collecting') msg = 'אין נתוני מכר לסניף הזה.';
  else msg = 'הנתונים של החודש עוד לא מוכנים.';
  return siHead(title, esc(siBranchName() || '')) + `<p style="margin-top:18px">${msg}</p>`;
}

/* ---------- למה, ומה עושים ----------
   הסיבה נקראת מהמכר היומי: ימים רצופים בלי מכר = כנראה לא היה על הבמה;
   נמכר כל יום אבל מעט = על הבמה ולא שמים לב אליו. אין לנו נתוני מלאי, לכן "כנראה". */
const SI_GAP_DAYS = 3;       /* ימי מסחר רצופים בלי מכר, לפני שמתריעים */
const SI_GAP_DUE = 5;        /* ...שבהם היו אמורים להימכר לפחות כך, לפי הקצב של הסניף */
function siSum(a, from, to){ let s = 0; for(let i = from; i < to; i++) s += a[i]; return s; }
function siGaps(it, doc){
  const n = it.d.length, out = [];
  let i = 0;
  while(i < n){
    if(it.d[i] > 0){ i++; continue; }
    let j = i;
    while(j < n && it.d[j] <= 0) j++;
    const days = siSum(doc.trading, i, j);
    const rest = siSum(it.chain, 0, i) + siSum(it.chain, j, n);
    const due = rest > 0 ? it.sold / rest * siSum(it.chain, i, j) : 0;
    if(days >= SI_GAP_DAYS && due >= SI_GAP_DUE){
      /* הקצוות מוצגים כימי מסחר, בלי שבת */
      let a = i, b = j - 1;
      while(a < b && !doc.trading[a]) a++;
      while(b > a && !doc.trading[b]) b--;
      out.push({from:a, to:b, next:j, days:days, open:j === n});
    }
    i = j;
  }
  return out;
}
/* האינדקס שממנו יש k ימי מסחר עד הסוף (לפני end) */
function siBack(doc, end, k){ let i = end; while(i > 0 && k > 0){ i--; if(doc.trading[i]) k--; } return k ? -1 : i; }
function siPer(n){ return n >= 3 ? 'כ-' + Math.round(n) : n >= 1 ? 'כ-' + (Math.round(n * 2) / 2) : 'פחות מ-1'; }

/* -> {type, act:true=צריך טיפול, why, todo} */
function siWhy(it, doc){
  const n = it.d.length, tail = siBack(doc, n, 3);
  /* מבצע שנגמר באמצע החודש (למשל ט"ו בשבט): אין מכר בכל הרשת */
  if(tail > 0 && siSum(it.chain, tail, n) === 0 && siSum(it.chain, 0, tail) > 0) return {type:'ended', act:false, why:`המבצע הסתיים. מכרתם ${it.sold}`, todo:''};
  const w = siWhyRaw(it, doc);
  if(it.netOut && (w.type === 'gone' || w.type === 'never'))
    return {type:'net', act:true, why:`הפסיק להימכר ב-${it.netOut} סניפים${it.lastSale ? `, אצלכם מ-${siDate(it.lastSale)}` : ''}. כנראה לא תלוי בכם`, todo:'לשאול את הרכש אם ומתי הוא חוזר'};
  if(siIsDisplay(siSec(it)) || !w.act || w.type === 'gone' || w.type === 'never') return w;
  if(w.type === 'holes' && siGaps(it, doc).pop().to >= siBack(doc, n, 6)) return Object.assign(w, {todo:'לוודא שיש מלאי על המדף'});
  return {type:'ok', act:false, why:`מכרתם ${it.sold}${it.peers != null ? `, סניפים דומים ${it.peers}` : ''}`, todo:''};
}
function siWhyRaw(it, doc){
  const n = it.d.length, day = function(i){ return siDate(doc.days[i]); };
  /* ימי המסחר שבהם המבצע היה פעיל ברשת */
  const td = doc.trading.reduce(function(s, t, i){ return s + (t && siSum(it.chain, 0, i + 1) > 0 ? 1 : 0); }, 0) || 1, gaps = siGaps(it, doc), last = gaps[gaps.length-1];
  const peers = it.peers, expDay = it.share ? it.share * siSum(it.chain, 0, n) / td : null;
  if(it.status === 'none')
    return {type:'never', act:true, why:`לא נמכר החודש בכלל${peers ? `. סניפים דומים מכרו ${peers}` : ''}`, todo:'לבדוק שהוא הגיע לסניף ועומד במקום'};
  if(last && last.open){
    const before = it.sold / Math.max(1, siSum(doc.trading, Math.max(0, it.chain.findIndex(function(x){ return x > 0; })), last.from));
    return {type:'gone', act:true, why:`לא נמכר מאז ${siDate(it.lastSale)}. לפני כן מכרתם ${siPer(before)} ביום`, todo:'לבדוק מלאי ולהחזיר למקום'};
  }
  /* שבוע אחרון מול השבוע שלפניו, ביחס למה שקרה בשאר הסניפים */
  const b = siBack(doc, n, 6), a = b > 0 ? siBack(doc, b, 6) : -1;
  let w = null;
  if(a >= 0){
    const c0 = siSum(it.chain, a, b), c1 = siSum(it.chain, b, n);
    w = {prev:siSum(it.d, a, b), now:siSum(it.d, b, n), ratio:c0 > 0 && c1 > 0 ? c1 / c0 : 1};
    w.exp = w.prev * w.ratio;
  }
  if(last && a >= 0 && last.next > a){
    const since = siSum(doc.trading, last.next, n), got = siSum(it.d, last.next, n);
    if(since >= 3 && got >= .8 * it.share * siSum(it.chain, last.next, n) && got / since >= 2)
      return {type:'back', act:false, why:`לא נמכר בין ${day(last.from)} ל-${day(last.to)}. מאז שחזר, ${siPer(got/since)} ביום`, todo:'לא לתת לו להיגמר שוב'};
  }
  if(w && w.exp >= 12 && w.now <= .5 * w.exp && !gaps.length)
    return {type:'down', act:true, why:`בשבוע האחרון ירד מ-${w.prev} ל-${w.now}, הרבה יותר מאשר בשאר הסניפים`, todo:'לבדוק מה השתנה: מלאי, מקום או שילוט'};
  if(it.status === 'weak' || it.status === 'stopped'){
    if(w && w.now >= 10 && w.now >= 1.7 * Math.max(w.exp, 3) && w.now - w.exp >= 5 && w.now >= .6 * it.share * siSum(it.chain, b, n))
      return {type:'up', act:false, why:`משתפר: ${w.now} בשבוע האחרון, ${w.prev} בשבוע שלפניו`, todo:'להשאיר איפה שהוא'};
    if(gaps.length){
      const off = gaps.reduce(function(s,g){ return s + g.days; }, 0);
      const offChain = gaps.reduce(function(s,g){ return s + siSum(it.chain, g.from, g.to + 1); }, 0);
      const okOutside = it.sold >= .7 * it.share * (siSum(it.chain, 0, n) - offChain);
      const g = gaps.slice().sort(function(x,y){ return y.days - x.days; })[0];
      if(okOutside) return {type:'holes', act:true, why:`${gaps.length === 1 ? `לא נמכר בין ${day(g.from)} ל-${day(g.to)}` : `לא נמכר ב-${off} ימי מסחר החודש`}. בשאר הימים נמכר טוב, אז כנראה נגמר`, todo:'להחזיק יותר מלאי'};
      return {type:'holes', act:true, why:`לא נמכר בין ${day(g.from)} ל-${day(g.to)}, וגם בשאר הימים נמכר מעט`, todo:'לוודא שיש מלאי, ולהעביר למקום בולט יותר'};
    }
    let on = 0; it.d.forEach(function(x, i){ if(doc.trading[i] && x > 0) on++; });
    return {type:'place', act:true, todo:'להעביר למקום בולט יותר',
      why: on >= .65 * td ? `נמכר כמעט כל יום, אבל מעט: ${siPer(it.sold/td)} ביום. בסניף דומה ${siPer(expDay)}`
                          : `נמכר רק ב-${on} מתוך ${td} ימי מסחר. בסניף דומה נמכרים ${siPer(expDay)} ביום`};
  }
  if(it.status === 'strong')
    return {type:'strong', act:false, why:`מכרתם ${it.sold}${peers < it.sold ? `, סניפים דומים ${peers}` : ''}`, todo:'לתת לו יותר מקום'};
  return {type:'ok', act:false, why:`מכרתם ${it.sold}${peers != null ? `, סניפים דומים ${peers}` : ''}`, todo:''};
}
/* מוצר חלש בבמה 1 + מוצר חזק בבמה 2 = אפשר להחליף ביניהם */
function siSwapFor(it, stand){
  if(stand[it.code] !== 'במה עדיפות 1') return null;
  return si.doc.items.filter(function(x){ return x.status === 'strong' && stand[x.code] === 'במה עדיפות 2' && !siPending(x.code); })
    .sort(function(a,b){ return b.score - a.score; })[0] || null;
}
function siTiny(t){
  const club = /^\s*לחברי\s*מועדון\s*[:׃\-–]?\s*(.+)$/.exec(siFixQuotes(t));
  if(club) return club[1].trim();
  let s = siFixQuotes(t).split('/')[0].replace(/(^|\s)(אורגני|אורגנית|אורגניות|אורגניים|טהור|לל"ג|ללג)(?=[\s,]|$)/g, ' ').replace(/\s+/g, ' ').trim();
  /* אחרי שתי מילים לפחות, המספר או "ללא" פותחים את הפירוט: קמח כוסמין | 70% מנופה */
  s = s.replace(/^(\S*[א-ת]\S*\s\S*[א-ת]\S*(?:\s\S*[א-ת]\S*)*?)\s+(?:\d|ללא\s).*$/, '$1');
  s = s.replace(/\d+([.,]\d+)?%?\s*(גרם|גר|קילו|ג'|ק"ג|מ"ל|מל|ליטר|ל'|יח')?(?=\s|$)/g, ' ').replace(/[,\-–]+(?=\s|$)/g, ' ');
  return s.replace(/\s+/g, ' ').trim().split(' ').slice(0, 3).join(' ') || String(t);
}
/* מג"הול -> מג'הול. גרשיים נשארים רק לפני האות האחרונה (ק"ג, מ"ל) */
function siFixQuotes(t){ return String(t == null ? '' : t).replace(/"(?=[א-ת]{2})/g, "'"); }

/* ---------- תמונות מוצר ----------
   מאתר nizat.com, דרך הקטלוג שכבר באפליקציה (product-catalog.js): קודם לפי הברקודים של המבצע בחוברת, ואם אין,
   לפי שם, ורק כשכל מילות השם מופיעות במוצר. בלי תמונה מוצג שם המוצר. */
function siLoadPhotos(){
  const showPlan = si.plan && (!si.doc || si.doc.state === 'collecting');
  if(!(showPlan || si.doc) || typeof catEnsureLoaded !== 'function' || typeof cat === 'undefined') return;
  const key = showPlan ? si.plan.month : si.doc.asOf.slice(0,7);
  if(si.photosFor === key) return;
  si.photosFor = key; si.photos = {};
  const items = showPlan ? si.plan.items : si.doc.items;
  catEnsureLoaded();
  const catalog = new Promise(function(done){
    let n = 0;
    (function wait(){ if(cat.loaded || ++n > 60) done(); else setTimeout(wait, 250); })();
  });
  Promise.all([db.collection('standInsights').doc(key + '__items').get().catch(function(){ return null; }), catalog]).then(function(r){
    if(si.photosFor !== key) return;
    const byCode = {}, own = {};
    let links = {};
    try { links = r[0] && r[0].exists ? JSON.parse(r[0].data().data) : {}; } catch(e){}
    Object.keys(links).forEach(function(c){ byCode[c] = links[c].b || []; if(links[c].u) own[c] = links[c].u; });
    items.forEach(function(it){
      const hit = (byCode[it.code] || []).map(function(b){ return cat.byCode[catKey(b)]; }).find(function(p){ return p && p.img; })
        || (byCode[it.code] ? null : siCatalogByName(it.title));
      if(hit) si.photos[it.code] = [catThumbUrl(hit), catImageUrl(hit)];
      else if(own[it.code]) si.photos[it.code] = [own[it.code], own[it.code]];
    });
    siRender();
  }).catch(function(err){ console.warn('stand-insights photos:', err); });
}
function siCatalogByName(title){
  const words = catNorm(String(title).split('/')[0]).split(' ').filter(function(w){ return w.length > 1 && !/\d/.test(w) && ['גרם','קג','מל','ליטר','ללג'].indexOf(w) === -1; });
  if(words.length < 2) return null;
  return cat.list.find(function(p){ const h = ' ' + p.hay + ' '; return p.img && words.every(function(w){ return h.indexOf(' ' + w + ' ') !== -1; }); }) || null;
}
function siNoPic(name){ return `<span class="si-nopic">${esc(name)}</span>`; }
function siImg(it){
  const p = si.photos && si.photos[it.code];
  return p ? `<img src="${esc(p[0])}" data-full="${esc(p[1])}" alt="" loading="lazy" data-name="${esc(siTiny(it.title))}" onerror="siImgFail(this)">` : siNoPic(siTiny(it.title));
}
function siImgFail(img){
  if(img.dataset.full && img.dataset.tried !== '1' && img.dataset.full !== img.getAttribute('src')){ img.dataset.tried = '1'; img.src = img.dataset.full; return; }
  img.outerHTML = siNoPic(img.dataset.name || '');
}
function siPic(it){ return `<span class="si-pic">${siImg(it)}</span>`; }

/* ---------- המכר לאורך זמן ---------- */
/* נקודה לכל יום מסחר בשבועיים האחרונים: מלאה = נמכר, ריקה = לא נמכר */
function siDots(it, doc){
  const idx = [];
  for(let i = it.d.length - 1; i >= 0 && idx.length < 12; i--) if(doc.trading[i]) idx.unshift(i);
  const on = idx.filter(function(i){ return it.d[i] > 0; }).length;
  return `<div class="si-dots" role="img" aria-label="נמכר ב-${on} מתוך ${idx.length} ימי המסחר האחרונים">${idx.map(function(i){
    return `<i class="${it.d[i] > 0 ? '' : 'off'}" title="${siDate(doc.days[i])}: ${it.d[i]}"></i>`; }).join('')}</div>`;
}
function siDaysChart(it, doc){
  const n = it.d.length, td = siSum(doc.trading, 0, n) || 1;
  const typical = it.share ? it.share * siSum(it.chain, 0, n) / td : 0;
  const max = Math.max(typical * 1.25, 1, ...it.d);
  const h = function(v){ return (Math.max(0, v) / max * 100).toFixed(1); };
  return `<div class="si-days" role="img" aria-label="מכר יומי, הפירוט בסוף הדף">
    <div class="si-plot">${typical ? `<em style="bottom:${h(typical)}%"></em>` : ''}${it.d.map(function(v, i){
      return `<i title="${siDate(doc.days[i])}: ${v}">${v > 0 ? `<b style="height:${h(v)}%"></b>` : ''}</i>`; }).join('')}</div>
    <div class="si-axis"><span>${siDate(doc.days[0])}</span><span>${typical ? 'הקו: הקצב של סניף דומה' : ''}</span><span>${siDate(doc.days[n-1])}</span></div></div>`;
}
/* הסניפים שמכרו יותר, מהגבוה לנמוך. like = סניף דומה בהיקף המכר במבצעים */
function siMoreThan(it){
  const a = si.all, row = a && a.sold && a.sold[it.code];
  if(!row) return [];
  const peers = si.doc.peerNames || [];
  return a.names.map(function(n, i){ return {name:n, sold:row[i], like:peers.indexOf(n) !== -1}; })
    .filter(function(x){ return x.sold > it.sold && x.name !== si.doc.branch; })
    .sort(function(x,y){ return y.sold - x.sold || x.name.localeCompare(y.name, 'he'); });
}
function siMoreLine(it){
  const list = siMoreThan(it), like = list.filter(function(x){ return x.like; });
  const use = (like.length ? like : list).slice(0, 3);
  return `<p class="si-who">מכרתם ${it.sold}.${use.length ? ` ${like.length ? 'סניפים דומים שמכרו יותר' : 'מכרו יותר'}: ${use.map(function(x){ return `${esc(x.name)} ${x.sold}`; }).join(', ')}.` : ''}</p>`;
}
function siMoreTable(it){
  if(!si.all || !si.all.sold || !si.all.sold[it.code]) return '';
  const list = siMoreThan(it);
  if(!list.length) return '<h2>מי מכר יותר</h2><p class="si-sub">אף סניף לא מכר יותר מכם.</p>';
  const show = si.more.who ? list : list.slice(0, 8), rest = list.length - show.length;
  return `<h2>${list.length === 1 ? 'סניף אחד מכר יותר' : list.length + ' סניפים מכרו יותר'}</h2>
    <ul class="si-people">${show.map(function(x){ return `<li>${esc(x.name)}${x.like ? '<small>דומה לכם</small>' : ''}<span>${x.sold}</span></li>`; }).join('')}
    <li class="si-us">אתם<span>${it.sold}</span></li></ul>
    ${rest ? `<button type="button" class="si-more" onclick="siShowMore('who')">עוד ${rest} סניפים</button>` : ''}`;
}
/* המשפט הקצר שמופיע בגדול */
const SI_LEAD = {gone:'כנראה חסר', net:'חסר בהרבה סניפים', never:'עוד לא נמכר החודש', holes:'היו ימים שלא נמכר', place:'כנראה לא שמים לב אליו', down:'נחלש השבוע',
                 up:'מתחזק', back:'חזר להימכר', strong:'חזק אצלכם', ended:'הסתיים', ok:'בסדר'};

/* ---------- התובנה שלכם ----------
   מסתכלת על כל הסניף ולא על מוצר אחד: האם הבעיה היא מקום התצוגה, מלאי שנגמר, או מוצר.
   "צפוי" = מה שסניף בהיקף כזה מוכר בדרך כלל, לפי שאר הרשת. */
function siAreas(doc){
  const o = {};
  doc.items.forEach(function(it){
    if(!it.share || it.sold <= 0) return;      /* לא נמכר בכלל: ייתכן שהסניף לא מחזיק אותו */
    const s = siSec(it), x = o[s] = o[s] || {sec:s, sold:0, exp:0, items:[]};
    const e = it.share * siSum(it.chain, 0, it.chain.length);
    x.sold += it.sold; x.exp += e; x.items.push({it:it, gap:e - it.sold});
  });
  return Object.keys(o).map(function(k){ return o[k]; });
}
/* -> {key, text, todo} או null. past=true: נאמר על חודש שעבר, כהכנה לחודש חדש */
function siHeadline(doc, past){
  if(!doc || doc.state !== 'ok') return null;
  const areas = siAreas(doc), all = areas.reduce(function(s,x){ return {sold:s.sold + x.sold, exp:s.exp + x.exp}; }, {sold:0, exp:0});
  if(all.exp < 200) return null;
  const pre = past ? 'ב' + siMonthName(doc.asOf.slice(0,7)) + ' ' : '';
  const rest = function(x){ return (all.sold - x.sold) / Math.max(1, all.exp - x.exp); };
  const less = function(x){ return Math.round((1 - x.sold / x.exp) * 100); };
  const good = function(){
    const g = areas.filter(function(x){ return siIsDisplay(x.sec) && x.exp >= 80 && x.sold >= 1.25 * x.exp && x.items.length > 1; }).sort(function(a,b){ return b.sold/b.exp - a.sold/a.exp; })[0];
    return g ? `, ובמיוחד ${siSecName(g.sec)}` : '';
  };
  /* כמה מהפער נובע מימים שבהם המוצר לא נמכר בכלל */
  const outOf = function(x){
    return x.items.reduce(function(s, y){
      const rest = siGaps(y.it, doc).reduce(function(t, g){ return t + siSum(y.it.chain, g.from, g.to + 1); }, 0);
      return s + y.it.share * rest;
    }, 0) / Math.max(1, x.exp - x.sold);
  };
  const st = areas.filter(function(x){ return /^במה/.test(x.sec); });
  const both = {sec:'', sold:0, exp:0, items:[]};
  st.forEach(function(x){ both.sold += x.sold; both.exp += x.exp; both.items = both.items.concat(x.items); });
  if(st.length === 2 && st.every(function(x){ return x.sold <= .8 * x.exp; }) && both.exp >= 150 && rest(both) >= .85){
    const out = outOf(both) >= .5;
    return {key:'stands', text:`${pre}שתי הבמות מכרו אצלכם ${less(both)}% פחות ממה שסניף כמוכם מוכר. שאר החנות בסדר${good()}. ${out ? 'חלק גדול מהפער הוא ימים שבהם מוצרים לא נמכרו בכלל.' : 'כשזה קורה בשתי הבמות יחד, כנראה זה המיקום שלהן ולא המוצרים.'}`,
      todo: out ? 'לבדוק את המלאי על הבמות כל יומיים' : 'לעמוד בכניסה ולראות אם הבמות נראות משם. אם לא, להזיז אותן'};
  }
  const weak = areas.filter(function(x){ return siIsDisplay(x.sec) && x.exp >= 80 && x.sold <= .7 * x.exp && rest(x) >= .85; })
    .sort(function(a,b){ return (b.exp - b.sold) - (a.exp - a.sold); })[0];
  if(weak){
    const top = weak.items.slice().sort(function(a,b){ return b.gap - a.gap; })[0], one = top.gap >= .7 * (weak.exp - weak.sold) && top.it.peers >= 1.3 * top.it.sold, out = outOf(one ? {items:[top], exp:top.gap, sold:0} : weak) >= .5;
    const what = one ? `${siTiny(top.it.title)} (${siSecName(weak.sec)}): מכרתם ${top.it.sold}, סניפים דומים ${top.it.peers}.`
      : `${siSecName(weak.sec)}: נמכר אצלכם ${less(weak)}% פחות ממה שסניף כמוכם מוכר. שאר החנות בסדר${good()}.`;
    return {key:'area:' + weak.sec, text:`${pre}${what}${out ? ' בחלק מהימים לא נמכר בכלל, אז כנראה חסר מלאי.' : ''}`,
      todo: out ? 'לבדוק מלאי, ולמלא לפני שנגמר' : /מקרר|מקפיא/.test(weak.sec) ? 'לסדר כך שהמבצעים יהיו בגובה העיניים, עם שילוט' : one ? 'לבדוק שהוא עומד במקום שעוברים בו, עם שילוט' : 'לבדוק שהתצוגה הזו במקום שעוברים בו, ושהשילוט נראה'};
  }
  let n = 0, due = 0;
  doc.items.forEach(function(it){
    if(!it.share || it.netOut) return;
    const g = siGaps(it, doc);
    if(g.length){ n++; g.forEach(function(x){ due += it.sold / Math.max(1, siSum(it.chain, 0, it.chain.length) - siSum(it.chain, x.from, x.to + 1)) * siSum(it.chain, x.from, x.to + 1); }); }
  });
  if(n >= 6 && due >= .12 * all.sold)
    return {key:'stock', text:`${pre}${n} מבצעים לא נמכרו אצלכם 3 ימי מסחר או יותר ברצף. יש אצלכם יותר ימים כאלה מאשר ברוב הסניפים, וכנראה חסר מלאי.`, todo:'לעבור על המבצעים כל יומיים ולהזמין לפני שנגמר'};
  const strong = areas.filter(function(x){ return siIsDisplay(x.sec) && x.exp >= 80 && x.sold >= 1.3 * x.exp && x.items.length > 1; }).sort(function(a,b){ return b.sold/b.exp - a.sold/a.exp; })[0];
  if(strong){
    const low = areas.filter(function(x){ return siIsDisplay(x.sec) && x.exp >= 80 && x !== strong; }).sort(function(a,b){ return a.sold/a.exp - b.sold/b.exp; })[0];
    return {key:'strong:' + strong.sec, text:`${pre}${siSecName(strong.sec)} ${past ? 'היה' : 'הוא'} החזק אצלכם: ${Math.round((strong.sold/strong.exp - 1) * 100)}% יותר ממה שסניף כמוכם מוכר.`,
      todo: low && low.sold < .95 * low.exp ? `להמשיך שם ככה. יש מקום לשיפור ב: ${siSecName(low.sec)}` : 'להמשיך ככה, ולספר לסניפים אחרים מה עשיתם'};
  }
  return null;
}
function siHeadlineHtml(doc, past){
  if(si.sec) return '';
  const h = siHeadline(doc, past);
  if(!h) return '';
  return `<section class="si-insight"><p>${esc(h.text)}</p><p class="si-todo">${esc(h.todo)}.</p>${siVote(doc.asOf.slice(0,7), 'top:' + h.key, h.text)}</section>`;
}

/* ---------- הנמכרים אצלכם ----------
   חמשת המבצעים שנמכרו הכי הרבה בסניף (בתוך החלוקה שנבחרה), ואם היו ימים שחסרו.
   plan: כשמדובר בחודש שעבר, מסמנים מה חוזר, או מוצר דומה לו, בחוברת החדשה. */
function siTopHtml(doc, plan){
  if(!doc || !doc.items) return '';
  const list = doc.items.filter(function(i){ return i.sold > 0 && (!si.sec || siSec(i) === si.sec); })
    .sort(function(a,b){ return b.sold - a.sold; });
  if(list.length < 3) return '';
  const all = si.more.top, show = list.slice(0, all ? 10 : 5);
  const rows = show.map(function(it){
    const out = siGaps(it, doc).reduce(function(n, g){ return n + g.days; }, 0);
    const back = plan ? siSimilarItem(it.title, plan.items) : null;
    const rank = it.above === 0 ? 'הכי הרבה ברשת' : it.above <= 9 ? `מקום ${it.above + 1} ברשת` : '';
    const line = [siSecName(siSec(it)), rank].filter(Boolean).join(', ');
    const note = it.netOut ? 'חסר עכשיו בהרבה סניפים' : out ? `${out} ימי מסחר בלי מכר. לא לתת לו להיגמר` : '';
    const inner = `${plan ? '' : siPic(it)}<span class="si-tname"><b>${esc(siTiny(it.title))}</b><span class="si-line">${esc(line)}</span>${note ? `<span class="si-line si-warn">${note}</span>` : ''}${back ? `<span class="si-line si-back">${siTiny(back.title) === siTiny(it.title) ? 'חוזר' : 'מוצר דומה'} ב${siMonthName(plan.month)}, ${esc(siSecName(siSec(back)))}</span>` : ''}</span><strong>${it.sold}</strong>`;
    return `<li>${plan ? `<div class="si-row si-still">${inner}</div>` : `<button type="button" class="si-row" onclick="siOpenItem('${esc(it.code)}')">${inner}</button>`}</li>`;
  }).join('');
  return `<h2>הנמכרים אצלכם${plan ? ' ב' + siMonthName(doc.asOf.slice(0,7)) : ''}</h2><p class="si-sub" style="font-size:14px">כמה פעמים מומש המבצע${plan ? '' : ' מתחילת החודש'}.</p>
    <ol class="si-top5">${rows}</ol>${!all && list.length > 5 ? `<button type="button" class="si-more" onclick="siShowMore('top')">עד מקום 10</button>` : ''}`;
}

/* ---------- "נכון / לא נכון" ----------
   תשובה אחת לכל תובנה בחודש. כך לומדים אילו תובנות באמת מדויקות. */
function siVoteOf(month, key){ return si.changes.find(function(c){ return c.kind === 'vote' && c.month === month && c.code === key; }) || null; }
function siVote(month, key, why){
  if(!siBranchEmail()) return '';
  const v = siVoteOf(month, key);
  const b = function(val, t){ return `<button type="button" aria-pressed="${!!v && v.vote === val}" data-m="${month}" data-k="${esc(key)}" data-w="${esc(String(why).slice(0,300))}" onclick="siSetVote(this,'${val}')">${t}</button>`; };
  return `<div class="si-vote"><span>${v ? 'תודה, רשמנו.' : 'זה נכון אצלכם?'}</span>${b('yes','נכון')}${b('no','לא נכון')}</div>`;
}
function siSetVote(el, vote){
  const email = siBranchEmail(); if(!email) return;
  const m = el.dataset.m, key = el.dataset.k, id = siSafe([m, email, 'v', key].join('__')), before = si.changes.slice();
  const rec = {branchEmail:email, branch:siBranchName(), month:m, code:key, kind:'vote', vote:vote, why:el.dataset.w, date:siToday(), createdBy:currentUserEmail};
  si.changes = si.changes.filter(function(c){ return c.id !== id; }).concat([Object.assign({id:id}, rec)]);
  renderContent();
  db.collection('standChanges').doc(id).set(Object.assign({updatedAt: firebase.firestore.FieldValue.serverTimestamp()}, rec))
    .catch(function(err){ si.changes = before; toast('לא נשמר: ' + err.message); siRender(); });
}

/* ---------- מה עבד בסניפים אחרים ---------- */
function siWorkedList(){
  return si.worked.reduce(function(a, w){ return a.concat((w.items || []).map(function(x){ return Object.assign({month:w.month}, x); })); }, []);
}
function siWorkedFor(it){ return siWorkedList().find(function(x){ return x.code === it.code && x.branch !== siBranchName(); }) || null; }
function siDidText(x){
  if(x.kind === 'swap') return 'החליפו עם ' + siTiny(x.withTitle || 'מוצר אחר');
  return {move:'הזיזו' + (x.where ? ': ' + x.where : ' למקום אחר'), more:'מילאו או הגדילו את הכמות', less:'הקטינו את הכמות'}[x.kind] || '';
}
function siPerDay(n, d){ const v = n / Math.max(1, d); return v >= 10 ? Math.round(v) : Math.round(v * 10) / 10; }
function siPhotoUrl(u, w){ return String(u).replace('/upload/', `/upload/c_limit,w_${w},q_auto,f_auto/`); }
function siWorkedHtml(x){
  return `<article class="si-worked">${x.photo ? `<a href="${esc(siPhotoUrl(x.photo, 1400))}" target="_blank" rel="noopener"><img src="${esc(siPhotoUrl(x.photo, 700))}" alt="התצוגה בסניף ${esc(x.branch)}" loading="lazy"></a>` : ''}
    <p><b>${esc(siTiny(x.title))}, ${esc(x.branch)}</b></p><p>${esc(siDidText(x))}.</p>
    <p class="si-sub">מ-${siPerDay(x.before, x.bDays)} ל-${siPerDay(x.after, x.aDays)} ביום.</p></article>`;
}
function siOthersHtml(){
  const list = siWorkedList().filter(function(x){ return x.branch !== siBranchName(); });
  const show = si.more.worked ? list : list.slice(0, 6);
  const tot = {}; si.worked.forEach(function(w){ Object.keys(w.stats || {}).forEach(function(k){ const t = tot[k] = tot[k] || {up:0, n:0}, s = w.stats[k]; t.up += s.up; t.n += s.up + s.same + s.down; }); });
  const label = {move:'הזזה למקום אחר', more:'מילוי או הגדלת הכמות', less:'הקטנת הכמות', swap:'החלפה בין מוצרים'};
  const rows = Object.keys(tot).filter(function(k){ return tot[k].n >= 5; }).sort(function(a,b){ return tot[b].up/tot[b].n - tot[a].up/tot[a].n; });
  return `<h2>עבד בסניפים אחרים</h2>` + (list.length ? show.map(siWorkedHtml).join('') + (list.length > show.length ? `<button type="button" class="si-more" onclick="siShowMore('worked')">עוד ${list.length - show.length}</button>` : '')
      : `<p class="si-sub">כאן יופיעו שינויים שסניפים עשו והעלו את המכירות, עם תמונה ועם המקום. הראשונים יופיעו כמה ימים אחרי שסניפים יתחילו לסמן.</p>`)
    + (rows.length ? `<h2>מה עוזר יותר</h2><ul class="si-people">${rows.map(function(k){ return `<li>${label[k]}<span>עזר ב-${tot[k].up} מתוך ${tot[k].n}</span></li>`; }).join('')}</ul>` : '');
}

/* ---------- תמונה של התצוגה ---------- */
const SI_PLACES = ['ליד הקופה','בכניסה לסניף','בראש גונדולה','בגובה העיניים','ליד מוצר שהולך איתו','מקום אחר'];
function siAddPhoto(input){
  const file = input.files && input.files[0]; if(!file) return;
  if(!/^image\//.test(file.type)){ toast('יש לבחור תמונה'); return; }
  const code = si.code;
  si.form.photoBusy = true; renderContent();
  siShrink(file).then(function(blob){ return uploadFileToCloudinary(blob); }).then(function(r){
    if(si.code !== code) return;
    si.form.photoBusy = false; si.form.photo = r.secure_url; renderContent();
  }).catch(function(err){ if(si.code !== code) return; si.form.photoBusy = false; toast('התמונה לא עלתה: ' + (err && err.message || err)); renderContent(); });
}
/* הקטנה ל-1600 פיקסלים לפני ההעלאה. אם הדפדפן לא מצליח, מעלים את המקור */
function siShrink(file){
  return new Promise(function(done){
    const url = URL.createObjectURL(file), img = new Image();
    img.onerror = function(){ URL.revokeObjectURL(url); done(file); };
    img.onload = function(){
      const k = Math.min(1, 1600 / Math.max(img.width, img.height)), c = document.createElement('canvas');
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
      c.toBlob(function(b){ done(b || file); }, 'image/jpeg', .82);
    };
    img.src = url;
  });
}

/* ---------- לפני שיש מכר: המבצעים של החודש הבא ----------
   בחודש SALE, מה-20 לחודש, מציגים את במות החודש הבא מתוך החוברת. בתחילת חודש, עד
   שיש 5 ימי מסחר, את במות החודש עצמו. לכל מוצר שדומה למוצר שכבר עמד על במה
   מוסיפים מה קרה איתו בסניף הזה, כדי להיערך מראש. */
function siPlanMonths(cur){
  const t = siToday(), m = t.slice(0,7), next = +t.slice(8) >= 20 ? [siNextMonth(m)] : [];
  if(cur && cur.month === m && cur.state === 'ok') return [];
  if(cur && cur.month === m && cur.state === 'sale') return next;
  return [m].concat(next);     /* הראשון שיש לו חוברת רגילה */
}
function siNextMonth(m){ const y = +m.slice(0,4), n = +m.slice(5,7); return n === 12 ? (y+1) + '-01' : y + '-' + String(n+1).padStart(2,'0'); }
/* זהה ל-_short_title בסקריפט: בלי כוכביות ובלי המותג שבסוף */
function siShortTitle(t){
  const s = String(t||'').replace(/\*/g,'').replace(/\s+/g,' ').trim().replace(/`(?=[א-ת](?![א-ת]))/g,'"').replace(/`/g,"'");
  const parts = s.split(/\s+[-–]\s+/);
  return parts.length > 1 && parts[0].length > 2 ? parts.slice(0,-1).join(' - ').trim() : s;
}
function siPlanFrom(month, data){
  const raw = (data && (data.codes || data.promos)) || {}, list = [];
  (Array.isArray(raw) ? raw.map(function(e){ return [e && e.code, e]; }) : Object.keys(raw).map(function(k){ return [k, raw[k]]; })).forEach(function(x){
    const e = x[1];
    if(e && !e.sale) list.push({code:String(x[0]), section:String(e.section || 'אחר').replace(/\s+/g,' ').trim(), title:siShortTitle(e.title) || 'מבצע ' + x[0], price:e.price, template:e.template || '', note:String(e.note || '').trim()});
  });
  return list.length ? {month:month, items:list} : null;
}
function siOffer(it){
  if(it.price == null || it.price === '') return '';
  const p = Number(it.price), money = (p % 1 ? p.toFixed(2) : String(p)) + ' ₪', n = /^\s*(\d+)\s*יח/.exec(it.template);
  if(n) return `${n[1]} ב-${money}`;
  if(/נקוב/.test(it.template) || !it.template) return money;
  if(/אחוז|%/.test(it.template)) return (/שני/.test(it.template) ? 'השני ב-' : '') + p + '% הנחה';
  return it.template.replace(/\?/g,'').trim() + ' ' + money;
}
/* "מבצעי טו בשבט לצרכן מה 3.1 ועד 23.1" -> 3.1, 23.1 */
function siNoteDates(note){ const m = String(note).match(/\d{1,2}\.\d{1,2}/g); return m && m.length >= 2 ? [m[0], m[1]] : null; }
function siKind(t){ return siTiny(t).replace(/['"׳״]/g,'').split(' '); }
function siSimilarItem(title, items){
  const club = function(t){ return /^\s*לחברי\s*מועדון/.test(t); }, a = siKind(title);
  return items.find(function(x){
    if(club(title) !== club(x.title)) return false;
    const b = siKind(x.title);
    if(club(title)) return a.join(' ') === b.join(' ');
    if(a.length > 1 && b.length > 1) return a[0] === b[0] && a[1] === b[1];
    const s = a.length === 1 ? a[0] : b[0], o = a.length === 1 ? b[0] : a[0];
    return s.length >= 5 && (s.indexOf(o) === 0 || o.indexOf(s) === 0) && o.length >= 5;
  }) || null;
}
/* -> {line, todo} או null כשאין מה להוסיף */
function siLesson(it, hist){
  const old = hist && siSimilarItem(it.title, hist.items);
  if(!old) return null;
  const w = siWhy(old, hist), g = siGaps(old, hist).sort(function(a,b){ return b.days - a.days; })[0];
  const when = 'ב' + siMonthName(hist.asOf.slice(0,7)), name = siTiny(old.title);
  if(old.status === 'none') return {rank:1, line:`${when} ${name} לא נמכר אצלכם בכלל`, todo:'לוודא שהפעם הוא מגיע'};
  if(g) return {rank:0, line:`${when} ${name} לא נמכר אצלכם ${g.days} ימי מסחר ברצף, ${siDate(hist.days[g.from])} עד ${siDate(hist.days[g.to])}`, todo:'לוודא שיש מלאי לכל החודש'};
  if(old.status === 'weak' && old.sold < .75 * old.peers) return {rank:2, line:`${when} מכרתם ${old.sold} ${name}, סניפים דומים ${old.peers}`, todo:'לתת לו מקום בולט מהיום הראשון'};
  if(old.status === 'strong' || (old.peers && old.sold >= 1.3 * old.peers)) return {rank:3, line:`${when} ${name} היה חזק אצלכם: ${old.sold}, סניפים דומים ${old.peers}`, todo:'לשים אותו במקום הכי טוב'};
  return null;
}
/* מבצעים עם תאריכים משלהם: שורה אחת לכל טווח תאריכים */
function siDatedHtml(items, row){
  const by = {};
  items.forEach(function(i){ const k = siNoteDates(i.note).join('|'); (by[k] = by[k] || []).push(i); });
  return Object.keys(by).map(function(k){
    const d = k.split('|'), l = by[k];
    if(l.length === 1) return row(l[0], `המבצע רק מ-${d[0]} עד ${d[1]}`, `להעמיד לקראת ${d[0]}`);
    return `<div class="si-row si-still"><span><b>${l.length} מבצעים רק מ-${d[0]} עד ${d[1]}</b><span class="si-line">${l.map(function(i){ return esc(siTiny(i.title)); }).join(', ')}.</span><span class="si-line si-strongline">להעמיד לקראת ${d[0]}.</span></span></div>`;
  }).join('');
}
function siPlanHtml(){
  const plan = si.plan, name = siMonthName(plan.month);
  const started = siToday().slice(0,7) === plan.month;
  const chips = siFilterHtml(siSecList(plan.items.map(siSec)));
  const mine = plan.items.filter(function(i){ return !si.sec || siSec(i) === si.sec; });
  const shelf = siShelves(mine, siSec, function(i){
    return `<div class="si-tile si-ok"><span class="si-stood">${siImg(i)}</span><b>${esc(siTiny(i.title))}</b><span class="si-offer">${esc(siOffer(i))}</span></div>`; });
  const lessons = mine.map(function(i){ return {it:i, l:siLesson(i, si.hist)}; }).filter(function(x){ return x.l && (siIsDisplay(siSec(x.it)) || x.l.rank === 0); })
    .sort(function(a,b){ return siIsDisplay(siSec(b.it)) - siIsDisplay(siSec(a.it)) || a.l.rank - b.l.rank; });
  const showL = si.more.les ? lessons : lessons.slice(0, 5), restL = lessons.length - showL.length;
  const dated = mine.filter(function(i){ return siNoteDates(i.note); });
  const row = function(it, line, todo){ return `<div class="si-row si-still">${siPic(it)}<span><b>${esc(siTiny(it.title))}</b><span class="si-line">${esc(line)}.</span><span class="si-line si-strongline">${esc(todo)}.</span></span></div>`; };
  const min = (si.current && si.current.minTradingDays) || 5;
  return siHead(`המבצעים של ${name}`, `${esc(siBranchName() || '')}`) + siHeadlineHtml(si.hist, true) + chips + shelf
    + (lessons.length || dated.length ? `<h2>${started ? 'שימו לב' : 'להתכונן מראש'}</h2>` : '')
    + showL.map(function(x){ return row(x.it, x.l.line, x.l.todo); }).join('')
    + (restL ? `<button type="button" class="si-more" onclick="siShowMore('les')">עוד ${restL}</button>` : '')
    + siDatedHtml(dated, row)
    + (si.hist && si.hist.state === 'ok' ? siTopHtml(si.hist, plan) : '')
    + `<p class="si-sub" style="margin-top:26px">מה עובד אצלכם ומה כדאי לשנות יופיע כאן אחרי ${min} ימי מסחר${started && si.doc ? `. עד עכשיו עברו ${si.doc.tradingDays}` : ` של ${name}`}.</p>`;
}

function siMainHtml(){
  if(si.plan && (!si.doc || si.doc.state === 'collecting')) return siPlanHtml();
  const blocked = siBlocked('מה לעשות עכשיו');
  if(blocked) return blocked;
  const d = si.doc, head = siHead('מה לעשות עכשיו', `${esc(d.branch)}, נכון ל-${siDate(d.asOf)}`);
  if(d.state === 'collecting'){
    return head + `<p style="margin-top:18px">תחילת חודש, עוד אין מספיק ימים להשוות. ההמלצות יעלו אחרי ${(si.current && si.current.minTradingDays) || 5} ימי מסחר. עד עכשיו עברו ${d.tradingDays}.</p>`;
  }
  const stand = siStandNow();
  const every = d.items.map(function(it){ return {it:it, w:siWhy(it, d), p:siPending(it.code)}; });
  const chips = siFilterHtml(siSecList(every.map(function(x){ return stand[x.it.code]; })));
  const all = every.filter(function(x){ return !si.sec || stand[x.it.code] === si.sec; });
  const lost = function(x){ return (x.it.peers || 0) - x.it.sold; };
  const said = function(x){ const v = siVoteOf(d.asOf.slice(0,7), x.w.type + ':' + x.it.code); return !!v && v.vote === 'no'; };
  const act = all.filter(function(x){ return x.w.act && !x.p && (!said(x) || si.more.act); }).sort(function(a,b){ return (a.w.type === 'net') - (b.w.type === 'net') || lost(b) - lost(a); });
  const wait = all.filter(function(x){ return x.p; });
  const good = all.filter(function(x){ return !x.p && siIsDisplay(stand[x.it.code]) && (x.w.type === 'back' || x.w.type === 'up' || x.w.type === 'strong'); })
    .sort(function(a,b){ return (a.w.type === 'strong') - (b.w.type === 'strong') || b.it.sold - a.it.sold; });
  const show = si.more.act ? act : act.slice(0, SI_FIRST_ITEMS), rest = act.length - show.length;
  const showGood = si.more.good ? good : good.slice(0, SI_FIRST_ITEMS), restGood = good.length - showGood.length;
  return head + siHeadlineHtml(d, false) + chips
    + (act.length ? `<h2>לטפל עכשיו</h2><p class="si-sub" style="font-size:14px">כל נקודה היא יום מסחר. נקודה ריקה: לא נמכר.</p>${show.map(function(x){ return siCardHtml(x, stand); }).join('')}` : '<h2>אין מה לטפל כרגע</h2>')
    + (rest ? `<button type="button" class="si-more" onclick="siShowMore('act')">עוד ${rest}</button>` : '')
    + (wait.length ? `<h2>שיניתם, מחכים לתוצאה</h2>${wait.map(function(x){ return siRowHtml(x.it, siKindText(x.p.change, x.it.code) + ' ב-' + siDate(x.p.change.date) + '. ' + siWaitText(x.p.days), ''); }).join('')}` : '')
    + siTopHtml(d, null)
    + (good.length ? `<h2>הולך טוב אצלכם</h2>${showGood.map(function(x){ return siRowHtml(x.it, x.w.why, x.w.todo); }).join('')}` : '')
    + (restGood ? `<button type="button" class="si-more" onclick="siShowMore('good')">עוד ${restGood}</button>` : '')
    + (si.sec ? '' : '<h2>כל המבצעים</h2>') + siMapHtml(all, stand);
}
function siMapHtml(all, stand){
  const rank = function(x){ return x.w.act && !x.p ? 0 : x.w.type === 'ok' || x.w.type === 'ended' ? 2 : 1; };
  const tile = function(x){
    const c = x.w.act && !x.p ? 'bad' : ['strong','back','up'].indexOf(x.w.type) !== -1 ? 'good' : 'ok';
    const t = x.p ? 'שיניתם' : x.w.type === 'ended' ? 'הסתיים' : {bad:'לטפל', good:{strong:'חזק', back:'חזר', up:'מתחזק'}[x.w.type], ok:''}[c];
    return `<button type="button" class="si-tile si-${c}" onclick="siOpenItem('${esc(x.it.code)}')"><span class="si-stood">${siImg(x.it)}</span><b>${esc(siTiny(x.it.title))}</b><span>${t}</span></button>`;
  };
  return siShelves(all.slice().sort(function(a,b){ return rank(a) - rank(b); }), function(x){ return stand[x.it.code]; }, tile, function(x){ return x.w.act && !x.p; });
}
function siTodoText(w, sw){ return `${esc(w.todo)}${sw ? `, או להחליף עם ${esc(siTiny(sw.title))} מבמה 2 שחזק אצלכם` : ''}.`; }
function siTipHtml(it){
  const k = siWorkedFor(it);
  return k ? `<p class="si-tip">אצל ${esc(k.branch)} עבד: ${esc(siDidText(k))}. מ-${siPerDay(k.before, k.bDays)} ל-${siPerDay(k.after, k.aDays)} ביום.</p>` : '';
}
function siCardHtml(x, stand){
  const it = x.it, sw = x.w.type === 'place' ? siSwapFor(it, stand) : null;
  return `<article class="si-item">${siPic(it)}<div>
    <p class="si-name">${esc(it.title)}, ${esc(siSecName(stand[it.code]))}</p>
    <h3>${SI_LEAD[x.w.type]}</h3>
    <p>${esc(x.w.why)}.</p>
    ${siDots(it, si.doc)}
    <p class="si-todo">${siTodoText(x.w, sw)}</p>
    ${siMoreLine(it)}
    ${siTipHtml(it)}
    <button type="button" class="si-act" onclick="siOpenItem('${esc(it.code)}')">${siBranchEmail() ? 'סימון מה עשיתי' : 'פרטים'}</button>
    ${siVote(si.doc.asOf.slice(0,7), x.w.type + ':' + it.code, x.w.why)}
  </div></article>`;
}
function siRowHtml(it, line, todo){
  return `<button type="button" class="si-row" onclick="siOpenItem('${esc(it.code)}')">${siPic(it)}<span><b>${esc(siTiny(it.title))}</b>
    <span class="si-line">${esc(line)}.${todo ? ' ' + esc(todo) + '.' : ''}</span></span>${SI_ARROW}</button>`;
}
function siWaitText(days){ return days ? `עברו ${days} מתוך ${SI_MIN_AFTER_DAYS} ימי מסחר` : `תוצאה אחרי ${SI_MIN_AFTER_DAYS} ימי מסחר`; }

function siProductHtml(it){
  const stand = siStandNow()[it.code], f = si.form;
  const others = si.doc.items.filter(function(x){ return x.code !== it.code && siIsDisplay(siSec(x)); });
  const isPlain = /מחיר נקוב/.test(it.template);
  const sub = (isPlain && it.price ? it.price.toFixed(2) + ' ₪, ' : '') + siSecName(stand);
  const canMark = !!siBranchEmail() && si.current && si.month === si.current.month;
  const p = siPending(it.code), w = si.doc.state === 'ok' ? siWhy(it, si.doc) : null, sw = w && w.type === 'place' ? siSwapFor(it, siStandNow()) : null;
  const ready = f.kind && f.date && (f.kind !== 'swap' || f.withCode) && (f.kind !== 'move' || f.where) && !f.photoBusy && !si.saving;
  return `<button type="button" class="si-more" onclick="siCloseItem()">חזרה</button>
    <div class="si-top">${siPic(it)}<div>${siHead(esc(it.title), sub)}</div></div>
    ${w && w.type !== 'ok' ? `<p class="si-lead ${w.act ? '' : 'si-ok'}">${SI_LEAD[w.type]}</p>` : ''}
    ${w ? `<p style="margin-top:6px">${esc(w.why)}.</p>` : ''}
    ${w && w.todo ? `<p style="margin-top:8px;font-weight:500">${siTodoText(w, sw)}</p>` : ''}
    ${siTipHtml(it)}
    ${siDaysChart(it, si.doc)}
    ${p ? `<p style="margin-top:10px">שיניתם ב-${siDate(p.change.date)}: ${esc(siKindText(p.change, it.code))}. ${siWaitText(p.days)}.</p>` : ''}
    ${canMark ? `
    <fieldset style="margin:30px 0 0;padding:0;border:0"><legend style="padding:0 0 4px;font-size:20px">מה שיניתם?</legend>
      ${SI_KINDS.filter(function(k){ return siIsDisplay(stand) || k.id === 'more'; }).map(function(k){ return `<label class="si-opt"><input type="radio" name="si-kind" value="${k.id}" ${f.kind===k.id?'checked':''} onchange="siForm('kind','${k.id}')"><span>${k.label}</span></label>`; }).join('')}
    </fieldset>
    ${f.kind === 'swap' ? `<label class="si-field">עם איזה מוצר?<select onchange="siForm('withCode',this.value)"><option value="">בחירה</option>${others.map(function(o){
      return `<option value="${esc(o.code)}" ${f.withCode===o.code?'selected':''}>${esc(o.title)}</option>`; }).join('')}</select></label>` : ''}
    ${f.kind === 'move' ? `<label class="si-field">לאן?<select onchange="siForm('where',this.value)"><option value="">בחירה</option>${SI_PLACES.map(function(x){ return `<option ${f.where===x?'selected':''}>${x}</option>`; }).join('')}</select></label>` : ''}
    <label class="si-field">מתי?<input type="date" value="${esc(f.date)}" min="${si.month}-01" max="${siToday()}" onchange="siForm('date',this.value)"></label>
    ${f.kind ? `<div class="si-photo">${f.photo ? `<img src="${esc(siPhotoUrl(f.photo, 300))}" alt="התמונה שצירפתם"><button type="button" class="si-more" onclick="siForm('photo','')">הסרת התמונה</button>`
      : `<label class="si-act"><input type="file" accept="image/*" onchange="siAddPhoto(this)" ${f.photoBusy?'disabled':''}>${f.photoBusy ? 'מעלה תמונה...' : 'צירוף תמונה, לא חובה'}</label>`}</div>` : ''}
    <button type="button" class="si-save" ${ready?'':'disabled'} onclick="siSaveChange()">${si.saving ? 'שומר...' : 'שמירה'}</button>
    <p class="si-sub" style="margin-top:10px">אחרי ${SI_MIN_AFTER_DAYS} ימי מסחר תראו ב"מה עבד" אם זה עזר. אם כן, זה יוצג גם לסניפים אחרים, עם התמונה.</p>` : ''}
    ${siMoreTable(it)}
    <details class="si-det"><summary>מכר לפי ימים</summary><table class="si-table"><thead><tr><th scope="col">יום</th><th scope="col">נמכר</th></tr></thead><tbody>${si.doc.days.map(function(x, i){ return `<tr><th scope="row">${siDate(x)}</th><td>${it.d[i]}</td></tr>`; }).reverse().join('')}</tbody></table></details>`;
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
  if(f.kind === 'move' && f.where) rec.where = f.where;
  if(f.photo) rec.photo = f.photo;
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
  if(si.loading && !si.doc) return siBlocked('מה עבד');
  const prev = siPrevMonth(siToday().slice(0,7));
  const list = siStandChanges().filter(function(c){ return c.month === si.month || c.month === prev; });
  const head = siHead('מה עבד', 'השינויים שלכם, ומה שעבד לאחרים') + (list.length ? '<h2>השינויים שלכם</h2>' : '');
  if(!list.length) return head + '<p style="margin-top:18px">עוד לא סימנתם שינוי. נכנסים למוצר ב"מה לעשות" או ב"כל המבצעים" ומסמנים מה שיניתם.</p>' + siOthersHtml();
  return head + list.map(function(c){
    const doc = c.month === si.month ? si.doc : si.oldDocs[c.month];
    const codes = c.kind === 'swap' ? [c.code, c.withCode] : [c.code];
    return `<h3>${esc(c.title)}</h3>
      <div class="si-kv"><span>מה שיניתם</span><span>${esc(siKindText(c, c.code))}</span></div>
      <div class="si-kv"><span>מתי</span><span>${siDate(c.date)}</span></div>
      ${codes.map(function(code){ return siResultHtml(doc, code, c, codes.length > 1); }).join('')}
      ${siBranchEmail() ? `<button type="button" class="si-more" onclick="siDeleteChange('${esc(c.id)}')">מחיקה</button>` : ''}`;
  }).join('') + siOthersHtml();
}
function siResultHtml(doc, code, c, named){
  const title = c.code === code ? c.title : c.withTitle;
  const r = siResult(doc, code, c, siChangesOf(code, c.month));
  const pre = named ? `<p style="padding-top:12px;font-weight:500">${esc(title)}</p>` : '';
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
  const blocked = siBlocked('כמה נמכר מכל מבצע');
  if(blocked) return blocked;
  const d = si.doc, stand = siStandNow(), secs = siSecList(d.items.map(function(i){ return stand[i.code]; }));
  const chips = siFilterHtml(secs);
  const table = function(x){
    const rows = d.items.filter(function(i){ return stand[i.code] === x; })
      .sort(function(a,b){ return (a.score==null?9:a.score) - (b.score==null?9:b.score); });
    return `<table class="si-table"><thead><tr><th scope="col">${esc(siSecName(x))}</th><th scope="col">אתם</th><th scope="col">סניפים דומים</th></tr></thead><tbody>
      ${rows.map(function(i){ return `<tr class="${siIsWeak(i)?'si-w':''}"><th scope="row"><button type="button" class="si-more" onclick="siOpenItem('${esc(i.code)}')">${esc(i.title)}</button></th><td>${i.sold}</td><td>${i.peers==null?'':i.peers}</td></tr>`; }).join('')}</tbody></table>`;
  };
  return siHead('כמה נמכר מכל מבצע', `${siDate(d.days[0])} עד ${siDate(d.asOf)}. מהחלש לחזק`) + chips
    + secs.filter(function(x){ return !si.sec || si.sec === x; }).map(table).join('')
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
  const c = si.current || {}, names = si.current ? siBranchNames() : [], cur = siBranchName();
  const status = !si.current ? (si.loading ? 'טוען...' : 'הסקריפט היומי עוד לא כתב נתונים.')
    : `${siMonthName(c.month)}, נכון ל-${siDate(c.asOf)}. ` + ({
        ok:`נמצאו ${c.matched} מתוך ${c.stands} מבצעים בקובץ המכר.`,
        collecting:`נמצאו ${c.matched} מתוך ${c.stands} מבצעים. עברו ${c.tradingDays} ימי מסחר.`,
        mismatch:`רק ${c.matched} מתוך ${c.stands} קודים נמצאו בקובץ המכר, לכן לא מוצגות המלצות.`,
        sale:'חודש SALE, אין המלצות.', 'no-booklet':'לא נמצאה חוברת לחודש הזה.'}[c.state] || c.state);
  return `<div class="si-office">
    ${siIsInternalViewer() ? `${si.current && c.month !== siToday().slice(0,7) ? `<p>נתוני המכר האחרונים: ${siMonthName(c.month)}, נכון ל-${siDate(c.asOf)}.</p>` : `<p>${esc(status)}</p>`}
      ${si.plan && !si.doc ? `<p>מוצגים מבצעי ${siMonthName(si.plan.month)} מהחוברת: ${si.plan.items.length} מבצעים.</p>` : ''}
      ${!si.plan && (c.unmatchedCodes||[]).length ? `<p>קודים שלא נמצאו: ${esc(c.unmatchedCodes.join(', '))}</p>` : ''}
      ${si.example ? `<p>מוצגת דוגמה על נתוני ${siMonthName(c.lastDataMonth)}. <button type="button" class="si-more" style="font-size:15px" onclick="siExample(false)">חזרה</button></p>`
        : c.lastDataMonth && (c.lastDataMonth !== siToday().slice(0,7)) ? `<p><button type="button" class="si-more" style="font-size:15px" onclick="siExample(true)">דוגמה להמלצות, על נתוני ${siMonthName(c.lastDataMonth)}</button></p>` : ''}
      ${si.monthChanges ? `<p>שינויים שסומנו: ${si.monthChanges.n}, ב-${si.monthChanges.branches} סניפים.${si.monthChanges.yes + si.monthChanges.no ? ` תובנות: ${si.monthChanges.yes} נכון, ${si.monthChanges.no} לא נכון.` : ''}</p>` : ''}
      ${(c.shortages||[]).length && c.month === siToday().slice(0,7) ? `<p><b>חסר בהרבה סניפים:</b> ${c.shortages.map(function(x){ return `${esc(siTiny(x.title))} (${x.branches})`; }).join(', ')}.</p>` : ''}
      ${siCanOpen() ? `<p>${siOpen ? 'פתוח לסניפים.' : 'מוסתר מהסניפים.'} <button type="button" class="si-more" style="font-size:15px" onclick="siToggleOpen()">${siOpen ? 'הסתרה' : 'פתיחה לסניפים'}</button></p>` : ''}` : ''}
    ${names.length ? `<label>סניף<select onchange="siPick(this.value)">${names.map(function(n){ return `<option ${n===cur?'selected':''}>${esc(n)}</option>`; }).join('')}</select></label>` : ''}
  </div>`;
}
function siExample(on){ si.example = on; si.code = null; si.more = {}; renderContent(); }
function siPick(name){ si.pick = name; si.more = {}; si.code = null; renderContent(); }
