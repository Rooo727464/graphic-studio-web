/* =====================================================================
   หน้าโปรไฟล์: ข้อมูลสมาชิก + ผลงาน + ผลงานที่ถูกใจ
   เจ้าของโปรไฟล์แก้ไขรูป ชื่อที่แสดง และแนะนำตัวได้ที่หน้านี้
   (ชื่อบัญชี / รหัสผ่าน ต้องเปลี่ยนที่หน้าตั้งค่า)
   ===================================================================== */
let profile = null;
let posts = [];
let newAvatar = null;      // รูปโปรไฟล์ใหม่ที่เลือกไว้ (ยังไม่บันทึก)
let removeAvatar = false;

runPage(async () => {
  const me = await boot();
  let id = getParam('id');
  const u = getParam('u');
  if (!id && !u) {
    if (!me) { location.replace('login.html?next=profile.html'); throw new StopPage(); }
    id = me.id;
  }

  let query = sb.from('profiles').select('id, username, display_name, bio, avatar_url, avatar_path, is_admin, is_banned, created_at');
  query = id ? query.eq('id', id) : query.ilike('username', u.replace(/[\\%_]/g, '\\$&'));
  const { data, error } = await query.maybeSingle();
  if (error && !/invalid input syntax/i.test(error.message)) throw error;
  if (!data) { showPageMessage('👤', 'ไม่พบสมาชิกคนนี้', 'บัญชีอาจถูกลบไปแล้ว', '<a class="btn btn-primary" href="index.html">กลับหน้าแรก</a>'); return; }
  profile = data;
  document.title = `${displayName(profile)} (@${profile.username}) | Graphic Studio`;

  const res = await sb.from('post_feed').select('*').eq('user_id', profile.id).order('created_at', { ascending: false });
  if (res.error) throw res.error;
  posts = res.data;
  render();
});

function render() {
  const me = GS.me;
  const isMe = me && me.id === profile.id;
  const likesReceived = posts.reduce((sum, p) => sum + p.like_count, 0);
  const views = posts.reduce((sum, p) => sum + p.views, 0);

  $('#profileView').innerHTML = `
    <section class="card profile-card fade-up">
      <div class="profile-cover"></div>
      <div class="profile-body">
        ${avatarHTML(profile, 'avatar-lg')}
        <div class="profile-main">
          <h1>${esc(displayName(profile))}${userBadges(profile)}
            ${profile.is_banned ? ' <span class="badge badge-banned">ถูกระงับ</span>' : ''}</h1>
          <div class="handle">@${esc(profile.username)} · เป็นสมาชิกตั้งแต่ ${fullDate(profile.created_at, false)}</div>
          ${profile.bio ? `<p class="profile-bio">${esc(profile.bio)}</p>` : (isMe ? '<p class="profile-bio muted">ยังไม่มีคำแนะนำตัว กด "แก้ไขโปรไฟล์" เพื่อเพิ่มได้เลย</p>' : '')}
          <div class="profile-stats">
            <div><b>${formatNumber(posts.length)}</b>ผลงาน</div>
            <div><b>${formatNumber(likesReceived)}</b>ถูกใจที่ได้รับ</div>
            <div><b>${formatNumber(views)}</b>ยอดเข้าชม</div>
          </div>
        </div>
        <div class="profile-actions">
          ${isMe ? `<button class="btn btn-primary" id="editBtn">✏️ แก้ไขโปรไฟล์</button><a class="btn" href="settings.html">⚙️ ตั้งค่า</a>` : ''}
          ${!isMe && me?.is_admin && !profile.is_admin ? `
            <button class="btn" id="banBtn">${profile.is_banned ? '✅ ยกเลิกระงับ' : '⛔ ระงับการโพสต์'}</button>
            <button class="btn btn-danger" id="deleteUserBtn">🗑️ ลบบัญชี</button>` : ''}
        </div>
      </div>
    </section>

    <section class="card hidden" id="editCard" style="margin-bottom:26px"></section>

    <div class="tabs" role="tablist">
      <button class="active" data-tab="posts" role="tab">ผลงาน <span class="count">${formatNumber(posts.length)}</span></button>
      <button data-tab="likes" role="tab">ผลงานที่ถูกใจ</button>
    </div>
    <div id="tabContent"></div>`;

  showPostsTab();
  $('.tabs').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-tab]');
    if (!b) return;
    $$('.tabs button').forEach((x) => x.classList.toggle('active', x === b));
    if (b.dataset.tab === 'posts') showPostsTab(); else showLikesTab();
  });
  if (isMe) $('#editBtn').addEventListener('click', openEditor);
  if ($('#banBtn')) $('#banBtn').addEventListener('click', toggleBan);
  if ($('#deleteUserBtn')) $('#deleteUserBtn').addEventListener('click', deleteUser);
}

