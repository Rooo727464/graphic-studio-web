/* =====================================================================
   Graphic Studio : ตั้งค่าการเชื่อมต่อ Supabase
   ---------------------------------------------------------------------
   แก้แค่ 2 บรรทัดด้านล่างนี้ (ดูวิธีหาค่าในคู่มือ ขั้นตอนที่ 4)
   หาได้จาก Supabase Dashboard > กดปุ่ม Connect ด้านบน
                                หรือ Project Settings > API Keys

   ⚠️ ใส่ได้เฉพาะ "Publishable key" (ขึ้นต้นด้วย sb_publishable_)
      หรือ "anon public" key แบบเก่า (ขึ้นต้นด้วย eyJ) เท่านั้น
      ห้ามใส่ Secret key หรือ service_role key เด็ดขาด
      เพราะไฟล์นี้ใครเปิดเว็บก็อ่านได้
   ===================================================================== */

const SUPABASE_URL = 'https://vucxmpyikcfsvgfcivpp.supabase.co';      // ตัวอย่าง: https://abcdefghijkl.supabase.co
const SUPABASE_KEY = 'sb_publishable_sF46QAoK6_UEzTlPXQTy4A_FJNHHjWT';  // ตัวอย่าง: sb_publishable_xxxxxxxxxxxx
