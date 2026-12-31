const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const raiz = path.join(__dirname, "..", "frontend");

describe("recuperação de senha", () => {
  it("a tela de login tem o atalho de esqueci a senha", () => {
    const html = fs.readFileSync(path.join(raiz, "index.html"), "utf8");
    assert.match(html, /id="btn-esqueci-senha"/);
    assert.match(html, /id="form-esqueci"/);
    assert.match(html, /Esqueci minha senha/);
  });

  it("a página pública pede token e senha nova", () => {
    const html = fs.readFileSync(path.join(raiz, "redefinir-senha.html"), "utf8");
    const js = fs.readFileSync(path.join(raiz, "js/redefinir-senha.js"), "utf8");
    assert.match(html, /id="rs-form"/);
    assert.match(js, /redefinirSenha/);
    assert.match(js, /token/);
  });

  it("o descadastro dos convites do Pro tem página própria", () => {
    const html = fs.readFileSync(path.join(raiz, "descadastrar-email.html"), "utf8");
    assert.match(html, /descadastrar/);
    assert.match(html, /convites do Pro/);
  });
});
