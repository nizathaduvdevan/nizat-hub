/* ---------- Admin (ניהול תוכן — לפי מחלקה) ---------- */
/* טאבים ששייכים בלעדית למחלקת השיווק (תחרויות מכירה, טקסטי האתר ומדדי
   התקנה) — מחלקות אחרות לא רואות אותם כלל. שאר הטאבים משותפים, אבל התוכן
   בתוכם מסונן למחלקה של המשתמש. */
const MARKETING_ONLY_TABS = ['competitions', 'texts', 'pwa', 'stats'];
/* ---------- "ניהול תוכן" כ-App Grid, לפי מחלקה ----------
   כל אריח מצביע על adminTab קיים (נפתח עם כפתור חזרה לגריד) — חוץ מ"סטנדים"
   שהוא מסך top-level נפרד (view:'stands', לא טאב בתוך ניהול תוכן, ר'
   stands.js: viewStands()). מחלקה שאין לה הגדרה כאן (כרגע: תפעול, משאבי
   אנוש) ממשיכה לקבל בדיוק את סרגל הטאבים המקורי, ללא שינוי כלשהו. */
const DEPARTMENT_ADMIN_TILES = {
  marketing: [
    {tab:'competitions', icon:'🏆', title:'תחרויות', sub:'ניהול ומעקב מכירות'},
    {tab:'instructions', icon:'📋', title:'עדכונים ומשימות', sub:'פרסום לסניפים'},
    {view:'marketingGuidelinesUpload', icon:'📑', title:'הנחיות שיווק', sub:'העלאה מ-Word או PDF'},
    {tab:'events', icon:'🗓', title:'אירועים', sub:'יומן הרשת'},
    {tab:'materials', icon:'🎨', title:'חומרים לשיווק', sub:'דיגיטל ורשתות'},
    {view:'stands', icon:'🪧', title:'סטנדים', sub:'סטנדים לסניפים'},
    {tab:'broadcast', icon:'📣', title:'שידור הודעות Push', sub:'התראה לכל הסניפים'}
  ],
  purchasing: [
    {tab:'instructions', icon:'📋', title:'עדכונים', sub:'פרסום עדכונים לרשת'},
    {tab:'promoUpload', icon:'📊', title:'מכר מבצעים', sub:'מעקב מכירות מבצעים'},
    {view:'purchasingPromoUpload', icon:'📥', title:'העלאת חוברת מבצעים', sub:'אוטומטי מ-PDF'},
    {view:'newOnShelfUpload', icon:'🆕', title:'העלאת חדש על המדף', sub:'אוטומטי מ-Word'},
    {tab:'events', icon:'🗓', title:'יומן אירועים', sub:'אירועים רשתיים'}
  ]
};
/* "איזו מחלקה מנוהלת כרגע" בפועל — משותף בין viewAdmin() (איזה גריד להציג)
   ל-saveForm() (איך לתייג פריט חדש). לרוב אנשי הצוות זו המחלקה היחידה שלהם.
   למי שיש גישה למספר מחלקות מוגדרות (כרגע: גישה מלאה) — ui.adminDept (הפילס
   מעל הגריד) קובע, עם נפילה חזרה למחלקה המוגדרת הראשונה אם עדיין לא נבחר. */
function currentAdminDeptContext(){
  const myDepts = staffDepartments(currentUserEmail);
  const configured = Object.keys(DEPARTMENT_ADMIN_TILES).filter(d => myDepts.indexOf(d) !== -1);
  if(configured.length===1) return configured[0];
  if(configured.length>1) return configured.indexOf(ui.adminDept)!==-1 ? ui.adminDept : configured[0];
  return myDepts[0] || DEFAULT_DEPARTMENT;
}
function viewAdmin(){
  const myDepts = staffDepartments(currentUserEmail);
  const isMarketingDept = myDepts.indexOf('marketing') !== -1;
  const allTabs = [
    {id:'competitions', label:'תחרויות'},
    {id:'instructions', label:'הוראות'},
    {id:'events', label:'אירועים'},
    {id:'materials', label:'חומרים'},
    {id:'promoUpload', label:'מכר מבצעים'},
    {id:'feedback', label:'משוב מהסניפים'},
    {id:'stats', label:'סטטיסטיקות'},
    {id:'texts', label:'טקסטים באתר'},
    {id:'pwa', label:'התקנות PWA'},
    {id:'broadcast', label:'שידור עדכון (Push)'},
    {id:'permissions', label:'ניהול הרשאות'}
  ];
  const tabs = allTabs.filter(t => {
    if(t.id==='promoUpload') return canManageDepartment('purchasing');
    if(t.id==='permissions') return typeof isPermissionOwner==='function' && isPermissionOwner() && !previewMode;
    return isMarketingDept || MARKETING_ONLY_TABS.indexOf(t.id) === -1;
  });
  const deptLabel = myDepts.length===1 ? (DEPARTMENTS[myDepts[0]]||{}).label : null;
  /* איזה מחלקות (מתוך אלה שיש להן קונפיגורציית גריד) המשתמש הזה שייך אליהן.
     לרוב אנשי הצוות זו מחלקה אחת בלבד. למי שיש גישה מלאה (כמו אלירן) יש
     יותר מאחת — במקרה כזה מציגים בורר קטן (פילס) מעל הגריד, ו-ui.adminDept
     זוכר על איזו מחלקה מסתכלים כרגע. זה משפיע רק על איזה גריד מוצג — לא על
     סינון התוכן עצמו (adminList/canManageDepartment ממשיכים בדיוק כמו תמיד,
     ולכן גישה מלאה עדיין רואה את כל התוכן מכל המחלקות בתוך כל טאב). */
  const myConfiguredDepts = Object.keys(DEPARTMENT_ADMIN_TILES).filter(d => myDepts.indexOf(d) !== -1);
  const activeGridDept = currentAdminDeptContext();
  const gridTiles = activeGridDept ? DEPARTMENT_ADMIN_TILES[activeGridDept] : null;

  /* מסך נחיתה (גריד) — רק למחלקות עם קונפיגורציה למעלה, ורק כשאין טאב פעיל
     כרגע (ui.adminTab null). כפתור "חזרה" בתוך המסך המוצג מאפס את זה. */
  if(gridTiles && !ui.adminTab){
    return `
      <div class="page-head">
        <h1>${(DEPARTMENTS[activeGridDept]||{}).label ? `${(DEPARTMENTS[activeGridDept]||{}).label} - ניהול תוכן` : 'ניהול תוכן'}</h1>
      </div>
      ${myConfiguredDepts.length>1 ? `
        <div style="display:flex;gap:8px;margin:-6px 0 16px;">
          ${myConfiguredDepts.map(d=>`<button class="admin-tab ${activeGridDept===d?'active':''}" onclick="ui.adminDept='${d}';renderContent();">${(DEPARTMENTS[d]||{}).label||d}</button>`).join('')}
        </div>
      ` : ''}
      <div class="admin-tools-grid">
        ${gridTiles.map(t=>`
          <button type="button" class="admin-tool-card" onclick="${t.view ? `goTo('${t.view}')` : `setAdminTab('${t.tab}')`}">
            <span class="admin-tool-icon">${t.icon}</span>
            <span class="admin-tool-title">${t.title}</span>
            <span class="admin-tool-sub">${t.sub}</span>
          </button>
        `).join('')}
      </div>
      ${isMarketingDept ? `
        <div class="admin-secondary">
          <a href="javascript:void(0)" onclick="setAdminTab('pwa')">התקנות אפליקציה <span style="color:var(--muted);font-weight:400;">— מי התקין את HUB</span></a>
        </div>
      ` : ''}
      ${(typeof isPermissionOwner==='function' && isPermissionOwner() && !previewMode) ? `
        <div class="admin-secondary">
          <a href="javascript:void(0)" onclick="setAdminTab('permissions')">🔐 ניהול הרשאות <span style="color:var(--muted);font-weight:400;">— מי יכול לעשות מה באפליקציה</span></a>
        </div>
      ` : ''}
    `;
  }

  /* מסך מוצג (drill-in) — טאב ספציפי, עם כפתור חזרה לגריד רק אם יש גריד
     למחלקה הזו. מחלקה בלי גריד (תפעול/משאבי אנוש) ממשיכה לראות את סרגל
     הטאבים האופקי המקורי, בדיוק כמו קודם. כפתור החזרה קורא ל-history.back()
     (לא מאפס state ישירות) כדי שהוא יתנהג בדיוק כמו כפתור/מחוות "אחורה" של
     הטלפון — שניהם עוברים דרך אותו מנגנון popstate ב-navigation.js, אז אין
     צורך יותר בלחיצה על החץ בפינה כדי לחזור לתפריט. */
  if(!tabs.some(t=>t.id===ui.adminTab)) ui.adminTab = tabs[0] ? tabs[0].id : null;
  const activeLabel = (tabs.find(t=>t.id===ui.adminTab)||{}).label || '';
  return `
    <div class="page-head">
      ${gridTiles ? `
        <div style="display:flex;align-items:center;gap:10px;margin-bottom:2px;">
          <button class="icon-btn" onclick="history.back();" aria-label="חזרה לניהול תוכן">→</button>
          <h1 style="margin:0;">${activeLabel}</h1>
        </div>
      ` : `
        <h1>ניהול תוכן${deptLabel ? ` · ${deptLabel}` : ''}</h1>
        <p>${getText('admin_desc')}</p>
        <div class="admin-tabs">
          ${tabs.map(t=>`<button class="admin-tab ${ui.adminTab===t.id?'active':''}" onclick="setAdminTab('${t.id}')">${t.label}</button>`).join('')}
        </div>
      `}
    </div>
    ${ui.adminTab==='competitions' ? adminList('competitions') : ''}
    ${ui.adminTab==='instructions' ? adminList('instructions') : ''}
    ${ui.adminTab==='events' ? adminList('events') : ''}
    ${ui.adminTab==='materials' ? adminList('materials') : ''}
    ${ui.adminTab==='promoUpload' ? adminPromoUpload() : ''}
    ${ui.adminTab==='feedback' ? adminFeedback() : ''}
    ${ui.adminTab==='stats' ? adminStats() : ''}
    ${ui.adminTab==='texts' ? adminTexts() : ''}
    ${ui.adminTab==='pwa' ? adminPwaInstalls() : ''}
    ${ui.adminTab==='broadcast' ? adminBroadcast() : ''}
    ${ui.adminTab==='permissions' ? adminPermissions() : ''}
  `;
}
/* מיפוי ברירת מחדל בין קיצור העמודה באקסל לשם הסניף המלא - נבנה יחד עם
   אלירן ב-30.08.2026. תוספות עתידיות (קיצורים חדשים שנפתרים ידנית בעת
   העלאה) נשמרות בנפרד ב-Firestore (config/promoColumnMapping) ומתמזגות
   עם המיפוי הזה - כך שאין צורך לגעת בקוד שוב. */
/* מיפוי מאושר ידנית ע"י אלירן (30.09.2026) לכל 80 העמודות בקובץ המכר.
   הערכים הם שמות "תיאוריים" כפי שנכתבו בצ'אט; בזמן הייבוא כל שם מותאם
   לשם המדויק ברשימת הסניפים (BRANCH_DIRECTORY) - התאמה מדויקת, ואם אין,
   התאמה לפי מילים (למשל "שינקין תל אביב" <-> "ניצת תל אביב שנקין"),
   רק כשיש בדיוק מועמד אחד. המיפוי הזה גובר על כל מיפוי שמור אחר. */
