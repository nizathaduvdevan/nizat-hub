/* ============================================================
   מנוע ניתוח מכר מבצעים (רכש) — סיווג לשלוש קבוצות
   ------------------------------------------------------------
   בונה, לכל קוד מבצע, את "המימוש שלי" (סניף או סכום סניפי אזור) מול
   חציון קבוצת השוואה (כל שאר הסניפים, או רק ביו מרקט אם מוגבל), ומסווג
   ל"בדיקת חריגה" (אפס מקומי מול פעילות רשתית), "בירור פער" (מתחת
   לחציון) או "לשמר חוזקה" (מעל החציון). בנוי מעל promoProducts (מכר בפועל)
   + promoBooklet (מטא-דאטה מהחוברת: תבנית/מחיר/הערות/הגבלות/איחודים),
   (כיום: החוברת מהארכיון החודשי promoBookletArchive שתואמת לקובץ המכר —
   ראו activePromoBooklet), כך שאם אין חוברת בכלל המסך פשוט לא מציג ניתוח,
   בלי לשבור את שאר האתר. */
function median(arr){
  if(!arr.length) return null;
  const s = [...arr].sort((a,b)=>a-b);
  const mid = Math.floor(s.length/2);
  return s.length%2 ? s[mid] : (s[mid-1]+s[mid])/2;
}
function promoMultiplier(template){
  if(!template) return 1;
  if(template.indexOf("2 יח") !== -1) return 2;
  if(template.indexOf('3 יחידות') !== -1) return 3;
  if(template.indexOf('5 יחידות') !== -1) return 5;
  if(template.indexOf('מוצר שני') !== -1) return 2;
  return 1;
}
/* בנייה חד-פעמית (פר-רינדור) של: (1) מוצרים ממוזגים לפי קוד מאוחד
   (mergedInto מסוכם לתוך קוד ההורה), (2) מפת branchName -> sales לכל קוד. */
/* ============================================================
   חוברת לפי חודש (promoBookletArchive)
   ------------------------------------------------------------
   רכש מעלה את חוברת החודש הבא לפני שהחודש הנוכחי נגמר, והפרסום מחליף את
   promoBooklet "החי". מכר המבצעים שמנותח כאן שייך בדרך כלל לחודש הקודם —
   לכן ה-Cloud Function שומרת גם עותק לכל חודש ב-promoBookletArchive/{YYYY-MM},
   וכאן בוחרים אוטומטית את החוברת שהקודים שלה תואמים הכי טוב לקודים שבקובץ
   המכר (promoProducts). אפשר לשנות ידנית מהרשימה שבראש המסך.
   אם אין עדיין ארכיון (או שהטעינה נכשלה) — חוזרים ל-promoBooklet כמו קודם. */
let _promoArchiveState = 'idle'; /* idle | loading | ready | error */
function ensurePromoBookletArchive(){
  if(_promoArchiveState!=='idle') return;
  _promoArchiveState = 'loading';
  db.collection('promoBookletArchive').get().then(function(snap){
    const arch = {};
    snap.forEach(function(doc){
      const v = doc.data() || {};
      if(v.codes && typeof v.codes==='object') arch[doc.id] = {key:doc.id, label:v.label||doc.id, codes:v.codes};
    });
    appData.promoBookletArchive = arch;
    _promoArchiveState = 'ready';
    _promoAnalysisCache = null;
    renderContent();
  }).catch(function(err){
    console.warn('promoBookletArchive load failed:', err);
    appData.promoBookletArchive = {};
    _promoArchiveState = 'error';
    renderContent();
  });
}
function promoSalesCodeSet(){
  const set = {};
  (appData.promoProducts||[]).forEach(p=>{ if(p.code!=null) set[String(p.code)] = true; });
  return set;
}
/* כל החוברות שאפשר לבחור: החודשים מהארכיון (מהחדש לישן) + החוברת החיה. */
function promoBookletOptions(){
  const salesCodes = promoSalesCodeSet();
  const salesCount = Object.keys(salesCodes).length;
  const overlapOf = codes => Object.keys(codes||{}).filter(c=>salesCodes[c]).length;
  const arch = appData.promoBookletArchive || {};
  const opts = Object.keys(arch).sort().reverse().map(k=>({
    key:k, label:arch[k].label, codes:arch[k].codes, overlap:overlapOf(arch[k].codes), salesCount
  }));
  const live = appData.promoBooklet || {};
  const liveKeys = Object.keys(live).sort().join(',');
  /* החוברת החיה של רכש מוצגת כאפשרות נפרדת רק אם היא לא זהה לחוברת
     שכבר קיימת בארכיון (אחרי כל פרסום היא תמיד גם בארכיון). */
  const liveDuplicatesArchive = opts.some(o=>Object.keys(o.codes||{}).sort().join(',')===liveKeys);
  if(Object.keys(live).length && !liveDuplicatesArchive){
    opts.push({key:'live', label:'החוברת הנוכחית של רכש', codes:live, overlap:overlapOf(live), salesCount});
  }
  return opts;
}
/* הבחירה האוטומטית: החוברת עם הכי הרבה קודים משותפים לקובץ המכר. בשוויון
   מנצח החודש החדש יותר (הרשימה כבר ממוינת כך). */
function autoPromoBookletKey(opts){
  let best = null;
  opts.forEach(o=>{ if(!best || o.overlap>best.overlap) best = o; });
  return best ? best.key : null;
}
function activePromoBookletOption(){
  const opts = promoBookletOptions();
  const chosen = ui.promoBookletKey && opts.find(o=>o.key===ui.promoBookletKey);
  if(chosen) return {opt:chosen, opts, auto:false};
  const autoKey = autoPromoBookletKey(opts);
  return {opt:opts.find(o=>o.key===autoKey)||null, opts, auto:true};
}
function activePromoBooklet(){
  const a = activePromoBookletOption();
  return a.opt ? (a.opt.codes||{}) : (appData.promoBooklet||{});
}
function setPromoBookletKey(key){
  ui.promoBookletKey = key || null;
  _promoAnalysisCache = null;
  renderContent();
}
function promoBookletPickerHtml(){
  const a = activePromoBookletOption();
  if(!a.opt) return '';
  const o = a.opt;
  /* סניפים ומנהלי אזור רואים רק על איזו חוברת הניתוח מבוסס. בחירה ידנית,
     מספרי התאמה ואזהרות — רק לצוות המטה (role 'marketing'). */
  if(session.role!=='marketing'){
    return `<div style="margin-top:10px;font-size:12.5px;color:var(--text-secondary);">מבוסס על חוברת: <b style="color:var(--text-primary,inherit);">${o.label}</b></div>`;
  }
  const matchTxt = o.salesCount ? `${o.overlap} מתוך ${o.salesCount} קודי המכר נמצאו בחוברת זו` : '';
  const warn = (o.salesCount && o.overlap < o.salesCount*0.5)
    ? `<div style="font-size:12px;color:var(--warning,#c9962f);margin-top:4px;">⚠ פחות ממחצית קודי המכר נמצאו בחוברת — ייתכן שחסרה חוברת של החודש המתאים. איחודים והגבלות (למשל ביו מרקט) לא יחושבו לקודים החסרים.</div>`
    : '';
  const select = a.opts.length>1 ? `
    <select onchange="setPromoBookletKey(this.value)" style="font-size:13px;padding:4px 8px;border-radius:8px;">
      <option value="" ${a.auto?'selected':''}>אוטומטי (${a.auto?o.label:'לפי התאמה לקובץ המכר'})</option>
      ${a.opts.map(x=>`<option value="${x.key}" ${!a.auto&&x.key===o.key?'selected':''}>${x.label} (${x.overlap} קודים תואמים)</option>`).join('')}
    </select>` : '';
  return `
    <div style="display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-top:10px;font-size:12.5px;color:var(--text-secondary);">
      <span>חוברת: <b style="color:var(--text-primary,inherit);">${o.label}</b>${a.auto?' (נבחרה אוטומטית)':''}</span>
      ${select}
      ${matchTxt?`<span>· ${matchTxt}</span>`:''}
    </div>
    ${warn}
  `;
}

let _promoAnalysisCache = null;
let _promoAnalysisCacheKey = null;
function buildPromoAnalysisBase(){
  const a = activePromoBookletOption();
  const cacheKey = (a.opt?a.opt.key:'none') + '|' + (appData.promoProducts||[]).length;
  if(_promoAnalysisCache && _promoAnalysisCacheKey===cacheKey) return _promoAnalysisCache;
  _promoAnalysisCacheKey = cacheKey;
  const booklet = activePromoBooklet();
  const byCode = {}; /* code -> {title, salesByBranch:{branch:num}} */
  (appData.promoProducts||[]).forEach(p=>{
    const code = p.code!=null ? String(p.code) : null;
    if(!code) return;
    const meta = booklet[code];
    const targetCode = (meta && meta.mergedInto) ? meta.mergedInto : code;
    if(!byCode[targetCode]) byCode[targetCode] = {title:null, salesByBranch:{}};
    if(!meta || !meta.mergedInto) byCode[targetCode].title = p.title;
    (p.branches||[]).forEach(b=>{
      byCode[targetCode].salesByBranch[b.name] = (byCode[targetCode].salesByBranch[b.name]||0) + (b.sales||0);
    });
  });
  _promoAnalysisCache = {byCode};
  return _promoAnalysisCache;
}
const BIO_MARKET_MATCH = 'ביו מרקט';
function isBioMarketBranch(name){ return (name||'').indexOf(BIO_MARKET_MATCH) !== -1; }
/* קבוצת ההשוואה הרשתית לקוד נתון: כל הסניפים, חוץ מהמוצאים בפועל
   (excludeNames) - או רק סניפי ביו מרקט אם המבצע מוגבל אליהם. */
function promoComparisonPool(meta, excludeNames){
  const allBranchNames = BRANCH_DIRECTORY.map(b=>b.name);
  const pool = (meta && meta.restricted==='ביו מרקט') ? allBranchNames.filter(isBioMarketBranch) : allBranchNames;
  return pool.filter(n=>excludeNames.indexOf(n)===-1);
}
function isPromoRelevantForBranch(meta, branchName){
  if(meta && meta.restricted==='ביו מרקט') return isBioMarketBranch(branchName);
  return true;
}
/* מסווגת ערך אחד (סניף/אזור) מול מערך ערכי השוואה. group: 'anomaly'|'gap'|'strength'|'none' */
function classifyPromoValue(selfVal, comparisonVals){
  const med = median(comparisonVals);
  const positiveOthers = comparisonVals.filter(v=>v>0).length;
  const totalOthers = comparisonVals.length;
  const gapNum = med===null ? null : (selfVal-med);
  const gapPct = (med && med>0) ? ((selfVal/med-1)*100) : null;
  let group = 'none';
  if(selfVal===0 && totalOthers>0 && (positiveOthers/totalOthers)>=0.7 && positiveOthers>=10) group = 'anomaly';
  else if(med!==null && selfVal<med) group = 'gap';
  else if(med!==null && selfVal>med) group = 'strength';
  return {med, positiveOthers, totalOthers, gapNum, gapPct, group, selfVal};
}
/* דוח מלא לסניף בודד: שלוש קבוצות + ממצאים שסויגו החוצה. */
function buildPromoBranchReport(branchName){
  const {byCode} = buildPromoAnalysisBase();
  const booklet = activePromoBooklet();
  const out = {anomaly:[], gap:[], strength:[], scopedOut:[]};
  Object.keys(byCode).forEach(code=>{
    const meta = booklet[code] || {};
    const entry = byCode[code];
    if(!isPromoRelevantForBranch(meta, branchName)){ out.scopedOut.push({code, title:entry.title, reason:`מבצע ייעודי ל${meta.restricted}, לא רלוונטי לסניף זה.`}); return; }
    const selfVal = entry.salesByBranch[branchName] || 0;
    const compVals = promoComparisonPool(meta, [branchName]).map(n=>entry.salesByBranch[n]||0);
    if(!compVals.length){ out.scopedOut.push({code, title:entry.title, reason:'אין סניפי השוואה זמינים.'}); return; }
    const cls = classifyPromoValue(selfVal, compVals);
    if(cls.group==='none') return;
    out[cls.group].push({code, title:entry.title, meta, cls});
  });
  return out;
}
/* דוח מלא לאזור (קבוצת סניפים): סכום הסניפים באזור מול "צפי" = חציון
   הרשת (למעט סניפי האזור) × מספר סניפים באזור. קירוב מוצהר, לא מדד רשמי.
   בכל שורה מצורפת גם רשימת הסניפים באזור עם 0 מימושים באותו קוד - חשוב
   למנהל האזור לראות בדיוק אילו סניפים ספציפיים לא מימשו, לא רק את הסכום. */
