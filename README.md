# GenAI workshop hub

(ภาษาไทยก่อน, English summary at the bottom.)

## 1. โปรเจกต์นี้คืออะไร

หน้าเว็บหน้าเดียว (static, ไม่มี backend) เป็นศูนย์รวมลิงก์ สไลด์ วิดีโอ ตารางเรียน และวิธีใช้งานของหลักสูตร GenAI for Office เนื้อหาทั้งหมดอยู่ในตัวแปร `CONFIG` ใน `index.html` แก้ที่เดียว แล้ว push ขึ้น GitHub ให้ Vercel deploy เอง ส่วนลิงก์ที่ไม่อยากให้อยู่ใน Git ตั้งใน environment variables (ข้อ 2.1)

| ไฟล์ | หน้าที่ |
| --- | --- |
| `index.html` | หน้าเว็บทั้งหมด (HTML, CSS, JS ในไฟล์เดียว) และบล็อก `CONFIG` |
| `build.mjs`, `vercel.json` | ขั้นตอน build: นำลิงก์จาก environment variables ใส่ในหน้าเว็บ แล้วสร้างโฟลเดอร์ `dist/` ที่ Vercel เผยแพร่ |
| `.env.example` | รายชื่อค่าที่ตั้งได้ คัดลอกเป็น `.env` เพื่อใช้ในเครื่อง |
| `og.png` | ภาพตัวอย่างเมื่อแชร์ลิงก์ใน LINE และ Facebook (1200 x 630) |
| `tools/course-tools.gs` | สคริปต์ Google Apps Script วางใน Google Sheet เพื่อสร้างโฟลเดอร์ส่งงานและตรวจเวลาเข้าเรียน (ไม่ถูก deploy) |
| `refs/` | ต้นแบบหน้าเว็บเดิม ใช้อ้างอิงเท่านั้น (ไม่ถูก deploy) |
| `.vercelignore` | บอก Vercel ไม่ให้เผยแพร่ `refs/`, `tools/`, `README.md`, `.env` |
| `.gitignore` | กันไฟล์ `.env`, `.csv` และ `.xlsx` (รายชื่อผู้เรียน) หลุดเข้า Git โดยไม่ตั้งใจ |
| `README.md` | ไฟล์นี้ |

## 2. แก้ข้อมูลหลักสูตรใน CONFIG

เปิด `index.html` แล้วหาบล็อก `const CONFIG = { ... }` (อยู่ใน `<script>` ก่อนสคริปต์หลัก) แก้เฉพาะค่าในเครื่องหมายคำพูด

กติกา
- ค่าว่าง (`""`) หรือรายการว่าง (`[]`) = ยังไม่ตั้งค่า หน้าเว็บจะแสดง "เร็ว ๆ นี้" และไม่ทำเป็นลิงก์
- วันเวลาเขียนแบบ ISO ปีคริสต์ศักราช และมี `+07:00` ท้ายเสมอ เช่น `"2027-01-09T09:00:00+07:00"` (ห้ามใช้ปี พ.ศ.)
- ระวังเครื่องหมาย `,` คั่นระหว่างรายการ และ `"` ปิดครบทุกคู่ ใส่ comma ขาดหรือเกินแล้วหน้าเว็บจะแสดงข้อความแจ้งว่า CONFIG ผิดพลาด
- ถ้าข้อความมีเครื่องหมาย `"` ให้เขียนเป็น `\"`
- ข้อความใน CONFIG แสดงเป็นข้อความธรรมดา ใส่ HTML ไม่ได้

