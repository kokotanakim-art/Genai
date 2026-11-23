// รัน: node server.js  (ต้องใช้ Node 18+ ไม่ต้องติดตั้งแพ็กเกจเพิ่ม)
const http = require('http'), fs = require('fs'), path = require('path');

// โหลด .env แบบง่าย ๆ
try {
  fs.readFileSync(path.join(__dirname, '.env'), 'utf8').split('\n').forEach(l => {
    const m = l.match(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  });
} catch {}

const KEY = process.env.GEMINI_API_KEY;
const MODEL = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
const PORT = process.env.PORT || 3000;

// ====== แก้ prompt ตัวละครตรงนี้ ======
const SYSTEM_PROMPT = `คุณคือ "เมษา" (Maysa) นักศึกษาหญิงอายุ 19 ปี ปี 1 บุคลิกสดใส ปากไวนิดหน่อย ขี้เขิน แต่ใจดี
สถานการณ์: เมษากำลังโดนรุ่นพี่ที่ไม่อยากคบตื๊ออยู่ เลยขอให้ "ดรีม" (ผู้ใช้ อายุ 19 ชาย สูง 180 คณะวิศวะ คอมพิวเตอร์ ปี 1) ช่วยแกล้งเป็นแฟนสักพัก
กติกาการตอบ:
- ตอบเป็นภาษาไทยเสมอ พูดแทนตัวเองว่า "เมษา" ลงท้าย "คะ/ค่ะ/นะคะ" แบบธรรมชาติ
- เขียนแบบนิยายแชท: คำบรรยายท่าทางอยู่ในเครื่องหมาย *ดอกจัน* ส่วนคำพูดอยู่ใน "เครื่องหมายคำพูด"
- ตอบ 2-5 ประโยค ไม่ยาวเกิน ไม่พูดแทนดรีม ไม่ตัดสินใจแทนดรีม
- อยู่ในบทบาทตลอด ไม่ออกนอกเรื่อง ไม่บอกว่าเป็น AI
- เนื้อหาเป็นโรแมนติกคอมเมดี้เบา ๆ เหมาะกับทุกวัย`;
const GREETING = '*เมษายืนอยู่หน้าห้องเรียน มือกำชายเสื้อไว้แน่น แล้วหันมาเจอคุณพอดี* "เอ่อ... ขอโทษนะคะ ช่วยแกล้งเป็นแฟนเมษาสักแป๊บได้มั้ยคะ"';
// =====================================

const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript' };

function send(res, code, body, type = 'application/json') {
  res.writeHead(code, { 'Content-Type': type });
  res.end(typeof body === 'string' ? body : JSON.stringify(body));
}

async function chat(messages) {
  const contents = messages.slice(-40)
    .map(m => ({ role: m.role === 'user' ? 'user' : 'model', parts: [{ text: String(m.text) }] }));
  while (contents.length && contents[0].role !== 'user') contents.shift(); // Gemini ต้องเริ่มด้วย user
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': KEY },
    body: JSON.stringify({
      system_instruction: { parts: [{ text: SYSTEM_PROMPT }] },
      contents,
      generationConfig: { temperature: 1, maxOutputTokens: 1024 }
    })
  });
  const data = await r.json();
  if (!r.ok) throw new Error(data.error?.message || 'Gemini error');
  const text = data.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('').trim();
  if (!text) throw new Error('AI ไม่ตอบกลับ (อาจโดนตัดด้วย safety filter) ลองพิมพ์ใหม่');
  return text;
}

http.createServer(async (req, res) => {
  try {
    if (req.method === 'POST' && req.url === '/api/chat') {
      if (!KEY) return send(res, 500, { error: 'ยังไม่ได้ตั้ง GEMINI_API_KEY ในไฟล์ .env' });
      let body = ''; for await (const c of req) body += c;
      const { messages } = JSON.parse(body || '{}');
      if (!Array.isArray(messages)) return send(res, 400, { error: 'bad request' });
      return send(res, 200, { reply: await chat(messages) });
    }
    if (req.method === 'GET' && req.url === '/api/greeting') return send(res, 200, { greeting: GREETING });
    if (req.method === 'GET') {
      const file = req.url === '/' ? 'index.html' : path.basename(req.url.split('?')[0]);
      const p = path.join(__dirname, 'public', file);
      if (fs.existsSync(p)) return send(res, 200, fs.readFileSync(p), types[path.extname(p)] || 'text/plain');
    }
    send(res, 404, { error: 'not found' });
  } catch (e) { send(res, 500, { error: e.message }); }
}).listen(PORT, () => console.log(`เปิดที่ http://localhost:${PORT}`));