function buildPromoAreaReport(areaBranchNames){
  const {byCode} = buildPromoAnalysisBase();
  const booklet = activePromoBooklet();
  const out = {anomaly:[], gap:[], strength:[], scopedOut:[]};
  Object.keys(byCode).forEach(code=>{
    const meta = booklet[code] || {};
    const entry = byCode[code];
    const relevant = areaBranchNames.filter(n=>isPromoRelevantForBranch(meta, n));
    if(!relevant.length) return;
    const totalSelf = relevant.reduce((s,n)=>s+(entry.salesByBranch[n]||0),0);
    const zeroBranches = relevant.filter(n=>(entry.salesByBranch[n]||0)===0);
    const compVals = promoComparisonPool(meta, areaBranchNames).map(n=>entry.salesByBranch[n]||0);
    const med = median(compVals);
    if(med===null) return;
    const expected = med * relevant.length;
    const gapPct = expected>0 ? ((totalSelf/expected-1)*100) : null;
    let group = 'none';
    if(totalSelf===0 && expected>0) group = 'anomaly';
    else if(totalSelf<expected) group = 'gap';
    else if(totalSelf>expected) group = 'strength';
    if(group==='none') return;
    out[group].push({code, title:entry.title, meta, cls:{selfVal:totalSelf, med:expected, gapPct, branchCount:relevant.length, zeroBranches}});
  });
  return out;
}
function promoInsightText(row, isArea){
  const {meta, cls} = row;
  const parts = [];
  if(row.__group==='anomaly' || (!isArea && cls.group==='anomaly')){
    if(isArea){
      parts.push(`אפס מימושים באזור. הצפי (חציון הרשת × מספר סניפים) היה ${cls.med.toFixed(1)}.`);
    } else {
      parts.push(`0 מימושים בסניף, מול ${cls.positiveOthers} מתוך ${cls.totalOthers} סניפים אחרים פעילים. החציון הוא ${cls.med}.`);
    }
  } else if(row.__group==='gap' || (!isArea && cls.group==='gap')){
    if(meta.note && meta.note.indexOf('בחוץ מדף')!==-1) parts.push('כדאי לבדוק שילוט/מיקום מול ההנחיה: ' + meta.note.replace('מימושים.','').trim());
    if(meta.template && (meta.template.indexOf('שני')!==-1 || meta.template.indexOf("2 יח")!==-1)) parts.push('מבצע זוגות/שני יחידות — ייתכן שלקוחות לא משלימים את המימוש.');
    if(!parts.length) parts.push('פער מתחת לחציון קבוצת ההשוואה; מומלץ בדיקת זמינות ומיקום.');
  } else {
    parts.push(cls.med===0 ? 'פעילות חיובית מול בסיס השוואה נמוך — לא בהכרח הצטיינות.' : 'מעל החציון — לשמר זמינות.');
  }
  if(isArea && cls.zeroBranches && cls.zeroBranches.length){
    parts.push(`סניפים באזור עם 0 מימושים: ${cls.zeroBranches.join(', ')}.`);
  }
  if(meta.restricted) parts.push(`⚠ מבצע ייעודי ל${meta.restricted} בלבד.`);
  if(meta.needsParticipantList) parts.push('⚠ בחוברת סומן כ"פתוח לחלק מהסניפים בלבד" - נתוני המכר מראים בפועל מי מוכר ומי לא, כך שסניף עם מכירות בפועל נחשב משתתף מאומת.');
  const mult = promoMultiplier(meta.template);
  if(mult>1 && !isArea) parts.push(`כל מימוש = ${mult} פריטים (${cls.selfVal} מימושים ≈ ${cls.selfVal*mult} פריטים).`);
  return parts.join(' ');
}
function promoGroupLabel(group){
  return group==='anomaly' ? 'בדיקת חריגה' : (group==='gap' ? 'בירור פער' : 'לשמר חוזקה');
}
function promoGroupColor(group){
  return group==='anomaly' ? 'var(--critical)' : (group==='gap' ? 'var(--warning)' : 'var(--good)');
}
function promoAnalysisRowHtml(row, group, isArea){
  row.__group = group;
  const priceTxt = row.meta.price ? '₪'+Number(row.meta.price).toFixed(2) : '';
  const codeTxt = row.code;
  const areaPrefix = row.cls.areaLabel ? `<span style="color:var(--blue,#185FA5);font-weight:600;">אזור ${row.cls.areaLabel}</span> · ` : '';
  return `
    <div class="admin-row" style="align-items:flex-start;flex-direction:column;gap:6px;">
      <div class="admin-row-main">
        <div class="t">${areaPrefix}${row.title||''} <span style="font-family:monospace;font-size:11.5px;color:var(--muted);">#${codeTxt}</span></div>
        <div class="m">${row.meta.template||''} ${priceTxt}</div>
      </div>
      <div style="font-size:12.5px;color:var(--text-secondary);">${promoInsightText(row, isArea)}</div>
    </div>
  `;
}
function promoAnalysisSectionHtml(title, group, rows, isArea, emptyMsg){
  const sortFn = (a,b)=>{
    if(group==='anomaly') return (b.cls.positiveOthers||0)-(a.cls.positiveOthers||0);
    if(group==='strength') return (b.cls.gapPct||0)-(a.cls.gapPct||0);
    return Math.abs(b.cls.gapNum||(b.cls.selfVal-b.cls.med)||0) - Math.abs(a.cls.gapNum||(a.cls.selfVal-a.cls.med)||0);
  };
  const sorted = [...rows].sort(sortFn);
  const visible = sorted.slice(0,5);
  const rest = sorted.slice(5);
  const extraId = 'promo-extra-' + group;
  return `
    <div style="margin-bottom:18px;">
      <div style="display:flex;align-items:center;gap:8px;margin-bottom:8px;">
        <span style="width:10px;height:10px;border-radius:50%;background:${promoGroupColor(group)};display:inline-block;"></span>
        <h3 style="margin:0;font-size:14.5px;">${title} <span style="font-weight:400;color:var(--text-secondary);font-size:12.5px;">(${rows.length} ממצאים)</span></h3>
      </div>
      <div class="card">
        ${visible.length ? visible.map(r=>promoAnalysisRowHtml(r,group,isArea)).join('') : `<div class="empty-state">${emptyMsg}</div>`}
        ${rest.length ? `
          <div id="${extraId}" style="display:none;">${rest.map(r=>promoAnalysisRowHtml(r,group,isArea)).join('')}</div>
          <button id="${extraId}-btn" class="icon-btn" style="width:100%;margin-top:8px;font-size:12.5px;" onclick="togglePromoMore('${extraId}')">הראה לי עוד (${rest.length} נוספים)</button>
        ` : ''}
      </div>
    </div>
  `;
}
function togglePromoMore(id){
  const el = document.getElementById(id);
  if(el) el.style.display = 'block';
  const btn = document.getElementById(id+'-btn');
  if(btn) btn.style.display = 'none';
}
/* גרסה לתצוגה הארצית: הממצאים מגיעים מכל 6 האזורים מעורבבים יחד, אז מיון
   שטוח + slice(0,5) גלובלי עלול "לבלוע" אזור שקט לגמרי אם אזור אחר רועש.
   כאן ממיינים בתוך כל אזור בנפרד, לוקחים עד 5 לכל אזור, ואז מציגים אזור
   אחר אזור (בסדר האזורים שבטבלת ה-KPI) עם כותרת-משנה לכל אזור. */
function promoNationalSectionHtml(title, group, rows, emptyMsg, capPerArea){
  const cap = capPerArea || 5;
  const sortFn = (a,b)=>{
    if(group==='anomaly') return (b.cls.positiveOthers||0)-(a.cls.positiveOthers||0);
    if(group==='strength') return (b.cls.gapPct||0)-(a.cls.gapPct||0);
    return Math.abs(b.cls.gapNum||(b.cls.selfVal-b.cls.med)||0) - Math.abs(a.cls.gapNum||(a.cls.selfVal-a.cls.med)||0);
  };
  const areaLabels = Object.values(AREA_MANAGER_INFO).filter(v=>v.areaName).map(v=>v.areaName);
  const byArea = areaLabels.map(area=>{
    const sortedArea = rows.filter(r=>r.cls.areaLabel===area).sort(sortFn);
    return {area, visible: sortedArea.slice(0,cap), rest: sortedArea.slice(cap)};
  }).filter(x=>x.visible.length);
  return `
    <div style="margin-bottom:18px;">
      <div style="display:flex;align-items:center;gap:8px;margin-bottom:8px;">
        <span style="width:10px;height:10px;border-radius:50%;background:${promoGroupColor(group)};display:inline-block;"></span>
        <h3 style="margin:0;font-size:14.5px;">${title} <span style="font-weight:400;color:var(--text-secondary);font-size:12.5px;">(${rows.length} ממצאים בס"ה)</span></h3>
      </div>
      <div class="card">
        ${byArea.length ? byArea.map(({area,visible,rest})=>{
          const extraId = 'promo-extra-national-' + group + '-' + area;
          return `
          <div style="margin-bottom:10px;">
            <div style="font-size:12.5px;font-weight:600;color:var(--blue,#185FA5);padding:6px 4px 2px;">אזור ${area}</div>
            ${visible.map(r=>promoAnalysisRowHtml(r,group,true)).join('')}
            ${rest.length ? `
              <div id="${extraId}" style="display:none;">${rest.map(r=>promoAnalysisRowHtml(r,group,true)).join('')}</div>
              <button id="${extraId}-btn" class="icon-btn" style="width:100%;margin-top:4px;font-size:12px;" onclick="togglePromoMore('${extraId}')">הראה לי עוד (${rest.length} נוספים באזור ${area})</button>
            ` : ''}
          </div>
        `;}).join('') : `<div class="empty-state">${emptyMsg}</div>`}
      </div>
    </div>
  `;
}
/* דוח מאקרו לתצוגה ארצית (ארבל/עופר) - לא ברמת סניף, אלא ברמת אזור מול
   אזור. לכל קוד מבצע, כל אזור מושווה מול חציון "הממוצע לסניף" של שאר
   האזורים (מנורמל למספר הסניפים באזור, כדי שאזור גדול לא ייראה חזק
   באופן מלאכותי רק כי יש בו יותר סניפים). */
function buildPromoNationalReport(){
  const {byCode} = buildPromoAnalysisBase();
  const booklet = activePromoBooklet();
  const areaLabels = Object.values(AREA_MANAGER_INFO).filter(v=>v.areaName).map(v=>v.areaName);
  const areaBranchMap = {};
  areaLabels.forEach(a=>{ areaBranchMap[a] = BRANCH_DIRECTORY.filter(b=>b.area===a).map(b=>b.name); });
  const out = {anomaly:[], gap:[], strength:[]};
  Object.keys(byCode).forEach(code=>{
    const meta = booklet[code] || {};
    const entry = byCode[code];
    const areaStats = areaLabels.map(a=>{
      const branches = (areaBranchMap[a]||[]).filter(n=>isPromoRelevantForBranch(meta, n));
      if(!branches.length) return null;
      const total = branches.reduce((s,n)=>s+(entry.salesByBranch[n]||0),0);
      const zeroBranches = branches.filter(n=>(entry.salesByBranch[n]||0)===0);
      return {area:a, total, perBranch: total/branches.length, count:branches.length, zeroBranches};
    }).filter(Boolean);
    if(areaStats.length<2) return; /* אין מה להשוות בין פחות משני אזורים */
    areaStats.forEach(as=>{
      const others = areaStats.filter(x=>x.area!==as.area).map(x=>x.perBranch);
      const med = median(others);
      if(med===null) return;
      const expected = med * as.count;
      const gapPct = expected>0 ? ((as.total/expected-1)*100) : null;
      let group = 'none';
      if(as.total===0 && expected>0) group = 'anomaly';
      else if(as.total<expected) group = 'gap';
      else if(as.total>expected) group = 'strength';
      if(group==='none') return;
      out[group].push({code, title:entry.title, meta, cls:{selfVal:as.total, med:expected, gapPct, branchCount:as.count, zeroBranches:as.zeroBranches, areaLabel:as.area}});
    });
  });
  return out;
}
/* טבלת KPI תמציתית לכל אזור: סה"כ מימושים ברשת (כל הקודים), ומספר קודים
   בכל אחת משלוש הקבוצות - זו התמונה ה"ארצית לפי מנהלי אזור" עצמה. */
