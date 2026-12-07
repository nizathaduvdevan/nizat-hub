/* ============================================================
   new-on-shelf.js
   ------------------------------------------------------------
   "חדש על המדף" · רכש.
   שלושה חלקים:
     1. viewNewOnShelf()        — פיד לסניפים: כל המוצרים החדשים
        שאושרו ב-14 הימים האחרונים (מחיקה בפועל דרך Firestore TTL
        על השדה expiresAt — יש להפעיל TTL policy בקונסולה על
        הקולקציה newOnShelf / השדה expiresAt, פעם אחת).
     2. מסך "ממתין לאישורך" (בראש אותו מסך, רק למאשרים —
        NOS_APPROVER_EMAILS): כל מה שהגיע מהמייל האוטומטי או מהעלאה
        ידנית נשמר קודם ב-newOnShelfPending ולא מוצג לסניפים. המאשר
        מתקן שיוך תמונות בגרירה (עכבר במחשב / לחיצה ארוכה וגרירה בטלפון,
        או לחיצה על תמונה ואז על הריבוע הנכון), ולוחץ "אשר ושלח PUSH".
        רק אז המוצרים עוברים ל-newOnShelf ויוצא פוש אחד לכל המכשירים.
     3. viewNewOnShelfUpload()  — מסך לצוות רכש: גוררים כמה קבצי
        .docx בבת אחת, המערכת מפענחת ומשייכת תמונות (AI Vision),
        מציגה preview, ו"שלח לאישור" שומר הכל כממתין לאישור.

   כל הקריאות לממתינים עוברות דרך ה-Cloud Function parse_new_on_shelf
   (mode: pending_list / pending_save / pending_approve), שבודקת בעצמה
   שהמשתמש הוא מאשר — הסניפים לא יכולים לקרוא את הממתינים בכלל.

   דורש: firebase-init.js (db, firebase.auth()) ו-
   firebase-storage-compat.js כבר טעונים לפני קובץ זה.
   נטען כמו שאר קבצי המודולים: <script src="new-on-shelf.js"></script>
   אחרי purchasing-promo-board.js.
============================================================ */

const NOS_CLOUD_FUNCTION_URL = "https://us-central1-nizat-hub.cloudfunctions.net/parse_new_on_shelf";
const NOS_ICON_BOX = '<path d="M21 8 12 3 3 8l9 5 9-5Z"/><path d="M3 8v8l9 5 9-5V8"/><path d="M12 13v8"/>';
/* מי רשאי לבדוק, לתקן ולאשר לפני שזה מגיע לסניפים (ולשלוח את הפוש).
   חייב להיות זהה ל-APPROVER_EMAILS ב-parse_new_on_shelf.py — השרת הוא
   שאוכף בפועל, הרשימה כאן רק מחליטה מה להציג. */
const NOS_APPROVER_EMAILS = ['eliran@nizat.co.il', 'yulia@nizat.co.il', 'ai@nizat.co.il'];

function nosIsApprover(){
  try {
    const u = firebase.auth().currentUser;
    const email = u && u.email ? String(u.email).trim().toLowerCase() : '';
    return NOS_APPROVER_EMAILS.indexOf(email) !== -1;
  } catch(e){ return false; }
}

function nosCallFunction(payload){
  return firebase.auth().currentUser.getIdToken()
    .then(idToken => fetch(NOS_CLOUD_FUNCTION_URL, {
      method:'POST',
      headers:{'Content-Type':'application/json','Authorization':'Bearer '+idToken},
      body: JSON.stringify(payload)
    }))
    .then(r => r.json());
}

function nosEsc(s){
  return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}

function nosInjectStyleOnce(){
  if(document.getElementById('nos-style')) return;
  const style = document.createElement('style');
  style.id = 'nos-style';
  style.textContent = `
    .nos-batch{background:var(--card,#fff); border:1px solid var(--gridline,#ddd); border-radius:12px; padding:16px 18px; margin-bottom:16px;}
    .nos-batch-head{display:flex; align-items:baseline; gap:10px; margin-bottom:12px; flex-wrap:wrap;}
    .nos-supplier{font-size:16px; font-weight:800; color:var(--brand,#4E7A3A);}
    .nos-date{font-size:13px; color:var(--muted,#888);}
    .nos-note{font-size:12.5px; color:var(--muted,#777); width:100%; font-style:italic;}
    .nos-grid{display:grid; grid-template-columns:repeat(auto-fill,minmax(180px,1fr)); gap:12px;}
    .nos-card{border:1px solid var(--gridline,#ddd); border-radius:10px; overflow:hidden; background:var(--bg,#f7f7f5);}
    .nos-card-img{width:100%; height:120px; object-fit:contain; background:#fff; display:block;}
    .nos-card-img-placeholder{width:100%; height:120px; background:#eee; display:flex; align-items:center; justify-content:center; color:var(--muted,#999); font-size:12px; text-align:center; padding:0 6px; box-sizing:border-box;}
    .nos-card-body{padding:8px 10px;}
    .nos-card-name{font-size:13px; font-weight:700; line-height:1.35; margin-bottom:4px;}
    .nos-card-meta{font-size:11.5px; color:var(--muted,#888); display:flex; flex-wrap:wrap; gap:4px 8px;}
    .nos-empty{text-align:center; color:var(--muted,#888); padding:40px 10px;}

    .nos-drop{border:2px dashed var(--gridline,#ddd); border-radius:12px; padding:32px 16px; text-align:center; cursor:pointer; margin-bottom:16px; background:var(--card,#fff);}
    .nos-drop.drag{border-color:var(--brand,#4E7A3A); background:rgba(78,122,58,.08);}
    .nos-drop-title{font-weight:800; font-size:15px; margin-bottom:4px;}
    .nos-drop-hint{font-size:12.5px; color:var(--muted,#888);}
    .nos-filelist{margin:0 0 16px; padding:0; list-style:none;}
    .nos-filelist li{display:flex; align-items:center; gap:8px; padding:8px 12px; border:1px solid var(--gridline,#ddd); border-radius:8px; margin-bottom:6px; font-size:13.5px; background:var(--card,#fff);}
    .nos-filelist button{margin-inline-start:auto; border:none; background:none; color:#B4611E; cursor:pointer; font-size:13px;}

    .nos-actions{display:flex; gap:12px; margin-bottom:16px; flex-wrap:wrap;}
    .nos-primary{background:var(--brand,#4E7A3A); color:#fff; border:none; border-radius:10px; padding:13px 22px; font-family:inherit; font-size:15px; font-weight:800; cursor:pointer;}
    .nos-primary:disabled{background:#B7C4AE; cursor:not-allowed;}
    .nos-secondary{background:var(--card,#fff); border:1px solid var(--gridline,#ddd); border-radius:10px; padding:13px 18px; font-family:inherit; font-size:14px; font-weight:600; cursor:pointer;}
    .nos-secondary:disabled{opacity:.5; cursor:not-allowed;}

    .nos-status{margin-bottom:16px; padding:12px 14px; border-radius:8px; font-size:13.5px; display:none; align-items:center; gap:10px; flex-wrap:wrap;}
    .nos-status.show{display:flex;}
    .nos-status.busy{background:#EAF1E4; color:#3D6B2E;}
    .nos-status.error{background:#FBECDD; color:#B4611E;}
    .nos-status.success{background:#E7F2E9; color:#3D7A4F; font-weight:700;}
    .nos-spinner{width:16px; height:16px; border:2.5px solid rgba(0,0,0,.15); border-top-color:currentColor; border-radius:50%; animation:nos-spin .8s linear infinite; flex-shrink:0;}
    @keyframes nos-spin{to{transform:rotate(360deg);}}

    .nos-preview-batch{border:1px solid var(--gridline,#ddd); border-radius:10px; padding:14px 16px; margin-bottom:14px; background:var(--card,#fff);}
    .nos-flag-row{color:#B4611E; font-size:12.5px; margin-top:4px;}
    .nos-unmatched{border:1px dashed #B4611E; border-radius:8px; padding:10px; margin-top:10px; background:#FBECDD; font-size:13px;}
    .nos-drag-hint{font-size:12.5px; color:var(--muted,#777); margin-bottom:12px; line-height:1.5;}
    .nos-unmatched-strip{display:flex; gap:8px; flex-wrap:wrap; margin-top:8px;}
    .nos-unmatched-slot{width:76px; height:76px; border-radius:8px; background:#fff; border:1px solid var(--gridline,#ddd); display:flex; align-items:center; justify-content:center; font-size:11px; color:var(--muted,#999); overflow:hidden; position:relative;}
    .nos-unmatched-slot img{width:100%; height:100%; object-fit:contain;}

    .nos-batch-actions{margin-inline-start:auto;}
    .nos-icon-btn{border:1px solid var(--gridline,#ddd); background:var(--card,#fff); border-radius:6px; padding:3px 8px; font-size:12px; cursor:pointer; color:var(--muted,#888); font-family:inherit;}
    .nos-icon-btn.danger{color:#B4611E; border-color:#F0C9A8;}
    .nos-card-wrap{position:relative;}
    .nos-card-del{position:absolute; top:4px; left:4px; background:rgba(255,255,255,.9); border:1px solid var(--gridline,#ddd); border-radius:50%; width:24px; height:24px; line-height:22px; text-align:center; cursor:pointer; font-size:12px; color:#B4611E; z-index:3;}
    .nos-img-actions{display:flex; gap:4px; padding:5px 10px 0;}
    .nos-img-actions button{flex:1; font-size:11px; padding:4px 4px; border:1px solid var(--gridline,#ddd); background:var(--card,#fff); border-radius:6px; cursor:pointer; color:var(--muted,#777); font-family:inherit;}
    .nos-img-wrap{position:relative;}
    .nos-zoom-btn{position:absolute; bottom:6px; left:6px; width:28px; height:28px; border-radius:50%; background:rgba(255,255,255,.9); border:1px solid var(--gridline,#ddd); display:flex; align-items:center; justify-content:center; cursor:pointer; color:var(--muted,#666); z-index:2;}
    .nos-site-note{font-size:11px; color:#3D6B2E; background:#EAF1E4; padding:3px 8px;}

    /* ---- מסך "ממתין לאישורך" ---- */
    .nos-review{border:2px solid #E0A458; background:#FFF8EE; border-radius:14px; padding:16px; margin-bottom:22px;}
    .nos-review-title{font-size:17px; font-weight:800; color:#9A5414; margin-bottom:4px; display:flex; align-items:center; gap:8px; flex-wrap:wrap;}
    .nos-review-sub{font-size:13px; color:#7A5530; margin-bottom:12px;}
    .nos-review-bar{position:sticky; top:0; z-index:20; display:flex; gap:10px; flex-wrap:wrap; align-items:center; background:#FFF8EE; padding:10px 0; margin-bottom:8px; border-bottom:1px solid #F0D9BA;}
    .nos-dirty{font-size:12.5px; color:#9A5414; font-weight:700;}
    .nos-pending-pill{display:inline-block; background:#E0A458; color:#fff; font-size:12px; font-weight:800; border-radius:999px; padding:2px 10px;}

    /* ---- גרירה (עכבר + מגע) ---- */
    .nos-draggable{cursor:grab; -webkit-user-select:none; user-select:none; -webkit-touch-callout:none; -webkit-user-drag:none;}
    .nos-dropzone{transition:outline-color .1s;}
    .nos-dropzone.drag-over{outline:3px dashed var(--brand,#4E7A3A); outline-offset:-3px; background:rgba(78,122,58,.08);}
    .nos-selected{outline:3px solid #E0A458 !important; outline-offset:-3px;}
    .nos-drag-source{opacity:.35;}
    .nos-ghost{position:fixed; z-index:99999; width:96px; height:96px; object-fit:contain; background:#fff; border:2px solid var(--brand,#4E7A3A); border-radius:10px; box-shadow:0 8px 24px rgba(0,0,0,.25); pointer-events:none; transform:translate(-50%,-60%) scale(1.05);}
    body.nos-dragging, body.nos-dragging *{cursor:grabbing !important;}
  `;
  document.head.appendChild(style);
}

