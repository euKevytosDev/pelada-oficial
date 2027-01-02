const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const raiz = path.join(__dirname, "..", "frontend");

describe("tela de upgrade Pro", () => {
  const html = fs.readFileSync(path.join(raiz, "index.html"), "utf8");
  const js = fs.readFileSync(path.join(raiz, "js/plano.js"), "utf8");

  it("não promete resumo semanal do plano", () => {
    assert.doesNotMatch(html, /resumo semanal do plano/);
    assert.match(html, /Receber convites do Pro por e-mail/);
  });

  it("lista até 4 times e deixa o stories fora do Pro", () => {
    assert.match(html, /Até 4 times no sorteio/);
    assert.doesNotMatch(html, /Foto personalizada para stories|stories com foto/);
    assert.match(js, /Até 4 times no sorteio/);
    assert.doesNotMatch(js, /Foto personalizada para stories|stories com foto/);
    assert.doesNotMatch(html, /4 e 5 times/);
    assert.doesNotMatch(js, /4 e 5 times/);
    assert.doesNotMatch(html, /Faça o upgrade para liberar/);
    assert.doesNotMatch(js, /Faça o upgrade para liberar/);
  });

  it("mostra o anual como 24,99 por mês no pagamento anual e o mensal 39,90", () => {
    assert.match(html, /R\$ 24,99<span>\/mês<\/span>/);
    assert.match(html, /Esse valor por mês é no pagamento anual/);
    assert.match(html, /R\$ 39,90<span>\/mês<\/span>/);
    assert.doesNotMatch(html, /Depois ~R\$/);
    assert.doesNotMatch(html, /R\$ 299,90/);
    assert.match(js, /R\$ 24,99<span>\/mês<\/span>/);
    assert.match(js, /Esse valor por mês é no pagamento anual/);
    assert.doesNotMatch(js, /Depois ~R\$/);
    assert.doesNotMatch(js, /R\$ 299,90/);
  });

  it("não libera Pro no login da web", () => {
    assert.doesNotMatch(html, /No 1º login/);
    assert.doesNotMatch(js, /No 1º login/);
    assert.match(html, /Entrar na conta não libera o Pro/);
    assert.match(js, /Entrar na conta não libera o Pro/);
  });
});
