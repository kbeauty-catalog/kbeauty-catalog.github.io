/* K-Beauty 카탈로그 원장 연결 설정 (공개 브로셔 + 관리 화면이 같이 읽음)
   - 비어 있으면(null) 공개 브로셔는 data/catalog.json을 읽고, 관리 화면은 "연결 전" 안내를 띄운다.
   - Supabase 프로젝트를 만든 뒤 Project URL과 anon(공개, publishable) 키만 넣는다.
   - service_role / secret 키는 절대 넣지 않는다. 넣으면 화면이 연결을 거부한다(이 파일은 공개 저장소에 올라간다).
   - googleLogin: 구글로 로그인. Supabase에 Google 연결을 넣은 뒤 true로 바꾼다. */
window.CATALOG_CONFIG = { supabaseUrl: "https://vzhaolzxcajskenryijp.supabase.co", supabaseAnonKey: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZ6aGFvbHp4Y2Fqc2tlbnJ5aWpwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY1MTY4NTEsImV4cCI6MjExMjA5Mjg1MX0.0_A-38t_TlIKrJL-IN-VskU70Np1c44vCYo61kCqMjM", googleLogin: true };
// 예) window.CATALOG_CONFIG = { supabaseUrl: "https://<프로젝트>.supabase.co", supabaseAnonKey: "<anon 공개 키>" };