/* ============================================================
   מנוע גרירה אחד למחשב ולטלפון (Pointer Events)
   ------------------------------------------------------------
   * מחשב: לוחצים על תמונה וגוררים לריבוע אחר.
   * טלפון: לחיצה ארוכה (חצי שנייה בערך) על תמונה, ואז גוררים —
     תנועה מהירה בלי המתנה ממשיכה לגלול את המסך כרגיל.
   * בנוסף, בלי גרירה בכלל: לחיצה על תמונה מסמנת אותה, ולחיצה על
     ריבוע אחר מחליפה ביניהן (הכי נוח בטלפון קטן).
   אלמנט שאפשר לגרור:  data-nos-drag="<key>"
   אלמנט שאפשר להפיל עליו: data-nos-drop="<key>"  (class nos-dropzone)
   ההחלטה מה קורה בהחלפה — בפונקציה שמועברת ל-nosDndBind.
============================================================ */
const nosDnd = {
  root:null, onSwap:null,
  pending:null,      // {key, el, x, y, pointerId, type, timer}
  active:null,       // {key, el, ghost, overEl}
  selectedKey:null,
  suppressClick:false,
  scrollTimer:null, lastY:0
};
const NOS_LONGPRESS_MS = 350;
const NOS_MOVE_CANCEL_PX = 10;

function nosDndBind(rootEl, onSwap){
  nosDnd.root = rootEl;
  nosDnd.onSwap = onSwap;
  nosDnd.selectedKey = null;
  if(rootEl.dataset.nosDndBound) return;
  rootEl.dataset.nosDndBound = '1';
  rootEl.addEventListener('pointerdown', nosDndPointerDown);
  rootEl.addEventListener('click', nosDndClick, true);
  rootEl.addEventListener('contextmenu', e => { if(e.target.closest('[data-nos-drag]')) e.preventDefault(); });
  rootEl.addEventListener('dragstart', e => { if(e.target.closest('[data-nos-drag]')) e.preventDefault(); });
}

/* מונע גלילה של הדף רק בזמן שגוררים בפועל (חייב להיות listener לא-passive) */
document.addEventListener('touchmove', function(e){
  if(nosDnd.active || (nosDnd.pending && nosDnd.pending.armed)) e.preventDefault();
}, {passive:false});

function nosDndPointerDown(e){
  if(e.button != null && e.button !== 0) return;
  if(e.target.closest('.nos-zoom-btn, .nos-card-del, button')) return;
  const el = e.target.closest('[data-nos-drag]');
  if(!el || !nosDnd.root.contains(el)) return;
  nosDndCancelPending();
  const p = {key: el.dataset.nosDrag, el, x: e.clientX, y: e.clientY, pointerId: e.pointerId, type: e.pointerType, armed:false, timer:null};
  nosDnd.pending = p;
  if(e.pointerType === 'mouse'){
    e.preventDefault(); // בלי סימון טקסט בזמן גרירה עם עכבר
  } else {
    p.timer = setTimeout(() => {
      if(nosDnd.pending !== p) return;
      p.armed = true;
      if(navigator.vibrate) try { navigator.vibrate(15); } catch(_){}
      nosDndStart(p.x, p.y);
    }, NOS_LONGPRESS_MS);
  }
  window.addEventListener('pointermove', nosDndPointerMove, {passive:false});
  window.addEventListener('pointerup', nosDndPointerUp);
  window.addEventListener('pointercancel', nosDndPointerCancel);
}

function nosDndPointerMove(e){
  const p = nosDnd.pending;
  if(nosDnd.active){
    e.preventDefault();
    nosDndMoveGhost(e.clientX, e.clientY);
    return;
  }
  if(!p) return;
  const dist = Math.hypot(e.clientX - p.x, e.clientY - p.y);
  if(p.type === 'mouse'){
    if(dist > 5) nosDndStart(e.clientX, e.clientY);
  } else {
    p.x = e.clientX; p.y = e.clientY;
    if(!p.armed && dist > NOS_MOVE_CANCEL_PX) nosDndCancelPending(); // המשתמש גולל — לא גרירה
  }
}

