import com.android.apksig.ApkVerifier;
import java.io.File;
import java.security.MessageDigest;
import java.util.HexFormat;

// Works on the two public APKs, without access to either signing key.
class VerifyUpdate {
  private static String signer(String path) throws Exception {
    ApkVerifier.Result result = new ApkVerifier.Builder(new File(path)).build().verify();
    if (!result.isVerified() || !result.isVerifiedUsingV2Scheme() ||
        !result.isVerifiedUsingV3Scheme() || result.getSignerCertificates().size()!=1)
      throw new Exception("Missing or invalid preview signature");
    return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
      .digest(result.getSignerCertificates().get(0).getEncoded()));
  }
  public static void main(String[] files) throws Exception {
    if (files.length != 2) throw new Exception("Pass previous and next APK files");
    String previous = signer(files[0]);
    if(!previous.equals(signer(files[1]))) throw new Exception("Signer mismatch");
    System.out.println("Verified APK v2 and v3 signatures, same signing certificate " + previous);
  }
}
