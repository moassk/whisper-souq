# دليل نشر سوق الهمس (Whisper Souq) أونلاين

يتكوّن المشروع من ثلاثة مجلدات مترابطة بدون تعديل على ملفات الحزم:
- `shared`: القواعد والأنواع المشتركة.
- `server`: خادم الغرف اللحظي (`Colyseus` + `Express` على `Node.js`).
- `client`: واجهة اللعبة ثلاثية الأبعاد (`Vite` + `Three.js`).

---

## 1) التثبيت وأوامر البناء والتشغيل الفعلية

### من جذر المشروع (`whisper-souq/`)
- **تثبيت جميع الحزم (الجذر + `shared` + `server` + `client`):**
  ```bash
  npm run setup
  ```
- **فحص وبناء المشروع بالكامل (الخادم + الواجهة):**
  ```bash
  npm run build
  ```
- **التشغيل المحلي للتطوير:**
  ```bash
  npm run dev
  ```

### نشر الخادم (`server/`) — مثل Render / Railway / Fly.io
- **أمر التثبيت:**
  ```bash
  npm install --prefix shared && npm install --include=dev --prefix server
  ```
  > ملاحظة: يعتمد أمر التشغيل الحالي في `server/package.json` على `tsx src/index.ts`، لذا يلزم تضمين `devDependencies` في بيئة الخادم (`NPM_CONFIG_PRODUCTION=false` أو `--include=dev`).
- **أمر البناء / فحص الأنواع:**
  ```bash
  npm run build --prefix server
  ```
- **أمر التشغيل في الإنتاج:**
  ```bash
  npm run start --prefix server
  ```
  *(أو `npm start` إذا كان مجلد الخدمة الجذري مضبوطاً على `server` مع وجود مجلد `../shared` في المستودع).*

### نشر الواجهة (`client/`) — مثل Cloudflare Pages / Vercel / Netlify
- **أمر التثبيت والبناء من جذر المستودع:**
  ```bash
  npm install --prefix shared && npm install --prefix client && npm run build --prefix client
  ```
- **مجلد المخرجات الساكنة (Output / Publish Directory):**
  - `client/dist` (عند البناء من جذر المستودع).
  - أو `dist` (إذا ضُبط `Root Directory` في المنصة على `client`).

---

## 2) المتغيرات البيئية المطلوبة

راجع ملف `.env.example` في جذر المشروع:

| المتغير | المكان | الوصف |
| --- | --- | --- |
| `PORT` | الخادم (`server`) | المنفذ الذي يستمع عليه الخادم على `0.0.0.0` (الافتراضي محلياً `2567`). |
| `CLIENT_ORIGIN` | الخادم (`server`) | نطاق الواجهة المسموح له عبر `CORS`؛ يدعم عدة نطاقات مفصولة بفاصلة (مثل `https://app.example.com,https://staging.example.com`) مع الإبقاء التلقائي على `localhost` للتطوير. |
| `VITE_SERVER_URL` | الواجهة (`client`) وقت البناء | عنوان خادم `Colyseus` في الإنتاج بصيغة `wss://your-server.example.com` (وعند غيابه محلياً يتصل العميل تلقائياً بـ `ws://localhost:2567`). |

---

## 3) مسار فحص الجاهزية (`/health`)

يوفر خادم `Express` مسار فحص جاهزية جاهزاً لمنصات الاستضافة:
- **المسار:** `GET /health`
- **الاستجابة (`200 OK`):**
  ```json
  { "status": "ok", "ok": true, "game": "whisper-souq", "timestamp": 1700000000000 }
  ```

---

## 4) حالة `WebRTC` والصوت القريب (`ICE / TURN`)

- **الحالة الحالية في الكود:** لا يستخدم المشروع `WebRTC` حالياً ولا توجد متغيرات `ICE/TURN` مطلوبة للنشر؛ إذ تعمل المؤثرات الصوتية محلياً عبر `Web Audio API` (`SoundManager.ts`) بينما تمر جميع رسائل وحركات الغرفة عبر `WebSocket` (`wss://`) في `Colyseus`. لذلك **لا يحتاج النشر الحالي إلى خادم `TURN`**.
- **عند إضافة صوت قريب (Proximity Voice) مستقبلاً:** إذا أُضيفت محادثة صوتية حية عبر `WebRTC` لاحقاً، فسيكون إعداد متغيرات `ICE` مع خادم **`TURN`** (بجانب `STUN`) **ضرورياً** لضمان اتصال الصوت بين اللاعبين عبر الشبكات المختلفة وجدران الحماية الصارمة وشبكات الجوال (`Symmetric NAT / 4G / 5G`).
