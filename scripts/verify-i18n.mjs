// 九语翻译残留与立场/数字防回归校验（无第三方依赖）
// 用法：node scripts/verify-i18n.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const LANGS = {
  'zh-CN': 'index.html',
  en: 'en/index.html',
  ja: 'ja/index.html',
  ko: 'ko/index.html',
  es: 'es/index.html',
  fr: 'fr/index.html',
  pt: 'pt/index.html',
  ru: 'ru/index.html',
  de: 'de/index.html',
};

// 八语立场句直译，不许软化、不许删除
const STANCE = {
  en: 'Chinese civic quality is poor',
  ja: '中国人の質は悪い',
  ko: '중국인의 질은 낮으며',
  es: 'la calidad cívica de los chinos es baja',
  fr: 'la qualité civique des Chinois est mauvaise',
  pt: 'a qualidade cívica dos chineses é baixa',
  ru: 'качество китайцев низкое',
  de: 'Die zivile Qualität der Chinesen ist schlecht',
};

// 立场句中的软化限定词（全语通用）
const SOFTEN = /\b(some|a few|algunos|algunas|quelques|einige|manche|некоторые|несколько|partly|in part)\b|일부|一部/i;

// ja 正文不允许的中文残留词（日汉同形词如「合法」「理由」「核心」不在此列）
const JA_LEAK_WORDS = [
  '是不要', '这些人', '标注', '十余', '这些', '这个', '那个', '没有', '不是',
  '所以', '但是', '而且', '如果', '已经', '应该', '可以', '需要', '通过',
  '进行', '以及', '关于', '对于', '或者', '因为', '逆行', '网传', '交警',
  '驾照', '记分', '罚款', '小区', '护栏', '缺口', '本站', '观点', '结论',
  '来源', '违法', '司机', '乘客', '通报', '报道', '处罚', '标签', '注明',
];
// 仅简体中文使用的汉字（日语用旧字体/繁体或假名）
const JA_SIMP_CHARS = /[标这们说证据网传观处罚车门问题规则实际应个为么什与众从辆护栏纪记录载]/;

// 专有名词允许保留原文（须有本地语言说明；ko 来源区已注明「중국어 원명 그대로 표기한 매체명」）
const PROPER_NOUNS = ['深圳', '快科技'];
const HAN = /[\u3400-\u9fff]/;

// 中文版与译文均须齐全的关键数字
const KEY_NUMS = ['200', '800', '1600', '12', '24', '72'];

const errors = [];
let checks = 0;
function check(ok, label, detail = '') {
  checks++;
  if (!ok) errors.push(`${label}${detail ? ' :: ' + detail : ''}`);
}

// 取需要扫描的语言文本：head 里的 title/meta + body 正文（排除顶栏语言切换条与友链块）
function scanText(html) {
  const head = html.slice(0, html.indexOf('</head>'));
  const metas = [...head.matchAll(/<(?:title|meta)\b[^>]*>/gi)].map(m => m[0]).join('\n');
  const bodyStart = html.indexOf('<body');
  const flStart = html.indexOf('<!-- FLN-CARDS:START -->');
  let body = html.slice(bodyStart, flStart === -1 ? html.indexOf('</body>') : flStart);
  body = body.replace(/<div class="langbar"[\s\S]*?<\/header>/, '</header>');
  return metas + '\n' + body;
}

function stripProper(s) {
  let out = s;
  for (const w of PROPER_NOUNS) out = out.split(w).join('');
  return out;
}

const content = {};
for (const [lang, rel] of Object.entries(LANGS)) {
  const file = path.join(ROOT, rel);
  check(fs.existsSync(file), `FILE ${lang}`, rel);
  if (!fs.existsSync(file)) continue;
  content[lang] = fs.readFileSync(file, 'utf8');
}

// 1) ja / ko 中文残留检查
for (const lang of ['ja', 'ko']) {
  const text = stripProper(scanText(content[lang]));
  if (lang === 'ja') {
    for (const w of JA_LEAK_WORDS) {
      check(!text.includes(w), `JA_LEAK ${w}`, `found in ${LANGS[lang]}`);
    }
    const simp = [...new Set(text.match(JA_SIMP_CHARS) || [])];
    check(simp.length === 0, 'JA_SIMP_CHARS', simp.join(' '));
  } else {
    const han = [...new Set(text.match(HAN) || [])];
    check(han.length === 0, 'KO_HAN', han.join(' '));
  }
}

// 2) 其余六语：不得残留中文汉字（专名除外）
for (const lang of ['en', 'es', 'fr', 'pt', 'ru', 'de']) {
  const text = stripProper(scanText(content[lang]));
  const han = [...new Set(text.match(HAN) || [])];
  check(han.length === 0, `${lang.toUpperCase()}_HAN`, han.join(' '));
}

// 3) ja / ko 已修条目正向锁定，防回退
{
  const ja = scanText(content.ja);
  for (const ok of ['は不要だ', 'これらの人々は交通規則を知らないのではなく', '噂の表示のみに使用し']) {
    check(ja.includes(ok), 'JA_FIXED', ok);
  }
  const ko = scanText(content.ko);
  for (const ok of ['과목 1', '과목 3', '면허 십여 개', '快科技(중국어 원명 그대로 표기한 매체명)']) {
    check(ko.includes(ok), 'KO_FIXED', ok);
  }
  check(!ko.includes('쾌과기'), 'KO_NO_ROMANIZATION', '쾌과기');
}

// 4) 八语立场句存在、出现 3 次、无软化限定词
for (const [lang, phrase] of Object.entries(STANCE)) {
  const text = content[lang];
  const n = text.split(phrase).length - 1;
  check(n >= 3, `${lang.toUpperCase()}_STANCE_COUNT`, `${n} < 3 (${phrase})`);
  for (const m of text.matchAll(new RegExp(phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g'))) {
    const para = text.slice(Math.max(0, m.index - 260), m.index + 260);
    check(!SOFTEN.test(para), `${lang.toUpperCase()}_STANCE_SOFTEN`, para.slice(0, 120));
  }
}

// 5) 九语关键数字齐全
for (const lang of Object.keys(LANGS)) {
  const text = scanText(content[lang]);
  for (const n of KEY_NUMS) {
    const re = new RegExp(`(?<!\\d)${n}(?!\\d)`);
    check(re.test(text), `${lang.toUpperCase()}_NUM_${n}`, n);
  }
}

if (errors.length) {
  console.error(`VERIFY FAIL: ${errors.length} / ${checks} checks failed`);
  for (const e of errors) console.error('  - ' + e);
  process.exit(1);
}
console.log(`VERIFY OK: ${checks} checks passed (9 languages, ja/ko leaks, stance, numbers)`);
