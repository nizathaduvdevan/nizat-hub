/* ============================================================
   purchasing-promo-upload.js
   ------------------------------------------------------------
   מסך ניהול תוכן לרכש: "תצוגת מוצרים / חוברת מבצעים" (שם זמני).
   מעלה 2 קבצי PDF + קטלוג ל-Firebase Storage, שולח קישורים ל-
   Cloud Function parse_promo_booklet לתצוגה מקדימה, ורק בלחיצה
   על "פרסם לסניפים" כותב בפועל ל-promoBooklet/promoProducts.

   דורש: firebase-init.js כבר טעון (משתנה גלובלי db, ו-firebase.auth()
   פעיל), וכן firebase-storage-compat.js בתגית <script> ב-index.html.

   נטען כמו שאר קבצי המודולים: <script src="purchasing-promo-upload.js"></script>
   אחרי firebase-init.js, ולפני navigation.js אם navigation.js קורא לפונקציה
   viewPurchasingPromoUpload בזמן טעינה (בדרך כלל לא, כי היא רק על goTo).

   ------------------------------------------------------------
   קיבעון קבצים: כל 4 השקעים (ספקים / תצוגה / קטלוג / תמונות) נשמרים
   ב-Firestore (siteTexts/purchasingPromoNotice) עם URL + שם קובץ +
   תאריך עדכון נפרד לכל שקע. בכניסה למסך נטען המצב הזה ומוצג בכל שקע.
   בלחיצה על "בדוק ותצוגה מקדימה" מועלה מחדש רק קובץ שנבחר בפועל באותה
   פעימה - שקע שלא נגעת בו ממשיך להשתמש ב-URL השמור, כך שאפשר לרענן
   קובץ בודד בלי להחליף את כל השאר.

   תיקון אוקטובר 2026 - קישורים שנמחקו:
   המסך מתרנדר מחדש בכל פעם שהנתונים ב-Firestore משתנים (למשל באמצע פרסום,
   כשה-Cloud Function כותבת ל-promoBooklet). כל רינדור קרא מחדש את המסמך
   השמור ודרס את הקישורים שהועלו זה עתה בערכים הישנים (null) - ואז הפרסום
   שמר null במקום הקישורים. עכשיו:
   1) טעינת המצב השמור לא דורסת קובץ/קישור שכבר קיים בזיכרון של המסך.
   2) הפרסום משתמש בקישורים שנשמרו ברגע שהתצוגה המקדימה הצליחה.
   3) שקע שיש לו שם קובץ אבל אין לו קישור מסומן "יש לבחור את הקובץ מחדש".

   נובמבר 2026 - מצב SALE (ימי מכירות, 2-3 פעמים בשנה):
   בימי SALE רכש שולח קובץ PDF אחד במבנה אחר לגמרי (שורה לכל מותג, בלי
   ברקודים): מס מבצע | ספק (תא ממוזג) | עמודה ללא כותרת (מתעלמים) | מותג/מוצר |
   תצוגה | מבצע לצרכן | שילוט | הערות. במצב הזה הקובץ מפוענח כאן בדפדפן
   (pdf.js) - בלי Cloud Function - ונכתב ישירות ל-promoBooklet (כל מבצע
   מסומן sale:true), לארכיון promoBookletArchive/SALE-YYYY-MM (לא דורס את
   החוברת החודשית הרגילה בארכיון), ול-siteTexts/purchasingPromoNotice
   (mode:'sale'). פרסום רגיל של חוברת חודשית מחזיר mode:'regular'.
============================================================ */

const CLOUD_FUNCTION_URL = "https://us-central1-nizat-hub.cloudfunctions.net/parse_promo_booklet";

let purchasingUploadState = {
  supplierFile: null,
  displayFile: null,
  catalogFile: null,
  imagesFile: null,
  supplierFileUrl: null,
  displayFileUrl: null,
  catalogFileUrl: null,
  imagesFileUrl: null,
  supplierFileName: null,
  displayFileName: null,
  catalogFileName: null,
  imagesFileName: null,
  previewSummary: null,
  mode: 'regular',          // 'regular' | 'sale'
  saleFile: null,           // קובץ ה-PDF של ה-SALE שנבחר בפעימה הנוכחית
  saleParsed: null,         // תוצאת הפענוח {promos, label, startKey, startDate, endDate, warnings}
  saleLabel: '',            // שם ה-SALE (ניתן לעריכה לפני פרסום)
  salePublishing: false,
  publishedMode: null,      // מה פורסם כרגע לסניפים (מתוך siteTexts)
  publishedSaleLabel: null,
};

/* ---------- View: renders into #content, called from navigation.js via goTo('purchasing-promo-upload') ---------- */
function viewPurchasingPromoUpload(){
  setTimeout(renderPurchasingUploadUI, 0); // let #content mount first
  return `
    <div class="page-head">
      <h1>תצוגת מוצרים / חוברת מבצעים <span style="font-weight:400;color:#888;font-size:14px;">(שם זמני)</span></h1>
      <p>ניהול תוכן · רכש</p>
    </div>
    <div id="ppu-root"></div>
  `;
}

