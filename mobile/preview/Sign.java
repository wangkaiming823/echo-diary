import java.io.*;
import java.security.*;
import java.security.cert.X509Certificate;
import java.util.*;
import com.android.apksig.*;

class Sign {
  public static void main(String[] args) throws Exception {
    char[] pass=System.getenv("PREVIEW_PASS").toCharArray();
    KeyStore store=KeyStore.getInstance("PKCS12");
    try(InputStream in=new FileInputStream("preview.p12")) {store.load(in,pass);}
    ApkSigner.SignerConfig signer=new ApkSigner.SignerConfig.Builder("preview",
      (PrivateKey)store.getKey("preview",pass),
      Collections.singletonList((X509Certificate)store.getCertificate("preview"))).build();
    File output=new File("EchoDiary-preview.apk");
    new ApkSigner.Builder(Collections.singletonList(signer))
      .setInputApk(new File("unsigned.apk")).setOutputApk(output)
      .setV4SigningEnabled(false).setAlignFileSize(true).build().sign();
    ApkVerifier.Result result=new ApkVerifier.Builder(output).build().verify();
    if(!result.isVerified() || !result.isVerifiedUsingV2Scheme()) throw new Exception(result.getErrors().toString());
    System.out.println("Verified Android APK v2, v3="+result.isVerifiedUsingV3Scheme());
  }
}
