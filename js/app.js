/* =====================================================================
   Graphic Studio : ไฟล์กลาง ใช้ร่วมกันทุกหน้า
   - เชื่อมต่อ Supabase (ฐานข้อมูล + ระบบสมาชิก + ที่เก็บรูป)
   - วาดเมนูด้านบน / ส่วนท้าย / หน้าโหลด
   - ฟังก์ชันช่วยต่าง ๆ เช่น แจ้งเตือน กล่องยืนยัน ย่อรูป ดึงจานสี
   ===================================================================== */
'use strict';

const CATEGORIES = [
  'ภาพวาดดิจิทัล', 'ภาพวาดมือ / สีน้ำ / สีไม้', 'กราฟิกดีไซน์ / โปสเตอร์',
  'โลโก้ / อัตลักษณ์', 'ภาพถ่าย', '3D / โมเดล', 'อื่น ๆ'
];
const USERNAME_RULE = /^[A-Za-z0-9_ก-๙]{3,20}$/;           // ต้องตรงกับในฐานข้อมูล
const RESERVED_NAMES = ['admin', 'administrator', 'root', 'system', 'แอดมิน'];
const PASSWORD_MIN = 6;
const EMAIL_DOMAIN = 'users.graphic-studio.invalid';        // อีเมลจำลอง ไม่มีใครใช้ได้จริง

// สถานะรวมของเว็บ
const GS = { sb: null, me: null, session: null };
let sb = null;   // ตัวเชื่อมต่อ Supabase (ใช้ได้ทุกไฟล์)

class StopPage extends Error {}   // ใช้หยุดการทำงานของหน้าแบบไม่ถือว่าเป็นข้อผิดพลาด

/* =====================================================================
   1) เริ่มต้นหน้าเว็บ
   ===================================================================== */
/**
 * เรียกตอนเปิดทุกหน้า
 * @param {object} opt
 *   auth : 'any' (ใครก็เข้าได้) | 'required' (ต้องล็อกอิน) | 'guest' (เฉพาะคนยังไม่ล็อกอิน)
 *   admin: true = เฉพาะแอดมิน
 */
async function boot(opt = {}) {
  // optionalDb: true = หน้านี้แสดงเนื้อหาได้แม้ยังเชื่อมฐานข้อมูลไม่ได้ (เช่น หน้าแนะนำการออกแบบ)
  const { auth = 'any', admin = false, optionalDb = false } = opt;
  renderShell();

  const problem = configProblem();
  if (problem) {
    if (optionalDb) { renderNav(); return null; }
    showSetupNotice(problem);
    throw new StopPage();
  }

  sb = GS.sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false }
  });

  try {
    await withTimeout(loadSession(), 15000);
  } catch (err) {
    console.error(err);
    if (optionalDb) { GS.me = null; renderNav(); return null; }
    showConnectionError(err);
    throw new StopPage();
  }

  renderNav();
  showFlash();

  // ออกจากระบบจากอีกแท็บ → รีเฟรชหน้านี้ด้วย
  sb.auth.onAuthStateChange((event) => {
    if (event === 'SIGNED_OUT' && GS.me && !GS.signingOut) location.reload();
  });

  if (auth === 'required' && !GS.me) {
    flash('กรุณาเข้าสู่ระบบก่อน', 'info');
    location.replace('login.html?next=' + encodeURIComponent(currentPage()));
    throw new StopPage();
  }
  if (auth === 'guest' && GS.me) {
    location.replace(safeNext() || 'index.html');
    throw new StopPage();
  }
  if (admin && !GS.me?.is_admin) {
    showPageMessage('🔒', 'เฉพาะแอดมินเท่านั้น', 'หน้านี้สำหรับผู้ดูแลเว็บไซต์', '<a class="btn btn-primary" href="index.html">กลับหน้าแรก</a>');
    throw new StopPage();
  }
  return GS.me;
}

// ใช้ครอบโค้ดของแต่ละหน้า: ถ้าพังจะแสดงข้อความแทนที่จะค้างหน้าโหลด
function runPage(fn) {
  fn().then(hideLoader).catch((err) => {
    hideLoader();
    if (err instanceof StopPage) return;
    console.error(err);
    showPageMessage('😵', 'มีบางอย่างผิดพลาด', thaiError(err), '<button class="btn btn-primary" onclick="location.reload()">ลองใหม่</button>');
  });
}

async function loadSession() {
  const { data, error } = await sb.auth.getSession();
  if (error) throw error;
  GS.session = data.session;
  GS.me = null;
  if (!GS.session) return;
  const { data: profile, error: pErr } = await sb.from('profiles')
    .select('id, username, display_name, bio, avatar_url, avatar_path, is_admin, is_banned, created_at')
    .eq('id', GS.session.user.id).maybeSingle();
  if (pErr) throw pErr;
  if (!profile) {            // บัญชีถูกลบไปแล้ว
    await sb.auth.signOut({ scope: 'local' });
    GS.session = null;
    return;
  }
  GS.me = profile;
}