function renderPurchasingUploadUI(){
  const root = document.getElementById('ppu-root');
  if(!root) return;
  root.innerHTML = `
    <style>
      .ppu-card{background:#fff;border:1px solid #ddd;border-radius:12px;padding:18px 20px;margin-bottom:14px;}
      .ppu-card h2{font-size:15px;font-weight:800;margin:0 0 6px;}
      .ppu-hint{font-size:12.5px;color:#777;margin-bottom:10px;line-height:1.6;}
      .ppu-input, .ppu-textarea{width:100%;border:1px solid #ddd;border-radius:8px;padding:10px 12px;font-family:inherit;font-size:14px;box-sizing:border-box;}
      .ppu-textarea{min-height:80px;resize:vertical;}
      .ppu-slot{border:1.5px dashed #ddd;border-radius:10px;padding:14px;margin-bottom:10px;display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;}
      .ppu-slot.filled{border-style:solid;border-color:#4E7A3A;background:#EAF1E4;}
      .ppu-slot-title{font-weight:700;font-size:14px;}
      .ppu-slot-meta{font-size:12px;color:#777;}
      .ppu-btn{border:1px solid #4E7A3A;background:#fff;color:#4E7A3A;border-radius:8px;padding:8px 16px;font-family:inherit;font-size:13px;font-weight:700;cursor:pointer;}
      .ppu-btn.filled{background:#4E7A3A;color:#fff;}
      .ppu-actions{display:flex;gap:12px;margin-top:16px;}
      .ppu-primary{background:#4E7A3A;color:#fff;border:none;border-radius:10px;padding:13px 22px;font-family:inherit;font-size:15px;font-weight:800;cursor:pointer;}
      .ppu-primary:disabled{background:#B7C4AE;cursor:not-allowed;}
      .ppu-secondary{background:#fff;border:1px solid #ddd;border-radius:10px;padding:13px 18px;font-family:inherit;font-size:14px;font-weight:600;cursor:pointer;}
      .ppu-preview{display:none;border:1px solid #ddd;border-radius:10px;padding:14px;margin-top:14px;background:#f7f7f5;}
      .ppu-preview.open{display:block;}
      .ppu-row{display:flex;align-items:center;gap:8px;font-size:13.5px;padding:5px 0;}
      .ppu-row.ok{color:#3D7A4F;} .ppu-row.warn{color:#B4611E;}
      .ppu-status{margin-top:14px;padding:12px 14px;border-radius:8px;font-size:13.5px;display:none;}
      .ppu-status.show{display:flex;align-items:center;gap:10px;}
      .ppu-status.busy{background:#EAF1E4;color:#3D6B2E;}
      .ppu-status.error{background:#FBECDD;color:#B4611E;}
      .ppu-status.success{background:#E7F2E9;color:#3D7A4F;font-weight:700;}
      .ppu-spinner{width:16px;height:16px;border:2.5px solid rgba(0,0,0,.15);border-top-color:currentColor;border-radius:50%;animation:ppu-spin 0.8s linear infinite;flex-shrink:0;}
      @keyframes ppu-spin{to{transform:rotate(360deg);}}
      .ppu-mode{display:flex;gap:10px;flex-wrap:wrap;}
      .ppu-mode-btn{flex:1;min-width:200px;border:2px solid #ddd;background:#fff;border-radius:10px;padding:12px 14px;font-family:inherit;font-size:14.5px;font-weight:800;cursor:pointer;text-align:right;color:#666;}
      .ppu-mode-btn small{display:block;font-weight:400;font-size:12px;color:#888;margin-top:3px;}
      .ppu-mode-btn.on{border-color:#4E7A3A;background:#EAF1E4;color:#3D6B2E;}
      .ppu-mode-btn.sale.on{border-color:#B4611E;background:#FBECDD;color:#8A4A15;}
      .ppu-live{font-size:12.5px;margin-top:10px;color:#777;}
      .ppu-sale-table-wrap{max-height:520px;overflow:auto;border:1px solid #ddd;border-radius:8px;background:#fff;margin-top:10px;}
      .ppu-sale-table{width:100%;border-collapse:collapse;font-size:12.5px;}
      .ppu-sale-table th{position:sticky;top:0;background:#f1f1ee;font-weight:800;text-align:right;padding:7px 8px;border-bottom:1px solid #ddd;white-space:nowrap;}
      .ppu-sale-table td{padding:6px 8px;border-bottom:1px solid #eee;vertical-align:top;}
      .ppu-sale-table tr.flag td{background:#FBECDD;}
      .ppu-sale-table td.c{white-space:nowrap;font-weight:700;}
      .ppu-chip{display:inline-block;font-size:12px;padding:2px 9px;border-radius:20px;background:#EAF1E4;color:#3D6B2E;margin:2px 0 2px 6px;}
    </style>

    <div class="ppu-card">
      <h2>סוג הקובץ</h2>
      <div class="ppu-hint">רוב החודשים מעלים חוברת רגילה (2 קבצי PDF). בימי SALE של הרשת מגיע קובץ PDF אחד במבנה אחר — בחרו "SALE".</div>
      <div class="ppu-mode">
        <button type="button" class="ppu-mode-btn ${purchasingUploadState.mode==='regular'?'on':''}" onclick="ppuSetMode('regular')">📖 חוברת חודשית רגילה<small>קובץ ספקים + קובץ תצוגה</small></button>
        <button type="button" class="ppu-mode-btn sale ${purchasingUploadState.mode==='sale'?'on':''}" onclick="ppuSetMode('sale')">🏷️ SALE · ימי מכירות<small>קובץ PDF אחד · שורה לכל מותג</small></button>
      </div>
      <div class="ppu-live" id="ppuLiveMode"></div>
    </div>

    <div class="ppu-card">
      <h2>כותרת</h2>
      <div class="ppu-hint">כותרת הסבב הנוכחי, כפי שתוצג לסניפים.</div>
      <input class="ppu-input" id="ppuTitle" type="text" placeholder="לדוגמה: מבצעים ספטמבר–אוקטובר 2026">
    </div>

    <div class="ppu-card">
      <h2>טקסט חופשי</h2>
      <div class="ppu-hint">הערות/עדכונים שוטפים מרכש בנוגע לאחד המבצעים הרשתיים של החודש (לא הודעה נפרדת — מופיע בראש עמוד המבצעים לסניפים).</div>
      <textarea class="ppu-textarea" id="ppuNotes" placeholder="לדוגמה: מבצע 8103 בוטל החל מה-15.9 עקב חוסר במלאי אצל הספק."></textarea>
    </div>

    <div id="ppuRegularBox" style="display:${purchasingUploadState.mode==='regular'?'block':'none'};">
    <div class="ppu-card">
      <h2>העלאת קבצים</h2>
      <div class="ppu-hint">שני קבצי החוברת מתעדכנים כל סבב מבצעים. קובץ הקטלוג נשאר קבוע לאורך זמן. כל שקע נשמר בנפרד - אפשר לרענן קובץ אחד בלבד בלי לגעת בשאר.</div>

      <div class="ppu-slot" id="ppuSlot_supplier">
        <div><div class="ppu-slot-title">קובץ מבצעים 1 (ספקים)</div><div class="ppu-slot-meta" data-orig="PDF · מסודר לפי ספק">PDF · מסודר לפי ספק</div></div>
        <div>
          <input type="file" accept="application/pdf" id="ppuFile_supplier" style="display:none" onchange="ppuFileSelected('supplier', this.files[0])">
          <button class="ppu-btn" onclick="document.getElementById('ppuFile_supplier').click()">בחר קובץ</button>
        </div>
      </div>

      <div class="ppu-slot" id="ppuSlot_display">
        <div><div class="ppu-slot-title">קובץ מבצעים 2 (תצוגה)</div><div class="ppu-slot-meta" data-orig="PDF · מסודר לפי הנחיות תצוגה">PDF · מסודר לפי הנחיות תצוגה</div></div>
        <div>
          <input type="file" accept="application/pdf" id="ppuFile_display" style="display:none" onchange="ppuFileSelected('display', this.files[0])">
          <button class="ppu-btn" onclick="document.getElementById('ppuFile_display').click()">בחר קובץ</button>
        </div>
      </div>

      <div class="ppu-slot" id="ppuSlot_catalog">
        <div><div class="ppu-slot-title">קובץ מוצרים כללי (קטלוג)</div><div class="ppu-slot-meta" data-orig="Excel · נשאר קבוע, מעלים רק כשיש שינוי אמיתי">Excel · נשאר קבוע, מעלים רק כשיש שינוי אמיתי</div></div>
        <div>
          <input type="file" accept=".xlsx,.xls" id="ppuFile_catalog" style="display:none" onchange="ppuFileSelected('catalog', this.files[0])">
          <button class="ppu-btn" onclick="document.getElementById('ppuFile_catalog').click()">בחר קובץ (אופציונלי)</button>
        </div>
      </div>

      <div class="ppu-slot" id="ppuSlot_images">
        <div><div class="ppu-slot-title">קובץ תמונות מוצרים (קישורים)</div><div class="ppu-slot-meta" data-orig="Excel · מהאתר · המגוון גדל, מומלץ לרענן מדי פעם">Excel · מהאתר · המגוון גדל, מומלץ לרענן מדי פעם</div></div>
        <div>
          <input type="file" accept=".xlsx,.xls" id="ppuFile_images" style="display:none" onchange="ppuFileSelected('images', this.files[0])">
          <button class="ppu-btn" onclick="document.getElementById('ppuFile_images').click()">בחר קובץ (אופציונלי)</button>
        </div>
      </div>
    </div>

    <div class="ppu-actions">
      <button class="ppu-secondary" onclick="ppuRunPreview()">🔍 בדוק ותצוגה מקדימה</button>
      <button class="ppu-primary" id="ppuPublishBtn" disabled onclick="ppuPublish()">✅ פרסם לסניפים</button>
    </div>

    <div class="ppu-status" id="ppuStatus"></div>
    <div class="ppu-preview" id="ppuPreviewBox"></div>
    </div>

    <div id="ppuSaleBox" style="display:${purchasingUploadState.mode==='sale'?'block':'none'};">
      <div class="ppu-card">
        <h2>קובץ SALE</h2>
        <div class="ppu-hint">
          קובץ PDF אחד מרכש. העמודות שנקראות: מס מבצע · ספק · מותג/מוצר · תצוגה · מבצע לצרכן · שילוט · הערות
          (העמודה השלישית — "חופשי ..."/ברקוד — לא נקראת). ספק שמופיע רק בשורה הראשונה של קבוצה חל גם על השורות שמתחתיו.
          הקובץ נקרא כאן בדפדפן — שום דבר לא נשמר עד הלחיצה על "פרסם".
        </div>
        <div class="ppu-slot ${purchasingUploadState.saleFile?'filled':''}" id="ppuSlot_sale">
          <div><div class="ppu-slot-title">קובץ מבצעי SALE</div><div class="ppu-slot-meta">${purchasingUploadState.saleFile ? 'נבחר: ' + ppuEsc(purchasingUploadState.saleFile.name) : 'PDF · שורה לכל מותג'}</div></div>
          <div>
            <input type="file" accept="application/pdf" id="ppuFile_sale" style="display:none" onchange="ppuSaleFileSelected(this.files[0])">
            <button class="ppu-btn ${purchasingUploadState.saleFile?'filled':''}" onclick="document.getElementById('ppuFile_sale').value='';document.getElementById('ppuFile_sale').click()">${purchasingUploadState.saleFile?'החלף קובץ':'בחר קובץ'}</button>
          </div>
        </div>
      </div>
      <div class="ppu-actions">
        <button class="ppu-secondary" onclick="ppuSaleRunPreview()">🔍 קרא קובץ ותצוגה מקדימה</button>
        <button class="ppu-primary" id="ppuSalePublishBtn" ${(purchasingUploadState.saleParsed && !purchasingUploadState.salePublishing)?'':'disabled'} onclick="ppuSalePublish()">✅ פרסם SALE לסניפים</button>
      </div>
      <div class="ppu-status" id="ppuSaleStatus"></div>
      <div class="ppu-preview" id="ppuSalePreviewBox"></div>
    </div>
  `;
  ppuLoadPersistedState();
  // אחרי רינדור מחדש (שינוי נתונים ב-Firestore) - מחזירים את התצוגה המקדימה של ה-SALE
  if(purchasingUploadState.saleParsed) ppuSaleRenderPreview();
  if(purchasingUploadState.salePublishing) ppuSaleSetStatus('busy', 'מפרסם את ה-SALE לסניפים...');
}