| คีย์ | ความหมาย | ตัวอย่าง |
| --- | --- | --- |
| `classCode` | รหัสชั้นเรียน Google Classroom (มีปุ่มคัดลอก) | `"abc1234"` |
| `classroomUrl` | ลิงก์เข้าชั้นเรียน Classroom | `"https://classroom.google.com/c/XXXXXXXX"` |
| `meetUrl` | ลิงก์ห้อง Google Meet ของหลักสูตร (ใช้เมื่อคาบนั้นไม่ได้ระบุ `meetUrl` เอง) | `"https://meet.google.com/abc-defg-hij"` |
| `homeworkUrl` | ลิงก์โฟลเดอร์งานผู้เรียน (โฟลเดอร์หลักที่มีโมดูล 1–5) ตั้งใน env ชื่อ `HOMEWORK_URL` ผู้เรียนทุกคนเปิดดูได้ | `"https://drive.google.com/drive/folders/XXXX"` |
| `materialsUrl` | โฟลเดอร์เอกสารประกอบการเรียนใน Drive (ใช้ในส่วนสไลด์เมื่อยังไม่มีสไลด์) | `"https://drive.google.com/drive/folders/XXXX"` |
| `recordingsUrl` | โฟลเดอร์คลิปบันทึกการเรียนย้อนหลังใน Drive (ปุ่มใต้ส่วนวิดีโอ) | `"https://drive.google.com/drive/folders/XXXX"` |
| `backgroundFolderUrl` | โฟลเดอร์ภาพพื้นหลัง Meet ของหลักสูตร | `"https://drive.google.com/drive/folders/XXXX"` |
| `backgrounds` | ภาพพื้นหลัง Meet ที่ให้เลือกดูและดาวน์โหลดในหน้าเว็บ วางไฟล์ไว้ในโฟลเดอร์ `bg/` (แนะนำ 1920 × 1080) | `[{ src: "bg/meet-4.jpg" }]` |
| `contactEmail` | อีเมลติดต่อทีมงาน (อีเมลของหลักสูตร ไม่ใช่อีเมลส่วนตัว) | `"course@example.com"` |
| `introVideo` | วิดีโอแนะนำใต้ส่วนหัวของหน้า ประกอบด้วย `title`, `url`, `date`, `duration` | ดูด้านล่าง |
| `sessions` | รายการคาบเรียน แต่ละคาบมี `title`, `start`, `end`, `trainer`, `meetUrl` | ดูด้านล่าง |
| `decks` | ชุดสไลด์ (Canva หรือ Google Slides) แต่ละชุดมี `title`, `url` | ดูด้านล่าง |
| `documents` | เอกสารและแหล่งเรียนรู้ แต่ละรายการมี `type`, `title`, `note`, `url` | ดูด้านล่าง |

ตัวอย่างค่า

```js
introVideo: {
  title: "แนะนำหลักสูตรและวิธีใช้หน้านี้",
  url:   "https://youtu.be/XXXXXXXXXXX",   // YouTube (ไม่แสดงในรายการ) หรือลิงก์วิดีโอ Drive
  date:  "2027-01-05",                     // วันที่เผยแพร่ ISO
  duration: "5 นาที"                       // ข้อความอะไรก็ได้
},

sessions: [
  { title: "คาบที่ 1 พื้นฐาน GenAI",
    start: "2027-01-09T09:00:00+07:00",    // วันเวลาเริ่ม
    end:   "2027-01-09T12:00:00+07:00",    // วันเวลาจบ (เว้น "" ได้)
    trainer: "ชื่อผู้สอน",
    meetUrl: "" },                         // เว้นว่าง = ใช้ meetUrl หลัก
  { title: "คาบที่ 2 การเขียน Prompt",
    start: "2027-01-16T09:00:00+07:00",
    end:   "2027-01-16T12:00:00+07:00",
    trainer: "ชื่อผู้สอน",
    meetUrl: "https://meet.google.com/abc-defg-hij" }
],

decks: [
  { title: "โมดูล 1", url: "https://www.canva.com/design/XXXX/YYYY/view" },
  { title: "โมดูล 2", url: "https://docs.google.com/presentation/d/XXXX/edit" }
],

documents: [
  { type: "PDF", title: "คู่มือการเขียนคำสั่ง (Prompt)", note: "สูตรและตัวอย่าง", url: "https://drive.google.com/file/d/XXXX/view" },
  { type: "XLS", title: "แบบฝึกหัด", note: "ไฟล์ตัวอย่างสำหรับฝึกในชั้นเรียน", url: "" }  // url ว่าง = เร็ว ๆ นี้
]
```

