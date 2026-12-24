/* =====================================================================
   หน้าเกี่ยวกับเรา + ฟอร์มส่งข้อความถึงผู้จัดทำ
   (ข้อความจะไปอยู่ในหน้าแอดมิน แท็บ "ข้อความ")
   ===================================================================== */
runPage(async () => {
  const me = await boot({ optionalDb: true });
  setupCounters();
  if (me) $('#cName').value = displayName(me);
  if (location.hash === '#contact') setTimeout(() => $('#contact').scrollIntoView({ behavior: 'smooth' }), 300);

  $('#contactForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!sb) { toast('ยังเชื่อมต่อฐานข้อมูลไม่ได้ ลองใหม่ภายหลัง', 'error'); return; }
    const name = $('#cName').value.trim();
    const message = $('#cMessage').value.trim();
    if (!message) { toast('กรุณาเขียนข้อความก่อนส่ง', 'error'); $('#cMessage').focus(); return; }
    // กันกดส่งรัว ๆ : ส่งได้ 1 ครั้งต่อ 30 วินาที
    const last = Number(sessionStorage.getItem('gs-feedback-at') || 0);
    if (Date.now() - last < 30000) { toast('เพิ่งส่งไปเมื่อสักครู่ รออีกนิดนะ', 'error'); return; }
    const btn = $('#cSubmit');
    setLoading(btn, true);
    try {
      const { error } = await sb.from('feedback').insert({ name, message });
      if (error) throw error;
      sessionStorage.setItem('gs-feedback-at', String(Date.now()));
      $('#cMessage').value = '';
      $('#cMessage').dispatchEvent(new Event('input'));
      toast('ส่งข้อความถึงผู้จัดทำแล้ว ขอบคุณมากนะ 💜', 'success', 4000);
    } catch (err) {
      toast(thaiError(err), 'error');
    } finally {
      setLoading(btn, false);
    }
  });
});
