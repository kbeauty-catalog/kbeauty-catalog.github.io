/* K-Beauty 카탈로그 관리 화면 — 데이터 계층 (2026-12-01)
   화면(admin/index.html)은 window.KBDB만 부른다. 실제 연결은 아래 백엔드가 맡는다.
     - Supabase 백엔드: ../config.js 의 CATALOG_CONFIG (anon 키만)
     - 시험 백엔드   : window.__KB_TEST_BACKEND__ 가 있으면 그것(로컬 시험에서 PGlite로 연결)
   실제 권한은 DB의 RLS가 정한다. 화면에서 버튼을 숨기는 것은 편의일 뿐이다.

   백엔드가 지켜야 하는 모양(시험 백엔드도 같음)
     kind                                  'supabase' | 'test'
     session()        → Promise<{id,email}|null>
     signIn(email,pw) → Promise<{id,email}>         실패: code 'login_failed'
     signOut()        → Promise
     profile(uid)     → Promise<{id,name,role,active}|null>
     list(table)      → Promise<row[]>               표 전체(1000줄씩 이어 받음)
     insert(table,row)→ Promise<row>                 넣은 행(returning *)
     upsert(table,row)→ Promise<row>                 product_trade / brand_trade / images 전용(기본키 기준)
     update(table, match, patch) → Promise<row[]>    match 예 {id:'anua-12'} 또는 {product_id:'…'}; 바뀐 행이 없으면 permission_denied
     remove(table, match)        → Promise
     mergeData(table, id, patch) → Promise           brands/products의 data 일부만(null이면 그 칸 삭제)
     uploadImage(blob, key)      → Promise<{key,path}>   공개 사진 저장소(catalog-images)
     imageUrl(path)              → string            data: 는 그대로, 저장소 경로는 공개 주소로
     uploadInbox(uploadId, file, index) → Promise<{path,name,size}>   비공개 자료함(inbox)
     inboxUrl(path)              → Promise<string>   1시간짜리 내려받기 주소
     changePassword(newPw)       → Promise           로그인한 본인의 비밀번호 바꾸기
     canGoogle                   → boolean           구글 로그인을 쓰는지(config.js googleLogin)
     signInGoogle()              → Promise           구글 화면으로 이동. 돌아오면 session()에 사람이 들어 있다
     staffList()                 → Promise<{id,name,email,role,active,last_sign_in_at}[]>   대표만
     staffSave({email,name,role,active}) → Promise   대표만. 오류 no_account · self_change
   오류 code: login_failed · permission_denied · trade_blocked(공개 칸에 거래 조건) · pii_blocked · auth_expired · not_configured · bad_key · db_error
*/
(function () {
  'use strict';
  var TABLES = ['brands', 'products', 'images', 'site_meta', 'product_trade', 'brand_trade', 'uploads'];
  var KEYS = { brands: 'id', products: 'id', images: 'key', site_meta: 'key', product_trade: 'product_id', brand_trade: 'brand_id', uploads: 'id' };

  function err(code, message) { var e = new Error(message || code); e.code = code; return e; }
  function mapError(e) {
    if (!e) return err('db_error');
    if (e.code && /^(login_failed|permission_denied|trade_blocked|pii_blocked|auth_expired|not_configured|bad_key|weak_password|same_password|no_account|self_change|name_required)$/.test(e.code)) return e;
    var m = String(e.message || e.details || e.hint || e);
    var own = m.match(/\b(no_account|self_change|name_required)\b/); if (own) return err(own[1], m);
    if (/trade_blocked/.test(m)) return err('trade_blocked', m.replace(/^.*trade_blocked:\s*/, ''));
    if (/pii_blocked/.test(m)) return err('pii_blocked', m.replace(/^.*pii_blocked:\s*/, ''));
    if (e.code === '42501' || /row-level security|permission denied|not_found_or_denied/i.test(m)) return err('permission_denied', m);
    if (/JWT|expired|invalid claim/i.test(m)) return err('auth_expired', m);
    return err('db_error', m);
  }
  function keyRole(k) {
    k = String(k || '');
    if (/^sb_secret_/.test(k)) return 'secret';
    if (/^sb_publishable_/.test(k)) return 'anon';
    try { var p = k.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'); return JSON.parse(atob(p + '==='.slice((p.length + 3) % 4))).role || 'unknown'; }
    catch (e) { return 'unknown'; }
  }
  function check(t) { if (TABLES.indexOf(t) < 0) throw err('db_error', 'unknown table ' + t); }
  function safeName(name, i) {
    var ext = (String(name).match(/\.([A-Za-z0-9]{1,8})$/) || [, 'bin'])[1].toLowerCase();
    return (i || 0) + '_' + Date.now().toString(36) + '.' + ext;   // 저장소 이름은 영문·숫자만(원래 이름은 files[].name에 남김)
  }

  /* ───────── Supabase 백엔드 ───────── */
  function supabaseBackend(sb, url, canGoogle) {
    var pubBase = url.replace(/\/+$/, '') + '/storage/v1/object/public/';
    function one(r) { if (r.error) throw mapError(r.error); return r.data; }
    function applyMatch(qb, match) { Object.keys(match).forEach(function (k) { qb = qb.eq(k, match[k]); }); return qb; }
    return {
      kind: 'supabase',
      canGoogle: !!canGoogle,
      session: function () { return sb.auth.getSession().then(function (r) { var u = r.data && r.data.session && r.data.session.user; return u ? { id: u.id, email: u.email } : null; }); },
      signIn: function (email, pw) {
        return sb.auth.signInWithPassword({ email: email, password: pw }).then(function (r) {
          if (r.error) throw err('login_failed', r.error.message);
          return { id: r.data.user.id, email: r.data.user.email };
        });
      },
      signOut: function () { return sb.auth.signOut(); },
      profile: function (uid) { return sb.from('profiles').select('id,name,role,active').eq('id', uid).maybeSingle().then(one); },
      list: function (t) {
        check(t);
        var out = [], size = 1000;
        function page(from) {
          return sb.from(t).select('*').order(KEYS[t]).range(from, from + size - 1).then(function (r) {
            var rows = one(r) || []; out = out.concat(rows);
            return rows.length === size ? page(from + size) : out;
          });
        }
        return page(0);
      },
      insert: function (t, row) { check(t); return sb.from(t).insert(row).select('*').single().then(one); },
      upsert: function (t, row) {
        if (t !== 'product_trade' && t !== 'brand_trade' && t !== 'images') return Promise.reject(err('db_error', 'upsert only for trade tables and images'));
        return sb.from(t).upsert(row, { onConflict: KEYS[t] }).select('*').single().then(one);
      },
      update: function (t, match, patch) {
        check(t);
        return applyMatch(sb.from(t).update(patch), match).select('*').then(function (r) {
          var rows = one(r); if (!rows || !rows.length) throw err('permission_denied', '바뀐 행이 없습니다'); return rows;
        });
      },
      remove: function (t, match) {
        check(t);
        return applyMatch(sb.from(t).delete(), match).select(KEYS[t]).then(function (r) {
          var rows = one(r); if (!rows || !rows.length) throw err('permission_denied', '지울 수 없습니다');
        });
      },
      mergeData: function (t, id, patch) { return sb.rpc('kb_merge_data', { p_table: t, p_id: id, p_patch: patch }).then(one); },
      uploadImage: function (blob, key) {
        var name = key + '.webp';
        return sb.storage.from('catalog-images').upload(name, blob, { contentType: 'image/webp', upsert: true, cacheControl: '31536000' })
          .then(function (r) { if (r.error) throw mapError(r.error); return { key: key, path: 'catalog-images/' + name }; });
      },
      imageUrl: function (path) { return !path ? '' : /^(data:|https?:|blob:)/.test(path) ? path : pubBase + path; },
      uploadInbox: function (uploadId, file, i) {
        var name = uploadId + '/' + safeName(file.name, i);
        return sb.storage.from('inbox').upload(name, file, { upsert: false, contentType: file.type || 'application/octet-stream' })
          .then(function (r) { if (r.error) throw mapError(r.error); return { path: 'inbox/' + name, name: file.name, size: file.size }; });
      },
      changePassword: function (pw) {
        return sb.auth.updateUser({ password: pw }).then(function (r) {
          if (!r.error) return;
          var m = r.error.message;
          throw err(/different from the old/i.test(m) ? 'same_password' : /weak|short|least/i.test(m) ? 'weak_password' : 'db_error', m);
        });
      },
      signInGoogle: function () {
        return sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin + location.pathname, queryParams: { prompt: 'select_account' } } })
          .then(function (r) { if (r.error) throw err('db_error', r.error.message); });
      },
      staffList: function () { return sb.rpc('kb_staff_list').then(one); },
      staffSave: function (s) { return sb.rpc('kb_staff_save', { p_email: s.email, p_name: s.name, p_role: s.role, p_active: s.active }).then(one); },
      inboxUrl: function (path) {
        return sb.storage.from('inbox').createSignedUrl(String(path).replace(/^inbox\//, ''), 3600)
          .then(function (r) { if (r.error) throw mapError(r.error); return r.data.signedUrl; });
      }
    };
  }

  /* ───────── 시작 ───────── */
  window.KBDB = {
    TABLES: TABLES, KEYS: KEYS, mapError: mapError,
    configured: function () {
      var c = window.CATALOG_CONFIG;
      return !!(window.__KB_TEST_BACKEND__ || (c && c.supabaseUrl && c.supabaseAnonKey));
    },
    connect: function () {
      if (window.__KB_TEST_BACKEND__) return Promise.resolve(window.__KB_TEST_BACKEND__);
      var c = window.CATALOG_CONFIG;
      if (!(c && c.supabaseUrl && c.supabaseAnonKey)) return Promise.reject(err('not_configured', 'config.js에 원장 주소가 아직 없습니다'));
      if (keyRole(c.supabaseAnonKey) !== 'anon') return Promise.reject(err('bad_key', 'config.js에 공개(anon) 키가 아닌 키가 들어 있습니다. anon 키로 바꿔 주세요'));
      return new Promise(function (res, rej) {
        if (window.supabase && window.supabase.createClient) return res();
        var s = document.createElement('script');
        s.src = '../vendor/supabase-js-2.45.4.umd.js';   // 외부 CDN 대신 함께 게시한 파일
        s.onload = res; s.onerror = function () { rej(err('db_error', 'Supabase 라이브러리를 불러오지 못했습니다')); };
        document.head.appendChild(s);
      }).then(function () {
        return supabaseBackend(window.supabase.createClient(c.supabaseUrl, c.supabaseAnonKey, { auth: { persistSession: true, autoRefreshToken: true } }), c.supabaseUrl, c.googleLogin === true);
      });
    }
  };
})();