หมายเหตุ
- ถ้าไม่มีคาบเรียนในอนาคต กล่องคาบถัดไปจะซ่อนเอง
- สไลด์ชุดที่ยังไม่มีลิงก์จะไม่แสดง มีสไลด์ชุดเดียว หน้าเว็บจะซ่อนตัวสลับชุด ไม่มีสไลด์เลยจะแสดงลิงก์ไปโฟลเดอร์ `materialsUrl`
- เปิดหลักสูตรรอบใหม่ แก้ค่าใน CONFIG ได้เลย ไม่ต้องแก้ส่วนอื่นของหน้า
- ค่าตัวอย่างที่มากับโปรเจกต์ (วิดีโอตัวอย่าง คาบตัวอย่าง) ต้องแทนที่ด้วยของจริงก่อนเปิดใช้

### 2.1 ลิงก์ที่ไม่ให้อยู่ใน Git (environment variables)

ค่าที่ตั้งใน env จะมาแทนค่าใน `CONFIG` ปล่อยว่าง = ใช้ค่าใน `CONFIG`

| ชื่อใน env | แทนค่า |
| --- | --- |
| `INTRO_VIDEO_URL` | `introVideo.url` |
| `DECK_1_URL` ถึง `DECK_5_URL` | `url` ของสไลด์ชุดที่ 1 ถึง 5 ใน `decks` (ต้องมีชุดนั้นพร้อมชื่อใน `CONFIG` ก่อน) |
| `CLASS_CODE`, `CLASSROOM_URL`, `MEET_URL`, `HOMEWORK_URL`, `MATERIALS_URL`, `RECORDINGS_URL`, `BACKGROUND_FOLDER_URL`, `CONTACT_EMAIL` | คีย์ชื่อเดียวกันใน `CONFIG` |

- ในเครื่อง: คัดลอก `.env.example` เป็น `.env` แล้วใส่ค่า
- บน Vercel: Settings > Environment Variables ใส่ชื่อเดียวกัน แล้วกด Redeploy (แก้ค่าแล้วต้อง Redeploy ทุกครั้ง)
- ถ้าลิงก์ผิดรูปแบบ หรือเป็นลิงก์ Canva ที่แก้ไขได้ (`/edit` หรือ `canva.link`) build จะหยุดและบอกชื่อค่าที่ผิด เว็บเดิมยังใช้งานได้ตามปกติ
- **env กันลิงก์ออกจาก Git เท่านั้น ไม่ได้ซ่อนจากคนที่เปิดเว็บ** เพราะเบราว์เซอร์ต้องใช้ลิงก์ในการแสดงวิดีโอและสไลด์ สิ่งที่ต้องเป็นความลับจริงให้ล็อกที่ Drive

## 3. ทำให้ลิงก์ใช้งานได้

หน้าเว็บเป็นสาธารณะ ผู้เรียนไม่ได้ล็อกอินกับเว็บนี้ ลิงก์ที่ฝังในหน้า (สไลด์ วิดีโอแนะนำ) ต้องเปิดให้ทุกคนที่มีลิงก์ดูได้ ให้ทดสอบด้วยหน้าต่างไม่ระบุตัวตน (Incognito) ที่ไม่ได้ล็อกอิน Google