function withTimeout(promise, ms) {
  return Promise.race([promise, new Promise((_, reject) => setTimeout(() => reject(new Error('TIMEOUT')), ms))]);
}

// ตรวจไฟล์ config.js ว่าใส่ค่าถูกหรือยัง
function configProblem() {
  if (!window.supabase || !window.supabase.createClient) return 'lib';
  if (typeof SUPABASE_URL === 'undefined' || !/^https?:\/\/[^\s]+$/.test(SUPABASE_URL)) return 'url';
  if (typeof SUPABASE_KEY === 'undefined' || SUPABASE_KEY.length < 20 || /\s/.test(SUPABASE_KEY)) return 'key';
  if (/^sb_secret_/.test(SUPABASE_KEY)) return 'secret';
  try {
    const payload = JSON.parse(atob(SUPABASE_KEY.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
    if (payload.role === 'service_role') return 'secret';
  } catch (e) { /* ไม่ใช่คีย์แบบ JWT ก็ไม่เป็นไร */ }
  return null;
}

/* =====================================================================
   2) โครงหน้าเว็บ: เมนู / ส่วนท้าย / หน้าโหลด
   ===================================================================== */
function renderShell() {
  if (document.getElementById('siteHeader')) return;
  const page = currentPageName();
  const link = (href, text) => `<a href="${href}" class="${page === href ? 'active' : ''}">${text}</a>`;

  document.body.insertAdjacentHTML('afterbegin', `
    <a class="skip-link" href="#main">ข้ามไปเนื้อหา</a>
    <header class="navbar" id="siteHeader">
      <div class="container nav-inner">
        <a href="index.html" class="logo" aria-label="Graphic Studio หน้าแรก"><span class="logo-mark">G</span> Graphic<b>Studio</b></a>
        <nav class="nav-links" id="navLinks" aria-label="เมนูหลัก">
          ${link('index.html', 'ผลงานทั้งหมด')}
          ${link('guide.html', 'แนะนำการออกแบบ')}
          ${link('about.html', 'เกี่ยวกับเรา')}
          <span id="navAdminLink"></span>
          <span id="navMobileAuth" class="nav-mobile-only"></span>
        </nav>
        <div class="nav-actions" id="navActions">
          <button class="icon-btn" id="themeBtn" type="button" aria-label="สลับโหมดสว่าง/มืด" title="สลับโหมดสว่าง/มืด"></button>
          <button class="icon-btn nav-toggle" id="navToggle" type="button" aria-label="เปิดเมนู" aria-expanded="false">☰</button>
        </div>
      </div>
    </header>`);

  document.body.insertAdjacentHTML('beforeend', `
    <footer class="footer">
      <div class="container">
        <div class="footer-inner">
          <div class="footer-brand">
            <a href="index.html" class="logo"><span class="logo-mark">G</span> Graphic<b>Studio</b></a>
            <p>ชุมชนแบ่งปันผลงานศิลปะ พร้อมเล่าแนวคิด การใช้สี และลายเส้น ให้ทุกคนได้เรียนรู้ไปด้วยกัน</p>
          </div>
          <nav class="footer-links" aria-label="ลิงก์ส่วนท้าย">
            <a href="index.html">ผลงานทั้งหมด</a>
            <a href="guide.html">แนะนำการออกแบบ</a>
            <a href="about.html">เกี่ยวกับเรา</a>
            <a href="about.html#contact">ติดต่อผู้จัดทำ</a>
          </nav>
        </div>
        <div class="footer-bottom">© ${new Date().getFullYear()} Graphic Studio · โครงการจบการศึกษา ระดับ ปวช.3</div>
      </div>
    </footer>
    <div class="toasts" id="toasts" aria-live="polite"></div>`);

  const main = document.querySelector('main');
  if (main && !main.id) main.id = 'main';

  updateThemeButton();
  document.getElementById('themeBtn').addEventListener('click', toggleTheme);
  const toggle = document.getElementById('navToggle');
  toggle.addEventListener('click', () => {
    const open = document.body.classList.toggle('nav-open');
    toggle.setAttribute('aria-expanded', open);
    toggle.textContent = open ? '✕' : '☰';
  });
}

function renderNav() {
  const me = GS.me;
  const actions = document.getElementById('navActions');
  const themeBtn = document.getElementById('themeBtn');
  if (me?.is_admin) {
    document.getElementById('navAdminLink').outerHTML =
      `<a href="admin.html" class="${currentPageName() === 'admin.html' ? 'active' : ''}">🛡️ แอดมิน</a>`;
  }
  let html;
  if (me) {
    html = `
      ${currentPageName() === 'post-create.html' ? '' : `<a href="post-create.html" class="btn btn-primary btn-sm btn-post" title="โพสต์ผลงาน" aria-label="โพสต์ผลงาน"><span class="btn-post-plus">+</span> <span class="btn-post-label">โพสต์ผลงาน</span></a>`}
      <div class="user-menu">
        <button class="user-btn" id="userBtn" type="button" aria-haspopup="true" aria-expanded="false">
          ${avatarHTML(me, 'avatar-sm')}<span class="name">${esc(displayName(me))}</span>
        </button>
        <div class="menu" id="userMenu" role="menu">
          <div class="menu-head"><b>${esc(displayName(me))}</b><span class="muted small">@${esc(me.username)}</span>
            ${me.is_admin ? ' <span class="badge badge-admin">แอดมิน</span>' : ''}</div>
          <a href="profile.html?id=${me.id}" role="menuitem">👤 โปรไฟล์ของฉัน</a>
          <a href="post-create.html" role="menuitem">🎨 โพสต์ผลงานใหม่</a>
          <a href="settings.html" role="menuitem">⚙️ ตั้งค่าบัญชี</a>
          ${me.is_admin ? '<a href="admin.html" role="menuitem">🛡️ หน้าแอดมิน</a>' : ''}
          <button type="button" class="danger" id="logoutBtn" role="menuitem">↩ ออกจากระบบ</button>
        </div>
      </div>`;
  } else {
    const next = ['login.html', 'register.html'].includes(currentPageName()) ? '' : '?next=' + encodeURIComponent(currentPage());
    html = `
      <a href="login.html${next}" class="btn btn-ghost btn-sm">เข้าสู่ระบบ</a>
      <a href="register.html${next}" class="btn btn-primary btn-sm nav-register">สมัครสมาชิก</a>`;
    const mobileAuth = document.getElementById('navMobileAuth');
    if (mobileAuth) mobileAuth.outerHTML = `<a href="register.html${next}" class="nav-mobile-only">✨ สมัครสมาชิก</a>`;
  }
  themeBtn.insertAdjacentHTML('beforebegin', html);
  // ปุ่มกลม "+" มุมขวาล่าง (แสดงเฉพาะบนมือถือ)
  if (me && currentPageName() !== 'post-create.html' && !document.getElementById('fabPost')) {
    document.body.insertAdjacentHTML('beforeend',
      '<a href="post-create.html" class="fab" id="fabPost" aria-label="โพสต์ผลงาน" title="โพสต์ผลงาน">+</a>');
  }

  if (me) {
    const btn = document.getElementById('userBtn');
    const menu = document.getElementById('userMenu');
    const close = () => { menu.classList.remove('open'); btn.setAttribute('aria-expanded', 'false'); };
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const open = menu.classList.toggle('open');
      btn.setAttribute('aria-expanded', open);
    });
    document.addEventListener('click', (e) => { if (!menu.contains(e.target)) close(); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
    document.getElementById('logoutBtn').addEventListener('click', logout);
  }
}

function hideLoader() {
  const el = document.getElementById('loader');
  if (!el || el.classList.contains('hide')) return;
  el.classList.add('hide');
  setTimeout(() => el.remove(), 600);
}

// แสดงข้อความแทนเนื้อหาทั้งหน้า
function showPageMessage(icon, title, text, actionsHTML = '') {
  const main = document.querySelector('main');
  main.innerHTML = `
    <div class="card empty fade-up" style="max-width:560px;margin:40px auto">
      <span class="empty-ico">${icon}</span>
      <h2>${esc(title)}</h2>
      <p>${esc(text)}</p>
      ${actionsHTML}
    </div>`;
  hideLoader();
}

function showSetupNotice(problem) {
  const main = document.querySelector('main');
  const msg = {
    lib: 'โหลดไลบรารี Supabase ไม่สำเร็จ ตรวจสอบอินเทอร์เน็ต แล้วรีเฟรชหน้าอีกครั้ง',
    url: 'ยังไม่ได้ใส่ Project URL ในไฟล์ js/config.js',
    key: 'ยังไม่ได้ใส่ Publishable key ในไฟล์ js/config.js',
    secret: 'คุณใส่ Secret key / service_role key ในไฟล์ js/config.js ซึ่งอันตรายมาก! ให้เปลี่ยนเป็น Publishable key (หรือ anon key) ทันที'
  }[problem];
  main.innerHTML = `
    <div class="card setup-box fade-up">
      <h1>⚙️ ยังเชื่อมต่อฐานข้อมูลไม่ได้</h1>
      <div class="alert ${problem === 'secret' ? 'alert-error' : 'alert-warn'}">${esc(msg)}</div>
      ${problem === 'lib' ? '' : `
      <ol>
        <li>เปิด <b>Supabase Dashboard</b> แล้วเลือกโปรเจกต์ของคุณ</li>
        <li>กดปุ่ม <b>Connect</b> ด้านบน (หรือเมนู Project Settings &gt; API Keys)</li>
        <li>คัดลอก <b>Project URL</b> และ <b>Publishable key</b></li>
        <li>เปิดไฟล์ <code>js/config.js</code> ใน VS Code แล้ววางแทนข้อความ "ใส่ ... ตรงนี้"</li>
        <li>บันทึกไฟล์ (Ctrl + S) แล้วรีเฟรชหน้านี้</li>
      </ol>`}
    </div>`;
  hideLoader();
}

function showConnectionError(err) {
  const timeout = err && err.message === 'TIMEOUT';
  showPageMessage('🔌', 'เชื่อมต่อฐานข้อมูลไม่ได้',
    (timeout ? 'ฐานข้อมูลตอบช้าเกินไป ' : thaiError(err) + ' ') +
    '· ถ้าเป็นโปรเจกต์ Supabase แบบฟรีที่ไม่ได้ใช้นาน ระบบจะพักโปรเจกต์ไว้ ให้เข้า Supabase Dashboard แล้วกด Restore project ก่อน',
    '<button class="btn btn-primary" onclick="location.reload()">ลองใหม่</button>');
}

/* ---------- โหมดสว่าง / มืด ---------- */
function currentTheme() { return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'; }
function setTheme(theme) {
  document.documentElement.dataset.theme = theme;
  try { localStorage.setItem('gs-theme', theme); } catch (e) { /* ไม่เป็นไร */ }
  updateThemeButton();
}
function toggleTheme() { setTheme(currentTheme() === 'dark' ? 'light' : 'dark'); }
function updateThemeButton() {
  const btn = document.getElementById('themeBtn');
  if (btn) btn.textContent = currentTheme() === 'dark' ? '☀️' : '🌙';
}

/* =====================================================================
   3) ระบบสมาชิก (ใช้ชื่อบัญชี ไม่ต้องใช้อีเมล)
   ---------------------------------------------------------------------
   Supabase ต้องมีอีเมลทุกบัญชี เว็บนี้จึงสร้าง "อีเมลจำลอง" แบบสุ่มให้เอง
   (ลงท้ายด้วย .invalid ซึ่งเป็นโดเมนที่ไม่มีอยู่จริง) ผู้ใช้ไม่ต้องรู้หรือจำ
   ตอนล็อกอินจะใช้ชื่อบัญชีค้นหาอีเมลจำลองนั้นให้อัตโนมัติ
   ===================================================================== */
function randomHex(bytes = 8) {
  const arr = new Uint8Array(bytes);
  crypto.getRandomValues(arr);
  return Array.from(arr, (b) => b.toString(16).padStart(2, '0')).join('');
}

function checkUsername(name) {
  name = (name || '').trim();
  if (name.length < 3) return 'ชื่อบัญชีต้องยาว 3 ตัวขึ้นไป';
  if (name.length > 20) return 'ชื่อบัญชียาวได้ไม่เกิน 20 ตัว';
  if (!USERNAME_RULE.test(name)) return 'ใช้ได้เฉพาะ ภาษาไทย a-z A-Z 0-9 และ _ (ห้ามเว้นวรรค)';
  if (RESERVED_NAMES.includes(name.toLowerCase())) return 'ชื่อนี้สงวนไว้ ใช้ไม่ได้';
  return null;
}

async function isUsernameAvailable(name) {
  const { data, error } = await sb.rpc('username_available', { p_username: name.trim() });
  if (error) throw error;
  return data === true;
}

async function signUp(username, password) {
  const email = `gs-${randomHex(8)}@${EMAIL_DOMAIN}`;
  const { data, error } = await sb.auth.signUp({
    email, password,
    options: { data: { username: username.trim(), display_name: username.trim() } }
  });
  if (error) throw error;
  if (!data.session) throw new Error('CONFIRM_EMAIL_ON');
  return data;
}

async function signIn(username, password) {
  const { data: email, error } = await sb.rpc('login_email', { p_username: username.trim() });
  if (error) throw error;
  if (!email) throw new Error('Invalid login credentials');
  const res = await sb.auth.signInWithPassword({ email, password });
  if (res.error) throw res.error;
  return res.data;
}

// ตรวจรหัสผ่านของตัวเอง (ล็อกอินซ้ำด้วยรหัสที่กรอก)
async function verifyMyPassword(password) {
  const email = GS.session?.user?.email;
  if (!email) throw new Error('เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่');
  const { data, error } = await sb.auth.signInWithPassword({ email, password });
  if (error) {
    if (/invalid login credentials/i.test(error.message)) throw new Error('รหัสผ่านไม่ถูกต้อง');
    throw error;
  }
  GS.session = data.session;
  return true;
}

async function logout() {
  GS.signingOut = true;
  try { await sb.auth.signOut(); } catch (e) { /* ไม่เป็นไร */ }
  flash('ออกจากระบบแล้ว แล้วพบกันใหม่นะ 👋', 'success');
  location.href = 'index.html';
}

// ลบไฟล์ทั้งหมดในโฟลเดอร์ของผู้ใช้ (ใช้ตอนลบบัญชี)
async function removeUserFolder(bucket, userId) {
  const { data, error } = await sb.storage.from(bucket).list(userId, { limit: 1000 });
  if (error) throw error;
  const paths = (data || []).filter((f) => f.name && f.id).map((f) => `${userId}/${f.name}`);
  for (let i = 0; i < paths.length; i += 100) {
    const r = await sb.storage.from(bucket).remove(paths.slice(i, i + 100));
    if (r.error) throw r.error;
  }
  return paths.length;
}

// แอดมิน: ลบบัญชีสมาชิก (ลบรูปทั้งหมดของเขาก่อน)
async function adminDeleteUser(userId) {
  await removeUserFolder('artworks', userId);
  await removeUserFolder('avatars', userId);
  const { error } = await sb.rpc('admin_delete_user', { p_user: userId });
  if (error) throw error;
}

async function adminSetBanned(userId, banned) {
  const { error } = await sb.rpc('admin_set_banned', { p_user: userId, p_banned: banned });
  if (error) throw error;
}

// ลบผลงาน (เจ้าของหรือแอดมิน) พร้อมไฟล์รูป
async function deletePost(post) {
  const { data, error } = await sb.from('posts').delete().eq('id', post.id).select('id');
  if (error) throw error;
  if (!data || !data.length) throw new Error('คุณไม่มีสิทธิ์ลบผลงานนี้');
  if (post.image_path) await sb.storage.from('artworks').remove([post.image_path]);
}

/* =====================================================================
   4) แปลงข้อผิดพลาดเป็นภาษาไทย
   ===================================================================== */
function thaiError(err) {
  const msg = String((err && (err.message || err.error_description || err.msg)) || err || '');
  if (/[ก-๙]/.test(msg)) return msg;   // ข้อความไทยจากฐานข้อมูลอยู่แล้ว
  const rules = [
    [/CONFIRM_EMAIL_ON|confirmation email|sending.*email|email.*(invalid|not authorized)|email_address_invalid/i,
      'ระบบสมัครสมาชิกยังตั้งค่าไม่ครบ: ผู้ดูแลต้องปิด "Confirm email" ใน Supabase (Authentication > Sign In / Providers > Email)'],
    [/signups? not allowed|signups are disabled/i, 'ตอนนี้ปิดรับสมัครสมาชิกอยู่ (ผู้ดูแลต้องเปิด Allow new users to sign up ใน Supabase)'],
    [/invalid login credentials/i, 'ชื่อบัญชีหรือรหัสผ่านไม่ถูกต้อง'],
    [/database error saving new user|duplicate key.*username|profiles_username_unique/i, 'ชื่อบัญชีนี้มีคนใช้แล้ว หรือรูปแบบชื่อไม่ถูกต้อง'],
    [/password should be at least|weak.?password/i, `รหัสผ่านต้องยาวอย่างน้อย ${PASSWORD_MIN} ตัวอักษร`],
    [/should be different from the old password|same_password/i, 'รหัสผ่านใหม่ต้องไม่ซ้ำกับรหัสเดิม'],
    [/rate limit|too many requests|over_request_rate_limit/i, 'ทำรายการบ่อยเกินไป รอสักครู่แล้วลองใหม่'],
    [/failed to fetch|networkerror|load failed|network request failed/i, 'เชื่อมต่ออินเทอร์เน็ตหรือฐานข้อมูลไม่ได้'],
    [/jwt expired|invalid jwt|refresh token/i, 'เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่'],
    [/row-level security|permission denied|violates row-level/i, 'คุณไม่มีสิทธิ์ทำรายการนี้ (หรือบัญชีถูกระงับ)'],
    [/duplicate key.*likes|likes_pkey/i, 'คุณกดถูกใจผลงานนี้ไปแล้ว'],
    [/exceeded the maximum allowed size|payload too large|entity too large/i, 'ไฟล์ใหญ่เกินไป'],
    [/mime type|invalid_mime_type/i, 'รองรับเฉพาะไฟล์รูป JPG, PNG หรือ WEBP'],
    [/check constraint|violates check/i, 'ข้อมูลบางช่องไม่ถูกต้อง (ยาวเกินหรือว่างเกินไป)'],
    [/TIMEOUT/, 'ฐานข้อมูลตอบช้าเกินไป ลองใหม่อีกครั้ง']
  ];
  for (const [re, text] of rules) if (re.test(msg)) return text;
  return 'เกิดข้อผิดพลาด: ' + (msg || 'ไม่ทราบสาเหตุ');
}

/* =====================================================================
   5) ตัวช่วยแสดงผล
   ===================================================================== */
// กันโค้ดอันตราย (XSS): แปลงอักขระพิเศษก่อนใส่ลงหน้าเว็บทุกครั้ง
function esc(text) {
  return String(text ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function $(sel, root = document) { return root.querySelector(sel); }
function $$(sel, root = document) { return Array.from(root.querySelectorAll(sel)); }
function getParam(name) { return new URLSearchParams(location.search).get(name); }
function currentPageName() { return location.pathname.split('/').pop() || 'index.html'; }
function currentPage() { return currentPageName() + location.search + location.hash; }
function safeNext() {
  const next = getParam('next');
  // อนุญาตเฉพาะหน้าในเว็บเราเอง (กันการพาไปเว็บอื่น)
  return next && /^[a-z0-9-]+\.html([?#].*)?$/i.test(next) ? next : null;
}
function displayName(p) { return (p && (p.display_name || p.username)) || 'ไม่ทราบชื่อ'; }
function formatNumber(n) { return Number(n || 0).toLocaleString('th-TH'); }

function timeAgo(iso) {
  const diff = (Date.now() - new Date(iso)) / 1000;
  if (diff < 60) return 'เมื่อสักครู่';
  if (diff < 3600) return Math.floor(diff / 60) + ' นาทีที่แล้ว';
  if (diff < 86400) return Math.floor(diff / 3600) + ' ชั่วโมงที่แล้ว';
  if (diff < 604800) return Math.floor(diff / 86400) + ' วันที่แล้ว';
  return fullDate(iso, false);
}
function fullDate(iso, withTime = true) {
  const opt = { day: 'numeric', month: 'short', year: 'numeric' };
  if (withTime) Object.assign(opt, { hour: '2-digit', minute: '2-digit' });
  return new Date(iso).toLocaleString('th-TH', opt);
}

// รูปโปรไฟล์: มีรูปใช้รูป ไม่มีใช้ตัวอักษรแรกของชื่อ
function avatarHTML(p, size = '') {
  const letter = esc(Array.from(displayName(p))[0] || '?').toUpperCase();
  const img = p && p.avatar_url
    ? `<img src="${esc(p.avatar_url)}" alt="" loading="lazy" onerror="this.remove()">` : '';
  return `<span class="avatar ${size}" aria-hidden="true">${letter}${img}</span>`;
}

function userBadges(p, postOwnerId) {
  let html = '';
  if (p?.is_admin || p?.author_is_admin) html += ' <span class="badge badge-admin">แอดมิน</span>';
  if (postOwnerId && p?.id === postOwnerId) html += ' <span class="badge badge-owner">เจ้าของผลงาน</span>';
  return html;
}

// การ์ดผลงาน 1 ใบ (ใช้จากมุมมอง post_feed)
function artCard(post) {
  return `
    <a href="post.html?id=${post.id}" class="art-card">
      <div class="art-thumb"><img src="${esc(post.image_url)}" alt="${esc(post.title)}" loading="lazy"
        onload="this.classList.add('loaded')" onerror="this.classList.add('loaded')"></div>
      <div class="art-body">
        ${post.category ? `<span><span class="tag">${esc(post.category)}</span></span>` : ''}
        <h3 title="${esc(post.title)}">${esc(post.title)}</h3>
        <p class="excerpt">${esc(post.concept)}</p>
        <div class="meta">
          <span>${avatarHTML({ display_name: post.display_name, username: post.username, avatar_url: post.avatar_url }, 'avatar-xs')}
            <span class="author-name">${esc(post.display_name || post.username)}</span></span>
          <span class="counts"><span title="ถูกใจ">♥ ${formatNumber(post.like_count)}</span><span title="ความคิดเห็น">💬 ${formatNumber(post.comment_count)}</span></span>
        </div>
      </div>
    </a>`;
}

function skeletonCards(n = 8) {
  return Array.from({ length: n }, () =>
    '<div class="sk-card"><div class="skeleton sk-img"></div><div class="skeleton sk-line"></div><div class="skeleton sk-line short"></div></div>').join('');
}

function emptyState(icon, title, text = '', action = '') {
  return `<div class="empty"><span class="empty-ico">${icon}</span><h3>${esc(title)}</h3>${text ? `<p>${esc(text)}</p>` : ''}${action}</div>`;
}

/* ---------- ข้อความเด้ง ---------- */
function toast(message, type = 'info', ms = 3200) {
  const box = document.getElementById('toasts');
  if (!box) return;
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = message;
  box.appendChild(el);
  setTimeout(() => { el.classList.add('hide'); setTimeout(() => el.remove(), 300); }, ms);
}
// ข้อความข้ามหน้า (เช่น "โพสต์สำเร็จ" หลังเปลี่ยนหน้า)
function flash(message, type = 'success') { sessionStorage.setItem('gs-flash', JSON.stringify({ message, type })); }
function showFlash() {
  const raw = sessionStorage.getItem('gs-flash');
  if (!raw) return;
  sessionStorage.removeItem('gs-flash');
  try { const f = JSON.parse(raw); toast(f.message, f.type); } catch (e) { /* ไม่เป็นไร */ }
}

/* ---------- กล่องยืนยัน (แทน confirm ของเบราว์เซอร์) ---------- */
/**
 * confirmBox({ title, message, ok, danger, input }) → Promise
 *  - ไม่มี input: คืนค่า true/false
 *  - มี input (เช่น ให้กรอกรหัสผ่าน): คืนค่าข้อความที่กรอก หรือ null ถ้ากดยกเลิก
 */
function confirmBox({ title = 'ยืนยัน', message = '', ok = 'ยืนยัน', cancel = 'ยกเลิก', danger = false, input = null } = {}) {
  return new Promise((resolve) => {
    const wrap = document.createElement('div');
    wrap.className = 'modal-backdrop';
    wrap.innerHTML = `
      <div class="modal" role="dialog" aria-modal="true" aria-labelledby="mTitle">
        <h3 id="mTitle">${esc(title)}</h3>
        ${message ? `<p>${esc(message)}</p>` : ''}
        ${input ? `<form class="form" id="mForm"><label>${esc(input.label || '')}
          <input id="mInput" type="${input.type || 'text'}" placeholder="${esc(input.placeholder || '')}" autocomplete="${input.autocomplete || 'off'}"></label></form>` : ''}
        <div class="modal-actions">
          <button type="button" class="btn" id="mCancel">${esc(cancel)}</button>
          <button type="button" class="btn ${danger ? 'btn-danger-solid' : 'btn-primary'}" id="mOk">${esc(ok)}</button>
        </div>
      </div>`;
    document.body.appendChild(wrap);
    const field = wrap.querySelector('#mInput');
    const done = (value) => { wrap.remove(); document.removeEventListener('keydown', onKey); resolve(value); };
    const onOk = () => done(input ? field.value : true);
    const onKey = (e) => { if (e.key === 'Escape') done(input ? null : false); };
    wrap.querySelector('#mCancel').onclick = () => done(input ? null : false);
    wrap.querySelector('#mOk').onclick = onOk;
    wrap.addEventListener('click', (e) => { if (e.target === wrap) done(input ? null : false); });
    if (input) wrap.querySelector('#mForm').addEventListener('submit', (e) => { e.preventDefault(); onOk(); });
    document.addEventListener('keydown', onKey);
    (field || wrap.querySelector('#mOk')).focus();
  });
}

function setLoading(btn, loading) {
  if (!btn) return;
  btn.disabled = loading;
  btn.classList.toggle('is-loading', loading);
}

// ตัวนับตัวอักษรใต้ช่องกรอก: <span class="counter" data-for="idของช่อง"></span>
function setupCounters(root = document) {
  $$('.counter[data-for]', root).forEach((c) => {
    const field = document.getElementById(c.dataset.for);
    if (!field) return;
    const max = Number(field.getAttribute('maxlength')) || 0;
    const update = () => {
      const len = Array.from(field.value).length;
      c.textContent = max ? `${len}/${max}` : `${len}`;
      c.classList.toggle('over', max && len > max);
    };
    field.addEventListener('input', update);
    update();
  });
}

// ปุ่มแสดง/ซ่อนรหัสผ่าน: ใส่ class="pw-wrap" ครอบ input
function setupPasswordToggles(root = document) {
  $$('.pw-wrap', root).forEach((wrap) => {
    if (wrap.querySelector('.pw-toggle')) return;
    const input = wrap.querySelector('input');
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'pw-toggle';
    btn.textContent = '👁';
    btn.setAttribute('aria-label', 'แสดงรหัสผ่าน');
    btn.addEventListener('click', () => {
      const show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      btn.textContent = show ? '🙈' : '👁';
      btn.setAttribute('aria-label', show ? 'ซ่อนรหัสผ่าน' : 'แสดงรหัสผ่าน');
    });
    wrap.appendChild(btn);
  });
}

// ความแข็งแรงของรหัสผ่าน 0-4
function passwordScore(pw) {
  let s = 0;
  if (pw.length >= PASSWORD_MIN) s++;
  if (pw.length >= 10) s++;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) s++;
  if (/\d/.test(pw) && /[^A-Za-z0-9]/.test(pw)) s++;
  return s;
}
function renderStrength(bar, pw) {
  const s = pw ? Math.max(1, passwordScore(pw)) : 0;
  const colors = ['', '#e5484d', '#f59e0b', '#22c3a6', '#1b9a5a'];
  bar.style.width = (s * 25) + '%';
  bar.style.background = colors[s];
}

function debounce(fn, ms = 400) {
  let t;
  return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
  } catch (e) {
    const ta = document.createElement('textarea');
    ta.value = text; document.body.appendChild(ta); ta.select();
    document.execCommand('copy'); ta.remove();
  }
}

/* =====================================================================
   6) รูปภาพ: ย่อขนาดก่อนอัปโหลด + ดึงจานสี
   ===================================================================== */
function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('เปิดไฟล์รูปนี้ไม่ได้ ลองใช้ไฟล์ JPG หรือ PNG')); };
    img.src = url;
  });
}

