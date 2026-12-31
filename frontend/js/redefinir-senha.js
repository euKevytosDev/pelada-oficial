(function () {
  const token = new URLSearchParams(location.search).get("token") || "";
  const telas = {
    carregando: document.getElementById("rs-carregando"),
    invalido: document.getElementById("rs-invalido"),
    form: document.getElementById("rs-form"),
    pronto: document.getElementById("rs-pronto"),
  };

  function mostrar(nome) {
    Object.entries(telas).forEach(([chave, el]) => {
      el?.classList.toggle("oculto", chave !== nome);
    });
  }

  async function iniciar() {
    if (!/^[a-f0-9]{64}$/.test(token)) {
      mostrar("invalido");
      return;
    }
    try {
      const data = await AuthAPI.tokenRedefinicao(token);
      mostrar(data?.ok ? "form" : "invalido");
    } catch (_) {
      mostrar("invalido");
    }
  }

  telas.form?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const senha = document.getElementById("rs-senha").value;
    const senha2 = document.getElementById("rs-senha2").value;
    if (senha.length < 6) {
      alert("A senha precisa ter pelo menos 6 caracteres.");
      return;
    }
    if (senha !== senha2) {
      alert("As senhas não conferem.");
      return;
    }
    try {
      await AuthAPI.redefinirSenha({ token, senha });
      mostrar("pronto");
    } catch (err) {
      alert(err.message || "Não deu para salvar a senha.");
    }
  });

  iniciar();
})();