- **Canva (สไลด์)**: ต้องเป็นลิงก์ดูแบบสาธารณะที่มี `/view` ในที่อยู่ ห้ามใช้ลิงก์ที่ลงท้าย `/edit` วิธีได้ลิงก์: เปิดงานออกแบบ > ปุ่ม แชร์ > หาส่วน "ลิงก์ดูอย่างเดียว" (View-only link / Public view link) > ตั้งให้ "ทุกคนที่มีลิงก์" ดูได้ > คัดลอกลิงก์ ชื่อเมนูใน Canva อาจต่างจากนี้ตามรุ่นและภาษา ให้ดูว่าลิงก์ที่ได้ลงท้ายด้วย `/view` และเปิดในหน้าต่างไม่ระบุตัวตนได้ ถ้าฝังในหน้านี้ไม่แสดง ให้ใช้ลิงก์ "เปิดในแท็บใหม่" ใต้กรอบสไลด์
- **YouTube (วิดีโอแนะนำ)**: อัปโหลดแล้วตั้งการมองเห็นเป็น "ไม่แสดงในรายการ" (Unlisted) ใครมีลิงก์ก็ดูได้ แต่ไม่ขึ้นในผลค้นหา แล้วใส่ลิงก์ใน `introVideo.url` ต้องเปิดตัวเลือก "อนุญาตให้ฝัง" (Allow embedding) ไว้
- **วิดีโอแนะนำใน Google Drive** (ใช้แทน YouTube ได้ ห้ามใช้กับคลิปบันทึกการเรียน): อัปโหลดไฟล์ > คลิกขวา > แชร์ > การเข้าถึงทั่วไป "ทุกคนที่มีลิงก์" เป็นผู้ดู > คัดลอกลิงก์ หน้าเว็บจะเปลี่ยนเป็นแบบ `/preview` เอง
- **โฟลเดอร์วิดีโอย้อนหลังและเอกสาร** (`recordingsUrl`, `materialsUrl`): **จำกัดเฉพาะอีเมลที่ลงทะเบียน** คลิกขวาที่โฟลเดอร์ > แชร์ > ใส่อีเมลผู้เรียนเป็น "ผู้มีสิทธิ์อ่าน" และให้การเข้าถึงทั่วไปเป็น "จำกัด" ห้ามตั้งเป็น "ทุกคนที่มีลิงก์" เพราะในคลิปอาจเห็นหน้าและชื่อผู้เรียน
- **โฟลเดอร์ภาพพื้นหลัง** (`backgroundFolderUrl`): ตั้งเป็น "ทุกคนที่มีลิงก์" ได้ เพราะไม่มีข้อมูลส่วนตัว
- **Google Slides**: ตั้งแชร์เป็น "ทุกคนที่มีลิงก์" (ผู้ดู) หรือเลือก ไฟล์ > แชร์ > เผยแพร่ไปยังเว็บ แล้วใช้ลิงก์ปกติของงานนำเสนอ
- **Google Meet**: ใช้ลิงก์ห้องประชุมถาวรหรือที่สร้างจากปฏิทิน และเปิด "ห้องรอ" (waiting room) ไว้เสมอ (ดูข้อ 7)

## 4. ดูตัวอย่างในเครื่อง

เปิดไฟล์ตรง ๆ (`file://`) แล้ว YouTube จะเล่นไม่ได้ ให้ build แล้วเปิดผ่านเซิร์ฟเวอร์ในเครื่อง (ต้องมี Node.js 20.12 ขึ้นไป)

```
node build.mjs
npx serve dist
```

หรือใช้ `python -m http.server 8000 -d dist` แทนบรรทัดที่สอง แก้ `index.html` หรือ `.env` แล้วต้อง build ใหม่

แล้วเปิด `http://localhost:3000` (serve) หรือ `http://localhost:8000` (python) ตรวจทั้งหน้าจอมือถือ (กว้างราว 360px) และคอมพิวเตอร์

## 5. Deploy ขึ้น Vercel

