/* K-Beauty 카탈로그 — 공개 브로셔 데이터 읽기 (2026-12-01)
   config.js에 Supabase 설정이 있으면 원장의 catalog_public()을 한 번 부르고(공개로 켠 것만 옴),
   없거나 실패하면 같은 폴더의 data/catalog.json을 읽는다(예전 방식, 비상용).
   반환 모양은 예전 catalog.json과 같다. images 값만 Supabase 저장소 주소로 바꿔 준다.
   공급가·MOQ·바코드는 원장의 비공개 표에 있어 이 경로로는 오지 않는다(DB 권한으로 막힘). */
(function () {
  'use strict';
  function keyRole(k) {
    k = String(k || '');
    if (/^sb_secret_/.test(k)) return 'secret';
    if (/^sb_publishable_/.test(k)) return 'anon';
    try { var p = k.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'); return JSON.parse(atob(p + '==='.slice((p.length + 3) % 4))).role || 'unknown'; }
    catch (e) { return 'unknown'; }
  }
  function fromStatic() {
    return fetch('data/catalog.json').then(function (r) { if (!r.ok) throw new Error('catalog.json ' + r.status); return r.json(); })
      .then(function (d) { d._source = 'static'; return d; });
  }
  function fromLedger(c) {
    if (keyRole(c.supabaseAnonKey) !== 'anon') return Promise.reject(new Error('config.js holds a non-public key; refusing to use it'));
    var base = String(c.supabaseUrl).replace(/\/+$/, '');
    var ctl = window.AbortController ? new AbortController() : null;
    if (ctl) setTimeout(function () { ctl.abort(); }, 6000);   // 원장이 멈춰 응답이 없으면 6초 뒤 사본으로
    return fetch(base + '/rest/v1/rpc/catalog_public', {
      method: 'POST', signal: ctl ? ctl.signal : undefined,
      headers: { apikey: c.supabaseAnonKey, Authorization: 'Bearer ' + c.supabaseAnonKey, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: '{}', cache: 'no-store'
    }).then(function (r) { if (!r.ok) throw new Error('catalog_public ' + r.status); return r.json(); })
      .then(function (d) {
        if (!d || !Array.isArray(d.products) || !Array.isArray(d.brands)) throw new Error('catalog_public: unexpected shape');
        // 원장 값은 HTML 속성에 들어가므로 정해진 모양만 받는다(저장소 경로 또는 data 이미지)
        var img = {}, pub = base + '/storage/v1/object/public/';
        Object.keys(d.images || {}).forEach(function (k) {
          var v = String(d.images[k] || '');
          if (/^catalog-images\/[A-Za-z0-9._-]{1,80}$/.test(v)) img[k] = pub + v;
          else if (/^data:image\/(webp|png|jpeg);base64,[A-Za-z0-9+\/=]+$/.test(v)) img[k] = v;
        });
        d.images = img; d._source = 'ledger';
        return d;
      });
  }
  window.KBCatalog = {
    load: function () {
      var c = window.CATALOG_CONFIG;
      if (!(c && c.supabaseUrl && c.supabaseAnonKey)) return fromStatic();
      return fromLedger(c).catch(function (e) { console.warn('Live catalog unavailable, showing the saved copy:', e && e.message); return fromStatic(); });
    }
  };
})();
