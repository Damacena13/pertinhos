'use strict';
// Testes das páginas legais: dados do responsável vêm das variáveis de ambiente, com escape, e o aviso some só quando está completo.
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const assert = require('assert');
const legal = require('./legal');

let falhas = 0;
const t = async (nome, fn) => { try { await fn(); console.log('  ok  ' + nome); } catch (e) { falhas++; console.log('  FALHOU  ' + nome + '\n     ' + e.message); } };
const PAGES = ['termos', 'privacidade', 'cookies', 'exclusao-de-dados', 'regras', 'seguranca'];
const src = (n) => fs.readFileSync(path.join(__dirname, 'public', n + '.html'), 'utf8');

(async () => {
  console.log('Páginas legais');
  await t('as 6 páginas existem e nenhuma tem texto "[Preencher" esquecido', () => {
    for (const n of PAGES) { assert.ok(src(n).length > 500, n); assert.ok(!/\[Preencher/.test(src(n)), n + ' tem texto pendente'); }
  });
  await t('sem configuração: aviso de modelo inicial aparece e os campos ficam destacados', () => {
    const h = legal.render(src('termos'), {});
    assert.ok(h.includes('Modelo inicial')); assert.ok(h.includes('[preencher LEGAL_NAME]') && h.includes('[preencher LEGAL_DOC]') && h.includes('[preencher CONTACT_EMAIL]'));
    assert.ok(!h.includes('Endereço:'), 'endereço opcional some quando vazio');
  });
  await t('configuração completa: aviso some e os dados aparecem em todas as páginas', () => {
    const env = { LEGAL_NAME: 'Maria da Silva', LEGAL_DOC: '000.000.000-00', CONTACT_EMAIL: 'contato@exemplo.com', LEGAL_ADDRESS: 'Rua A, 1' };
    for (const n of PAGES) {
      const h = legal.render(src(n), env);
      assert.ok(!h.includes('Modelo inicial'), n + ' ainda com aviso'); assert.ok(!/\{\{|\[preencher/.test(h), n + ' com campo sem trocar');
      assert.ok(h.includes('Maria da Silva') && h.includes('000.000.000-00') && h.includes('contato@exemplo.com'), n + ' sem nome, documento ou e-mail');
    }
    assert.ok(legal.render(src('termos'), env).includes('Endereço: Rua A, 1'));
  });
  await t('Termos e Privacidade têm as cláusulas essenciais e usam um nome de marca só', () => {
    const tm = src('termos'), pv = src('privacidade');
    for (const k of ['licença de uso', 'Marco Civil', 'arrependimento', '7 dias', 'Disponibilidade', 'Mudanças nestes termos', 'foro']) assert.ok(tm.includes(k), 'Termos sem: ' + k);
    for (const k of ['LGPD', 'ANPD', 'Estados Unidos', 'consentimento', 'Por quanto tempo', 'Seus direitos']) assert.ok(pv.includes(k), 'Privacidade sem: ' + k);
    assert.ok(tm.includes('Nunca debitamos') && !tm.includes('renovação automática'), 'a cláusula de renovação precisa refletir o que o sistema faz');
    for (const n of PAGES) assert.ok(!/\bPertinho\b(?!s)/.test(src(n)), n + ' mistura Pertinho e Pertinhos');
  });
  await t('Regras e Segurança cobrem o essencial e só prometem o que o sistema faz', () => {
    const rg = src('regras'), sg = src('seguranca');
    for (const k of ['Todo mundo é bem-vindo', 'em troca de dinheiro', 'drogas ilegais', 'menor de 18 anos', 'Denunciar']) assert.ok(rg.includes(k) || rg.includes(k.toLowerCase()), 'Regras sem: ' + k);
    for (const k of ['Selo Verificado', 'O que acontece quando você denuncia', 'Golpes e dinheiro', 'Menores de idade', 'Onde pedir ajuda', '190', '180', '188', 'SaferNet']) assert.ok(sg.includes(k), 'Segurança sem: ' + k);
    for (const n of ['regras', 'seguranca']) for (const k of ['Match Group', 'Tinder', 'equipe dedicada', 'criptografia das mensagens', 'tolerância zero']) assert.ok(!src(n).includes(k), n + ' promete o que não existe: ' + k);
  });
  await t('o encarregado (DPO) usa o nome do responsável quando não é informado outro', () => {
    const h = legal.render(src('privacidade'), { LEGAL_NAME: 'Maria', LEGAL_DOC: '1', CONTACT_EMAIL: 'a@b.com' });
    assert.ok(h.includes('Encarregado (DPO): Maria. E-mail:'));
    assert.ok(legal.render(src('privacidade'), { LEGAL_NAME: 'Maria', LEGAL_DOC: '1', CONTACT_EMAIL: 'a@b.com', DPO_NAME: 'João' }).includes('Encarregado (DPO): João. E-mail:'));
  });
  await t('valores são escapados: um nome com HTML não injeta código na página', () => {
    const h = legal.render(src('termos'), { LEGAL_NAME: '<script>alert(1)</script>', LEGAL_DOC: '1', CONTACT_EMAIL: 'a"b@c.com' });
    assert.ok(!h.includes('<script>alert(1)</script>') && h.includes('&lt;script&gt;')); assert.ok(!h.includes('a"b@c.com'));
  });
  await t('pelo servidor de verdade: rota com e sem .html, variáveis lidas do ambiente, HEAD ok', async () => {
    const PORT = 3994, DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'pertinho-legal-'));
    const env = { ...process.env, PORT: String(PORT), DATA_DIR, ADMIN_EMAIL: 'admin@teste.com', ADMIN_PASSWORD: 'SenhaAdmin#123', PAYMENTS_MODE: 'off', LEGAL_NAME: 'Fulano de Tal', LEGAL_DOC: '111.222.333-44', CONTACT_EMAIL: 'oi@teste.com' };
    delete env.RESEND_API_KEY;
    const srv = spawn('node', ['server.js'], { cwd: __dirname, env, stdio: 'pipe' });
    try {
      for (let i = 0; i < 60; i++) { try { if ((await fetch(`http://127.0.0.1:${PORT}/healthz`)).ok) break; } catch (e) { /* ainda subindo */ } await new Promise((r) => setTimeout(r, 250)); }
      for (const n of PAGES) {
        const a = await fetch(`http://127.0.0.1:${PORT}/${n}.html`), b = await fetch(`http://127.0.0.1:${PORT}/${n}`);
        assert.strictEqual(a.status, 200, n); assert.strictEqual(b.status, 200, n + ' sem .html');
        const h = await a.text(); assert.ok(h.includes('Fulano de Tal') && h.includes('111.222.333-44') && h.includes('oi@teste.com'), n);
        assert.ok(!h.includes('Modelo inicial') && !h.includes('{{'), n);
      }
      assert.strictEqual((await fetch(`http://127.0.0.1:${PORT}/termos.html`, { method: 'HEAD' })).status, 200);
      assert.strictEqual((await fetch(`http://127.0.0.1:${PORT}/nao-existe.html`)).status, 404);
    } finally { srv.kill('SIGTERM'); }
  });
  console.log(falhas ? `\n${falhas} teste(s) falharam.` : '\nTodos os testes das páginas legais passaram.');
  process.exit(falhas ? 1 : 0);
})();