1. สร้าง repo สาธารณะบน GitHub แล้ว push โปรเจกต์ขึ้นไป
2. ที่ vercel.com: Add New > Project > เลือก import repo นี้
3. Framework Preset เลือก "Other" ช่อง Build Command ไม่ต้องแก้ (`vercel.json` ตั้งไว้แล้ว) > เปิด Environment Variables แล้วใส่ลิงก์ตามข้อ 2.1 > กด Deploy
4. หลังจากนั้นทุกครั้งที่ push ขึ้น branch หลัก Vercel จะ deploy ให้เอง
5. ที่อยู่เว็บในตัวอย่างลิงก์ (`og:url`, `og:image`) ระบบใส่ให้ตามที่อยู่จริงของ Vercel ตอน build ไม่ต้องแก้เอง
6. ถ้าแก้ภาพ `og.png` หรือข้อความแล้วตัวอย่างเก่ายังค้างอยู่ ให้ล้างแคชที่ Facebook Sharing Debugger (developers.facebook.com/tools/debug) และ LINE Page Poker (poker.line.naver.jp)

`.vercelignore` ทำให้ `refs/`, `tools/` และ `README.md` ไม่ถูกเผยแพร่บนเว็บ แต่ยังอยู่ใน GitHub ซึ่งเป็นสาธารณะ

## 6. สคริปต์ `tools/course-tools.gs` (Google Sheet)

ใช้สร้างโฟลเดอร์ส่งงานของผู้เรียนแต่ละคน (5 โมดูล) ผู้เรียนทุกคนเปิดดูงานของทุกคนได้ แต่แก้ไขได้เฉพาะโฟลเดอร์ของตัวเอง และตรวจเวลาเข้าเรียนจาก Google Meet

ติดตั้ง
1. สร้าง Google Sheet **ส่วนตัว** (ไม่แชร์กับใคร) ตั้งชื่อแท็บแรกว่า `Learners` แถวแรกเป็นหัวตาราง คอลัมน์ A ชื่อ, B นามสกุล, C `email` แล้วใส่ผู้เรียนแถวละคน ชื่อโฟลเดอร์จะเป็น `โมดูล 1 – คุณชื่อ นามสกุล`
2. เมนู ส่วนขยาย (Extensions) > Apps Script แล้ววางโค้ดจาก `tools/course-tools.gs` ทับของเดิม
3. ที่แถบซ้ายคลิก "บริการ" (Services) ที่ + เพิ่ม **Drive API** (เวอร์ชัน v3) และ **Admin SDK API** (เวอร์ชัน reports_v1) ถ้าสคริปต์กำหนดชื่ออื่นไว้ ให้ใช้ตามความเห็นที่หัวไฟล์
4. บันทึก แล้วโหลดหน้า Google Sheet ใหม่ จะมีเมนู **เครื่องมือหลักสูตร** ขึ้นที่แถบเมนู (ครั้งแรกต้องกดอนุญาตสิทธิ์)