const CONFIRMED_PROMO_COLUMN_MAPPING = {
  'ת"א': 'אבן גבירול',
  'י-ם': 'כנפי נשרים',
  'הרצל': 'הרצליה',
  'רעננ': 'רעננה אוסטרובסקי',
  'גוש': 'גוש עציון',
  'זכרון': 'זכרון יעקב',
  'חיפה': 'חיפה קומוי',
  'פ"ת': 'פתח תקווה סגולה',
  'ק. 8': 'קרית שמונה',
  'עפול': 'עפולה',
  'אשקל': 'אשקלון',
  'שמש': 'בית שמש',
  'שוק': 'שוק הכרמל תל אביב',
  'נתניה': 'נתניה קרית השרון',
  'פרדס': 'פרדס חנה',
  'ישי': 'רמת ישי',
  'טבר': 'טבריה',
  'בוג': 'בוגרשוב',
  'שרון': 'רמת השרון',
  'בנימינ': 'בנימינה',
  'חורב': 'חיפה חורב',
  'כרמי': 'כרמיאל',
  'באר7': 'מול 7 באר שבע',
  'אתא': 'קרית אתא',
  'יוקנ': 'יוקנעם',
  'רחוב': 'רחובות מוטי קינד',
  'ראשון': 'ראשון לציון תרמ"ב',
  'מודיע': 'ביו מרקט מודיעין',
  'אריאל': 'אריאל',
  'קסטי': 'קסטינה',
  'ברוד': 'ברודצקי תל אביב',
  'סבא': 'כפר סבא הירוקה',
  'רגבה': 'רגבה',
  'אשדוד': 'אשדוד',
  'פינה': 'ראש פינה',
  'חולון': 'חולון',
  'ביג7': 'ביג באר שבע',
  'מונד': 'תל מונד',
  'טופ': 'טופ דן תל אביב',
  'ביתר': 'בית"ר עלית',
  'ר.צפון': 'רעננה צפון',
  'יכין': 'פתח תקווה יכין',
  'אילת': 'אילת',
  'טבעון': 'קרית טבעון',
  'מוצק': 'קרית מוצקין',
  'ניות': 'ניות ירושלים',
  'מכבי': 'יהודה המכבי תל אביב',
  'דיזנ': 'דיזנגוף תל אביב',
  'סמילנ': 'נתניה סמילנסקי',
  'חדרה': 'חדרה',
  'כרכור': 'כרכור',
  'יהוד': 'יהוד',
  'אגריפס': 'אגריפס ירושלים',
  'גבעת': 'גבעתיים',
  'מבשרת': 'מבשרת ציון',
  'פיאנו': 'נתניה פיאנו',
  'תלפיות': 'תלפיות ירושלים',
  'הוד': 'הוד השרון',
  'גן': 'רמת גן',
  'ר.מערב': 'ראשון לציון מערב',
  'אפרת': 'אפרת',
  'פלור': 'פלורנטין תל אביב',
  'נהריה': 'נהריה',
  'יבנה': 'יבנה',
  'ר.הרצל': 'רחובות הרצל',
  'שינקין': 'שינקין תל אביב',
  'שרונה': 'שרונה תל אביב',
  'אונו': 'קרית אונו',
  'מ.מרכז': 'מודיעין מרכז',
  'אבן .י.': 'אבן יהודה',
  'שוהם': 'שוהם',
  'ביו כפ"ס': 'ביו מרקט כפר סבא',
  'עקיבא': 'אור עקיבא',
  'גת': 'כרמי גת',
  'ויתקין': 'כפר ויתקין',
  'חשמ': 'חשמונאים תל אביב',
  'קדי': 'קדימה',
  'כורזי': 'גבעתיים כורזין',
  'שוסט': 'שוסטר תל אביב',
  'עד ה': 'עד הלום'
};
const DEFAULT_PROMO_COLUMN_MAPPING = {
  'ת"א': 'ניצת תל אביב אבן גבירול',
  'י-ם': 'ניצת ירושלים כנפי נשרים',
  'הרצל': 'ניצת הרצליה',
  'רעננה': 'ניצת רעננה אוסטרובסקי',
  'גוש עציון': 'ניצת גוש עציון',
  'גוש': 'ניצת גוש עציון',
  'רעננ': 'ניצת רעננה אוסטרובסקי',
  'זכרון': 'ניצת זכרון יעקב',
  'חיפה': 'ניצת חיפה קומוי (נוה שאנן)',
  'פ"ת': 'ניצת פתח תקווה סגולה',
  'ק. 8': 'ניצת קריית שמונה',
  'עפול': 'ניצת עפולה',
  'אשקל': 'ניצת אשקלון',
  'שמש': 'ניצת בית שמש',
  'שוק': 'ניצת תל אביב שוק הכרמל',
  'נתניה': 'ניצת קרית השרון',
  'פרדס': 'ניצת פרדס חנה',
  'ישי': 'ניצת רמת ישי',
  'טבר': 'ניצת טבריה',
  'בוגרשוב': 'ניצת תל אביב בוגרשוב',
  'בוג': 'ניצת תל אביב בוגרשוב',
  'שרון': 'ניצת רמת השרון',
  'בנימינ': 'ניצת בינימינה',
  'חורב': 'ניצת חיפה חורב',
  'כרמי': 'ניצת כרמיאל',
  'באר7': 'ניצת ב"ש מול 7',
  'אתא': 'ניצת קרית אתא',
  'יוקנ': 'ניצת יקנעם',
  'רחוב': 'ניצת רחובות מוטי קינד',
  'ראשון': 'ניצת ראשל"צ תרמ"ב',
  'מודיע': 'ניצת ביו מרקט מודיעין',
  'אריאל': 'ניצת אריאל',
  'קסטי': 'ניצת קסטינה',
  'ברוד': 'ניצת תל אביב ברודצקי',
  'סבא': 'ניצת כפ"ס הירוקה (דימרי סנטר)',
  'רגבה': 'ניצת רגבה',
  'אשדוד': 'ניצת אשדוד',
  'פינה': 'ניצת ראש פינה',
  'חולון': 'ניצת חולון',
  'ביג7': 'ניצת באר שבע ביג',
  'מונד': 'ניצת תל מונד',
  'טופ': 'ניצת תל אביב טופ דן',
  'ביתר': 'ניצת בית"ר עלית',
  'ר.צפון': 'ניצת רענננה בטבע בע"מ',
  'יכין': 'ניצת פתח תקווה יכין',
  'אילת': 'ניצת אילת',
  'טבעון': 'ניצת קרית טבעון',
  'מוצק': 'ניצת קרית מוצקין',
  'ניות': 'ניצת ירושלים ניות',
  'מכבי': 'ניצת תל אביב יהודה המכבי',
  'דיזנ': 'ניצת תל אביב דיזנגוף',
  'סמילנ': 'ניצת נתניה סמילנסקי',
  'חדרה': 'ניצת חדרה',
  'כרכור': 'ניצת כרכור',
  'יהוד': 'ניצת יהוד',
  'אגריפס': 'ניצת ירושלים אגריפס',
  'גבעת': 'ניצת גבעתיים סירקין',
  'מבשרת': 'ניצת מבשרת ציון',
  'פיאנו': 'ניצת נתניה פיאנו עיר ימים',
  'תלפיות': 'ניצת ירושלים תלפיות',
  'הוד': 'ניצת הוד השרון',
  'גן': 'ניצת רמת גן',
  'ר.מערב': 'ניצת ראשל"צ מערב',
  'אפרת': 'ניצת אפרת',
  'פלור': 'ניצת תל אביב פלורנטין',
  'נהריה': 'ניצת נהריה',
  'יבנה': 'ניצת יבנה',
  'ר.הרצל': 'ניצת רחובות הרצל',
  'שינקין': 'ניצת תל אביב שנקין',
  'שרונה': 'ניצת תל אביב שרונה',
  'אונו': 'ניצת קרית אונו',
  'מ.מרכז': 'ניצת מודיעין מרכז העיר',
  'אבן .י.': 'ניצת אבן יהודה',
  'שוהם': 'ניצת שוהם',
  'ביו כפ"ס': 'ניצת ביו מרקט כפ"ס',
  'עקיבא': 'ניצת אור עקיבא',
  'גת': 'ניצת כרמי גת',
  'ויתקין': 'ניצת כפר ויתקין',
  'חשמ': 'ניצת תל אביב החשמונאים',
  'קדי': 'ניצת קדימה',
  'כורזי': 'ניצת גבעתיים כורזין',
  'שוסט': 'ניצת תל אביב מרכז שוסטר',
  'עד ה': 'ניצת עד הלום'
};
/* פורמט הייצוא החדש של קובץ המכר (גיליון "TmpMibzaStoresSal", נובמבר 2026)
   כותב בכותרות את מספר החנות + שם מלא ("01-ניצת תל-אביב", "65 הוד השרון")
   במקום הקיצורים הישנים. סדר החנויות זהה לסדר הקיצורים במיפוי המאושר, ולכן
   כל מספר חנות מצביע כאן על הקיצור המקביל - וממנו לסניף המאושר. כך הפורמט
   החדש מזוהה אוטומטית בלי טופס אישור של 80 עמודות. */
const PROMO_STORE_NUMBER_TO_ABBR = {
  '1': 'ת\"א',
  '2': 'י-ם',
  '3': 'הרצל',
  '4': 'רעננ',
  '5': 'גוש',
  '7': 'זכרון',
  '8': 'חיפה',
  '9': 'פ\"ת',
  '11': 'ק. 8',
  '12': 'עפול',
  '13': 'אשקל',
  '14': 'שמש',
  '15': 'שוק',
  '16': 'נתניה',
  '17': 'פרדס',
  '18': 'ישי',
  '19': 'טבר',
  '20': 'בוג',
  '22': 'שרון',
  '23': 'בנימינ',
  '24': 'חורב',
  '25': 'כרמי',
  '26': 'באר7',
  '27': 'אתא',
  '28': 'יוקנ',
  '32': 'רחוב',
  '33': 'ראשון',
  '34': 'מודיע',
  '35': 'אריאל',
  '36': 'קסטי',
  '37': 'ברוד',
  '38': 'סבא',
  '39': 'רגבה',
  '40': 'אשדוד',
  '41': 'פינה',
  '42': 'חולון',
  '43': 'ביג7',
  '44': 'מונד',
  '45': 'טופ',
  '46': 'ביתר',
  '47': 'ר.צפון',
  '48': 'יכין',
  '50': 'אילת',
  '51': 'טבעון',
  '52': 'מוצק',
  '53': 'ניות',
  '54': 'מכבי',
  '55': 'דיזנ',
  '56': 'סמילנ',
  '57': 'חדרה',
  '58': 'כרכור',
  '59': 'יהוד',
  '60': 'אגריפס',
  '61': 'גבעת',
  '62': 'מבשרת',
  '63': 'פיאנו',
  '64': 'תלפיות',
  '65': 'הוד',
  '66': 'גן',
  '67': 'ר.מערב',
  '68': 'אפרת',
  '69': 'פלור',
  '70': 'נהריה',
  '71': 'יבנה',
  '72': 'ר.הרצל',
  '73': 'שינקין',
  '74': 'שרונה',
  '75': 'אונו',
  '76': 'מ.מרכז',
  '77': 'אבן .י.',
  '78': 'שוהם',
  '79': 'ביו כפ\"ס',
  '80': 'עקיבא',
  '81': 'גת',
  '82': 'ויתקין',
  '83': 'חשמ',
  '84': 'קדי',
  '85': 'כורזי',
  '86': 'שוסט',
  '87': 'עד ה'

};
function promoStoreAbbrForHeader(col){
  const m = String(col==null?'':col).match(/^\s*(\d{1,3})(?=\s|-|–|$)/);
  return m ? (PROMO_STORE_NUMBER_TO_ABBR[String(parseInt(m[1],10))] || null) : null;
}
/* סניפים/עמודות שלא נכללים במכר מבצעים - מתעלמים מהם באופן גורף (לא
   מוצגים לאישור, לא נשמרים, והמכר שלהם מקוזז מה"סך הכול" של כל מוצר).
   הזיהוי לפי המספר שבתחילת כותרת העמודה, כך שגם אם הניסוח משתנה זה עדיין נתפס:
   21 ניצת עמק רפאים | 29 אור יהודה | 49 רמת גן לא פעיל ישן |
   501 קסם כרמיאל | 502 קסם חיפה | 503 קסם כפר ורדים | 96 מחסן ליקוט הזמנות */