function showPostsTab() {
  const isMe = GS.me && GS.me.id === profile.id;
  $('#tabContent').innerHTML = posts.length
    ? `<div class="grid">${posts.map(artCard).join('')}</div>`
    : emptyState('🖼️', isMe ? 'คุณยังไม่มีผลงาน' : 'ยังไม่มีผลงาน', isMe ? 'เริ่มโพสต์ผลงานชิ้นแรกแล้วเล่าแนวคิดของคุณได้เลย' : '',
      isMe ? '<a class="btn btn-primary" href="post-create.html">+ โพสต์ผลงาน</a>' : '');
}

async function showLikesTab() {
  const box = $('#tabContent');
  box.innerHTML = `<div class="grid">${skeletonCards(4)}</div>`;
  try {
    const { data: likes, error } = await sb.from('likes').select('post_id, created_at').eq('user_id', profile.id)
      .order('created_at', { ascending: false }).limit(60);
    if (error) throw error;
    if (!likes.length) { box.innerHTML = emptyState('♡', 'ยังไม่ได้กดถูกใจผลงานไหนเลย'); return; }
    const { data, error: e2 } = await sb.from('post_feed').select('*').in('id', likes.map((l) => l.post_id));
    if (e2) throw e2;
    const order = new Map(likes.map((l, i) => [l.post_id, i]));
    data.sort((a, b) => order.get(a.id) - order.get(b.id));
    box.innerHTML = `<div class="grid">${data.map(artCard).join('')}</div>`;
  } catch (err) {
    box.innerHTML = emptyState('⚠️', 'โหลดไม่สำเร็จ', thaiError(err));
  }
}

/* ---------- แก้ไขโปรไฟล์ (เจ้าของเท่านั้น) ---------- */
function openEditor() {
  const card = $('#editCard');
  newAvatar = null; removeAvatar = false;
  card.innerHTML = `
    <h2>แก้ไขโปรไฟล์</h2>
    <form class="form" id="profileForm" novalidate>
      <div class="field">
        <span>รูปโปรไฟล์</span>
        <div class="avatar-edit">
          <span id="avatarPreview">${avatarHTML(profile, 'avatar-lg')}</span>
          <div class="actions">
            <label class="btn btn-sm">📷 เลือกรูป<input type="file" id="avatarInput" accept="image/*" hidden></label>
            <button type="button" class="btn btn-sm btn-danger ${profile.avatar_url ? '' : 'hidden'}" id="removeAvatarBtn">ลบรูป</button>
          </div>
        </div>
        <span class="hint">ระบบจะครอปเป็นสี่เหลี่ยมจัตุรัสให้อัตโนมัติ</span>
      </div>
      <label>ชื่อที่แสดง
        <input id="displayName" maxlength="40" required value="${esc(profile.display_name)}">
        <span class="hint">ชื่อนี้จะแสดงบนผลงานและความคิดเห็น (ซ้ำกับคนอื่นได้) ส่วนชื่อบัญชี @${esc(profile.username)} เปลี่ยนได้ที่ <a href="settings.html#username">หน้าตั้งค่า</a></span>
      </label>
      <label>แนะนำตัว
        <textarea id="bio" rows="3" maxlength="300" placeholder="เช่น ชอบวาดภาพทิวทัศน์สีน้ำ กำลังฝึกวาดดิจิทัล">${esc(profile.bio)}</textarea>
        <span class="counter" data-for="bio"></span>
      </label>
      <div class="form-actions">
        <button type="button" class="btn" id="cancelEdit">ยกเลิก</button>
        <button class="btn btn-primary" id="saveProfile">บันทึก</button>
      </div>
    </form>`;
  card.classList.remove('hidden');
  card.scrollIntoView({ behavior: 'smooth', block: 'start' });
  setupCounters(card);

  $('#avatarInput').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      newAvatar = await resizeImage(file, 400, 0.88, true);
      removeAvatar = false;
      const url = URL.createObjectURL(newAvatar.blob);
      $('#avatarPreview').innerHTML = `<span class="avatar avatar-lg"><img src="${url}" alt=""></span>`;
      $('#removeAvatarBtn').classList.remove('hidden');
    } catch (err) { toast(thaiError(err), 'error'); }
  });
  $('#removeAvatarBtn').addEventListener('click', () => {
    newAvatar = null; removeAvatar = true;
    $('#avatarPreview').innerHTML = avatarHTML({ display_name: profile.display_name }, 'avatar-lg');
    $('#removeAvatarBtn').classList.add('hidden');
  });
  $('#cancelEdit').addEventListener('click', () => card.classList.add('hidden'));
  $('#profileForm').addEventListener('submit', saveProfile);
}

