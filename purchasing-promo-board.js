/* ============================================================
   purchasing-promo-board.js
   ------------------------------------------------------------
   מסך הסניף: חוברת מבצעים · רכש. עיצוב ולוגיקה נאמנים לפרוטוטייפ
   המאושר (nizat_promo_board_preview v11-13) — פילטרים עם "סמן הכל"
   וחיפוש, כפתור ייצוא עם 3 אפשרויות (הדפסה/וואטסאפ/מייל).
   קורא מ-appData.promoBooklet (מסונכרן כבר ע"י firebase-init.js
   לצורך promo-sales.js) + purchasingPromoItems + purchasingPromoChecklist
   (טעינה חד-פעמית כשנכנסים למסך).

   אוקטובר 2026:
   - שם המבצע נלקח מ-promoBooklet.title (עמודת "תאור מבצע" בחוברת, נכתב
     ע"י ה-Cloud Function). אם אין עדיין title (חוברת שפורסמה לפני התיקון),
     נופלים לשם המוצר הראשון כמו קודם.
   - בכל שלב מוצגים רק המבצעים שעוד לא טופלו: מה שסומן "הוזמן" נעלם משלב
     ההזמנה, ומה ששולט במלואו (מדף + חוץ מדף כשנדרש) נעלם משלב השילוט.
     אחרי כל סימון מופיעה הודעה עם "בטל", ובנוסף כפתור "הצג מה שכבר סומן"
     מאפשר לבטל סימון גם מאוחר יותר.
   - ה-PDF שמופק כולל רק מבצעים שלא הוזמנו ו/או לא שולטו.
   - כפתורים לפתיחת קבצי ה-PDF המקוריים (לפי ספק / לפי תצוגה), מתוך
     siteTexts/purchasingPromoNotice שמסך ההעלאה של רכש כבר שומר בכל פרסום.

   נובמבר 2026 - ימי SALE:
   - מבצע שמסומן sale:true ב-promoBooklet (נכתב ממסך ההעלאה במצב SALE) הוא
     ברמת מותג, בלי ברקודים: לא מצרפים אליו מוצרים מ-purchasingPromoItems
     (שעלולים להישאר מהחוברת הקודמת), והספק/המחלקה/השילוט נלקחים מהמבצע עצמו.
   - כשמוצג SALE (siteTexts.mode='sale') מופיע באנר עם שם ה-SALE, וכפתור
     לפתיחת קובץ ה-SALE המקורי במקום שני קבצי החוברת הרגילה.
============================================================ */

const PROMO_BOARD_OFFSHELF_SECTIONS = [
  'במה עדיפות 1', 'במה עדיפות 2', 'מבצעים', 'מבצעים בולט',
  'מרקחת בולט', 'מערום קרטונים', 'קופות'
];

let promoBoardItems = null;
let promoBoardChecklist = {};
let promoBoardFilters = {supplier:new Set(), section:new Set(), dept:new Set(), group:new Set()};
let promoBoardOpenPanel = null;
let promoBoardSearch = '';
let pbActiveTab = 'order'; // 'order' | 'signage' - שני שלבים עצמאיים, לא גייטינג
let promoBoardLoaded = false;
let pbPanelSearch = {supplier:'', section:'', dept:'', group:''};
let pbFocusRestore = null; // {id, selStart, selEnd} to restore focus/cursor after a full re-render
let promoBoardExpanded = {};
let pbShowDone = false;          // false = רק מה שעוד לא טופל; true = רק מה שכבר סומן (לביטול)
let pbOriginalFiles = null;      // {supplierUrl, displayUrl} מתוך siteTexts/purchasingPromoNotice
let pbUndoTimer = null;
/* לוגואים של מותגים (sitePromos/brandLogos — נאסף מהאתר ע"י ה-Cloud Function
   sync_site_promos): שם מותג → {t: תמונה מוקטנת, f: תמונה מלאה}. */
let pbBrandLogos = null;

const PB_FILTER_DEFS = [
  {key:'supplier', label:'ספקים'},
  {key:'section', label:'הנחיות תצוגה'},
  {key:'dept', label:'מחלקות'},
  {key:'group', label:'קבוצות'},
];