function nosDndStart(x, y){
  const p = nosDnd.pending;
  if(!p) return;
  const srcImg = p.el.tagName === 'IMG' ? p.el : p.el.querySelector('img');
  if(!srcImg){ nosDndCancelPending(); return; }
  const ghost = document.createElement('img');
  ghost.className = 'nos-ghost';
  ghost.src = srcImg.currentSrc || srcImg.src;
  document.body.appendChild(ghost);
  p.el.classList.add('nos-drag-source');
  document.body.classList.add('nos-dragging');
  nosDnd.active = {key: p.key, el: p.el, ghost, overEl:null};
  nosDnd.selectedKey = null;
  nosDndClearSelection();
  nosDndMoveGhost(x, y);
}

function nosDndMoveGhost(x, y){
  const a = nosDnd.active;
  if(!a) return;
  a.ghost.style.left = x + 'px';
  a.ghost.style.top = y + 'px';
  const under = document.elementFromPoint(x, y);
  const target = under ? under.closest('[data-nos-drop]') : null;
  const valid = target && nosDnd.root.contains(target) ? target : null;
  if(a.overEl !== valid){
    if(a.overEl) a.overEl.classList.remove('drag-over');
    if(valid) valid.classList.add('drag-over');
    a.overEl = valid;
  }
  /* גלילה אוטומטית כשמתקרבים לקצה המסך */
  nosDnd.lastY = y;
  const edge = 70;
  if(y < edge || y > window.innerHeight - edge){
    if(!nosDnd.scrollTimer){
      nosDnd.scrollTimer = setInterval(() => {
        if(!nosDnd.active){ clearInterval(nosDnd.scrollTimer); nosDnd.scrollTimer = null; return; }
        const yy = nosDnd.lastY;
        const step = yy < edge ? -14 : (yy > window.innerHeight - edge ? 14 : 0);
        if(!step){ clearInterval(nosDnd.scrollTimer); nosDnd.scrollTimer = null; return; }
        window.scrollBy(0, step);
        const sc = document.querySelector('.main, #main, .content, main');
        if(sc && sc.scrollHeight > sc.clientHeight) sc.scrollTop += step;
      }, 30);
    }
  }
}

function nosDndPointerUp(e){
  const a = nosDnd.active;
  if(a){
    const target = a.overEl;
    const fromKey = a.key;
    nosDndEndActive();
    nosDnd.suppressClick = true;
    setTimeout(() => { nosDnd.suppressClick = false; }, 350);
    if(target && target.dataset.nosDrop !== fromKey && nosDnd.onSwap){
      nosDnd.onSwap(fromKey, target.dataset.nosDrop);
    }
  }
  nosDndCancelPending();
}
function nosDndPointerCancel(){
  if(nosDnd.active) nosDndEndActive();
  nosDndCancelPending();
}

function nosDndEndActive(){
  const a = nosDnd.active;
  if(!a) return;
  if(a.ghost && a.ghost.parentNode) a.ghost.parentNode.removeChild(a.ghost);
  if(a.overEl) a.overEl.classList.remove('drag-over');
  if(a.el) a.el.classList.remove('nos-drag-source');
  document.body.classList.remove('nos-dragging');
  if(nosDnd.scrollTimer){ clearInterval(nosDnd.scrollTimer); nosDnd.scrollTimer = null; }
  nosDnd.active = null;
}

function nosDndCancelPending(){
  const p = nosDnd.pending;
  if(p && p.timer) clearTimeout(p.timer);
  nosDnd.pending = null;
  window.removeEventListener('pointermove', nosDndPointerMove);
  window.removeEventListener('pointerup', nosDndPointerUp);
  window.removeEventListener('pointercancel', nosDndPointerCancel);
}

/* לחיצה: מסמנת תמונה, ולחיצה על ריבוע אחר מחליפה */
function nosDndClick(e){
  if(nosDnd.suppressClick){ e.preventDefault(); e.stopPropagation(); return; }
  if(e.target.closest('.nos-zoom-btn, .nos-card-del, button')) return;
  const drop = e.target.closest('[data-nos-drop]');
  if(!drop || !nosDnd.root.contains(drop)) return;
  const dragEl = e.target.closest('[data-nos-drag]');
  if(nosDnd.selectedKey){
    const from = nosDnd.selectedKey;
    nosDnd.selectedKey = null;
    nosDndClearSelection();
    if(drop.dataset.nosDrop !== from && nosDnd.onSwap) nosDnd.onSwap(from, drop.dataset.nosDrop);
    return;
  }
  if(dragEl){
    nosDnd.selectedKey = dragEl.dataset.nosDrag;
    dragEl.classList.add('nos-selected');
    toast('נבחרה תמונה — לחצו על הריבוע שאליו היא שייכת');
  }
}
function nosDndClearSelection(){
  if(!nosDnd.root) return;
  nosDnd.root.querySelectorAll('.nos-selected').forEach(el => el.classList.remove('nos-selected'));
}

/* ============================================================
   מסך 1: פיד לסניפים (+ "ממתין לאישורך" למאשרים)
============================================================ */
let nosFeedItems = null;
let nosFeedLoaded = false;
let nosCatWaiting = false;

function viewNewOnShelf(){
  nosInjectStyleOnce();
  setTimeout(nosLoadFeed, 0);
  setTimeout(nosLoadPending, 0);
  return `
    <div class="page-head">
      <h1>${icon('cart')} חדש על המדף</h1>
      <p>מוצרים חדשים שנכנסו למדף · רכש · 14 הימים האחרונים</p>
    </div>
    <div id="nos-review-root"></div>
    <div id="nos-feed-root"><div class="nos-empty">טוען...</div></div>
  `;
}

function nosLoadFeed(){
  const root = document.getElementById('nos-feed-root');
  if(!root) return;
  db.collection('newOnShelf').orderBy('createdAt','desc').get()
    .then(snap => {
      nosFeedItems = [];
      snap.forEach(doc => nosFeedItems.push(Object.assign({id:doc.id}, doc.data())));
      nosFeedLoaded = true;
      nosRenderFeed();
    })
    .catch(err => {
      console.error('nosLoadFeed failed', err);
      root.innerHTML = `<div class="nos-empty">שגיאה בטעינת הנתונים: ${nosEsc(err.message)}</div>`;
    });
}

function nosRenderFeed(){
  const root = document.getElementById('nos-feed-root');
  if(!root) return;
  if(!nosFeedItems || !nosFeedItems.length){
    root.innerHTML = `<div class="nos-empty">אין כרגע מוצרים חדשים על המדף.</div>`;
    return;
  }
  const isAdmin = typeof canManageDepartment === 'function' && canManageDepartment('purchasing');
  /* קיבוץ לפי batchId (קובץ/ספק+תאריך שהועלה יחד), שמירה על סדר מהחדש לישן */
  const batches = [];
  const byId = {};
  nosFeedItems.forEach(item => {
    if(!byId[item.batchId]){
      byId[item.batchId] = { batchId:item.batchId, supplier:item.supplier, dateText:item.dateText, note:item.note, products:[] };
      batches.push(byId[item.batchId]);
    }
    byId[item.batchId].products.push(item);
  });

  nosEnsureCatalog(nosRenderFeed);
  const pendingStudio = isAdmin && nosFeedItems.some(i => /הרצל/.test(i.supplier||'') && i.imageUrl && !i.imageUrlOriginal && !i.studioReverted);
  root.innerHTML = `
    ${pendingStudio ? `<div class="nos-flag-row" style="display:flex;gap:10px;align-items:center;justify-content:space-between;flex-wrap:wrap;">
      <span>יש תמונות של הרצל שעוד לא עברו עיבוד סטודיו.</span>
      <button class="nos-icon-btn" onclick="nosRunStudioBackfill(this)">✨ עיבוד תמונות הרצל</button></div>` : ''}
    <input type="file" id="nosImageUploadInput" accept="image/*" style="display:none" onchange="nosImageFileSelected(this.files[0])">
    ${batches.map(b => `
    <div class="nos-batch">
      <div class="nos-batch-head">
        <span class="nos-supplier">${nosEsc(b.supplier||'ספק')}</span>
        <span class="nos-date">${nosEsc(b.dateText||'')}</span>
        ${b.note ? `<span class="nos-note">${nosEsc(b.note)}</span>` : ''}
        ${isAdmin ? `<span class="nos-batch-actions"><button class="nos-icon-btn danger" onclick="nosDeleteBatch('${b.batchId}')">🗑 מחק ספק זה</button></span>` : ''}
      </div>
      ${lastUpdatedHtmlForList(b.products)}
      <div class="nos-grid">
        ${b.products.map(p => nosProductCard(p, isAdmin)).join('')}
      </div>
    </div>
  `).join('')}`;
}

