package br.com.peladaoficial.service;

/** HTML simples e estável nos clientes de e-mail. */
public final class EmailLayout {

    private EmailLayout() {}

    public static String pagina(String titulo, String corpo, String rodape) {
        return """
                <!DOCTYPE html>
                <html lang="pt-BR">
                <body style="margin:0;padding:0;background:#f3efe4;font-family:Arial,Helvetica,sans-serif;color:#10231c;">
                  <table role="presentation" width="100%%" cellspacing="0" cellpadding="0" style="background:#f3efe4;padding:24px 12px;">
                    <tr>
                      <td align="center">
                        <table role="presentation" width="100%%" cellspacing="0" cellpadding="0" style="max-width:560px;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e4ddd0;">
                          <tr>
                            <td style="background:#0b3d2e;padding:22px 24px;color:#ffffff;">
                              <div style="font-size:13px;letter-spacing:.08em;text-transform:uppercase;opacity:.8;">Pelada Oficial</div>
                              <div style="font-size:24px;font-weight:700;margin-top:4px;">%s</div>
                            </td>
                          </tr>
                          <tr>
                            <td style="padding:24px;font-size:16px;line-height:1.55;">%s</td>
                          </tr>
                          <tr>
                            <td style="padding:0 24px 22px;font-size:12px;line-height:1.5;color:#5b6d64;">%s</td>
                          </tr>
                        </table>
                      </td>
                    </tr>
                  </table>
                </body>
                </html>
                """.formatted(escapar(titulo), corpo, rodape);
    }

    public static String botao(String href, String texto) {
        return """
                <p style="margin:22px 0 8px;">
                  <a href="%s" style="display:inline-block;background:#158a55;color:#ffffff;text-decoration:none;padding:12px 18px;border-radius:10px;font-weight:700;">%s</a>
                </p>
                """.formatted(escapar(href), escapar(texto));
    }

    public static String escapar(String texto) {
        if (texto == null) return "";
        return texto
                .replace("&", "&amp;")
                .replace("<", "&lt;")
                .replace(">", "&gt;")
                .replace("\"", "&quot;");
    }
}