/**
 * ย่อรูปให้ด้านยาวไม่เกิน maxSize แล้วแปลงเป็น JPG
 * (ช่วยให้อัปโหลดเร็ว ประหยัดพื้นที่ และลบข้อมูลตำแหน่ง GPS ที่ติดมากับรูปถ่าย)
 * square = true จะครอปเป็นสี่เหลี่ยมจัตุรัส (ใช้กับรูปโปรไฟล์)
 */
async function resizeImage(file, maxSize = 1600, quality = 0.86, square = false) {
  const img = await loadImage(file);
  let sx = 0, sy = 0, sw = img.naturalWidth, sh = img.naturalHeight;
  if (square) {
    const side = Math.min(sw, sh);
    sx = (sw - side) / 2; sy = (sh - side) / 2; sw = sh = side;
  }
  const scale = Math.min(1, maxSize / Math.max(sw, sh));
  const w = Math.round(sw * scale), h = Math.round(sh * scale);
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';                 // พื้นหลังขาวสำหรับรูปโปร่งใส
  ctx.fillRect(0, 0, w, h);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, w, h);
  const blob = await new Promise((res) => canvas.toBlob(res, 'image/jpeg', quality));
  if (!blob) throw new Error('แปลงรูปไม่สำเร็จ');
  return { blob, canvas, width: w, height: h };
}