/* הקטלוג (תמונות מהאתר) נטען פעם אחת, ואז מציירים שוב */
function nosEnsureCatalog(rerender){
  if(typeof catEnsureLoaded === 'function' && typeof cat !== 'undefined' && !cat.list.length && !nosCatWaiting){
    nosCatWaiting = true;
    catEnsureLoaded();
    setTimeout(function(){ nosCatWaiting = false; if(cat.list.length) rerender(); }, 2500);
  }
}

/* ---------- תמונות: תמונה מהאתר > תמונת "סטודיו" > שיפור עדין ----------
   1. אם המוצר כבר עלה לאתר (העובדת במחסן מצלמת אותו בצורה מקצועית), הקטלוג
      באפליקציה (product-catalog.js) מכיר את קוד הפריט ואת התמונה מהאתר —
      מציגים אותה אוטומטית במקום הצילום שהגיע במייל.
   2. תמונות של הרצל (צילומי טלפון) עוברות בשרת עיבוד "סטודיו" חינמי
      (studio_image.py ב-Cloud Functions): הגדלה, הסרת רקע, רקע לבן וצל.
      המקור נשמר ב-imageUrlOriginal, וצוות רכש יכול להחזיר אליו.
   3. כל השאר: שיפור עדין ב-Cloudinary (בהירות/חידוד/הגדלה לתמונות קטנות),
      עם ירידה אוטומטית לשלב הקודם אם משהו לא נתמך — תמונה אף פעם לא נשברת. */
const NOS_IMG_ENHANCE = [
  '',                                                                         // 0 — מקור
  'e_improve/e_sharpen:70/c_limit,w_1000/q_auto:good/f_auto',                 // 1 — שיפור
  'if_w_lt_700/e_upscale/if_end/e_improve/e_sharpen:70/c_limit,w_1000/q_auto:good/f_auto' // 2 — + הגדלה
];
function nosImgUrl(url, level){
  if(!url || !level || url.indexOf('res.cloudinary.com') === -1 || url.indexOf('/upload/') === -1) return url;
  return url.replace('/upload/', '/upload/' + NOS_IMG_ENHANCE[level] + '/');
}
/* <img> עם ירידה הדרגתית לשלב הקודם אם משהו נכשל. top=0 → המקור כמו שהוא. */
function nosImgAttrs(url, top){
  top = (top == null) ? 2 : top;
  return `src="${nosImgUrl(url, top)}" data-orig="${url}" data-level="${top}" onerror="nosImgFallback(this)"`;
}
function nosImgFallback(img){
  const level = parseInt(img.dataset.level || '0', 10) - 1;
  if(level < 0){ img.onerror = null; return; }
  img.dataset.level = String(level);
  img.src = nosImgUrl(img.dataset.orig, level);
}
/* תמונה מקצועית מהאתר לפי קוד הפריט (מהקטלוג), או null */
function nosSiteImage(p){
  if(!p || !p.code || typeof cat === 'undefined' || !cat.byCode || typeof catKey !== 'function') return null;
  const c = cat.byCode[catKey(p.code)] || cat.byCode[String(p.code)];
  /* מוצר שעלה לאתר עוד בלי צילום — האתר מציג במקומו את לוגו היצרן
     (productsimages/mfrimages/...). זה לא צילום מוצר, אז לא מחליפים. */
  if(!c || !c.img || /mfrimages/i.test(c.img) || typeof catImageUrl !== 'function') return null;
  return catImageUrl(c);
}
/* איזו תמונה להציג למוצר: {url, level, kind: 'site'|'studio'|'photo'} */
function nosDisplayImage(p){
  const site = nosSiteImage(p);
  if(site) return {url: site, level: 0, kind: 'site'};
  if(!p.imageUrl) return null;
  if(p.imageUrlOriginal) return {url: p.imageUrl, level: 0, kind: 'studio'};
  return {url: p.imageUrl, level: 2, kind: 'photo'};
}
function nosOpenImageModal(url, level, originalUrl){
  document.getElementById('modal-body').innerHTML = `
    <div style="text-align:center;">
      <img ${nosImgAttrs(url, level == null ? 2 : level)} style="max-width:100%; max-height:70vh; border-radius:8px;">
      ${originalUrl ? `<div style="margin-top:10px;"><a href="${originalUrl}" target="_blank" rel="noopener" style="font-size:13px;color:var(--text-secondary);">📷 הצילום המקורי שהתקבל</a></div>` : ''}
    </div>
    <div class="modal-actions"><button class="btn-secondary" onclick="closeModal()">סגירה</button></div>
  `;
  document.getElementById('modal-overlay').classList.add('open');
}

function nosProductCard(p, isAdmin){
  const di = nosDisplayImage(p);
  const origForZoom = di && di.kind !== 'photo' ? (p.imageUrlOriginal || p.imageUrl || '') : '';
  const img = di
    ? `<div class="nos-img-wrap">
         <img class="nos-card-img" ${nosImgAttrs(di.url, di.level)} alt="${nosEsc(p.name||'')}" loading="lazy">
         <div class="nos-zoom-btn" title="הגדל תמונה" onclick="nosOpenImageModal('${di.url}', ${di.level}, '${origForZoom}')">${icon('search')}</div>
       </div>`
    : `<div class="nos-card-img-placeholder">אין תמונה</div>`;
  const extraFields = Object.keys(p.fields||{})
    .filter(k => ['קוד','שם המוצר'].indexOf(k) === -1)
    .map(k => `<span>${nosEsc(k)}: ${nosEsc(p.fields[k])}</span>`)
    .join('');
  return `
    <div class="nos-card-wrap">
      ${isAdmin ? `<div class="nos-card-del" title="מחק מוצר" onclick="nosDeleteProduct('${p.id}')">✕</div>` : ''}
      <div class="nos-card">
        ${img}
        ${isAdmin ? `
          <div class="nos-img-actions">
            <button onclick="nosTriggerImageUpload('${p.id}')">📷 החלף</button>
            ${p.imageUrl ? `<button onclick="nosDeleteImage('${p.id}')">מחק תמונה</button>` : ''}
            ${p.imageUrlOriginal ? `<button onclick="nosRevertStudio('${p.id}')" title="ביטול עיבוד הסטודיו">↩️ למקור</button>` : ''}
          </div>
        ` : ''}
        <div class="nos-card-body">
          <div class="nos-card-name">${nosEsc(p.name||'(ללא שם)')}</div>
          <div class="nos-card-meta">
            ${p.code ? `<span>קוד: ${nosEsc(p.code)}</span>` : ''}
            ${extraFields}
          </div>
        </div>
      </div>
    </div>
  `;
}

/* ---------- Admin management (פיד שכבר אושר): delete product / batch, replace / remove image ---------- */