การใช้งาน
- **ทดสอบกับ 2 คนก่อน** ใช้โหมดทดสอบ (2 แถวแรก) แล้วล็อกอินด้วยบัญชีอื่น (ของผู้เรียนทดสอบ) ตรวจว่าเปิดลิงก์โฟลเดอร์งานผู้เรียนได้ เห็นโฟลเดอร์ของทุกคน อัปโหลดได้เฉพาะโฟลเดอร์ของตัวเอง และอัปโหลดหรือลบในโฟลเดอร์ของคนอื่นไม่ได้ แล้วจึงรันกับทุกคน
- สคริปต์เก็บรหัสโฟลเดอร์ไว้ในชีต รันซ้ำจะข้ามที่ทำเสร็จแล้ว ถ้าใช้เวลาเกิน 5 นาที จะตั้งเวลาทำต่อเองทุก 1 นาทีจนเสร็จ (ครั้งแรกต้องอนุญาตสิทธิ์เพิ่ม) ดูความคืบหน้าในแท็บ `RunLog` และหยุดได้จากเมนู
- แก้ชื่อในแท็บ `Learners` แล้วรันใหม่ ชื่อโฟลเดอร์จะเปลี่ยนตาม ไม่สร้างโฟลเดอร์ใหม่
- การแชร์: ผู้เรียนทุกคนเป็น **ผู้มีสิทธิ์อ่าน** ที่โฟลเดอร์งานผู้เรียน (สคริปต์ให้สิทธิ์เอง) และเป็น **ผู้แก้ไข** เฉพาะโฟลเดอร์ของตัวเองในแต่ละโมดูล ถ้าแชร์ให้อีเมลใดไม่ได้ สคริปต์ยังสร้างโฟลเดอร์ไว้ แต่ไม่ให้สิทธิ์ใด ๆ จนกว่าจะแก้อีเมลแล้วรันใหม่
- การแชร์ไม่ส่งอีเมลแจ้งเตือนจาก Google ถ้าแชร์ไม่ได้ คอลัมน์ `note` ในแท็บ `Folders` บอกสาเหตุและวิธีแก้: อีเมลที่ยังไม่มีบัญชี Google ให้ผู้เรียนสร้างบัญชี Google ด้วยอีเมลนั้น ส่วนหน่วยงานที่ปิดรับไฟล์จากภายนอก ให้ขอ Gmail ส่วนตัว แก้อีเมลในแท็บ `Learners` แล้วกด "สร้างโฟลเดอร์ให้ทุกคน" อีกครั้ง โฟลเดอร์เดิมจะถูกแชร์ให้อีเมลใหม่
- การส่งอีเมลลิงก์ให้ผู้เรียนเป็นเมนูแยก และมีหน้าต่างยืนยันก่อนส่ง
- **โฟลเดอร์หลัก โฟลเดอร์งาน และโฟลเดอร์โมดูล แชร์ได้เฉพาะทีละอีเมล** (ผู้สอนเป็นผู้แก้ไข ผู้เรียนเป็นผู้มีสิทธิ์อ่าน) **ห้ามตั้งเป็น "ทุกคนที่มีลิงก์" หรือ "ทุกคนในองค์กร"** เพราะโฟลเดอร์ย่อยจะรับสิทธิ์ไปด้วย ถ้าพบแบบนี้สคริปต์จะไม่ทำงานและบอกวิธีแก้ ผู้เรียนแต่ละคนเป็นผู้แก้ไขเฉพาะโฟลเดอร์ของตัวเอง
- สคริปต์ไม่ลบโฟลเดอร์ใด ๆ โฟลเดอร์จากการทดสอบ หรือของผู้เรียนที่ลบออกจากรายชื่อ ต้องลบเองใน Drive และถ้าเปลี่ยนอีเมลหลังแชร์ไปแล้ว ต้องลบสิทธิ์ของอีเมลเดิมเอง
- **ตรวจเวลาเข้าเรียน**: ต้องรันด้วยบัญชี **ผู้ดูแลระบบ Google Workspace (admin)** และต้องสร้างห้องประชุมใน Workspace นั้น เมนูจะถามรหัสห้องประชุม วันที่ และจำนวนนาทีขั้นต่ำ แล้วเขียนผลลงแท็บใหม่ของคาบนั้น คนที่จับคู่อีเมลไม่ได้จะอยู่ในรายการแยกให้ตรวจเอง **ยังไม่ยืนยันว่าใช้ได้กับทุกแพ็กเกจ Workspace** ให้ทดลองประชุมสั้น ๆ (ประมาณ 5 นาที) แล้วลองรันตรวจก่อนวันเรียนจริง ถ้าใช้ไม่ได้ ให้ใช้วิธีสำรอง เช่นแบบฟอร์มสั้นกับรหัสลับที่ผู้สอนพูดในคาบ

## 7. ความปลอดภัย

