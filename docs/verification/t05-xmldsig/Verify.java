import java.io.File;
import java.security.PublicKey;
import java.security.cert.CertificateFactory;
import java.security.cert.X509Certificate;
import java.io.ByteArrayInputStream;
import java.util.Base64;
import javax.xml.crypto.dsig.*;
import javax.xml.crypto.dsig.dom.DOMValidateContext;
import javax.xml.parsers.DocumentBuilderFactory;
import org.w3c.dom.*;

/** Usage: java Verify.java signed.xml  -- verifies the XMLDSig with the JDK, using the first X509Certificate. */
public class Verify {
  public static void main(String[] args) throws Exception {
    DocumentBuilderFactory f = DocumentBuilderFactory.newInstance();
    f.setNamespaceAware(true);
    f.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);
    Document doc = f.newDocumentBuilder().parse(new File(args[0]));
    NodeList all = doc.getElementsByTagName("*");
    for (int i = 0; i < all.getLength(); i++) {
      Element e = (Element) all.item(i);
      if (e.hasAttribute("Id")) e.setIdAttribute("Id", true);
    }
    Element sig = (Element) doc.getElementsByTagNameNS(XMLSignature.XMLNS, "Signature").item(0);
    String b64 = doc.getElementsByTagNameNS(XMLSignature.XMLNS, "X509Certificate").item(0).getTextContent();
    X509Certificate cert = (X509Certificate) CertificateFactory.getInstance("X.509")
        .generateCertificate(new ByteArrayInputStream(Base64.getMimeDecoder().decode(b64)));
    PublicKey key = cert.getPublicKey();
    DOMValidateContext ctx = new DOMValidateContext(key, sig);
    XMLSignature s = XMLSignatureFactory.getInstance("DOM").unmarshalXMLSignature(ctx);
    boolean ok = s.validate(ctx);
    System.out.println("SignatureValue valid: " + s.getSignatureValue().validate(ctx));
    for (Object o : s.getSignedInfo().getReferences()) {
      Reference r = (Reference) o;
      System.out.println("Reference URI=\"" + r.getURI() + "\" valid: " + r.validate(ctx));
    }
    System.out.println("Signer: " + cert.getSubjectX500Principal());
    System.out.println("CORE VALIDATION: " + (ok ? "OK" : "FAILED"));
    System.exit(ok ? 0 : 1);
  }
}