/* ביטול עיבוד ה"סטודיו" לתמונה אחת — חוזרים לצילום המקורי */
function nosRevertStudio(docId){
  const item = (nosFeedItems||[]).find(i => i.id === docId);
  if(!item || !item.imageUrlOriginal) return;
  db.collection('newOnShelf').doc(docId).update({
    imageUrl: item.imageUrlOriginal, imageUrlOriginal: null, studioReverted: true,
    updatedAt: firebase.firestore.FieldValue.serverTimestamp()
  }).then(() => { toast('הוחזר לצילום המקורי'); nosLoadFeed(); })
    .catch(err => toast('שגיאה: ' + err.message));
}

/* עיבוד "סטודיו" לתמונות הרצל שכבר פורסמו (לפני שהעיבוד האוטומטי הופעל) */
function nosRunStudioBackfill(btn){
  if(btn){ btn.disabled = true; btn.textContent = 'מעבד תמונות… (עד כמה דקות)'; }
  nosCallFunction({mode:'studio_backfill'})
    .then(res => {
      if(btn){ btn.disabled = false; btn.textContent = '✨ עיבוד תמונות הרצל'; }
      if(res.error){ toast('שגיאה: ' + res.error); return; }
      toast(`עובדו ${res.processed} תמונות${res.failed ? `, ${res.failed} נכשלו` : ''}${res.remaining ? ` · נשארו ${res.remaining} — לחצו שוב` : ''}`);
      nosLoadFeed();
    })
    .catch(err => {
      if(btn){ btn.disabled = false; btn.textContent = '✨ עיבוד תמונות הרצל'; }
      toast('שגיאה בתקשורת עם השרת: ' + err.message);
    });
}

function nosDeleteProduct(docId){
  if(!confirm('למחוק את המוצר הזה? הפעולה בלתי הפיכה.')) return;
  db.collection('newOnShelf').doc(docId).delete()
    .then(() => { toast('נמחק'); nosLoadFeed(); })
    .catch(err => toast('שגיאה במחיקה: ' + err.message));
}

function nosDeleteBatch(batchId){
  const items = nosFeedItems.filter(i => i.batchId === batchId);
  if(!confirm(`למחוק את כל ${items.length} המוצרים של הספק הזה? הפעולה בלתי הפיכה.`)) return;
  const batch = db.batch();
  items.forEach(i => batch.delete(db.collection('newOnShelf').doc(i.id)));
  batch.commit()
    .then(() => { toast('נמחק'); nosLoadFeed(); })
    .catch(err => toast('שגיאה במחיקה: ' + err.message));
}

let nosImageUploadTargetId = null;
function nosTriggerImageUpload(docId){
  nosImageUploadTargetId = docId;
  document.getElementById('nosImageUploadInput').click();
}

function nosImageFileSelected(file){
  if(!file || !nosImageUploadTargetId) return;
  const docId = nosImageUploadTargetId;
  toast('מעלה תמונה...');
  uploadFileToCloudinary(file)
    .then(result => db.collection('newOnShelf').doc(docId).update({imageUrl: result.secure_url, updatedAt: firebase.firestore.FieldValue.serverTimestamp()}))
    .then(() => { toast('התמונה עודכנה'); nosLoadFeed(); })
    .catch(err => toast('שגיאה בהעלאה: ' + err.message))
    .finally(() => { nosImageUploadTargetId = null; const inp = document.getElementById('nosImageUploadInput'); if(inp) inp.value = ''; });
}

function nosDeleteImage(docId){
  if(!confirm('למחוק את התמונה של המוצר הזה?')) return;
  db.collection('newOnShelf').doc(docId).update({imageUrl: null, updatedAt: firebase.firestore.FieldValue.serverTimestamp()})
    .then(() => { toast('התמונה הוסרה'); nosLoadFeed(); })
    .catch(err => toast('שגיאה: ' + err.message));
}

/* ============================================================
   "ממתין לאישורך" — בדיקה, תיקון שיוך תמונות, אישור ושליחת PUSH
============================================================ */
let nosReview = { items:[], deletedIds:[], dirty:false, busy:false, loaded:false };

function nosLoadPending(){
  const root = document.getElementById('nos-review-root');
  if(!root || !nosIsApprover()) return;
  root.innerHTML = `<div class="nos-review"><div class="nos-review-sub"><span class="nos-spinner" style="display:inline-block;vertical-align:middle;"></span> בודק אם יש עדכונים שממתינים לאישור...</div></div>`;
  nosCallFunction({mode:'pending_list'})
    .then(res => {
      if(res.error){ root.innerHTML = `<div class="nos-review"><div class="nos-flag-row">⚠️ ${nosEsc(res.error)}</div></div>`; return; }
      nosReview = { items: res.items || [], deletedIds:[], dirty:false, busy:false, loaded:true };
      nosRenderReview();
    })
    .catch(err => {
      root.innerHTML = `<div class="nos-review"><div class="nos-flag-row">⚠️ שגיאה בטעינת הממתינים לאישור: ${nosEsc(err.message)}</div></div>`;
    });
}

function nosReviewProductsCount(){
  return nosReview.items.filter(i => !i.unmatched).length;
}

function nosRenderReview(){
  const root = document.getElementById('nos-review-root');
  if(!root) return;
  if(!nosReview.items.length){
    root.innerHTML = '';
    return;
  }
  nosEnsureCatalog(nosRenderReview);
  /* קיבוץ לפי ספק/קובץ */
  const batches = [];
  const byId = {};
  nosReview.items.forEach(item => {
    if(!byId[item.batchId]){
      byId[item.batchId] = { batchId:item.batchId, supplier:item.supplier, dateText:item.dateText, note:item.note, fileName:item.sourceFileName, products:[], unmatched:[] };
      batches.push(byId[item.batchId]);
    }
    (item.unmatched ? byId[item.batchId].unmatched : byId[item.batchId].products).push(item);
  });

  const nProducts = nosReviewProductsCount();
  const nNoImage = nosReview.items.filter(i => !i.unmatched && !i.imageUrl).length;
  const nLeftover = nosReview.items.filter(i => i.unmatched && i.imageUrl).length;
  const scrollY = window.scrollY;

  root.innerHTML = `
    <div class="nos-review" id="nosReviewBox">
      <div class="nos-review-title">⏳ ממתין לאישורך <span class="nos-pending-pill">${nProducts} מוצרים · ${batches.length} ספקים</span></div>
      <div class="nos-review-sub">הסניפים עוד לא רואים את זה ולא נשלח פוש. בדקו שכל תמונה בריבוע הנכון, ואז "אשר ושלח PUSH".</div>
      <div class="nos-drag-hint">
        💡 <b>במחשב:</b> גוררים תמונה עם העכבר לריבוע הנכון.
        <b>בטלפון:</b> לחיצה ארוכה על התמונה ואז גוררים.
        <b>או בלי לגרור:</b> לוחצים על תמונה ואז על הריבוע שאליו היא שייכת.
        אם בריבוע היעד כבר יש תמונה — שתי התמונות מתחלפות, שום תמונה לא נמחקת.
      </div>
      <div class="nos-review-bar">
        <button class="nos-primary" id="nosApproveBtn" onclick="nosApprovePending()" ${nosReview.busy ? 'disabled' : ''}>✅ אשר ושלח PUSH</button>
        <button class="nos-secondary" onclick="nosSavePending()" ${nosReview.busy || !nosReview.dirty ? 'disabled' : ''}>💾 שמור טיוטה</button>
        <button class="nos-secondary" onclick="nosReloadPending()" ${nosReview.busy ? 'disabled' : ''}>🔄 רענון</button>
        ${nosReview.dirty ? `<span class="nos-dirty">● יש שינויים שלא נשמרו</span>` : ''}
        ${nNoImage ? `<span class="nos-flag-row" style="margin:0;">${nNoImage} מוצרים בלי תמונה</span>` : ''}
        ${nLeftover ? `<span class="nos-flag-row" style="margin:0;">${nLeftover} תמונות לא משויכות</span>` : ''}
      </div>
      <div class="nos-status" id="nosReviewStatus"></div>
      <input type="file" id="nosReviewUploadInput" accept="image/*" style="display:none" onchange="nosReviewImageFileSelected(this.files[0])">
      ${batches.map(b => `
        <div class="nos-preview-batch">
          <div class="nos-batch-head">
            <span class="nos-supplier">${nosEsc(b.supplier||'(ספק לא זוהה)')}</span>
            <span class="nos-date">${nosEsc(b.dateText||'')}</span>
            ${b.note ? `<span class="nos-note">${nosEsc(b.note)}</span>` : ''}
            <span class="nos-batch-actions"><button class="nos-icon-btn danger" onclick="nosReviewDeleteBatch('${b.batchId}')">🗑 הסר ספק זה</button></span>
          </div>
          <div class="nos-grid">
            ${b.products.map(p => nosReviewCard(p)).join('')}
          </div>
          ${b.unmatched.length ? `
            <div class="nos-unmatched">
              ⚠ תמונות שלא שויכו בוודאות — גררו כל אחת לריבוע הנכון. תמונה שתישאר כאן <b>לא תפורסם</b> לסניפים.
              <div class="nos-unmatched-strip">
                ${b.unmatched.map(u => nosReviewUnmatchedSlot(u)).join('')}
              </div>
            </div>` : ''}
        </div>
      `).join('')}
    </div>
  `;
  window.scrollTo(0, scrollY);
  nosDndBind(document.getElementById('nosReviewBox'), nosReviewSwap);
}