async function saveProfile(e) {
  e.preventDefault();
  const name = $('#displayName').value.trim();
  if (!name) { toast('กรุณาใส่ชื่อที่แสดง', 'error'); $('#displayName').focus(); return; }
  const btn = $('#saveProfile');
  setLoading(btn, true);
  const oldPath = profile.avatar_path;
  const changes = { display_name: name, bio: $('#bio').value.trim() };
  let uploadedPath = null;
  try {
    if (newAvatar) {
      uploadedPath = `${profile.id}/avatar-${Date.now()}.jpg`;
      const up = await sb.storage.from('avatars').upload(uploadedPath, newAvatar.blob, { contentType: 'image/jpeg', cacheControl: '31536000' });
      if (up.error) throw up.error;
      changes.avatar_path = uploadedPath;
      changes.avatar_url = sb.storage.from('avatars').getPublicUrl(uploadedPath).data.publicUrl;
    } else if (removeAvatar) {
      changes.avatar_path = null;
      changes.avatar_url = null;
    }
    const { data, error } = await sb.from('profiles').update(changes).eq('id', profile.id)
      .select('id, username, display_name, bio, avatar_url, avatar_path, is_admin, is_banned, created_at').single();
    if (error) throw error;
    // ลบรูปเก่าทิ้ง
    if ((newAvatar || removeAvatar) && oldPath) await sb.storage.from('avatars').remove([oldPath]);
    flash('บันทึกโปรไฟล์แล้ว ✨', 'success');
    location.reload();
    return data;
  } catch (err) {
    if (uploadedPath) await sb.storage.from('avatars').remove([uploadedPath]);
    toast(thaiError(err), 'error');
    setLoading(btn, false);
  }
}

/* ---------- เครื่องมือแอดมิน ---------- */
async function toggleBan() {
  const ban = !profile.is_banned;
  const ok = await confirmBox({
    title: ban ? `ระงับ ${displayName(profile)}?` : `ยกเลิกระงับ ${displayName(profile)}?`,
    message: ban ? 'สมาชิกคนนี้จะโพสต์ผลงาน แสดงความคิดเห็น และกดถูกใจไม่ได้ จนกว่าจะยกเลิกระงับ' : 'สมาชิกคนนี้จะกลับมาโพสต์และแสดงความคิดเห็นได้ตามปกติ',
    ok: ban ? 'ระงับ' : 'ยกเลิกระงับ', danger: ban
  });
  if (!ok) return;
  try {
    await adminSetBanned(profile.id, ban);
    flash(ban ? 'ระงับสมาชิกแล้ว' : 'ยกเลิกระงับแล้ว', 'success');
    location.reload();
  } catch (err) { toast(thaiError(err), 'error'); }
}

async function deleteUser() {
  const typed = await confirmBox({
    title: `ลบบัญชี @${profile.username}?`,
    message: 'ผลงาน ความคิดเห็น ยอดถูกใจ และรูปทั้งหมดของสมาชิกคนนี้จะถูกลบถาวร กู้คืนไม่ได้\nพิมพ์ชื่อบัญชีเพื่อยืนยัน',
    ok: 'ลบบัญชีถาวร', danger: true,
    input: { label: 'ชื่อบัญชี', placeholder: profile.username }
  });
  if (typed === null) return;
  if (typed.trim().toLowerCase() !== profile.username.toLowerCase()) { toast('ชื่อบัญชีไม่ตรง ยกเลิกการลบ', 'error'); return; }
  const btn = $('#deleteUserBtn');
  setLoading(btn, true);
  try {
    await adminDeleteUser(profile.id);
    flash(`ลบบัญชี @${profile.username} แล้ว`, 'success');
    location.href = 'admin.html#members';
  } catch (err) {
    toast(thaiError(err), 'error');
    setLoading(btn, false);
  }
}
