/* =====================================================================
   หน้าเข้าสู่ระบบ (ใช้ชื่อบัญชี + รหัสผ่าน)
   ===================================================================== */
runPage(async () => {
  await boot({ auth: 'guest' });
  setupPasswordToggles();
  if (safeNext()) $('#registerLink').href = 'register.html?next=' + encodeURIComponent(safeNext());
  $('#username').focus();

  $('#loginForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const alertBox = $('#formAlert');
    alertBox.innerHTML = '';
    const username = $('#username').value.trim();
    const password = $('#password').value;
    if (!username || !password) {
      alertBox.innerHTML = '<div class="alert alert-error">กรอกชื่อบัญชีและรหัสผ่านให้ครบ</div>';
      return;
    }
    const btn = $('#submitBtn');
    setLoading(btn, true);
    try {
      await signIn(username, password);
      flash('เข้าสู่ระบบสำเร็จ ยินดีต้อนรับ 👋', 'success');
      location.href = safeNext() || 'index.html';
    } catch (err) {
      console.error(err);
      alertBox.innerHTML = `<div class="alert alert-error">${esc(thaiError(err))}</div>`;
      $('#password').select();
      setLoading(btn, false);
    }
  });
});
