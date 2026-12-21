const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const index = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const cv = fs.readFileSync(path.join(root, 'assets', 'cv.html'), 'utf8');
const script = fs.readFileSync(path.join(root, 'script.js'), 'utf8');
const projects = index.match(
  /<section class="section section-alt" id="projects">([\s\S]*?)<\/section>/
)?.[1];

test('CV distinguishes the reporting tool from the Rack n Roll project', () => {
  assert.match(cv, /Personal &amp; Professional Projects/);
  assert.match(cv, /Timesheet Automation Tool/);
  assert.match(cv, /Individual Tool\s*[·|—]\s*Work Reporting/);
  assert.match(cv, /Rack n Roll/);
  assert.match(cv, /Personal Project\s*[·|—]\s*Billiards Tournament Organizer/);
  assert.match(cv, /participant.{0,30}payment|payment.{0,30}participant/i);
  assert.match(cv, /tournament brackets/i);
});

test('portfolio and CV describe Odoo as reporting completed tasks, not warehouse operations', () => {
  const { translate } = require('../i18n.js');
  const text = html => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  const hero = text(index.match(/<p class="hero-desc">([\s\S]*?)<\/p>/)[1]);
  const project = text(index.match(/<h3 class="project-title">Timesheet Automation Tool<\/h3>\s*<p class="project-desc">([\s\S]*?)<\/p>/)[1]);
  const cvProject = text(cv.match(/<span class="project-name">Timesheet Automation Tool<\/span>[\s\S]*?<p class="project-desc">([\s\S]*?)<\/p>/)[1]);
  for (const description of [project, cvProject]) {
    assert.match(description, /my completed tasks/i);
    assert.match(description, /company reporting|reporting to my company/i);
    assert.match(description, /Odoo/i);
    assert.match(translate(description, 'id'), /tugas yang telah saya selesaikan/i);
    assert.match(translate(description, 'id'), /laporan (?:ke|kepada) perusahaan/i);
  }
  assert.doesNotMatch(hero, /Odoo integrations that support warehouse operations/i);
  assert.match(translate(hero, 'id'), /pelaporan timesheet/i);
});

