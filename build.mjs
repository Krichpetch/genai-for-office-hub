// Builds dist/ for Vercel: copies the page and fills in links from environment variables,
// so private links stay out of Git. Run locally with: node build.mjs (reads .env if present)
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, cpSync, rmSync } from 'node:fs';

try { process.loadEnvFile('.env'); } catch { /* no .env: use the real environment (Vercel) */ }
const env = k => (process.env[k] || '').trim();
const errors = [];

// canva.link short links: follow them to the full Canva address, so the check below sees what they open.
for (const k of Object.keys(process.env).filter(k => /^DECK_\d+_URL$/.test(k))) {
  let u;
  try { u = new URL(env(k)); } catch { continue; }
  if (!/(^|\.)canva\.link$/i.test(u.hostname)) continue;
  try {
    for (let i = 0; i < 5 && /(^|\.)canva\.link$/i.test(u.hostname); i++) {
      const loc = (await fetch(u, { redirect: 'manual' })).headers.get('location');
      if (!loc) break;
      u = new URL(loc, u);
    }
    if (/(^|\.)canva\.com$/i.test(u.hostname)) process.env[k] = u.origin + u.pathname;
  } catch { errors.push(`${k}: เปิดลิงก์ย่อ canva.link ไม่ได้ ให้ใช้ลิงก์เต็มที่ลงท้ายด้วย /view แทน`); }
}

const url = k => {
  const v = env(k);
  if (!v) return '';
  let u;
  try { u = new URL(v); } catch { errors.push(`${k}: ไม่ใช่ลิงก์ที่ถูกต้อง`); return ''; }
  if (u.protocol !== 'https:') errors.push(`${k}: ต้องเป็นลิงก์ https`);
  // Canva edit links and short links can let visitors change the slides: refuse to publish them.
  const canva = /(^|\.)canva\.(com|link)$/i.test(u.hostname);
  if (canva && !/^\/design\/[\w-]+\/[\w-]+\/(view|watch)\/?$/.test(u.pathname))
    errors.push(`${k}: ต้องใช้ลิงก์ Canva แบบดูอย่างเดียวที่ลงท้ายด้วย /view (ลิงก์นี้อาจทำให้คนอื่นแก้สไลด์ได้)`);
  return v;
};

const top = {
  classCode: env('CLASS_CODE'), classroomUrl: url('CLASSROOM_URL'), meetUrl: url('MEET_URL'),
  homeworkUrl: url('HOMEWORK_URL'), materialsUrl: url('MATERIALS_URL'), recordingsUrl: url('RECORDINGS_URL'),
  backgroundFolderUrl: url('BACKGROUND_FOLDER_URL'), contactEmail: env('CONTACT_EMAIL')
};
for (const k in top) if (!top[k]) delete top[k];
const data = { top, video: url('INTRO_VIDEO_URL'), decks: [1, 2, 3, 4, 5].map(i => url(`DECK_${i}_URL`)) };

if (errors.length) { console.error('Build หยุด เพราะค่าใน environment ไม่ถูกต้อง:\n- ' + errors.join('\n- ')); process.exit(1); }

const MARK = '<!-- ENV -->';
let html = readFileSync('index.html', 'utf8');
if (html.split(MARK).length !== 2) { console.error(`index.html ต้องมี ${MARK} หนึ่งที่`); process.exit(1); }
const json = JSON.stringify(data).replace(/</g, '\\u003c');
html = html.replace(MARK, () => `<script>
if(typeof CONFIG==='object'){const E=${json};Object.assign(CONFIG,E.top);if(E.video&&CONFIG.introVideo)CONFIG.introVideo.url=E.video;E.decks.forEach((u,i)=>{if(u&&CONFIG.decks&&CONFIG.decks[i])CONFIG.decks[i].url=u})}
</script>`);

// Vercel supplies the real production address, so the LINE/Facebook preview is always correct.
const host = env('VERCEL_PROJECT_PRODUCTION_URL');
if (host) html = html.replaceAll('https://skillhub-ai.vercel.app/', `https://${host}/`);

rmSync('dist', { recursive: true, force: true });
mkdirSync('dist');
writeFileSync('dist/index.html', html);
copyFileSync('og.png', 'dist/og.png');
cpSync('bg', 'dist/bg', { recursive: true }); // Meet backgrounds shown and downloaded on the page
const set = [...Object.keys(top), ...(data.video ? ['introVideo'] : []), ...data.decks.flatMap((u, i) => u ? [`deck${i + 1}`] : [])];
console.log('dist/ พร้อมแล้ว ค่าที่ตั้งจาก environment: ' + (set.join(', ') || 'ไม่มี'));