/* ---------- החלפת מצב: חוברת רגילה / SALE ---------- */
function ppuSetMode(mode){
  purchasingUploadState.mode = mode;
  renderPurchasingUploadUI();
}
function ppuEsc(s){
  return String(s==null?'':s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}

/* ---------- Load whatever is currently saved (per-slot URL/name/date + title/notes) from Firestore ---------- */
function ppuLoadPersistedState(){
  db.collection('siteTexts').doc('purchasingPromoNotice').get().then(doc => {
    if(!doc.exists) return;
    const d = doc.data();
    const st = purchasingUploadState;
    // לא דורסים ערך שכבר קיים בזיכרון (קובץ שהועלה בפעימה הנוכחית) - ראו
    // הסבר בראש הקובץ. ממלאים רק שקעים שעדיין ריקים.
    ['supplier','display','catalog','images'].forEach(function(kind){
      if(!st[kind + 'FileUrl']) st[kind + 'FileUrl'] = d[kind + 'FileUrl'] || null;
      if(!st[kind + 'FileName']) st[kind + 'FileName'] = d[kind + 'FileName'] || null;
    });

    st.publishedMode = d.mode || 'regular';
    st.publishedSaleLabel = d.saleLabel || null;
    const liveEl = document.getElementById('ppuLiveMode');
    if(liveEl){
      liveEl.innerHTML = st.publishedMode === 'sale'
        ? `כרגע מוצג לסניפים: <b style="color:#B4611E;">🏷️ SALE${st.publishedSaleLabel ? ' · ' + ppuEsc(st.publishedSaleLabel) : ''}</b>. כשה-SALE נגמר — מפרסמים חוברת רגילה כרגיל והיא מחליפה אותו.`
        : 'כרגע מוצגת לסניפים: <b>חוברת חודשית רגילה</b>.';
    }

    const titleEl = document.getElementById('ppuTitle');
    const notesEl = document.getElementById('ppuNotes');
    if(titleEl && !titleEl.value) titleEl.value = d.title || '';
    if(notesEl && !notesEl.value) notesEl.value = d.notes || '';

    ['supplier','display','catalog','images'].forEach(function(kind){
      if(st[kind + 'File']) ppuShowChosenFile(kind, st[kind + 'File']); // נבחר בפעימה הנוכחית - משחזרים אחרי רינדור
      else ppuMarkPersistedSlot(kind, st[kind + 'FileName'], d[kind + 'UpdatedAt'], st[kind + 'FileUrl']);
    });

    // אחרי רינדור מחדש: מחזירים את התצוגה המקדימה ואת כפתור הפרסום למצבם
    if(st.previewSummary){
      ppuRenderPreview(st.previewSummary);
      const pubBtn = document.getElementById('ppuPublishBtn');
      if(pubBtn) pubBtn.disabled = !!st.publishing;
    }
    if(st.publishing) ppuSetStatus('busy', 'מפרסם לסניפים - מריץ פענוח שוב וכותב ל-Firestore (הפעולה הארוכה ביותר, אל תסגרו את הדף)...');
  }).catch(err => console.error('ppuLoadPersistedState failed', err));
}

/* ---------- Show, in a given slot, which file is already saved and when it was last updated ---------- */
function ppuMarkPersistedSlot(kind, name, updatedAt, url){
  if(!name) return; // nothing saved yet for this slot - leave the default hint text as-is
  const slot = document.getElementById('ppuSlot_' + kind);
  if(!slot) return;
  const meta = slot.querySelector('.ppu-slot-meta');
  if(!meta.dataset.orig) meta.dataset.orig = meta.textContent;
  const orig = meta.dataset.orig;
  // קובץ PDF בלי קישור שמור לא באמת זמין - צריך לבחור אותו מחדש.
  // (קטלוג/תמונות בלי קישור עדיין עובדים: הפונקציה משתמשת בעותק האחרון שב-Storage.)
  if(!url && (kind === 'supplier' || kind === 'display')){
    slot.classList.remove('filled');
    meta.textContent = orig + ' · ⚠️ הקובץ ' + name + ' לא זמין - יש לבחור את הקובץ מחדש';
    return;
  }
  slot.classList.add('filled');
  const dateStr = (updatedAt && updatedAt.toDate) ? updatedAt.toDate().toLocaleDateString('he-IL') : '';
  meta.textContent = orig + ' · שמור כרגע: ' + name + (dateStr ? ' (עודכן ' + dateStr + ')' : '');
}

/* מציג שורת סטטוס עם ספינר + טיימר שנספר בזמן אמת, כדי שיהיה ברור
   שמשהו קורה ברקע (במקום מסך "מת" בלי שום משוב). kind: 'busy'|'error'|'success'. */
let ppuStatusTimer = null;
let ppuStatusStart = null;
function ppuSetStatus(kind, text){
  const el = document.getElementById('ppuStatus');
  if(!el) return;
  clearInterval(ppuStatusTimer);
  el.className = 'ppu-status show ' + kind;
  if(kind === 'busy'){
    ppuStatusStart = Date.now();
    const render = () => {
      const secs = Math.floor((Date.now() - ppuStatusStart) / 1000);
      el.innerHTML = `<span class="ppu-spinner"></span><span>${text} (${secs} שניות... זה יכול לקחת עד כ-2 דקות, אל תסגרו את הדף)</span>`;
    };
    render();
    ppuStatusTimer = setInterval(render, 1000);
  } else {
    el.innerHTML = (kind==='success' ? '✅ ' : '⚠️ ') + text;
  }
}
function ppuClearStatus(){
  clearInterval(ppuStatusTimer);
  const el = document.getElementById('ppuStatus');
  if(el){ el.className = 'ppu-status'; el.innerHTML=''; }
}

/* ---------- File selection: just remember it locally, upload happens on "בדוק" ---------- */
function ppuFileSelected(kind, file){
  if(!file) return;
  const st = purchasingUploadState;
  st[kind + 'File'] = file;
  st[kind + 'FileUrl'] = null;   // קובץ חדש - הקישור ייקבע בהעלאה שבתצוגה המקדימה
  st.previewSummary = null;      // חייבים להריץ תצוגה מקדימה מחדש לפני פרסום
  const pubBtn = document.getElementById('ppuPublishBtn');
  if(pubBtn) pubBtn.disabled = true;
  ppuShowChosenFile(kind, file);
}
function ppuShowChosenFile(kind, file){
  const slot = document.getElementById('ppuSlot_' + kind);
  if(!slot) return;
  slot.classList.add('filled');
  const btn = slot.querySelector('.ppu-btn');
  if(btn){
    btn.classList.add('filled');
    btn.textContent = 'הוחלף: ' + file.name;
  }
}

/* ---------- Upload one file to Storage, return its download URL ---------- */
function ppuUploadToStorage(file, path){
  const ref = firebase.storage().ref().child(path);
  return ref.put(file).then(snap => snap.ref.getDownloadURL());
}

/* ---------- Preview: upload only files chosen this session; reuse saved URLs for the rest ---------- */
function ppuRunPreview(){
  const st = purchasingUploadState;
  if(!st.supplierFile && !st.supplierFileUrl){
    toast('לא נבחר קובץ ספקים, ואין קובץ שמור מקודם - יש לבחור קובץ.');
    return;
  }
  if(!st.displayFile && !st.displayFileUrl){
    toast('לא נבחר קובץ תצוגה, ואין קובץ שמור מקודם - יש לבחור קובץ.');
    return;
  }
  ppuSetStatus('busy', 'מעלה קבצים...');

  const stamp = Date.now();
  const uploads = [];
  if(st.supplierFile){
    uploads.push(
      ppuUploadToStorage(st.supplierFile, `purchasing/${stamp}_supplier.pdf`)
        .then(url => { st.supplierFileUrl = url; })
    );
  }
  if(st.displayFile){
    uploads.push(
      ppuUploadToStorage(st.displayFile, `purchasing/${stamp}_display.pdf`)
        .then(url => { st.displayFileUrl = url; })
    );
  }
  if(st.catalogFile){
    uploads.push(
      ppuUploadToStorage(st.catalogFile, `purchasing/latest_catalog.xlsx`)
        .then(url => { st.catalogFileUrl = url; })
    );
  }
  if(st.imagesFile){
    uploads.push(
      ppuUploadToStorage(st.imagesFile, `purchasing/latest_images.xlsx`)
        .then(url => { st.imagesFileUrl = url; })
    );
  }

  Promise.all(uploads)
    .then(() => {
      ppuSetStatus('busy', 'הקבצים הועלו. מריץ פענוח (הצעד הכי איטי - יכול לקחת דקה-שתיים)...');
      return firebase.auth().currentUser.getIdToken();
    })
    .then(idToken => {
      const payload = {
        mode: 'preview',
        supplierFileUrl: st.supplierFileUrl,
        displayFileUrl: st.displayFileUrl,
      };
      if(st.catalogFileUrl) payload.catalogFileUrl = st.catalogFileUrl;
      if(st.imagesFileUrl) payload.imagesFileUrl = st.imagesFileUrl;
      return fetch(CLOUD_FUNCTION_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + idToken },
        body: JSON.stringify(payload),
      });
    })
    .then(r => r.json())
    .then(summary => {
      if(summary.error){ ppuSetStatus('error', 'שגיאה: ' + summary.error); return; }
      st.previewSummary = summary;
      // הקישורים שבהם התצוגה המקדימה הצליחה - הפרסום ישתמש בהם בדיוק
      st.confirmedUrls = {
        supplier: st.supplierFileUrl, display: st.displayFileUrl,
        catalog: st.catalogFileUrl || null, images: st.imagesFileUrl || null,
      };
      st.bookletMonth = null;
      ppuClearStatus();
      ppuRenderPreview(summary);
      document.getElementById('ppuPublishBtn').disabled = false;
    })
    .catch(err => ppuSetStatus('error', 'שגיאה בתקשורת עם השרת: ' + err.message + ' — אם זה קרה אחרי המתנה ארוכה, ייתכן שזו בעיית timeout; נסו שוב.'));
}