test('portfolio and CV position frontend as junior and additional to backend', () => {
  const contribution = 'Contributed at a junior level to internal Android UI work using Kotlin and XML layouts';
  const frontendCategory = index.indexOf('Frontend (Junior');
  assert.ok(frontendCategory > index.indexOf('Backend Development'));
  assert.match(index, /Frontend \(Junior[^<]*Additional\)/);
  assert.match(cv, /Frontend\s*[—-]\s*Junior \(Additional\)/);
  for (const document of [index, cv]) {
    assert.match(document, /Kotlin[\s\S]*?Android UI[\s\S]*?XML layouts/);
    assert.ok(document.includes(contribution));
  }
  assert.match(cv, /header-title">Java Backend Engineer</);
});

test('frontend level and Android UI contribution have Indonesian translations', () => {
  const { translate } = require('../i18n.js');
  assert.equal(translate('Frontend (Junior · Additional)', 'id'), 'Frontend (Junior · Tambahan)');
  assert.equal(translate('Frontend — Junior (Additional)', 'id'), 'Frontend — Junior (Tambahan)');
  assert.equal(
    translate('Contributed at a junior level to internal Android UI work using Kotlin and XML layouts', 'id'),
    'Berkontribusi pada pekerjaan UI Android internal pada level junior menggunakan Kotlin dan layout XML.'
  );
});

test('portfolio includes a linked Rack n Roll card with verified features', () => {
  assert.ok(projects, 'the portfolio Projects section should exist');
  assert.match(projects, /Rack n Roll/);
  assert.match(projects, /href="https:\/\/ridhoihsanii\.github\.io\/racknroll\/"/);
  assert.match(projects, /target="_blank"\s+rel="noopener"/);
  assert.match(projects, /tournament setup/i);
  assert.match(projects, /participant.{0,30}payment|payment.{0,30}participant/i);
  assert.match(projects, /tournament brackets/i);
});

test('CV header offers the only navigation action as a PDF download', () => {
  const body = cv.match(/<body>([\s\S]*?)<\/body>/)?.[1];
  const header = body?.match(/<header class="cv-header">([\s\S]*?)<\/header>/)?.[1];
  assert.ok(header, 'the CV header should exist');
  const links = [...body.matchAll(/<a\b[^>]*>[\s\S]*?<\/a>/g)];
  assert.equal(links.length, 1, 'only the download link should be present');
  assert.ok(header.includes(links[0][0]), 'the download link should be inside the header');
  assert.match(links[0][0], /href="cv-rabbani-ridho-ihsani\.pdf\?v=\d+"/);
  assert.match(links[0][0], /download="Rabbani-Ridho-Ihsani-CV\.pdf"/);
  assert.match(links[0][0], />Download PDF</);
  assert.doesNotMatch(body, /cv-toolbar|Open Rack n Roll/);
});

test('CV print layout uses A4 and hides the download control', () => {
  assert.match(cv, /@page\s*\{\s*size:\s*A4;\s*margin:\s*0;\s*\}/);
  assert.match(cv, /@media print\s*\{[\s\S]*?\.download-button\s*\{\s*display:\s*none;/);
});

test('CV includes the portfolio address as text without adding a preview link', () => {
  assert.match(cv, /ridhoihsanii\.github\.io\/portfolio/);
  assert.equal((cv.match(/<a\b/g) || []).length, 1);
});

test('portfolio provides language-specific ATS downloads separately from the CV preview', () => {
  const { pdfForLanguage } = require('../i18n.js');
  assert.match(index, /id="atsDownload"[^>]*download/);
  assert.equal(pdfForLanguage('en', 'ats'), 'cv-rabbani-ridho-ihsani-ats.pdf');
  assert.equal(pdfForLanguage('id', 'ats'), 'cv-rabbani-ridho-ihsani-id-ats.pdf');
  assert.ok(fs.existsSync(path.join(root, 'assets', pdfForLanguage('en', 'ats'))));
  assert.ok(fs.existsSync(path.join(root, 'assets', pdfForLanguage('id', 'ats'))));
});

test('ATS PDFs extract in logical reading order and fit one A4 page', t => {
  const { pdfForLanguage } = require('../i18n.js');
  for (const [language, headings] of [
    ['en', ['Rabbani Ridho Ihsani', 'PROFESSIONAL SUMMARY', 'WORK EXPERIENCE', 'Reduced endpoint', 'PERSONAL & PROFESSIONAL PROJECTS', 'EDUCATION', 'TECHNICAL SKILLS']],
    ['id', ['Rabbani Ridho Ihsani', 'RINGKASAN PROFESIONAL', 'PENGALAMAN KERJA', 'Mengurangi waktu respons', 'PROYEK PRIBADI & PROFESIONAL', 'PENDIDIKAN', 'KEAHLIAN TEKNIS']]
  ]) {
    const file = path.join(root, 'assets', pdfForLanguage(language, 'ats'));
    const result = spawnSync('pdftotext', ['-enc', 'UTF-8', '-raw', file, '-'], { encoding: 'utf8' });
    if (result.error && result.error.code === 'ENOENT') return t.skip('pdftotext is not installed');
    assert.equal(result.status, 0, result.stderr);
    const text = result.stdout;
    let position = -1;
    for (const heading of headings) {
      const next = text.indexOf(heading, position + 1);
      assert.ok(next > position, `${language}: ${heading} should follow the previous section`);
      position = next;
    }
    const frontendTerms = language === 'id'
      ? ['FRONTEND', 'JUNIOR', 'TAMBAHAN', 'KOTLIN', 'ANDROID UI', 'LAYOUT XML']
      : ['FRONTEND', 'JUNIOR', 'ADDITIONAL', 'KOTLIN', 'ANDROID UI', 'XML LAYOUTS'];
    for (const term of frontendTerms) {
      assert.ok(text.toUpperCase().includes(term), `${language}: ${term} should be in the ATS CV`);
    }
    assert.ok(
      text.includes(language === 'id'
        ? 'Berkontribusi pada pekerjaan UI Android internal pada level junior menggunakan Kotlin dan layout XML.'
        : 'Contributed at a junior level to internal Android UI work using Kotlin and XML layouts'),
      `${language}: the junior Android UI contribution should be in the ATS CV`
    );
    assert.match(text, /ridhoihsanii\.github\.io\/portfolio/);
    assert.doesNotMatch(text, /Download PDF|Unduh PDF/i);
    assert.equal((text.match(/\f/g) || []).length, 1);
    const box = fs.readFileSync(file).toString('latin1').match(/\/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)\s*\]/);
    assert.ok(box);
    assert.ok(Math.abs(Number(box[1]) - 595.28) < 2 && Math.abs(Number(box[2]) - 841.89) < 2);
  }
});

test('Redis case study includes its technical scope and qualified comparison', () => {
  const { translate } = require('../i18n.js');
  assert.match(index, /Java and Spring Boot warehouse services/);
  assert.match(index, /roughly 69% compared with 800 ms/);
  assert.match(translate('Java and Spring Boot warehouse services.', 'id'), /layanan gudang Java dan Spring Boot/i);
});

test('portfolio and CV show the approved performance achievements', () => {
  for (const document of [index, cv]) {
    assert.match(document, /800\s*ms[\s\S]*?250\s*ms/i);
    assert.match(document, /Redis locks?[\s\S]*?duplicate processing/i);
    assert.match(document, /5[–-]10 minutes[\s\S]*?1[–-]2 minutes/i);
    assert.match(document, /Redis Queue/i);
    assert.match(document, /Kafka[\s\S]*?topics/i);
  }
});

test('mobile menu communicates its state and game canvas has a label', () => {
  const game = fs.readFileSync(path.join(root, 'warehouse-rush.html'), 'utf8');
  assert.match(index, /id="hamburger"[^>]*aria-controls="navLinks"[^>]*aria-expanded="false"/);
  assert.match(index, /href="warehouse-rush\.html"/);
  assert.match(game, /<canvas[^>]+id="wrCanvas"[^>]+aria-label="[^"]+"/);
  assert.match(script, /setAttribute\('aria-expanded'/);
});

test('updated game assets avoid stale cached versions', () => {
  const game = fs.readFileSync(path.join(root, 'warehouse-rush.html'), 'utf8');
  assert.match(index, /assets\/css\/warehouse-rush\.css\?v=/);
  assert.match(game, /assets\/css\/warehouse-rush\.css\?v=/);
  assert.match(game, /assets\/js\/warehouse-rush\.js\?v=/);
  assert.match(game, /firebase-config\.js\?v=/);
});

test('portfolio initializes even if the animation library is unavailable', () => {
  assert.match(script, /typeof AOS\s*!==?\s*['"]undefined['"]/);
});

test('hero role cycler starts with something that can be built', () => {
  assert.doesNotMatch(index, /<span class="role-cycler"[^>]*>Java Backend Engineer<\/span>/);
});

test('Firebase likes increment and decrement without going below zero, even on delayed retries', () => {
  const callbacks = [];
  const listeners = {};
  const classes = { toggle() {}, add() {}, remove() {} };
  const button = {
    classList: classes,
    addEventListener(type, handler) { listeners[type] = handler; },
    getBoundingClientRect() { return { left: 0, top: 0, width: 10, height: 10 }; }
  };
  const count = { classList: classes, textContent: '' };
  const values = new Map();
  const context = {
    document: {
      addEventListener() {},
      getElementById(id) { return id === 'likeBtn' ? button : count; },
      createElement() { return { style: {}, addEventListener() {} }; },
      body: { appendChild() {} }
    },
    localStorage: {
      getItem(key) { return values.get(key) || null; },
      setItem(key, value) { values.set(key, value); }
    },
    window: { _firebaseDB: { ref() { return {
      on(type, handler) { handler({ val: () => 0 }); },
      transaction(handler) { callbacks.push(handler); }
    }; } } }
  };
  vm.createContext(context);
  vm.runInContext(script, context);
  context.initLikeButton();
  listeners.click();
  listeners.click();
  assert.equal(callbacks[0](0), 1, 'a retried like must retain its increment');
  assert.equal(callbacks[1](1), 0, 'unliking must decrement the global counter');
  assert.equal(callbacks[1](0), 0, 'the counter must not become negative');
});

test('case studies and Rack n Roll describe verified work and technologies', () => {
  assert.match(index, /Backend Case Studies/);
  assert.match(index, /Problem:[\s\S]*?Solution:[\s\S]*?Result:/);
  assert.match(projects, /Rack n Roll[\s\S]*?React[\s\S]*?Firebase/);
  assert.doesNotMatch(projects, /Source code\s+and live demonstrations are not public/i);
});

test('CV and portfolio identify the Rack n Roll organizer and describe its technology', () => {
  for (const document of [cv, projects]) {
    assert.match(document, /organizer[^<]*@rnr\.intan/i);
    assert.match(document, /Rack n Roll[\s\S]*?React[\s\S]*?Firebase/i);
    assert.match(document, /Rack n Roll[\s\S]*?(?:Excel\/PDF|Excel and PDF)/i);
  }
});

test('CV print body and skill tags use readable text sizes', () => {
  assert.match(cv, /@media print\s*\{[\s\S]*?\.summary-text,\s*\.exp-bullets li,\s*\.project-desc,[\s\S]*?\{\s*font-size:\s*11pt;/);
  assert.match(cv, /\.skill-tag\s*\{\s*font-size:\s*9pt;\s*\}/);
});

test('CV mobile body text remains readable', () => {
  const mobileRules = cv.slice(cv.indexOf('@media screen and (max-width: 700px)'));
  assert.match(mobileRules, /\.exp-bullets li,\s*\.project-desc,\s*\.summary-text,\s*\.edu-note\s*\{\s*font-size:\s*1rem;/);
});

test('portfolio does not mislabel the Timesheet Automation repository as private', () => {
  assert.doesNotMatch(projects, /title="Private repository"/);
});

test('language selector offers English and Indonesian beside the theme control', () => {
  const nav = index.match(/<div class="nav-actions">([\s\S]*?)<\/div>/)?.[1];
  assert.ok(nav);
  assert.match(nav, /id="themeToggle"[\s\S]*?id="languageSelector"/);
  assert.match(nav, /id="languageLabel"[^>]*aria-hidden="true"[^>]*>ENG<\/span>/);
  assert.match(nav, /<option value="en">English<\/option>/);
  assert.match(nav, /<option value="id">Indonesia<\/option>/);
});

test('translations support portfolio, CV and interactive content', () => {
  const file = path.join(root, 'i18n.js');
  assert.ok(fs.existsSync(file), 'translation module should exist');
  const { translate, pdfForLanguage, resolveLanguage } = require(file);
  assert.equal(translate('About Me', 'id'), 'Tentang Saya');
  assert.equal(translate('Download PDF', 'id'), 'Unduh PDF');
  assert.equal(translate('Shared!', 'id'), 'Dibagikan!');
  assert.equal(translate('About Me', 'en'), 'About Me');
  assert.equal(translate('Spring Boot', 'id'), 'Spring Boot');
  assert.equal(resolveLanguage('id'), 'id');
  assert.equal(resolveLanguage('unexpected'), 'en');
  assert.match(pdfForLanguage('id'), /-id\.pdf/);
  assert.match(pdfForLanguage('en'), /ihsani\.pdf/);
});
