package br.com.peladaoficial.dto;

import jakarta.validation.constraints.Size;

public class AlterarSenhaRequest {

    @Size(max = 72)
    private String senhaAtual;

    @Size(min = 6, max = 72)
    private String senhaNova;

    public String getSenhaAtual() {
        return senhaAtual;
    }

    public void setSenhaAtual(String senhaAtual) {
        this.senhaAtual = senhaAtual;
    }

    public String getSenhaNova() {
        return senhaNova;
    }

    public void setSenhaNova(String senhaNova) {
        this.senhaNova = senhaNova;
    }
}