function nosReviewCard(p){
  const level = p.imageUrlOriginal ? 0 : 2;
  const site = nosSiteImage(p);
  const extraFields = Object.keys(p.fields||{})
    .filter(k => ['קוד','שם המוצר'].indexOf(k) === -1)
    .map(k => `<span>${nosEsc(k)}: ${nosEsc(p.fields[k])}</span>`)
    .join('');
  const img = p.imageUrl
    ? `<div class="nos-img-wrap nos-dropzone" data-nos-drop="${p.id}">
         <img class="nos-card-img nos-draggable" data-nos-drag="${p.id}" draggable="false" ${nosImgAttrs(p.imageUrl, level)} alt="${nosEsc(p.name||'')}">
         <div class="nos-zoom-btn" title="הגדל תמונה" onclick="nosOpenImageModal('${p.imageUrl}', ${level}, '${p.imageUrlOriginal||''}')">${icon('search')}</div>
       </div>`
    : `<div class="nos-card-img-placeholder nos-dropzone" data-nos-drop="${p.id}">אין תמונה<br>גררו / לחצו לכאן</div>`;
  return `
    <div class="nos-card-wrap">
      <div class="nos-card-del" title="הסר מוצר זה מהעדכון" onclick="nosReviewDelete('${p.id}')">✕</div>
      <div class="nos-card">
        ${img}
        ${site ? `<div class="nos-site-note">🌐 כבר באתר — לסניפים תוצג תמונת האתר</div>` : ''}
        <div class="nos-img-actions">
          <button onclick="nosReviewTriggerUpload('${p.id}')">📷 העלה תמונה</button>
          ${p.imageUrl ? `<button onclick="nosReviewToUnmatched('${p.id}')" title="מוציא את התמונה מהריבוע אל התמונות הלא משויכות">⤵ הוצא תמונה</button>` : ''}
        </div>
        <div class="nos-card-body">
          <div class="nos-card-name">${nosEsc(p.name||'(ללא שם)')}</div>
          <div class="nos-card-meta">
            ${p.code ? `<span>קוד: ${nosEsc(p.code)}</span>` : ''}
            ${extraFields}
          </div>
        </div>
      </div>
    </div>
  `;
}

function nosReviewUnmatchedSlot(u){
  if(!u.imageUrl){
    return `<div class="nos-unmatched-slot nos-dropzone" data-nos-drop="${u.id}">ריק</div>`;
  }
  const level = u.imageUrlOriginal ? 0 : 2;
  return `<div class="nos-unmatched-slot nos-dropzone" data-nos-drop="${u.id}">
      <img class="nos-draggable" data-nos-drag="${u.id}" draggable="false" ${nosImgAttrs(u.imageUrl, level)} ondblclick="nosOpenImageModal('${u.imageUrl}', ${level})" title="גררו לריבוע המוצר, או לחצו פעמיים להגדלה">
    </div>`;
}

function nosReviewFind(id){
  return nosReview.items.find(i => i.id === id);
}

/* החלפה בין שני ריבועים (מוצר↔מוצר, לא משויך↔מוצר). התמונה עוברת יחד
   עם המקור של עיבוד ה"סטודיו" שלה. אם היעד ריק — זו פשוט העברה. */
function nosReviewSwap(fromId, toId){
  const a = nosReviewFind(fromId);
  const b = nosReviewFind(toId);
  if(!a || !b || a === b) return;
  const tmpUrl = a.imageUrl, tmpOrig = a.imageUrlOriginal;
  a.imageUrl = b.imageUrl || null;
  a.imageUrlOriginal = b.imageUrlOriginal || null;
  b.imageUrl = tmpUrl || null;
  b.imageUrlOriginal = tmpOrig || null;
  nosReview.dirty = true;
  nosRenderReview();
  toast(a.imageUrl ? 'התמונות הוחלפו' : 'התמונה הועברה');
}

/* "הוצא תמונה": מעביר את התמונה לרצועת הלא-משויכות של אותו ספק
   (לריבוע ריק שם, או לריבוע חדש) — לא נמחקת. */
function nosReviewToUnmatched(id){
  const p = nosReviewFind(id);
  if(!p || !p.imageUrl) return;
  let slot = nosReview.items.find(i => i.unmatched && i.batchId === p.batchId && !i.imageUrl);
  if(!slot){
    /* אין ריבוע ריק — יוצרים ריבוע מקומי. הוא לא נשמר בשרת (לא קיים שם),
       וממילא תמונות לא משויכות לא מתפרסמות. */
    slot = { id:'local_' + Date.now() + '_' + Math.floor(Math.random()*1000), batchId:p.batchId, supplier:p.supplier, dateText:p.dateText, note:p.note,
             unmatched:true, imageUrl:null, imageUrlOriginal:null, name:'(תמונה ללא שיוך ודאי)', fields:{}, order:9999, local:true };
    nosReview.items.push(slot);
  }
  nosReviewSwap(p.id, slot.id);
}

function nosReviewDelete(id){
  const p = nosReviewFind(id);
  if(!p) return;
  if(!confirm(`להסיר את "${p.name||'המוצר'}" מהעדכון? הוא לא יפורסם לסניפים.`)) return;
  nosReview.items = nosReview.items.filter(i => i.id !== id);
  if(!p.local) nosReview.deletedIds.push(id);
  /* התמונה שלו לא נעלמת — עוברת ללא משויכות, אולי היא שייכת למוצר אחר */
  if(p.imageUrl){
    nosReview.items.push({ id:'local_' + Date.now(), batchId:p.batchId, supplier:p.supplier, dateText:p.dateText, note:p.note,
      unmatched:true, imageUrl:p.imageUrl, imageUrlOriginal:p.imageUrlOriginal, name:'(תמונה ללא שיוך ודאי)', fields:{}, order:9999, local:true });
  }
  nosReview.dirty = true;
  nosRenderReview();
}

function nosReviewDeleteBatch(batchId){
  const items = nosReview.items.filter(i => i.batchId === batchId);
  const n = items.filter(i => !i.unmatched).length;
  if(!confirm(`להסיר את כל ${n} המוצרים של הספק הזה מהעדכון? הם לא יפורסמו לסניפים.`)) return;
  items.forEach(i => { if(!i.local) nosReview.deletedIds.push(i.id); });
  nosReview.items = nosReview.items.filter(i => i.batchId !== batchId);
  nosReview.dirty = true;
  nosRenderReview();
}

