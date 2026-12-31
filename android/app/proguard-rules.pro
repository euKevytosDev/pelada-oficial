# Regras de R8 do Pelada Oficial (build release).
#
# O JavaScript do app (login, localStorage, fila de envio, retomada) fica em
# assets/public e nao passa pelo R8. O que pode quebrar e a ponte JS -> Java.
#
# Ja cobertos por outras fontes, por isso sem regra aqui:
#   - metodos com @JavascriptInterface (androidBridge): proguard-android.txt
#   - MainActivity e FileProvider: gerados pelo AAPT a partir do manifesto
#   - Play Billing, OkHttp, coroutines e AndroidX: regras dentro de cada biblioteca
#   - DTOs/JSON: o app nao tem modelo Java; a ponte usa JSObject (org.json), sem reflexao

# Plugins: o PluginManager le os nomes em assets/capacitor.plugins.json e usa
# Class.forName; o PluginHandle acha os metodos pelo nome e pela anotacao.
# O Capacitor 7 ja traz regra parecida. Mantida aqui porque, se ela sumir numa
# atualizacao, PDF, fotos, compra e botao voltar param sem erro de compilacao.
-keep @com.getcapacitor.annotation.CapacitorPlugin class * extends com.getcapacitor.Plugin {
    public <init>();
    @com.getcapacitor.PluginMethod <methods>;
    @com.getcapacitor.annotation.ActivityCallback <methods>;
    @com.getcapacitor.annotation.PermissionCallback <methods>;
}

# Na abertura, o ConfigXmlParser usa o nome do proprio pacote
# (getClass().getPackage().getName()) para procurar res/xml/config.xml.
-keepnames class org.apache.cordova.ConfigXmlParser

# Numero de linha nos relatorios de erro; o mapping.txt desfaz a ofuscacao.
-keepattributes SourceFile,LineNumberTable
-renamesourcefileattribute SourceFile