const PROMO_EXCLUDED_STORE_NUMBERS = new Set(['21','29','49','501','502','503','96']);
function isPromoExcludedColumnHeader(h){
  const m = String(h==null?'':h).match(/^\s*(\d{1,4})(?=\s|-|–|$)/);
  return !!m && PROMO_EXCLUDED_STORE_NUMBERS.has(String(parseInt(m[1],10)));
}
/* עמודות סיכום (למשל "סך הכל"/"סה\"כ"/"נמכרו ביח'") הן לא סניף. */
function isPromoTotalsColumnHeader(h){
  const norm = String(h).replace(/["'׳״`]/g,'').replace(/[-–]/g,' ').replace(/\s+/g,' ').trim();
  if(norm==='סך הכל' || norm==='סך הכול' || norm==='סהכ' || norm.toLowerCase()==='total') return true;
  return /^(סך הכו?ל|סהכ|total|נמכרו|נמכר|יחידות|כמות)(\s|$)/i.test(norm);
}
/* מזהה את מבנה הגיליון לפי הכותרות ולא לפי מיקום קבוע - כי הפורמט השתנה:
   ישן:  קוד | תיאור | נמכרו ביח' | סניף | סניף | ...
   חדש:  קוד מבצע | תאור מבצע | תאור במה | שם ספק | סניף | ... | סך הכול
   (גם אם מוחקים ידנית את "תאור במה"/"שם ספק" - זה עדיין מזוהה)
   קודם הקוד הניח שהסניפים מתחילים בעמודה 3 ושהסה"כ בעמודה 2 - בפורמט החדש
   זה דילג על סניף 01 (תל אביב) ושמר את המכר שלו כ"סה"כ" של המוצר. */
/* עמודות תיאור שאינן סניף (בקובץ המקורי יש גם "תאור במה" ו"שם ספק"). */
const PROMO_NON_BRANCH_HEADER_RE = /קוד|תאור|תיאור|ספק|במה|ברקוד|מחלקה|קטגוריה|מותג|שם מוצר|שם מבצע/;
function detectPromoSheetLayout(headerRow, dataRows){
  const headers = headerRow || [];
  dataRows = dataRows || [];
  /* עמודה שרוב הערכים בה אינם מספרים היא עמודת טקסט ולא סניף. */
  const mostlyText = i => {
    let num=0, txt=0;
    for(let r=0;r<dataRows.length && num+txt<40;r++){
      const v = dataRows[r] ? dataRows[r][i] : null;
      if(v==null || String(v).trim()==='') continue;
      if(isNaN(Number(v))) txt++; else num++;
    }
    return txt>num;
  };
  const txt = i => String(headers[i]==null?'':headers[i]).trim();
  let codeCol = headers.findIndex((h,i)=>/קוד/.test(txt(i)));
  if(codeCol<0) codeCol = 0;
  let titleCol = headers.findIndex((h,i)=>i!==codeCol && /תאור|תיאור|שם מבצע|שם מוצר/.test(txt(i)));
  if(titleCol<0) titleCol = codeCol===0 ? 1 : 0;
  /* עמודת "שם ספק" - שורה בלי ספק (חנייה, הנחות מועדון, מבצעי ירקות פנימיים)
     אינה מבצע רלוונטי ולא נקלטת. -1 אם אין עמודה כזו בקובץ. */
  const supplierCol = headers.findIndex((h,i)=>/ספק/.test(txt(i)) && !/^\s*\d/.test(txt(i)));
  let totalCol = -1;
  const branchIdx = [];
  const excludedIdx = [];
  for(let i=0;i<headers.length;i++){
    if(i===codeCol || i===titleCol) continue;
    const t = txt(i);
    if(!t) continue;
    if(isPromoExcludedColumnHeader(t)){ excludedIdx.push(i); continue; }
    if(isPromoTotalsColumnHeader(t)){ if(totalCol<0) totalCol = i; continue; }
    /* כותרת שמתחילה במספר חנות היא תמיד סניף; אחרת מסננים עמודות תיאור. */
    if(!promoStoreAbbrForHeader(t) && !/^\s*\d/.test(t) && PROMO_NON_BRANCH_HEADER_RE.test(t)) continue;
    if(mostlyText(i)) continue;
    branchIdx.push(i);
  }
  return {codeCol, titleCol, totalCol, branchIdx, excludedIdx, supplierCol};
}
/* המיפוי המלא בפועל = ברירת המחדל + תוספות שנלמדו ונשמרו ב-Firestore. */
function fullPromoColumnMapping(){
  /* סדר עדיפויות: מיפוי ישן כברירת מחדל < מה שנשמר ב-Firestore < המיפוי
     המאושר ידנית (CONFIRMED) - כדי ששיוכים ישנים/שגויים ששמורים ב-Firestore
     לא יוכלו לדרוס את מה שאושר. */
  return Object.assign({}, DEFAULT_PROMO_COLUMN_MAPPING, appData.promoColumnMappingExtra||{}, CONFIRMED_PROMO_COLUMN_MAPPING);
}
/* מתאים שם (מהמיפוי) לשם המדויק שקיים ב-BRANCH_DIRECTORY.
   1) התאמה מדויקת. 2) התאמה אחרי נרמול (בלי "ניצת", גרשיים, מקפים,
   רווחים כפולים; ת"א/תא -> תל אביב; י-ם -> ירושלים; ב"ש -> באר שבע;
   ראשל"צ -> ראשון לציון; כפ"ס -> כפר סבא; תקוה -> תקווה; יקנעם -> יוקנעם;
   שנקין -> שינקין). 3) התאמה לפי מילים: כל המילים של אחד מהשמות מופיעות
   בשני. מחזיר שם רק אם יש מועמד אחד בלבד - אחרת null (ואז העמודה
   נשלחת לאישור ידני במקום לנחש). */
function normalizePromoBranchText(t){
  let x = ' ' + String(t||'') + ' ';
  x = x.replace(/(^|[\s(])ת["'׳״]?א(?=[\s\-–,)]|$)/g,'$1 תל אביב ')
       .replace(/י-ם/g,' ירושלים ')
       .replace(/ב["'׳״]ש/g,' באר שבע ')
       .replace(/ראשל["'׳״]?צ/g,' ראשון לציון ')
       .replace(/כפ["'׳״]?ס/g,' כפר סבא ')
       .replace(/(^|[\s(])פ["'׳״]?ת(?=[\s\-–,)]|$)/g,'$1 פתח תקווה ');
  x = x.replace(/["'׳״`().,]/g,' ').replace(/[-–]/g,' ');
  x = x.replace(/\bניצת\b/g,' ').replace(/(^|\s)ניצת(?=\s)/g,' ');
  x = x.replace(/תקוה/g,'תקווה').replace(/יקנעם/g,'יוקנעם').replace(/שנקין/g,'שינקין')
       .replace(/קריית/g,'קרית').replace(/רענננה/g,'רעננה').replace(/בינימינה/g,'בנימינה');
  return x.replace(/\s+/g,' ').trim();
}
function resolvePromoBranchNameStrict(name){
  if(!name) return null;
  const dir = BRANCH_DIRECTORY || [];
  if(dir.some(b=>b.name===name)) return name;
  const target = normalizePromoBranchText(name);
  const hits = dir.filter(b=>normalizePromoBranchText(b.name)===target);
  return hits.length===1 ? hits[0].name : null;
}
/* excluded: שמות סניפים שכבר נתפסו ע"י עמודה אחרת - לא יוצעו שוב. */
function resolvePromoBranchName(name, excluded){
  if(!name) return null;
  const strict = resolvePromoBranchNameStrict(name);
  if(strict) return strict;
  const dir = (BRANCH_DIRECTORY || []).filter(b=>!(excluded && excluded.has(b.name)));
  const target = normalizePromoBranchText(name);
  let hits;
  /* מילים בלי ה' הידיעה בתחילתן (החשמונאים = חשמונאים). */
  const words = t => t.split(' ').filter(Boolean).map(w=>(w.length>3 && w[0]==='ה') ? w.slice(1) : w);
  const tWords = words(target);
  hits = dir.filter(b=>{
    const bWords = words(normalizePromoBranchText(b.name));
    if(!bWords.length || !tWords.length) return false;
    /* רק בכיוון אחד: כל המילים של השם המאושר מופיעות בשם הסניף. לא להפך -
       אחרת שם כללי ברשימה ("תל אביב", "ירושלים") היה תופס כל סניף בעיר. */
    return tWords.every(w=>bWords.indexOf(w)>=0);
  });
  return hits.length===1 ? hits[0].name : null;
}
/* ממפה עמודות -> שמות סניפים בשני סבבים:
   סבב 1 (בטוח): בחירה ידנית עכשיו -> בחירה ידנית שנשמרה ב-Firestore
          (אלה שמות מדויקים מהרשימה) -> המיפוי המאושר / הישן, רק בהתאמה
          מדויקת או מנורמלת.
   סבב 2 (לפי מילים): רק לעמודות שנשארו, ורק מול סניפים שעוד לא נתפסו -
          כך "תל אביב" (שם הסניף של אבן גבירול ברשימה) לא "יבלע" את
          "שוק הכרמל תל אביב", "דיזנגוף תל אביב" וכו'. */
function mapPromoColumnsToBranches(cols, manual, extra, dirNames, out){
  const used = new Set();
  const pending = [];
  cols.forEach(col=>{
    const abbr = promoStoreAbbrForHeader(col);
    const cands = [manual[col], extra[col], CONFIRMED_PROMO_COLUMN_MAPPING[col], DEFAULT_PROMO_COLUMN_MAPPING[col],
                   abbr && CONFIRMED_PROMO_COLUMN_MAPPING[abbr], abbr && DEFAULT_PROMO_COLUMN_MAPPING[abbr]];
    for(let i=0;i<cands.length;i++){
      const r = resolvePromoBranchNameStrict(cands[i]);
      if(r && dirNames.has(r)){ out[col] = r; used.add(r); return; }
    }
    pending.push(col);
  });
  pending.forEach(col=>{
    const abbr = promoStoreAbbrForHeader(col);
    const cands = [CONFIRMED_PROMO_COLUMN_MAPPING[col], DEFAULT_PROMO_COLUMN_MAPPING[col],
                   abbr && CONFIRMED_PROMO_COLUMN_MAPPING[abbr], abbr && DEFAULT_PROMO_COLUMN_MAPPING[abbr]];
    for(let i=0;i<cands.length;i++){
      const r = resolvePromoBranchName(cands[i], used);
      if(r && dirNames.has(r) && !used.has(r)){ out[col] = r; used.add(r); return; }
    }
  });
  return out;
}
let pendingPromoImportRows = null; /* שורות הגיליון הגולמיות, ממתינות לפתרון קיצורים לא-מוכרים */
function adminPromoUpload(){
  const count = (appData.promoProducts||[]).length;
  const bookletCount = Object.keys(appData.promoBooklet||{}).length;
  return `
    <div class="card" style="margin-bottom:14px;">
      <p style="font-size:12.5px;color:var(--text-secondary);margin:0 0 16px;">
        ייבוא נתוני מכר מבצעים לפי סניף, ישירות מקובץ האקסל המקורי. בכל פעם
        שמעלים קובץ חדש, הנתונים הישנים נמחקים ומוחלפים בחדשים. עמודות מזוהות
        אוטומטית — גם קיצורים ידועים וגם כותרות שהן כבר שם הסניף המלא (למשל
        "01-ניצת תל-אביב") מותאמות ישירות מול רשימת הסניפים. רק כותרת שבאמת
        לא ניתן לזהות (למשל קיצור חדש שלא נתקלנו בו) תוצג לבחירה ידנית חד-פעמית.
      </p>
      <div style="font-size:13px;color:var(--text-secondary);margin-bottom:14px;">
        כרגע במערכת: <b>${count}</b> מוצרים.
      </div>
      <input type="file" id="promo-excel-input" accept=".xlsx,.xls" style="display:none;" onchange="handlePromoExcelUpload(event)">
      <button class="btn-import" onclick="window._promoReviewAllColumns=false;document.getElementById('promo-excel-input').value='';document.getElementById('promo-excel-input').click()">📥 העלאת קובץ אקסל (מכר מבצעים)</button>
      <button class="icon-btn" style="width:auto;padding:8px 14px;font-size:12.5px;margin-inline-start:8px;" onclick="window._promoReviewAllColumns=true;document.getElementById('promo-excel-input').value='';document.getElementById('promo-excel-input').click()">🔎 העלאה ובדיקת כל העמודות</button>
      <button class="icon-btn" style="width:auto;padding:8px 14px;font-size:12.5px;margin-inline-start:8px;color:var(--critical,#d03b3b);" onclick="resetPromoProducts()">🗑️ איפוס נתוני מכר (מחיקת הכל)</button>
      <div id="promo-upload-status" style="margin-top:12px;font-size:13px;"></div>
      <div id="promo-unresolved-area"></div>
    </div>
    <div class="card">
      <p style="font-size:12.5px;color:var(--text-secondary);margin:0 0 10px;">
        חוברת המבצעים נכנסת למערכת אוטומטית כשמחלקת הרכש מפרסמת את קבצי ה-PDF
        במסך "חוברת מבצעים" שלה — אין צורך להעלות כאן שום קובץ. כל חוברת נשמרת
        גם בארכיון לפי חודש, ו"דוח פעולה" בוחר לבד את החוברת שמתאימה לקובץ המכר
        שהועלה למעלה.
      </p>
      <div style="font-size:13px;color:var(--text-secondary);">
        החוברת הפעילה של רכש כרגע: <b>${bookletCount}</b> קודי מבצע.
      </div>
    </div>
  `;
}
/* איפוס ידני - מוחק את כל הקולקציה בלי לחכות להעלאת קובץ חדש. שימושי
   כשקובץ שגוי כבר יובא (למשל בעקבות באג פענוח) ורוצים "לוח נקי" לפני
   שמנסים שוב, בלי לחכות לקובץ הבא. דורש אישור מפורש כי זו מחיקה בלתי הפיכה. */
function resetPromoProducts(){
  if(!confirm('למחוק את כל נתוני מכר המבצעים הקיימים? הפעולה בלתי הפיכה - תצטרכו להעלות קובץ אקסל מחדש.')) return;
  const statusEl = document.getElementById('promo-upload-status');
  if(statusEl) statusEl.textContent = 'מוחק נתוני מכר מבצעים...';
  db.collection('promoProducts').get().then(function(snap){
    const delBatches = [];
    let batch = db.batch(); let n=0;
    snap.forEach(function(doc){
      batch.delete(doc.ref); n++;
      if(n===450){ delBatches.push(batch); batch = db.batch(); n=0; }
    });
    if(n>0) delBatches.push(batch);
    return Promise.all(delBatches.map(b=>b.commit()));
  }).then(function(){
    if(statusEl) statusEl.textContent = 'כל נתוני מכר המבצעים נמחקו.';
  }).catch(function(err){
    if(statusEl) statusEl.textContent = 'שגיאה במחיקה: ' + err.message;
  });
}
function resetPromoBooklet(){
  if(!confirm('למחוק את כל נתוני חוברת המבצעים הקיימים? הפעולה בלתי הפיכה - תצטרכו להעלות קובץ JSON מחדש.')) return;
  const statusEl = document.getElementById('promo-booklet-status');
  if(statusEl) statusEl.textContent = 'מוחק את חוברת המבצעים...';
  db.collection('promoBooklet').get().then(function(snap){
    const delBatches = [];
    let batch = db.batch(); let n=0;
    snap.forEach(function(doc){
      batch.delete(doc.ref); n++;
      if(n===450){ delBatches.push(batch); batch = db.batch(); n=0; }
    });
    if(n>0) delBatches.push(batch);
    return Promise.all(delBatches.map(b=>b.commit()));
  }).then(function(){
    if(statusEl) statusEl.textContent = 'חוברת המבצעים נמחקה.';
  }).catch(function(err){
    if(statusEl) statusEl.textContent = 'שגיאה במחיקה: ' + err.message;
  });
}
/* ייבוא חוברת המבצעים - קובץ JSON קטן {codes:{...}} שמופק מהחוברת (ראו
   שיחה נפרדת על פענוח PDF). מחליף לגמרי את הקולקציה promoBooklet. */
function handlePromoBookletUpload(evt){
  const file = evt.target.files[0];
  if(!file) return;
  const statusEl = document.getElementById('promo-booklet-status');
  if(statusEl) statusEl.textContent = 'קורא את קובץ ה-JSON...';
  const reader = new FileReader();
  reader.onload = function(e){
    let parsed;
    try{
      parsed = JSON.parse(e.target.result);
      if(!parsed || typeof parsed!=='object' || !parsed.codes) throw new Error('מבנה קובץ לא תקין - חסר שדה codes');
    }catch(err){
      if(statusEl) statusEl.textContent = 'שגיאה בקריאת הקובץ: ' + err.message;
      return;
    }
    const codes = parsed.codes;
    if(statusEl) statusEl.textContent = `נמחקים ${Object.keys(appData.promoBooklet||{}).length} רשומות ישנות...`;
    db.collection('promoBooklet').get().then(function(snap){
      const delBatches = [];
      let batch = db.batch(); let n=0;
      snap.forEach(function(doc){
        batch.delete(doc.ref); n++;
        if(n===450){ delBatches.push(batch); batch = db.batch(); n=0; }
      });
      if(n>0) delBatches.push(batch);
      return Promise.all(delBatches.map(b=>b.commit()));
    }).then(function(){
      const codeKeys = Object.keys(codes);
      if(statusEl) statusEl.textContent = `כותב ${codeKeys.length} קודי מבצע חדשים...`;
      const writeBatches = [];
      let batch = db.batch(); let n=0;
      codeKeys.forEach(function(code){
        const m = codes[code];
        const ref = db.collection('promoBooklet').doc(code);
        batch.set(ref, {
          template: m.template||null, price: m.price!=null?Number(m.price):null,
          note: m.note||'', section: m.section||null, restricted: m.restricted||null,
          mergedInto: m.mergedInto||null, needsParticipantList: !!m.needsParticipantList,
          updatedAt: firebase.firestore.FieldValue.serverTimestamp()
        });
        n++;
        if(n===450){ writeBatches.push(batch); batch = db.batch(); n=0; }
      });
      if(n>0) writeBatches.push(batch);
      return Promise.all(writeBatches.map(b=>b.commit()));
    }).then(function(){
      if(statusEl) statusEl.textContent = `הועלו ${Object.keys(codes).length} קודי מבצע בהצלחה.`;
    }).catch(function(err){
      if(statusEl) statusEl.textContent = 'שגיאה בשמירה: ' + err.message;
    });
  };
  reader.readAsText(file);
  evt.target.value = '';
}
function handlePromoExcelUpload(evt){
  const file = evt.target.files[0];
  if(!file) return;
  const statusEl = document.getElementById('promo-upload-status');
  if(statusEl) statusEl.textContent = 'טוען ספריית אקסל...';
  loadXlsxLib().then(function(){
  if(statusEl) statusEl.textContent = 'קורא את קובץ האקסל...';
  const reader = new FileReader();
  reader.onload = function(e){
    let rows;
    try{
      const data = new Uint8Array(e.target.result);
      const wb = XLSX.read(data, {type:'array', cellStyles:true});
      const sheet = wb.Sheets[wb.SheetNames[0]];
      rows = XLSX.utils.sheet_to_json(sheet, {header:1, raw:true, defval:null});
      if(!rows.length) throw new Error('הקובץ ריק');
    }catch(err){
      if(statusEl) statusEl.textContent = 'שגיאה בקריאת הקובץ: ' + err.message;
      return;
    }
    pendingPromoImportRows = rows;
    const headers = rows[0] || [];
    /* עמודות סיכום (למשל "סך הכל"/"סה\"כ") הן לא סניף בשום צורה - יש להוציא
       אותן החוצה כאן, לפני כל ניסיון זיהוי, כדי שלא יגיעו בכלל לרשימת
       "קיצורים לא מוכרים". השוואה סלחנית לגרשיים/מרכאות כדי לתפוס גם
       'סך הכל' וגם 'סה"כ' וגם "סך-הכל". */
    /* גם עמודות כמו "נמכרו ביח'" (סה"כ יחידות שנמכרו בכל הרשת) הן סיכום ולא
       סניף - נתפסות לפי המילה הראשונה בכותרת: סך הכל / סהכ / total /
       נמכרו / יחידות / כמות. סך היחידות לכל מוצר נלקח ממילא מעמודה 3
       (total) ואפשר לחשב אותו גם מסכום הסניפים. */
    const layout = detectPromoSheetLayout(headers, rows.slice(1));
    if(!layout.branchIdx.length){
      if(statusEl) statusEl.textContent = 'לא נמצאו עמודות סניפים בשורת הכותרת של הקובץ.';
      return;
    }
    const branchCols = [...new Set(layout.branchIdx.map(i=>String(headers[i])))];
    const savedMapping = fullPromoColumnMapping();
    /* כל עמודה חייבת להיות ממופה לשם סניף שקיים *כרגע* ב-BRANCH_DIRECTORY,
       אחרת המכר נשמר תחת שם שאף סניף לא מזהה ("אין נתונים זמינים" אצל
       הסניף, ודוח הפעולה יוצא ריק). זה בדיוק מה שקרה כשהמיפוי השמור הצביע
       על שמות ישנים (למשל 'ניצת ביו מרקט כפ"ס') בזמן שהסניף רשום היום בשם
       אחר ('כפר סבא ביו מרקט'). לכן:
       שלב 1 - מיפוי שמור שהיעד שלו קיים ברשימת הסניפים הנוכחית: עובר ישר.
       שלב 2 - כל השאר (קיצור חדש, או מיפוי שמור שהיעד שלו כבר לא קיים):
               ננחש התאמה (findBranchDirectoryEntry), אבל לא נשמור לבד -
               מציגים לאישור עם הניחוש מסומן מראש, כך שטעות בניחוש לא
               תשבץ מכר של סניף אחד אצל סניף אחר. אחרי אישור אחד הכול נשמר
               ב-Firestore ובחודשים הבאים שלב 1 מכסה הכול. */
    if(statusEl) statusEl.textContent = 'מתאים עמודות מול רשימת הסניפים...';
    const reviewAll = !!window._promoReviewAllColumns;
    window._promoReviewAllColumns = false;
    /* טוענים את המיפוי השמור מ-Firestore בכל העלאה. קודם הוא נשמר אבל אף
       פעם לא נקרא חזרה אחרי רענון של הדף - ולכן המערכת "שכחה" ושאלה שוב
       ושוב על אותם סניפים. */
    loadBranchDirectory().then(function(){
      return db.collection('config').doc('promoColumnMapping').get().then(function(doc){
        const saved = (doc.exists && doc.data() && doc.data().mapping) || {};
        appData.promoColumnMappingExtra = Object.assign({}, saved, appData.promoColumnMappingExtra||{});
      }).catch(function(err){ console.warn('promoColumnMapping load failed:', err); });
    }).then(function(){
      const savedMapping = fullPromoColumnMapping();
      const dirNames = new Set(BRANCH_DIRECTORY.map(b=>b.name));
      const mapping = {};
      const needsReview = [];
      const guesses = {};
      /* שלב 1: מיפוי שמור שהיעד שלו קיים ברשימת הסניפים. */
      /* לכל עמודה מנסים לפי הסדר: (1) המיפוי המאושר בקוד, (2) מה שנבחר
         ידנית ונשמר ב-Firestore, (3) המיפוי הישן. הראשון שמתאים לשם סניף
         קיים - נבחר. כך בחירה ידנית שנשמרה פעם אחת תמיד נזכרת, גם כשהשם
         המאושר בקוד כתוב אחרת מהשם ברשימת הסניפים (למשל "אבן גבירול"
         מול "תל אביב"). */
      const extra = appData.promoColumnMappingExtra || {};
      mapPromoColumnsToBranches(branchCols, {}, extra, dirNames, mapping);
      /* כל עמודה באקסל היא סניף אחר. אם שתי עמודות או יותר מצביעות על אותו
         סניף, המכר שלהן היה מתחבר יחד (כך נוצרו 606 יח' במקום 78 בסניף
         אחד) - לכן כל העמודות שחולקות יעד נשלחות לבדיקה, והשמירה לא תאושר
         עד שכל עמודה מצביעה על סניף משלה. */
      const byTarget = {};
      Object.keys(mapping).forEach(col=>{ (byTarget[mapping[col]] = byTarget[mapping[col]]||[]).push(col); });
      Object.keys(byTarget).forEach(t=>{
        if(byTarget[t].length>1) byTarget[t].forEach(col=>{ delete mapping[col]; });
      });
      const usedTargets = new Set(Object.values(mapping));
      branchCols.forEach(col=>{
        if(mapping[col] && !reviewAll) return;
        if(mapping[col] && reviewAll){ guesses[col] = mapping[col]; needsReview.push(col); return; }
        const saved = savedMapping[col];
        let entry = null;
        if(saved) entry = findBranchDirectoryEntry(saved);
        if(!entry) entry = findBranchDirectoryEntry(col);
        /* מסמנים הצעה מראש רק אם אף עמודה אחרת לא תופסת כבר את הסניף הזה. */
        if(entry && !usedTargets.has(entry.name)){
          guesses[col] = entry.name;
          usedTargets.add(entry.name);
        } else {
          guesses[col] = '';
        }
        needsReview.push(col);
      });
      if(reviewAll){
        Object.keys(mapping).forEach(col=>{ if(needsReview.indexOf(col)<0){ guesses[col]=mapping[col]; needsReview.push(col); } });
      }
      if(!needsReview.length){
        if(statusEl) statusEl.textContent = `כל ${branchCols.length} העמודות זוהו אוטומטית.`;
        finalizePromoImport(mapping);
        return;
      }
      const guessed = needsReview.filter(c=>guesses[c]).length;
      if(statusEl) statusEl.textContent = reviewAll
        ? `בדיקת מיפוי מלאה: ${needsReview.length} עמודות. בדקו שכל קיצור מצביע על הסניף הנכון ולחצו שמירה.`
        : `${branchCols.length-needsReview.length} מתוך ${branchCols.length} עמודות זוהו אוטומטית. `
          + `נותרו ${needsReview.length} לאישור למטה (${guessed} עם הצעה מסומנת מראש) — בדיקה חד-פעמית.`;
      window._promoFileBranchCols = branchCols.slice();
      renderPromoUnresolvedForm(needsReview, guesses);
    });
  };
  reader.readAsArrayBuffer(file);
  }).catch(function(err){
    if(statusEl) statusEl.textContent = err.message;
  });
  evt.target.value = '';
}
/* מציגה טופס קטן לפתרון קיצורי עמודות שאינם מוכרים - בחירת סניף מרשימה
   מלאה, פעם אחת לכל קיצור. הבחירה נשמרת ב-Firestore לתמיד. */
function renderPromoUnresolvedForm(unresolvedCols, guesses){
  guesses = guesses || {};
  const areaEl = document.getElementById('promo-unresolved-area');
  if(!areaEl) return;
  areaEl.innerHTML = '<div style="margin-top:10px;font-size:13px;color:var(--text-secondary);">טוען רשימת סניפים...</div>';
  loadBranchDirectory().then(function(){
    const sortedBranches = [...BRANCH_DIRECTORY].sort((a,b)=>a.name.localeCompare(b.name,'he'));
    areaEl.innerHTML = `
      <div style="border-top:1px solid var(--gridline);margin-top:14px;padding-top:14px;">
        <div style="font-weight:500;font-size:14px;margin-bottom:4px;">עמודות לאישור — איזה סניף זה?</div>
        <div style="font-size:12.5px;color:var(--text-secondary);margin-bottom:10px;">כשיש הצעה היא כבר מסומנת. בדקו ותקנו רק מה שלא נכון, ולחצו "שמירה והמשך ייבוא". הבחירה נשמרת, ובחודשים הבאים זה לא יופיע שוב.</div>
        ${unresolvedCols.map((col,idx)=>`
          <div class="field" style="margin-bottom:10px;">
            <label>"${col}"${guesses[col]?'':' <span style="color:var(--critical,#d03b3b);font-weight:400;">— לא נמצאה הצעה</span>'}</label>
            <select id="promo-resolve-${idx}">
              <option value="">— בחרו סניף —</option>
              ${sortedBranches.map(b=>`<option value="${b.name.replace(/"/g,'&quot;')}" ${guesses[col]===b.name?'selected':''}>${b.name}</option>`).join('')}
            </select>
          </div>
        `).join('')}
        <button class="btn-confirm" onclick='savePromoUnresolvedAndImport(${JSON.stringify(unresolvedCols)})'>שמירה והמשך ייבוא</button>
      </div>
    `;
  });
}
function savePromoUnresolvedAndImport(unresolvedCols){
  const statusEl = document.getElementById('promo-upload-status');
  const newEntries = {};
  for(let i=0;i<unresolvedCols.length;i++){
    const val = (document.getElementById('promo-resolve-'+i)||{}).value;
    if(!val){ toast('יש לבחור סניף לכל הקיצורים לפני שממשיכים'); return; }
    newEntries[unresolvedCols[i]] = val;
  }
  /* בדיקת כפילויות על כל עמודות הקובץ: הבחירות שכאן + מה שכבר זוהה אוטומטית. */
  const dirNamesChk = new Set(BRANCH_DIRECTORY.map(b=>b.name));
  const extraChk = appData.promoColumnMappingExtra || {};
  const fileCols = window._promoFileBranchCols || unresolvedCols;
  const seenT = {};
  /* בדיקת כפילויות רק על מה שהמשתמש בחר ידנית במסך + מה שכבר ממופה בבטחה. */
  const chk = mapPromoColumnsToBranches(fileCols.filter(c=>unresolvedCols.indexOf(c)<0), {}, extraChk, dirNamesChk, {});
  Object.keys(newEntries).forEach(c=>{ chk[c] = newEntries[c]; });
  fileCols.forEach(col=>{
    const t = chk[col];
    if(t) (seenT[t] = seenT[t]||[]).push(col);
  });
  const dups = Object.keys(seenT).filter(t=>seenT[t].length>1);
  if(dups.length){
    const msg = dups.map(t=>`"${t}" נבחר עבור: ${seenT[t].map(c=>'"'+c+'"').join(', ')}`).join(' | ');
    if(statusEl) statusEl.textContent = 'אותו סניף נבחר ליותר מעמודה אחת — כל עמודה באקסל היא סניף אחר. ' + msg;
    toast('יש סניף שנבחר פעמיים — ראו פירוט מעל הרשימה');
    return;
  }
  const merged = Object.assign({}, appData.promoColumnMappingExtra||{}, newEntries);
  if(statusEl) statusEl.textContent = 'שומר מיפוי חדש...';
  db.collection('config').doc('promoColumnMapping').set({ mapping: merged }, {merge:true}).then(function(){
    appData.promoColumnMappingExtra = merged;
    document.getElementById('promo-unresolved-area').innerHTML = '';
    /* מיפוי סופי: רק יעדים שקיימים ברשימת הסניפים הנוכחית. */
    const dirNames = new Set(BRANCH_DIRECTORY.map(b=>b.name));
    const valid = mapPromoColumnsToBranches(window._promoFileBranchCols || Object.keys(newEntries), newEntries, merged, dirNames, {});
    finalizePromoImport(valid);
  }).catch(function(err){
    if(statusEl) statusEl.textContent = 'שגיאה בשמירת המיפוי: ' + err.message;
  });
}
/* בונה את רשימת המוצרים מהשורות הגולמיות + המיפוי הסופי, ומחליף את כל
   התוכן הקיים ב-Firestore (מוחק ישן, כותב חדש) - אצווה, בדיוק כמו קודם. */
function finalizePromoImport(mapping){
  const statusEl = document.getElementById('promo-upload-status');
  const rows = pendingPromoImportRows;
  if(!rows){ if(statusEl) statusEl.textContent = 'שגיאה: אין קובץ טעון.'; return; }
  /* הגנה אחרונה: אם שתי עמודות מצביעות על אותו סניף - לא מייבאים בכלל. */
  const targetCount = {};
  const layout = detectPromoSheetLayout(rows[0]||[], rows.slice(1));
  layout.branchIdx.map(i=>rows[0][i]).forEach(h=>{
    if(h==null) return;
    const t = mapping[String(h)];
    if(t) targetCount[t] = (targetCount[t]||0) + 1;
  });
  const dupTargets = Object.keys(targetCount).filter(t=>targetCount[t]>1);
  if(dupTargets.length){
    if(statusEl) statusEl.textContent = 'הייבוא נעצר: יותר מעמודה אחת ממופה לאותו סניף (' + dupTargets.join(', ') + '). העלו שוב את הקובץ עם "העלאה ובדיקת כל העמודות".';
    return;
  }
  const products = [];
  let skippedNoSupplier = 0;
  for(let r=1;r<rows.length;r++){
    const row = rows[r];
    if(!row || row[layout.codeCol]==null || String(row[layout.codeCol]).trim()==='') continue;
    /* מבצע בלי "שם ספק" - לא רלוונטי, מחריגים באופן גורף. */
    if(layout.supplierCol>=0 && (row[layout.supplierCol]==null || String(row[layout.supplierCol]).trim()==='')){ skippedNoSupplier++; continue; }
    const code = row[layout.codeCol], title = row[layout.titleCol];
    const seen = {};
    for(const c of layout.branchIdx){
      const colHeader = rows[0][c];
      if(colHeader==null) continue;
      const branchName = mapping[String(colHeader)];
      const val = row[c];
      /* ערך אחד לכל סניף, בדיוק כמו בתא באקסל - בלי חיבור של כמה עמודות.
         (כפילויות נחסמות כבר לפני כן, ראו הבדיקה בתחילת הפונקציה.) */
      if(branchName && val!=null && val!=='' && !isNaN(Number(val))){ seen[branchName] = Number(val); }
    }
    const branches = Object.keys(seen).map(name=>({name, sales: seen[name]}));
    const totalRaw = layout.totalCol>=0 ? row[layout.totalCol] : null;
    /* ה"סך הכול" בקובץ כולל גם את הסניפים המוחרגים - מקזזים אותם. */
    const excludedSum = (layout.excludedIdx||[]).reduce((sum,c)=>{
      const v = row[c];
      return sum + ((v!=null && v!=='' && !isNaN(Number(v))) ? Number(v) : 0);
    },0);
    const total = (totalRaw!=null && totalRaw!=='' && !isNaN(Number(totalRaw)))
      ? Number(totalRaw) - excludedSum : branches.reduce((sum,b)=>sum+b.sales,0);
    products.push({code, title, total, branches});
  }
  if(statusEl) statusEl.textContent = `נמחקים ${(appData.promoProducts||[]).length} מוצרים ישנים...`;
  db.collection('promoProducts').get().then(function(snap){
    const delBatches = [];
    let batch = db.batch(); let n=0;
    snap.forEach(function(doc){
      batch.delete(doc.ref); n++;
      if(n===450){ delBatches.push(batch); batch = db.batch(); n=0; }
    });
    if(n>0) delBatches.push(batch);
    return Promise.all(delBatches.map(b=>b.commit()));
  }).then(function(){
    if(statusEl) statusEl.textContent = `כותב ${products.length} מוצרים חדשים...`;
    const writeBatches = [];
    let batch = db.batch(); let n=0;
    products.forEach(function(p){
      const ref = db.collection('promoProducts').doc();
      batch.set(ref, { code:p.code||null, title:p.title||'', total:p.total||0, branches:p.branches||[], department:'purchasing', updatedAt: firebase.firestore.FieldValue.serverTimestamp() });
      n++;
      if(n===450){ writeBatches.push(batch); batch = db.batch(); n=0; }
    });
    if(n>0) writeBatches.push(batch);
    return Promise.all(writeBatches.map(b=>b.commit()));
  }).then(function(){
    if(statusEl) statusEl.textContent = `הועלו בהצלחה ${products.length} מוצרים.`
      + (skippedNoSupplier ? ` (${skippedNoSupplier} מבצעים בלי שם ספק הוחרגו)` : '');
    pendingPromoImportRows = null;
    toast('נתוני מכר מבצעים עודכנו בהצלחה');
    if(typeof postFeedEvent==='function') postFeedEvent({department:'purchasing', view:'promoSales', icon:'📊', title:'מכר מבצעים עודכן', body:`נתוני מכר של ${products.length} מבצעים`});
  }).catch(function(err){
    if(statusEl) statusEl.textContent = 'שגיאה בהעלאה: ' + err.message;
  });
}
function adminBroadcast(){
  return `
    <div class="card">
      <p style="font-size:12.5px;color:var(--text-secondary);margin:0 0 16px;">
        שליחת עדכון מיידי לכל מי שהפעיל התראות Push באפליקציה (מגיע גם כשהאפליקציה סגורה).
        זה נפרד לגמרי מ"הוראות ועדכונים" — משמש לעדכון חד-פעמי ודחוף.
        <br><strong>שימו לב:</strong> השידור מגיע לכל הסניפים ברשת. ההיסטוריה למטה מציגה את השידורים של המחלקה שלכם בלבד.
      </p>
      <div class="field"><label>כותרת</label><input id="broadcast-title" placeholder="כותרת ההודעה"></div>
      <div class="field"><label>תוכן</label><textarea id="broadcast-body" rows="3" placeholder="תוכן ההודעה..."></textarea></div>
      <div class="field">
        <label>אורך</label>
        <div style="display:flex;gap:16px;font-size:14px;margin-top:4px;">
          <label style="display:flex;align-items:center;gap:6px;font-weight:400;"><input type="radio" name="broadcast-length" value="short" checked> קצר</label>
          <label style="display:flex;align-items:center;gap:6px;font-weight:400;"><input type="radio" name="broadcast-length" value="long"> ארוך</label>
        </div>
      </div>
      <button class="btn-confirm" onclick="sendBroadcastPush()">📢 שליחת עדכון עכשיו</button>
    </div>
    ${broadcastHistoryHtml()}
  `;
}
/* רשימת כל מי שאמור לאשר קריאה על שידור — כל הסניפים + כל מנהלי האזור. */
function allBroadcastRecipients(){
  const branches = BRANCH_DIRECTORY.map(br=>({id:'branch:'+br.email, label:'סניף ' + br.name}));
  const areas = Object.keys(AREA_MANAGER_INFO).map(email=>({id:'area:'+AREA_MANAGER_INFO[email].label, label:'מנהל אזור · ' + AREA_MANAGER_INFO[email].label}));
  return [...branches, ...areas];
}
function broadcastHistoryHtml(){
  /* כל מחלקה רואה רק את השידורים שהיא שלחה. שידורים ותיקים בלי שדה department
     נחשבים 'marketing' ולכן ממשיכים להופיע אצל השיווק כרגיל. */
  const list = (appData.broadcasts || []).filter(b => canManageDepartment(itemDepartment(b)));
  if(!list.length) return '';
  return `
    <div class="card">
      <h3 style="margin:0 0 12px;">היסטוריית שידורים — מעקב אישור קריאה</h3>
      ${list.map(b=>broadcastReadRow(b)).join('')}
    </div>
  `;
}
function broadcastReadRow(b){
  const recipients = allBroadcastRecipients();
  const readSet = new Set((appData.itemReads||[]).filter(r=>r.type==='broadcast' && r.itemId==b.id).map(r=>r.viewerId));
  const readCount = recipients.filter(v=>readSet.has(v.id)).length;
  const total = recipients.length;
  const notRead = recipients.filter(v=>!readSet.has(v.id));
  const domId = 'bcast-read-' + b.id;
  return `
    <div class="admin-row">
      <div class="admin-row-main" style="cursor:pointer;display:flex;gap:10px;align-items:flex-start;" onclick="toggleBroadcastReadDetails('${b.id}')">
        <div style="flex:1;min-width:0;">
          <div class="t">${b.title || ''}</div>
          <div class="m">${b.body || ''}</div>
          <div class="m">✔ אושרה קריאה על ידי ${readCount} מתוך ${total} · לחצו להרחבה</div>
        </div>
        <button class="icon-btn danger" title="מחיקת שידור מההיסטוריה" onclick="event.stopPropagation();deleteBroadcastHistory('${b.id}')">✕</button>
      </div>
      <div id="${domId}" style="display:none;padding:8px 4px 4px;border-top:1px solid var(--border);margin-top:6px;">
        ${notRead.length
          ? `<div style="font-size:12px;color:var(--text-secondary);margin-bottom:6px;">טרם אישרו קריאה (${notRead.length}):</div>
             <div style="display:flex;flex-wrap:wrap;gap:6px;">${notRead.map(v=>`<span style="background:#fdecea;color:#c0392b;border-radius:6px;padding:3px 8px;font-size:12px;">${v.label}</span>`).join('')}</div>`
          : `<div style="font-size:12px;color:#2e7d32;">כולם אישרו קריאה ✓</div>`
        }
      </div>
    </div>
  `;
}
/* מחיקת שידור מההיסטוריה (Firestore בלבד — לא שולח שום דבר, רק מנקה את
   הרשומה + רשומות "מי קרא" הקשורות אליה). זמין רק למחלקת השיווק (Firestore
   Rules כבר אוכפים isAdmin() על מחיקת broadcasts). */
function deleteBroadcastHistory(id){
  if(!confirm('למחוק את השידור הזה מההיסטוריה? הפעולה בלתי הפיכה.')) return;
  db.collection('broadcasts').doc(id).delete().then(()=>{
    toast('השידור נמחק מההיסטוריה');
    // ניקוי רשומות "מי קרא" היתומות שנשארו משידור שנמחק
    return db.collection('itemReads').where('type','==','broadcast').where('itemId','==',id).get();
  }).then(snap=>{
    if(!snap || snap.empty) return;
    const batch = db.batch();
    snap.forEach(doc=>batch.delete(doc.ref));
    return batch.commit();
  }).catch(err=>toast('שגיאה במחיקת השידור: '+err.message));
}
function toggleBroadcastReadDetails(id){
  const el = document.getElementById('bcast-read-' + id);
  if(el) el.style.display = (el.style.display==='none') ? 'block' : 'none';
}
function sendBroadcastPush(){
  if(previewMode){ toast('פעולה לא זמינה במצב תצוגה'); return; }
  const title = val('broadcast-title');
  const body = val('broadcast-body');
  if(!title || !body){ toast('נא למלא כותרת ותוכן'); return; }
  const length = document.querySelector('input[name="broadcast-length"]:checked')?.value || 'short';
  if(!firebaseReady){ toast('שידור Push דורש חיבור ל-Firebase'); return; }
  db.collection('broadcasts').add({
    title, body, length,
    department: staffDepartments(currentUserEmail)[0] || DEFAULT_DEPARTMENT,
    createdBy: currentUserEmail || 'unknown',
    createdAt: firebase.firestore.FieldValue.serverTimestamp()
  }).then(()=>{
    toast('העדכון נשלח לכל מי שהפעיל התראות!');
    document.getElementById('broadcast-title').value = '';
    document.getElementById('broadcast-body').value = '';
  }).catch(err=>toast('שגיאה בשליחת העדכון: '+err.message));
}
function adminPwaInstalls(){
  const list = [...(appData.pwaInstalls||[])].sort((a,b)=> (b.installedAt||'').localeCompare(a.installedAt||''));
  return `
    <div class="card">
      <p style="font-size:12.5px;color:var(--text-secondary);margin:0 0 16px;">
        רשימת המשתמשים שהתקינו את NIZAT HUB כאפליקציה (PWA) על המכשיר שלהם. סה״כ ${list.length} התקנות.
      </p>
      ${list.length ? list.map(r=>`
        <div class="admin-row">
          <div class="admin-row-main">
            <div class="t">${r.label || 'לא ידוע'}</div>
            <div class="m">${r.installedAt || ''}</div>
          </div>
        </div>
      `).join('') : `<div class="empty-state">עדיין אין רישום של התקנות.</div>`}
    </div>
  `;
}
function setAdminTab(t){
  ui.adminTab = t;
  renderContent();
  if(!suppressHistoryPush){
    history.pushState({nizatHubView: ui.view, nizatHubDept: ui.department, nizatHubAdminTab: t}, '', '#' + ui.view);
  }
}
function adminTexts(){
  const keys = Object.keys(SITE_TEXT_LABELS);
  return `
    <div class="card">
      <p style="font-size:12.5px;color:var(--text-secondary);margin:0 0 16px;">
        עריכת הטקסטים המרכזיים שמופיעים באתר. שינוי כאן משתקף מיידית אצל כולם — כולל סניפים ומנהלי אזור.
      </p>
      ${keys.map(k=>`
        <div class="field">
          <label>${SITE_TEXT_LABELS[k]}</label>
          <textarea id="text-${k}" rows="2">${getText(k)}</textarea>
        </div>
      `).join('')}
      <button class="btn-confirm" style="width:auto;padding:10px 24px;" onclick="saveSiteTexts()">שמירת כל הטקסטים</button>
    </div>
  `;
}
function saveSiteTexts(){
  if(previewMode){ toast('פעולה לא זמינה במצב תצוגה'); return; }
  const keys = Object.keys(SITE_TEXT_LABELS);
  const obj = {};
  keys.forEach(k=>{
    const el = document.getElementById('text-'+k);
    obj[k] = el ? el.value : '';
  });
  if(firebaseReady){
    db.collection('siteTexts').doc('main').set(obj, {merge:true})
      .then(()=>toast('הטקסטים נשמרו בהצלחה'))
      .catch(err=>toast('שגיאה בשמירת הטקסטים: '+err.message));
    return;
  }
  appData.siteTexts = Object.assign({}, appData.siteTexts, obj);
  renderContent();
  toast('הטקסטים נשמרו בהצלחה');
}

function adminList(type){
  const titleMap = {competitions:'תחרויות', instructions:'הוראות', materials:'הורדה חומרי שיווק / דיגיטל ורשתות חברתיות', events:'אירועים'};
  /* כל מחלקה רואה ומנהלת רק את התוכן שלה. תוכן ותיק בלי שדה department נחשב
     'marketing' דרך itemDepartment(), ולכן ממשיך להופיע אצל השיווק כרגיל. */
  const items = (appData[type]||[]).filter(it => canManageDepartment(itemDepartment(it)));
  const bulk = BULK_DELETE_TYPES.indexOf(type) !== -1 && items.length > 0;
  if(bulk) pruneAdminSelection(type);
  return `
    <div class="admin-toolbar">
      <div style="font-size:13px;color:var(--text-secondary);">${items.length} פריטים · ${titleMap[type]}</div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        ${type==='competitions' ? `<button class="btn-import" onclick="triggerCompetitionImport()">📥 ייבוא מאקסל</button>` : ''}
        ${type==='materials' ? `<button class="btn-import" onclick="document.getElementById('material-folder-input').click()">📁 העלאת תיקייה שלמה</button>` : ''}
        ${type==='materials' ? `<button class="btn-import" onclick="document.getElementById('material-files-input').click()">🗂 בחירת קבצים בודדים</button>` : ''}
        <button class="btn-add" onclick="openForm('${type}')">+ הוספת פריט חדש</button>
      </div>
    </div>
    ${type==='competitions' ? `<input type="file" id="daily-report-input" accept=".xlsx,.xls" style="display:none;" onchange="handleDailyReportFile(event)">` : ''}
    ${type==='materials' ? `<input type="file" id="material-folder-input" webkitdirectory directory multiple style="display:none;" onchange="handleMaterialFolderUpload(event)">` : ''}
    ${type==='materials' ? `<input type="file" id="material-files-input" multiple style="display:none;" onchange="handleMaterialFilesUpload(event)">` : ''}
    ${bulk ? `<div id="bulk-bar-${type}" class="card" style="position:sticky;top:0;z-index:5;padding:10px 14px;margin-bottom:10px;">${bulkBarInnerHtml(type)}</div>` : ''}
    <div class="card">
      ${items.map(it=>adminRow(type, it)).join('') || '<div class="empty-state">אין פריטים עדיין. לחצו על "הוספת פריט חדש".</div>'}
    </div>
  `;
}

/* ---------- מחיקה מרובה (כרגע במסך "חומרים") ----------
   תיבת סימון לכל שורה + סרגל פעולות: סימון הכל / סימון לפי קטגוריה / ניקוי / מחיקת המסומנים.
   הבחירה נשמרת בזיכרון (Set לכל סוג תוכן), כך שהיא לא נעלמת כשהמסך מתרענן מ-Firestore. */
const BULK_DELETE_TYPES = ['materials'];
const adminSelection = {};
function adminSel(type){ return adminSelection[type] || (adminSelection[type] = new Set()); }
function adminManageableItems(type){
  return (appData[type]||[]).filter(it => canManageDepartment(itemDepartment(it)));
}
function pruneAdminSelection(type){
  const ids = new Set(adminManageableItems(type).map(it=>String(it.id)));
  const sel = adminSel(type);
  [...sel].forEach(id=>{ if(!ids.has(id)) sel.delete(id); });
}
function bulkBarInnerHtml(type){
  const items = adminManageableItems(type);
  const sel = adminSel(type);
  const n = sel.size;
  const allChecked = items.length > 0 && n === items.length;
  const cats = {};
  items.forEach(it=>{ const c = it.category || 'ללא קטגוריה'; cats[c] = (cats[c]||0) + 1; });
  const catOptions = Object.keys(cats).sort().map(c=>`<option value="${c.replace(/"/g,'&quot;')}">${c} (${cats[c]})</option>`).join('');
  return `
    <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;font-size:13px;">
      <label style="display:inline-flex;align-items:center;gap:6px;cursor:pointer;font-weight:600;">
        <input type="checkbox" ${allChecked?'checked':''} onchange="bulkSelectAll('${type}', this.checked)" style="width:17px;height:17px;cursor:pointer;">
        סימון הכל
      </label>
      <select onchange="if(this.value){bulkSelectCategory('${type}', this.value);} this.value='';" style="padding:5px 8px;border:1px solid var(--border);border-radius:8px;font-size:12.5px;background:var(--surface,#fff);">
        <option value="">סימון לפי קטגוריה…</option>
        ${catOptions}
      </select>
      <span style="color:var(--text-secondary);">נבחרו <b>${n}</b> מתוך ${items.length}</span>
      ${n ? `<button class="link-btn" onclick="bulkClearSelection('${type}')">ניקוי בחירה</button>` : ''}
      <button class="btn-confirm btn-danger" style="margin-inline-start:auto;padding:7px 14px;font-size:13px;${n?'':'opacity:.45;cursor:not-allowed;'}" ${n?'':'disabled'} onclick="confirmBulkDelete('${type}')">🗑 מחיקת ${n||''} מסומנים</button>
    </div>
  `;
}
function refreshBulkUi(type){
  const bar = document.getElementById('bulk-bar-'+type);
  if(bar) bar.innerHTML = bulkBarInnerHtml(type);
  const sel = adminSel(type);
  document.querySelectorAll(`input[data-bulk-type="${type}"]`).forEach(cb=>{
    const on = sel.has(cb.getAttribute('data-bulk-id'));
    cb.checked = on;
    const row = cb.closest('.admin-row');
    if(row) row.style.background = on ? 'rgba(208,59,59,0.07)' : '';
  });
}
function toggleAdminSelect(type, id, on){
  const sel = adminSel(type);
  if(on) sel.add(String(id)); else sel.delete(String(id));
  refreshBulkUi(type);
}
function bulkSelectAll(type, on){
  const sel = adminSel(type);
  sel.clear();
  if(on) adminManageableItems(type).forEach(it=>sel.add(String(it.id)));
  refreshBulkUi(type);
}
function bulkSelectCategory(type, cat){
  const sel = adminSel(type);
  adminManageableItems(type).forEach(it=>{ if((it.category || 'ללא קטגוריה') === cat) sel.add(String(it.id)); });
  refreshBulkUi(type);
}
function bulkClearSelection(type){
  adminSel(type).clear();
  refreshBulkUi(type);
}
let pendingBulkDelete = null;
function confirmBulkDelete(type){
  const ids = [...adminSel(type)];
  if(!ids.length) return;
  pendingBulkDelete = {type, ids};
  const titles = ids.map(id=>{ const it = (appData[type]||[]).find(x=>String(x.id)===id); return it ? (it.title||it.name||'') : ''; }).filter(Boolean);
  const preview = titles.slice(0,6).map(t=>`<li>${t}</li>`).join('');
  const more = titles.length > 6 ? `<li style="color:var(--muted);">ועוד ${titles.length-6} פריטים…</li>` : '';
  document.getElementById('modal-body').innerHTML = `
    <h3>מחיקת ${ids.length} פריטים</h3>
    <p style="font-size:13.5px;color:var(--text-secondary);line-height:1.6;">
      האם למחוק <strong>${ids.length}</strong> פריטים בבת אחת? הפעולה בלתי הפיכה ותשפיע מיידית על התצוגה בכל הסניפים.
    </p>
    <ul style="font-size:12.5px;color:var(--text-secondary);margin:0 0 12px;padding-inline-start:18px;max-height:160px;overflow:auto;">${preview}${more}</ul>
    <div class="modal-actions">
      <button class="btn-secondary" onclick="closeModal()">ביטול</button>
      <button class="btn-confirm btn-danger" id="bulk-delete-go" onclick="doBulkDelete()">מחיקת ${ids.length} פריטים</button>
    </div>
  `;
  document.getElementById('modal-overlay').classList.add('open');
}
function doBulkDelete(){
  if(previewMode){ toast('פעולה לא זמינה במצב תצוגה'); return; }
  if(!pendingBulkDelete) return;
  const {type, ids} = pendingBulkDelete;
  pendingBulkDelete = null;
  const btn = document.getElementById('bulk-delete-go');
  if(btn){ btn.disabled = true; btn.textContent = 'מוחק…'; }
  if(FIRESTORE_BACKED_TYPES.indexOf(type) !== -1 && firebaseReady){
    /* Firestore מגביל ל-500 פעולות ב-batch — מחלקים למנות של 400 ומריצים ברצף */
    const chunks = [];
    for(let i=0; i<ids.length; i+=400) chunks.push(ids.slice(i, i+400));
    let deleted = 0;
    chunks.reduce((p, chunk)=>p.then(()=>{
      const batch = db.batch();
      chunk.forEach(id=>batch.delete(db.collection(type).doc(id)));
      return batch.commit().then(()=>{ deleted += chunk.length; });
    }), Promise.resolve())
    .then(()=>{
      adminSel(type).clear();
      closeModal();
      toast(`${deleted} פריטים נמחקו`);
    })
    .catch(err=>{
      closeModal();
      toast(`שגיאה במחיקה (נמחקו ${deleted} מתוך ${ids.length}): ${err.message}`);
    });
    return;
  }
  const idSet = new Set(ids);
  appData[type] = (appData[type]||[]).filter(x=>!idSet.has(String(x.id)));
  adminSel(type).clear();
  closeModal();
  renderContent();
  toast(`${ids.length} פריטים נמחקו`);
}

function adminRow(type, it){
  let meta = '';
  if(type==='competitions') meta = `${STATUS_LABEL[it.status]} · <span dir="ltr">${it.start} – ${it.end}</span>${it.groups && it.groups.length ? ` · ${it.groups.length} קבוצות (מיובא מאקסל)` : ''}${it.salesUpdatedAt ? ` · מכירות עודכנו ${it.salesUpdatedAt}` : ''}`;
  if(type==='instructions') meta = `${it.category} · ${PRIORITY_LABEL[it.priority]} · ${it.date}${it.time ? ' '+it.time : ''}`;
  if(type==='materials') meta = `${it.category} · ${it.type} · ${it.size} · ${it.date}${it.time ? ' '+it.time : ''}`;
  if(type==='events'){
    const audienceLabel = it.audience==='branch' ? ` · 🎯 סניפי: ${(BRANCH_DIRECTORY.find(b=>b.email===it.targetBranchEmail)||{}).name || it.targetBranchEmail}`
      : it.audience==='area' ? ` · 🎯 אזורי: ${it.targetAreaLabel}`
      : ' · 🌐 ארצי';
    meta = `${it.category} · ${it.date}${it.endDate && it.endDate!==it.date ? ' – '+it.endDate : ''}${audienceLabel}`;
  }
  const bulk = BULK_DELETE_TYPES.indexOf(type) !== -1;
  const isSel = bulk && adminSel(type).has(String(it.id));
  return `
    <div class="admin-row" ${isSel ? 'style="background:rgba(208,59,59,0.07);"' : ''}>
      ${bulk ? `<input type="checkbox" data-bulk-type="${type}" data-bulk-id="${it.id}" ${isSel?'checked':''} onclick="event.stopPropagation();toggleAdminSelect('${type}', '${it.id}', this.checked)" style="width:18px;height:18px;flex-shrink:0;cursor:pointer;margin-inline-end:10px;" title="סימון למחיקה">` : ''}
      <div class="admin-row-main" style="cursor:pointer;" onclick="openForm('${type}', '${it.id}')">
        <div class="t">${it.title || it.name}</div>
        <div class="m">${meta}</div>
      </div>
      ${type==='competitions' && it.groups && it.groups.length ? `<button class="icon-btn" onclick="event.stopPropagation();triggerDailyReportImport('${it.id}')" title="עדכון דוח מכירות יומי">📈</button>` : ''}
      <button class="icon-btn" onclick="event.stopPropagation();openForm('${type}', '${it.id}')" title="עריכה">✎</button>
      <button class="icon-btn danger" onclick="event.stopPropagation();confirmDelete('${type}', '${it.id}')" title="מחיקה">🗑</button>
    </div>
  `;
}
function adminFeedback(){
  /* כל מחלקה רואה רק תגובות על פריטים שבבעלותה. */
  const list = [...appData.comments]
    .filter(c => canManageDepartment(itemDepartmentByRef(c.itemType, c.itemId)))
    .sort((a,b)=>parseHebDate(b.date)-parseHebDate(a.date));
  const findTitle = (c)=>{
    const src = c.itemType==='instruction' ? appData.instructions : appData.competitions;
    const item = src.find(x=>x.id==c.itemId);
    return item ? item.title : '(פריט נמחק)';
  };
  return `
    <div class="admin-toolbar">
      <div style="font-size:13px;color:var(--text-secondary);">${list.length} תגובות מכלל הסניפים</div>
    </div>
    <div class="card">
      ${list.map(c=>`
        <div class="admin-row" style="align-items:flex-start;">
          <div class="comment-avatar" style="margin-top:2px;">${(c.branchName||'').replace('סניף ','').slice(0,2)}</div>
          <div class="admin-row-main">
            <div class="t">${c.branchName} <span style="font-weight:500;color:var(--muted);">· ${c.date}</span></div>
            <div class="m" style="margin-top:3px;">${c.text}</div>
            <div class="m" style="margin-top:4px;"><span class="badge cat" style="padding:2px 8px;">${c.itemType==='instruction'?'הוראה':'תחרות'}</span> ${findTitle(c)}</div>
          </div>
        </div>
      `).join('') || '<div class="empty-state">אין עדיין משוב מהסניפים.</div>'}
    </div>
  `;
}
function adminStats(){
  const activeCompsCount = appData.competitions.filter(c=>c.status==='active').length;
  const activity = appData.viewerActivity || [];
  const branchActivity = {};
  activity.forEach(a=>{ if(a.role==='branch') branchActivity[a.viewerId] = a; });
  const totalBranches = getTotalBranches();
  const nowMs = Date.now();
  const weekAgoMs = nowMs - 7*86400000;
  const everEntered = BRANCH_DIRECTORY.filter(b=>branchActivity['branch:'+b.email]).length;
  const enteredThisWeek = BRANCH_DIRECTORY.filter(b=>{
    const a = branchActivity['branch:'+b.email];
    if(!a) return false;
    const t = parseHebDate(a.lastSeenDate);
    return !isNaN(t) && t >= weekAgoMs;
  }).length;
  const neverEntered = BRANCH_DIRECTORY.filter(b=>!branchActivity['branch:'+b.email])
    .sort((a,b)=>a.name.localeCompare(b.name,'he'));
  const enteredButStale = BRANCH_DIRECTORY.filter(b=>{
    const a = branchActivity['branch:'+b.email];
    if(!a) return false;
    const t = parseHebDate(a.lastSeenDate);
    return !isNaN(t) && t < weekAgoMs;
  }).sort((a,b)=>{
    const ta = parseHebDate((branchActivity['branch:'+a.email]||{}).lastSeenDate) || 0;
    const tb = parseHebDate((branchActivity['branch:'+b.email]||{}).lastSeenDate) || 0;
    return ta - tb; /* הכי ותיק-לא-נכנס קודם */
  });
  return `
    <div class="stat-row">
      <div class="stat-tile"><div class="label">סניפים רשומים</div><div class="value">${totalBranches}</div><div class="delta flat">מתוך רשת מלאה</div></div>
      <div class="stat-tile"><div class="label">נכנסו אי פעם</div><div class="value">${everEntered}</div><div class="delta ${everEntered===totalBranches?'good':'flat'}">מתוך ${totalBranches}</div></div>
      <div class="stat-tile"><div class="label">נכנסו השבוע</div><div class="value">${enteredThisWeek}</div><div class="delta ${enteredThisWeek>0?'good':'flat'}">7 הימים האחרונים</div></div>
      <div class="stat-tile"><div class="label">הורדה חומרי שיווק / דיגיטל ורשתות חברתיות</div><div class="value">${appData.materials.length}</div><div class="delta flat">זמינים בספרייה</div></div>
    </div>
    ${neverEntered.length ? `
    <div class="card" style="padding:18px 20px;margin-bottom:14px;">
      <h3 style="margin:0 0 10px;font-size:14.5px;color:var(--critical,#A32D2D);">מעולם לא נכנסו (${neverEntered.length})</h3>
      <div style="display:flex;flex-wrap:wrap;gap:6px;">
        ${neverEntered.map(b=>`<span style="font-size:12px;padding:3px 9px;border-radius:8px;background:var(--bg-danger,#FCEBEB);color:var(--critical,#A32D2D);">${b.name}</span>`).join('')}
      </div>
    </div>` : ''}
    ${enteredButStale.length ? `
    <div class="card" style="padding:18px 20px;">
      <h3 style="margin:0 0 10px;font-size:14.5px;">נכנסו בעבר, לא לאחרונה (${enteredButStale.length})</h3>
      ${enteredButStale.slice(0,15).map(b=>{
        const a = branchActivity['branch:'+b.email];
        return `<div style="display:flex;justify-content:space-between;padding:6px 0;border-bottom:1px solid var(--gridline);font-size:13px;">
          <span>${b.name}</span><span style="color:var(--text-secondary);">נכנס לאחרונה ${a.lastSeenDate} · סה"כ ${a.visitCount||1} כניסות</span>
        </div>`;
      }).join('')}
      ${enteredButStale.length>15 ? `<div style="font-size:12px;color:var(--muted);margin-top:8px;">ועוד ${enteredButStale.length-15}...</div>` : ''}
    </div>` : ''}
    ${(!neverEntered.length && !enteredButStale.length && everEntered>0) ? `<div class="card"><div class="empty-state">כל הסניפים נכנסו לאחרונה — מצוין!</div></div>` : ''}
  `;
}

/* ---------- Add/Edit Form Modal ---------- */
let formState = {type:null, editId:null};
function openForm(type, editId){
  formState = {type, editId: editId || null};
  const item = editId ? appData[type].find(x=>x.id==editId) : null;
  const titleMap = {competitions:'תחרות', instructions:'עדכון', materials:'חומר להורדה', events:'אירוע'};
  let fieldsHtml = '';

  if(type==='events'){
    const audience = item?.audience || 'all';
    const sortedBranches = [...BRANCH_DIRECTORY].sort((a,b)=>a.name.localeCompare(b.name,'he'));
    fieldsHtml = `
      <div class="field"><label>כותרת</label><input id="f-title" value="${item?.title||''}"></div>
      <div class="field"><label>קטגוריה</label><input id="f-category" value="${item?.category||''}" placeholder="השקה / הדרכה / מבצע / תחרות / ביקורת / כנס"></div>
      <div class="field"><label>תאריך התחלה</label><input id="f-date" value="${item?.date||''}" placeholder="DD.MM.YYYY"></div>
      <div class="field"><label>תאריך סיום (אופציונלי)</label><input id="f-end-date" value="${item?.endDate||''}" placeholder="DD.MM.YYYY"></div>
      <div class="field">
        <label>קהל יעד</label>
        <div style="display:flex;gap:16px;font-size:14px;margin-top:4px;flex-wrap:wrap;">
          <label style="display:flex;align-items:center;gap:6px;font-weight:400;"><input type="radio" name="f-event-audience" value="all" ${audience==='all'?'checked':''} onchange="toggleEventAudienceFields()"> ארצי (כל הרשת)</label>
          <label style="display:flex;align-items:center;gap:6px;font-weight:400;"><input type="radio" name="f-event-audience" value="branch" ${audience==='branch'?'checked':''} onchange="toggleEventAudienceFields()"> סניפי (סניף ספציפי)</label>
          <label style="display:flex;align-items:center;gap:6px;font-weight:400;"><input type="radio" name="f-event-audience" value="area" ${audience==='area'?'checked':''} onchange="toggleEventAudienceFields()"> אזורי (מנהל אזור ספציפי)</label>
        </div>
      </div>
      <div id="f-event-branch-field" class="field" style="display:${audience==='branch'?'block':'none'};">
        <label>בחירת סניף</label>
        <select id="f-event-branch">
          <option value="">— בחרו סניף —</option>
          ${sortedBranches.map(b=>`<option value="${b.email}" ${item?.targetBranchEmail===b.email?'selected':''}>${b.name}</option>`).join('')}
        </select>
      </div>
      <div id="f-event-area-field" class="field" style="display:${audience==='area'?'block':'none'};">
        <label>בחירת מנהל אזור</label>
        <select id="f-event-area">
          <option value="">— בחרו מנהל אזור —</option>
          ${Object.keys(AREA_MANAGER_INFO).map(email=>`<option value="${AREA_MANAGER_INFO[email].label}" ${item?.targetAreaLabel===AREA_MANAGER_INFO[email].label?'selected':''}>${AREA_MANAGER_INFO[email].label}</option>`).join('')}
        </select>
      </div>
      <div class="field"><label>תיאור</label><textarea id="f-desc">${item?.desc||''}</textarea></div>
    `;
  } else if(type==='competitions'){
    pendingImportGroups = null;
    pendingImportManagerColors = null;
    pendingImportRawTable = null;
    pendingImportHeaderRowCells = null;
    pendingLogoDataUrl = undefined;
    pendingHeroDesktopUrl = undefined;
    pendingHeroMobileUrl = undefined;
    formCurrentLogo = item && item.logoDataUrl ? item.logoDataUrl : null;
    const totalBranches = item && item.groups ? item.groups.reduce((s,g)=>s+g.branches.length,0) : 0;
    fieldsHtml = `
      <div class="field"><label>כותרת</label><input id="f-title" value="${item?.title||''}"></div>
      <div class="field"><label>קטגוריה</label><input id="f-category" value="${item?.category||''}" placeholder="מכירות / שירות / מיתוג"></div>
      <div class="field"><label>סטטוס</label>
        <select id="f-status">
          <option value="active" ${item?.status==='active'?'selected':''}>פעילה</option>
          <option value="upcoming" ${item?.status==='upcoming'?'selected':''}>מתוכננת</option>
          <option value="ended" ${item?.status==='ended'?'selected':''}>הסתיימה</option>
        </select>
      </div>
      <div class="field"><label>תאריך התחלה</label><input id="f-start" value="${item?.start||''}" placeholder="DD.MM.YYYY"></div>
      <div class="field"><label>תאריך סיום</label><input id="f-end" value="${item?.end||''}" placeholder="DD.MM.YYYY"></div>
      <div class="field"><label>פרס</label><input id="f-prize" value="${item?.prize||''}"></div>
      <div class="field"><label>תיאור</label><textarea id="f-desc">${item?.desc||''}</textarea></div>
      <div class="field">
        <label>לוגו התחרות (אופציונלי)</label>
        <div class="logo-field-row">
          <div class="logo-preview" id="f-logo-preview">${logoPreviewBoxHtml(formCurrentLogo)}</div>
          <div>
            <button type="button" class="btn-import" onclick="document.getElementById('f-logo-input').click()">📷 בחירת לוגו</button>
            <input type="file" id="f-logo-input" accept="image/*" style="display:none;" onchange="handleLogoFileChange(event)">
            <div id="f-logo-remove-wrap">${logoRemoveHtml(formCurrentLogo)}</div>
            <p class="field-hint">הלוגו יוצג לסניפים בראש דף התחרות. מומלץ קובץ עם רקע שקוף (PNG).</p>
          </div>
        </div>
      </div>
      <div class="field">
        <label>תמונת קידום — דסקטופ (רחבה)</label>
        <button type="button" class="btn-import" onclick="document.getElementById('f-hero-desktop-input').click()">🖼 בחירת תמונה רחבה</button>
        <input type="file" id="f-hero-desktop-input" accept="image/*" style="display:none;" onchange="handleHeroFileChange(event,'desktop')">
        <div class="field-hint" id="f-hero-desktop-status">${item?.heroDesktopUrl ? '✓ תמונה קיימת. בחרו קובץ כדי להחליף.' : 'תמונה רחבה (כמו קרוסלת מוצרים) שתוצג כבאנר בראש עמוד התחרות במחשב.'}</div>
      </div>
      <div class="field">
        <label>תמונת קידום — מובייל (סטורי, אנכית)</label>
        <button type="button" class="btn-import" onclick="document.getElementById('f-hero-mobile-input').click()">📱 בחירת תמונת סטורי</button>
        <input type="file" id="f-hero-mobile-input" accept="image/*" style="display:none;" onchange="handleHeroFileChange(event,'mobile')">
        <div class="field-hint" id="f-hero-mobile-status">${item?.heroMobileUrl ? '✓ תמונה קיימת. בחרו קובץ כדי להחליף.' : 'אותו קמפיין, בפורמט סטורי אנכי — יוצג רק בטלפון, במקום התמונה הרחבה.'}</div>
      </div>
      <div class="field">
        <label>קבוצות, יעדים וסניפים מאקסל (אופציונלי)</label>
        ${totalBranches ? `
        <div style="background:rgba(12,163,12,0.10);border:1px solid rgba(12,163,12,0.25);border-radius:8px;padding:10px 12px;margin-bottom:10px;font-size:13px;color:#0ca30c;font-weight:500;">
          ✓ הנתונים כבר שמורים: ${item.groups.length} קבוצות ו-${totalBranches} סניפים מיובאים ושמורים במערכת. אין צורך להעלות שוב אלא אם רוצים להחליף אותם.
        </div>` : ''}
        <button type="button" class="btn-import" onclick="document.getElementById('f-excel-input').click()">📥 בחירת קובץ אקסל</button>
        <input type="file" id="f-excel-input" accept=".xlsx,.xls" style="display:none;" onchange="handleFormExcelFile(event)">
        <div class="field-hint" id="f-excel-status">${totalBranches ? `⚠️ העלאת קובץ חדש כאן תחליף לגמרי את ${item.groups.length} הקבוצות והנתונים הקיימים. השאירו את זה ריק אם אתם רק עורכים פרטים אחרים (כמו תאריכים או פרסים).` : 'האקסל יכול לכלול חלוקה לקבוצות, יעד ומכירות לכל סניף, וגם טווח תאריכים (אם קיים בקובץ) לזיהוי אוטומטי.'}</div>
      </div>
      <div class="field">
        <label>קובץ מקור לסנכרון אוטומטי מ-Drive</label>
        <input id="f-source-file" dir="auto" value="${(item?.sourceFileName||'').replace(/"/g,'&quot;')}" placeholder="שם קובץ האקסל של התחרות ב-Drive">
        <div class="field-hint">${item?.sourceFileId ? '🔗 מקושר לקובץ ב-Drive' + (item?.sourceSyncedAt ? ' · סונכרן לאחרונה: ' + item.sourceSyncedAt : '') + '. ' : ''}המכירות יתעדכנו אוטומטית מקובץ בשם הזה ב-Drive, בכל תיקייה שהוא נמצא בה. השם מתמלא לבד כשבוחרים קובץ אקסל למעלה. השאירו ריק כדי לבטל את הסנכרון.</div>
      </div>
    `;
  } else if(type==='instructions'){
    const reqAction = item?.requiresAction || false;
    pendingInstructionImageUrl = undefined;
    fieldsHtml = `
      <div class="field"><label>כותרת</label><input id="f-title" value="${item?.title||''}"></div>
      <div class="field"><label>קטגוריה</label><input id="f-category" value="${item?.category||''}" placeholder="מחירים / שירות / מיתוג / כללי"></div>
      <div class="field"><label>עדיפות</label>
        <select id="f-priority">
          <option value="normal" ${item?.priority==='normal'?'selected':''}>רגיל</option>
          <option value="urgent" ${item?.priority==='urgent'?'selected':''}>דחוף</option>
        </select>
      </div>
      <div class="field">
        <label>אורך העדכון</label>
        <div style="display:flex;gap:16px;font-size:14px;margin-top:4px;">
          <label style="display:flex;align-items:center;gap:6px;font-weight:400;"><input type="radio" name="f-instr-length" value="short" ${item?.updateLength==='short'?'checked':''}> עדכון קצר (מוצג מלא, בלי צורך לפתוח)</label>
          <label style="display:flex;align-items:center;gap:6px;font-weight:400;"><input type="radio" name="f-instr-length" value="long" ${item?.updateLength!=='short'?'checked':''}> עדכון מפורט (נפתח בלחיצה)</label>
        </div>
      </div>
      <div class="field">
        <label>סוג העדכון</label>
        <div style="display:flex;gap:16px;font-size:14px;margin-top:4px;">
          <label style="display:flex;align-items:center;gap:6px;font-weight:400;"><input type="radio" name="f-instr-type" value="info" ${!reqAction?'checked':''} onchange="toggleInstrActionFields()"> לידיעה בלבד</label>
          <label style="display:flex;align-items:center;gap:6px;font-weight:400;"><input type="radio" name="f-instr-type" value="action" ${reqAction?'checked':''} onchange="toggleInstrActionFields()"> נדרש ביצוע</label>
        </div>
      </div>
      <div id="f-instr-action-fields" style="display:${reqAction?'block':'none'};">
        <div class="field"><label>תאריך יעד לביצוע</label><input id="f-instr-due" value="${item?.dueDate||''}" placeholder="DD.MM.YYYY"></div>
        <div class="field">
          <label style="display:flex;align-items:center;gap:8px;font-weight:400;"><input type="checkbox" id="f-instr-photo" ${item?.requiresPhoto?'checked':''}> נדרש צילום מהסניף כהוכחת ביצוע</label>
        </div>
        <div class="field">
          <label>קהל יעד</label>
          <div style="font-size:13px;color:var(--text-secondary);margin-top:4px;">כל הסניפים (בחירת סניפים ספציפיים תיתמך בעתיד)</div>
        </div>
      </div>
      <div class="field"><label>תוכן העדכון</label><textarea id="f-body">${item?.body||''}</textarea></div>
      <div class="field">
        <label>תמונה להמחשה (אופציונלי)</label>
        <button type="button" class="btn-import" onclick="document.getElementById('f-instr-image-input').click()">🖼 בחירת תמונה</button>
        <input type="file" id="f-instr-image-input" accept="image/*" style="display:none;" onchange="handleInstructionImageFileChange(event)">
        <div class="field-hint" id="f-instr-image-status"></div>
        <div id="f-instr-image-preview-wrap"></div>
      </div>
    `;
  } else {
    pendingMaterialFile = null;
    pendingMaterialThumbUrl = undefined;
    const hasExistingFile = item && item.fileUrl;
    const itemTags = item?.tags || [];
    fieldsHtml = `
      <div class="field"><label>שם הקובץ (לתצוגה)</label><input id="f-name" value="${item?.name||''}"></div>
      <div class="field"><label>קטגוריה</label><input id="f-category" value="${item?.category||''}" placeholder="באנרים דיגיטליים / שילוט לחנות / ..."></div>
      <div class="field">
        <label>קובץ</label>
        ${hasExistingFile ? `
        <div style="background:rgba(12,163,12,0.10);border:1px solid rgba(12,163,12,0.25);border-radius:8px;padding:10px 12px;margin-bottom:10px;font-size:13px;color:#0ca30c;font-weight:500;">
          ✓ קיים קובץ שמור: ${item.type} · ${item.size}. בחרו קובץ חדש רק אם רוצים להחליף אותו.
        </div>` : ''}
        <button type="button" class="btn-import" onclick="document.getElementById('f-material-file-input').click()">📎 בחירת קובץ</button>
        <input type="file" id="f-material-file-input" style="display:none;" onchange="handleMaterialFileChange(event)">
        <div class="field-hint" id="f-material-file-status">${hasExistingFile ? '' : 'בחרו קובץ להעלאה (PDF, תמונה, PPTX, ZIP וכו׳).'}</div>
      </div>
      <div class="field">
        <label>תמונת תצוגה מקדימה (אופציונלי — מומלץ לקבצי PDF)</label>
        <button type="button" class="btn-import" onclick="document.getElementById('f-material-thumb-input').click()">🖼 בחירת תמונה</button>
        <input type="file" id="f-material-thumb-input" accept="image/*" style="display:none;" onchange="handleMaterialThumbChange(event)">
        <div class="field-hint" id="f-material-thumb-status">${item?.thumbUrl ? '✓ קיימת תמונת תצוגה מקדימה' : ''}</div>
      </div>
      <div class="field">
        <label>תגיות</label>
        <div id="f-material-tags-list" style="display:flex;flex-wrap:wrap;gap:8px;margin-top:6px;">
          ${allMaterialTags().map(t=>`
            <label style="display:flex;align-items:center;gap:5px;font-weight:400;font-size:13px;background:#f2f3f5;border-radius:99px;padding:5px 10px;">
              <input type="checkbox" class="f-material-tag-cb" value="${t.id}" ${itemTags.includes(t.id)?'checked':''}> ${t.icon} ${t.label}
            </label>
          `).join('')}
        </div>
        <div style="display:flex;gap:8px;margin-top:8px;">
          <input id="f-material-new-tag" placeholder="הוספת תגית חדשה..." style="flex:1;">
          <button type="button" class="btn-secondary" onclick="addCustomMaterialTag()">+ הוספה</button>
        </div>
      </div>
    `;
  }

  document.getElementById('modal-body').innerHTML = `
    <h3>${editId ? 'עריכת' : 'הוספת'} ${titleMap[type]}</h3>
    ${fieldsHtml}
    <div class="modal-actions">
      <button class="btn-secondary" onclick="closeModal()">ביטול</button>
      <button class="btn-confirm" onclick="saveForm()">שמירה</button>
    </div>
  `;
  document.getElementById('modal-overlay').classList.add('open');
  if(type==='instructions') renderInstructionImagePreview();
}
function saveForm(){
  if(previewMode){ toast('פעולה לא זמינה במצב תצוגה'); return; }
  const {type, editId} = formState;
  let obj;
  if(type==='events'){
    const eventAudience = document.querySelector('input[name="f-event-audience"]:checked')?.value || 'all';
    if(eventAudience==='branch' && !val('f-event-branch')){ toast('נא לבחור סניף עבור אירוע סניפי'); return; }
    if(eventAudience==='area' && !val('f-event-area')){ toast('נא לבחור מנהל אזור עבור אירוע אזורי'); return; }
    obj = {
      title: val('f-title'), category: val('f-category'), date: val('f-date'), endDate: val('f-end-date') || null, desc: val('f-desc'), unread: true,
      audience: eventAudience,
      targetBranchEmail: eventAudience==='branch' ? val('f-event-branch') : null,
      targetAreaLabel: eventAudience==='area' ? val('f-event-area') : null
    };
  } else if(type==='competitions'){
    const existing = editId ? appData.competitions.find(x=>x.id==editId) : null;
    // pendingImportGroups is only non-null when an Excel was attached THIS form session
    // (via the "בחירת קובץ אקסל" control) — that always wins, whether creating new or
    // editing an existing competition. Otherwise fall back to whatever the item already had.
    obj = {
      title: val('f-title'), category: val('f-category'), status: val('f-status'),
      start: val('f-start'), end: val('f-end'), prize: val('f-prize'), desc: val('f-desc'),
      leaderboard: existing ? existing.leaderboard : [],
      updates: existing ? (existing.updates || []) : [],
      groups: pendingImportGroups!==null ? pendingImportGroups : (existing ? (existing.groups || []) : []),
      managerColors: pendingImportGroups!==null ? (pendingImportManagerColors || {}) : (existing ? (existing.managerColors || {}) : {}),
      rawTable: pendingImportGroups!==null ? (pendingImportRawTable || null) : (existing ? (existing.rawTable || null) : null),
      headerRowCells: pendingImportGroups!==null ? (pendingImportHeaderRowCells || null) : (existing ? (existing.headerRowCells || null) : null),
      logoDataUrl: pendingLogoDataUrl!==undefined ? pendingLogoDataUrl : (existing ? (existing.logoDataUrl || null) : null),
      heroDesktopUrl: pendingHeroDesktopUrl!==undefined ? pendingHeroDesktopUrl : (existing ? (existing.heroDesktopUrl || null) : null),
      heroMobileUrl: pendingHeroMobileUrl!==undefined ? pendingHeroMobileUrl : (existing ? (existing.heroMobileUrl || null) : null),
      salesUpdatedAt: existing ? (existing.salesUpdatedAt || null) : null,
      unread: true
    };
    /* סנכרון אוטומטי מ-Drive: סקריפט Apps Script מחפש קובץ בשם הזה בכל ה-Drive,
       ושומר את המזהה הקבוע שלו (sourceFileId) אחרי שמצא אותו. אם שם הקובץ שונה
       כאן, מאפסים את המזהה ואת זמן העדכון כדי שהסקריפט יחפש ויסנכרן מחדש. */
    const srcName = (val('f-source-file')||'').trim();
    const sameSource = !!(existing && srcName && existing.sourceFileName === srcName);
    obj.sourceFileName = srcName || null;
    obj.sourceFileId = sameSource ? (existing.sourceFileId || null) : null;
    obj.sourceModifiedTime = sameSource ? (existing.sourceModifiedTime || null) : null;
    pendingImportGroups = null;
    pendingImportManagerColors = null;
    pendingImportRawTable = null;
    pendingImportHeaderRowCells = null;
    pendingLogoDataUrl = undefined;
    pendingHeroDesktopUrl = undefined;
    pendingHeroMobileUrl = undefined;
  } else if(type==='instructions'){
    const requiresAction = document.querySelector('input[name="f-instr-type"]:checked')?.value === 'action';
    const dueDate = requiresAction ? val('f-instr-due') : '';
    if(requiresAction && !dueDate){ toast('נא למלא תאריך יעד לביצוע'); return; }
    const existingInstr = editId ? appData.instructions.find(x=>x.id==editId) : null;
    const updateLength = document.querySelector('input[name="f-instr-length"]:checked')?.value || 'long';
    obj = {
      title: val('f-title'), category: val('f-category'), priority: val('f-priority'),
      date: existingInstr ? existingInstr.date : todayHeb(), body: val('f-body'), unread: true, updateLength,
      time: existingInstr ? (existingInstr.time || null) : new Date().toLocaleTimeString('he-IL', {hour:'2-digit', minute:'2-digit'}),
      requiresAction, dueDate: requiresAction ? dueDate : null,
      requiresPhoto: requiresAction ? !!document.getElementById('f-instr-photo').checked : false,
      targetBranches: 'all',
      imageUrl: pendingInstructionImageUrl!==undefined ? pendingInstructionImageUrl : (existingInstr ? (existingInstr.imageUrl || null) : null)
    };
    pendingInstructionImageUrl = undefined;
  } else {
    const existingMaterial = editId ? appData.materials.find(x=>x.id==editId) : null;
    const fileInfo = pendingMaterialFile || (existingMaterial ? {url: existingMaterial.fileUrl, type: existingMaterial.type, size: existingMaterial.size} : null);
    if(!fileInfo){ toast('נא לבחור קובץ להעלאה לפני השמירה'); return; }
    const selectedTags = [...document.querySelectorAll('.f-material-tag-cb:checked')].map(cb=>cb.value);
    obj = {
      name: val('f-name'), category: val('f-category'), type: fileInfo.type, size: fileInfo.size, fileUrl: fileInfo.url, date: todayHeb(), unread: true,
      time: existingMaterial ? (existingMaterial.time || null) : new Date().toLocaleTimeString('he-IL', {hour:'2-digit', minute:'2-digit'}),
      tags: selectedTags,
      thumbUrl: pendingMaterialThumbUrl!==undefined ? pendingMaterialThumbUrl : (existingMaterial ? (existingMaterial.thumbUrl || null) : null)
    };
    pendingMaterialFile = null;
    pendingMaterialThumbUrl = undefined;
  }

  /* תיוג מחלקה: פריט חדש מתויג לפי הקשר הניהול הנוכחי בפועל (איזה גריד/פילס
     נבחר - ר' currentAdminDeptContext() למעלה ב-viewAdmin) ולא סתם לפי
     המחלקה ה"ראשונה" של היוצר — אחרת גישה מלאה (שמשויכת לכל המחלקות) הייתה
     מתייגת הכל כ-'marketing' תמיד, בלי קשר לרובריקה שבה בפועל נוצר הפריט.
     בעריכה שומרים על המחלקה המקורית ולא משנים בעלות. תוכן ישן בלי השדה
     נחשב ל'marketing' דרך itemDepartment(). */
  if(!obj.department){
    const existingItem = editId ? (appData[type]||[]).find(x=>x.id==editId) : null;
    obj.department = existingItem ? itemDepartment(existingItem) : currentAdminDeptContext();
  }

  if(FIRESTORE_BACKED_TYPES.indexOf(type) !== -1 && firebaseReady){
    /* מודולים אלה נשמרים ב-Firestore ומתעדכנים אצל כולם בזמן אמת דרך onSnapshot
       ב-initFirestoreSync(). אין כאן עדכון ידני של appData — ה-snapshot כבר יטפל
       בכך ויקרא לרינדור מחדש. */
    closeModal();
    /* updatedAt נשמר בכל שמירה (גם יצירה וגם עריכה) — משמש את פיד "חדש עבורכם"
       במסך הבית כדי לדעת מתי הפריט התעדכן לאחרונה בפועל, בנפרד מ-createdAt
       שנשאר קבוע מרגע היצירה ולא משתנה יותר. */
    obj.updatedAt = firebase.firestore.FieldValue.serverTimestamp();
    if(editId){
      db.collection(type).doc(editId).update(obj)
        .then(()=>toast('העדכון נשמר בהצלחה'))
        .catch(err=>toast('שגיאה בשמירה: '+err.message));
    } else {
      obj.createdAt = firebase.firestore.FieldValue.serverTimestamp();
      db.collection(type).add(obj)
        .then(()=>toast('הפריט נוסף בהצלחה'))
        .catch(err=>toast('שגיאה בהוספה: '+err.message));
    }
    return;
  }

  if(editId){
    const idx = appData[type].findIndex(x=>x.id==editId);
    appData[type][idx] = {...appData[type][idx], ...obj};
    toast('העדכון נשמר בהצלחה');
  } else {
    obj.id = nextIds[type]++;
    appData[type].push(obj);
    toast('הפריט נוסף בהצלחה');
  }
  closeModal();
  renderContent();
}
function toggleInstrActionFields(){
  const isAction = document.querySelector('input[name="f-instr-type"]:checked')?.value === 'action';
  const el = document.getElementById('f-instr-action-fields');
  if(el) el.style.display = isAction ? 'block' : 'none';
}
function toggleEventAudienceFields(){
  const audience = document.querySelector('input[name="f-event-audience"]:checked')?.value || 'all';
  const branchEl = document.getElementById('f-event-branch-field');
  const areaEl = document.getElementById('f-event-area-field');
  if(branchEl) branchEl.style.display = audience==='branch' ? 'block' : 'none';
  if(areaEl) areaEl.style.display = audience==='area' ? 'block' : 'none';
}
function val(id){ return document.getElementById(id).value.trim(); }
function todayHeb(){
  const d = new Date();
  return String(d.getDate()).padStart(2,'0')+'.'+String(d.getMonth()+1).padStart(2,'0')+'.'+d.getFullYear();
}

/* ---------- Delete confirm ---------- */
let pendingDelete = null;
function confirmDelete(type, id){
  pendingDelete = {type, id};
  const item = appData[type].find(x=>x.id==id);
  document.getElementById('modal-body').innerHTML = `
    <h3>מחיקת פריט</h3>
    <p style="font-size:13.5px;color:var(--text-secondary);line-height:1.6;">
      האם למחוק את "<strong>${item.title||item.name}</strong>"? הפעולה תשפיע מיידית על התצוגה בכל הסניפים.
    </p>
    <div class="modal-actions">
      <button class="btn-secondary" onclick="closeModal()">ביטול</button>
      <button class="btn-confirm btn-danger" onclick="doDelete()">מחיקה</button>
    </div>
  `;
  document.getElementById('modal-overlay').classList.add('open');
}
function doDelete(){
  if(previewMode){ toast('פעולה לא זמינה במצב תצוגה'); return; }
  const {type, id} = pendingDelete;
  if(FIRESTORE_BACKED_TYPES.indexOf(type) !== -1 && firebaseReady){
    closeModal();
    db.collection(type).doc(id).delete()
      .then(()=>toast('הפריט נמחק'))
      .catch(err=>toast('שגיאה במחיקה: '+err.message));
    return;
  }
  appData[type] = appData[type].filter(x=>x.id!=id);
  closeModal();
  renderContent();
  toast('הפריט נמחק');
}

function adminPromoItemsUpload(){
  const count = Object.keys(appData.purchasingPromoItems||{}).length;
  return `
    <div class="card">
      <p style="font-size:12.5px;color:var(--text-secondary);margin:0 0 16px;">
        קובץ ברקודים ושמות מוצרים לכל קוד מבצע (JSON מוכן, מופק מפענוח חוברת
        המבצעים) — משמש את מסך הצ'ק-ליסט של הסניפים כדי להציג ברקוד ושם מוצר
        לכל פריט. קובץ חדש מחליף את הישן במלואו.
      </p>
      <div style="font-size:13px;color:var(--text-secondary);margin-bottom:14px;">
        כרגע במערכת: <b>${count}</b> ברקודים.
      </div>
      <input type="file" id="promo-items-input" accept=".json" style="display:none;" onchange="handlePromoItemsUpload(event)">
      <button class="btn-import" onclick="document.getElementById('promo-items-input').click()">📥 העלאת קובץ פריטי מבצע (JSON)</button>
      <button class="icon-btn" style="width:auto;padding:8px 14px;font-size:12.5px;margin-inline-start:8px;color:var(--critical,#d03b3b);" onclick="resetPromoItems()">🗑️ איפוס פריטי מבצע (מחיקת הכל)</button>
      <div id="promo-items-status" style="margin-top:12px;font-size:13px;"></div>
    </div>
  `;
}

function resetPromoItems(){
  if(!confirm('למחוק את כל פריטי המבצע הקיימים? הפעולה בלתי הפיכה - תצטרכו להעלות קובץ JSON מחדש.')) return;
  const statusEl = document.getElementById('promo-items-status');
  if(statusEl) statusEl.textContent = 'מוחק פריטי מבצע...';
  db.collection('purchasingPromoItems').get().then(function(snap){
    const delBatches = [];
    let batch = db.batch(); let n=0;
    snap.forEach(function(doc){
      batch.delete(doc.ref); n++;
      if(n===450){ delBatches.push(batch); batch = db.batch(); n=0; }
    });
    if(n>0) delBatches.push(batch);
    return Promise.all(delBatches.map(b=>b.commit()));
  }).then(function(){
    if(statusEl) statusEl.textContent = 'כל פריטי המבצע נמחקו.';
  }).catch(function(err){
    if(statusEl) statusEl.textContent = 'שגיאה במחיקה: ' + err.message;
  });
}

/* ייבוא פריטי מבצע - קובץ JSON קטן {items:{ברקוד: {code,name,dept,group}}}
   שמופק מפענוח חוברת המבצעים (ראו השיחה על פענוח PDF). מחליף לגמרי את
   הקולקציה purchasingPromoItems (לא promoProducts!). */
function handlePromoItemsUpload(evt){
  const file = evt.target.files[0];
  if(!file) return;
  const statusEl = document.getElementById('promo-items-status');
  if(statusEl) statusEl.textContent = 'קורא את קובץ ה-JSON...';
  const reader = new FileReader();
  reader.onload = function(e){
    let parsed;
    try{
      parsed = JSON.parse(e.target.result);
      if(!parsed || typeof parsed!=='object' || !parsed.items) throw new Error('מבנה קובץ לא תקין - חסר שדה items');
    }catch(err){
      if(statusEl) statusEl.textContent = 'שגיאה בקריאת הקובץ: ' + err.message;
      return;
    }
    const items = parsed.items;
    if(statusEl) statusEl.textContent = `נמחקים ${Object.keys(appData.purchasingPromoItems||{}).length} רשומות ישנות...`;
    db.collection('purchasingPromoItems').get().then(function(snap){
      const delBatches = [];
      let batch = db.batch(); let n=0;
      snap.forEach(function(doc){
        batch.delete(doc.ref); n++;
        if(n===450){ delBatches.push(batch); batch = db.batch(); n=0; }
      });
      if(n>0) delBatches.push(batch);
      return Promise.all(delBatches.map(b=>b.commit()));
    }).then(function(){
      const barcodes = Object.keys(items);
      if(statusEl) statusEl.textContent = `כותב ${barcodes.length} פריטים חדשים...`;
      const writeBatches = [];
      let batch = db.batch(); let n=0;
      barcodes.forEach(function(barcode){
        const it = items[barcode];
        const ref = db.collection('purchasingPromoItems').doc(barcode);
        batch.set(ref, {
          code: it.code||null, name: it.name||null, dept: it.dept||null, group: it.group||null, supplier: it.supplier||null,
          updatedAt: firebase.firestore.FieldValue.serverTimestamp()
        });
        n++;
        if(n===450){ writeBatches.push(batch); batch = db.batch(); n=0; }
      });
      if(n>0) writeBatches.push(batch);
      return Promise.all(writeBatches.map(b=>b.commit()));
    }).then(function(){
      if(statusEl) statusEl.textContent = `הועלו ${Object.keys(items).length} פריטים בהצלחה.`;
    }).catch(function(err){
      if(statusEl) statusEl.textContent = 'שגיאה בכתיבה: ' + err.message;
    });
  };
  reader.readAsText(file);
}