function pbInjectStyleOnce(){
  if(document.getElementById('pb-style')) return;
  const style = document.createElement('style');
  style.id = 'pb-style';
  style.textContent = `
    .pb-toolbar{background:var(--card,#fff); border:1px solid var(--gridline,#ddd); border-radius:10px; padding:14px 16px; margin-bottom:16px;}
    .pb-search-row{display:flex; gap:10px; margin-bottom:12px;}
    .pb-search-row input{flex:1; border:1px solid var(--gridline,#ddd); border-radius:8px; padding:9px 12px; font-family:inherit; font-size:14px; box-sizing:border-box;}
    .pb-filter-groups{display:flex; gap:10px; flex-wrap:wrap; align-items:center;}
    .pb-filter-group{position:relative;}
    .pb-filter-toggle{display:flex; align-items:center; gap:6px; border:1px solid var(--gridline,#ddd); background:var(--bg,#f7f7f5); border-radius:8px; padding:8px 12px; font-family:inherit; font-size:13.5px; cursor:pointer;}
    .pb-filter-toggle .pb-count{background:var(--brand,#4E7A3A); color:#fff; border-radius:10px; font-size:11px; padding:1px 7px; font-weight:600;}
    .pb-filter-toggle.pb-is-active{border:2px solid var(--brand,#4E7A3A); background:rgba(78,122,58,.14); color:var(--brand,#4E7A3A); font-weight:700;}
    .pb-filter-panel{display:none; position:absolute; top:calc(100% + 6px); right:0; z-index:20; background:var(--card,#fff); border:1px solid var(--gridline,#ddd); border-radius:10px; box-shadow:0 6px 20px rgba(0,0,0,.15); min-width:270px; max-height:380px; overflow-y:auto; padding:8px;}
    .pb-filter-panel.open{display:block;}
    .pb-filter-search{width:100%; border:1px solid var(--gridline,#ddd); border-radius:7px; padding:7px 10px; margin-bottom:6px; font-family:inherit; font-size:13px; box-sizing:border-box;}
    .pb-filter-close{display:block; width:100%; text-align:center; margin-top:6px; padding:6px; border-radius:7px; border:1px solid var(--gridline,#ddd); background:var(--bg,#f7f7f5); font-family:inherit; font-size:12px; cursor:pointer;}
    .pb-filter-option{display:flex; align-items:center; gap:8px; padding:6px 8px; border-radius:6px; font-size:13.5px; cursor:pointer;}
    .pb-filter-option:hover{background:var(--bg,#f7f7f5);}
    .pb-filter-option .pb-opt-label{flex:1;}
    .pb-filter-option .pb-opt-n{color:var(--muted,#888); font-size:12px;}
    .pb-filter-option.select-all{font-weight:700; border-bottom:1px solid var(--gridline,#ddd); margin-bottom:4px; padding-bottom:8px;}
    .pb-clear-btn{border:1px solid var(--gridline,#ddd); background:var(--card,#fff); border-radius:8px; padding:8px 12px; font-family:inherit; font-size:13.5px; cursor:pointer;}
    .pb-clear-btn.pb-is-active{border:2px solid #B4611E; background:#FBECDD; color:#B4611E; font-weight:700;}

    .pb-tabs{display:flex; gap:8px; margin-bottom:14px;}
    .pb-tab-btn{flex:1; border:2px solid var(--gridline,#ddd); background:var(--card,#fff); border-radius:10px; padding:12px; font-family:inherit; font-size:14.5px; font-weight:700; cursor:pointer; text-align:center; color:var(--muted,#888);}
    .pb-tab-btn.pb-tab-active{border-color:var(--brand,#4E7A3A); background:rgba(78,122,58,.1); color:var(--brand,#4E7A3A);}
    .pb-summary{display:flex; gap:18px; flex-wrap:wrap; align-items:center; font-size:13.5px; color:var(--muted,#666); margin-bottom:16px;}
    .pb-pill{display:inline-flex; align-items:center; gap:5px; padding:3px 10px; border-radius:20px; font-size:12.5px; font-weight:600;}
    .pb-pill.done{background:#E7F2E9; color:#3D7A4F;}
    .pb-pill.pending{background:#FBECDD; color:#B4611E;}

    .pb-list{border:1px solid var(--gridline,#ddd); border-radius:10px; overflow:hidden;}
    .pb-promo{display:grid; grid-template-columns:1fr auto; gap:14px; padding:14px 16px; border-bottom:1px solid var(--gridline,#ddd); align-items:start; background:var(--card,#fff);}
    .pb-promo:last-child{border-bottom:none;}
    .pb-title{font-size:15.5px; font-weight:800; margin-bottom:3px;}
    .pb-supplier{font-size:13px; font-weight:600; color:var(--brand,#4E7A3A); margin-bottom:4px;}
    .pb-id{font-weight:700; font-size:12px; color:var(--muted,#888); background:var(--bg,#f7f7f5); padding:1px 7px; border-radius:5px; display:inline-block; margin-bottom:6px;}
    .pb-id.flag{color:#B4611E; background:#FBECDD; font-style:italic;}
    .pb-item-row{display:flex; align-items:center; gap:8px; font-size:13.5px; margin-bottom:2px;}
    .pb-item-row .pb-barcode{font-size:11.5px; color:var(--muted,#888);}
    .pb-item-row .pb-iname{font-weight:600;}
    .pb-thumb{width:36px; height:36px; border-radius:6px; object-fit:cover; border:1px solid var(--gridline,#ddd); flex-shrink:0; background:#f5f6f4;}
    .pb-brand-logo{display:flex; align-items:center; gap:10px; margin:6px 0 10px;}
    .pb-brand-logo img{height:48px; max-width:150px; object-fit:contain; background:#fff; border:1px solid var(--gridline,#ddd); border-radius:8px; padding:4px 10px;}
    .pb-brand-logo .pb-brand-name{font-size:13px; font-weight:700; color:var(--text-secondary,#555); border:1px dashed var(--gridline,#ddd); border-radius:8px; padding:10px 14px;}
    .pb-thumb-placeholder{width:36px; height:36px; border-radius:6px; border:1px dashed var(--gridline,#ddd); flex-shrink:0; background:#f5f6f4;}
    .pb-thumb-wrap{position:relative; flex-shrink:0; width:36px; height:36px; cursor:pointer;}
    .pb-thumb-zoom{position:absolute; bottom:-3px; left:-3px; width:16px; height:16px; background:#fff; border:1px solid var(--gridline,#ddd); border-radius:50%; display:flex; align-items:center; justify-content:center; font-size:9px; box-shadow:0 1px 3px rgba(0,0,0,.25);}
    .pb-lightbox{display:none; position:fixed; inset:0; z-index:99999; background:rgba(0,0,0,.85); align-items:center; justify-content:center; cursor:zoom-out;}
    .pb-lightbox.open{display:flex;}
    .pb-lightbox img{max-width:90vw; max-height:90vh; border-radius:8px; box-shadow:0 10px 40px rgba(0,0,0,.5);}
    .pb-show-items{background:none; border:1px dashed var(--gridline,#ddd); color:var(--brand,#4E7A3A); border-radius:7px; font-family:inherit; font-size:12px; padding:4px 10px; cursor:pointer; margin-top:4px;}
    .pb-items-extra{display:none; margin-top:4px;}
    .pb-items-extra.open{display:block;}
    .pb-meta{display:flex; gap:12px; flex-wrap:wrap; font-size:12.5px; color:var(--muted,#888); margin:6px 0; align-items:center;}
    .pb-price{font-weight:700; font-size:14px; background:var(--bg,#f7f7f5); padding:2px 9px; border-radius:6px;}
    .pb-note{font-size:12.5px; color:var(--muted,#888); margin-top:6px; line-height:1.6;}
    .pb-tag{font-size:11.5px; font-weight:700; padding:1px 8px; border-radius:20px; background:#F1E9F6; color:#7A4F9E;}
    .pb-checklist{display:flex; flex-direction:column; gap:6px; min-width:160px;}
    .pb-chk{display:flex; align-items:center; gap:7px; font-size:12.5px; cursor:pointer; padding:5px 9px; border-radius:7px; border:1px solid var(--gridline,#ddd); background:var(--bg,#f7f7f5); white-space:nowrap;}
    .pb-chk input{width:15px; height:15px; margin:0; cursor:pointer;}
    .pb-chk.on{background:#E7F2E9; border-color:#3D7A4F; color:#3D7A4F; font-weight:600;}

    .pb-export-wrap{position:relative;}
    .pb-export-btn{display:flex; align-items:center; gap:8px; background:var(--brand,#4E7A3A); color:#fff; border:none; border-radius:10px; padding:10px 18px; font-family:inherit; font-size:14px; font-weight:800; cursor:pointer;}
    .pb-export-menu{display:none; position:absolute; left:0; top:calc(100% + 8px); z-index:30; background:var(--card,#fff); border:1px solid var(--gridline,#ddd); border-radius:10px; box-shadow:0 8px 24px rgba(0,0,0,.16); min-width:230px; padding:6px;}
    .pb-export-menu.open{display:block;}
    .pb-export-option{display:flex; align-items:center; gap:10px; width:100%; text-align:right; background:none; border:none; border-radius:7px; padding:10px 12px; font-family:inherit; font-size:14px; cursor:pointer;}
    .pb-export-option:hover{background:var(--bg,#f7f7f5);}
    .pb-orig-row{display:flex; gap:8px; flex-wrap:wrap; align-items:center; margin-top:12px; font-size:13px; color:var(--muted,#666);}
    .pb-orig-btn{display:inline-flex; align-items:center; gap:6px; border:1px solid var(--brand,#4E7A3A); color:var(--brand,#4E7A3A); background:var(--card,#fff); border-radius:8px; padding:7px 12px; font-family:inherit; font-size:13px; font-weight:700; cursor:pointer;}
    .pb-orig-btn:hover{background:rgba(78,122,58,.08);}
    .pb-done-toggle{border:1px dashed var(--gridline,#bbb); background:var(--card,#fff); border-radius:8px; padding:6px 12px; font-family:inherit; font-size:12.5px; cursor:pointer; color:var(--text,#333);}
    .pb-done-toggle.on{border-style:solid; border-color:#3D7A4F; background:#E7F2E9; color:#3D7A4F; font-weight:700;}
    .pb-sale-banner{display:flex; align-items:center; gap:10px; flex-wrap:wrap; background:#FBECDD; color:#8A4A15; border:2px solid #B4611E; border-radius:10px; padding:10px 14px; font-size:14px; font-weight:800; margin-bottom:12px;}
    .pb-sale-banner small{font-weight:500; font-size:12.5px; color:#8A4A15;}
    .pb-signs{font-weight:700; color:var(--text,#333);}
    .pb-done-banner{background:#E7F2E9; color:#3D7A4F; border:1px solid #3D7A4F; border-radius:10px; padding:10px 14px; font-size:13px; margin-bottom:12px;}
    .pb-undo{position:fixed; bottom:22px; left:50%; transform:translateX(-50%); z-index:9999; display:none; align-items:center; gap:14px; background:#1B221E; color:#fff; border-radius:12px; padding:12px 16px; font-size:14px; box-shadow:0 8px 24px rgba(0,0,0,.3); max-width:92vw;}
    .pb-undo.open{display:flex;}
    .pb-undo button{background:none; border:none; color:#9FD38A; font-family:inherit; font-size:14px; font-weight:800; cursor:pointer; padding:4px 6px; white-space:nowrap;}
    .pb-empty{padding:40px; text-align:center; color:var(--muted,#888); font-size:14px; background:var(--card,#fff); border-radius:10px; border:1px solid var(--gridline,#ddd);}

    /* מובייל: כרטיס מבצע נערם לעמודה אחת, הצ'ק-ליסט נפרש לרוחב מתחת לטקסט
       (במקום עמודה צרה בצד) כדי שהטקסט יקבל את כל הרוחב ולא יראה "גושי".
       פאנל הפילטר: על מסך צר, "דבוק לכפתור" שובר (בורח חוץ למסך, קורס
       לרוחב עד שרק המספרים נראים) — לכן על מובייל הוא הופך לחלון מרכזי
       קבוע (כמו מודל), לא dropdown צמוד לכפתור. */
    @media (max-width: 640px){
      .pb-promo{grid-template-columns:1fr; gap:10px;}
      .pb-checklist{flex-direction:row; flex-wrap:wrap; min-width:0; width:100%;}
      .pb-chk{flex:1 1 auto; justify-content:center;}
      .pb-title{font-size:15px; line-height:1.4;}
      .pb-meta{gap:8px;}
      .pb-filter-groups{gap:6px;}
      .pb-filter-panel{
        position:fixed; top:12vh; right:5vw; left:5vw; bottom:auto;
        width:auto; max-width:none; max-height:76vh; z-index:200;
        box-shadow:0 10px 40px rgba(0,0,0,.3);
      }
      .pb-export-wrap{margin-inline-start:0 !important; width:100%;}
      .pb-export-btn{width:100%; justify-content:center;}
      .pb-export-menu{position:fixed; left:5vw; right:5vw; top:auto; bottom:10vh; width:auto;}
    }
  `;
  document.head.appendChild(style);
}