/* ---------- חודש החוברת ----------
   כל פרסום שומר גם עותק של החוברת בארכיון לפי חודש (promoBookletArchive/YYYY-MM).
   "חוברת מבצעים" של הסניפים מציגה תמיד את החוברת האחרונה שפורסמה, ו"מכר
   מבצעים" מנתח את מכר החודש הקודם מול החוברת של אותו חודש מהארכיון - שני
   המסכים עובדים זה לצד זה. לכן חשוב שהחודש שהחוברת נשמרת תחתיו יהיה נכון:
   פרסום עם חודש שגוי ידרוס בארכיון חוברת של חודש אחר. */
const PPU_MONTHS_HE = ['ינואר','פברואר','מרץ','אפריל','מאי','יוני','יולי','אוגוסט','ספטמבר','אוקטובר','נובמבר','דצמבר'];
function ppuMonthLabel(key){
  const m = /^(\d{4})-(\d{2})$/.exec(key||'');
  return m ? `${PPU_MONTHS_HE[parseInt(m[2],10)-1]} ${m[1]}` : (key||'');
}
function ppuMonthOptions(centerKey){
  const now = new Date();
  const base = new Date(now.getFullYear(), now.getMonth(), 1);
  const keys = [];
  for(let d=-3; d<=3; d++){
    const x = new Date(base.getFullYear(), base.getMonth()+d, 1);
    keys.push(`${x.getFullYear()}-${String(x.getMonth()+1).padStart(2,'0')}`);
  }
  if(centerKey && keys.indexOf(centerKey)<0) keys.push(centerKey);
  return keys.sort();
}
function ppuMonthSourceText(src){
  return {filename:'זוהה משם הקובץ', pdf:'זוהה מכותרת ה-PDF', fallback:'לא זוהה בקובץ — הונח החודש הבא', override:'נבחר ידנית'}[src] || '';
}
function ppuSetBookletMonth(key){
  const st = purchasingUploadState;
  st.bookletMonth = key;
  const lbl = document.getElementById('ppuMonthLabel');
  if(lbl) lbl.textContent = ppuMonthLabel(key);
  const warn = document.getElementById('ppuMonthWarn');
  if(warn){
    warn.textContent = 'בודק ארכיון...';
    db.collection('promoBookletArchive').doc(key).get().then(doc=>{
      if(st.bookletMonth!==key) return;
      warn.innerHTML = doc.exists
        ? `⚠ בארכיון כבר קיימת חוברת של ${ppuMonthLabel(key)} (${(doc.data()||{}).promoCount||'?'} מבצעים). הפרסום יחליף אותה. אם זו לא אותה חוברת — בחרו חודש אחר.`
        : `✓ אין עדיין חוברת של ${ppuMonthLabel(key)} בארכיון.`;
      warn.style.color = doc.exists ? '#B4611E' : '#3D7A4F';
    }).catch(()=>{ warn.textContent = ''; });
  }
}

function ppuRenderPreview(summary){
  const box = document.getElementById('ppuPreviewBox');
  box.classList.add('open');
  const flagged = summary.flagged_for_review || [];
  const detectedLen = summary.promo_code_digit_length_detected;
  const monthKey = summary.booklet_month || '';
  purchasingUploadState.bookletMonth = monthKey;
  const monthBlock = monthKey ? `
    <div style="border:2px solid #4E7A3A;border-radius:10px;padding:12px 14px;margin-bottom:12px;background:#fff;">
      <div style="font-size:15px;font-weight:800;">📅 החוברת תישמר כחוברת של: <span id="ppuMonthLabel">${ppuMonthLabel(monthKey)}</span></div>
      <div style="font-size:12.5px;color:#777;margin:4px 0 8px;">${ppuMonthSourceText(summary.booklet_month_source)}. אם החודש לא נכון — בחרו את החודש הנכון לפני הפרסום:</div>
      <select class="ppu-input" style="max-width:240px;" onchange="ppuSetBookletMonth(this.value)">
        ${ppuMonthOptions(monthKey).map(k=>`<option value="${k}" ${k===monthKey?'selected':''}>${ppuMonthLabel(k)}</option>`).join('')}
      </select>
      <div id="ppuMonthWarn" style="font-size:12.5px;margin-top:8px;color:${summary.archive_month_exists?'#B4611E':'#3D7A4F'};">
        ${summary.archive_month_exists
          ? `⚠ בארכיון כבר קיימת חוברת של ${ppuMonthLabel(monthKey)}. הפרסום יחליף אותה. אם זו לא אותה חוברת — בחרו חודש אחר.`
          : `✓ אין עדיין חוברת של ${ppuMonthLabel(monthKey)} בארכיון.`}
      </div>
    </div>` : '';
  box.innerHTML = `
    ${monthBlock}
    <div class="ppu-row ok">✓ ${summary.total_promos} מבצעים זוהו</div>
    ${detectedLen ? `<div class="ppu-row ok">✓ אורך מספר מבצע שזוהה החודש: ${detectedLen} ספרות</div>` : ''}
    <div class="ppu-row ok">✓ ${summary.barcode_catalog_matches}/${summary.barcode_catalog_total} ברקודים תואמו לקטלוג</div>
    <div class="ppu-row ok">✓ ${summary.barcode_image_matches||0}/${summary.barcode_catalog_total} ברקודים עם תמונה</div>
    ${(summary.repaired_codes||[]).length ? `<div class="ppu-row ok">🔧 ${summary.repaired_codes.length} מספרי מבצע ארוכים מדי תוקנו אוטומטית לפי קובץ הספקים:</div>
      <ul style="font-size:12.5px;color:#3D7A4F;margin:4px 0 0;padding-inline-start:20px;">
        ${summary.repaired_codes.map(r => `<li>${r}</li>`).join('')}
      </ul>` : ''}
    ${flagged.length ? `<div class="ppu-row warn">⚠ ${flagged.length} שורות מסומנות לבדיקה ידנית:</div>
      <ul style="font-size:12.5px;color:#B4611E;margin:4px 0 0;padding-inline-start:20px;">
        ${flagged.map(f => `<li>${f.reason} — ${f.desc || ''}</li>`).join('')}
      </ul>` : `<div class="ppu-row ok">✓ אין שורות שדורשות בדיקה ידנית</div>`}
  `;
}

/* ---------- Publish: same call, mode "publish" — writes to promoBooklet/promoProducts,
   then persists title/notes + every file's URL/name/date to siteTexts/purchasingPromoNotice.
   Only the slots that were actually replaced this session get a new "updated" timestamp -
   unchanged slots keep their previous date. ---------- */