let nosReviewUploadTargetId = null;
function nosReviewTriggerUpload(id){
  nosReviewUploadTargetId = id;
  document.getElementById('nosReviewUploadInput').click();
}
function nosReviewImageFileSelected(file){
  const id = nosReviewUploadTargetId;
  nosReviewUploadTargetId = null;
  const inp = document.getElementById('nosReviewUploadInput');
  if(!file || !id) return;
  const p = nosReviewFind(id);
  if(!p) return;
  toast('מעלה תמונה...');
  uploadFileToCloudinary(file)
    .then(result => {
      /* תמונה קודמת (אם הייתה) עוברת ללא משויכות ולא נמחקת */
      if(p.imageUrl) nosReviewToUnmatched(p.id);
      p.imageUrl = result.secure_url;
      p.imageUrlOriginal = null;
      nosReview.dirty = true;
      nosRenderReview();
      toast('התמונה הועלתה');
    })
    .catch(err => toast('שגיאה בהעלאה: ' + err.message))
    .finally(() => { if(inp) inp.value = ''; });
}

function nosReviewPayloadItems(){
  return nosReview.items
    .filter(i => !i.local)
    .map(i => ({id: i.id, imageUrl: i.imageUrl || null, imageUrlOriginal: i.imageUrlOriginal || null}));
}

function nosReviewSetStatus(kind, text){
  const el = document.getElementById('nosReviewStatus');
  if(!el) return;
  el.className = 'nos-status show ' + kind;
  el.innerHTML = (kind==='busy' ? '<span class="nos-spinner"></span>' : (kind==='success' ? '✅ ' : '⚠️ ')) + text;
}

function nosSavePending(){
  if(nosReview.busy) return;
  nosReview.busy = true;
  nosRenderReview();
  nosReviewSetStatus('busy', 'שומר טיוטה...');
  nosCallFunction({mode:'pending_save', items: nosReviewPayloadItems(), deletedIds: nosReview.deletedIds})
    .then(res => {
      nosReview.busy = false;
      if(res.error){ nosRenderReview(); nosReviewSetStatus('error', 'שגיאה: ' + nosEsc(res.error)); return; }
      nosReview.dirty = false;
      nosReview.deletedIds = [];
      nosRenderReview();
      toast('הטיוטה נשמרה — אפשר להמשיך גם ממכשיר אחר');
    })
    .catch(err => { nosReview.busy = false; nosRenderReview(); nosReviewSetStatus('error', 'שגיאה בתקשורת עם השרת: ' + nosEsc(err.message)); });
}

function nosReloadPending(){
  if(nosReview.dirty && !confirm('יש שינויים שלא נשמרו. לרענן בכל זאת? השינויים יאבדו.')) return;
  nosLoadPending();
}

function nosApprovePending(){
  if(nosReview.busy) return;
  const nProducts = nosReviewProductsCount();
  if(!nProducts){ toast('אין מוצרים לאישור'); return; }
  const nNoImage = nosReview.items.filter(i => !i.unmatched && !i.imageUrl).length;
  const nLeftover = nosReview.items.filter(i => i.unmatched && i.imageUrl).length;
  let msg = `לפרסם ${nProducts} מוצרים לכל הסניפים ולשלוח PUSH?`;
  if(nNoImage) msg += `\n\n• ${nNoImage} מוצרים יפורסמו בלי תמונה.`;
  if(nLeftover) msg += `\n• ${nLeftover} תמונות לא משויכות לא יפורסמו.`;
  if(!confirm(msg)) return;
  nosReview.busy = true;
  nosRenderReview();
  nosReviewSetStatus('busy', 'מפרסם לסניפים ושולח PUSH...');
  nosCallFunction({mode:'pending_approve', items: nosReviewPayloadItems(), deletedIds: nosReview.deletedIds})
    .then(res => {
      nosReview.busy = false;
      if(res.error){ nosRenderReview(); nosReviewSetStatus('error', 'שגיאה: ' + nosEsc(res.error)); return; }
      nosReview = { items:[], deletedIds:[], dirty:false, busy:false, loaded:true };
      const root = document.getElementById('nos-review-root');
      if(root) root.innerHTML = `<div class="nos-status show success">פורסם! ${res.approved} מוצרים עלו לסניפים${res.pushSent ? ' ונשלח PUSH' : ' (הפוש לא נשלח — בדקו את הלוגים)'}.</div>`;
      setTimeout(() => { const r = document.getElementById('nos-review-root'); if(r && !nosReview.items.length) r.innerHTML = ''; }, 6000);
      nosLoadFeed();
    })
    .catch(err => {
      nosReview.busy = false;
      nosRenderReview();
      nosReviewSetStatus('error', 'שגיאה בתקשורת עם השרת: ' + nosEsc(err.message) + ' — לפני שמנסים שוב, לחצו "רענון" ובדקו אם הפרסום בכל זאת הצליח.');
    });
}

/* ============================================================
   מסך 2: העלאה ידנית (רכש) → נשלח לאישור
============================================================ */
let nosUploadState = { files:[], previewSummary:null };

function viewNewOnShelfUpload(){
  nosInjectStyleOnce();
  setTimeout(nosRenderUploadUI, 0);
  return `
    <div class="page-head">
      <h1>העלאת "חדש על המדף"</h1>
      <p>ניהול תוכן · רכש · כל העלאה עוברת אישור לפני שהיא מגיעה לסניפים</p>
    </div>
    <div id="nos-upload-root"></div>
  `;
}

function nosRenderUploadUI(){
  const root = document.getElementById('nos-upload-root');
  if(!root) return;
  root.innerHTML = `
    <div class="nos-drop" id="nosDropZone">
      <div class="nos-drop-title">גררו לכאן את קבצי ה-Word של השבוע</div>
      <div class="nos-drop-hint">אפשר כמה קבצים בבת אחת (קובץ אחד לכל ספק) · חייב להיות .docx</div>
      <input type="file" id="nosFileInput" accept=".docx" multiple style="display:none">
    </div>
    <ul class="nos-filelist" id="nosFileList"></ul>
    <div class="nos-actions">
      <button class="nos-secondary" onclick="nosRunPreview()">🔍 בדוק ותצוגה מקדימה</button>
      <button class="nos-primary" id="nosPublishBtn" disabled onclick="nosPublish()">📤 שלח לאישור</button>
    </div>
    <div class="nos-status" id="nosStatus"></div>
    <div id="nosPreviewRoot"></div>
  `;

  const dropZone = document.getElementById('nosDropZone');
  const fileInput = document.getElementById('nosFileInput');
  dropZone.addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', e => nosAddFiles([...e.target.files]));
  dropZone.addEventListener('dragover', e => { e.preventDefault(); dropZone.classList.add('drag'); });
  dropZone.addEventListener('dragleave', () => dropZone.classList.remove('drag'));
  dropZone.addEventListener('drop', e => {
    e.preventDefault();
    dropZone.classList.remove('drag');
    nosAddFiles([...e.dataTransfer.files]);
  });
}

function nosAddFiles(files){
  const docx = files.filter(f => /\.docx$/i.test(f.name));
  if(docx.length < files.length) toast('רק קבצי .docx נתמכים - קבצים אחרים סוננו החוצה');
  nosUploadState.files.push(...docx);
  nosRenderFileList();
}

function nosRenderFileList(){
  const list = document.getElementById('nosFileList');
  if(!list) return;
  list.innerHTML = nosUploadState.files.map((f,i) => `
    <li>📄 ${nosEsc(f.name)} <button onclick="nosRemoveFile(${i})">הסר</button></li>
  `).join('');
}

function nosRemoveFile(i){
  nosUploadState.files.splice(i,1);
  nosRenderFileList();
}

function nosSetStatus(kind, text){
  const el = document.getElementById('nosStatus');
  if(!el) return;
  el.className = 'nos-status show ' + kind;
  el.innerHTML = (kind==='busy' ? '<span class="nos-spinner"></span>' : (kind==='success' ? '✅ ' : '⚠️ ')) + text;
}
function nosClearStatus(){
  const el = document.getElementById('nosStatus');
  if(el){ el.className = 'nos-status'; el.innerHTML=''; }
}

function nosUploadToStorage(file, path){
  const ref = firebase.storage().ref().child(path);
  return ref.put(file).then(snap => snap.ref.getDownloadURL());
}