/** ดึงสีเด่นจากรูป (คืนค่าเป็น ['#aabbcc', ...]) */
function extractPalette(source, count = 6) {
  const size = 72;
  const c = document.createElement('canvas');
  const ratio = source.width / source.height;
  c.width = ratio >= 1 ? size : Math.round(size * ratio);
  c.height = ratio >= 1 ? Math.round(size / ratio) : size;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(source, 0, 0, c.width, c.height);
  const data = ctx.getImageData(0, 0, c.width, c.height).data;
  const buckets = new Map();
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 128) continue;
    const r = data[i], g = data[i + 1], b = data[i + 2];
    const key = (r >> 4) << 8 | (g >> 4) << 4 | (b >> 4);
    const bk = buckets.get(key) || { r: 0, g: 0, b: 0, n: 0 };
    bk.r += r; bk.g += g; bk.b += b; bk.n++;
    buckets.set(key, bk);
  }
  const sorted = [...buckets.values()].sort((a, b) => b.n - a.n)
    .map((bk) => [bk.r / bk.n, bk.g / bk.n, bk.b / bk.n]);
  const picked = [];
  for (const col of sorted) {
    if (picked.every((p) => Math.hypot(p[0] - col[0], p[1] - col[1], p[2] - col[2]) > 48)) picked.push(col);
    if (picked.length >= count) break;
  }
  return picked.map((c) => '#' + c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join(''));
}

function paletteHTML(colors) {
  return colors.map((hex) =>
    `<button type="button" class="sw" data-hex="${esc(hex)}" title="คัดลอกรหัสสี ${esc(hex)}"><i style="background:${esc(hex)}"></i>${esc(hex)}</button>`).join('');
}

// กดที่สีแล้วคัดลอกรหัสสี
document.addEventListener('click', async (e) => {
  const sw = e.target.closest('.palette .sw[data-hex]');
  if (!sw || sw.closest('[data-no-copy]')) return;
  await copyText(sw.dataset.hex);
  toast('คัดลอกรหัสสี ' + sw.dataset.hex + ' แล้ว', 'success', 1800);
});
