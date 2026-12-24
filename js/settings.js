/* =====================================================================
   หน้าตั้งค่าบัญชี
   - เปลี่ยนชื่อบัญชี (ต้องใส่รหัสผ่าน)
   - เปลี่ยนรหัสผ่าน (ต้องใส่รหัสผ่านเดิม)
   - โหมดสว่าง/มืด, ออกจากระบบทุกอุปกรณ์, ลบบัญชี
   ===================================================================== */
runPage(async () => {
  const me = await boot({ auth: 'required' });
  setupPasswordToggles();
  $('#currentUsername').textContent = '@' + me.username;
  if (me.is_banned) $('#bannedNotice').innerHTML = '<div class="alert alert-warn">บัญชีของคุณถูกระงับการโพสต์และแสดงความคิดเห็นชั่วคราว (ยังตั้งค่าบัญชีได้ตามปกติ)</div>';

  setupUsernameForm(me);
  setupPasswordForm();
  setupTheme();
  $('#signOutAllBtn').addEventListener('click', signOutAll);
  $('#deleteForm').addEventListener('submit', deleteAccount);
});

/* ---------- เปลี่ยนชื่อบัญชี ---------- */
function setupUsernameForm(me) {
  const input = $('#newUsername');
  const msg = $('#newUsernameMsg');
  const show = (text, ok) => { msg.className = 'field-msg ' + (ok ? 'ok' : 'err'); msg.textContent = text; };

  input.addEventListener('input', debounce(async () => {
    const name = input.value.trim();
    if (!name) { msg.textContent = ''; return; }
    const problem = checkUsername(name);
    if (problem) return show(problem, false);
    if (name.toLowerCase() === me.username.toLowerCase() && name !== me.username) return show('✓ เปลี่ยนตัวพิมพ์เล็ก-ใหญ่ได้', true);
    if (name === me.username) return show('นี่คือชื่อบัญชีปัจจุบันของคุณ', false);
    try {
      const ok = await isUsernameAvailable(name);
      if (input.value.trim() === name) show(ok ? '✓ ใช้ชื่อนี้ได้' : 'ชื่อนี้มีคนใช้แล้ว', ok);
    } catch (e) { msg.textContent = ''; }
  }, 450));

  $('#usernameForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = input.value.trim();
    const password = $('#usernamePassword').value;
    const problem = checkUsername(name);
    if (problem) { toast(problem, 'error'); input.focus(); return; }
    if (name === me.username) { toast('ชื่อใหม่เหมือนชื่อเดิม', 'error'); return; }
    if (!password) { toast('กรุณาใส่รหัสผ่าน', 'error'); $('#usernamePassword').focus(); return; }
    const btn = $('#usernameBtn');
    setLoading(btn, true);
    try {
      const { error } = await sb.rpc('change_username', { p_new_username: name, p_password: password });
      if (error) throw error;
      flash(`เปลี่ยนชื่อบัญชีเป็น @${name} แล้ว ครั้งหน้าใช้ชื่อนี้ล็อกอินนะ`, 'success');
      location.reload();
    } catch (err) {
      toast(thaiError(err), 'error', 4500);
      setLoading(btn, false);
    }
  });
}

/* ---------- เปลี่ยนรหัสผ่าน ---------- */
function setupPasswordForm() {
  const pw = $('#newPassword');
  pw.addEventListener('input', () => renderStrength($('#strengthBar'), pw.value));
  $('#passwordForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const oldPw = $('#oldPassword').value;
    const newPw = pw.value;
    if (!oldPw) { toast('กรุณาใส่รหัสผ่านเดิม', 'error'); $('#oldPassword').focus(); return; }
    if (newPw.length < PASSWORD_MIN) { toast(`รหัสผ่านใหม่ต้องยาวอย่างน้อย ${PASSWORD_MIN} ตัวอักษร`, 'error'); pw.focus(); return; }
    if (newPw !== $('#newPassword2').value) { toast('ยืนยันรหัสผ่านใหม่ไม่ตรงกัน', 'error'); $('#newPassword2').focus(); return; }
    if (newPw === oldPw) { toast('รหัสผ่านใหม่ต้องไม่ซ้ำกับรหัสเดิม', 'error'); return; }
    const btn = $('#passwordBtn');
    setLoading(btn, true);
    try {
      await verifyMyPassword(oldPw);                       // 1) ตรวจรหัสเดิม
      const { error } = await sb.auth.updateUser({ password: newPw });   // 2) ตั้งรหัสใหม่
      if (error) throw error;
      $('#passwordForm').reset();
      renderStrength($('#strengthBar'), '');
      toast('เปลี่ยนรหัสผ่านเรียบร้อย 🔒', 'success');
    } catch (err) {
      toast(thaiError(err), 'error', 4500);
    } finally {
      setLoading(btn, false);
    }
  });
}

/* ---------- โหมดสี ---------- */
function setupTheme() {
  const paint = () => $$('#themeSwitch button').forEach((b) => b.classList.toggle('active', b.dataset.theme === currentTheme()));
  paint();
  $('#themeSwitch').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-theme]');
    if (!b) return;
    setTheme(b.dataset.theme);
    paint();
  });
}

/* ---------- ออกจากระบบทุกอุปกรณ์ ---------- */
async function signOutAll() {
  const ok = await confirmBox({ title: 'ออกจากระบบทุกอุปกรณ์?', message: 'คุณจะต้องล็อกอินใหม่ทุกเครื่อง รวมถึงเครื่องนี้', ok: 'ออกจากระบบทั้งหมด' });
  if (!ok) return;
  GS.signingOut = true;
  await sb.auth.signOut({ scope: 'global' });
  flash('ออกจากระบบทุกอุปกรณ์แล้ว', 'success');
  location.href = 'login.html';
}

/* ---------- ลบบัญชี ---------- */
async function deleteAccount(e) {
  e.preventDefault();
  if ($('#deleteConfirm').value.trim() !== 'ลบบัญชี') { toast('พิมพ์คำว่า "ลบบัญชี" ให้ถูกก่อน', 'error'); $('#deleteConfirm').focus(); return; }
  const password = $('#deletePassword').value;
  if (!password) { toast('กรุณาใส่รหัสผ่าน', 'error'); $('#deletePassword').focus(); return; }
  const ok = await confirmBox({ title: 'ยืนยันครั้งสุดท้าย', message: 'ลบบัญชีและข้อมูลทั้งหมดถาวร ใช่ไหม?', ok: 'ลบถาวร', danger: true });
  if (!ok) return;
  const btn = $('#deleteBtn');
  setLoading(btn, true);
  try {
    await verifyMyPassword(password);               // ตรวจรหัสก่อน จะได้ไม่ลบรูปไปฟรี ๆ
    await removeUserFolder('artworks', GS.me.id);   // ลบรูปผลงานทั้งหมด
    await removeUserFolder('avatars', GS.me.id);    // ลบรูปโปรไฟล์
    const { error } = await sb.rpc('delete_my_account', { p_password: password });
    if (error) throw error;
    GS.signingOut = true;
    await sb.auth.signOut({ scope: 'local' });
    flash('ลบบัญชีเรียบร้อยแล้ว ขอบคุณที่เคยร่วมเป็นส่วนหนึ่งของ Graphic Studio 💜', 'success');
    location.href = 'index.html';
  } catch (err) {
    toast(thaiError(err), 'error', 4500);
    setLoading(btn, false);
  }
}
