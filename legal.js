'use strict';
// Páginas legais com os dados do responsável vindos de variáveis de ambiente (nada de pessoal fica no código público).
// No texto, {{LEGAL_NAME}}, {{LEGAL_DOC}}, {{CONTACT_EMAIL}}, {{DPO_NAME}} e {{LEGAL_ADDRESS}} são trocados pelo valor configurado.
// Enquanto faltar nome, CPF/CNPJ ou e-mail, o aviso "modelo inicial" continua aparecendo e o campo vazio fica destacado.
const fs = require('fs');
const path = require('path');

const PAGES = ['termos', 'privacidade', 'cookies', 'exclusao-de-dados', 'regras', 'seguranca'];
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clean = (v) => String(v || '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, 200);

function vars(env = process.env) {
  const v = {
    LEGAL_NAME: clean(env.LEGAL_NAME), LEGAL_DOC: clean(env.LEGAL_DOC),
    CONTACT_EMAIL: clean(env.CONTACT_EMAIL), DPO_NAME: clean(env.DPO_NAME), LEGAL_ADDRESS: clean(env.LEGAL_ADDRESS),
  };
  if (!v.DPO_NAME) v.DPO_NAME = v.LEGAL_NAME; // sem encarregado separado, o próprio responsável atende
  return v;
}

function render(html, env) {
  const v = vars(env);
  const complete = !!(v.LEGAL_NAME && v.LEGAL_DOC && v.CONTACT_EMAIL);
  let out = html;
  if (complete) out = out.replace(/<!--BANNER-->[\s\S]*?<!--\/BANNER-->/g, '');
  if (!v.LEGAL_ADDRESS) out = out.replace(/<!--ADDR-->[\s\S]*?<!--\/ADDR-->/g, '');
  return out.replace(/\{\{(LEGAL_NAME|LEGAL_DOC|CONTACT_EMAIL|DPO_NAME|LEGAL_ADDRESS)\}\}/g, (_, k) => (v[k] ? esc(v[k]) : `<mark>[preencher ${k}]</mark>`));
}

function handler(dir) {
  const re = new RegExp('^/(' + PAGES.join('|') + ')(?:\\.html)?$');
  return (req, res, next) => {
    const m = re.exec(req.path);
    if (!m || (req.method !== 'GET' && req.method !== 'HEAD')) return next();
    let html;
    try { html = fs.readFileSync(path.join(dir, m[1] + '.html'), 'utf8'); } catch (e) { return next(); }
    res.set('Cache-Control', 'no-cache').type('html').send(render(html));
  };
}

module.exports = { PAGES, render, vars, handler };
