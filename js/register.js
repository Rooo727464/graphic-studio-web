/* =====================================================================
   หน้าสมัครสมาชิก (ชื่อบัญชี + รหัสผ่าน ไม่ต้องใช้อีเมล)
   ===================================================================== */
runPage(async () => {
  await boot({ auth: 'guest' });
  setupPasswordToggles();
  if (safeNext()) $('#loginLink').href = 'login.html?next=' + encodeURIComponent(safeNext());

  const form = $('#registerForm');
  const username = $('#username');
  const pw = $('#password');
  const pw2 = $('#password2');
  const nameMsg = $('#usernameMsg');
  let lastChecked = { name: '', ok: false };

  // ตรวจชื่อบัญชีระหว่างพิมพ์ (ว่างไหม / รูปแบบถูกไหม)
  const checkName = debounce(async () => {
    const name = username.value.trim();
    if (!name) { nameMsg.textContent = ''; return; }
    const problem = checkUsername(name);
    if (problem) { showNameMsg(problem, false); return; }
    nameMsg.className = 'field-msg muted'; nameMsg.textContent = 'กำลังตรวจสอบ...';
    try {
      const ok = await isUsernameAvailable(name);
      if (username.value.trim() !== name) return;
      lastChecked = { name, ok };
      showNameMsg(ok ? '✓ ใช้ชื่อนี้ได้' : 'ชื่อนี้มีคนใช้แล้ว ลองชื่ออื่นนะ', ok);
    } catch (e) { nameMsg.textContent = ''; }
  }, 450);

  function showNameMsg(text, ok) {
    nameMsg.className = 'field-msg ' + (ok ? 'ok' : 'err');
    nameMsg.textContent = text;
    username.classList.toggle('invalid', !ok);
  }

  username.addEventListener('input', checkName);
  pw.addEventListener('input', () => { renderStrength($('#strengthBar'), pw.value); checkMatch(); });
  pw2.addEventListener('input', checkMatch);
  function checkMatch() {
    const m = $('#password2Msg');
    if (!pw2.value) { m.textContent = ''; pw2.classList.remove('invalid'); return true; }
    const ok = pw.value === pw2.value;
    m.className = 'field-msg ' + (ok ? 'ok' : 'err');
    m.textContent = ok ? '✓ รหัสผ่านตรงกัน' : 'รหัสผ่านไม่ตรงกัน';
    pw2.classList.toggle('invalid', !ok);
    return ok;
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const alertBox = $('#formAlert');
    alertBox.innerHTML = '';
    const name = username.value.trim();
    const problem = checkUsername(name);
    const fail = (msg, field) => {
      alertBox.innerHTML = `<div class="alert alert-error">${esc(msg)}</div>`;
      if (field) field.focus();
    };
    if (problem) return fail(problem, username);
    if (pw.value.length < PASSWORD_MIN) return fail(`รหัสผ่านต้องยาวอย่างน้อย ${PASSWORD_MIN} ตัวอักษร`, pw);
    if (pw.value !== pw2.value) return fail('ยืนยันรหัสผ่านไม่ตรงกัน', pw2);

    const btn = $('#submitBtn');
    setLoading(btn, true);
    try {
      if (!(lastChecked.name === name && lastChecked.ok) && !(await isUsernameAvailable(name))) {
        showNameMsg('ชื่อนี้มีคนใช้แล้ว ลองชื่ออื่นนะ', false);
        throw new Error('ชื่อบัญชีนี้มีคนใช้แล้ว');
      }
      await signUp(name, pw.value);
      flash(`ยินดีต้อนรับ ${name}! สมัครสมาชิกสำเร็จ 🎉`, 'success');
      location.href = safeNext() || 'index.html';
    } catch (err) {
      console.error(err);
      fail(thaiError(err));
      setLoading(btn, false);
    }
  });
});
