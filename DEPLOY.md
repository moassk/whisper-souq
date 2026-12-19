# دليل نشر سوق الهمس (Whisper Souq) أونلاين

يتكوّن المشروع من ثلاثة مجلدات مترابطة بدون تعديل على ملفات الحزم:
- `shared`: القواعد والأنواع المشتركة.
- `server`: خادم الغرف اللحظي (`Colyseus` + `Express` على `Node.js`)، ويعرض تلقائياً ملفات الواجهة المبنية من `client/dist` إن وُجدت على القرص.
- `client`: واجهة اللعبة ثلاثية الأبعاد (`Vite` + `Three.js`).

---

## 1) النشر بضغطة واحدة على Render (رابط واحد للعبة والخادم — مستحسن)

يحتوي جذر المستودع على ملف **`render.yaml`** مهيّأ لنشر الواجهة والخادم معاً في خدمة `Web Service` مجانية واحدة بدون الحاجة لإعداد متغيرات بيئية يدوياً:

1. ادفع آخر التحديثات إلى مستودعك على GitHub (`moassk/whisper-souq`).
2. افتح لوحة تحكم [Render](https://dashboard.render.com) واضغط **New +** ثم اختر **Blueprint**.
3. اختر مستودع **`whisper-souq`** ثم اضغط **Deploy Blueprint** (أو **Apply**).
4. سيقوم Render تلقائياً بقراءة `render.yaml` وتنفيذ:
   - **أمر البناء (`buildCommand`):**
     ```bash
     npm install --include=dev --prefix shared && npm install --include=dev --prefix server && npm install --include=dev --prefix client && npm run build --prefix server && npm run build --prefix client
     ```
   - **أمر التشغيل (`startCommand`):**
     ```bash
     npm run start --prefix server
     ```
   - **مسار فحص الجاهزية (`healthCheckPath`):** `/health`
5. بعد اكتمال البناء ستحصل على رابط واحد (مثل `https://whisper-souq.onrender.com`):
   - يقدّم الخادم واجهة اللعبة الساكنة من `client/dist` على نفس الرابط.
   - تتصل الواجهة تلقائياً بخادم `Colyseus` عبر `wss://` على نفس النطاق دون الحاجة لتعريف `VITE_SERVER_URL`.

---

## 2) التثبيت وأوامر البناء والتشغيل المحلية أو المنفصلة

### من جذر المشروع (`whisper-souq/`)
- **تثبيت جميع الحزم (الجذر + `shared` + `server` + `client`):**
  ```bash
  npm run setup
  ```
- **فحص وبناء المشروع بالكامل (الخادم + الواجهة):**
  ```bash
  npm run build
  ```
- **التشغيل المحلي للتطوير (`localhost:5173` للواجهة + `localhost:2567` للخادم):**
  ```bash
  npm run dev
  ```

### النشر المنفصل (اختياري)
إذا رغبت مستقبلاً بفصل الواجهة عن الخادم على منصتين مختلفتين:
- **الخادم (`server/`):** ثبّت بـ `npm install --include=dev --prefix shared && npm install --include=dev --prefix server` وشغّل بـ `npm run start --prefix server`، وحدّد `CLIENT_ORIGIN` بنطاق الواجهة.
- **الواجهة (`client/`):** ابنِ من الجذر بـ `npm install --include=dev --prefix shared && npm install --include=dev --prefix client && npm run build --prefix client` وانشر مجلد `client/dist` مع ضبط `VITE_SERVER_URL` على عنوان الخادم (`wss://...`).

---

## 3) المتغيرات البيئية (اختيارية في النشر الموحّد)

راجع ملف `.env.example` في جذر المشروع:

| المتغير | المكان | الوصف |
| --- | --- | --- |
| `PORT` | الخادم (`server`) | المنفذ الذي يستمع عليه الخادم على `0.0.0.0` (يُحقن تلقائياً في Render، والافتراضي محلياً `2567`). |
| `CLIENT_ORIGIN` | الخادم (`server`) | اختياري عند فصل الواجهة عن الخادم لتقييد `CORS` بنطاقات محددة مفصولة بفاصلة، بينما يبقى `localhost` والنطاق الموحّد مسموحَين تلقائياً. |
| `VITE_SERVER_URL` | الواجهة (`client`) وقت البناء | اختياري؛ عند تركه فارغاً تتصل الواجهة في التطوير المحلي (`:5173`) بـ `ws://localhost:2567`، وفي الإنتاج تتصل تلقائياً بنفس نطاق الصفحة عبر `wss://` أو `ws://`. |

---

## 4) مسار فحص الجاهزية (`/health`)

يوفر خادم `Express` مسار فحص جاهزية لا يتعارض مع ملفات الواجهة أو مسارات `Colyseus`:
- **المسار:** `GET /health`
- **الاستجابة (`200 OK`):**
  ```json
  { "status": "ok", "ok": true, "game": "whisper-souq", "timestamp": 1700000000000 }
  ```

---

## 5) حالة `WebRTC` والصوت القريب (`ICE / TURN`)

- **الحالة الحالية في الكود:** لا يستخدم المشروع `WebRTC` حالياً ولا توجد متغيرات `ICE/TURN` مطلوبة للنشر؛ إذ تعمل المؤثرات الصوتية محلياً عبر `Web Audio API` (`SoundManager.ts`) بينما تمر جميع رسائل وحركات الغرفة عبر `WebSocket` (`wss://`) في `Colyseus`. لذلك **لا يحتاج النشر الحالي إلى خادم `TURN`**.
- **عند إضافة صوت قريب (Proximity Voice) مستقبلاً:** إذا أُضيفت محادثة صوتية حية عبر `WebRTC` لاحقاً، فسيكون إعداد متغيرات `ICE` مع خادم **`TURN`** (بجانب `STUN`) **ضرورياً** لضمان اتصال الصوت بين اللاعبين عبر الشبكات المختلفة وجدران الحماية الصارمة وشبكات الجوال (`Symmetric NAT / 4G / 5G`).