function nosRunPreview(){
  if(!nosUploadState.files.length){
    toast('חובה לבחור לפחות קובץ אחד לפני הבדיקה');
    return;
  }
  nosSetStatus('busy', 'מעלה קבצים...');
  const stamp = Date.now();
  const uploads = nosUploadState.files.map((file,i) =>
    nosUploadToStorage(file, `newOnShelf/${stamp}_${i}_${file.name}`).then(url => ({url, name:file.name}))
  );
  Promise.all(uploads)
    .then(fileRefs => {
      nosSetStatus('busy', 'הקבצים הועלו. מפענח ומשייך תמונות (יכול לקחת דקה-שתיים)...');
      return nosCallFunction({mode:'preview', files:fileRefs});
    })
    .then(summary => {
      if(summary.error){ nosSetStatus('error', 'שגיאה: ' + nosEsc(summary.error)); return; }
      nosUploadState.previewSummary = summary;
      nosClearStatus();
      nosRenderPreview(summary);
      document.getElementById('nosPublishBtn').disabled = false;
    })
    .catch(err => nosSetStatus('error', 'שגיאה בתקשורת עם השרת: ' + nosEsc(err.message)));
}

/* מפתחות לגרירה במסך התצוגה המקדימה:
   "p:<קובץ>:<מוצר>"  — ריבוע מוצר
   "u:<קובץ>:<תמונה>" — תמונה לא משויכת */
function nosRenderPreview(summary){
  const root = document.getElementById('nosPreviewRoot');
  root.innerHTML = `
    <div class="nos-drag-hint">💡 אפשר להזיז תמונה בין מוצרים כבר כאן (גרירה בעכבר, לחיצה ארוכה וגרירה בטלפון, או לחיצה על תמונה ואז על הריבוע הנכון). בכל מקרה הכל יעבור אישור לפני שיגיע לסניפים.</div>
    ${summary.files.map((f, fi) => `
    <div class="nos-preview-batch">
      <div class="nos-batch-head">
        <span class="nos-supplier">${nosEsc(f.supplier||'(ספק לא זוהה)')}</span>
        <span class="nos-date">${nosEsc(f.dateText||'')}</span>
      </div>
      <div class="nos-grid">
        ${f.products.map((p, pi) => nosPreviewProductCard(fi, pi, p)).join('')}
      </div>
      ${!f.supplier ? `<div class="nos-flag-row">⚠ לא זוהה שם ספק בקובץ ${nosEsc(f.fileName)} - כדאי לבדוק ידנית</div>` : ''}
      ${(f.warnings||[]).map(w => `<div class="nos-flag-row">⚠ ${nosEsc(w)}</div>`).join('')}
      ${f.unmatchedImages && f.unmatchedImages.length ? `
        <div class="nos-unmatched">
          ⚠ ${f.unmatchedImages.length} תמונות לא שויכו לוודאות מספיקה למוצר - הזיזו כל אחת למוצר הנכון:
          <div class="nos-unmatched-strip">
            ${f.unmatchedImages.map((u, ui) => `<div class="nos-unmatched-slot nos-dropzone" data-nos-drop="u:${fi}:${ui}"><img class="nos-draggable" data-nos-drag="u:${fi}:${ui}" draggable="false" src="${u.url}" ondblclick="nosOpenImageModal('${u.url}')" title="גררו למוצר, או לחצו פעמיים להגדלה"></div>`).join('')}
          </div>
        </div>` : ''}
    </div>
    `).join('')}
  `;
  nosDndBind(root, nosPreviewSwap);
}

function nosPreviewProductCard(fi, pi, p){
  const key = `p:${fi}:${pi}`;
  const img = p.imageUrl
    ? `<div class="nos-img-wrap nos-dropzone" data-nos-drop="${key}">
         <img class="nos-card-img nos-draggable" data-nos-drag="${key}" draggable="false" src="${p.imageUrl}" alt="${nosEsc(p.name||'')}">
         <div class="nos-zoom-btn" title="הגדל תמונה" onclick="nosOpenImageModal('${p.imageUrl}')">${icon('search')}</div>
       </div>`
    : `<div class="nos-card-img-placeholder nos-dropzone" data-nos-drop="${key}">אין תמונה<br>גררו / לחצו לכאן</div>`;
  const extraFields = Object.keys(p.fields||{})
    .filter(k => ['קוד','שם המוצר'].indexOf(k) === -1)
    .map(k => `<span>${nosEsc(k)}: ${nosEsc(p.fields[k])}</span>`)
    .join('');
  return `
    <div class="nos-card">
      ${img}
      <div class="nos-card-body">
        <div class="nos-card-name">${nosEsc(p.name||'(ללא שם)')}</div>
        <div class="nos-card-meta">
          ${p.code ? `<span>קוד: ${nosEsc(p.code)}</span>` : ''}
          ${extraFields}
        </div>
      </div>
    </div>
  `;
}

/* מחזיר {get, set} לתמונה שמאחורי מפתח במסך התצוגה המקדימה */
function nosPreviewSlot(key){
  const files = nosUploadState.previewSummary && nosUploadState.previewSummary.files;
  if(!files) return null;
  const parts = String(key).split(':');
  const f = files[+parts[1]];
  if(!f) return null;
  if(parts[0] === 'p'){
    const p = f.products[+parts[2]];
    if(!p) return null;
    return {
      get: () => ({url: p.imageUrl || null, orig: p.imageUrlOriginal || null}),
      set: v => { p.imageUrl = v.url || null; p.imageUrlOriginal = v.orig || null; }
    };
  }
  const list = f.unmatchedImages || (f.unmatchedImages = []);
  const idx = +parts[2];
  if(!list[idx]) return null;
  return {
    get: () => ({url: list[idx].url || null, orig: list[idx].orig || null}),
    set: v => { list[idx] = {url: v.url || null, orig: v.orig || null}; }
  };
}

function nosPreviewSwap(fromKey, toKey){
  const a = nosPreviewSlot(fromKey);
  const b = nosPreviewSlot(toKey);
  if(!a || !b) return;
  const va = a.get(), vb = b.get();
  a.set(vb);
  b.set(va);
  /* תמונה לא משויכת שהתרוקנה — יוצאת מהרשימה */
  nosUploadState.previewSummary.files.forEach(f => {
    if(f.unmatchedImages) f.unmatchedImages = f.unmatchedImages.filter(u => u && u.url);
  });
  nosRenderPreview(nosUploadState.previewSummary);
}

function nosPublish(){
  if(!nosUploadState.previewSummary){
    toast('יש להריץ קודם "בדוק ותצוגה מקדימה"');
    return;
  }
  document.getElementById('nosPublishBtn').disabled = true;
  nosSetStatus('busy', 'שולח לאישור...');
  nosCallFunction({mode:'publish', files: nosUploadState.previewSummary.files})
    .then(result => {
      if(result.error){
        nosSetStatus('error', 'שגיאה: ' + nosEsc(result.error));
        document.getElementById('nosPublishBtn').disabled = false;
        return;
      }
      /* בלי פוש ובלי שורה בפיד — אלה יוצאים רק אחרי אישור */
      nosSetStatus('success', `נשלח לאישור: ${result.totalProducts} מוצרים. הסניפים יראו אותם (ויקבלו PUSH) רק אחרי אישור.`
        + (nosIsApprover() && typeof openDeptView === 'function'
            ? ` <button class="nos-icon-btn" onclick="openDeptView('purchasing','newOnShelf')">לבדיקה ואישור עכשיו ←</button>` : ''));
      nosUploadState = { files:[], previewSummary:null };
      nosRenderFileList();
      document.getElementById('nosPreviewRoot').innerHTML = '';
    })
    .catch(err => {
      nosSetStatus('error', 'שגיאה בתקשורת עם השרת: ' + nosEsc(err.message) + ' - אם זה קרה אחרי המתנה ארוכה, ייתכן שזה בכל זאת נשלח לאישור; בדקו לפני שמנסים שוב.');
      document.getElementById('nosPublishBtn').disabled = false;
    });
}