function promoNationalSummaryTableHtml(report){
  const areaLabels = Object.values(AREA_MANAGER_INFO).filter(v=>v.areaName).map(v=>v.areaName);
  const rows = areaLabels.map(a=>{
    const areaBranches = BRANCH_DIRECTORY.filter(b=>b.area===a).map(b=>b.name);
    const {byCode} = buildPromoAnalysisBase();
    let total = 0;
    Object.values(byCode).forEach(entry=>{ areaBranches.forEach(n=>{ total += (entry.salesByBranch[n]||0); }); });
    const anomalyCount = report.anomaly.filter(r=>r.cls.areaLabel===a).length;
    const gapCount = report.gap.filter(r=>r.cls.areaLabel===a).length;
    const strengthCount = report.strength.filter(r=>r.cls.areaLabel===a).length;
    return {area:a, branchCount:areaBranches.length, total, anomalyCount, gapCount, strengthCount};
  }).sort((x,y)=>y.total-x.total);
  return `
    <div class="card" style="margin-bottom:18px;overflow-x:auto;">
      <table style="width:100%;border-collapse:collapse;font-size:13px;white-space:nowrap;">
        <thead><tr style="text-align:right;color:var(--text-secondary);">
          <th style="padding:6px 8px;">מנהל אזור</th><th style="padding:6px 8px;">סניפים</th>
          <th style="padding:6px 8px;">סה"כ מימושים (כל הקודים)</th>
          <th style="padding:6px 8px;color:var(--critical,#d03b3b);">בדיקת חריגה</th>
          <th style="padding:6px 8px;color:var(--warning,#c9962f);">בירור פער</th>
          <th style="padding:6px 8px;color:var(--good,#0ca30c);">לשמר חוזקה</th>
        </tr></thead>
        <tbody>
          ${rows.map(r=>`
            <tr style="border-top:1px solid var(--gridline);">
              <td style="padding:6px 8px;font-weight:500;">${r.area}</td>
              <td style="padding:6px 8px;">${r.branchCount}</td>
              <td style="padding:6px 8px;">${r.total}</td>
              <td style="padding:6px 8px;">${r.anomalyCount||'—'}</td>
              <td style="padding:6px 8px;">${r.gapCount||'—'}</td>
              <td style="padding:6px 8px;">${r.strengthCount||'—'}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    </div>
  `;
}
/* המסך הראשי לניתוח מכר מבצעים (סניף/אזור) - מוצג מעל עיון-לפי-מוצר. */
function viewPromoAnalysis(){
  ensurePromoBookletArchive();
  const bookletCount = Object.keys(activePromoBooklet()).length;
  if(!bookletCount){
    if(_promoArchiveState==='loading'){
      return `<div class="card"><div class="empty-state">טוען את חוברות המבצעים...</div></div>`;
    }
    return `<div class="card"><div class="empty-state">עדיין לא הועלתה חוברת המבצעים החודשית — הניתוח יופיע כאן ברגע שרכש יעלה אותה ב"ניהול תוכן".</div></div>`;
  }
  if(hasPromoNationalAccess()){
    const report = buildPromoNationalReport();
    return `
      <div class="card" style="margin-bottom:16px;">
        <div style="font-weight:500;font-size:15px;margin-bottom:4px;">ניתוח מכר מבצעים — תצוגה ארצית לפי מנהלי אזור</div>
        <div style="font-size:12.5px;color:var(--text-secondary);">כל אזור מושווה מול שאר האזורים (ממוצע לסניף, מנורמל למספר הסניפים באזור). אין כאן פירוט ברמת סניף בודד.</div>
        ${promoBookletPickerHtml()}
      </div>
      ${promoNationalSummaryTableHtml(report)}
      ${promoNationalSectionHtml('בדיקת חריגה — אפס מימושים מול פעילות רשתית', 'anomaly', report.anomaly, 'אין ממצאי חריגת אפס כרגע.', 5)}
      ${promoNationalSectionHtml('בירור פער — מתחת לחציון', 'gap', report.gap, 'אין ממצאי פער כרגע.', 5)}
      ${promoNationalSectionHtml('לשמר חוזקה — מעל החציון', 'strength', report.strength, 'אין ממצאי חוזקה כרגע.', 5)}
    `;
  }
  const areaMode = isAreaViewer();
  let report, scopeLabel;
  if(areaMode){
    const areaBranches = BRANCH_DIRECTORY.filter(b=>b.area===session.areaLabel).map(b=>b.name);
    report = buildPromoAreaReport(areaBranches);
    scopeLabel = `אזור ${session.areaLabel} (${areaBranches.length} סניפים)`;
  } else if(session.role==='branch' && session.branchInfo){
    report = buildPromoBranchReport(session.branchInfo.name);
    scopeLabel = session.branchInfo.name;
  } else {
    return '';
  }
  return `
    <div class="card" style="margin-bottom:16px;">
      <div style="font-weight:500;font-size:15px;margin-bottom:4px;">ניתוח מכר מבצעים — ${scopeLabel}</div>
      <div style="font-size:12.5px;color:var(--text-secondary);">השוואה מול חציון ${areaMode?'הרשת (למעט סניפי האזור)':'שאר הסניפים'}. לרוב המבצעים אין רשימת השתתפות רשמית — הזכאות בפועל לא אומתה.</div>
      ${promoBookletPickerHtml()}
    </div>
    ${promoAnalysisSectionHtml('בדיקת חריגה — אפס מימושים מול פעילות רשתית', 'anomaly', report.anomaly, areaMode, 'אין ממצאי חריגת אפס כרגע.')}
    ${promoAnalysisSectionHtml('בירור פער — מתחת לחציון', 'gap', report.gap, areaMode, 'אין ממצאי פער כרגע.')}
    ${promoAnalysisSectionHtml('לשמר חוזקה — מעל החציון', 'strength', report.strength, areaMode, 'אין ממצאי חוזקה כרגע.')}
    ${report.scopedOut.length ? `
      <div style="margin-top:6px;">
        <h3 style="font-size:13px;color:var(--text-secondary);margin:0 0 8px;">ממצאים שהוצאו מהניתוח</h3>
        <div class="card">
          ${report.scopedOut.map(s=>`<div class="admin-row"><div class="admin-row-main"><div class="t" style="font-size:13px;">${s.title||''} <span style="font-family:monospace;font-size:11px;color:var(--muted);">#${s.code}</span></div><div class="m">${s.reason}</div></div></div>`).join('')}
        </div>
      </div>
    ` : ''}
  `;
}

function cellFillHex(sheet, ri, ci){
  if(!sheet || typeof XLSX==='undefined') return null;
  try{
    const addr = XLSX.utils.encode_cell({r:ri, c:ci});
    const cell = sheet[addr];
    if(cell && cell.s && cell.s.fgColor && cell.s.fgColor.rgb && cell.s.patternType==='solid'){
      return '#' + cell.s.fgColor.rgb.slice(-6).toUpperCase();
    }
  }catch(e){}
  return null;
}
function contrastTextColor(hex){
  const h = (hex||'').replace('#','');
  if(h.length<6) return '#1a1a1a';
  const r = parseInt(h.substr(0,2),16)/255, g = parseInt(h.substr(2,2),16)/255, b = parseInt(h.substr(4,2),16)/255;
  const lin = c => c<=0.03928 ? c/12.92 : Math.pow((c+0.055)/1.055,2.4);
  const L = 0.2126*lin(r)+0.7152*lin(g)+0.0722*lin(b);
  return L > 0.45 ? '#1a1a1a' : '#ffffff';
}
function managerChip(comp, name){
  if(!name) return '';
  const hex = comp && comp.managerColors ? comp.managerColors[name] : null;
  if(!hex) return `<span class="mgr-chip mgr-chip-plain">${name}</span>`;
  const textColor = contrastTextColor(hex);
  return `<span class="mgr-chip" style="background:${hex};color:${textColor};border-color:${textColor==='#ffffff'?'rgba(255,255,255,0.35)':'rgba(0,0,0,0.15)'};">${name}</span>`;
}
/* קורא את טבלת האקסל הגולמית (ערכים + צבעי רקע כפי שהם בקובץ) כדי להציג אותה
   בדיוק כמו שמחלקת השיווק רגילה לשלוח במייל היומי — בלי לפרש/לעצב מחדש.
   טווח העמודות: מעמודה A (רצועת צבע הקבוצה) ועד עמודת מנהל אזור, לפי כל הכותרות שנמצאו. */
function extractRawSalesTable(rows, sheet, headers){
  if(!headers || !headers.length) return null;
  const h0 = headers[0];
  const colTypes = {};
  colTypes[h0.targetCol] = 'int';
  colTypes[h0.salesCol] = 'money';
  colTypes[h0.pctCol] = 'pct';
  if(h0.remainingCol >= 0) colTypes[h0.remainingCol] = 'money';
  const colStart = 0;
  const colEnd = Math.max(...headers.map(h=>h.managerCol));
  const rowStart = h0.rowIndex;
  let rowEnd = rows.length - 1;
  while(rowEnd > rowStart){
    const row = rows[rowEnd];
    const hasVal = row && row.slice(colStart, colEnd+1).some(v=>v!==null && v!==undefined && v!=='');
    if(hasVal) break;
    rowEnd--;
  }
  const tableRows = [];
  for(let ri=rowStart; ri<=rowEnd; ri++){
    const row = rows[ri] || [];
    const mgrCellVal = (row[h0.managerCol]||'').toString().trim();
    const cells = [];
    for(let ci=colStart; ci<=colEnd; ci++){
      if(ci===h0.managerCol && isExcludedManagerName(mgrCellVal)){
        cells.push({text:'', bg:null}); /* מנהל האזור הוסר — הסניף עצמו נשאר, ללא שיוך */
        continue;
      }
      const raw = row[ci];
      const text = formatSheetCellValue(raw, colTypes[ci]);
      cells.push({text, bg: cellFillHex(sheet, ri, ci)});
    }
    tableRows.push({cells});
  }
  return tableRows;
}
function parseCompetitionSheet(rows, sheet){
  /* כותרת עמודת הסניף: מחלקת השיווק כותבת לפעמים "שם חנות" ולפעמים "סניף" / "שם סניף"
     (למשל בקובץ "מותגי אמברוזיה"), ולכן מקבלים את כל הווריאציות. */
  const HEADER_NAME_RE = /^(שם חנות|שם הסניף|שם סניף|סניף)$/;
  const groupLabelRe = /^קבוצה\s*(\d+)/;
  const rankRe = /^מקום\s+(\S+)\s*[:：]?\s*(.*)$/;
  const headers = [];
  const cellText = v => (v||'').toString().replace(/[\s\u00A0\u200F\u200E]+/g,' ').trim();
  rows.forEach((row,ri)=>{
    if(!row) return;
    for(let ci=0; ci<row.length; ci++){
      if(!HEADER_NAME_RE.test(cellText(row[ci]))) continue;
      /* העמודות מזוהות לפי שם הכותרת שלהן (ולא לפי מיקום קבוע), כך שעמודה
         נוספת כמו "נותר ליעד" / "נותר להגיע" בין "מכירות" ל"אחוז מהיעד" לא
         מזיזה את השאר. אם כותרת לא נמצאה — נופלים למיקום הקבוע הישן.
         החיפוש נעשה לאורך כל שורת הכותרת (ולא רק 10 עמודות), כי בחלק מהקבצים
         (למשל "עוד מוצר לסל" בפורמט xls) עמודת "מנהל אזור" רחוקה מאוד מהשאר. */
      const find = (re, fallback) => {
        for(let cj=ci+1; cj<row.length; cj++) if(re.test(cellText(row[cj]))) return cj;
        return fallback;
      };
      headers.push({
        rowIndex:ri, nameCol:ci,
        targetCol: find(/^יעד/, ci+1), /* "יעד" / "יעד הצטרפות" */
        salesCol: find(/^(מכירות|סכום נמכר|נמכר|סל|צירופים|הצטרפויות|כמות)$/, ci+2),
        pctCol: find(/^אחוז/, ci+3),
        managerCol: find(/^מנהל/, ci+4),
        remainingCol: find(/^נותר/, -1)
      });
    }
  });
  console.log('[parseCompetitionSheet] headers found:', headers.length, headers);
  if(!headers.length){
    console.warn('[parseCompetitionSheet] לא נמצאה אף כותרת "שם חנות"/"סניף" בקובץ — בודקים דגימת תאים מהשורות הראשונות:',
      rows.slice(0,5).map(r=>r ? r.slice(0,6) : r));
    return null;
  }

  const prizeSectionEnd = headers[0].rowIndex;
  const prizesByNum = {};
  const groupColorsByNum = {};
  for(let ri=0; ri<prizeSectionEnd; ri++){
    const row = rows[ri]; if(!row) continue;
    for(let ci=0; ci<row.length; ci++){
      const v = (row[ci]||'').toString().trim();
      const m = v.match(groupLabelRe);
      if(!m) continue;
      const num = parseInt(m[1],10);
      const colorHex = cellFillHex(sheet, ri, ci);
      if(colorHex) groupColorsByNum[num] = colorHex;
      const list = [];
      let rr = ri+1;
      while(rr < prizeSectionEnd){
        const nextRow = rows[rr];
        const cellVal = nextRow ? (nextRow[ci]||'').toString().trim() : '';
        if(!cellVal || groupLabelRe.test(cellVal)) break;
        const rm = cellVal.match(rankRe);
        if(rm){
          list.push({rank: HEB_ORDINAL_RANK[rm[1]] || (list.length+1), label:'מקום '+rm[1], text: rm[2].trim()});
        } else {
          list.push({rank:list.length+1, label:'', text:cellVal});
        }
        rr++;
      }
      prizesByNum[num] = list;
    }
  }
  /* תחרות בלי חלוקה לקבוצות (למשל "עוד מוצר לסל"): אין כותרת "קבוצה 1" מעל הפרסים,
     רק שורות "מקום ראשון: ..." מתחת ל"פרסים" — משייכים אותן לקבוצה 1. */
  if(!Object.keys(prizesByNum).length){
    const list = [];
    for(let ri=0; ri<prizeSectionEnd; ri++){
      const row = rows[ri]; if(!row) continue;
      for(let ci=0; ci<row.length; ci++){
        const rm = cellText(row[ci]).match(rankRe);
        if(rm) list.push({rank: HEB_ORDINAL_RANK[rm[1]] || (list.length+1), label:'מקום '+rm[1], text: rm[2].trim()});
      }
    }
    if(list.length) prizesByNum[1] = list;
  }


  const groups = [];
  const managerColors = {};
  headers.forEach((h,hi)=>{
    const endRow = hi+1 < headers.length ? headers[hi+1].rowIndex : rows.length;
    const branches = [];
    let groupNum = null;
    let target = null;
    for(let ri=h.rowIndex+1; ri<endRow; ri++){
      const row = rows[ri]; if(!row) continue;
      for(let ci=0; ci<h.nameCol; ci++){
        const v = (row[ci]||'').toString().trim();
        const m = v.match(groupLabelRe);
        if(m) groupNum = parseInt(m[1],10);
      }
      const rawName = (row[h.nameCol]||'').toString().trim();
      if(!rawName || /סה[״"]?כ/.test(rawName)) continue;
      const t = row[h.targetCol], s = row[h.salesCol], mgr = row[h.managerCol];
      let mgrName = (mgr||'').toString().trim();
      const isExcludedMgr = isExcludedManagerName(mgrName);
      if(isExcludedMgr){
        console.log('[parseCompetitionSheet] נמצא מנהל מוחרג בשורה', ri, '— מקורי:', JSON.stringify(mgrName), '← מנוקה');
        mgrName = ''; /* הסניף עצמו נשאר, ללא שיוך למנהל אזור */
      }
      if(target===null && typeof t === 'number') target = t;
      const rowCells = {
        name: {text: rawName, bg: cellFillHex(sheet, ri, h.nameCol)},
        target: {text: formatSheetCellValue(t, 'int'), bg: cellFillHex(sheet, ri, h.targetCol)},
        sales: {text: formatSheetCellValue(s, 'money'), bg: cellFillHex(sheet, ri, h.salesCol)},
        pct: {text: formatSheetCellValue(row[h.pctCol], 'pct'), bg: cellFillHex(sheet, ri, h.pctCol)},
        manager: isExcludedMgr ? {text:'', bg:null} : {text: mgrName, bg: cellFillHex(sheet, ri, h.managerCol)}
      };
      branches.push({
        rawName,
        name: normalizeBranchName(rawName),
        target: (typeof t === 'number') ? t : (target||0),
        sales: (typeof s === 'number') ? s : 0,
        areaManager: mgrName,
        rowCells
      });
      if(mgrName && !managerColors[mgrName]){
        const hex = cellFillHex(sheet, ri, h.managerCol);
        if(hex) managerColors[mgrName] = hex;
      }
    }
    if(!branches.length) return;
    if(groupNum===null) groupNum = hi+1;
    groups.push({groupNum, name:'קבוצה '+groupNum, target: target||0, colorHex: groupColorsByNum[groupNum]||null, prizes: prizesByNum[groupNum]||[], branches});
  });
  groups.sort((a,b)=>a.groupNum-b.groupNum);
  if(!groups.length){
    console.warn('[parseCompetitionSheet] נמצאו כותרות אך אף קבוצה/סניף לא חולץ מהן.');
    return null;
  }
  groups.managerColors = managerColors;
  groups.rawTable = extractRawSalesTable(rows, sheet, headers);
  const h0 = headers[0];
  groups.headerRowCells = [h0.nameCol, h0.targetCol, h0.salesCol, h0.pctCol, h0.managerCol].map(ci => ({
    text: (rows[h0.rowIndex][ci]||'').toString().trim(),
    bg: cellFillHex(sheet, h0.rowIndex, ci)
  }));
  console.log('[parseCompetitionSheet] הצלחה — קבוצות:', groups.length, 'שורות rawTable:', groups.rawTable ? groups.rawTable.length : null);
  const allManagerNames = new Set();
  let totalBranches = 0, has47 = false;
  groups.forEach(g=>g.branches.forEach(b=>{
    totalBranches++;
    allManagerNames.add(JSON.stringify(b.areaManager));
    if(b.rawName && b.rawName.indexOf('47')===0) has47 = true;
  }));
  console.log('[parseCompetitionSheet] סה"כ סניפים:', totalBranches, '| שמות מנהלי אזור שנמצאו:', [...allManagerNames], '| סניף 47 נמצא:', has47);
  return groups;
}
function matchBranchInCompetition(comp, directoryEntry){
  if(!comp.groups || !comp.groups.length || !directoryEntry) return null;
  const target = normalizeBranchName(directoryEntry.name);
  // Exact normalized-name identity always wins outright — name is the authoritative
  // key, so an exact match short-circuits before the area-code signal (a secondary,
  // sometimes-stale disambiguator) can override it.
  for(const g of comp.groups){
    for(const b of g.branches){ if(b.name === target) return {group:g, branch:b}; }
  }
  let best=null, bestScore=Infinity;
  for(const g of comp.groups){
    for(const b of g.branches){
      let score = branchMatchScore(target, b.name);
      if(directoryEntry.area && b.areaManager){
        score += (b.areaManager.indexOf(directoryEntry.area)===0) ? -0.5 : 2.0;
      }
      if(score < bestScore){ bestScore = score; best = {group:g, branch:b}; }
    }
  }
  return (best && bestScore < 3.2) ? best : null;
}

/* ---- Excel attach + logo attach, both live inside the single add/edit competition form ---- */
let pendingImportGroups = null;
let pendingImportManagerColors = null;
let pendingImportRawTable = null;
let pendingImportHeaderRowCells = null;
let pendingLogoDataUrl = undefined; // undefined = untouched this session, null = explicitly removed, string = new logo
let pendingHeroDesktopUrl = undefined; // undefined = untouched, null = explicitly removed, string = new Cloudinary URL
let pendingHeroMobileUrl = undefined;
let formCurrentLogo = null; // logo currently on the item being edited (or null for a new item)
let pendingMaterialFile = null; // {url, type, size} set after a successful Cloudinary upload this form session
let pendingMaterialThumbUrl = undefined; // undefined = untouched this session, null = removed, string = new Cloudinary URL
let pendingInstructionImageUrl = undefined; // undefined = untouched this session, null = explicitly removed, string = new Cloudinary URL
function triggerCompetitionImport(){
  // Quick shortcut: opens the same unified form and immediately prompts for the Excel file.
  openForm('competitions');
  setTimeout(()=>{ const el = document.getElementById('f-excel-input'); if(el) el.click(); }, 50);
}
function detectDateRangeFromRows(rows){
  // Best-effort: looks for exactly two DD.MM.YYYY-style dates in the top of the sheet
  // (e.g. a "תוקף המבצע" cell or a header like "23.08.2026 - 02.10.2026"). If it finds
  // anything other than exactly two, it stays silent rather than risk guessing wrong —
  // the marketing user can always type the dates in manually.
  const dateRe = /\b(\d{1,2})\.(\d{1,2})\.(\d{4})\b/g;
  const found = [];
  const limit = Math.min(rows.length, 15);
  for(let ri=0; ri<limit; ri++){
    const row = rows[ri]; if(!row) continue;
    for(let ci=0; ci<row.length; ci++){
      const v = (row[ci]||'').toString();
      let m;
      dateRe.lastIndex = 0;
      while((m = dateRe.exec(v))){
        const str = `${m[1].padStart(2,'0')}.${m[2].padStart(2,'0')}.${m[3]}`;
        if(!found.includes(str)) found.push(str);
      }
    }
  }
  if(found.length !== 2) return null;
  const [a,b] = found;
  return parseHebDate(a) <= parseHebDate(b) ? {start:a, end:b} : {start:b, end:a};
}
function handleFormExcelFile(evt){
  const file = evt.target.files[0];
  if(!file) return;
  loadXlsxLib().then(function(){
  const reader = new FileReader();
  reader.onload = function(e){
    try{
      const data = new Uint8Array(e.target.result);
      const wb = XLSX.read(data, {type:'array', cellStyles:true});
      const sheet = wb.Sheets[wb.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json(sheet, {header:1, raw:true, defval:null});
      const groups = parseCompetitionSheet(rows, sheet);
      if(!groups){
        toast('לא הצלחתי לזהות מבנה תחרות בקובץ. ודאו שקיימות עמודות שם חנות (או סניף) / יעד / מכירות / אחוז מהיעד / מנהל אזור.');
        evt.target.value = '';
        return;
      }
      pendingImportGroups = groups;
      const srcEl = document.getElementById('f-source-file');
      if(srcEl) srcEl.value = file.name.replace(/\s*\(\d+\)(?=\.[^.]+$)/,'').trim(); /* בלי " (3)" של הורדות כפולות */
      pendingImportManagerColors = groups.managerColors || {};
      pendingImportRawTable = groups.rawTable || null;
      pendingImportHeaderRowCells = groups.headerRowCells || null;
      const totalBranches = groups.reduce((s,g)=>s+g.branches.length,0);
      const missingPrizes = groups.filter(g=>!g.prizes.length).length;
      const statusEl = document.getElementById('f-excel-status');
      if(statusEl){
        statusEl.innerHTML = `✅ זוהו ${groups.length} קבוצות ו-${totalBranches} סניפים מהקובץ (יוחלו בעת השמירה)${missingPrizes ? ` · לא זוהו פרסים עבור ${missingPrizes} קבוצות` : ''}`;
      }
      const titleGuess = ((rows[0]||[]).find(v=>v)||'').toString().replace(/['"\\]/g,'').trim();
      const titleEl = document.getElementById('f-title');
      if(titleEl && !titleEl.value && titleGuess) titleEl.value = titleGuess;
      const catEl = document.getElementById('f-category');
      if(catEl && !catEl.value) catEl.value = 'מכירות';
      const dateRange = detectDateRangeFromRows(rows);
      if(dateRange){
        const startEl = document.getElementById('f-start');
        const endEl = document.getElementById('f-end');
        if(startEl && !startEl.value) startEl.value = dateRange.start;
        if(endEl && !endEl.value) endEl.value = dateRange.end;
        toast(`זוהה גם טווח תאריכים בקובץ: ${dateRange.start} – ${dateRange.end}`);
      }
    }catch(err){
      console.error(err);
      toast('שגיאה בקריאת קובץ האקסל.');
    }
  };
  reader.readAsArrayBuffer(file);
  }).catch(function(err){
    toast(err.message);
  });
  evt.target.value = '';
}
function logoPreviewBoxHtml(src){
  return src ? `<img src="${src}" alt="לוגו">` : '<span class="logo-preview-empty">אין לוגו</span>';
}
function logoRemoveHtml(src){
  return src ? `<button type="button" class="link-btn" onclick="clearLogoField()">🗑 הסרת לוגו</button>` : '';
}
function renderLogoPreview(){
  const src = pendingLogoDataUrl!==undefined ? pendingLogoDataUrl : formCurrentLogo;
  const box = document.getElementById('f-logo-preview');
  const rm = document.getElementById('f-logo-remove-wrap');
  if(box) box.innerHTML = logoPreviewBoxHtml(src);
  if(rm) rm.innerHTML = logoRemoveHtml(src);
}
function handleLogoFileChange(evt){
  const file = evt.target.files[0];
  if(!file) return;
  if(!file.type || file.type.indexOf('image/')!==0){ toast('נא לבחור קובץ תמונה (PNG / JPG / SVG)'); evt.target.value=''; return; }
  const reader = new FileReader();
  reader.onload = function(e){
    const img = new Image();
    img.onload = function(){
      // Downscale on a canvas so a large phone photo doesn't bloat the in-memory app state.
      const maxW = 480;
      const scale = Math.min(1, maxW/(img.width||maxW));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round((img.width||maxW)*scale));
      canvas.height = Math.max(1, Math.round((img.height||maxW)*scale));
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      pendingLogoDataUrl = canvas.toDataURL('image/png');
      renderLogoPreview();
    };
    img.onerror = function(){ toast('לא ניתן היה לקרוא את קובץ התמונה'); };
    img.src = e.target.result;
  };
  reader.readAsDataURL(file);
  evt.target.value = '';
}
function clearLogoField(){
  pendingLogoDataUrl = null;
  renderLogoPreview();
}
function handleHeroFileChange(evt, which){
  const file = evt.target.files[0];
  if(!file) return;
  const statusEl = document.getElementById(`f-hero-${which}-status`);
  if(statusEl) statusEl.textContent = '⏳ מעלה את התמונה...';
  uploadFileToCloudinary(file).then(function(result){
    if(which==='desktop') pendingHeroDesktopUrl = result.secure_url;
    else pendingHeroMobileUrl = result.secure_url;
    if(statusEl) statusEl.innerHTML = '✅ הועלה בהצלחה';
  }).catch(function(err){
    console.error(err);
    if(statusEl) statusEl.textContent = '❌ ההעלאה נכשלה: ' + err.message;
    toast('שגיאה בהעלאת התמונה');
  });
  evt.target.value = '';
}
function handleInstructionImageFileChange(evt){
  const file = evt.target.files[0];
  if(!file) return;
  if(!file.type || file.type.indexOf('image/')!==0){ toast('נא לבחור קובץ תמונה (PNG / JPG)'); evt.target.value=''; return; }
  const statusEl = document.getElementById('f-instr-image-status');
  if(statusEl) statusEl.textContent = '⏳ מעלה את התמונה...';
  uploadFileToCloudinary(file).then(function(result){
    pendingInstructionImageUrl = result.secure_url;
    if(statusEl) statusEl.innerHTML = '✅ הועלה בהצלחה';
    renderInstructionImagePreview();
  }).catch(function(err){
    console.error(err);
    if(statusEl) statusEl.textContent = '❌ ההעלאה נכשלה: ' + err.message;
    toast('שגיאה בהעלאת התמונה');
  });
  evt.target.value = '';
}
function clearInstructionImage(){
  pendingInstructionImageUrl = null;
  renderInstructionImagePreview();
}
function renderInstructionImagePreview(){
  const wrap = document.getElementById('f-instr-image-preview-wrap');
  if(!wrap) return;
  const item = formState.editId ? appData.instructions.find(x=>x.id==formState.editId) : null;
  const src = pendingInstructionImageUrl!==undefined ? pendingInstructionImageUrl : (item ? item.imageUrl : null);
  const statusEl = document.getElementById('f-instr-image-status');
  if(src){
    wrap.innerHTML = `<div style="display:flex;align-items:center;gap:10px;margin-top:8px;">
      <img src="${src}" alt="תמונה להמחשה" style="width:100px;height:70px;object-fit:cover;border-radius:8px;border:1px solid var(--gridline);">
      <button type="button" class="link-btn" onclick="clearInstructionImage()">🗑 הסרת תמונה</button>
    </div>`;
  } else {
    wrap.innerHTML = '';
  }
  if(statusEl && src===null) statusEl.textContent = '';
}
function handleMaterialFileChange(evt){
  const file = evt.target.files[0];

  if(!file) return;
  const statusEl = document.getElementById('f-material-file-status');
  if(statusEl) statusEl.textContent = '⏳ מעלה את הקובץ...';
  uploadFileToCloudinary(file).then(function(result){
    const ext = (file.name.split('.').pop() || '').toUpperCase();
    pendingMaterialFile = {
      url: result.secure_url,
      type: ext || 'קובץ',
      size: formatFileSize(file.size)
    };
    if(statusEl) statusEl.innerHTML = `✅ הועלה בהצלחה: ${ext} · ${formatFileSize(file.size)}`;
    const nameEl = document.getElementById('f-name');
    if(nameEl && !nameEl.value) nameEl.value = file.name.replace(/\.[^.]+$/, '');
  }).catch(function(err){
    console.error(err);
    if(statusEl) statusEl.textContent = '❌ ההעלאה נכשלה: ' + err.message;
    toast('שגיאה בהעלאת הקובץ');
  });
}
function handleMaterialThumbChange(evt){
  const file = evt.target.files[0];
  if(!file) return;
  if(!file.type || file.type.indexOf('image/')!==0){ toast('נא לבחור קובץ תמונה (PNG / JPG)'); evt.target.value=''; return; }
  const statusEl = document.getElementById('f-material-thumb-status');
  if(statusEl) statusEl.textContent = '⏳ מעלה את התמונה...';
  uploadFileToCloudinary(file).then(function(result){
    pendingMaterialThumbUrl = result.secure_url;
    if(statusEl) statusEl.innerHTML = '✅ הועלה בהצלחה';
  }).catch(function(err){
    console.error(err);
    if(statusEl) statusEl.textContent = '❌ ההעלאה נכשלה: ' + err.message;
    toast('שגיאה בהעלאת התמונה');
  });
}
function handleMaterialFolderUpload(evt){
  const files = [...evt.target.files];
  if(!files.length) return;
  const detectedName = (files[0].webkitRelativePath || '').split('/')[0] || 'תיקייה מיובאת';
  const folderName = (prompt('שם קטגוריה לקבצים מהתיקייה (אפשר לשנות מהשם המקורי):', detectedName) || '').trim() || detectedName;
  toast(`מעלה ${files.length} קבצים מתוך "${folderName}"...`);
  let done = 0, failed = 0;
  const uploadOne = (file) => uploadFileToCloudinary(file).then(function(result){
    const ext = (file.name.split('.').pop() || '').toUpperCase();
    const obj = {
      name: file.name.replace(/\.[^.]+$/, ''),
      category: folderName,
      type: ext || 'קובץ',
      size: formatFileSize(file.size),
      fileUrl: result.secure_url,
      date: todayHeb(),
      time: new Date().toLocaleTimeString('he-IL', {hour:'2-digit', minute:'2-digit'}),
      unread: true,
      tags: [],
      thumbUrl: null,
      createdAt: firebase.firestore.FieldValue.serverTimestamp()
    };
    if(firebaseReady){
      return db.collection('materials').add(obj);
    } else {
      obj.id = nextIds.materials++;
      appData.materials.push(obj);
      return Promise.resolve();
    }
  }).then(()=>{ done++; }).catch(err=>{ console.error('folder upload item failed:', file.name, err); failed++; });

  Promise.all(files.map(uploadOne)).then(()=>{
    renderContent();
    toast(`הועלו ${done} מתוך ${files.length} קבצים מתוך "${folderName}"` + (failed ? ` (${failed} נכשלו)` : ''));
  });
  evt.target.value = '';
}
/* בחירת קבצים ספציפיים (לא תיקייה שלמה) — משתמשת בחלון בחירת קבצים רגיל של
   הדפדפן/המערכת, שמאפשר לראות ולסמן קבצים בודדים (עם Ctrl/Shift), בשונה
   מבחירת תיקייה (webkitdirectory) שמכריחה להעלות הכל-או-כלום ואינה מציגה
   קבצים בכלל בתוך חלון הבחירה. מכיוון שאין כאן שם תיקייה לשאוב ממנו קטגוריה
   אוטומטית, מבקשים אותה פעם אחת מהמשתמש. */
function handleMaterialFilesUpload(evt){
  const files = [...evt.target.files];
  if(!files.length) return;
  const category = (prompt('שם קטגוריה לקבצים שנבחרו:', '') || '').trim() || 'ללא קטגוריה';
  toast(`מעלה ${files.length} קבצים נבחרים...`);
  let done = 0, failed = 0;
  const uploadOne = (file) => uploadFileToCloudinary(file).then(function(result){
    const ext = (file.name.split('.').pop() || '').toUpperCase();
    const obj = {
      name: file.name.replace(/\.[^.]+$/, ''),
      category,
      type: ext || 'קובץ',
      size: formatFileSize(file.size),
      fileUrl: result.secure_url,
      date: todayHeb(),
      time: new Date().toLocaleTimeString('he-IL', {hour:'2-digit', minute:'2-digit'}),
      unread: true,
      tags: [],
      thumbUrl: null,
      createdAt: firebase.firestore.FieldValue.serverTimestamp()
    };
    if(firebaseReady){
      return db.collection('materials').add(obj);
    } else {
      obj.id = nextIds.materials++;
      appData.materials.push(obj);
      return Promise.resolve();
    }
  }).then(()=>{ done++; }).catch(err=>{ console.error('file upload item failed:', file.name, err); failed++; });

  Promise.all(files.map(uploadOne)).then(()=>{
    renderContent();
    toast(`הועלו ${done} מתוך ${files.length} קבצים` + (failed ? ` (${failed} נכשלו)` : ''));
  });
  evt.target.value = '';
}
function addCustomMaterialTag(){
  const input = document.getElementById('f-material-new-tag');
  const label = input.value.trim();
  if(!label) return;
  const id = 'custom_' + label.replace(/\s+/g,'_').replace(/[^\wא-ת_]/g,'');
  if(allMaterialTags().some(t=>t.id===id)){ toast('התגית כבר קיימת'); input.value=''; return; }
  const CUSTOM_TAG_COLORS = ['#0ea5e9','#8b5cf6','#f59e0b','#10b981','#ec4899','#6366f1'];
  const color = CUSTOM_TAG_COLORS[Math.floor(Math.random()*CUSTOM_TAG_COLORS.length)];
  const tagObj = {id, label, color, icon:'🏷'};
  appData.materialTags.push(tagObj);
  if(firebaseReady){
    db.collection('materialTags').doc(id).set(tagObj).catch(err=>toast('שגיאה בשמירת התגית: '+err.message));
  }
  const list = document.getElementById('f-material-tags-list');
  if(list){
    const label2 = document.createElement('label');
    label2.style.cssText = 'display:flex;align-items:center;gap:5px;font-weight:400;font-size:13px;background:#f2f3f5;border-radius:99px;padding:5px 10px;';
    label2.innerHTML = `<input type="checkbox" class="f-material-tag-cb" value="${id}" checked> 🏷 ${label}`;
    list.appendChild(label2);
  }
  input.value = '';
  toast('התגית נוספה');
}

/* ---- Daily sales report import (updates an existing competition's sales figures) ----
   Flexible parser: finds a header row containing a branch-name column (שם חנות/סניף)
   and a sales column (מכירות/סכום/סה"כ) on the same row, then reads cumulative sales
   per branch below it. Matching prefers the branch's store code (most reliable), then
   exact normalized name, then fuzzy fallback — reusing the same matching machinery
   already validated for competition-group imports. */
function parseDailyReportSheet(rows){
  const nameRe = /^(שם חנות|שם סניף|סניף)$/;
  const salesRe = /(מכירות|סכום|סה[״"]?כ)/;
  let headerRow=-1, nameCol=-1, salesCol=-1;
  for(let ri=0; ri<rows.length && headerRow<0; ri++){
    const row = rows[ri]; if(!row) continue;
    for(let ci=0; ci<row.length; ci++){
      const v = (row[ci]||'').toString().trim();
      if(!nameRe.test(v)) continue;
      for(let cj=0; cj<row.length; cj++){
        if(cj===ci) continue;
        const v2 = (row[cj]||'').toString().trim();
        if(salesRe.test(v2)){ headerRow=ri; nameCol=ci; salesCol=cj; break; }
      }
      if(headerRow>=0) break;
    }
  }
  if(headerRow<0) return null;
  const items = [];
  for(let ri=headerRow+1; ri<rows.length; ri++){
    const row = rows[ri]; if(!row) continue;
    const rawName = (row[nameCol]||'').toString().trim();
    if(!rawName || /סה[״"]?כ/.test(rawName)) continue;
    const salesVal = row[salesCol];
    if(typeof salesVal !== 'number') continue;
    const codeMatch = rawName.match(/^0*(\d+)/);
    items.push({ rawName, storeCode: codeMatch ? codeMatch[1] : null, name: normalizeBranchName(rawName), sales: salesVal });
  }
  return items.length ? items : null;
}
function matchDailyReportItem(comp, item){
  if(item.storeCode){
    for(const g of comp.groups){
      for(const b of g.branches){
        const bCode = b.rawName.match(/^0*(\d+)/);
        if(bCode && bCode[1]===item.storeCode) return {group:g, branch:b};
      }
    }
  }
  for(const g of comp.groups){
    for(const b of g.branches){ if(b.name===item.name) return {group:g, branch:b}; }
  }
  let best=null, bestScore=Infinity;
  for(const g of comp.groups){
    for(const b of g.branches){
      const score = branchMatchScore(item.name, b.name);
      if(score < bestScore){ bestScore=score; best={group:g, branch:b}; }
    }
  }
  return (best && bestScore < 2.0) ? best : null;
}
let dailyReportTargetCompId = null;
function triggerDailyReportImport(compId){
  dailyReportTargetCompId = compId;
  document.getElementById('daily-report-input').click();
}
function handleDailyReportFile(evt){
  const file = evt.target.files[0];
  if(!file) return;
  const compId = dailyReportTargetCompId;
  loadXlsxLib().then(function(){
  const reader = new FileReader();
  reader.onload = function(e){
    try{
      const data = new Uint8Array(e.target.result);
      const wb = XLSX.read(data, {type:'array', cellStyles:true});
      const sheet = wb.Sheets[wb.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json(sheet, {header:1, raw:true, defval:null});
      const comp = appData.competitions.find(c=>c.id==compId);
      if(!comp){ toast('התחרות לא נמצאה.'); return; }

      /* אם הדוח היומי הוא בפועל אותו מבנה מלא (עם קבוצות/מנהלי אזור/צבעים) —
         מחליפים לגמרי את הקבוצות, צבעי המנהלים והטבלה הגולמית מהקובץ הטרי,
         ולא רק את מספרי המכירות. כך כל תיקון מבני (הסרת/שינוי מנהל אזור,
         סניף שחוזר וכו') נכנס לתוקף גם דרך העדכון היומי, לא רק דרך "עריכה מלאה". */
      const fullParse = parseCompetitionSheet(rows, sheet);
      let updated = 0, totalItems = 0, unmatched = [];

      if(fullParse){
        comp.groups = fullParse;
        comp.managerColors = fullParse.managerColors || {};
        comp.rawTable = fullParse.rawTable || null;
        comp.headerRowCells = fullParse.headerRowCells || null;
        updated = fullParse.reduce((s,g)=>s+g.branches.length,0);
        totalItems = updated;
        console.log('[עדכון יומי] זוהה מבנה מלא — הקבוצות, צבעי המנהלים והטבלה הגולמית רועננו במלואם.');
      } else {
        const items = parseDailyReportSheet(rows);
        if(!items){
          toast('לא הצלחתי לזהות בקובץ עמודות של שם סניף וסכום מכירות.');
          return;
        }
        totalItems = items.length;
        items.forEach(item=>{
          const m = matchDailyReportItem(comp, item);
          if(m){ m.branch.sales = item.sales; updated++; } else unmatched.push(item.rawName);
        });
      }

      comp.salesUpdatedAt = todayHeb() + ' ' + new Date().toLocaleTimeString('he-IL',{hour:'2-digit',minute:'2-digit'});
      /* תחרות שעוד לא מקושרת לקובץ מקור: הקובץ של הדוח היומי הופך לקובץ המקור
         של הסנכרון האוטומטי מ-Drive. */
      const linkSource = !comp.sourceFileName;
      if(linkSource){ comp.sourceFileName = file.name.replace(/\s*\(\d+\)(?=\.[^.]+$)/,'').trim(); comp.sourceFileId = null; comp.sourceModifiedTime = null; }
      if(firebaseReady){
        const upd = {
          groups: comp.groups, managerColors: comp.managerColors || {}, rawTable: comp.rawTable || null,
          headerRowCells: comp.headerRowCells || null, salesUpdatedAt: comp.salesUpdatedAt,
          updatedAt: firebase.firestore.FieldValue.serverTimestamp()
        };
        if(linkSource){ upd.sourceFileName = comp.sourceFileName; upd.sourceFileId = null; upd.sourceModifiedTime = null; }
        db.collection('competitions').doc(comp.id).update(upd)
          .then(()=>toast(`עודכנו ${updated} מתוך ${totalItems} סניפים בדוח.` + (unmatched.length ? ` (${unmatched.length} לא זוהו — ראו קונסול)` : '')))
          .catch(err=>toast('שגיאה בשמירת הדוח ל-Firestore: '+err.message));
      } else {
        renderContent();
        toast(`עודכנו ${updated} מתוך ${totalItems} סניפים בדוח.` + (unmatched.length ? ` (${unmatched.length} לא זוהו — ראו קונסול)` : ''));
      }
      if(unmatched.length) console.warn('שורות דוח יומי שלא זוהו:', unmatched);
    }catch(err){
      console.error(err);
      toast('שגיאה בקריאת קובץ הדוח.');
    }
  };
  reader.readAsArrayBuffer(file);
  }).catch(function(err){
    toast(err.message);
  });
  evt.target.value = '';
}

/* מסמן קטע שלם (תחרויות/חומרים/אירועים) כ"נקרא" עבור הצופה הנוכחי בלבד —
   לא רץ עבור מחלקת השיווק. כל פריט "לא נקרא" מקבל רשומת קריאה אישית
   (ראו markItemRead/isItemRead), כך שזה משפיע רק על מי שבאמת צפה, לא על כל
   הסניפים/מנהלי האזור ברשת יחד. */
function markSectionRead(type){
  if(session.role==='marketing') return;
  const arr = appData[type];
  if(!arr || !arr.length) return;
  const toMark = arr.filter(x=>!isItemRead(type, x.id));
  if(!toMark.length) return;
  toMark.forEach(x=>markItemRead(type, x.id));
  renderNav();
}
function viewCompetitions(){
  markSectionRead('competitions');
  const order = {active:0, upcoming:1, ended:2};
  const list = [...appData.competitions].sort((a,b)=>order[a.status]-order[b.status]);
  return `
    <div class="page-head">
      <h1>תחרויות</h1>
      <p>${getText('competitions_desc')}</p>
    </div>
    ${list.length ? list.map(c=>compCard(c)).join('') : `
    <div class="card"><div class="empty-state">
      עדיין אין תחרויות פעילות.${session.role==='marketing' ? ' לחצו על "ניהול תוכן" כדי להוסיף תחרות ראשונה.' : ''}
    </div></div>`}
  `;
}
function formatCountdownParts(ms){
  if(ms<0) ms=0;
  const totalSec = Math.floor(ms/1000);
  const days = Math.floor(totalSec/86400);
  const hours = Math.floor((totalSec%86400)/3600);
  const mins = Math.floor((totalSec%3600)/60);
  const secs = totalSec%60;
  return {days,hours,mins,secs};
}
function countdownSegsHtml(p){
  // Visual order right-to-left (page is RTL): seconds, minutes, hours, days — days end up on the left.
  return `
        <span class="cd-seg"><b>${String(p.secs).padStart(2,'0')}</b><i>שנ'</i></span><span class="cd-sep">:</span>
        <span class="cd-seg"><b>${String(p.mins).padStart(2,'0')}</b><i>דק'</i></span><span class="cd-sep">:</span>
        <span class="cd-seg"><b>${String(p.hours).padStart(2,'0')}</b><i>שעות</i></span><span class="cd-sep">:</span>
        <span class="cd-seg"><b>${p.days}</b><i>ימים</i></span>`;
}
function countdownBlockHtml(id, cls, label, targetTs, now){
  const p = formatCountdownParts(targetTs-now);
  return `
    <div class="comp-countdown countdown-${cls}" data-countdown-target="${targetTs}" data-countdown-id="${id}">
      <span class="countdown-label">${label}</span>
      <span class="countdown-timer" id="${id}">${countdownSegsHtml(p)}</span>
    </div>`;
}
function compCountdownHtml(c){
  const now = Date.now();
  const startTs = parseHebDate(c.start);
  const endTs = parseHebDate(c.end) + 24*60*60*1000 - 1;
  if(now >= endTs){ return `<div class="comp-countdown countdown-ended">🏁 המבצע הסתיים</div>`; }
  if(now < startTs){
    return countdownBlockHtml(`cd-${c.id}`, 'upcoming', '⏳ המבצע יתחיל בעוד', startTs, now);
  }
  return countdownBlockHtml(`cd-${c.id}`, 'active', '⏳ נותרו להשלמת היעד', endTs, now);
}
function tickCountdowns(){
  document.querySelectorAll('.comp-countdown[data-countdown-target]').forEach(el=>{
    const targetTs = parseInt(el.getAttribute('data-countdown-target'),10);
    const cdId = el.getAttribute('data-countdown-id');
    const timerEl = document.getElementById(cdId);
    if(!timerEl) return;
    const remaining = targetTs - Date.now();
    if(remaining <= 0){
      el.outerHTML = cdId.indexOf('cd-end-')===0 ? '' : '<div class="comp-countdown countdown-ended">🏁 המבצע הסתיים</div>';
      return;
    }
    const p = formatCountdownParts(remaining);
    timerEl.innerHTML = countdownSegsHtml(p);
  });
}

/* ---------- מכר מבצעים (רכש) ---------- */
/* בחירת סניפים להשוואה — גלובלית לכל המוצרים (לא נבחרת מחדש בכל מוצר),
   נשמרת ב-localStorage לפי זהות הצופה, כפי שהוחלט בשיחה. */
function promoCompareKey(){
  const vid = (typeof currentPushIdentity==='function' && currentPushIdentity()) || 'anon';
  return 'nizatHubPromoCompare_' + vid.replace(/[^a-zA-Z0-9:_@.-]/g,'_');
}
function getPromoCompareBranches(){
  try{ return JSON.parse(localStorage.getItem(promoCompareKey())||'[]'); }catch(e){ return []; }
}
function savePromoCompareBranches(arr){
  try{ localStorage.setItem(promoCompareKey(), JSON.stringify(arr)); }catch(e){}
}
function removePromoCompareBranch(name){
  savePromoCompareBranches(getPromoCompareBranches().filter(n=>n!==name));
  renderContent();
}
function openPromoComparePicker(){
  const current = getPromoCompareBranches();
  document.getElementById('modal-body').innerHTML = `
    <h3>הוספת סניף להשוואה</h3>
    <p style="font-size:13px;color:var(--text-secondary);margin:4px 0 12px;">הבחירה חלה על כל המוצרים ברשימה.</p>
    <div id="promo-pick-list" style="max-height:360px;overflow-y:auto;">טוען סניפים…</div>
    <div class="modal-actions"><button class="btn-secondary" onclick="closeModal()">סגירה</button></div>
  `;
  document.getElementById('modal-overlay').classList.add('open');
  loadBranchDirectory().then(function(){
    const listEl = document.getElementById('promo-pick-list');
    if(!listEl) return;
    const rows = BRANCH_DIRECTORY.slice().sort((a,b)=>a.name.localeCompare(b.name,'he'))
      .filter(b=>current.indexOf(b.name)===-1)
      .map(b=>`<div class="preview-pick-row" onclick="addPromoCompareBranch('${b.name.replace(/'/g,"\\'")}')"><span>${b.name}</span></div>`)
      .join('');
    listEl.innerHTML = rows || '<div class="empty-state">כל הסניפים כבר נבחרו.</div>';
  });
}
function addPromoCompareBranch(name){
  const current = getPromoCompareBranches();
  if(current.indexOf(name)===-1) savePromoCompareBranches([...current, name]);
  closeModal();
  renderContent();
}
/* בחירת אזורים להשוואה (למנהלי אזור) - אותו רעיון בדיוק כמו בחירת סניפים,
   רק שהיחידה היא אזור שלם ולא סניף בודד. */
function promoCompareAreasKey(){
  const vid = (typeof currentPushIdentity==='function' && currentPushIdentity()) || 'anon';
  return 'nizatHubPromoCompareAreas_' + vid.replace(/[^a-zA-Z0-9:_@.-]/g,'_');
}
function promoNationalExcludedAreasKey(){
  const vid = (typeof currentPushIdentity==='function' && currentPushIdentity()) || 'anon';
  return 'nizatHubPromoNationalExcluded_' + vid.replace(/[^a-zA-Z0-9:_@.-]/g,'_');
}
function allRealAreaLabels(){
  return Object.keys(AREA_MANAGER_INFO)
    .filter(email=>AREA_MANAGER_INFO[email].areaName!==null)
    .map(email=>AREA_MANAGER_INFO[email].label)
    .sort((a,b)=>a.localeCompare(b,'he'));
}
/* ארבל/עופר (תצוגה ארצית): במקום לשמור "אילו אזורים נבחרו" (רשימת הכללה,
   שמתחילה ריקה וגורמת להם להוסיף כל אזור ידנית), שומרים "אילו אזורים
   הוסרו" (רשימת החרגה). כך ברירת המחדל היא תמיד "כל 6 האזורים", בלי תלות
   עדינה בהאם נשמר משהו בעבר תחת מפתח כלשהו - הרבה יותר עמיד מהגרסה
   הקודמת שניסתה להסתמך על "localStorage ריק = ביקור ראשון". */
function getPromoCompareAreas(){
  if(hasPromoNationalAccess()){
    let excluded;
    try{ excluded = JSON.parse(localStorage.getItem(promoNationalExcludedAreasKey())||'[]'); }catch(e){ excluded = []; }
    return allRealAreaLabels().filter(a=>excluded.indexOf(a)===-1);
  }
  try{ return JSON.parse(localStorage.getItem(promoCompareAreasKey())||'[]'); }catch(e){ return []; }
}
function savePromoCompareAreas(arr){
  try{ localStorage.setItem(promoCompareAreasKey(), JSON.stringify(arr)); }catch(e){}
}
function removePromoCompareArea(area){
  if(hasPromoNationalAccess()){
    let excluded;
    try{ excluded = JSON.parse(localStorage.getItem(promoNationalExcludedAreasKey())||'[]'); }catch(e){ excluded = []; }
    if(excluded.indexOf(area)===-1) excluded.push(area);
    try{ localStorage.setItem(promoNationalExcludedAreasKey(), JSON.stringify(excluded)); }catch(e){}
    renderContent();
    return;
  }
  savePromoCompareAreas(getPromoCompareAreas().filter(a=>a!==area));
  renderContent();
}
function addPromoCompareArea(area){
  if(hasPromoNationalAccess()){
    let excluded;
    try{ excluded = JSON.parse(localStorage.getItem(promoNationalExcludedAreasKey())||'[]'); }catch(e){ excluded = []; }
    excluded = excluded.filter(a=>a!==area);
    try{ localStorage.setItem(promoNationalExcludedAreasKey(), JSON.stringify(excluded)); }catch(e){}
    closeModal();
    renderContent();
    return;
  }
  const current = getPromoCompareAreas();
  if(current.indexOf(area)===-1) savePromoCompareAreas([...current, area]);
  closeModal();
  renderContent();
}
function openPromoCompareAreaPicker(){
  const current = getPromoCompareAreas();
  const allAreas = allRealAreaLabels();
  const rows = allAreas.filter(a=>a!==session.areaLabel && current.indexOf(a)===-1)
    .map(a=>`<div class="preview-pick-row" onclick="addPromoCompareArea('${a.replace(/'/g,"\\'")}')"><span>${a}</span></div>`).join('');
  document.getElementById('modal-body').innerHTML = `
    <h3>הוספת מנהל איזור להשוואה</h3>
    <p style="font-size:13px;color:var(--text-secondary);margin:4px 0 12px;">הבחירה חלה על כל המוצרים ברשימה.</p>
    <div style="max-height:360px;overflow-y:auto;">${rows || '<div class="empty-state">כל מנהלי האיזור כבר נבחרו.</div>'}</div>
    <div class="modal-actions"><button class="btn-secondary" onclick="closeModal()">סגירה</button></div>
  `;
  document.getElementById('modal-overlay').classList.add('open');
}
function isAreaViewer(){ return session.role==='area' && !!session.areaLabel; }
/* עופר וארבל: role='area' עם areaName=null (תצוגה ארצית, לא אזור ספציפי).
   מבחינת "מכר מבצעים" הם לא אמורים לרדת לרמת סניף בודד, אלא לראות תמונה
   ארצית לפי אזורים - זה מה ש-buildPromoNationalReport נותן. */
function isNationalViewer(){ return session.role==='area' && !!session.areaLabel && !session.areaName; }
/* אנשי צוות ספציפיים (רכש/שיווק) שצריכים לראות בדיוק את אותה תצוגה ארצית
   של ארבל/עופר במודול "מכר מבצעים" - גם אם ה-role שלהם הוא 'marketing'
   ואין להם session.areaLabel כלל. רשימה סגורה של מיילים, לא כל מי
   שבמחלקת שיווק/רכש - כדי לא להעניק את זה בטעות למישהו שלא ביקשו עבורו. */
const PROMO_NATIONAL_ACCESS_EMAILS = [
  'yulia@nizat.co.il', 'tradeo@nizat.co.il', 'nofar@nizat.co.il',
  'edith@nizat.co.il', 'eliran@nizat.co.il'
];
function hasPromoNationalAccess(){
  return isNationalViewer() || (session.role==='marketing' && PROMO_NATIONAL_ACCESS_EMAILS.indexOf(currentUserEmail)!==-1);
}
/* בונה את שורות הנתונים למכר מבצעים לפי שאילתת חיפוש נתונה - ברירת מחדל
   (שאילתה ריקה) ממוינת לפי אלף-בית של כותרת המוצר. */
function buildPromoRows(query){
  const products = [...(appData.promoProducts||[])];
  const areaMode = isAreaViewer() || hasPromoNationalAccess();
  const q = (query||'').trim().toLowerCase();
  return products
    .filter(p => !q || (p.title||'').toLowerCase().includes(q))
    .map(p=>{
      const branches = p.branches || [];
      const med = median(branches.map(b=>b.sales||0)) || 0;
      const mine = computeMyPromoValue(p);
      let rank = null, total = null;
      if(mine){
        if(areaMode){
          const grouped = groupPromoProductByArea(p).sort((a,b)=>b.med-a.med);
          rank = grouped.findIndex(a=>a.area===session.areaLabel) + 1;
          total = grouped.length;
        } else {
          const matched = matchMyBranchInPromoProduct(p, session.branchInfo);
          const sorted = [...branches].sort((a,b)=>b.sales-a.sales);
          rank = matched ? sorted.indexOf(matched)+1 : null;
          total = branches.length;
        }
      }
      return {product: p, med, mine, rank, total};
    })
    .sort((a,b)=> (a.product.title||'').localeCompare(b.product.title||'', 'he'));
}
function renderPromoRowsHtml(rows, hadProducts){
  const areaMode = isAreaViewer() || hasPromoNationalAccess();
  if(!rows.length) return `<div class="card"><div class="empty-state">${hadProducts ? 'לא נמצאו מוצרים תואמים לחיפוש.' : 'עדיין אין נתוני מכר מבצעים.'}</div></div>`;
  return rows.map(r=>promoProductCard(r, areaMode)).join('');
}
/* עדכון קליל של תיבת החיפוש - מעדכן רק את תיבת ההצעות ואת רשימת השורות
   בפועל (DOM ממוקד), בלי לקרוא ל-renderContent המלא. זה מה שמונע מהשדה
   "להיהרס" ולאבד פוקוס באמצע הקלדה/מחיקה, וגם חוסך חישוב מיותר של כל
   118 המוצרים מחדש על כל הקשה. */
function updatePromoSearch(value){
  ui.promoSearchQuery = value;
  const q = value.trim().toLowerCase();
  const suggEl = document.getElementById('promo-suggestions');
  const rowsEl = document.getElementById('promo-rows');
  if(suggEl){
    if(!q){
      suggEl.style.display = 'none';
      suggEl.innerHTML = '';
    } else {
      const matches = [...(appData.promoProducts||[])]
        .filter(p=>(p.title||'').toLowerCase().includes(q))
        .sort((a,b)=>(a.title||'').localeCompare(b.title||'','he'))
        .slice(0,10);
      suggEl.style.display = matches.length ? 'block' : 'none';
      suggEl.innerHTML = matches.map(p=>`
        <div style="padding:9px 12px;cursor:pointer;font-size:13.5px;border-bottom:1px solid var(--gridline);" onclick="selectPromoSuggestion('${(p.title||'').replace(/'/g,"\\'")}')">${p.title}</div>
      `).join('');
    }
  }
  if(rowsEl){
    const rows = buildPromoRows(value);
    rowsEl.innerHTML = renderPromoRowsHtml(rows, (appData.promoProducts||[]).length>0);
  }
}
function selectPromoSuggestion(title){
  const input = document.getElementById('promo-search-input');
  if(input) input.value = title;
  updatePromoSearch(title);
  const suggEl = document.getElementById('promo-suggestions');
  if(suggEl){ suggEl.style.display='none'; suggEl.innerHTML=''; }
}
function clearPromoSearch(){
  const input = document.getElementById('promo-search-input');
  if(input) input.value = '';
  updatePromoSearch('');
}
function setPromoTab(tab){ ui.promoTab = tab; renderContent(); }
/* תקופת המכר של הנתונים המוצגים. הייבוא האוטומטי מהמייל שומר על כל מוצר
   שדה period (למשל "4.10-10.10.26", מתוך כותרת המייל). בהעלאה ידנית אין
   תקופה — מציגים במקום זה את תאריך ההעלאה (updatedAt). */
function promoSalesPeriodHtml(products){
  if(!products.length) return '';
  const withPeriod = products.find(p=>p.period);
  const periodHtml = withPeriod
    ? `<div style="display:inline-flex;align-items:center;gap:6px;margin-top:8px;font-size:13px;padding:4px 10px;border-radius:8px;background:var(--bg-accent,rgba(24,95,165,0.08));color:var(--blue-dark,#185FA5);">📅 תקופת המכר: <b>${withPeriod.period}</b></div>`
    : '';
  /* מתי הנתונים עלו לאפליקציה בפועל — שורה אחידה כמו בכל שאר המסכים. */
  return periodHtml + lastUpdatedHtmlForList(products);
}
function viewPromoSales(){
  const products = [...(appData.promoProducts||[])];
  const areaMode = isAreaViewer() || hasPromoNationalAccess();
  const compareList = areaMode ? getPromoCompareAreas() : getPromoCompareBranches();
  const initialRows = buildPromoRows(ui.promoSearchQuery||'');
  const tab = ui.promoTab || 'analysis';

  return `
    <div class="page-head">
      <h1>מכר מבצעים</h1>
      <p>ניתוח מימושי מבצעים מול חוברת המבצעים, ועיון חופשי לפי מוצר.</p>
      ${promoSalesPeriodHtml(products)}
    </div>
    <div class="admin-tabs" style="margin-bottom:16px;">
      <button class="admin-tab ${tab==='analysis'?'active':''}" onclick="setPromoTab('analysis')">דוח פעולה</button>
      <button class="admin-tab ${tab==='browse'?'active':''}" onclick="setPromoTab('browse')">עיון לפי מוצר</button>
    </div>
    ${tab==='analysis' ? viewPromoAnalysis() : viewPromoBrowse(products, areaMode, compareList, initialRows)}
  `;
}
function viewPromoBrowse(products, areaMode, compareList, initialRows){
  return `
    <div class="field" style="margin-bottom:14px;position:relative;">
      <div style="display:flex;gap:0;">
        <input type="text" id="promo-search-input" placeholder="חיפוש מוצר..." value="${ui.promoSearchQuery||''}"
          oninput="updatePromoSearch(this.value)">
        <button class="icon-btn" style="border-radius:0 8px 8px 0;" onclick="clearPromoSearch()" title="ניקוי חיפוש">✕</button>
      </div>
      <div id="promo-suggestions" style="display:none;position:absolute;top:100%;right:0;left:0;z-index:20;background:var(--surface-1);border:1px solid var(--gridline);border-radius:10px;margin-top:4px;max-height:280px;overflow-y:auto;box-shadow:0 4px 16px rgba(0,0,0,0.12);"></div>
    </div>
    <div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin-bottom:16px;">
      <span style="font-size:12.5px;color:var(--text-secondary);">השוואה ל${areaMode?'מנהלי איזור אחרים':'סניפים'}:</span>
      ${compareList.map(name=>`
        <span style="font-size:12px;padding:4px 8px 4px 6px;border-radius:8px;background:var(--bg-accent,rgba(24,95,165,0.08));color:var(--blue-dark,#185FA5);display:inline-flex;align-items:center;gap:4px;">
          ${areaMode ? name : name.replace('ניצת ','')}
          <button style="border:none;background:none;padding:0;cursor:pointer;color:inherit;font-size:13px;line-height:1;" onclick="${areaMode?'removePromoCompareArea':'removePromoCompareBranch'}('${name.replace(/'/g,"\\'")}')">✕</button>
        </span>
      `).join('')}
      <button class="icon-btn" style="width:auto;padding:4px 10px;font-size:12px;" onclick="${areaMode?'openPromoCompareAreaPicker':'openPromoComparePicker'}()">+ הוספת ${areaMode?'מנהל איזור':'סניף'}</button>
    </div>
    <div id="promo-rows">${renderPromoRowsHtml(initialRows, products.length>0)}</div>
  `;
}
function promoProductCard(r, areaMode){
  const p = r.product, mine = r.mine, med = r.med;
  const compareList = areaMode ? getPromoCompareAreas() : getPromoCompareBranches();
  const groupedByArea = areaMode ? groupPromoProductByArea(p) : null;
  const valueForEntity = (name) => {
    if(areaMode){
      const g = groupedByArea.find(a=>a.area===name);
      return g ? Math.round(g.med*10)/10 : 0;
    }
    const b = (p.branches||[]).find(x=>x.name===name);
    return b ? b.sales : 0;
  };
  const maxVal = Math.max(med, mine?mine.sales:0, ...compareList.map(valueForEntity), 1);
  const myPct = mine ? Math.min(100, (mine.sales/maxVal)*100) : 0;
  const barColor = !mine ? 'var(--muted)' : (mine.sales>=med*1.05 ? 'var(--good,#3B6D11)' : (mine.sales>=med*0.85 ? 'var(--blue,#185FA5)' : 'var(--critical,#A32D2D)'));
  const unitLabel = mine ? mine.unitLabel : 'מימושי מבצעים';
  const mineRowLabel = areaMode ? session.areaLabel : 'הסניף שלכם';
  return `
    <div class="card" style="margin-bottom:10px;">
      <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;margin-bottom:8px;">
        <div style="font-weight:500;font-size:15px;">${p.title}</div>
        ${r.rank ? `<span style="font-size:12px;padding:3px 10px;border-radius:8px;background:${barColor==='var(--good,#3B6D11)'?'var(--bg-success,#EAF3DE)':barColor==='var(--critical,#A32D2D)'?'var(--bg-danger,#FCEBEB)':'var(--gridline,#f0f0f0)'};color:${barColor};white-space:nowrap;flex:none;">מקום ${r.rank} מתוך ${r.total}</span>` : ''}
      </div>
      <div style="font-size:12px;color:var(--text-secondary);margin-bottom:8px;">חציון הרשת: ${med.toFixed(1)} מימושים</div>
      ${mine ? `
        <div style="display:flex;align-items:baseline;gap:8px;margin-bottom:4px;">
          <span style="font-size:22px;font-weight:500;">${mine.sales}</span>
          <span style="font-size:13px;color:var(--text-secondary);">${unitLabel}</span>
        </div>
        <div style="font-size:12px;color:var(--muted);margin-bottom:6px;">${mine.label}</div>
        <div style="position:relative;height:8px;background:var(--gridline,#eee);border-radius:4px;margin-bottom:12px;">
          <div style="position:absolute;right:0;top:0;height:100%;width:${myPct}%;background:${barColor};border-radius:4px;"></div>
        </div>
        ${areaMode ? (function(){
          const branchRows = myAreaBranchBreakdown(p);
          if(!branchRows.length) return '';
          const maxBranchVal = Math.max(...branchRows.map(x=>x.sales), 1);
          return `
          <div style="border-top:1px solid var(--gridline);padding-top:10px;margin-bottom:${compareList.length?'12px':'0'};">
            <div style="font-size:12px;color:var(--text-secondary);margin-bottom:6px;">פירוט לפי סניף באזור שלכם:</div>
            ${branchRows.map(b=>`
              <div style="display:flex;align-items:center;gap:10px;padding:3px 0;">
                <span style="font-size:12px;width:130px;flex:none;color:var(--text-primary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${b.name.replace('ניצת ','')}</span>
                <div style="flex:1;height:14px;background:var(--gridline,#eee);border-radius:4px;position:relative;">
                  <div style="height:100%;width:${Math.min(100,(b.sales/maxBranchVal)*100)}%;background:var(--muted);border-radius:4px;"></div>
                </div>
                <span style="font-size:12px;width:28px;text-align:left;color:var(--text-secondary);">${b.sales}</span>
              </div>
            `).join('')}
          </div>`;
        })() : ''}
      ` : `<div style="font-size:12px;color:var(--muted);margin-bottom:${compareList.length?'12px':'0'};">${hasPromoNationalAccess() && compareList.length ? 'השוואה בין מנהלי האזור:' : 'אין נתונים זמינים.'}</div>`}
      ${compareList.length ? `
        <div style="border-top:1px solid var(--gridline);padding-top:10px;">
          ${mine ? `
            <div style="display:flex;align-items:center;gap:10px;padding:4px 0;">
              <span style="font-size:12px;width:110px;flex:none;font-weight:500;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${mineRowLabel}</span>
              <div style="flex:1;height:18px;background:var(--gridline,#eee);border-radius:4px;position:relative;">
                <div style="height:100%;width:${myPct}%;background:var(--blue,#185FA5);border-radius:4px;"></div>
              </div>
              <span style="font-size:12px;width:32px;text-align:left;font-weight:500;">${mine.sales}</span>
            </div>
          ` : ''}
          ${compareList.map(name=>{
            const val = valueForEntity(name);
            const pct = Math.min(100, (val/maxVal)*100);
            return `
            <div style="display:flex;align-items:center;gap:10px;padding:4px 0;">
              <span style="font-size:12px;width:110px;flex:none;color:var(--text-secondary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${areaMode ? name : name.replace('ניצת ','')}</span>
              <div style="flex:1;height:18px;background:var(--gridline,#eee);border-radius:4px;position:relative;">
                <div style="height:100%;width:${pct}%;background:var(--muted);border-radius:4px;"></div>
              </div>
              <span style="font-size:12px;width:32px;text-align:left;color:var(--text-secondary);">${val}</span>
            </div>`;
          }).join('')}
        </div>
      ` : ''}
    </div>
  `;
}
function viewStandsBranch(){
  const myName = session.branchInfo ? session.branchInfo.name : null;
  const myEmail = session.branchInfo ? session.branchInfo.email : null;
  const items = [];
  appData.standCampaigns.forEach(camp=>{
    camp.branches.forEach((b,idx)=>{ if(b.matchedBranchName===myName) items.push({camp, b, idx, status:getStandBranchStatus(camp,b)}); });
  });
  const pending = items.filter(x=>!x.status.confirmed);
  const confirmed = items.filter(x=>x.status.confirmed);
  /* באנר חובה-לאישור: כל קמפיין שנותרו לו 3 ימים או פחות להורדה, ושהסניף הזה
     עדיין לא אישר קבלת התזכורת עבורו — ממשיך להופיע כל עוד לא נלחץ "אישרתי". */
  const now = Date.now();
  const urgentUnacked = items.filter(x=>{
    const t = parseHebDate(x.camp.takedownDate);
    if(isNaN(t)) return false;
    const daysLeft = (t-now)/86400000;
    return daysLeft<=3 && !hasAckedTakedown(x.camp.id, myEmail);
  });
  return `
    <div class="page-head">
      <h1>סטנדים לאישור</h1>
      <p>סטנדים שהוצבו בסניף שלכם וממתינים לאישור שהם תקינים ובמקום.</p>
    </div>
    ${urgentUnacked.map(x=>`
      <div class="card" style="background:rgba(208,59,59,0.06);border:1px solid rgba(208,59,59,0.3);margin-bottom:14px;">
        <div style="display:flex;align-items:flex-start;gap:10px;">
          <span style="font-size:22px;">⏰</span>
          <div style="flex:1;">
            <div style="font-weight:700;color:var(--critical);margin-bottom:4px;">תזכורת דחופה: יש להוריד את הסטנד "${x.camp.label}"</div>
            <div style="font-size:13.5px;color:var(--text-secondary);margin-bottom:10px;">יש להוריד עד <span dir="ltr">${x.camp.takedownDate}</span>. אנא אשרו שראיתם את התזכורת.</div>
            <button class="btn-confirm" onclick="ackStandTakedown('${x.camp.id}')">אישרתי, ראיתי את התזכורת</button>
          </div>
        </div>
      </div>
    `).join('')}
    <div class="card">
      ${pending.length ? pending.map(x=>standCardHtml(x.camp, x.b, x.idx, true)).join('') : '<div class="empty-state">אין סטנדים הממתינים לאישור כרגע. 🎉</div>'}
    </div>
    ${confirmed.length ? `
    <h3 style="font-size:14px;margin:22px 0 10px;color:var(--text-secondary);">אושרו</h3>
    <div class="card">${confirmed.map(x=>standCardHtml(x.camp, x.b, x.idx, false, x.status.confirmedAt)).join('')}</div>` : ''}
  `;
}
function viewStandsMarketing(){
  const list = [...appData.standCampaigns].sort((a,b)=>parseHebDate(a.takedownDate)-parseHebDate(b.takedownDate));
  return `
    <div class="page-head">
      <h1>סטנדים לאישור</h1>
      <p>${getText('stands_desc')}</p>
    </div>
    <div class="admin-toolbar">
      <div style="font-size:13px;color:var(--text-secondary);">${list.length} קמפיינים</div>
      <button class="btn-import" onclick="triggerStandsImport()">📥 העלאת קובץ סטנדים</button>
    </div>
    <input type="file" id="stands-file-input" accept=".xlsx,.xls" style="display:none;" onchange="handleStandsFile(event)">
    <div class="card">
      ${list.map(camp=>{
        const statuses = camp.branches.map(b=>getStandBranchStatus(camp,b));
        const confirmedCount = statuses.filter(s=>s.confirmed).length;
        const daysLeft = Math.ceil((parseHebDate(camp.takedownDate)-Date.now())/86400000);
        return `
        <div class="admin-row" style="align-items:flex-start;flex-direction:column;gap:8px;">
          <div style="display:flex;justify-content:space-between;width:100%;flex-wrap:wrap;gap:6px;">
            <div class="admin-row-main">
              <div class="t"><span class="stand-color-dot" style="background:${camp.colorHex};"></span> ${camp.label}${camp.demo ? ' <span class="badge ended">🧪 נתוני הדגמה</span>' : ''}</div>
              <div class="m">${camp.branches.length} סניפים · אושרו ${confirmedCount}/${camp.branches.length}${camp.installDate ? ` · עלייה ${camp.installDate}` : ''} · יש להוריד עד <span dir="ltr">${camp.takedownDate}</span>${daysLeft>=0 ? ` (עוד ${daysLeft} ימים)` : ' (התאריך עבר)'}</div>
              ${lastUpdatedHtml(camp)}
            </div>
            <button class="icon-btn" onclick="openEditStandModal('${camp.id}')" title="עריכה">✎</button>
          </div>
          <button class="comp-group-toggle" onclick="toggleStandTable('${camp.id}')">פירוט סניפים <span id="stand-arrow-${camp.id}">▾</span></button>
          <div class="comp-group-table" id="stand-table-${camp.id}">
            ${camp.branches.map(b=>({ b, status:getStandBranchStatus(camp,b) })).sort((a,b)=>Number(a.status.confirmed)-Number(b.status.confirmed)).map(x=>`
              <div class="comp-group-table-row">
                <span class="n">${x.b.matchedBranchName}</span>
                <span class="m">${x.status.confirmed ? '✅ '+x.status.confirmedAt : '⏳ ממתין'}</span>
              </div>
            `).join('')}
          </div>
        </div>
        `;
      }).join('') || '<div class="empty-state">עדיין לא הועלה קובץ סטנדים. לחצו על "העלאת קובץ סטנדים".</div>'}
    </div>
  `;
}

