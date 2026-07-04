import html2canvas from 'html2canvas';
// Build a schedule for `store` that also includes home employees' shifts done in OTHER stores (déplacements)
function buildMergedSched(store, employees, schedules, currentYear, currentWeek, allStores) {
  const base = { ...(schedules[`${store.id}_${currentYear}_W${currentWeek}`] || {}) };
  const wt = ['work','communication','meeting','school'];
  const homeEmps = employees.filter(e => e.storeId === store.id);
  const stores = allStores || [];
  homeEmps.forEach(emp => {
    for (let di=0; di<7; di++) {
      const key = `${emp.id}_${di}`;
      const here = base[key];
      // If the home cell itself is a displacement marker, resolve its store name
      if (here && here._away) {
        const tgt = (stores||[]).find(s => s.id === here._awayStoreId);
        if (tgt) { base[key] = { ...here, _awayStore: tgt.name, _awayColor: tgt.color }; }
        else if (!here._awayStore) { base[key] = { ...here }; delete base[key]._away; } // unknown target → drop badge
        continue;
      }
      if (here && wt.includes(here.type)) continue; // already working here
      for (const s of stores) {
        if (s.id === store.id) continue;
        const other = schedules[`${s.id}_${currentYear}_W${currentWeek}`] || {};
        const sh = other[key];
        if (sh && wt.includes(sh.type)) { base[key] = { ...sh, _away:true, _awayStore:s.name, _awayColor:s.color }; break; }
      }
    }
  });
  return base;
}
function calcH(s,e,b){
  try{const[sh,sm]=s.split(':').map(Number),[eh,em]=e.split(':').map(Number);
  const d=(eh*60+em)-(sh*60+sm);if(d<=0)return 0;
  return Math.max(0,parseFloat(((d-Math.round((b||0)*60))/60).toFixed(2)));}catch{return 0;}
}
function mainHours(sh){ if(!sh||!sh.startTime||!sh.endTime)return 0; return calcH(sh.startTime,sh.endTime,sh.breakH||0); }
function splitHours(sh){ if(!sh||!sh.split||!sh.split.startTime||!sh.split.endTime)return 0; return calcH(sh.split.startTime,sh.split.endTime,sh.split.breakH||0); }
function fmtH(decimalHours){
  if(decimalHours==null||isNaN(decimalHours)) return '0h';
  const totalMin=Math.round(decimalHours*60);
  const h=Math.floor(totalMin/60), m=totalMin%60;
  return m===0 ? `${h}h` : `${h}h${String(m).padStart(2,'0')}`;
}