function ppuPublish(){
  const st = purchasingUploadState;
  if(!st.previewSummary){
    toast('יש להריץ קודם "בדוק ותצוגה מקדימה"');
    return;
  }
  document.getElementById('ppuPublishBtn').disabled = true; // מונע לחיצה כפולה בזמן שזה רץ
  st.publishing = true;
  // מקבעים את הקישורים עכשיו, לפני כל המתנה - רינדור מחדש של המסך באמצע
  // הפרסום לא ישנה אותם יותר.
  const urls = Object.assign({
    supplier: st.supplierFileUrl, display: st.displayFileUrl,
    catalog: st.catalogFileUrl || null, images: st.imagesFileUrl || null,
  }, st.confirmedUrls || {});
  if(!urls.supplier || !urls.display){
    toast('חסר קישור לאחד מקובצי ה-PDF - יש לבחור את הקבצים מחדש ולהריץ תצוגה מקדימה');
    st.publishing = false;
    document.getElementById('ppuPublishBtn').disabled = false;
    return;
  }
  const chosen = {
    supplier: st.supplierFile, display: st.displayFile,
    catalog: st.catalogFile, images: st.imagesFile,
  };
  ppuSetStatus('busy', 'מפרסם לסניפים - מריץ פענוח שוב וכותב ל-Firestore (הפעולה הארוכה ביותר, אל תסגרו את הדף)...');
  firebase.auth().currentUser.getIdToken().then(idToken => {
    const payload = {
      mode: 'publish',
      supplierFileUrl: urls.supplier,
      displayFileUrl: urls.display,
    };
    /* החודש שאושר בתצוגה המקדימה (או תוקן ידנית) - כך הפרסום לא מזהה מחדש. */
    if(st.bookletMonth) payload.bookletMonth = st.bookletMonth;
    if(urls.catalog) payload.catalogFileUrl = urls.catalog;
    if(urls.images) payload.imagesFileUrl = urls.images;
    return fetch(CLOUD_FUNCTION_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + idToken },
      body: JSON.stringify(payload),
    });
  })
  .then(r => r.json())
  .then(result => {
    st.publishing = false;
    if(result.error){
      ppuSetStatus('error', 'שגיאה: ' + result.error);
      document.getElementById('ppuPublishBtn').disabled = false;
      return;
    }
    const now = firebase.firestore.FieldValue.serverTimestamp();
    const docPayload = {
      title: val('ppuTitle'),
      notes: val('ppuNotes'),
      supplierFileUrl: urls.supplier,
      displayFileUrl: urls.display,
      mode: 'regular',          // חוברת רגילה מחליפה SALE קודם (אם היה)
      updatedAt: now,
      updatedBy: firebase.auth().currentUser.email,
    };
    // רק שקע שהוחלף בפועל בפעימה הזו מקבל שם/תאריך חדשים - שקע שלא נגעת בו שומר את הישן.
    // קישור לקטלוג/תמונות נכתב רק אם יש כזה - כדי לא למחוק קישור קיים ב-null
    if(urls.catalog) docPayload.catalogFileUrl = urls.catalog;
    if(urls.images) docPayload.imagesFileUrl = urls.images;
    if(chosen.supplier){ docPayload.supplierFileName = chosen.supplier.name; docPayload.supplierUpdatedAt = now; }
    if(chosen.display){ docPayload.displayFileName = chosen.display.name; docPayload.displayUpdatedAt = now; }
    if(chosen.catalog){ docPayload.catalogFileName = chosen.catalog.name; docPayload.catalogUpdatedAt = now; }
    if(chosen.images){ docPayload.imagesFileName = chosen.images.name; docPayload.imagesUpdatedAt = now; }

    db.collection('siteTexts').doc('purchasingPromoNotice').set(docPayload, {merge:true})
      .catch(err => { console.error('siteTexts write failed', err); toast('הפרסום הצליח, אבל שמירת הקישורים לקבצים נכשלה: ' + err.message); });
    if(typeof postFeedEvent==='function') postFeedEvent({department:'purchasing', view:'promoBoard', icon:'📖', title:`חוברת מבצעים חדשה: ${ppuMonthLabel(result.booklet_month || st.bookletMonth)}`, body:`${result.total_promos} מבצעים להזמנה ולשילוט`});
    ppuSetStatus('success', `פורסם בהצלחה! ${result.total_promos} מבצעים נכתבו ל-Firestore ונשמרו בארכיון כחוברת של ${ppuMonthLabel(result.booklet_month || st.bookletMonth)}. אפשר לבדוק עכשיו במסך "חוברת מבצעים".`);
  })
  .catch(err => {
    st.publishing = false;
    ppuSetStatus('error', 'שגיאה בתקשורת עם השרת: ' + err.message + ' — אם זה קרה אחרי המתנה ארוכה (מעל 2-3 דקות), ייתכן שהפרסום בכל זאת הצליח בצד השרת אבל התשובה לא הגיעה בזמן; בדקו את "לוח מבצעים" לפני שמנסים שוב, כדי לא לכתוב פעמיים.');
    document.getElementById('ppuPublishBtn').disabled = false;
  });
}


/* ============================================================
   מצב SALE - פענוח בדפדפן + פרסום ישיר ל-Firestore
============================================================ */

const PPU_PDFJS_VER = '4.10.38';
let ppuPdfjsPromise = null;
/* טעינת pdf.js מה-CDN רק כשצריך (לא מכבידים על טעינת האפליקציה) */
function ppuLoadPdfjs(){
  if(!ppuPdfjsPromise){
    const base = `https://cdn.jsdelivr.net/npm/pdfjs-dist@${PPU_PDFJS_VER}/legacy/build/`;
    ppuPdfjsPromise = import(base + 'pdf.min.mjs').then(function(lib){
      lib.GlobalWorkerOptions.workerSrc = base + 'pdf.worker.min.mjs';
      return lib;
    }).catch(function(err){ ppuPdfjsPromise = null; throw err; });
  }
  return ppuPdfjsPromise;
}

/* PDF → [{items:[{x,y,w,str}]}] בקואורדינטות תצוגה (אחרי סיבוב העמוד) */
function ppuSalePdfToPages(file){
  return Promise.all([ppuLoadPdfjs(), file.arrayBuffer()]).then(function(res){
    const lib = res[0];
    return lib.getDocument({data: new Uint8Array(res[1])}).promise;
  }).then(function(doc){
    const jobs = [];
    for(let i=1;i<=doc.numPages;i++){
      jobs.push(doc.getPage(i).then(function(pg){
        const vp = pg.getViewport({scale:1});
        return pg.getTextContent().then(function(tc){
          return {items: tc.items.filter(t=>t.str && t.str.trim()).map(function(t){
            const p = vp.convertToViewportPoint(t.transform[4], t.transform[5]);
            return {x:p[0], y:p[1], w:t.width, str:t.str};
          })};
        });
      }));
    }
    return Promise.all(jobs);
  });
}

/* ---------- SALE booklet parser (shared by browser + node test) ---------- */
const SALE_HEB_RE = /[֐-׿]/;
const SALE_LAT_RE = /[A-Za-z]/;

/* מחבר את קטעי הטקסט של שורה אחת בתוך תא לפי סדר קריאה מימין לשמאל.
   קטעים בלי עברית שצמודים זה לזה (מספרים, "+1", אנגלית) נשמרים בסדר
   שמאל-לימין כמו שהם מוצגים. */