- repo และเว็บเป็นสาธารณะ **ห้ามใส่อีเมล ชื่อ หรือรหัสผ่านของผู้เรียนใน repo** ไม่ว่าในไฟล์ใด รวมถึงไฟล์ตัวอย่างและความเห็นในโค้ด เก็บรายชื่อไว้ใน Google Sheet ส่วนตัวเท่านั้น (`.gitignore` กัน `.csv` และ `.xlsx` ไว้ให้ แต่ไม่ครอบคลุมทุกกรณี)
- ลิงก์ Meet และรหัสชั้นเรียนในเว็บเป็นข้อมูลสาธารณะ ให้เปิด **ห้องรอ (waiting room)** ของ Meet ไว้เสมอ และอนุญาตเข้าห้องเฉพาะคนที่รู้จัก
- Git เก็บประวัติทุกเวอร์ชัน ถ้าเผลอ commit ข้อมูลส่วนตัวแล้วลบออกภายหลัง ข้อมูลเดิมยังอยู่ในประวัติ ต้องล้างประวัติหรือสร้าง repo ใหม่ และถือว่าข้อมูลนั้นรั่วแล้ว ควรเปลี่ยนลิงก์หรือรหัสนั้น
- หน้าเว็บมี `noindex` เพื่อไม่ให้ขึ้นในผลค้นหา แต่ใครมีลิงก์ก็เปิดได้

---

## English summary

A static, single-page hub for a Thai office-staff GenAI course: links, a schedule, slides (Canva or Google Slides), an intro video, guides, and a Meet background picker (images in `bg/`). There is no backend. All content lives in one `CONFIG` object in `index.html`; links you want out of Git go in environment variables.

**Environment variables.** Copy `.env.example` to `.env` locally, and set the same names in Vercel under Settings > Environment Variables (redeploy after each change). They override `CONFIG`. `build.mjs` writes the result to `dist/` and stops if a link is malformed or is an editable Canva link. This keeps links out of Git only: anyone who opens the site can still find them in the page.

**Edit content.** Change values in `CONFIG` (keys: `classCode`, `classroomUrl`, `meetUrl`, `homeworkUrl`, `materialsUrl`, `recordingsUrl`, `backgroundFolderUrl`, `backgrounds[]{src}` (images in `bg/`), `contactEmail`, `introVideo{title,url,date,duration}`, `sessions[]{title,start,end,trainer,meetUrl}`, `decks[]{title,url}`, `documents[]{type,title,note,url}`). An empty string or list means "not set" and the page shows "coming soon" instead of a link. Dates are ISO strings with a Western year and `+07:00`. Watch commas and quotes; a broken `CONFIG` shows a notice on the page.

**Links.** Canva needs a public view link containing `/view` (not `/edit`). YouTube videos should be Unlisted with embedding allowed. Keep the recordings and materials folders Restricted and share them with registered emails only; recordings can show learners' faces and names. Google Slides must be shared to anyone with the link or published to the web. Test the embedded slides and video in an incognito window.

**Preview.** `node build.mjs`, then `npx serve dist`. YouTube does not play from `file://`.

**Deploy.** Push to a public GitHub repo, then in Vercel: Add New > Project > import the repo > Framework Preset "Other" > leave the build command as is (`vercel.json` sets it) > add the environment variables > Deploy. Later pushes deploy automatically. The build fills in the real address for link previews. Refresh old previews with Facebook's Sharing Debugger and LINE's Page Poker.

**Apps Script (`tools/course-tools.gs`).** Create a private Sheet with a `Learners` tab (A first name, B last name, C `email`, header row first), paste the script in Extensions > Apps Script, add the Drive API (v3) and Admin SDK API (reports_v1) services, save and reload the Sheet to get the "เครื่องมือหลักสูตร" menu. Folders are named `โมดูล n – คุณfirst last`. Long runs continue on their own through a time-driven trigger (see the `RunLog` tab); sharing is silent and failures are explained in the `Folders` tab. Run the 2-person test first and check with another account that a learner sees only their own folder. Share the course, homework and module folders only with named people (teachers as editors, learners as viewers if they may see each other's work), never by link or to the whole organisation: the script refuses to run if it finds that. It never deletes folders; remove test folders and old shares yourself. The attendance check must be run by a Workspace admin and the meeting must be hosted in that Workspace. It is not confirmed to work on every plan, so run a short test call first.

**Safety.** The repo and the site are public: never commit learner emails, names or passwords, keep Meet's waiting room on, and remember that Git history keeps old values.
