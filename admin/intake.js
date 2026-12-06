/* K-Beauty 카탈로그 — 엑셀 올리기 규칙 (양식 KB-UPLOAD-1, 2026-12-06)
   관리 화면(admin/index.html)과 Claude의 점검 도구(backend/intake_check.mjs)가 이 파일 하나를 같이 쓴다.
   같은 파일 + 같은 원장 상태 → 누가 올려도 같은 결과(같은 제품 ID, 같은 변경 목록).

   규칙 요약
   - 시트 「제품」(필수)과 「브랜드」(새 브랜드나 범위를 정할 때). 머리글 글자로 칸을 찾는다(순서 무관).
   - 빈칸 = 바꾸지 않음. 값을 지우려면 "-" 한 글자.
   - 공급가를 적으면 통화(USD/KRW)도 반드시 적는다.
   - 제품 찾기: 제품 ID → 없으면 (브랜드, 영문 제품명, 용량)이 같은 제품 → 없으면 새 제품.
     새 제품 ID는 브랜드·이름·용량에서 계산(같은 줄이면 누가 올려도 같은 ID).
   - 새 제품·새 브랜드는 비공개로 들어간다(「공개」 칸에 Y를 적은 제품만 공개).
   - 브랜드 범위 「전체 목록」: 파일에 없는 그 브랜드 제품은 비공개로 돌린다(지우지 않는다). 「일부」: 나머지는 그대로.
   - 공급가·통화·MOQ·바코드·거래 메모·이미지 URL·공식 홈페이지·거래 조건은 대외비 칸으로만 간다(바이어 화면에 안 나감).
   - 오류가 하나라도 있으면 반영하지 않는다.
*/
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.KBIntake = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var VERSION = 'KB-UPLOAD-1';

  /* ---------- 카테고리 (대표 지정 2026-11-04 체계, 사이트 표기는 영문) ---------- */
  var CATS = [
    ['Serums & Ampoules', '세럼·앰플', 'Skincare'],
    ['Masks & Patches', '마스크·패치', 'Skincare'],
    ['Toners, Pads & Mists', '토너·패드·미스트', 'Skincare'],
    ['Creams & Essences', '크림·에센스', 'Skincare'],
    ['Sun Care', '선케어', 'Skincare'],
    ['Cleansing', '클렌징', 'Skincare'],
    ['Base', '베이스', 'Makeup'],
    ['Lip', '립', 'Makeup'],
    ['Eye', '아이', 'Makeup'],
    ['Cheek & Point', '치크·포인트', 'Makeup'],
    ['Hair Care', '헤어', 'Hair & Body'],
    ['Body Care', '바디', 'Hair & Body'],
    ['Devices & Tools', '디바이스·도구', 'Hair & Body'],
    ['Sets & Kits', '세트·키트', 'Sets & More'],
    ['Other', '기타', 'Sets & More']
  ];
  function catLabel(c) { return c[1] + ' (' + c[0] + ')'; }

  /* ---------- 칸 정의 ---------- */
  var PCOLS = [
    { key: 'id', h: '제품 ID', note: '비워 두면 새 제품. 내려받은 목록의 ID는 지우지 마세요', al: ['productid', 'id'] },
    { key: 'brand', h: '브랜드 ID', req: true, al: ['brandid', 'brand', '브랜드'] },
    { key: 'n', h: '영문 제품명', req: true, max: 200, al: ['productname', 'englishname', 'name', '제품명영문', '영문명'] },
    { key: 'k', h: '한글 제품명', max: 200, al: ['koreanname', '제품명국문', '국문제품명', '한글명', '국문명'] },
    { key: 'v', h: '용량', max: 120, al: ['volume', 'size', '규격'] },
    { key: 'c', h: '카테고리', req: true, al: ['category', '분류'] },
    { key: 'l', h: '제품 라인', max: 80, al: ['line', '라인'] },
    { key: 'p', h: '소비자가 USD', al: ['msrp', 'retail', 'retailprice', '소비자가', '소비자가격'] },
    { key: 'supply', h: '공급가', secret: true, al: ['supply', 'supplyprice', '공급단가', '공급가격', 'fob'] },
    { key: 'currency', h: '통화', secret: true, al: ['currency', '화폐'] },
    { key: 'moq', h: 'MOQ', secret: true, max: 120, al: ['moq', '최소주문', '최소주문수량'] },
    { key: 'barcode', h: '바코드', secret: true, max: 40, al: ['barcode', 'ean', 'upc'] },
    { key: 'memo', h: '거래 메모', secret: true, max: 500, al: ['memo', '메모', '비고'] },
    { key: 'img_url', h: '이미지 URL', secret: true, max: 500, al: ['imageurl', 'image', '이미지', '사진url'] },
    { key: 'pub', h: '공개', al: ['published', 'public', '공개여부'] }
  ];
  var BCOLS = [
    { key: 'id', h: '브랜드 ID', req: true, al: ['brandid', 'id'] },
    { key: 'name', h: '영문 브랜드명', max: 80, al: ['brandname', 'name', '브랜드명영문', '영문명'] },
    { key: 'kr', h: '한글 브랜드명', max: 80, al: ['koreanname', '브랜드명국문', '한글명', '국문명'] },
    { key: 'site_url', h: '공식 홈페이지', secret: true, max: 500, al: ['homepage', 'website', 'site', '홈페이지', '공식홈페이지url'] },
    { key: 'terms', h: '거래 조건', secret: true, max: 1000, al: ['terms', '거래조건'] },
    { key: 'scope', h: '이번 파일 범위', req: true, al: ['scope', '범위', '파일범위'] }
  ];
  var CLEARABLE = { k: 1, v: 1, l: 1, p: 1, supply: 1, moq: 1, barcode: 1, memo: 1, img_url: 1, site_url: 1, terms: 1, kr: 1 };
  var LABEL = {};
  PCOLS.concat(BCOLS).forEach(function (c) { if (!LABEL[c.key]) LABEL[c.key] = c.h; });
  LABEL.published = '공개'; LABEL.name = '영문 브랜드명'; LABEL.scope = '이번 파일 범위';

  function headerKey(s) {
    return String(s == null ? '' : s).normalize('NFKC').replace(/\([^)]*\)/g, '').replace(/[\s*·_.\-\/]+/g, '').toLowerCase();
  }
  function colMap(header, cols) {
    var map = {}, unknown = [];
    header.forEach(function (h, i) {
      var k = headerKey(h); if (!k) return;
      var hit = null;
      cols.forEach(function (c) { if (!hit && (headerKey(c.h) === k || c.al.indexOf(k) >= 0)) hit = c; });
      if (hit && map[hit.key] == null) map[hit.key] = i; else if (!hit) unknown.push(String(h).trim());
    });
    return { map: map, unknown: unknown };
  }

  /* ---------- 값 다듬기 ---------- */
  var BAD = '\u0001ERR:', MAX_ROWS = 20000;   // 엑셀 오류 값(#REF! 등)·계산 안 된 수식 표시
  function badCells(row, map, cols) {
    return cols.filter(function (c) { var i = map[c.key]; return i != null && String(row[i] == null ? '' : row[i]).indexOf(BAD) === 0; })
      .map(function (c) { return c.h; });
  }
  function clean(v) {
    if (v == null) return '';
    return String(v).normalize('NFC').replace(/[\r\n\t ]+/g, ' ').replace(/ {2,}/g, ' ').trim();
  }
  function matchKey(s) {   // 대소문자·띄어쓰기·기호는 무시하되 1.7과 17, Retinol+와 Retinol은 다르게
    return String(s || '').normalize('NFKC').toLowerCase().replace(/(\d)[.,](\d)/g, '$1p$2').replace(/\+/g, 'plus').replace(/[^0-9a-z가-힣]+/g, '');
  }
  function parseNum(s) {
    var t = String(s).replace(/usd|krw|원|₩|\$|\s/gi, '');
    if (t.indexOf(',') >= 0) { if (!/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(t)) return NaN; t = t.replace(/,/g, ''); }   // 7,2 같은 쉼표 소수는 받지 않음
    if (t === '' || !/^-?\d+(\.\d+)?(e[+-]?\d+)?$/i.test(t)) return NaN;
    return Number(t);
  }
  function parseCur(s) {
    var t = String(s).replace(/\s/g, '').toLowerCase();
    if (/^(usd|\$|달러|us\$|미국달러)$/.test(t)) return 'USD';
    if (/^(krw|원|₩|원화|won)$/.test(t)) return 'KRW';
    return null;
  }
  function parsePub(s) {
    var t = String(s).replace(/\s/g, '').toLowerCase();
    if (/^(y|yes|예|공개|o|true|1|on)$/.test(t)) return true;
    if (/^(n|no|아니오|아니요|비공개|x|false|0|off)$/.test(t)) return false;
    return null;
  }
  function parseCat(s) {
    var t = clean(s); if (!t) return null;
    var m = t.match(/\(([^)]+)\)\s*$/); var en = m ? m[1].trim() : t; var ko = t.replace(/\s*\([^)]*\)\s*$/, '').trim();
    for (var i = 0; i < CATS.length; i++) {
      var c = CATS[i];
      if (matchKey(c[0]) === matchKey(en) || matchKey(c[1]) === matchKey(ko) || matchKey(c[0]) === matchKey(t) || matchKey(c[1]) === matchKey(t)) return c;
    }
    return null;
  }
  function parseUrl(s) {
    try { var u = new URL(s); return (u.protocol === 'https:' || u.protocol === 'http:') && u.hostname.indexOf('.') > 0 && !u.username && !u.password ? u.href : null; }
    catch (e) { return null; }
  }
  function barcodeText(v) {
    var s = clean(v);
    if (/^\d+(\.\d+)?e\+\d+$/i.test(s)) { var n = Number(s); if (isFinite(n)) s = n.toFixed(0); }
    return s.replace(/\.0+$/, '');
  }
  // 관리 화면 DB 규칙(kb_pii_reason)과 같은 검사를 먼저 해서 줄 번호로 알려 준다
  function piiReason(t) {
    if (!t) return null;
    if (/(^|[^0-9-])[0-9]{6}-[1-8][0-9]{6}([^0-9-]|$)/.test(t)) return '주민·외국인등록번호';
    if (/(^|[^0-9-])[0-9]{3}-[0-9]{2}-[0-9]{5}([^0-9-]|$)/.test(t)) return '사업자번호';
    if (/(^|[^0-9-])01[016789]-?[0-9]{3,4}-?[0-9]{4}([^0-9-]|$)/.test(t)) return '휴대전화 번호';
    if (/(계좌|입금|예금주|은행)[^\n]{0,12}[0-9][0-9-]{8,}[0-9]/.test(t)) return '계좌번호';
    if (/(비밀번호|패스워드|password|passwd|api[ _-]?key|secret|token)[ ]*[:：=][ ]*[^ ]/i.test(t)) return '비밀번호·키';
    return null;
  }
  var TRADE_WORDS = /(공급가|도매가|원가|supply\s*price|wholesale|fob\s*price|\bmoq\b)/i;

  /* ---------- 결정적인 새 ID ---------- */
  function fnv(str, seed) {
    var h = seed >>> 0, bytes = unescape(encodeURIComponent(str));
    for (var i = 0; i < bytes.length; i++) { h ^= bytes.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
    return h;
  }
  function newProductId(brand, n, v) {
    var s = brand + '|' + matchKey(n) + '|' + matchKey(v);
    return brand + '-n' + (fnv(s, 2166136261).toString(36) + fnv(s, 33554467).toString(36)).slice(0, 12);
  }

  /* ---------- 시트 읽기 ---------- */
  function findSheet(sheets, names) {
    var keys = Object.keys(sheets);
    for (var i = 0; i < names.length; i++) for (var j = 0; j < keys.length; j++) if (headerKey(keys[j]) === headerKey(names[i])) return sheets[keys[j]];
    return null;
  }
  function headerRow(rows, cols) {
    // 맨 위 10줄 가운데 아는 머리글이 가장 많은 줄
    var best = -1, bestHits = 0;
    for (var i = 0; i < Math.min(rows.length, 10); i++) {
      var hits = Object.keys(colMap(rows[i] || [], cols).map).length;
      if (hits > bestHits) { best = i; bestHits = hits; }
    }
    return bestHits >= 2 ? best : -1;
  }

  /* plan(sheets, current) → 계획(무엇이 바뀌는지, 오류·확인 목록)
     sheets  : { 시트이름: [[셀,…],…] }  (readXlsx·readCsv 결과)
     current : { brands:[row], products:[row], trade:{id:row}, btrade:{id:row} }  (관리 화면 S와 같은 모양)
  */
  function plan(sheets, current) {
    var out = { version: VERSION, errors: [], warnings: [], brandCreates: [], brandUpdates: [], brandTrade: [], creates: [], updates: [], hides: [], unchanged: 0, rows: 0 };
    function E(sheet, row, col, msg) { out.errors.push({ sheet: sheet, row: row, col: col || '', msg: msg }); }
    function W(sheet, row, col, msg) { out.warnings.push({ sheet: sheet, row: row, col: col || '', msg: msg }); }
    current = current || {};
    var brands = {}; (current.brands || []).forEach(function (b) { brands[b.id] = b; });
    var trade = current.trade || {}, btrade = current.btrade || {};
    var byBrandKey = {}, byId = {};
    (current.products || []).forEach(function (p) {
      byId[p.id] = p; var d = p.data || {};
      var k = p.brand_id + '|' + matchKey(d.n) + '|' + matchKey(d.v);
      (byBrandKey[k] = byBrandKey[k] || []).push(p);
    });

    /* 브랜드 시트 */
    var scope = {}, fileBrands = {};
    var bs = findSheet(sheets, ['브랜드', 'brands', 'brand']);
    if (bs) {
      var bh = headerRow(bs, BCOLS);
      if (bh < 0) E('브랜드', 1, '', '머리글(브랜드 ID, 이번 파일 범위 …)을 찾지 못했습니다');
      else {
        var bm = colMap(bs[bh], BCOLS).map;
        if (bm.id == null) E('브랜드', bh + 1, '브랜드 ID', '칸이 없습니다');
        if (bm.scope == null) E('브랜드', bh + 1, '이번 파일 범위', '칸이 없습니다');
        for (var r = bh + 1; r < bs.length; r++) {
          var row = bs[r] || [], rn = r + 1;
          var g = function (k) { return bm[k] == null ? '' : clean(row[bm[k]]); };
          if (BCOLS.every(function (c) { return !g(c.key); })) continue;
          var badB = badCells(row, bm, BCOLS);
          if (badB.length) { E('브랜드', rn, badB.join(', '), '엑셀 오류 값(#REF! 등)이나 계산 안 된 수식이 있습니다. 값으로 바꿔 붙여 넣어 주세요'); continue; }
          var id = g('id').toLowerCase();
          if (!/^[a-z0-9][a-z0-9_-]{1,40}$/.test(id)) { E('브랜드', rn, '브랜드 ID', '영문 소문자·숫자·-·_ 2~41자로 적어 주세요(예: anua, dr-althea)'); continue; }
          if (fileBrands[id]) { E('브랜드', rn, '브랜드 ID', id + '가 두 번 나옵니다'); continue; }
          if (id === 'samplebrand') { E('브랜드', rn, '브랜드 ID', '양식의 샘플 줄입니다. 지우고 올려 주세요'); continue; }
          var sc = g('scope').replace(/\s/g, '');
          var scv = /^(전체|전체목록|all|full)$/i.test(sc) ? 'full' : /^(일부|일부추가수정|part|partial)$/i.test(sc) ? 'part' : null;
          if (!scv) E('브랜드', rn, '이번 파일 범위', '「전체 목록」 또는 「일부」로 적어 주세요');
          var ex = brands[id];
          if (!ex && !g('name')) E('브랜드', rn, '영문 브랜드명', '새 브랜드는 영문 브랜드명이 필요합니다');
          var info = { id: id, row: rn, scope: scv };
          ['name', 'kr', 'site_url', 'terms'].forEach(function (k) {
            var v = g(k), col = LABEL[k]; if (!v) return;
            var c = BCOLS.filter(function (x) { return x.key === k; })[0];
            if (v === '-') { if (CLEARABLE[k]) info[k] = null; else E('브랜드', rn, col, '이 칸은 지울 수 없습니다'); return; }
            if (c.max && v.length > c.max) E('브랜드', rn, col, c.max + '자 이내로 적어 주세요');
            if (k === 'site_url') { var u = parseUrl(v); if (!u) { E('브랜드', rn, col, 'https:// 로 시작하는 주소를 적어 주세요'); return; } v = u; }
            if (k === 'terms') { var why = piiReason(v); if (why) E('브랜드', rn, col, '개인정보로 보이는 값(' + why + ')은 적을 수 없습니다'); }
            if ((k === 'name' || k === 'kr') && TRADE_WORDS.test(v)) E('브랜드', rn, col, '거래 조건은 「거래 조건」 칸에만 적어 주세요');
            info[k] = v;
          });
          fileBrands[id] = info; scope[id] = scv;
          var d = (ex && ex.data) || {};
          if (!ex) out.brandCreates.push({ id: id, name: info.name, kr: info.kr || null, row: rn });
          else {
            var ch = {};
            if (info.name !== undefined && info.name !== null && info.name !== (d.name || '')) ch.name = info.name;
            if (info.kr !== undefined && (info.kr || null) !== (d.kr || null)) ch.kr = info.kr;
            if (Object.keys(ch).length) out.brandUpdates.push({ id: id, patch: ch, from: { name: d.name, kr: d.kr } });
          }
          var bt = btrade[id] || {}, tch = {};
          if (info.site_url !== undefined && (info.site_url || null) !== (bt.site_url || null)) tch.site_url = info.site_url;
          if (info.terms !== undefined && (info.terms || null) !== (bt.terms || null)) tch.terms = info.terms;
          if (Object.keys(tch).length) out.brandTrade.push({ brand_id: id, patch: tch, exists: !!btrade[id], from: { site_url: bt.site_url, terms: bt.terms } });
        }
      }
    }

    /* 제품 시트 */
    var ps = findSheet(sheets, ['제품', 'products', 'product']);
    if (!ps) { var names = Object.keys(sheets); if (names.length === 1 && !bs) ps = sheets[names[0]]; }
    if (!ps) { E('제품', 1, '', '「제품」 시트가 없습니다. 양식을 내려받아 그 시트에 적어 주세요'); return out; }
    var ph = headerRow(ps, PCOLS);
    if (ph < 0) { E('제품', 1, '', '머리글(브랜드 ID, 영문 제품명, 카테고리 …)을 찾지 못했습니다. 양식의 첫 줄을 지우지 마세요'); return out; }
    var cm = colMap(ps[ph], PCOLS), m = cm.map;
    if (cm.unknown.length) W('제품', ph + 1, '', '모르는 칸은 읽지 않습니다: ' + cm.unknown.join(', '));
    ['brand', 'n'].forEach(function (k) { if (m[k] == null && m.id == null) E('제품', ph + 1, LABEL[k], '칸이 없습니다'); });
    var seen = {}, touched = {}, maxSort = 0, rowsByBrand = {};
    (current.products || []).forEach(function (p) { if ((p.sort || 0) > maxSort) maxSort = p.sort || 0; });

    for (var r2 = ph + 1; r2 < ps.length; r2++) {
      var prow = ps[r2] || [], n2 = r2 + 1;
      var G = function (k) { return m[k] == null ? '' : clean(prow[m[k]]); };
      if (PCOLS.every(function (c) { return !G(c.key); })) continue;
      out.rows++;
      var errBefore = out.errors.length;
      var pe = function (k, msg) { E('제품', n2, LABEL[k] || k, msg); };
      var badP = badCells(prow, m, PCOLS);
      if (badP.length) { E('제품', n2, badP.join(', '), '엑셀 오류 값(#REF! 등)이나 계산 안 된 수식이 있습니다. 값으로 바꿔 붙여 넣어 주세요'); continue; }

      /* 대상 찾기 */
      var pid = G('id'), brand = G('brand').toLowerCase(), target = null;
      if (pid) {
        target = byId[pid];
        if (!target) { pe('id', '원장에 없는 제품 ID입니다. 새 제품이면 ID 칸을 비워 주세요'); continue; }
        if (brand && brand !== target.brand_id) { pe('brand', '이 ID의 브랜드는 ' + target.brand_id + '입니다. 브랜드를 옮기려면 관리 화면에서 고쳐 주세요'); continue; }
        brand = target.brand_id;
      }
      if (!brand) { pe('brand', '브랜드 ID가 필요합니다'); continue; }
      if (brand === 'samplebrand') { pe('brand', '양식의 샘플 줄입니다. 지우고 올려 주세요'); continue; }
      if (!brands[brand] && !fileBrands[brand]) { pe('brand', '원장에 없는 브랜드입니다. 「브랜드」 시트에 ' + brand + '를 적어 주세요'); continue; }
      rowsByBrand[brand] = (rowsByBrand[brand] || 0) + 1;
      var nIn = G('n'), vIn = G('v');
      if (!target) {
        if (!nIn) { pe('n', '영문 제품명이 필요합니다'); continue; }
        var hits = byBrandKey[brand + '|' + matchKey(nIn) + '|' + matchKey(vIn === '-' ? '' : vIn)] || [];
        if (hits.length > 1) { pe('id', '같은 이름·용량 제품이 원장에 ' + hits.length + '개 있습니다. 제품 ID를 적어 주세요(' + hits.map(function (h) { return h.id; }).join(', ') + ')'); continue; }
        target = hits[0] || null;
      }
      if (!target) { var cand = byId[newProductId(brand, nIn, vIn === '-' ? '' : vIn)]; if (cand) target = cand; }   // 이 파일로 전에 넣은 뒤 관리 화면에서 이름·용량을 고친 제품
      var isNew = !target;
      var id2 = isNew ? newProductId(brand, nIn, vIn === '-' ? '' : vIn) : target.id;
      if (seen[id2]) { pe('n', seen[id2] + '번째 줄과 같은 제품입니다(같은 ID 또는 같은 브랜드·이름·용량)'); continue; }
      seen[id2] = n2; touched[id2] = 1;
      var d0 = isNew ? {} : (target.data || {}), t0 = isNew ? {} : (trade[id2] || {});

      /* 칸 읽기 */
      var dp = {}, tp = {}, pubv = undefined;   // var는 줄마다 초기화해야 앞 줄 값이 넘어오지 않음
      PCOLS.forEach(function (c) {
        var k = c.key; if (k === 'id' || k === 'brand') return;
        var v = G(k); if (!v) return;
        if (v === '-') { if (CLEARABLE[k]) { if (c.secret) tp[k] = null; else dp[k] = null; } else pe(k, '이 칸은 지울 수 없습니다'); return; }
        if (c.max && v.length > c.max) { pe(k, c.max + '자 이내로 적어 주세요'); return; }
        if (k === 'c') { var cat = parseCat(v); if (!cat) { pe(k, '목록에 있는 카테고리를 골라 주세요'); return; } dp.c = cat[0]; dp.g = cat[2]; return; }
        if (k === 'p') { var pn = parseNum(v); if (!(pn >= 0) || pn > 1e8) { pe(k, '숫자로 적어 주세요(예: 18.5). 쉼표는 천 단위에만 씁니다'); return; } dp.p = Math.round(pn * 100) / 100; return; }
        if (k === 'supply') { var sn = parseNum(v); if (!(sn >= 0) || sn > 1e8) { pe(k, '숫자로 적어 주세요(예: 7.2 또는 9,800). 쉼표는 천 단위에만 씁니다'); return; } tp.supply = Math.round(sn * 100) / 100; return; }
        if (k === 'currency') { var cu = parseCur(v); if (!cu) { pe(k, 'USD 또는 KRW로 적어 주세요'); return; } tp.currency = cu; return; }
        if (k === 'pub') { var pb = parsePub(v); if (pb === null) { pe(k, 'Y 또는 N으로 적어 주세요'); return; } pubv = pb; return; }
        if (k === 'img_url') { var u = parseUrl(v); if (!u) { pe(k, 'https:// 로 시작하는 주소를 적어 주세요'); return; } tp.img_url = u; return; }
        if (k === 'barcode') { var bc = barcodeText(prow[m.barcode]); if (!/^\d{8,14}$/.test(bc)) W('제품', n2, LABEL.barcode, '바코드가 8~14자리 숫자가 아닙니다: ' + bc); tp.barcode = bc; return; }
        if (c.secret) { var why2 = piiReason(v); if (why2) { pe(k, '개인정보로 보이는 값(' + why2 + ')은 적을 수 없습니다'); return; } tp[k] = v; return; }
        if (TRADE_WORDS.test(v)) { pe(k, '공급가·MOQ 같은 거래 정보는 대외비 칸(공급가·MOQ·거래 메모)에만 적어 주세요'); return; }
        dp[k] = v;
      });
      if (isNew && !dp.c) pe('c', '새 제품은 카테고리가 필요합니다');
      if ('supply' in tp && tp.supply != null && !tp.currency) pe('currency', '공급가를 적으면 통화(USD/KRW)도 적어 주세요');
      if (tp.currency && !('supply' in tp)) {
        if (isNew || t0.supply == null) pe('supply', '통화만 있고 공급가가 없습니다');
        else if (tp.currency !== (t0.currency || 'USD')) pe('supply', '통화를 바꾸려면 공급가도 같은 줄에 적어 주세요');
        else delete tp.currency;
      }
      if (out.errors.length > errBefore) continue;
      if (tp.supply != null && tp.currency === 'KRW' && tp.supply < 100) W('제품', n2, LABEL.supply, 'KRW인데 ' + tp.supply + '입니다. 통화를 확인해 주세요');
      if (tp.supply != null && tp.currency === 'USD' && tp.supply > 500) W('제품', n2, LABEL.supply, 'USD인데 ' + tp.supply + '입니다. 통화를 확인해 주세요');
      if (isNew && !('supply' in tp)) W('제품', n2, LABEL.supply, '공급가 없이 새 제품을 넣습니다');
      if (pubv && !(dp.i || d0.i) && !tp.img_url && !t0.img_url) W('제품', n2, LABEL.pub, '사진 없이 공개합니다(사진은 이미지 URL을 적거나 관리 화면에서 올려 주세요)');
      var bsite = (fileBrands[brand] && fileBrands[brand].site_url) || (btrade[brand] || {}).site_url;
      if (tp.img_url && bsite) {
        try { var h1 = new URL(tp.img_url).hostname.replace(/^www\./, ''), h2 = new URL(bsite).hostname.replace(/^www\./, '');
          var root1 = h1.split('.').slice(-2).join('.'), root2 = h2.split('.').slice(-2).join('.');
          if (root1 !== root2) W('제품', n2, LABEL.img_url, '브랜드 공식 홈페이지(' + h2 + ')와 다른 곳의 사진입니다. 공식몰 사진인지 확인해 주세요');
        } catch (e) { /* 위에서 형식 검사함 */ }
      }

      /* 바뀌는 것만 */
      var changes = [], dpatch = {}, tpatch = {};
      Object.keys(dp).forEach(function (k) {
        var a = d0[k] == null ? null : d0[k], b = dp[k], differ;
        if ((a == null) !== (b == null)) differ = true;
        else if (a == null) differ = false;
        else differ = k === 'p' ? Number(a) !== Number(b) : String(a) !== String(b);
        if (differ) {
          dpatch[k] = b; if (k !== 'g') changes.push({ field: k, from: a, to: b });
        }
      });
      Object.keys(tp).forEach(function (k) {
        var a = t0[k] == null ? null : t0[k], b = tp[k];
        var same = k === 'supply' ? (a == null && b == null) || (a != null && b != null && Number(a) === Number(b)) : String(a == null ? '' : a) === String(b == null ? '' : b);
        if (!same) { tpatch[k] = b; changes.push({ field: k, from: a, to: b, secret: true }); }
      });
      var pub0 = isNew ? false : !!target.published;
      var pubNext = pubv === undefined ? pub0 : pubv;
      if (pubNext !== pub0) changes.push({ field: 'published', from: pub0, to: pubNext });
      if (isNew) {
        var data = {}; Object.keys(dpatch).forEach(function (k) { if (dpatch[k] != null) data[k] = dpatch[k]; });
        out.creates.push({ id: id2, brand_id: brand, row: n2, published: pubNext, sort: maxSort + out.creates.length + 1, data: data, trade: tpatch, hasTrade: Object.keys(tpatch).length > 0 });
      } else if (changes.length) {
        out.updates.push({ id: id2, brand_id: brand, row: n2, name: d0.n, data: dpatch, trade: tpatch, tradeExists: !!trade[id2], published: pubNext !== pub0 ? pubNext : undefined, changes: changes });
      } else out.unchanged++;
    }

    /* 「전체 목록」 브랜드: 파일에 없는 제품은 비공개로 */
    Object.keys(scope).forEach(function (b) {
      if (scope[b] !== 'full') return;
      var brow = (fileBrands[b] || {}).row || 1;
      if (!rowsByBrand[b]) { E('브랜드', brow, LABEL.scope, '「전체 목록」인데 「제품」 시트에 ' + b + ' 제품이 한 줄도 없습니다. 브랜드 정보만 바꿀 때는 「일부」로 적어 주세요'); return; }
      var pubCount = 0, hb = [];
      (current.products || []).forEach(function (p) {
        if (p.brand_id !== b || !p.published) return;
        pubCount++;
        if (!touched[p.id]) hb.push({ id: p.id, brand_id: b, name: (p.data || {}).n });
      });
      if (hb.length >= 5 && hb.length * 2 > pubCount) {
        E('브랜드', brow, LABEL.scope, '「전체 목록」이라 공개 제품 ' + pubCount + '개 중 ' + hb.length + '개가 바이어 화면에서 내려갑니다. 맞다면 「일부」로 바꾸고, 내릴 제품의 「공개」 칸에 N을 적어 주세요');
        return;
      }
      out.hides = out.hides.concat(hb);
    });
    if (!out.rows && !out.brandCreates.length && !out.brandUpdates.length && !out.brandTrade.length) E('제품', ph + 2, '', '적힌 제품이 없습니다');
    out.summary = summary(out);
    return out;
  }

  function summary(pl) {
    return '새 제품 ' + pl.creates.length + ' · 바뀌는 제품 ' + pl.updates.length + ' · 그대로 ' + pl.unchanged +
      ' · 비공개로 돌림 ' + pl.hides.length + ' · 새 브랜드 ' + pl.brandCreates.length +
      (pl.brandUpdates.length || pl.brandTrade.length ? ' · 브랜드 정보 ' + (pl.brandUpdates.length + pl.brandTrade.length) : '') +
      ' · 오류 ' + pl.errors.length + ' · 확인 ' + pl.warnings.length;
  }
  function fmt(field, v) {
    if (v == null || v === '') return '(없음)';
    if (field === 'published') return v ? '공개' : '비공개';
    return String(v);
  }

  /* apply(plan, be, opts) — 관리 화면의 백엔드(KBDB)로 반영. 순서: 브랜드 → 브랜드 거래 → 새 제품 → 바뀐 제품 → 비공개 돌림
     중간에 멈추면 같은 파일을 다시 올리면 남은 것만 반영된다(이미 반영된 것은 「그대로」로 나온다). */
  function apply(pl, be, opts) {
    opts = opts || {};
    if (pl.errors.length) return Promise.reject(Object.assign(new Error('오류가 있어 반영하지 않았습니다'), { code: 'intake_errors' }));
    var steps = [], done = 0, source = opts.source || null;
    var maxBrandSort = opts.maxBrandSort || 0;
    pl.brandCreates.forEach(function (b, i) {
      steps.push(function () { return be.insert('brands', { id: b.id, published: false, sort: maxBrandSort + i + 1, data: b.kr ? { name: b.name, kr: b.kr } : { name: b.name } }); });
    });
    pl.brandUpdates.forEach(function (b) { steps.push(function () { return be.mergeData('brands', b.id, b.patch); }); });
    pl.brandTrade.forEach(function (t) {
      steps.push(function () {
        return be.upsert('brand_trade', Object.assign({ brand_id: t.brand_id }, t.patch));
      });
    });
    pl.creates.forEach(function (c) {
      steps.push(function () { return be.insert('products', { id: c.id, brand_id: c.brand_id, sort: c.sort, published: c.published, data: c.data }); });
      if (c.hasTrade) steps.push(function () { return be.upsert('product_trade', Object.assign({ product_id: c.id, source: source }, c.trade)); });
    });
    pl.updates.forEach(function (u) {
      if (Object.keys(u.data).length) steps.push(function () { return be.mergeData('products', u.id, u.data); });
      if (u.published !== undefined) steps.push(function () { return be.update('products', { id: u.id }, { published: u.published }); });
      if (Object.keys(u.trade).length) steps.push(function () {
        var patch = Object.assign({}, u.trade); if (source) patch.source = source;
        return be.upsert('product_trade', Object.assign({ product_id: u.id }, patch));
      });
    });
    pl.hides.forEach(function (h) { steps.push(function () { return be.update('products', { id: h.id }, { published: false }); }); });
    return steps.reduce(function (pr, fn) {
      return pr.then(function () { return fn(); }).then(function () { done++; if (opts.progress) opts.progress(done, steps.length); });
    }, Promise.resolve()).then(function () { return { done: done, total: steps.length }; }, function (e) { e.done = done; e.total = steps.length; throw e; });
  }

  /* ---------- 양식·내보내기 ---------- */
  function templateSheets(opts) {
    opts = opts || {};
    var brandList = (opts.brands || []).map(function (b) { return [b.id, (b.data && b.data.name) || '', (b.data && b.data.kr) || '']; });
    var phead = PCOLS.map(function (c) { return c.h + (c.req ? ' *' : '') + (c.secret ? ' (대외비)' : ''); });
    var prows = [phead].concat(opts.productRows || [[
      '', 'samplebrand', 'SAMPLE Heartleaf Soothing Toner', '샘플 어성초 진정 토너', '250 mL', catLabel(CATS[2]), 'Toner', 18, 7.2, 'USD', '1 carton (60 pcs)', '8800000000000', '샘플 줄 — 지우고 쓰세요', 'https://brand.example.com/images/toner.jpg', 'N'
    ]]);
    var bhead = BCOLS.map(function (c) { return c.h + (c.req ? ' *' : '') + (c.secret ? ' (대외비)' : ''); });
    var brows = [bhead].concat(opts.brandRows || [['samplebrand', 'SAMPLE BRAND', '샘플 브랜드', 'https://brand.example.com', '샘플: 선결제 100%, 리드타임 3주', '일부']]);
    var lists = [['카테고리', '', '브랜드 ID', '영문 브랜드명', '한글 브랜드명', '', '통화', '공개', '이번 파일 범위']];
    var nmax = Math.max(CATS.length, brandList.length, 2);
    for (var i = 0; i < nmax; i++) {
      var b = brandList[i] || ['', '', ''];
      lists.push([CATS[i] ? catLabel(CATS[i]) : '', '', b[0], b[1], b[2], '', ['USD', 'KRW'][i] || '', ['Y', 'N'][i] || '', ['전체 목록', '일부'][i] || '']);
    }
    var guide = [
      [VERSION + ' · K-Beauty 카탈로그 엑셀 올리기 양식'],
      ['이 파일에는 공급가가 들어갑니다. 대외비 — 두 대표 사이에서만 주고받고, 바이어에게 보내지 마세요.'],
      [''],
      ['1. 「제품」 시트에 한 줄에 제품 하나. 첫 줄(머리글)은 지우거나 바꾸지 마세요. * 표시는 필수입니다.'],
      ['2. 빈칸은 「바꾸지 않음」입니다. 이미 있는 값을 지우려면 - 한 글자를 적습니다.'],
      ['3. 공급가를 적으면 통화(USD 또는 KRW)를 같은 줄에 반드시 적습니다.'],
      ['4. 제품 ID: 새 제품은 비워 둡니다. 관리 화면에서 내려받은 목록의 ID는 그대로 둡니다(그래야 같은 제품을 고칩니다).'],
      ['   ID가 비어 있으면 브랜드 ID + 영문 제품명 + 용량이 같은 제품을 찾아 고치고, 없으면 새로 넣습니다.'],
      ['   그래서 기존 제품의 이름·용량을 바꿀 때는 ID를 꼭 남겨 둡니다(ID 없이 바꾸면 새 제품이 됩니다).'],
      ['5. 카테고리는 목록에서 고릅니다. 소비자가는 미국 소비자가(USD)입니다.'],
      ['6. 새 제품은 비공개로 들어갑니다. 바로 공개할 제품만 「공개」에 Y를 적습니다. 사진이 붙은 뒤 공개하기를 권합니다.'],
      ['7. 「브랜드」 시트: 새 브랜드이거나 범위를 정할 때 적습니다. 「이번 파일 범위」'],
      ['   - 전체 목록: 이 파일이 그 브랜드의 전체 제품 목록입니다. 파일에 없는 그 브랜드 제품은 비공개로 돌립니다(지우지 않음).'],
      ['     공개 제품의 절반 넘게(5개 이상) 내려가게 되거나 그 브랜드 제품 줄이 없으면 반영하지 않고 오류로 알립니다.'],
      ['   - 일부: 적은 제품만 넣거나 고칩니다. 나머지는 그대로 둡니다.'],
      ['8. 주소(URL)는 https:// 로 시작하는 것만. 이미지 URL은 브랜드 공식 홈페이지·공식몰 사진만 적습니다. 사진은 Claude가 받아 배경을 정리해 붙입니다.'],
      ['   공식 홈페이지·이미지 URL·거래 조건은 대외비 칸이라 바이어 화면에 나가지 않습니다.'],
      ['9. 브랜드에서 받은 원본 가격표를 그대로 올리지 마세요. 이 양식으로 옮기거나, 「자료 올리기 → 원본 자료」로 올리면 Claude가 이 양식으로 옮깁니다.'],
      ['10. 관리 화면 「자료 올리기 → 엑셀로 한 번에 올리기」에서 파일을 고르면 먼저 검사만 합니다. 오류가 0이면 「반영하기」를 누릅니다.'],
      ['    같은 파일을 누가 올려도 결과가 같습니다. 개인정보(전화·계좌·주민번호)는 어떤 칸에도 적지 않습니다.']
    ];
    var colLetter = function (i) { return String.fromCharCode(65 + i); };
    var pIdx = function (k) { for (var i = 0; i < PCOLS.length; i++) if (PCOLS[i].key === k) return colLetter(i); };
    var bIdx = function (k) { for (var i = 0; i < BCOLS.length; i++) if (BCOLS[i].key === k) return colLetter(i); };
    var listRef = function (col, n) { return "'목록'!$" + col + '$2:$' + col + '$' + (n + 1); };
    return [
      { name: '제품', rows: prows, header: PCOLS.map(function (c) { return c.secret ? 2 : 1; }), freeze: true,
        widths: [18, 16, 42, 26, 18, 30, 18, 15, 15, 12, 18, 18, 28, 40, 8],
        validations: [
          { sqref: pIdx('c') + '2:' + pIdx('c') + '3000', ref: listRef('A', CATS.length) },
          { sqref: pIdx('brand') + '2:' + pIdx('brand') + '3000', ref: listRef('C', Math.max(brandList.length, 1)), warn: true },
          { sqref: pIdx('currency') + '2:' + pIdx('currency') + '3000', ref: listRef('G', 2) },
          { sqref: pIdx('pub') + '2:' + pIdx('pub') + '3000', ref: listRef('H', 2) }
        ] },
      { name: '브랜드', rows: brows, header: BCOLS.map(function (c) { return c.secret ? 2 : 1; }), freeze: true,
        widths: [16, 22, 18, 34, 40, 14],
        validations: [{ sqref: bIdx('scope') + '2:' + bIdx('scope') + '200', ref: listRef('I', 2) }] },
      { name: '목록', rows: lists, header: [1, 1, 1, 1, 1, 1, 1, 1, 1], widths: [30, 3, 18, 24, 18, 3, 8, 6, 14] },
      { name: '작성 기준', rows: guide, header: [1], widths: [130] }
    ];
  }
  function exportSheets(current, brandId) {
    var trade = current.trade || {}, btrade = current.btrade || {};
    var b = (current.brands || []).filter(function (x) { return x.id === brandId; })[0];
    var rows = (current.products || []).filter(function (p) { return p.brand_id === brandId; })
      .sort(function (a, c) { return (a.sort || 0) - (c.sort || 0) || (a.id < c.id ? -1 : 1); })
      .map(function (p) {
        var d = p.data || {}, t = trade[p.id] || {}, cat = parseCat(d.c);
        return [p.id, p.brand_id, d.n || '', d.k || '', d.v || '', cat ? catLabel(cat) : (d.c || ''), d.l || '', d.p == null ? '' : Number(d.p),
          t.supply == null ? '' : Number(t.supply), t.supply == null ? '' : (t.currency || 'USD'), t.moq || '', t.barcode || '', t.memo || '', t.img_url || '', p.published ? 'Y' : 'N'];
      });
    var bt = btrade[brandId] || {}, bd = (b && b.data) || {};
    return templateSheets({ brands: current.brands, productRows: rows.length ? rows : [], brandRows: [[brandId, bd.name || '', bd.kr || '', bt.site_url || '', bt.terms || '', '일부']] });
  }

  /* ---------- xlsx 읽기·쓰기 (외부 라이브러리 없이) ---------- */
  function u16(b, o) { return b[o] | (b[o + 1] << 8); }
  function u32(b, o) { return (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0; }
  function inflateRaw(u8) {
    var ds = new DecompressionStream('deflate-raw');
    return new Response(new Blob([u8]).stream().pipeThrough(ds)).arrayBuffer().then(function (ab) { return new Uint8Array(ab); });
  }
  function unzip(bytes) {
    var b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes), eocd = -1;
    for (var i = b.length - 22; i >= Math.max(0, b.length - 65557); i--) if (u32(b, i) === 0x06054b50) { eocd = i; break; }
    if (eocd < 0) return Promise.reject(new Error('xlsx 파일이 아닙니다. 엑셀에서 「Excel 통합 문서(.xlsx)」로 저장해 주세요'));
    var count = u16(b, eocd + 10), off = u32(b, eocd + 16), files = {}, jobs = [], dec = new TextDecoder('utf-8');
    for (var n = 0; n < count; n++) {
      if (u32(b, off) !== 0x02014b50) return Promise.reject(new Error('파일이 깨져 있습니다'));
      var method = u16(b, off + 10), csize = u32(b, off + 20), nlen = u16(b, off + 28), elen = u16(b, off + 30), clen = u16(b, off + 32), lho = u32(b, off + 42);
      var name = dec.decode(b.subarray(off + 46, off + 46 + nlen));
      var start = lho + 30 + u16(b, lho + 26) + u16(b, lho + 28), data = b.subarray(start, start + csize);
      (function (name, method, data) {
        if (!/\.(xml|rels)$/.test(name)) return;
        if (method === 0) files[name] = data;
        else if (method === 8) jobs.push(inflateRaw(data).then(function (x) { files[name] = x; }));
      })(name, method, data);
      off += 46 + nlen + elen + clen;
    }
    return Promise.all(jobs).then(function () { var out = {}; Object.keys(files).forEach(function (k) { out[k] = dec.decode(files[k]); }); return out; });
  }
  function xmlText(s) {
    return s.replace(/_x([0-9A-Fa-f]{4})_/g, function (_, h) { return String.fromCharCode(parseInt(h, 16)); })
      .replace(/&(#x[0-9a-fA-F]+|#\d+|lt|gt|amp|quot|apos);/g, function (_, e) {
        if (e[0] === '#') return String.fromCodePoint(e[1] === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10));
        return { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" }[e];
      });
  }
  function attrs(s) { var o = {}, re = /([\w:]+)="([^"]*)"/g, m; while ((m = re.exec(s))) o[m[1]] = xmlText(m[2]); return o; }
  function tTexts(s) { var out = '', re = /<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g, m; s = s.replace(/<rPh[\s\S]*?<\/rPh>/g, ''); while ((m = re.exec(s))) out += xmlText(m[1]); return out; }
  function colIndex(ref) { var m = /^([A-Z]+)/.exec(ref || ''), n = 0; if (!m) return -1; for (var i = 0; i < m[1].length; i++) n = n * 26 + (m[1].charCodeAt(i) - 64); return n - 1; }
  function readXlsx(bytes) {
    return unzip(bytes).then(function (f) {
      var wb = f['xl/workbook.xml']; if (!wb) throw new Error('엑셀 통합 문서가 아닙니다');
      var rels = {}, rre = /<Relationship\s([^>]*)\/?>/g, m;
      while ((m = rre.exec(f['xl/_rels/workbook.xml.rels'] || ''))) { var a = attrs(m[1]); rels[a.Id] = a.Target; }
      var ss = [], sre = /<si>([\s\S]*?)<\/si>|<si\/>/g;
      while ((m = sre.exec(f['xl/sharedStrings.xml'] || ''))) ss.push(m[1] == null ? '' : tTexts(m[1]));
      var sheets = {}, shre = /<sheet\s([^>]*)\/?>/g;
      while ((m = shre.exec(wb))) {
        var sa = attrs(m[1]), target = rels[sa['r:id']]; if (!target) continue;
        var path = target.charAt(0) === '/' ? target.slice(1) : 'xl/' + target.replace(/^\.\//, '');
        var xml = f[path]; if (xml == null) continue;
        var rows = [], rowre = /<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g, rm, ri = 0;
        while ((rm = rowre.exec(xml))) {
          var ra = attrs(rm[1]); ri = ra.r ? Number(ra.r) - 1 : ri;
          if (!(ri < MAX_ROWS)) throw new Error('줄이 너무 많습니다(시트마다 ' + MAX_ROWS + '줄까지)');
          var row = [], cre = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g, cm2, ci = 0;
          while ((cm2 = cre.exec(rm[2] || ''))) {
            var ca = attrs(cm2[1]), body = cm2[2] || '', idx = ca.r ? colIndex(ca.r) : ci, val = '';
            if (!(idx < 200)) continue;
            var vm = /<v>([\s\S]*?)<\/v>/.exec(body);
            if (ca.t === 'e') val = BAD + (vm ? xmlText(vm[1]) : '오류');
            else if (!vm && /<f[\s>]/.test(body) && ca.t !== 'inlineStr') val = BAD + '계산 안 된 수식';
            else if (ca.t === 's') val = vm ? (ss[Number(vm[1])] || '') : '';
            else if (ca.t === 'inlineStr') val = tTexts(body);
            else if (ca.t === 'b') val = vm ? (vm[1] === '1' ? 'TRUE' : 'FALSE') : '';
            else val = vm ? xmlText(vm[1]) : '';
            if (val !== '' && (ca.t == null || ca.t === 'n') && /^-?\d+\.\d{6,}$/.test(val)) val = String(Math.round(Number(val) * 1e6) / 1e6);
            row[idx] = val; ci = idx + 1;
          }
          for (var k = 0; k < row.length; k++) if (row[k] == null) row[k] = '';
          rows[ri] = row; ri++;
        }
        for (var q = 0; q < rows.length; q++) if (!rows[q]) rows[q] = [];
        sheets[sa.name] = rows;
      }
      return sheets;
    });
  }
  function readCsv(text) {
    text = String(text).replace(/^﻿/, '');
    var rows = [], row = [], cur = '', q = false;
    for (var i = 0; i < text.length; i++) {
      var ch = text[i];
      if (q) { if (ch === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; }
      else if (ch === '"') q = true;
      else if (ch === ',') { row.push(cur); cur = ''; }
      else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cur); rows.push(row); row = []; cur = ''; }
      else cur += ch;
    }
    if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
    return { '제품': rows };
  }
  function readFile(name, bytes) {
    if (/\.csv$/i.test(name)) return Promise.resolve(readCsv(new TextDecoder('utf-8').decode(bytes)));
    if (/\.xls$/i.test(name)) return Promise.reject(new Error('옛 엑셀 형식(.xls)입니다. 엑셀에서 「다른 이름으로 저장 → Excel 통합 문서(.xlsx)」로 저장해 주세요'));
    return readXlsx(bytes);
  }

  var CRC = (function () { var t = new Uint32Array(256); for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function crc32(b) { var c = 0xffffffff; for (var i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
  function zipStore(files) {
    var enc = new TextEncoder(), parts = [], cd = [], off = 0;
    files.forEach(function (f) {
      var name = enc.encode(f.name), data = typeof f.data === 'string' ? enc.encode(f.data) : f.data, crc = crc32(data);
      var lh = new Uint8Array(30 + name.length), v = new DataView(lh.buffer);
      v.setUint32(0, 0x04034b50, true); v.setUint16(4, 20, true); v.setUint16(6, 0x0800, true); v.setUint16(8, 0, true);
      v.setUint32(14, crc, true); v.setUint32(18, data.length, true); v.setUint32(22, data.length, true); v.setUint16(26, name.length, true);
      lh.set(name, 30); parts.push(lh, data);
      var ce = new Uint8Array(46 + name.length), w = new DataView(ce.buffer);
      w.setUint32(0, 0x02014b50, true); w.setUint16(4, 20, true); w.setUint16(6, 20, true); w.setUint16(8, 0x0800, true);
      w.setUint32(16, crc, true); w.setUint32(20, data.length, true); w.setUint32(24, data.length, true); w.setUint16(28, name.length, true); w.setUint32(42, off, true);
      ce.set(name, 46); cd.push(ce);
      off += lh.length + data.length;
    });
    var cdLen = cd.reduce(function (s, x) { return s + x.length; }, 0), end = new Uint8Array(22), e = new DataView(end.buffer);
    e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, cdLen, true); e.setUint32(16, off, true);
    var all = parts.concat(cd, [end]), size = all.reduce(function (s, x) { return s + x.length; }, 0), out = new Uint8Array(size), p = 0;
    all.forEach(function (x) { out.set(x, p); p += x.length; });
    return out;
  }
  function xesc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, ''); }
  function colName(i) { var s = ''; i++; while (i > 0) { var r = (i - 1) % 26; s = String.fromCharCode(65 + r) + s; i = Math.floor((i - 1) / 26); } return s; }
  function writeXlsx(sheets) {
    var files = [];
    var ct = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
      sheets.map(function (s, i) { return '<Override PartName="/xl/worksheets/sheet' + (i + 1) + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'; }).join('') + '</Types>';
    files.push({ name: '[Content_Types].xml', data: ct });
    files.push({ name: '_rels/.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>' });
    files.push({ name: 'xl/workbook.xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' +
      sheets.map(function (s, i) { return '<sheet name="' + xesc(s.name) + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>'; }).join('') + '</sheets></workbook>' });
    files.push({ name: 'xl/_rels/workbook.xml.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      sheets.map(function (s, i) { return '<Relationship Id="rId' + (i + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>'; }).join('') +
      '<Relationship Id="rId' + (sheets.length + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>' });
    files.push({ name: 'xl/styles.xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE8EEF6"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFCE4D6"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/><xf numFmtId="0" fontId="1" fillId="3" borderId="0" xfId="0" applyFont="1" applyFill="1"/><xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs></styleSheet>' });
    sheets.forEach(function (s, si) {
      var x = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">';
      if (s.freeze) x += '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>';
      if (s.widths) x += '<cols>' + s.widths.map(function (w, i) { return '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + w + '" customWidth="1"/>'; }).join('') + '</cols>';
      x += '<sheetFormatPr defaultRowHeight="16"/><sheetData>';
      s.rows.forEach(function (row, ri) {
        x += '<row r="' + (ri + 1) + '">';
        row.forEach(function (v, ci) {
          if (v === '' || v == null) return;
          var ref = colName(ci) + (ri + 1), st = ri === 0 && s.header ? (s.header[ci] || 1) : 0;
          if (typeof v === 'number' && isFinite(v)) x += '<c r="' + ref + '"' + (st ? ' s="' + st + '"' : '') + '><v>' + v + '</v></c>';
          else x += '<c r="' + ref + '" t="inlineStr"' + (st ? ' s="' + st + '"' : '') + '><is><t xml:space="preserve">' + xesc(v) + '</t></is></c>';
        });
        x += '</row>';
      });
      x += '</sheetData>';
      if (s.validations && s.validations.length) {
        x += '<dataValidations count="' + s.validations.length + '">' + s.validations.map(function (dv) {
          return '<dataValidation type="list" allowBlank="1" showErrorMessage="1"' + (dv.warn ? ' errorStyle="warning"' : '') + ' sqref="' + dv.sqref + '"><formula1>' + xesc(dv.ref) + '</formula1></dataValidation>';
        }).join('') + '</dataValidations>';
      }
      x += '</worksheet>';
      files.push({ name: 'xl/worksheets/sheet' + (si + 1) + '.xml', data: x });
    });
    return zipStore(files);
  }

  return {
    VERSION: VERSION, CATS: CATS, PCOLS: PCOLS, BCOLS: BCOLS, LABEL: LABEL,
    readXlsx: readXlsx, readCsv: readCsv, readFile: readFile, writeXlsx: writeXlsx,
    plan: plan, apply: apply, summary: summary, fmt: fmt,
    templateSheets: templateSheets, exportSheets: exportSheets,
    newProductId: newProductId, matchKey: matchKey, parseCat: parseCat, piiReason: piiReason
  };
});