function saleJoinLine(tokens){
  const t = tokens.slice().sort((a,b)=> (b.x+b.w) - (a.x+a.w));
  // קיבוץ לרצפים: רצף עברי בודד, או רצף של קטעים לא-עבריים רצופים
  const groups = [];
  t.forEach(function(tok){
    const heb = SALE_HEB_RE.test(tok.str);
    const last = groups[groups.length-1];
    if(!heb && last && !last.heb) last.toks.push(tok);
    else groups.push({heb:heb, toks:[tok]});
  });
  let out = '';
  let prevLeft = null;
  // סוגריים בטקסט עברי שמורים ב-PDF בצורתם החזותית (הפוכים) — מחזירים לכיוון הנכון
  const flip = str => str.replace(/[()]/g, c => c==='(' ? ')' : '(');
  const emit = function(tok){
    const right = tok.x + tok.w;
    const gap = prevLeft==null ? 0 : (prevLeft - right);
    if(out && gap > 1.2) out += ' ';
    out += flip(tok.str);
    prevLeft = tok.x;
  };
  const emitLtr = function(toks){
    // toks ממוינים מימין לשמאל; מוציאים משמאל לימין
    const ltr = toks.slice().reverse();
    const right = ltr[ltr.length-1].x + ltr[ltr.length-1].w;
    const gap = prevLeft==null ? 0 : (prevLeft - right);
    if(out && gap > 1.2) out += ' ';
    let s = '', pr = null;
    ltr.forEach(function(tk){
      if(pr!=null && tk.x - pr > 1.2) s += ' ';
      s += (SALE_LAT_RE.test(tk.str) ? tk.str : flip(tk.str)); pr = tk.x + tk.w;
    });
    out += s;
    prevLeft = ltr[0].x;
  };
  groups.forEach(function(g){
    if(g.heb){ g.toks.forEach(emit); return; }
    const hasLatin = g.toks.some(tk=>SALE_LAT_RE.test(tk.str));
    if(hasLatin){ emitLtr(g.toks); return; }
    // מספרים/סימנים בלבד: רק קטעים צמודים (בלי רווח) נשארים יחד משמאל לימין
    let sub = [];
    g.toks.forEach(function(tk){
      if(sub.length){
        const prev = sub[sub.length-1];
        if(prev.x - (tk.x + tk.w) > 1.2){ emitLtr(sub); sub = []; }
      }
      sub.push(tk);
    });
    if(sub.length) emitLtr(sub);
  });
  return out.replace(/\s+/g,' ').replace(/([^\s(])\(/g,'$1 (').trim();
}

/* מחבר את כל הקטעים של תא (אולי כמה שורות) לטקסט אחד */
function saleJoinCell(tokens){
  if(!tokens.length) return '';
  const lines = [];
  tokens.slice().sort((a,b)=>a.y-b.y).forEach(function(tok){
    const ln = lines.find(l=>Math.abs(l.y - tok.y) <= 3);
    if(ln) ln.toks.push(tok); else lines.push({y:tok.y, toks:[tok]});
  });
  return lines.sort((a,b)=>a.y-b.y).map(l=>saleJoinLine(l.toks)).filter(Boolean).join(' ');
}

const SALE_COLS = ['code','supplier','extra','product','display','consumer','signs','notes'];

/* pages: [{items:[{x,y,w,str}]}] — x,y בקואורדינטות תצוגה (אחרי סיבוב), y כלפי מטה */
function saleParseBooklet(pages){
  // ברירת מחדל למרכזי העמודות (נלמד מחדש מכל שורת כותרת שנמצאת)
  let rights = null;
  let dept = '';
  let label = '';
  let lastSupplier = '';
  const promos = [];
  const warnings = [];

  pages.forEach(function(page, pIdx){
    const items = page.items.filter(it=>it.str && it.str.trim());
    // --- כותרת טבלה: "מבצע" + "ספק" + "המוצר" + "תצוגה" + "שילוט" + "הערות" באותו גובה ---
    const hdrRows = {};
    items.forEach(function(it){
      const k = Math.round(it.y/3);
      (hdrRows[k] = hdrRows[k] || []).push(it);
    });
    let headerY = null;
    Object.keys(hdrRows).forEach(function(k){
      const row = items.filter(it=>Math.abs(it.y - hdrRows[k][0].y) <= 3);
      const txt = row.map(r=>r.str).join(' ');
      if(/תצוגה/.test(txt) && /שילוט/.test(txt) && /הערות/.test(txt) && /ספק/.test(txt)){
        if(headerY!=null) return;
        headerY = hdrRows[k][0].y;
        const find = re => row.filter(r=>re.test(r.str));
        const span = arr => arr.length ? {l:Math.min(...arr.map(a=>a.x)), r:Math.max(...arr.map(a=>a.x+a.w))} : null;
        const codeS = span(find(/מס|מבצע$/).filter(r=>!/לצרכן/.test(r.str)));
        const supS  = span(find(/^ספק$/));
        const dispS = span(find(/^תצוגה$/));
        // עמודת המוצר: כל מה שבין "תצוגה" ל"ספק" בשורת הכותרת
        const prodS = (supS && dispS) ? span(row.filter(r=>r.x > dispS.r && r.x + r.w < supS.l)) : null;
        const consS = span(find(/לצרכן/));
        const signS = span(find(/^שילוט$/));
        const noteS = span(find(/^הערות$/));
        if(codeS && supS && prodS && dispS && consS && signS && noteS){
          // בקובץ הזה כל התאים מיושרים לימין — הקצה הימני של הכותרת = הקצה הימני של העמודה
          rights = {
            code:codeS.r, supplier:supS.r, product:prodS.r,
            display:dispS.r, consumer:consS.r, signs:signS.r, notes:noteS.r
          };
        }
        // מחלקה: "המוצר- מחלקה כללית" / "המוצר - נטורופתיה"
        const prodTxt = saleJoinLine(row.filter(r=>prodS && r.x >= prodS.l-1 && r.x+r.w <= prodS.r+1));
        const m = /המוצר\s*-?\s*(.+)$/.exec(prodTxt);
        if(m){ dept = m[1].replace(/^-\s*/,'').trim(); lastSupplier = ''; }
      }
      if(!label && /ימי|מכירות|סייל|sale/i.test(txt) && /\d+\.\d+/.test(txt)){
        label = saleJoinLine(row);
      }
    });
    if(!rights){ warnings.push(`עמוד ${pIdx+1}: לא נמצאה שורת כותרת לפני הנתונים`); return; }

    // העמודה השלישית (ללא כותרת: "חופשי 35" / ברקוד) — הקצה הימני שלה נלמד מהנתונים
    let extraR = 0;
    items.forEach(function(it){
      if(it.x > rights.product && it.x + it.w < rights.supplier && /^(חופשי|ספק)(\s*[\d,]+)?$|^\d{7,}$/.test(it.str.trim()))
        extraR = Math.max(extraR, it.x + it.w);
    });
    const R = Object.assign({}, rights, {extra: extraR ? extraR + 3 : (rights.product + rights.supplier)/2});
    const order = SALE_COLS.map(k=>({k:k, r:R[k]})).sort((a,b)=>a.r-b.r); // משמאל לימין
    /* כל קטע שייך לעמודה הראשונה שהקצה הימני שלה נמצא מימינו (או בדיוק בו) —
       טקסט ארוך שגולש שמאלה לתא הבא עדיין מתחיל בתא שלו */
    const colOf = function(it){
      const right = it.x + it.w;
      for(let i=0;i<order.length;i++){
        if(right <= order[i].r + 2.5) return order[i].k;
      }
      return order[order.length-1].k;
    };

    // --- עוגני שורות: מספר מבצע בעמודת המבצע ---
    const minY = headerY!=null ? headerY + 4 : -Infinity;
    const anchors = items
      .filter(it=>it.y > minY && /^\d{4,6}$/.test(it.str.trim()) && colOf(it)==='code')
      .sort((a,b)=>a.y-b.y);
    anchors.forEach(function(a, i){
      const top = a.y - 4;
      const bottom = i+1 < anchors.length ? anchors[i+1].y - 4 : Infinity;
      const cells = {};
      SALE_COLS.forEach(k=>cells[k]=[]);
      items.forEach(function(it){
        if(it === a) return;
        if(it.y < top || it.y >= bottom) return;
        // כותרות שחוזרות בהמשך העמוד (טבלה חדשה) לא שייכות לשורה
        if(headerY!=null && Math.abs(it.y-headerY)<=3) return;
        cells[colOf(it)].push(it);
      });
      // תאים שעוברים לשורה נוספת (כמו "הזול מבינהם") נשארים בתוך הרצועה; אבל אם
      // הרצועה האחרונה בעמוד פוגשת כותרת טבלה חדשה בהמשך — עוצרים בה
      const txt = {};
      SALE_COLS.forEach(k=>txt[k]=saleJoinCell(cells[k]));
      // ספק — תא ממוזג באקסל: מופיע רק בשורה הראשונה של הקבוצה וחל גם על הבאות
      if(txt.supplier) lastSupplier = txt.supplier; else txt.supplier = lastSupplier;
      promos.push(Object.assign({}, txt, {code:a.str.trim(), page:pIdx+1, dept:dept}));
    });
  });

  // --- עיבוד שדות ---
  const seen = {};
  const out = [];
  promos.forEach(function(p){
    const flags = [];
    const supRaw = (p.supplier||'').trim();
    const supNum = (/(\d+)/.exec(supRaw)||[])[1] || null;
    const supName = supRaw.replace(/\d+/g,'').replace(/^[\s\-–]+|[\s\-–]+$/g,'').replace(/\s*-\s*$/,'').trim();
    if(!supRaw) flags.push('לא זוהה ספק');

    const cons = (p.consumer||'').replace(/\s+/g,' ').trim();
    // ב-SALE ההנחה תמיד על הזול מבינהם (גם כשהשורה "הזול מבינהם" נשברה לעמוד הבא ב-PDF)
    const cheaper = ' (על הזול מבינהם)';
    const pctM = /(\d{1,3})\s*%/.exec(cons);
    const pct = pctM ? Number(pctM[1]) : null;
    let offer;
    if(pct!=null) offer = `פריט שני ב-${pct}% הנחה לחברי מועדון${cheaper}`;
    else if(/(\d+)\s*\+\s*(\d+)/.test(cons)){
      const mm = /(\d+)\s*\+\s*(\d+)/.exec(cons);
      offer = `${mm[1]}+${mm[2]} לחברי מועדון${cheaper}`;
    } else {
      offer = cons ? `${cons} · לחברי מועדון` : '';
      flags.push('מבצע לצרכן לא מוכר — לבדוק');
    }

    const brand = (p.product||'').replace(/\*/g,'').replace(/^[\s\-–]+|[\s\-–]+$/g,'').trim();
    if(!brand) flags.push('לא זוהה מותג/מוצר');

    if(seen[p.code]) flags.push('מספר מבצע כפול');
    seen[p.code] = true;

    out.push({
      code: p.code, page: p.page, dept: p.dept || '',
      supplierRaw: supRaw, supplier: supName || supRaw, supplierNum: supNum,
      brand: brand, display: (p.display||'').trim(),
      consumer: cons, pct: pct, offer: offer,
      signs: (p.signs||'').trim(), notes: (p.notes||'').trim(),
      flags: flags,
    });
  });
  return Object.assign({promos: out, warnings: warnings}, saleCleanLabel(label));
}

/* "ימי מכירות סוף שנה -1.12 1.1.27" → {label:'ימי מכירות סוף שנה 1.12–1.1.27', startKey:'2026-12', ...} */
function saleCleanLabel(raw){
  raw = raw || '';
  const dates = [];
  raw.replace(/(\d{1,2})\.(\d{1,2})(?:\.(\d{2,4}))?/g, function(_, d, m, y){
    dates.push({d:+d, m:+m, y: y ? (y.length===2 ? 2000 + +y : +y) : null, txt:_});
    return _;
  });
  const words = raw.replace(/(\d{1,2})\.(\d{1,2})(?:\.(\d{2,4}))?/g,'').replace(/[\-–]/g,' ').replace(/\s+/g,' ').trim();
  const known = dates.find(x=>x.y);
  const thisYear = new Date().getFullYear();
  dates.forEach(function(x){
    if(x.y) return;
    if(known){ x.y = (x.m*100 + x.d <= known.m*100 + known.d) ? known.y : known.y - 1; }
    else x.y = thisYear;
  });
  dates.sort((a,b)=> (a.y*10000+a.m*100+a.d) - (b.y*10000+b.m*100+b.d));
  const start = dates[0] || null, end = dates[dates.length-1] || null;
  const fmt = x => x.txt;
  const range = start ? (end && end!==start ? `${fmt(start)}–${fmt(end)}` : fmt(start)) : '';
  return {
    label: [words || 'SALE', range].filter(Boolean).join(' '),
    startKey: start ? `${start.y}-${String(start.m).padStart(2,'0')}` : null,
    startDate: start ? `${start.y}-${String(start.m).padStart(2,'0')}-${String(start.d).padStart(2,'0')}` : null,
    endDate: end ? `${end.y}-${String(end.m).padStart(2,'0')}-${String(end.d).padStart(2,'0')}` : null,
  };
}


/* ---------- UI ---------- */
let ppuSaleStatusTimer = null;
function ppuSaleSetStatus(kind, text){
  const el = document.getElementById('ppuSaleStatus');
  if(!el) return;
  clearInterval(ppuSaleStatusTimer);
  el.className = 'ppu-status show ' + kind;
  if(kind === 'busy'){
    const start = Date.now();
    const render = () => { el.innerHTML = `<span class="ppu-spinner"></span><span>${text} (${Math.floor((Date.now()-start)/1000)} שניות)</span>`; };
    render();
    ppuSaleStatusTimer = setInterval(render, 1000);
  } else {
    el.innerHTML = (kind==='success' ? '✅ ' : '⚠️ ') + text;
  }
}
function ppuSaleClearStatus(){
  clearInterval(ppuSaleStatusTimer);
  const el = document.getElementById('ppuSaleStatus');
  if(el){ el.className = 'ppu-status'; el.innerHTML = ''; }
}

function ppuSaleFileSelected(file){
  if(!file) return;
  const st = purchasingUploadState;
  st.saleFile = file;
  st.saleParsed = null;
  st.saleLabel = '';
  renderPurchasingUploadUI();
  ppuSaleRunPreview(); // קריאה מיידית - זה מהיר ומקומי
}

function ppuSaleRunPreview(){
  const st = purchasingUploadState;
  if(!st.saleFile){ toast('יש לבחור קודם את קובץ ה-SALE'); return; }
  ppuSaleSetStatus('busy', 'קורא את הקובץ...');
  ppuSalePdfToPages(st.saleFile).then(function(pages){
    const parsed = saleParseBooklet(pages);
    if(!parsed.promos.length){
      st.saleParsed = null;
      ppuSaleSetStatus('error', 'לא נמצאו מבצעים בקובץ. האם זה באמת קובץ SALE (טבלה עם עמודות מס מבצע / ספק / תצוגה / מבצע לצרכן / שילוט / הערות)? חוברת רגילה מעלים במצב "חוברת חודשית רגילה".');
      const box = document.getElementById('ppuSalePreviewBox');
      if(box){ box.classList.remove('open'); box.innerHTML = ''; }
      const b = document.getElementById('ppuSalePublishBtn'); if(b) b.disabled = true;
      return;
    }
    st.saleParsed = parsed;
    st.saleLabel = parsed.label || 'SALE';
    ppuSaleClearStatus();
    ppuSaleRenderPreview();
    const b = document.getElementById('ppuSalePublishBtn'); if(b) b.disabled = false;
  }).catch(function(err){
    console.error('sale parse failed', err);
    ppuSaleSetStatus('error', 'שגיאה בקריאת ה-PDF: ' + err.message);
  });
}

function ppuSaleArchiveKey(){
  const p = purchasingUploadState.saleParsed || {};
  if(p.startKey) return 'SALE-' + p.startKey;
  const now = new Date();
  return `SALE-${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}`;
}

function ppuSaleRenderPreview(){
  const st = purchasingUploadState;
  const box = document.getElementById('ppuSalePreviewBox');
  const p = st.saleParsed;
  if(!box || !p) return;
  box.classList.add('open');
  const promos = p.promos;
  const flagged = promos.filter(x=>x.flags.length);
  const count = (arr, key) => { const c = {}; arr.forEach(x=>{ const v = x[key] || '—'; c[v] = (c[v]||0)+1; }); return c; };
  const chips = obj => Object.keys(obj).map(k=>`<span class="ppu-chip">${ppuEsc(k)}: ${obj[k]}</span>`).join('');
  const offers = count(promos, 'offer');
  box.innerHTML = `
    <div style="border:2px solid #B4611E;border-radius:10px;padding:12px 14px;margin-bottom:12px;background:#fff;">
      <div style="font-size:15px;font-weight:800;margin-bottom:6px;">🏷️ שם ה-SALE (כפי שיוצג לסניפים)</div>
      <input class="ppu-input" style="max-width:420px;" value="${ppuEsc(st.saleLabel)}" oninput="purchasingUploadState.saleLabel=this.value">
      <div style="font-size:12.5px;color:#777;margin-top:8px;">
        ${p.startDate ? `תאריכים שזוהו בקובץ: ${p.startDate.split('-').reverse().join('.')} עד ${p.endDate.split('-').reverse().join('.')} · ` : ''}
        יישמר בארכיון בשם <b>${ppuSaleArchiveKey()}</b> — בנפרד מהחוברת החודשית הרגילה, כך ש"מכר מבצעים" יוכל לנתח גם את ה-SALE.
      </div>
    </div>
    <div class="ppu-row ok">✓ ${promos.length} מבצעים זוהו</div>
    <div style="margin:2px 0 4px;">${chips(count(promos,'dept'))}</div>
    <div style="margin:2px 0 4px;">${chips(offers)}</div>
    ${(p.warnings||[]).map(w=>`<div class="ppu-row warn">⚠ ${ppuEsc(w)}</div>`).join('')}
    ${flagged.length
      ? `<div class="ppu-row warn">⚠ ${flagged.length} שורות מסומנות לבדיקה (מודגשות בטבלה): ${flagged.map(x=>`${x.code} — ${x.flags.join(', ')}`).map(ppuEsc).join(' · ')}</div>`
      : `<div class="ppu-row ok">✓ אין שורות שדורשות בדיקה ידנית</div>`}
    <div style="font-size:12.5px;color:#777;margin-top:6px;">עברו על הטבלה — במיוחד על עמודת הספק (בקובץ המקורי הספק כתוב רק בשורה הראשונה של כל קבוצה).</div>
    <div class="ppu-sale-table-wrap">
      <table class="ppu-sale-table">
        <thead><tr><th>מבצע</th><th>מחלקה</th><th>ספק</th><th>מותג / מוצר</th><th>תצוגה</th><th>מבצע לצרכן</th><th>שילוט</th><th>הערות</th></tr></thead>
        <tbody>
          ${promos.map(x=>`
            <tr class="${x.flags.length?'flag':''}" title="${ppuEsc(x.flags.join(', '))}">
              <td class="c">${ppuEsc(x.code)}</td>
              <td>${ppuEsc(x.dept)}</td>
              <td>${ppuEsc(x.supplier)}</td>
              <td><b>${ppuEsc(x.brand)}</b></td>
              <td>${ppuEsc(x.display)}</td>
              <td>${ppuEsc(x.offer || x.consumer)}</td>
              <td class="c">${ppuEsc(x.signs)}</td>
              <td>${ppuEsc(x.notes)}</td>
            </tr>`).join('')}
        </tbody>
      </table>
    </div>
  `;
}

/* תצוגות שבהן יש גם שילוט חוץ-מדף (במה / מבצעים / מרקחת בולט / קופה) */
function ppuSaleIsOffShelf(x){
  return /במה|מבצעים|בולט|מערום|קופה|קופות/.test(x.display || '') || /חוץ\s*מדף/.test(x.notes || '');
}
function ppuSaleBookletDoc(x, label){
  return {
    title: `לחברי מועדון: ${x.brand}`,   // purchasing-promo-board.js מציג במקרה הזה את לוגו המותג
    brand: x.brand,
    template: x.offer || x.consumer || '',
    price: null,
    discountPct: x.pct,
    note: x.notes || '',
    section: x.display || null,
    signs: x.signs || '',
    supplier: x.supplier || null,
    supplierNum: x.supplierNum || null,
    dept: x.dept || null,
    offShelf: ppuSaleIsOffShelf(x),
    sale: true,
    saleLabel: label,
    restricted: null,
    mergedInto: null,
    needsParticipantList: false,
  };
}

function ppuBatchedWrite(ops){
  // ops: [fn(batch)] - עד 450 פעולות לבאץ'
  const commits = [];
  for(let i=0;i<ops.length;i+=450){
    const batch = db.batch();
    ops.slice(i, i+450).forEach(op => op(batch));
    commits.push(batch.commit());
  }
  return Promise.all(commits);
}

function ppuSalePublish(){
  const st = purchasingUploadState;
  const p = st.saleParsed;
  if(!p || !st.saleFile){ toast('יש לקרוא קודם את הקובץ (תצוגה מקדימה)'); return; }
  const label = (st.saleLabel || p.label || 'SALE').trim();
  const archiveKey = ppuSaleArchiveKey();
  if(!confirm(`לפרסם את "${label}" לסניפים?\n\n${p.promos.length} מבצעים יחליפו את החוברת שמוצגת כרגע במסך "חוברת מבצעים".\nהחוברת החודשית הרגילה נשארת בארכיון, וכשה-SALE נגמר מפרסמים חוברת רגילה כרגיל.`)) return;

  st.salePublishing = true;
  const btn = document.getElementById('ppuSalePublishBtn'); if(btn) btn.disabled = true;
  const now = firebase.firestore.FieldValue.serverTimestamp();
  const user = firebase.auth().currentUser;
  const byCode = {};
  p.promos.forEach(x => { byCode[x.code] = ppuSaleBookletDoc(x, label); });
  let fileUrl = null;
  let archiveOk = false;
  let step = 'העלאת הקובץ';

  ppuSaleSetStatus('busy', 'מעלה את קובץ ה-PDF...');
  ppuUploadToStorage(st.saleFile, `purchasing/${Date.now()}_sale.pdf`)
    .then(function(url){
      fileUrl = url;
      step = 'כתיבת המבצעים (promoBooklet)';
      ppuSaleSetStatus('busy', `כותב ${p.promos.length} מבצעים...`);
      // קודם כותבים את החדשים, ורק אחר כך מוחקים את הישנים - כך שכשל באמצע לא משאיר מסך ריק
      return ppuBatchedWrite(Object.keys(byCode).map(code => batch =>
        batch.set(db.collection('promoBooklet').doc(code), Object.assign({updatedAt: now}, byCode[code]))));
    })
    .then(function(){
      step = 'מחיקת החוברת הקודמת';
      ppuSaleSetStatus('busy', 'מסיר את המבצעים של החוברת הקודמת...');
      return db.collection('promoBooklet').get().then(function(snap){
        const stale = [];
        snap.forEach(doc => { if(!byCode[doc.id]) stale.push(doc.ref); });
        return ppuBatchedWrite(stale.map(ref => batch => batch.delete(ref)));
      });
    })
    .then(function(){
      step = 'שמירה בארכיון (promoBookletArchive)';
      ppuSaleSetStatus('busy', 'שומר בארכיון...');
      /* הארכיון משמש רק את "מכר מבצעים". אם אין הרשאת כתיבה אליו מהדפדפן
         (firestore.rules) - לא עוצרים את הפרסום, רק מציגים אזהרה בסוף. */
      return db.collection('promoBookletArchive').doc(archiveKey).set({
        label: `SALE · ${label}`,
        codes: byCode,
        promoCount: p.promos.length,
        sale: true,
        startDate: p.startDate || null,
        endDate: p.endDate || null,
        createdAt: now,
        createdBy: user.email,
      }).then(function(){ archiveOk = true; }).catch(function(err){
        console.warn('sale archive write failed (non-fatal)', err);
        archiveOk = false;
      });
    })
    .then(function(){
      step = 'שמירת פרטי הקובץ (siteTexts)';
      return db.collection('siteTexts').doc('purchasingPromoNotice').set({
        mode: 'sale',
        saleLabel: label,
        saleFileUrl: fileUrl,
        saleFileName: st.saleFile.name,
        saleUpdatedAt: now,
        saleStartDate: p.startDate || null,
        saleEndDate: p.endDate || null,
        title: val('ppuTitle'),
        notes: val('ppuNotes'),
        updatedAt: now,
        updatedBy: user.email,
      }, {merge:true});
    })
    .then(function(){
      st.salePublishing = false;
      if(typeof postFeedEvent==='function') postFeedEvent({department:'purchasing', view:'promoBoard', icon:'🏷️', title:`SALE: ${label}`, body:`${p.promos.length} מבצעים לחברי מועדון — להזמנה ולשילוט`});
      ppuSaleSetStatus('success', `פורסם בהצלחה! ${p.promos.length} מבצעי SALE מוצגים עכשיו לסניפים במסך "חוברת מבצעים"` + (archiveOk
        ? `, ונשמרו בארכיון בשם ${archiveKey}.`
        : `. ⚠ השמירה בארכיון (${archiveKey}) נכשלה בגלל הרשאות Firestore — זה לא משפיע על הסניפים, רק על ניתוח ה-SALE ב"מכר מבצעים".`));
    })
    .catch(function(err){
      st.salePublishing = false;
      console.error('sale publish failed at', step, err);
      const perm = err && (err.code === 'permission-denied' || /permission/i.test(err.message||''));
      ppuSaleSetStatus('error', `הפרסום נכשל בשלב: ${step}. ` + (perm
        ? 'אין הרשאת כתיבה מהדפדפן לאוסף הזה - צריך לעדכן את חוקי ה-Firestore (firestore.rules) כך שמנהלי רכש יוכלו לכתוב אליו.'
        : (err.message || err)));
      const b = document.getElementById('ppuSalePublishBtn'); if(b) b.disabled = false;
    });
}

/* ============================================================
   סטטוס: כל 3 הפריטים שהיו כאן בעבר (תגית Storage ב-index.html,
   כניסת ניווט, ו-storage.rules) כבר בוצעו - ר' קובצי הפרויקט.
============================================================ */