export async function exportToPDF({ store, employees, schedules, weekDates, shiftTypes, currentWeek, currentYear, logoDataUrl, allStores, getContractH }) {

  const sched = buildMergedSched(store, employees, schedules, currentYear, currentWeek, allStores);
  const storeColor = store.color || '#00C9B1';
  const startDate = weekDates[0].date.toLocaleDateString('fr-FR',{day:'numeric',month:'long',year:'numeric'});
  const endDate   = weekDates[6].date.toLocaleDateString('fr-FR',{day:'numeric',month:'long',year:'numeric'});

  const stMap = {};
  shiftTypes.forEach(st => { stMap[st.id] = st; });
  const workTypes = ['work','communication','meeting','school'];

  const rows = employees.map(emp => {
    let totalH = 0;
    const cells = weekDates.map((wd, di) => {
      const sh = sched[`${emp.id}_${di}`];
      if (!sh) return { empty:true, isSun:wd.date.getDay()===0 };
      const st = stMap[sh.type] || { label:sh.type, color:'#6366F1', bgColor:'#EEF2FF' };
      const st2 = sh.split ? (stMap[sh.split.type]||{label:sh.split.type,color:'#F97316',bgColor:'#FFF3E0'}) : null;
      if (workTypes.includes(sh.type)) totalH += mainHours(sh);
      if (sh.split && workTypes.includes(sh.split.type)) totalH += splitHours(sh);
      if (sh.type==='holiday') totalH += (Number(sh.hours)||7);
      return { sh, st, st2, isSun:wd.date.getDay()===0 };
    });
    const diff = totalH - (getContractH ? getContractH(emp) : (emp.contractHours||35));
    return { emp, cells, totalH, diff };
  });

  function cellHTML(cell) {
    if (cell.empty) {
      return `<td class="sc${cell.isSun?' sun':''}"><div class="empty">—</div></td>`;
    }
    const { sh, st, st2, isSun } = cell;
    return `<td class="sc${isSun?' sun':''}">
      <div class="pill" style="background:${st.bgColor};border-color:${st.color}44">
        ${sh._away && sh._awayStore ? `<span style="display:inline-block;font-size:9px;font-weight:800;color:#fff;background:${sh._awayColor||st.color};border-radius:5px;padding:1px 6px;margin-bottom:2px;">✈ ${sh._awayStore}</span>` : ''}
        <span class="lbl" style="color:${st.color}">${st.label}</span>
        ${sh.startTime ? `<span class="tm" style="color:${st.color}">${sh.startTime}–${sh.endTime}</span>` : ''}
        ${(sh.hours||0) > 0 ? `<span class="hr" style="color:${st.color}">${fmtH(mainHours(sh))}</span>` : ''}
        ${st2 ? `<div class="sep" style="background:${st.color}"></div>
          <span class="lbl" style="color:${st2.color};font-size:9px">${st2.label}</span>
          ${sh.split?.startTime ? `<span class="tm" style="color:${st2.color}">${sh.split.startTime}–${sh.split.endTime}</span>` : ''}
          ${(sh.split?.hours||0) > 0 ? `<span class="hr" style="color:${st2.color}">${fmtH(splitHours(sh))}</span>` : ''}` : ''}
      </div>
    </td>`;
  }

  const html = `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="UTF-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>Planning ${store.name} S${currentWeek}</title>
<style>
*{box-sizing:border-box;margin:0;padding:0}

/* ════ SCREEN ════ */
html,body{
  width:100%;min-height:100vh;
  font-family:'Segoe UI',Arial,sans-serif;
  background:#DDE3E8;
  -webkit-print-color-adjust:exact;
  print-color-adjust:exact;
}
body{
  display:flex;
  flex-direction:column;
  align-items:center;
  padding:20px;
  gap:14px;
}

/* Boutons */
.toolbar{
  display:flex;gap:10px;
  width:100%;max-width:1200px;
  justify-content:flex-end;
}
.btn{
  padding:10px 22px;border-radius:9px;border:none;cursor:pointer;
  font-size:14px;font-weight:700;font-family:inherit;
  display:inline-flex;align-items:center;gap:7px;
}
.b-print{background:#fff;color:#1B2A3B;border:1.5px solid #CBD5E0}
.b-pdf{background:${storeColor};color:#fff;box-shadow:0 3px 12px ${storeColor}55}
.toolbar-hint{text-align:center;font-size:12px;color:#7A8A99;margin:8px 0 0;}

/* Carte PDF */
.page{
  width:100%;
  max-width:1200px;
  background:#fff;
  border-radius:14px;
  overflow:hidden;
  box-shadow:0 6px 32px rgba(0,0,0,.18);
  display:flex;
  flex-direction:column;
}

/* Header */
.hdr{
  background:${storeColor};
  padding:20px 28px;
  display:flex;align-items:center;justify-content:space-between;
  flex-shrink:0;
}
.hdr-left{display:flex;align-items:center;gap:16px}
.logo-box{background:rgba(255,255,255,.2);border-radius:9px;padding:6px 10px}
.logo-box img{height:36px;object-fit:contain;display:block}
.store-name{font-size:20px;font-weight:800;color:#fff;text-transform:uppercase;letter-spacing:-.3px}
.store-sub{font-size:12px;color:rgba(255,255,255,.8);margin-top:2px}
.week-box{text-align:right;color:#fff}
.week-num{font-size:36px;font-weight:900;line-height:1;letter-spacing:-2px}
.week-dates{font-size:11px;opacity:.8;margin-top:2px}

/* Table */
.tbl-wrap{flex:1;overflow-x:auto}
table{width:100%;border-collapse:collapse;table-layout:fixed;min-width:700px}
thead th{
  background:#F4F7F9;
  padding:10px 5px;
  font-size:11px;font-weight:700;color:#607D8B;
  text-transform:uppercase;letter-spacing:.04em;
  border-bottom:2px solid #E2EBF0;
  text-align:center;
}
thead th.emp-th{text-align:left;padding-left:16px;width:160px}
thead th.tot-th{width:80px}
.dn{font-size:13px;font-weight:800;color:#1B2A3B}
.dd{font-size:10px;color:#9EBBCA;margin-top:1px}
thead th.sun-th .dn{color:#C8002B}

tbody tr{border-bottom:1px solid #F0F5F7}
tbody tr:nth-child(even) td{background:#FAFCFC}

/* Employee cell */
.ec{padding:10px 16px;vertical-align:middle}
.av{
  width:32px;height:32px;border-radius:50%;
  display:inline-flex;align-items:center;justify-content:center;
  font-weight:800;color:#fff;font-size:13px;flex-shrink:0;
  margin-right:9px;vertical-align:middle;
}
.en{font-weight:700;font-size:13px;color:#1B2A3B;vertical-align:middle}
.es{font-size:10px;color:#9EBBCA;text-transform:capitalize;display:block;margin-top:1px}

/* Shift cells */
.sc{padding:4px 3px;vertical-align:middle}
.sun{background:#FFF8F8!important}
.empty{
  min-height:50px;border-radius:7px;border:1.5px dashed #E2EBF0;
  display:flex;align-items:center;justify-content:center;
  color:#D0DDE5;font-size:14px;
}
.sun .empty{border-color:#FFCDD2}
.pill{
  border-radius:7px;border:1.5px solid transparent;
  padding:5px 3px;min-height:50px;
  display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px;
}
.lbl{font-weight:700;font-size:11px;text-align:center}
.tm{font-size:10px;opacity:.85;text-align:center}
.hr{font-size:10px;opacity:.7;text-align:center}
.sep{width:55%;height:1px;opacity:.3;margin:2px auto}

/* Total */
.tot{padding:8px 10px;text-align:center;vertical-align:middle}
.tot-h{font-size:16px;font-weight:800;line-height:1}
.tot-d{font-size:10px;font-weight:700;margin-top:2px}
.c-ok{color:#00A896}.c-over{color:#C8002B}.c-under{color:#9EBBCA}

/* Legend */
.leg{
  padding:10px 20px;border-top:1.5px solid #F0F5F7;
  display:flex;flex-wrap:wrap;gap:12px;
  background:#FAFCFC;
}
.li{display:flex;align-items:center;gap:5px;font-size:11px;font-weight:600}
.ld{width:8px;height:8px;border-radius:50%}

/* Footer */
.ftr{
  padding:8px 20px;border-top:1px solid #F0F5F7;
  display:flex;justify-content:space-between;
  font-size:10px;color:#9EBBCA;
}

/* ════ PRINT ════ */
@media print{
  body{
    display:block;
    background:#fff;
    padding:0;margin:0;
  }
  .toolbar{display:none!important}
  .toolbar-hint,.no-print{display:none!important}
  .page{
    width:100%;max-width:none;
    border-radius:0;box-shadow:none;
    height:100%;
  }
  @page{size:A4 landscape;margin:5mm}
}
</style>
</head>
<body>

<div class="toolbar">
  <button class="btn b-print" onclick="window.print()">🖨️ Imprimer</button>
  <button class="btn b-pdf" onclick="window.print()">📄 Sauvegarder en PDF</button>
</div>
<div class="toolbar-hint no-print">Pour sauvegarder en PDF : dans la fenêtre d'impression, choisissez « Enregistrer au format PDF » comme imprimante.</div>

<div class="page">
  <div class="hdr">
    <div class="hdr-left">
      ${logoDataUrl ? `<div class="logo-box"><img src="${logoDataUrl}" alt=""/></div>` : ''}
      <div>
        <div class="store-name">${store.name}</div>
        <div class="store-sub">Planning des horaires · Semaine ${currentWeek} · ${currentYear}</div>
      </div>
    </div>
    <div class="week-box">
      <div class="week-num">S${currentWeek}</div>
      <div class="week-dates">${startDate}<br/>→ ${endDate}</div>
    </div>
  </div>

  <div class="tbl-wrap">
    <table>
      <thead>
        <tr>
          <th class="emp-th">Employé</th>
          ${weekDates.map(wd => `
            <th class="${wd.date.getDay()===0?'sun-th':''}">
              <div class="dn">${wd.day.slice(0,3)}</div>
              <div class="dd">${wd.date.toLocaleDateString('fr-FR',{day:'numeric',month:'short'})}</div>
            </th>`).join('')}
          <th class="tot-th">Total</th>
        </tr>
      </thead>
      <tbody>
        ${rows.map(({emp,cells,totalH,diff,isVisitor,homeStore}) => `
          <tr${isVisitor?' style="background:#FFFDF0;"':''}>
            <td class="ec">
              <span class="av" style="background:${emp.color||storeColor}">${emp.name[0]}</span>
              <span class="en">${emp.name}${isVisitor?`<span style="margin-left:6px;font-size:10px;font-weight:700;color:${homeStore?.color||'#B07D00'};background:${homeStore?.color||'#B07D00'}1A;border:1px solid ${homeStore?.color||'#B07D00'}55;border-radius:5px;padding:1px 6px;white-space:nowrap;">✈ ${homeStore?.name||'renfort'}</span>`:''}<span class="es">${emp.role} · ${emp.contractHours}h/Sem</span></span>
            </td>
            ${cells.map(c => cellHTML(c)).join('')}
            <td class="tot">
              <div class="tot-h ${Math.abs(diff)<0.2?'c-ok':diff>0?'c-over':'c-under'}">${fmtH(totalH)}</div>
              <div class="tot-d ${Math.abs(diff)<0.2?'c-ok':diff>0?'c-over':'c-under'}">${diff>0?'+':diff<0?'-':''}${fmtH(Math.abs(diff))}</div>
            </td>
          </tr>`).join('')}
      </tbody>
    </table>
  </div>

  <div class="leg">
    ${shiftTypes.map(st => `
      <div class="li">
        <div class="ld" style="background:${st.color}"></div>
        <span style="color:${st.color}">${st.label}</span>
      </div>`).join('')}
  </div>

  <div class="ftr">
    <span>Care Planning · ${store.name}</span>
    <span>Généré le ${new Date().toLocaleDateString('fr-FR',{weekday:'long',day:'numeric',month:'long',year:'numeric'})}</span>
  </div>
</div>

</body>
</html>`;

  const blob = new Blob([html], { type:'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  window.open(url, '_blank');
  setTimeout(() => URL.revokeObjectURL(url), 120000);
}

// ── ALL-STORES PLANNING PDF (dirigeants) — one store per page ──
export async function exportAllStoresPlanningPDF({ stores, employees, schedules, weekDates, shiftTypes, currentWeek, currentYear, logoDataUrl, getContractH }) {
  const stMap = {}; shiftTypes.forEach(st => { stMap[st.id] = st; });
  const workTypes = ['work','communication','meeting','school'];
  const startDate = weekDates[0].date.toLocaleDateString('fr-FR',{day:'numeric',month:'long',year:'numeric'});
  const endDate   = weekDates[6].date.toLocaleDateString('fr-FR',{day:'numeric',month:'long',year:'numeric'});

  function cellHTML(cell) {
    if (cell.empty) return `<td class="sc${cell.isSun?' sun':''}"><div class="empty">—</div></td>`;
    const { sh, st, st2, isSun } = cell;
    return `<td class="sc${isSun?' sun':''}">
      <div class="pill" style="background:${st.bgColor};border-color:${st.color}44">
        ${sh._away && sh._awayStore ? `<span style="display:inline-block;font-size:9px;font-weight:800;color:#fff;background:${sh._awayColor||st.color};border-radius:5px;padding:1px 6px;margin-bottom:2px;">✈ ${sh._awayStore}</span>` : ''}
        <span class="lbl" style="color:${st.color}">${st.label}</span>
        ${sh.startTime ? `<span class="tm" style="color:${st.color}">${sh.startTime}–${sh.endTime}</span>` : ''}
        ${(sh.hours||0) > 0 ? `<span class="hr" style="color:${st.color}">${fmtH(mainHours(sh))}</span>` : ''}
        ${st2 ? `<div class="sep" style="background:${st.color}"></div>
          <span class="lbl" style="color:${st2.color};font-size:9px">${st2.label}</span>
          ${sh.split?.startTime ? `<span class="tm" style="color:${st2.color}">${sh.split.startTime}–${sh.split.endTime}</span>` : ''}
          ${(sh.split?.hours||0) > 0 ? `<span class="hr" style="color:${st2.color}">${fmtH(splitHours(sh))}</span>` : ''}` : ''}
      </div>
    </td>`;
  }

  function storePageHTML(store, idx) {
    const storeColor = store.color || '#00C9B1';
    const sched = buildMergedSched(store, employees, schedules, currentYear, currentWeek, stores);
    // Employees of this store + visitors displaced INTO this store
    const homeEmps = employees.filter(e => e.storeId === store.id);
    const visitorIds = new Set();
    Object.keys(sched).forEach(k => {
      const empId = k.split('_')[0];
      if (!homeEmps.find(e => e.id === empId)) visitorIds.add(empId);
    });
    const visitors = employees.filter(e => visitorIds.has(e.id) && e.storeId !== store.id);
    const allEmps = [...homeEmps, ...visitors];

    const rows = allEmps.map(emp => {
      let totalH = 0;
      const isVisitor = emp.storeId !== store.id;
      const homeStore = isVisitor ? stores.find(s => s.id === emp.storeId) : null;
      const cells = weekDates.map((wd, di) => {
        const sh = sched[`${emp.id}_${di}`];
        if (!sh) return { empty:true, isSun:wd.date.getDay()===0 };
        const st = stMap[sh.type] || { label:sh.type, color:'#6366F1', bgColor:'#EEF2FF' };
        const st2 = sh.split ? (stMap[sh.split.type]||{label:sh.split.type,color:'#F97316',bgColor:'#FFF3E0'}) : null;
        if (workTypes.includes(sh.type)) totalH += mainHours(sh);
        if (sh.split && workTypes.includes(sh.split.type)) totalH += splitHours(sh);
        if (sh.type==='holiday') totalH += (Number(sh.hours)||7);
        return { sh, st, st2, isSun:wd.date.getDay()===0 };
      });
      const diff = totalH - (getContractH ? getContractH(emp) : (emp.contractHours||35));
      return { emp, cells, totalH, diff, isVisitor, homeStore };
    });

    return `<div class="page" style="page-break-before:${idx===0?'auto':'always'};">
      <div class="hdr">
        <div class="hdr-left">
          ${logoDataUrl ? `<div class="logo-box"><img src="${logoDataUrl}" alt=""/></div>` : ''}
          <div>
            <div class="store-name" style="color:${storeColor}">${store.name}</div>
            <div class="store-sub">Planning des horaires · Semaine ${currentWeek} · ${currentYear}</div>
          </div>
        </div>
        <div class="week-box" style="background:${storeColor}">
          <div class="week-num">S${currentWeek}</div>
          <div class="week-dates">${startDate}<br/>→ ${endDate}</div>
        </div>
      </div>
      <div class="tbl-wrap">
        <table>
          <thead>
            <tr>
              <th class="emp-th">Employé</th>
              ${weekDates.map(wd => `<th class="${wd.date.getDay()===0?'sun-th':''}"><div class="dn">${wd.day.slice(0,3)}</div><div class="dd">${wd.date.toLocaleDateString('fr-FR',{day:'numeric',month:'short'})}</div></th>`).join('')}
              <th class="tot-th">Total</th>
            </tr>
          </thead>
          <tbody>
            ${rows.length===0 ? `<tr><td colspan="9" style="padding:24px;text-align:center;color:#8A9AA8;">Aucun employé planifié cette semaine.</td></tr>` :
            rows.map(({emp,cells,totalH,diff,isVisitor,homeStore}) => `
              <tr${isVisitor?' style="background:#FFFDF0;"':''}>
                <td class="ec">
                  <span class="av" style="background:${emp.color||storeColor}">${emp.name[0]}</span>
                  <span class="en">${emp.name}${isVisitor?`<span style="margin-left:6px;font-size:10px;font-weight:700;color:${homeStore?.color||'#B07D00'};background:${homeStore?.color||'#B07D00'}1A;border:1px solid ${homeStore?.color||'#B07D00'}55;border-radius:5px;padding:1px 6px;white-space:nowrap;">✈ ${homeStore?.name||'renfort'}</span>`:''}<span class="es">${emp.role} · ${emp.contractHours}h/Sem</span></span>
                </td>
                ${cells.map(c => cellHTML(c)).join('')}
                <td class="tot">
                  <div class="tot-h ${Math.abs(diff)<0.2?'c-ok':diff>0?'c-over':'c-under'}">${fmtH(totalH)}</div>
                  <div class="tot-d ${Math.abs(diff)<0.2?'c-ok':diff>0?'c-over':'c-under'}">${diff>0?'+':diff<0?'-':''}${fmtH(Math.abs(diff))}</div>
                </td>
              </tr>`).join('')}
          </tbody>
        </table>
      </div>
      <div class="leg">
        ${shiftTypes.map(st => `<div class="li"><div class="ld" style="background:${st.color}"></div><span style="color:${st.color}">${st.label}</span></div>`).join('')}
      </div>
      <div class="ftr">
        <span>Care Planning · ${store.name}</span>
        <span>Généré le ${new Date().toLocaleDateString('fr-FR',{weekday:'long',day:'numeric',month:'long',year:'numeric'})}</span>
      </div>
    </div>`;
  }

  const pagesHTML = stores.map((s, i) => storePageHTML(s, i)).join('');

  const html = `<!DOCTYPE html>
<html lang="fr"><head><meta charset="UTF-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>Planning toutes boutiques S${currentWeek}</title>
<style>
*{box-sizing:border-box;margin:0;padding:0}
html,body{width:100%;font-family:'Segoe UI',Arial,sans-serif;background:#DDE3E8;-webkit-print-color-adjust:exact;print-color-adjust:exact;}
body{display:flex;flex-direction:column;align-items:center;padding:20px;gap:14px;}
.toolbar{display:flex;gap:10px;width:100%;max-width:1200px;justify-content:flex-end;}
.btn{padding:10px 18px;border:none;border-radius:9px;font-weight:700;font-size:14px;cursor:pointer;color:#fff;}
.b-print{background:#5B6B7A}.b-pdf{background:#00A896}
.toolbar-hint{width:100%;max-width:1200px;font-size:13px;color:#5A6B78;text-align:right;}
.page{width:100%;max-width:1200px;background:#fff;border-radius:14px;box-shadow:0 8px 30px rgba(0,0,0,.12);padding:26px 28px;margin-bottom:16px;}
.hdr{display:flex;justify-content:space-between;align-items:center;margin-bottom:18px;padding-bottom:16px;border-bottom:2px solid #EEF2F5;}
.hdr-left{display:flex;align-items:center;gap:14px;}
.logo-box{height:44px;}.logo-box img{height:44px;object-fit:contain;}
.store-name{font-size:26px;font-weight:800;}
.store-sub{font-size:13px;color:#5A6B78;margin-top:2px;}
.week-box{color:#fff;border-radius:12px;padding:8px 16px;text-align:center;}
.week-num{font-size:20px;font-weight:800;}
.week-dates{font-size:10px;opacity:.92;line-height:1.3;margin-top:2px;}
.tbl-wrap{overflow-x:auto;}
table{width:100%;border-collapse:separate;border-spacing:3px;}
th{padding:7px 4px;font-size:11px;font-weight:700;color:#5A6B78;text-align:center;}
.emp-th{text-align:left;padding-left:8px;min-width:150px;}
.sun-th{color:#C8002B;}
.tot-th{color:#00A896;}
td{vertical-align:middle;}
.ec{display:flex;align-items:center;gap:8px;padding:6px 8px;}
.av{width:28px;height:28px;border-radius:50%;color:#fff;display:flex;align-items:center;justify-content:center;font-size:13px;font-weight:700;flex-shrink:0;}
.en{font-size:13px;font-weight:700;display:flex;flex-direction:column;}
.es{font-size:10px;font-weight:500;color:#8A9AA8;}
.sc{padding:0;}.sc.sun{opacity:.6;}
.pill{border:1.5px solid;border-radius:9px;padding:5px 3px;display:flex;flex-direction:column;align-items:center;gap:1px;min-height:38px;justify-content:center;}
.pill .lbl{font-size:10px;font-weight:700;}
.pill .tm{font-size:9.5px;font-weight:600;}
.pill .hr{font-size:10px;font-weight:800;}
.empty{color:#C8D2DA;font-size:14px;text-align:center;}
.sep{width:70%;height:1px;margin:2px 0;opacity:.3;}
.tot{text-align:center;}
.tot-h{font-size:14px;font-weight:800;}
.tot-d{font-size:10px;font-weight:700;}
.c-ok{color:#1A8A42;}.c-over{color:#B05A00;}.c-under{color:#C8002B;}
.leg{display:flex;flex-wrap:wrap;gap:12px;margin-top:16px;padding-top:14px;border-top:1px solid #EEF2F5;}
.li{display:flex;align-items:center;gap:5px;font-size:11px;font-weight:600;}
.ld{width:12px;height:12px;border-radius:3px;}
.ftr{display:flex;justify-content:space-between;margin-top:14px;font-size:11px;color:#8A9AA8;}
@media print{
  body{display:block;background:#fff;padding:0;margin:0;}
  .toolbar,.toolbar-hint,.no-print{display:none!important;}
  .page{width:100%;max-width:none;border-radius:0;box-shadow:none;margin:0;padding:8mm;}
  @page{size:A4 landscape;margin:5mm;}
}
</style></head>
<body>
<div class="toolbar no-print">
  <button class="btn b-print" onclick="window.print()">🖨️ Imprimer</button>
  <button class="btn b-pdf" onclick="window.print()">📄 Sauvegarder en PDF</button>
</div>
<div class="toolbar-hint no-print">Toutes les boutiques · une par page. Pour le PDF : dans la fenêtre d'impression, choisissez « Enregistrer au format PDF ».</div>
${pagesHTML}
</body></html>`;

  const blob = new Blob([html], { type:'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  window.open(url, '_blank');
  setTimeout(() => URL.revokeObjectURL(url), 120000);
}

export async function exportToNotion({ store, employees, schedules, weekDates, shiftTypes, currentWeek, currentYear, logoDataUrl, allStores, getContractH }) {
  const sched = buildMergedSched(store, employees, schedules, currentYear, currentWeek, allStores);
  const storeColor = store.color || '#00C9B1';
  const workTypes = ['work','communication','meeting','school'];
  const stMap = {};
  shiftTypes.forEach(st => { stMap[st.id] = st; });

  const startDate = weekDates[0].date.toLocaleDateString('fr-FR',{day:'numeric',month:'long'});
  const endDate   = weekDates[6].date.toLocaleDateString('fr-FR',{day:'numeric',month:'long',year:'numeric'});

  // Build rows
  const rows = employees.map(emp => {
    let totalH = 0;
    const cells = weekDates.map((wd, di) => {
      const sh = sched[`${emp.id}_${di}`];
      if (!sh) return { empty:true, isSun:wd.date.getDay()===0 };
      const st = stMap[sh.type] || { label:sh.type, color:'#6366F1', bgColor:'#EEF2FF' };
      const st2 = sh.split ? (stMap[sh.split.type]||{label:sh.split.type,color:'#F97316',bgColor:'#FFF3E0'}) : null;
      if (workTypes.includes(sh.type)) totalH += mainHours(sh);
      if (sh.split && workTypes.includes(sh.split.type)) totalH += splitHours(sh);
      if (sh.type==='holiday') totalH += (Number(sh.hours)||7);
      return { sh, st, st2, isSun:wd.date.getDay()===0 };
    });
    const diff = totalH - (getContractH ? getContractH(emp) : (emp.contractHours||35));
    const isVisitor = emp.storeId !== store.id;
    const homeStore = isVisitor && allStores ? allStores.find(s=>s.id===emp.storeId) : null;
    return { emp, cells, totalH, diff, isVisitor, homeStore };
  });

  // Build an off-screen styled DOM node
  const node = document.createElement('div');
  node.style.cssText = `position:fixed;left:-99999px;top:0;width:1280px;background:#fff;font-family:'Segoe UI',Arial,sans-serif;`;

  const cellInner = (cell) => {
    if (cell.empty) return `<div style="min-height:54px;border-radius:9px;border:1.5px dashed #E2EBF0;display:flex;align-items:center;justify-content:center;color:#D0DDE5;font-size:18px;background:${cell.isSun?'#FFF7F7':'#FAFCFC'}">—</div>`;
    const { sh, st, st2 } = cell;
    return `<div style="border-radius:9px;border:1.5px solid ${st.color}40;background:${st.bgColor};padding:8px 6px;min-height:54px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;">
      ${sh._away && sh._awayStore?`<span style="font-size:9px;font-weight:800;color:#fff;background:${sh._awayColor||st.color};border-radius:5px;padding:1px 6px;margin-bottom:1px;">✈ ${sh._awayStore}</span>`:''}
      <span style="font-weight:700;font-size:12px;color:${st.color}">${st.label}</span>
      ${sh.startTime?`<span style="font-size:11px;color:${st.color};opacity:.9">${sh.startTime}–${sh.endTime}</span>`:''}
      ${mainHours(sh)>0?`<span style="font-size:11px;color:${st.color};opacity:.7">${fmtH(mainHours(sh))}</span>`:''}
      ${st2&&sh.split?`<div style="width:60%;height:1px;background:${st.color};opacity:.3;margin:2px 0"></div>
        <span style="font-weight:700;font-size:10px;color:${st2.color}">${st2.label}</span>
        ${sh.split.startTime?`<span style="font-size:9px;color:${st2.color};opacity:.85">${sh.split.startTime}–${sh.split.endTime}</span>`:''}`:''}
    </div>`;
  };

  node.innerHTML = `
    <div style="border-radius:18px;overflow:hidden;border:1.5px solid #E2EBF0;box-shadow:0 8px 32px rgba(0,0,0,.08)">
      <div style="background:${storeColor};padding:24px 32px;display:flex;align-items:center;justify-content:space-between;">
        <div style="display:flex;align-items:center;gap:16px;">
          ${logoDataUrl?`<div style="background:rgba(255,255,255,.2);border-radius:10px;padding:8px 12px;"><img src="${logoDataUrl}" style="height:40px;display:block;object-fit:contain"/></div>`:''}
          <div>
            <div style="font-size:24px;font-weight:800;color:#fff;text-transform:uppercase;letter-spacing:-.3px;">${store.name}</div>
            <div style="font-size:14px;color:rgba(255,255,255,.85);margin-top:3px;">Planning des horaires · Semaine ${currentWeek} · ${currentYear}</div>
          </div>
        </div>
        <div style="text-align:right;color:#fff;">
          <div style="font-size:42px;font-weight:900;line-height:1;letter-spacing:-2px;">S${currentWeek}</div>
          <div style="font-size:12px;opacity:.85;margin-top:3px;">${startDate} → ${endDate}</div>
        </div>
      </div>
      <table style="width:100%;border-collapse:collapse;table-layout:fixed;background:#fff;">
        <thead>
          <tr style="background:#F4F7F9;">
            <th style="padding:14px 18px;text-align:left;font-size:12px;font-weight:700;color:#607D8B;text-transform:uppercase;letter-spacing:.05em;border-bottom:2px solid #E2EBF0;width:180px;">Employé</th>
            ${weekDates.map(wd=>`<th style="padding:14px 6px;text-align:center;font-size:12px;font-weight:700;color:#607D8B;text-transform:uppercase;border-bottom:2px solid #E2EBF0;">
              <div style="font-size:14px;font-weight:800;color:${wd.date.getDay()===0?'#C8002B':'#1B2A3B'}">${wd.day.slice(0,3)}</div>
              <div style="font-size:11px;color:#9EBBCA;margin-top:2px;">${wd.date.toLocaleDateString('fr-FR',{day:'numeric',month:'short'})}</div>
            </th>`).join('')}
            <th style="padding:14px 10px;text-align:center;font-size:12px;font-weight:700;color:#607D8B;text-transform:uppercase;border-bottom:2px solid #E2EBF0;width:90px;">Total</th>
          </tr>
        </thead>
        <tbody>
          ${rows.map(({emp,cells,totalH,diff,isVisitor,homeStore},ei)=>`
            <tr style="background:${isVisitor?'#FFFDF0':(ei%2===0?'#fff':'#FAFCFC')};border-bottom:1px solid #F0F5F7;">
              <td style="padding:12px 18px;">
                <div style="display:flex;align-items:center;gap:11px;">
                  <div style="width:38px;height:38px;border-radius:50%;background:${emp.color||storeColor};display:flex;align-items:center;justify-content:center;font-weight:800;color:#fff;font-size:16px;flex-shrink:0;">${emp.name[0]}</div>
                  <div>
                    <div style="font-weight:700;font-size:15px;color:#1B2A3B;display:flex;align-items:center;gap:6px;flex-wrap:wrap;">${emp.name}${isVisitor?`<span style="font-size:10px;font-weight:700;color:${homeStore?.color||'#B07D00'};background:${homeStore?.color||'#B07D00'}1A;border:1px solid ${homeStore?.color||'#B07D00'}55;border-radius:5px;padding:2px 7px;">✈ ${homeStore?.name||'renfort'}</span>`:''}</div>
                    <div style="font-size:12px;color:#9EBBCA;text-transform:capitalize;margin-top:1px;">${emp.role} · ${emp.contractHours}h</div>
                  </div>
                </div>
              </td>
              ${cells.map(cell=>`<td style="padding:5px 4px;${cell.isSun?'background:#FFF8F8;':''}">${cellInner(cell)}</td>`).join('')}
              <td style="padding:10px;text-align:center;">
                <div style="font-size:18px;font-weight:800;color:${Math.abs(diff)<0.1?'#00A896':diff>0?'#C8002B':'#9EBBCA'};font-variant-numeric:tabular-nums;">${fmtH(totalH)}</div>
                <div style="font-size:12px;font-weight:700;color:${Math.abs(diff)<0.1?'#00A896':diff>0?'#C8002B':'#1A8A42'};margin-top:2px;">${diff>0?'+':diff<0?'-':''}${fmtH(Math.abs(diff))}</div>
              </td>
            </tr>`).join('')}
        </tbody>
      </table>
      <div style="padding:14px 24px;background:#FAFCFC;border-top:1.5px solid #F0F5F7;display:flex;flex-wrap:wrap;gap:12px;align-items:center;">
        ${shiftTypes.map(st=>`<span style="display:inline-flex;align-items:center;gap:5px;font-size:12px;font-weight:600;color:${st.color};"><span style="width:9px;height:9px;border-radius:50%;background:${st.color};display:inline-block;"></span>${st.label}</span>`).join('')}
        <span style="margin-left:auto;font-size:11px;color:#9EBBCA;">Généré par Care Planning · ${new Date().toLocaleDateString('fr-FR')}</span>
      </div>
    </div>
  `;

  document.body.appendChild(node);

  try {
    const canvas = await html2canvas(node, { scale: 2, backgroundColor: '#ffffff', logging: false, useCORS: true });
    document.body.removeChild(node);

    // Try to copy to clipboard as PNG image
    canvas.toBlob(async (blob) => {
      try {
        if (navigator.clipboard && window.ClipboardItem) {
          await navigator.clipboard.write([ new ClipboardItem({ 'image/png': blob }) ]);
          alert('✅ Image du planning copiée ! Collez-la dans Notion (Ctrl+V / Cmd+V)');
        } else {
          throw new Error('Clipboard image not supported');
        }
      } catch (err) {
        // Fallback: download the PNG
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `planning-${store.name}-S${currentWeek}.png`;
        a.click();
        setTimeout(()=>URL.revokeObjectURL(url), 5000);
        alert('📥 Votre navigateur ne permet pas la copie d\'image. L\'image a été téléchargée — glissez-la dans Notion.');
      }
    }, 'image/png');
  } catch (err) {
    if (node.parentNode) document.body.removeChild(node);
    alert('Erreur génération image : ' + err.message);
  }
}

// ════════════════════════════════════════════════════════
//  PRIMES EXPORT
// ════════════════════════════════════════════════════════
const MONTHS_FR = ['Janvier','Février','Mars','Avril','Mai','Juin','Juillet','Août','Septembre','Octobre','Novembre','Décembre'];
const _eur = n => (Math.round((n+Number.EPSILON)*100)/100).toLocaleString('fr-FR',{minimumFractionDigits:2,maximumFractionDigits:2})+' €';
const _sum = arr => Array.isArray(arr) ? arr.reduce((t,x)=>t+(Number(x)||0),0) : (Number(arr)||0);
const _UNIT = { smartphone:5, box:5, forfait999:10, forfait699:5, forfaitEngage:10, accessoire:1, extLow:3, extMid:4, extHigh:5 };
const _ASS = [16.90,15.90,10.90,6.90,3.90];
const _ITEMK = ['smartphone','box','forfait999','forfait699','forfaitEngage','accessoire','extLow','extMid','extHigh'];
function _addRate(m){ if(m<=0)return 0; if(m<=500)return .10; if(m<=1500)return .15; return .20; }
function _vBase(v){ let t=0; _ITEMK.forEach(k=>t+=(Number(v[k])||0)*_UNIT[k]); _ASS.forEach((a,i)=>t+=(Number(v['ass'+i])||0)*a); const am=_sum(v.addEntries); t+=am*_addRate(am); return t; }

// Build the prime data per store for a given month
function _pmWeekDates(wn, year) {
  const jan4 = new Date(year, 0, 4);
  const dow = jan4.getDay();
  const dtm = dow === 0 ? -6 : 1 - dow;
  const startW1 = new Date(jan4); startW1.setDate(jan4.getDate() + dtm);
  const ws = new Date(startW1); ws.setDate(startW1.getDate() + (wn - 1) * 7);
  return Array.from({ length: 7 }, (_, i) => { const d = new Date(ws); d.setDate(ws.getDate() + i); return d; });
}
function _empLeaveDays(leaveRequests, empId, year, month) {
  const days = new Set();
  (leaveRequests || []).filter(r => r.employeeId === empId && r.status === 'approved').forEach(req => {
    (req.weeks || []).forEach(w => {
      const wd = _pmWeekDates(w.week, w.year);
      (w.days || []).forEach(di => { const date = wd[di]; if (date && date.getMonth() === month && date.getFullYear() === year) days.add(date.getDate()); });
    });
  });
  return [...days].sort((a, b) => a - b);
}
function _empLateness(schedules, empId, year, month) {
  const entries = []; let total = 0;
  Object.entries(schedules || {}).forEach(([key, sched]) => {
    const m = key.match(/_(\d{4})_W(\d+)$/); if (!m) return;
    const kYear = parseInt(m[1]), wn = parseInt(m[2]);
    const wd = _pmWeekDates(wn, kYear);
    for (let di = 0; di < 7; di++) {
      const sh = sched[`${empId}_${di}`];
      if (!sh || !(sh.latenessMin > 0)) continue;
      const date = wd[di];
      if (date && date.getMonth() === month && date.getFullYear() === year) { entries.push({ date: date.getDate(), min: sh.latenessMin }); total += sh.latenessMin; }
    }
  });
  entries.sort((a,b)=>a.date-b.date);
  return { total, entries };
}
function _buildStorePrime(store, employees, sd, getOvertime, year, month, leaveRequests, schedules) {
  const storeMargin = _sum(sd.marginEntries);
  const p1 = Number(sd.palier1)||0, p2 = Number(sd.palier2)||0;
  const p2Invalid = !!sd.palier2Invalid;
  let pool=0, palier='Aucun palier';
  if(p2>0 && storeMargin>=p2 && !p2Invalid){ pool=storeMargin*0.03; palier='Palier 2 (3 %)'; }
  else if(p1>0 && storeMargin>=p1){ pool=storeMargin*0.015; palier=(p2Invalid&&p2>0&&storeMargin>=p2)?'Palier 2 invalidé → Palier 1 (1,5 %)':'Palier 1 (1,5 %)'; }
  const vendeurs = sd.vendeurs || {};
  const emps = employees.filter(e=>e.storeId===store.id && (e.role==='vendeur'||e.role==='manager'));
  const rows = emps.map(emp=>{
    const v = vendeurs[emp.id]||{};
    const base = _vBase(v);
    const share = pool*(Number(v.storeBonusPct)||0)/100;
    // Build detailed breakdown lines
    const detail = [];
    const itemLabels = { smartphone:'Smartphones', box:'Box', forfait999:'Forfaits 9,99', forfait699:'Forfaits 6,99', forfaitEngage:'Forfaits engagement', accessoire:'Accessoires', extLow:'Ext. < 500 €', extMid:'Ext. 500-1000 €', extHigh:'Ext. > 1000 €' };
    _ITEMK.forEach(k=>{ const q=Number(v[k])||0; if(q>0) detail.push({ label:itemLabels[k], qty:q, unit:_UNIT[k], sub:q*_UNIT[k] }); });
    _ASS.forEach((a,i)=>{ const q=Number(v['ass'+i])||0; if(q>0) detail.push({ label:'Assurance '+_eur(a), qty:q, unit:a, sub:q*a }); });
    const am=_sum(v.addEntries); if(am>0) detail.push({ label:'Ventes add. ('+(_addRate(am)*100)+'%)', qty:null, unit:null, sub:am*_addRate(am), note:_eur(am)+' de marge' });
    const autoOt = (getOvertime && year!=null && month!=null) ? getOvertime(emp.id, year, month) : 0;
    const overtime = parseFloat((autoOt + (Number(v.manualOvertime)||0)).toFixed(2));
    return { name:emp.name, role:emp.role, base, share, total:base+share, travel:Number(v.travel)||0, overtime, detail, sharePct:Number(v.storeBonusPct)||0,
      hasLateness:!!v.hasLateness, latenessNote:v.latenessNote||'', hasAbsence:!!v.hasAbsence, absenceNote:v.absenceNote||'',
      leaveDays:_empLeaveDays(leaveRequests, emp.id, year, month), lateness:_empLateness(schedules, emp.id, year, month) };
  });
  const totalPrimes = rows.reduce((t,r)=>t+r.total,0);
  const totalTravel = rows.reduce((t,r)=>t+r.travel,0);
  const totalOvertime = rows.reduce((t,r)=>t+(r.overtime||0),0);
  const lastYearMargin = Number(sd.lastYearMargin)||0;
  const evolPct = lastYearMargin>0 ? ((storeMargin-lastYearMargin)/lastYearMargin)*100 : null;
  const palier2Ack = sd.palier2Ack || {};
  return { storeMargin, pool, palier, rows, totalPrimes, totalTravel, totalOvertime, lastYearMargin, evolPct, palier2Ack };
}
function _fmtHrs(h){ const m=Math.round(h*60); const H=Math.floor(m/60); const M=m%60; return M===0?`${H}`:`${H}h${String(M).padStart(2,'0')}`; }

function _storeTableHTML(store, data) {
  const color = store.color || '#00C9B1';
  return `
  <div style="margin-bottom:26px;border-radius:16px;overflow:hidden;border:1.5px solid #E2EBF0;page-break-inside:avoid;">
    <div style="background:${color};padding:15px 22px;display:flex;align-items:center;justify-content:space-between;">
      <div style="font-size:19px;font-weight:800;color:#fff;">${store.name}</div>
      <div style="font-size:12px;color:#fff;opacity:.95;">${data.palier} · Enveloppe ${_eur(data.pool)} · Marge ${_eur(data.storeMargin)}</div>
      ${data.evolPct!=null?`<div style="font-size:13px;font-weight:800;margin-top:3px;color:${data.evolPct>0.5?'#9EF5C0':(data.evolPct<-0.5?'#FFC2CC':'#FFE08A')};">${data.evolPct>0?'+':''}${data.evolPct.toFixed(1)} % vs N-1 (${_eur(data.lastYearMargin)} → ${_eur(data.storeMargin)}) ${data.evolPct>0.5?'▲':(data.evolPct<-0.5?'▼':'●')}</div>`:''}
    </div>
    <div style="padding:6px 0;background:#fff;">
      ${data.rows.length===0 ? `<div style="padding:16px 22px;color:#9EBBCA;font-style:italic;">Aucun collaborateur</div>` : data.rows.map(r=>`
        <div style="padding:12px 22px;border-bottom:1px solid #EEF3F5;">
          <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:${r.detail.length?'8px':'0'};">
            <div style="font-size:15px;font-weight:700;">${r.name} <span style="font-size:11px;color:#9EBBCA;font-weight:500;">${r.role==='manager'?'· Manager':'· Vendeur'}</span></div>
            <div style="font-size:16px;font-weight:800;color:${color};">${_eur(r.total)}</div>
          </div>
          ${r.detail.length ? `<table style="width:100%;border-collapse:collapse;margin-bottom:4px;">
            ${r.detail.map(d=>`<tr>
              <td style="padding:3px 0;font-size:12px;color:#5A6B78;">${d.label}${d.note?` <span style="color:#9EBBCA;">(${d.note})</span>`:''}</td>
              <td style="padding:3px 8px;font-size:12px;color:#5A6B78;text-align:center;">${d.qty!=null?`${d.qty} × ${_eur(d.unit)}`:''}</td>
              <td style="padding:3px 0;font-size:12px;font-weight:600;text-align:right;">${_eur(d.sub)}</td>
            </tr>`).join('')}
          </table>` : ''}
          <div style="display:flex;justify-content:space-between;align-items:center;font-size:12px;color:#5A6B78;border-top:1px dashed #E2EBF0;padding-top:5px;">
            <span>Prime ventes ${_eur(r.base)} · Part magasin ${_eur(r.share)} (${r.sharePct}%)</span>
            <span style="font-size:16px;"><strong style="color:#1B2A3B;">Frais dépl. : ${_eur(r.travel)}</strong>${r.overtime>0?` · <strong style="color:#B05A00;">H. supp à payer : ${_fmtHrs(r.overtime)} h</strong>`:''}</span>
          </div>
          ${(r.hasLateness||r.hasAbsence||r.leaveDays.length>0||(r.lateness&&r.lateness.total>0))?`<div style="margin-top:6px;display:flex;gap:8px;flex-wrap:wrap;">
            ${(r.lateness&&r.lateness.total>0)?`<span style="background:#FFF0F2;color:#C8002B;border:1px solid #F5B5C0;border-radius:7px;padding:3px 10px;font-size:12px;font-weight:700;">⏰ Retards : ${r.lateness.total} min (${r.lateness.entries.map(e=>`${e.date}: ${e.min}min`).join(', ')})</span>`:''}
            ${r.hasLateness?`<span style="background:#FFF0F2;color:#C8002B;border:1px solid #F5B5C0;border-radius:7px;padding:3px 10px;font-size:12px;font-weight:700;">⏰ Retards${r.latenessNote?` : ${r.latenessNote}`:''}</span>`:''}
            ${r.hasAbsence?`<span style="background:#FFF7E0;color:#B05A00;border:1px solid #F5C96B;border-radius:7px;padding:3px 10px;font-size:12px;font-weight:700;">🚫 Absences${r.absenceNote?` : ${r.absenceNote}`:''}</span>`:''}
            ${r.leaveDays.length>0?`<span style="background:#F3F0FF;color:#7C3AED;border:1px solid #C4B5FD;border-radius:7px;padding:3px 10px;font-size:12px;font-weight:700;">🌴 Congés : ${r.leaveDays.length} j (${r.leaveDays.join(', ')})</span>`:''}
          </div>`:''}
        </div>`).join('')}
      <div style="padding:13px 22px;background:#F6FAFB;border-top:2px solid ${color}40;display:flex;justify-content:space-between;align-items:center;">
        <span style="font-size:14px;font-weight:800;">TOTAL ${store.name}</span>
        <span style="font-size:13px;color:#5A6B78;"><strong style="font-size:16px;color:#1B2A3B;">Frais : ${_eur(data.totalTravel)}</strong>${data.totalOvertime>0?` · <strong style="font-size:16px;color:#B05A00;">H. supp : ${_fmtHrs(data.totalOvertime)} h</strong>`:''} · <strong style="font-size:17px;color:${color};">Primes ${_eur(data.totalPrimes)}</strong></span>
      </div>
      <div style="margin-top:14px;background:#F3F0FF;border:1px solid #C4B5FD;border-radius:10px;padding:12px 14px;">
        <div style="font-size:12.5px;font-weight:800;color:#5B21B6;margin-bottom:5px;">Palier 2 validé uniquement si :</div>
        <div style="font-size:11.5px;color:#4C1D95;line-height:1.5;">Stock et SAV à jour (Notion) · Inventaire tournant sans écart · Avis Google positifs · Offre complémentaire à jour dans WIN · Propreté et assiduité</div>
        <div style="font-size:11.5px;color:#5B21B6;margin-top:7px;"><strong>Lu et approuvé :</strong> ${Object.keys(data.palier2Ack||{}).length ? Object.values(data.palier2Ack).map(a=>`✓ ${a.name}`).join(' · ') : '<em>Aucune validation ce mois</em>'}</div>
      </div>
    </div>
  </div>`;
}

export async function exportPrimesPDF({ storesData, month, year, scope, mode }) {
  const { default: jsPDF } = await import('jspdf');
  const title = scope === 'direction' ? 'Primes — Toutes les boutiques (Direction)' : `Primes — ${storesData[0]?.store.name||''}`;
  const grandTotal = storesData.reduce((t,sd)=>t+sd.data.totalPrimes,0);
  const grandTravel = storesData.reduce((t,sd)=>t+sd.data.totalTravel,0);
  const grandOvertime = storesData.reduce((t,sd)=>t+(sd.data.totalOvertime||0),0);

  const node = document.createElement('div');
  node.style.cssText = `position:fixed;left:-99999px;top:0;width:900px;background:#fff;font-family:'Segoe UI',Arial,sans-serif;padding:32px;color:#1B2A3B;`;
  node.innerHTML = `
    <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:22px;">
      <div>
        <div style="font-size:25px;font-weight:800;">${title}</div>
        <div style="font-size:15px;color:#5A6B78;">${MONTHS_FR[month]} ${year}</div>
      </div>
      <div style="text-align:right;">
        <div style="font-size:12px;color:#5A6B78;text-transform:uppercase;font-weight:700;">Total général primes</div>
        <div style="font-size:27px;font-weight:800;color:#00A896;">${_eur(grandTotal)}</div>
        <div style="font-size:13px;color:#5A6B78;"><strong style="font-size:16px;color:#1B2A3B;">Frais déplacement : ${_eur(grandTravel)}</strong>${grandOvertime>0?` · <strong style="font-size:16px;color:#B05A00;">H. supp à payer : ${_fmtHrs(grandOvertime)} h</strong>`:''}</div>
      </div>
    </div>
    ${storesData.map(sd=>_storeTableHTML(sd.store, sd.data)).join('')}
    <div style="margin-top:16px;text-align:right;font-size:11px;color:#9EBBCA;">Généré par Care Planning · ${new Date().toLocaleDateString('fr-FR',{weekday:'long',day:'numeric',month:'long',year:'numeric'})}</div>`;
  document.body.appendChild(node);

  try {
    const pdf = new jsPDF('p','mm','a4');
    const pw = pdf.internal.pageSize.getWidth();
    const ph = pdf.internal.pageSize.getHeight();
    const margin = 8;
    const imgW = pw - margin*2;
    document.body.removeChild(node); // we render store-by-store instead

    const renderNode = async (html) => {
      const n = document.createElement('div');
      n.style.cssText = `position:fixed;left:-99999px;top:0;width:900px;background:#fff;font-family:'Segoe UI',Arial,sans-serif;padding:32px;color:#1B2A3B;`;
      n.innerHTML = html;
      document.body.appendChild(n);
      const c = await html2canvas(n, { scale: 2, backgroundColor:'#ffffff', logging:false, useCORS:true });
      document.body.removeChild(n);
      return c;
    };

    const headerHTML = `
      <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:22px;">
        <div>
          <div style="font-size:25px;font-weight:800;">${title}</div>
          <div style="font-size:15px;color:#5A6B78;">${MONTHS_FR[month]} ${year}</div>
        </div>
        <div style="text-align:right;">
          <div style="font-size:12px;color:#5A6B78;text-transform:uppercase;font-weight:700;">Total général primes</div>
          <div style="font-size:27px;font-weight:800;color:#00A896;">${_eur(grandTotal)}</div>
          <div style="font-size:13px;color:#5A6B78;"><strong style="font-size:16px;color:#1B2A3B;">Frais déplacement : ${_eur(grandTravel)}</strong>${grandOvertime>0?` · <strong style="font-size:16px;color:#B05A00;">H. supp à payer : ${_fmtHrs(grandOvertime)} h</strong>`:''}</div>
        </div>
      </div>`;

    // One PDF page per store (no cut between stores)
    for (let i = 0; i < storesData.length; i++) {
      const sd = storesData[i];
      const html = (i === 0 ? headerHTML : '') + _storeTableHTML(sd.store, sd.data);
      const canvas = await renderNode(html);
      const img = canvas.toDataURL('image/png');
      const imgH = canvas.height * imgW / canvas.width;
      if (i > 0) pdf.addPage();
      if (imgH <= ph - margin*2) {
        pdf.addImage(img, 'PNG', margin, margin, imgW, imgH);
      } else {
        // Single store taller than a page: split only this store
        let heightLeft = imgH, position = margin;
        pdf.addImage(img, 'PNG', margin, position, imgW, imgH);
        heightLeft -= (ph - margin*2);
        while (heightLeft > 0) {
          position = margin - (imgH - heightLeft);
          pdf.addPage();
          pdf.addImage(img, 'PNG', margin, position, imgW, imgH);
          heightLeft -= (ph - margin*2);
        }
      }
    }

    const fname = (scope==='direction'?'primes-direction':'primes-'+(storesData[0]?.store.name||'')).replace(/\s+/g,'-').toLowerCase();
    if (mode === 'preview') {
      const blobUrl = pdf.output('bloburl');
      const win = window.open(blobUrl, '_blank');
      if (!win) pdf.save(`${fname}-${MONTHS_FR[month]}-${year}.pdf`);
    } else {
      pdf.save(`${fname}-${MONTHS_FR[month]}-${year}.pdf`);
    }
  } catch(err) {
    if(node.parentNode) document.body.removeChild(node);
    alert('Erreur génération PDF : '+err.message);
  }
}

export async function exportPrimesNotion({ storesData, month, year, scope }) {
  const title = scope === 'direction' ? 'Primes — Toutes les boutiques' : `Primes — ${storesData[0]?.store.name||''}`;
  const grandTotal = storesData.reduce((t,sd)=>t+sd.data.totalPrimes,0);
  const node = document.createElement('div');
  node.style.cssText = `position:fixed;left:-99999px;top:0;width:1100px;background:#fff;font-family:'Segoe UI',Arial,sans-serif;padding:32px;`;
  node.innerHTML = `
    <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:20px;">
      <div><div style="font-size:24px;font-weight:800;color:#1B2A3B;">${title}</div>
      <div style="font-size:14px;color:#5A6B78;">${MONTHS_FR[month]} ${year}</div></div>
      <div style="text-align:right;"><div style="font-size:12px;color:#5A6B78;text-transform:uppercase;font-weight:700;">Total général</div>
      <div style="font-size:26px;font-weight:800;color:#00A896;">${_eur(grandTotal)}</div></div>
    </div>
    ${storesData.map(sd=>_storeTableHTML(sd.store, sd.data)).join('')}
    <div style="margin-top:14px;text-align:right;font-size:11px;color:#9EBBCA;">Care Planning · ${new Date().toLocaleDateString('fr-FR')}</div>`;
  document.body.appendChild(node);
  try {
    const canvas = await html2canvas(node, { scale:2, backgroundColor:'#ffffff', logging:false, useCORS:true });
    document.body.removeChild(node);
    canvas.toBlob(async (blob)=>{
      try {
        if(navigator.clipboard && window.ClipboardItem){
          await navigator.clipboard.write([ new ClipboardItem({ 'image/png': blob }) ]);
          alert('✅ Image des primes copiée ! Collez-la dans Notion (Ctrl+V / Cmd+V)');
        } else throw new Error('no clipboard');
      } catch {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a'); a.href=url; a.download=`primes-${MONTHS_FR[month]}-${year}.png`; a.click();
        setTimeout(()=>URL.revokeObjectURL(url),5000);
        alert('📥 Image téléchargée — glissez-la dans Notion.');
      }
    }, 'image/png');
  } catch(err){ if(node.parentNode) document.body.removeChild(node); alert('Erreur génération image : '+err.message); }
}

// Visual recap of store margin vs last year (N-1), exported as a WhatsApp-friendly JPG
export async function exportMargeVisuel({ store, storeMargin, lastYearMargin, month, year }) {
  const evolPct = lastYearMargin > 0 ? ((storeMargin - lastYearMargin) / lastYearMargin) * 100 : null;
  const up = evolPct != null && evolPct > 0.5;
  const down = evolPct != null && evolPct < -0.5;
  const color = up ? '#1A8A42' : (down ? '#C8002B' : '#E08A00');
  const arrow = up ? '▲' : (down ? '▼' : '●');
  const word = up ? 'HAUSSE' : (down ? 'BAISSE' : 'MAINTIEN');
  const sc = store.color || '#00C9B1';
  const diff = storeMargin - lastYearMargin;

  const node = document.createElement('div');
  node.style.cssText = `position:fixed;left:-99999px;top:0;width:1080px;background:#fff;font-family:'Segoe UI',Arial,sans-serif;`;
  node.innerHTML = `
    <div style="width:1080px;box-sizing:border-box;">
      <div style="background:linear-gradient(135deg,${sc},${sc}CC);padding:48px 56px;color:#fff;">
        <div style="font-size:26px;font-weight:700;letter-spacing:.04em;opacity:.92;">${store.name.toUpperCase()}</div>
        <div style="font-size:52px;font-weight:800;line-height:1.05;margin-top:6px;">Chiffre du mois</div>
        <div style="font-size:30px;font-weight:600;opacity:.95;margin-top:6px;">${MONTHS_FR[month]} ${year}</div>
      </div>
      <div style="padding:48px 56px;">
        <div style="display:flex;gap:28px;margin-bottom:36px;">
          <div style="flex:1;background:#F4F7F9;border-radius:22px;padding:30px 32px;">
            <div style="font-size:22px;color:#5A6B78;font-weight:700;">${MONTHS_FR[month]} ${year - 1}</div>
            <div style="font-size:46px;font-weight:800;color:#1B2A3B;margin-top:6px;">${_eur(lastYearMargin)}</div>
          </div>
          <div style="flex:1;background:${sc}14;border:2px solid ${sc}55;border-radius:22px;padding:30px 32px;">
            <div style="font-size:22px;color:${sc};font-weight:700;">${MONTHS_FR[month]} ${year}</div>
            <div style="font-size:46px;font-weight:800;color:${sc};margin-top:6px;">${_eur(storeMargin)}</div>
          </div>
        </div>
        ${evolPct != null ? `
        <div style="background:${color}12;border:3px solid ${color};border-radius:24px;padding:38px 40px;text-align:center;">
          <div style="font-size:30px;font-weight:800;color:${color};letter-spacing:.08em;">${arrow} ${word}</div>
          <div style="font-size:86px;font-weight:900;color:${color};line-height:1.05;margin:8px 0;">${evolPct > 0 ? '+' : ''}${evolPct.toFixed(1)} %</div>
          <div style="font-size:26px;font-weight:700;color:${color};">${diff >= 0 ? '+' : ''}${_eur(diff)} vs l'an dernier</div>
        </div>` : `
        <div style="background:#F4F7F9;border-radius:24px;padding:38px 40px;text-align:center;">
          <div style="font-size:24px;color:#5A6B78;font-weight:600;">Saisissez la marge de l'année dernière pour voir l'évolution.</div>
        </div>`}
        <div style="margin-top:34px;text-align:center;font-size:18px;color:#9EBBCA;">Care Planning · ${new Date().toLocaleDateString('fr-FR')}</div>
      </div>
    </div>`;
  document.body.appendChild(node);
  try {
    const canvas = await html2canvas(node, { scale: 2, backgroundColor: '#ffffff', logging: false, useCORS: true });
    if (node.parentNode) document.body.removeChild(node);
    canvas.toBlob((blob) => {
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `chiffre-${store.name}-${MONTHS_FR[month]}-${year}.jpg`.replace(/\s+/g, '-').toLowerCase();
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    }, 'image/jpeg', 0.95);
  } catch (err) {
    if (node.parentNode) document.body.removeChild(node);
    alert('Erreur génération image : ' + err.message);
  }
}

export { _buildStorePrime as buildStorePrime };

// Vacation overview as a JPG/print-friendly image for dirigeants
export async function exportVacationsVisuel({ rows, stores, month, year, daysInMonth }) {
  const dayList = Array.from({ length: daysInMonth }, (_, i) => i + 1);
  const storeOf = emp => (stores || []).find(s => s.id === emp.storeId);
  const node = document.createElement('div');
  node.style.cssText = `position:fixed;left:-99999px;top:0;background:#fff;font-family:'Segoe UI',Arial,sans-serif;padding:32px;`;
  const cell = 26;
  node.innerHTML = `
    <div style="min-width:${180 + daysInMonth * cell + 40}px;">
      <div style="font-size:30px;font-weight:800;color:#1B2A3B;margin-bottom:4px;">🏖️ Vacances — ${MONTHS_FR[month]} ${year}</div>
      <div style="font-size:15px;color:#5A6B78;margin-bottom:20px;">${rows.length} personne(s) en vacances ce mois</div>
      <div style="display:grid;grid-template-columns:180px repeat(${daysInMonth}, ${cell}px);gap:2px;align-items:center;margin-bottom:8px;">
        <div style="font-size:12px;font-weight:800;color:#5A6B78;">Employé</div>
        ${dayList.map(d => { const dow = new Date(year, month, d).getDay(); const we = dow === 0 || dow === 6; return `<div style="font-size:10px;text-align:center;font-weight:700;color:${we ? '#C8002B' : '#5A6B78'};">${d}</div>`; }).join('')}
      </div>
      ${rows.map(({ emp, days }) => {
        const st = storeOf(emp); const daySet = new Set(days);
        return `<div style="display:grid;grid-template-columns:180px repeat(${daysInMonth}, ${cell}px);gap:2px;align-items:center;margin-bottom:4px;">
          <div style="display:flex;align-items:center;gap:7px;">
            <div style="width:24px;height:24px;border-radius:50%;background:${emp.color || '#00C9B1'};color:#fff;display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:700;">${emp.name[0]}</div>
            <div><div style="font-size:13px;font-weight:700;">${emp.name}</div><div style="font-size:10px;color:#5A6B78;">${st ? st.name : '—'}</div></div>
          </div>
          ${dayList.map(d => { const on = daySet.has(d); const dow = new Date(year, month, d).getDay(); const we = dow === 0 || dow === 6; return `<div style="height:24px;border-radius:5px;background:${on ? '#7C3AED' : (we ? '#F4F4F6' : '#F6FAFB')};"></div>`; }).join('')}
        </div>`;
      }).join('')}
      <div style="margin-top:16px;font-size:13px;color:#5A6B78;">Généré par Care Planning · ${new Date().toLocaleDateString('fr-FR')}</div>
    </div>`;
  document.body.appendChild(node);
  try {
    const canvas = await html2canvas(node, { scale: 2, backgroundColor: '#ffffff', logging: false, useCORS: true });
    if (node.parentNode) document.body.removeChild(node);
    canvas.toBlob((blob) => {
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = `vacances-${MONTHS_FR[month]}-${year}.jpg`.toLowerCase();
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    }, 'image/jpeg', 0.95);
  } catch (err) {
    if (node.parentNode) document.body.removeChild(node);
    alert('Erreur génération image : ' + err.message);
  }
}