function viewPurchasingPromoBoard(){
  pbInjectStyleOnce();
  if(!promoBoardLoaded){ loadPromoBoardData(); }
  else { setTimeout(renderPromoBoard, 0); }
  return `
    <div class="page-head">
      <h1>חוברת מבצעים · רכש</h1>
      <p>הזמנה, שילוט מדף ושילוט חוץ-מדף לכל מבצע</p>
    </div>
    <div id="pb-root">${promoBoardLoaded ? '' : '<p style="color:var(--muted,#888);">טוען נתונים...</p>'}</div>
  `;
}

function loadPromoBoardData(){
  const branchEmail = (session.branchInfo && session.branchInfo.email) || currentUserEmail;
  Promise.all([
    db.collection('purchasingPromoItems').get(),
    db.collection('purchasingPromoChecklist').where('branchEmail','==',branchEmail).get()
  ]).then(function(results){
    promoBoardItems = {};
    results[0].forEach(function(doc){ promoBoardItems[doc.id] = doc.data(); });
    promoBoardChecklist = {};
    results[1].forEach(function(doc){
      const d = doc.data();
      promoBoardChecklist[d.promoCode] = {ordered:!!d.ordered, shelf:!!d.shelf, offshelf:!!d.offshelf};
    });
    promoBoardLoaded = true;
    renderPromoBoard();
  }).catch(function(err){ toast('שגיאה בטעינת נתוני לוח המבצעים: ' + err.message); });
  pbLoadOriginalFiles();
  pbLoadBrandLogos();
}
function pbLoadBrandLogos(){
  if(pbBrandLogos) return;
  db.collection('sitePromos').doc('brandLogos').get().then(function(doc){
    pbBrandLogos = doc.exists ? ((doc.data() || {}).logos || {}) : {};
    if(promoBoardLoaded) renderPromoBoard();
  }).catch(function(err){
    console.warn('brandLogos load failed:', err);
    pbBrandLogos = {};
  });
}
/* מבצעי "לחברי מועדון: <מותג>" — מחזיר את שם המותג, או null */
function pbClubBrand(row){
  const m = String(row.title || '').match(/לחברי\s*מועדון\s*[:׃\-–]?\s*(.+)$/);
  return m ? m[1].replace(/\*/g, '').trim() : null;
}
function pbBrandNorm(s){
  return String(s || '').toLowerCase().replace(/[\s*'"`׳״.,\-–]/g, '');
}
function pbBrandLogoFor(brand){
  const logos = pbBrandLogos || {};
  const nb = pbBrandNorm(brand);
  if(!nb) return null;
  let hit = null;
  Object.keys(logos).forEach(function(k){
    const nk = pbBrandNorm(k);
    if(!hit && nk === nb) hit = logos[k];
  });
  if(!hit){
    Object.keys(logos).forEach(function(k){
      const nk = pbBrandNorm(k);
      if(!hit && nk && (nk.indexOf(nb) !== -1 || nb.indexOf(nk) !== -1)) hit = logos[k];
    });
  }
  return hit;
}
/* במבצעי מועדון מציגים את לוגו המותג במקום תמונות המוצרים */
function pbBrandLogoHtml(brand){
  const logo = pbBrandLogoFor(brand);
  if(!logo) return `<div class="pb-brand-logo"><span class="pb-brand-name">${brand}</span></div>`;
  const full = logo.f || logo.t, thumb = logo.t || logo.f;
  return `<div class="pb-brand-logo"><img src="${full}" data-thumb="${thumb}" data-brand="${String(brand).replace(/"/g, '')}" alt="" loading="lazy" onerror="pbBrandLogoFail(this)"></div>`;
}
/* תמונה מלאה לא נטענה → מנסים את המוקטנת; גם היא לא → שם המותג כטקסט */
function pbBrandLogoFail(img){
  if(img.dataset.f !== '1' && img.dataset.thumb && img.dataset.thumb !== img.src){
    img.dataset.f = '1';
    img.src = img.dataset.thumb;
    return;
  }
  const span = document.createElement('span');
  span.className = 'pb-brand-name';
  span.textContent = img.dataset.brand || '';
  img.replaceWith(span);
}

/* קישורים לקבצי ה-PDF המקוריים של החוברת. מסך ההעלאה של רכש שומר אותם
   בכל פרסום ב-siteTexts/purchasingPromoNotice. אם הקריאה נכשלת (למשל
   הרשאות) - פשוט לא מוצגים הכפתורים, בלי לשבור את המסך. */
function pbLoadOriginalFiles(){
  db.collection('siteTexts').doc('purchasingPromoNotice').get().then(function(doc){
    const d = doc.exists ? (doc.data() || {}) : {};
    pbOriginalFiles = {
      supplierUrl: d.supplierFileUrl || null, displayUrl: d.displayFileUrl || null, updatedAt: d.updatedAt || null,
      mode: d.mode || 'regular', saleUrl: d.saleFileUrl || null, saleLabel: d.saleLabel || null,
    };
    if(promoBoardLoaded) renderPromoBoard();
  }).catch(function(err){
    console.warn('purchasingPromoNotice load failed:', err);
    pbOriginalFiles = {supplierUrl:null, displayUrl:null, updatedAt:null, mode:'regular', saleUrl:null, saleLabel:null};
  });
}
function pbOpenOriginal(kind){
  const f = pbOriginalFiles || {};
  const url = kind === 'sale' ? f.saleUrl : (kind === 'supplier' ? f.supplierUrl : f.displayUrl);
  if(!url){ toast('הקובץ המקורי עדיין לא זמין'); return; }
  window.open(url, '_blank');
}
function pbOriginalFilesHtml(){
  const f = pbOriginalFiles || {};
  if(f.mode === 'sale'){
    return f.saleUrl ? `
    <div class="pb-orig-row">
      <span>📖 הקובץ המקורי:</span>
      <button type="button" class="pb-orig-btn" onclick="pbOpenOriginal('sale')">📄 קובץ ה-SALE</button>
    </div>` : '';
  }
  if(!f.supplierUrl && !f.displayUrl) return '';
  return `
    <div class="pb-orig-row">
      <span>📖 החוברת המקורית:</span>
      ${f.supplierUrl ? `<button type="button" class="pb-orig-btn" onclick="pbOpenOriginal('supplier')">📄 הצגה לפי ספק</button>` : ''}
      ${f.displayUrl ? `<button type="button" class="pb-orig-btn" onclick="pbOpenOriginal('display')">📄 הצגה לפי תצוגה</button>` : ''}
    </div>
  `;
}

function promoBoardBuildRows(){
  const byCode = {};
  Object.keys(promoBoardItems||{}).forEach(function(barcode){
    const it = promoBoardItems[barcode];
    if(!it.code) return;
    (byCode[it.code] = byCode[it.code] || []).push(Object.assign({barcode: barcode}, it));
  });
  const mostCommon = function(arr){
    arr = arr.filter(Boolean);
    if(!arr.length) return null;
    const c = {}; arr.forEach(x=>c[x]=(c[x]||0)+1);
    return Object.keys(c).sort((a,b)=>c[b]-c[a])[0];
  };
  const booklet = appData.promoBooklet || {};
  const codeCounts = {};
  Object.keys(booklet).forEach(c=>{ codeCounts[c]=(codeCounts[c]||0)+1; }); // booklet keys are unique doc ids, always 1 — kept for parity/documents only
  return Object.keys(booklet).map(function(code){
    const b = booklet[code];
    // מבצע SALE הוא ברמת מותג - לא מצרפים מוצרים (ברקודים) מהחוברת הקודמת
    const items = b.sale ? [] : (byCode[code] || []);
    return {
      id: code, displayId: code, needsCheck:false,
      title: b.title || (items[0] ? items[0].name : null),
      items: items,
      price: b.price, template: b.template, notes: b.note||'', section: b.section,
      dept: mostCommon(items.map(i=>i.dept)) || b.dept || null,
      group: mostCommon(items.map(i=>i.group)) || b.group || null,
      supplier: mostCommon(items.map(i=>i.supplier)) || b.supplier || null,
      signs: b.signs || '',
      sale: !!b.sale,
      showOffShelf: (typeof b.offShelf === 'boolean') ? b.offShelf : PROMO_BOARD_OFFSHELF_SECTIONS.indexOf(b.section) !== -1,
    };
  });
}

function pbPriceLabel(row){
  const t = (row.template||'').trim();
  const p = row.price;
  if(p==null) return t;
  const pct = Number(p).toFixed(0);
  const money = '₪' + Number(p).toFixed(2);
  // exact-match on the known template strings (see cloud function / import JSON
  // for the canonical set) rather than fragile keyword search — Hebrew
  // inflected forms ("בהנחת" vs "הנחה") don't reliably substring-match.
  if(t === 'מוצר שני ב-% הנחה') return `מוצר שני ב-${pct}% הנחה`;
  if(t === 'פריט בהנחת אחוז') return `פריט ב-${pct}% הנחה`;
  if(t === 'פריט במחיר נקוב') return `פריט במחיר נקוב: ${money}`;
  if(/^\d+\s*(יח'|יחידות)\s*ב-$/.test(t)) return `${t}${money}`; // "2 יח' ב-" / "5 יחידות ב-"
  if(t.indexOf('%')!==-1 || t.indexOf('הנחה')!==-1) return `${t.replace('%', pct+'%')}`;
  return t ? `${t}: ${money}` : money;
}

function pbUniqueOptions(key, allRows){
  const counts = {};
  allRows.forEach(function(r){ const v=r[key]; if(!v) return; counts[v]=(counts[v]||0)+1; });
  return Object.keys(counts).sort((a,b)=>a.localeCompare(b,'he')).map(function(v){ return {value:v, n:counts[v]}; });
}

/* אפשרויות השלמה אוטומטית לתיבת החיפוש הראשית - שמות מוצרים, ברקודים,
   מספרי מבצע וספקים, כדי שהדפדפן יציע השלמה תוך כדי הקלדה. */
function pbSearchSuggestionOptions(allRows){
  const set = new Set();
  allRows.forEach(function(row){
    if(row.supplier) set.add(row.supplier);
    if(row.title) set.add(row.title);
    set.add('מבצע ' + row.displayId);
    (row.items||[]).forEach(function(i){
      if(i.name) set.add(i.name);
      if(i.barcode) set.add(i.barcode);
    });
  });
  return Array.from(set).sort((a,b)=>a.localeCompare(b,'he'))
    .map(function(v){ return `<option value="${v}">`; }).join('');
}

function pbMatchesFilters(row){
  for(const def of PB_FILTER_DEFS){
    const set = promoBoardFilters[def.key];
    if(set.size && !set.has(row[def.key])) return false;
  }
  if(promoBoardSearch){
    const itemText = (row.items||[]).map(i=>i.name+' '+i.barcode).join(' ');
    const hay = [row.notes, row.supplier, row.id, row.title, itemText].join(' ').toLowerCase();
    if(hay.indexOf(promoBoardSearch.toLowerCase())===-1) return false;
  }
  return true;
}

function pbRenderFilterGroups(allRows){
  let html = '<div class="pb-filter-groups">';
  PB_FILTER_DEFS.forEach(function(def){
    const active = promoBoardFilters[def.key].size>0;
    const open = promoBoardOpenPanel===def.key;
    const allOpts = pbUniqueOptions(def.key, allRows);
    const term = (pbPanelSearch[def.key]||'').toLowerCase();
    const opts = term ? allOpts.filter(o=>o.value.toLowerCase().indexOf(term)!==-1) : allOpts;
    const allChecked = opts.length && opts.every(o=>promoBoardFilters[def.key].has(o.value));
    html += `
      <div class="pb-filter-group">
        <button type="button" class="pb-filter-toggle ${active?'pb-is-active':''}" onclick="event.stopPropagation();promoBoardOpenPanel=promoBoardOpenPanel==='${def.key}'?null:'${def.key}';renderPromoBoard();">
          ${def.label}${active?` <span class="pb-count">${promoBoardFilters[def.key].size}</span>`:''}
        </button>
        <div class="pb-filter-panel ${open?'open':''}" onclick="event.stopPropagation();">
          <input type="text" class="pb-filter-search" id="pb-panel-search-${def.key}" placeholder="הקלד לחיפוש..." value="${pbPanelSearch[def.key]||''}"
            oninput="pbPanelSearch['${def.key}']=this.value;renderPromoBoard();">
          <label class="pb-filter-option select-all">
            <input type="checkbox" ${allChecked?'checked':''} onchange="pbToggleAll('${def.key}', ${JSON.stringify(opts.map(o=>o.value)).replace(/"/g,'&quot;')}, this.checked)">
            <span class="pb-opt-label">סמן הכל</span>
          </label>
          ${opts.length ? opts.map(function(o){
            return `<label class="pb-filter-option">
              <input type="checkbox" ${promoBoardFilters[def.key].has(o.value)?'checked':''} onchange="pbToggleFilter('${def.key}', ${JSON.stringify(o.value).replace(/"/g,'&quot;')}, this.checked)">
              <span class="pb-opt-label">${o.value}</span><span class="pb-opt-n">${o.n}</span>
            </label>`;
          }).join('') : '<div style="padding:10px;color:var(--muted,#888);font-size:12.5px;">אין תוצאות תואמות</div>'}
          <button type="button" class="pb-filter-close" onclick="promoBoardOpenPanel=null;renderPromoBoard();">סגור</button>
        </div>
      </div>
    `;
  });
  const anyActive = Object.values(promoBoardFilters).some(s=>s.size>0);
  html += `<button type="button" class="pb-clear-btn ${anyActive?'pb-is-active':''}" onclick="pbClearFilters()">נקה סינון</button>`;
  html += `
    <div class="pb-export-wrap" style="margin-inline-start:auto;">
      <button type="button" class="pb-export-btn" onclick="event.stopPropagation();pbExportPdfShare(this)">📄 הורדת PDF לשיתוף</button>
    </div>
  `;
  html += '</div>';
  return html;
}
function pbToggleFilter(key, value, checked){
  if(checked) promoBoardFilters[key].add(value); else promoBoardFilters[key].delete(value);
  // בכוונה *לא* סוגר את התא כאן - כדי לאפשר לסמן כמה ערכים ברצף בלי
  // לפתוח מחדש בכל פעם. סגירה קורית רק בפעולה יזומה: כפתור "סגור",
  // לחיצה על כפתור הפילטר עצמו, או קליק מחוץ לתא.
  renderPromoBoard();
}
function pbToggleAll(key, values, checked){
  if(checked) values.forEach(v=>promoBoardFilters[key].add(v));
  else values.forEach(v=>promoBoardFilters[key].delete(v));
  renderPromoBoard();
}
function pbClearFilters(){
  Object.keys(promoBoardFilters).forEach(k=>promoBoardFilters[k].clear());
  Object.keys(pbPanelSearch).forEach(k=>pbPanelSearch[k]='');
  promoBoardSearch=''; promoBoardOpenPanel=null;
  const box = document.getElementById('pbSearchBox'); if(box) box.value='';
  renderPromoBoard();
}
document.addEventListener('click', function(){
  if(promoBoardOpenPanel){ promoBoardOpenPanel=null; renderPromoBoard(); }
});

function renderPromoBoard(){
  const root = document.getElementById('pb-root');
  if(!root) return;
  // remember which input had focus (and cursor position) so typing isn't
  // interrupted by the full innerHTML rebuild below
  const active = document.activeElement;
  let focusInfo = null;
  if(active && active.id && root.contains(active)){
    focusInfo = {id: active.id, selStart: active.selectionStart, selEnd: active.selectionEnd};
  }
  const allRows = promoBoardBuildRows();
  const filteredRows = allRows.filter(pbMatchesFilters);
  const st = pbStatus;
  const orderedCount = filteredRows.filter(r=>st(r.id).ordered).length;
  const signageCount = filteredRows.filter(pbSignageDone).length;
  const doneInTab = function(row){ return pbActiveTab==='order' ? st(row.id).ordered : pbSignageDone(row); };
  const doneCountInTab = pbActiveTab==='order' ? orderedCount : signageCount;
  // ברירת מחדל: רק מה שעוד לא טופל בשלב הנוכחי. "הצג מה שכבר סומן" מציג
  // את המסומנים בלבד, כדי שאפשר יהיה לבטל סימון שנעשה בטעות.
  const rows = filteredRows.filter(r => pbShowDone ? doneInTab(r) : !doneInTab(r));

  const saleOn = allRows.some(r=>r.sale);
  const saleLabel = (pbOriginalFiles && pbOriginalFiles.saleLabel) || (allRows.find(r=>r.sale) ? ((appData.promoBooklet||{})[allRows.find(r=>r.sale).id]||{}).saleLabel : '') || '';
  let html = `
    ${lastUpdatedHtml({updatedAt: (pbOriginalFiles||{}).updatedAt || null})}
    ${saleOn ? `<div class="pb-sale-banner">🏷️ SALE${saleLabel ? ' · ' + saleLabel : ''} <small>מבצעי ימי מכירות לחברי מועדון</small></div>` : ''}
    <div class="pb-toolbar">
      <div class="pb-search-row">
        <input type="text" id="pbSearchBox" list="pbSearchSuggestions" placeholder="חיפוש לפי שם מוצר, ברקוד, מספר מבצע או ספק..." value="${promoBoardSearch}">
        <datalist id="pbSearchSuggestions">${pbSearchSuggestionOptions(allRows)}</datalist>
      </div>
      ${pbRenderFilterGroups(allRows)}
      ${pbOriginalFilesHtml()}
    </div>
    <div class="pb-tabs">
      <button type="button" class="pb-tab-btn ${pbActiveTab==='order'?'pb-tab-active':''}" onclick="pbActiveTab='order';pbShowDone=false;renderPromoBoard();">📦 שלב 1 · הזמנה</button>
      <button type="button" class="pb-tab-btn ${pbActiveTab==='signage'?'pb-tab-active':''}" onclick="pbActiveTab='signage';pbShowDone=false;renderPromoBoard();">🏷️ שלב 2 · שילוט</button>
    </div>
    <div class="pb-summary">
      ${pbActiveTab==='order' ? `
        <span class="pb-pill pending">⏳ ממתינים להזמנה: ${filteredRows.length-orderedCount}/${filteredRows.length}</span>
        <span class="pb-pill done">✓ הוזמנו: ${orderedCount}/${filteredRows.length}</span>
      ` : `
        <span class="pb-pill pending">⏳ ממתינים לשילוט: ${filteredRows.length-signageCount}/${filteredRows.length}</span>
        <span class="pb-pill done">✓ שולטו במלואם: ${signageCount}/${filteredRows.length}</span>
      `}
      <button type="button" class="pb-done-toggle ${pbShowDone?'on':''}" onclick="pbShowDone=!pbShowDone;renderPromoBoard();">
        ${pbShowDone ? '↩ חזרה לממתינים' : `👁 הצג מה שכבר סומן (${doneCountInTab})`}
      </button>
    </div>
    ${pbShowDone ? `<div class="pb-done-banner">מוצגים מבצעים שכבר סומנו. הסרת הסימון מחזירה את המבצע לרשימת הממתינים.</div>` : ''}
  `;


  if(!rows.length){
    let emptyMsg;
    if(!filteredRows.length) emptyMsg = 'אין מבצעים התואמים את הסינון הנוכחי.';
    else if(pbShowDone) emptyMsg = 'עדיין לא סומן אף מבצע בשלב הזה.';
    else emptyMsg = pbActiveTab==='order' ? '🎉 כל המבצעים הוזמנו.' : '🎉 כל המבצעים שולטו.';
    html += `<div class="pb-empty">${emptyMsg}</div>`;
  } else {
    html += '<div class="pb-list">';
    rows.forEach(function(row){
      const s = st(row.id);
      const items = row.items||[];
      const first = items[0], rest = items.slice(1);
      /* מבצע "לחברי מועדון: <מותג>" — מציגים רק את לוגו המותג, בלי רשימת מוצרים */
      const clubBrand = pbClubBrand(row);
      const itemHtml = pbItemRowHtml;
      html += `
        <div class="pb-promo">
          <div>
            <div class="pb-supplier">${row.supplier||''}</div>
            <div class="pb-id${row.needsCheck?' flag':''}">מבצע ${row.displayId}</div>
            <div class="pb-title">${row.title || '(שם לא זוהה)'}</div>
            ${clubBrand ? pbBrandLogoHtml(clubBrand) : ''}
            ${(!clubBrand && first) ? itemHtml(first) : ''}
            ${(!clubBrand && rest.length) ? `
              <button type="button" class="pb-show-items" onclick="pbToggleItems('${row.id}', ${rest.length})">הצג מוצרים נוספים (${rest.length})</button>
              <div class="pb-items-extra ${promoBoardExpanded[row.id]?'open':''}" id="pb-items-${row.id}">
                ${rest.map(itemHtml).join('')}
              </div>
            ` : ''}
            <div class="pb-meta">
              <span class="pb-price">${pbPriceLabel(row)}</span>
              ${[row.dept,row.group].filter(Boolean).length ? `<span>${[row.dept,row.group].filter(Boolean).join(' / ')}</span>` : ''}
              ${row.section ? `<span class="pb-tag">📍 ${row.section}</span>` : ''}
              ${row.signs ? `<span class="pb-signs">🪧 שילוט: ${row.signs}</span>` : ''}
            </div>
            ${row.notes ? `<div class="pb-note">📌 ${row.notes}</div>` : ''}
          </div>
          <div class="pb-checklist">
            ${pbActiveTab==='order' ? `
              <label class="pb-chk ${s.ordered?'on':''}"><input type="checkbox" ${s.ordered?'checked':''} onchange="promoBoardToggle('${row.id}','ordered',this.checked)"> ${s.ordered?'✓ ':''}הוזמן</label>
            ` : `
              <label class="pb-chk ${s.shelf?'on':''}"><input type="checkbox" ${s.shelf?'checked':''} onchange="promoBoardToggle('${row.id}','shelf',this.checked)"> ${s.shelf?'✓ ':''}שילוט מדף</label>
              ${row.showOffShelf ? `<label class="pb-chk ${s.offshelf?'on':''}"><input type="checkbox" ${s.offshelf?'checked':''} onchange="promoBoardToggle('${row.id}','offshelf',this.checked)"> ${s.offshelf?'✓ ':''}שילוט חוץ מדף</label>` : ''}
            `}
          </div>
        </div>
      `;
    });
    html += '</div>';
    // כפתור נוסף גם למטה, אחרי כל הרשימה - כדי שלא צריך לגלול חזרה למעלה
    html += `
      <div style="text-align:center;padding:16px 0 4px;">
        <button type="button" class="pb-export-btn" onclick="pbExportPdfShare(this)">📄 הורדת PDF לשיתוף</button>
      </div>
    `;
  }

  root.innerHTML = html;
  const box = document.getElementById('pbSearchBox');
  if(box) box.addEventListener('input', function(e){ promoBoardSearch = e.target.value; renderPromoBoard(); });
  // restore focus + cursor position to whichever input was being typed in
  if(focusInfo){
    const el = document.getElementById(focusInfo.id);
    if(el){
      el.focus();
      if(typeof el.setSelectionRange === 'function' && focusInfo.selStart != null){
        try{ el.setSelectionRange(focusInfo.selStart, focusInfo.selEnd); }catch(e){}
      }
    }
  }
}

function pbItemRowHtml(i, noImage){
  if(noImage) return `<div class="pb-item-row"><span class="pb-barcode">${i.barcode}</span><span class="pb-iname">${i.name}</span></div>`;
  const thumb = i.imageUrl
    ? `<div class="pb-thumb-wrap" onclick="pbOpenImageLightbox('${i.imageUrl.replace(/'/g,"\\'")}')">
         <img class="pb-thumb" src="${i.imageUrl}" alt="" loading="lazy" onerror="this.closest('.pb-thumb-wrap').outerHTML='<div class=\'pb-thumb-placeholder\'></div>'">
         <span class="pb-thumb-zoom">🔍</span>
       </div>`
    : '<div class="pb-thumb-placeholder"></div>';
  return `<div class="pb-item-row">${thumb}<span class="pb-barcode">${i.barcode}</span><span class="pb-iname">${i.name}</span></div>`;
}
/* לייטבוקס פשוט - לחיצה על תמונה ממוזערת/סמל הזכוכית המגדלת פותחת תצוגה
   גדולה על כל המסך; לחיצה בכל מקום סוגרת. נבנה פעם אחת ומשומש מחדש. */
function pbOpenImageLightbox(url){
  let box = document.getElementById('pbLightbox');
  if(!box){
    box = document.createElement('div');
    box.id = 'pbLightbox';
    box.className = 'pb-lightbox';
    box.innerHTML = `
      <button type="button" id="pbLightboxClose" style="position:absolute;top:18px;left:18px;width:40px;height:40px;border-radius:50%;border:none;background:rgba(255,255,255,.15);color:#fff;font-size:22px;cursor:pointer;">✕</button>
      <img id="pbLightboxImg" src="" alt="">
    `;
    box.onclick = function(){ box.classList.remove('open'); };
    document.body.appendChild(box);
  }
  document.getElementById('pbLightboxImg').src = url;
  box.classList.add('open');
}
function pbToggleItems(code, count){
  promoBoardExpanded[code] = !promoBoardExpanded[code];
  const el = document.getElementById('pb-items-' + code);
  if(el) el.classList.toggle('open', promoBoardExpanded[code]);
  const btn = event.target;
  btn.textContent = promoBoardExpanded[code] ? 'הסתר מוצרים' : `הצג מוצרים נוספים (${count})`;
}

function pbStatus(code){
  return promoBoardChecklist[code] || {ordered:false, shelf:false, offshelf:false};
}
function pbSignageDone(row){
  const s = pbStatus(row.id);
  return s.shelf && (!row.showOffShelf || s.offshelf);
}
const PB_FIELD_LABELS = {ordered:'הוזמן', shelf:'שילוט מדף', offshelf:'שילוט חוץ מדף'};

/* הודעה תחתונה עם כפתור "בטל" אחרי כל סימון. היא חיה מחוץ ל-pb-root כדי
   שרינדור מחדש של הרשימה לא ימחק אותה. */
function pbShowUndo(code, field){
  let bar = document.getElementById('pbUndoBar');
  if(!bar){
    bar = document.createElement('div');
    bar.id = 'pbUndoBar';
    bar.className = 'pb-undo';
    document.body.appendChild(bar);
  }
  bar.innerHTML = `<span>סומן "${PB_FIELD_LABELS[field]||''}" · מבצע ${code}</span>
    <button type="button" onclick="pbUndo('${code}','${field}')">בטל</button>`;
  bar.classList.add('open');
  clearTimeout(pbUndoTimer);
  pbUndoTimer = setTimeout(pbHideUndo, 7000);
}
function pbHideUndo(){
  const bar = document.getElementById('pbUndoBar');
  if(bar) bar.classList.remove('open');
  clearTimeout(pbUndoTimer);
}
function pbUndo(code, field){
  pbHideUndo();
  promoBoardToggle(code, field, false, true);
  toast('הסימון בוטל - המבצע חזר לרשימה');
}

function promoBoardToggle(code, field, checked, fromUndo){
  const branchEmail = (session.branchInfo && session.branchInfo.email) || currentUserEmail;
  const docId = (code + '__' + branchEmail).replace(/[\/\s]/g,'_');
  const st = promoBoardChecklist[code] = promoBoardChecklist[code] || {ordered:false, shelf:false, offshelf:false};
  st[field] = checked;
  // הסימון חייב להחזיק לאורך כל החודש: מבצע שסומן נעלם מהרשימה, ואם הרשומה
  // הייתה נמחקת אחרי 24 שעות (כמו קודם) הוא היה חוזר לרשימה כאילו לא טופל.
  // 45 יום מכסים חודש מבצעים מלא עם מרווח.
  const expireAt = new Date(Date.now() + 45*24*60*60*1000);
  db.collection('purchasingPromoChecklist').doc(docId).set({
    branchEmail: branchEmail, promoCode: code,
    ordered: st.ordered, shelf: st.shelf, offshelf: st.offshelf,
    expireAt: expireAt,
    updatedAt: firebase.firestore.FieldValue.serverTimestamp()
  }, {merge:true}).catch(function(err){ toast('שגיאה בשמירה: ' + err.message); });
  if(checked && !fromUndo) pbShowUndo(code, field);
  else if(!fromUndo) pbHideUndo();
  renderPromoBoard();
}

/* ---------- ייצוא: הדפסה (HTML מעוצב) / WhatsApp / מייל (טקסט נקי) ---------- */
function pbReportRows(){
  const allRows = promoBoardBuildRows();
  const st = pbStatus;
  // בדוח: רק מבצעים פתוחים (בתוך הסינון הנוכחי) - שלא הוזמנו ו/או שלא
  // שולטו במלואם. מבצע שהוזמן ושולט לא מופיע בדוח בכלל.
  const filtered = allRows.filter(pbMatchesFilters);
  const rows = filtered.filter(r => !st(r.id).ordered || !pbSignageDone(r));
  const bySection = {};
  rows.forEach(function(r){ (bySection[r.section||'ללא שיוך']=bySection[r.section||'ללא שיוך']||[]).push(r); });
  return {rows, st, bySection,
    notOrdered: rows.filter(r=>!st(r.id).ordered).length,
    notSigned: rows.filter(r=>!pbSignageDone(r)).length};
}

/* טקסט פשוט (ל-WhatsApp/מייל, שלא תומכים ב-HTML מעוצב) — עדיין קריא ומסודר:
   כותרות סקשן עם קו מפריד, שורה לכל מבצע עם ✅/❌ ברור לכל צ'ק-בוקס. */
function pbBuildReportText(){
  const {rows, st, bySection, notOrdered, notSigned} = pbReportRows();
  const today = new Date().toLocaleDateString('he-IL');
  let lines = [
    `📋 *מבצעים פתוחים — ${session.branchName||''}*`,
    `📅 ${today}   |   לא הוזמנו: ${notOrdered}   |   לא שולטו: ${notSigned}`,
    '━━━━━━━━━━━━━━━━━━',
  ];
  if(!rows.length) lines.push('', '✅ כל המבצעים הוזמנו ושולטו');
  Object.keys(bySection).sort((a,b)=>a.localeCompare(b,'he')).forEach(function(sec){
    lines.push('', `📍 *${sec}*`);
    bySection[sec].forEach(function(row){
      const s = st(row.id);
      const missing = [];
      if(!s.ordered) missing.push('❌ לא הוזמן');
      if(!s.shelf) missing.push('❌ לא שולט מדף');
      if(row.showOffShelf && !s.offshelf) missing.push('❌ לא שולט חוץ מדף');
      lines.push(`• #${row.id} ${row.title||''} (${row.supplier||''})`, `   ${missing.join('   ')}`);
    });
  });
  return lines.join('\n');
}

/* דוח HTML מעוצב, ל-PDF/הדפסה. שורה עם משהו חסר מקבלת רקע ורוד + תגית
   אדומה בולטת ("✗ לא X"), כדי שאפשר לזהות מיד מה עוד צריך לטפל בו,
   בדיוק לפי ההדמיה שאושרה. */
function pbBuildReportHTML(){
  const {rows, st, bySection, notOrdered, notSigned} = pbReportRows();
  const today = new Date().toLocaleDateString('he-IL');
  // בדוח מופיעים רק החוסרים - תגית אדומה לכל מה שעוד לא בוצע.
  const chip = function(ok, doneLabel, missingLabel){
    return ok ? ''
      : `<span style="display:inline-flex;align-items:center;gap:4px;padding:3px 10px;border-radius:14px;font-size:12.5px;font-weight:800;background:#FDEAEA;color:#C0392B;border:1px solid #C0392B;">✗ ${missingLabel}</span>`;
  };
  let sectionsHtml = '';
  Object.keys(bySection).sort((a,b)=>a.localeCompare(b,'he')).forEach(function(sec){
    const secRows = bySection[sec];
    sectionsHtml += `
      <div style="margin-bottom:22px;">
        <div style="display:flex;align-items:center;justify-content:space-between;border-bottom:2px solid #1B221E;padding-bottom:6px;margin-bottom:10px;">
          <h2 style="font-size:16px;margin:0;">📍 ${sec}</h2>
          <span style="font-size:12.5px;color:#666;">${secRows.length} פתוחים</span>
        </div>
        ${secRows.map(function(row){
          const s = st(row.id);
          return `
          <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;padding:11px 0;border-bottom:1px solid #eee;">
            <div>
              <div style="font-weight:700;font-size:14px;">${row.title||''} <span style="font-weight:400;color:#888;font-size:12px;">· ${row.supplier||''} · מבצע ${row.id}</span></div>
            </div>
            <div style="display:flex;gap:6px;flex-shrink:0;flex-wrap:wrap;justify-content:flex-end;">
              ${chip(s.ordered,'הוזמן','לא הוזמן')}
              ${chip(s.shelf,'מדף','לא שולט מדף')}
              ${row.showOffShelf ? chip(s.offshelf,'חוץ מדף','לא שולט חוץ מדף') : ''}
            </div>
          </div>`;
        }).join('')}
      </div>
    `;
  });
  return `
    <html dir="rtl" lang="he"><head><meta charset="UTF-8"><title>דוח מבצעים</title></head>
    <body style="font-family:Arial,Helvetica,sans-serif;color:#1B221E;padding:28px;max-width:800px;margin:0 auto;">
      <div style="border-bottom:3px solid #1B221E;padding-bottom:14px;margin-bottom:20px;">
        <h1 style="margin:0 0 4px;font-size:22px;">📋 מבצעים פתוחים - לא הוזמנו / לא שולטו</h1>
        <div style="color:#666;font-size:13.5px;">${session.branchName||''} · ${today} · לא הוזמנו: ${notOrdered} · לא שולטו: ${notSigned}</div>
      </div>
      ${rows.length ? sectionsHtml : '<div style="padding:30px;text-align:center;font-size:16px;color:#3D7A4F;font-weight:700;">✅ כל המבצעים הוזמנו ושולטו</div>'}
    </body></html>
  `;
}

/* יוצר PDF אמיתי "מאחורי הקלעים" (בלי לפתוח חלון הדפסה), ופותח את חלונית
   השיתוף המקורית של המכשיר עם ה-PDF כבר מצורף. שם צריך עדיין ללחוץ פעם
   אחת על וואטסאפ/מייל/כל אפליקציה אחרת - זו לא הגבלה של הקוד שלנו: שום
   אתר לא יכול "לבחור בשבילכם" לאיזו אפליקציה לשלוח, מטעמי אבטחת מכשיר -
   אבל ברגע שבוחרים, ה-PDF כבר שם, בלי לצרף ידנית.
   דורש html2canvas + jsPDF (נטענים אוטומטית מ-CDN בפעם הראשונה). */
function pbLoadPdfLibs(){
  if(window.html2canvas && window.jspdf) return Promise.resolve();
  const load = (src) => new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src; s.onload = resolve; s.onerror = () => reject(new Error('טעינת ' + src + ' נכשלה'));
    document.head.appendChild(s);
  });
  return load('https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js')
    .then(() => load('https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js'));
}
function pbExportPdfShare(btn){
  // גרסה פשוטה ואמינה: תמיד מורידה את ה-PDF (בלי לנסות navigator.share
  // בכלל) - את/ה פותחים וואטסאפ/ג'ימייל בעצמכם ומצרפים ידנית. ויתרנו
  // בכוונה על "שיתוף ישיר" אחרי כמה ניסיונות שנכשלו עם אותה שגיאה בדיוק
  // גם אחרי גישות שונות מבנית - נראה שזו הגבלה של המכשיר/דפדפן הספציפי,
  // לא משהו שניתן לתקן מצד הקוד.
  const originalText = btn ? btn.textContent : null;
  const setBtn = (t) => { if(btn) btn.textContent = t; };
  setBtn('⏳ טוען ספריות...');
  pbLoadPdfLibs().then(function(){
    setBtn('⏳ מכין תמונה...');
    const holder = document.createElement('div');
    holder.setAttribute('dir', 'rtl');
    holder.style.cssText = 'position:fixed;left:-9999px;top:0;width:794px;background:#fff;box-sizing:border-box;overflow:hidden;';
    holder.innerHTML = pbBuildReportHTML().replace(/^[\s\S]*<body[^>]*>/,'').replace(/<\/body>[\s\S]*$/,'');
    document.body.appendChild(holder);
    return html2canvas(holder, {backgroundColor:'#ffffff', scale:2, width:794, windowWidth:794}).then(function(canvas){
      document.body.removeChild(holder);
      setBtn('⏳ בונה PDF...');
      const { jsPDF } = window.jspdf;
      const pdf = new jsPDF('p', 'pt', 'a4');
      const pageWidth = pdf.internal.pageSize.getWidth();
      const pageHeight = pdf.internal.pageSize.getHeight();
      const imgWidth = pageWidth;
      const imgHeight = canvas.height * imgWidth / canvas.width;
      const imgData = canvas.toDataURL('image/png');
      let heightLeft = imgHeight;
      let position = 0;
      pdf.addImage(imgData, 'PNG', 0, position, imgWidth, imgHeight);
      heightLeft -= pageHeight;
      while(heightLeft > 0){
        position = heightLeft - imgHeight;
        pdf.addPage();
        pdf.addImage(imgData, 'PNG', 0, position, imgWidth, imgHeight);
        heightLeft -= pageHeight;
      }
      return pdf.output('blob');
    });
  }).then(function(blob){
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = 'דוח-מבצעים.pdf'; a.click();
    // פותח את ה-PDF גם בכרטיסייה חדשה - כך רואים אותו מיד ולא צריך לחפש
    // בתיקיית ההורדות של הטלפון כדי לוודא שהוא באמת שם.
    window.open(url, '_blank');
    setTimeout(function(){ URL.revokeObjectURL(url); }, 60000);
    toast('ה-PDF נפתח בכרטיסייה חדשה, וגם ירד לתיקיית ההורדות — אפשר לפתוח משם וואטסאפ/מייל ולצרף');
  }).catch(function(err){
    console.error('pbExportPdfShare failed:', err);
    toast('שגיאה ביצירת ה-PDF: ' + err.message);
  }).finally(function(){
    setBtn(originalText);
  });
}
