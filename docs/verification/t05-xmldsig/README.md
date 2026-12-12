# T-05: JDK XMLDSig check (SPEC-FISC-004)

Independent verification of the XAdES signature produced by `XadesSigner` (PR #128). **Run by the owner on his laptop, 2026-12-12: both pass** (output below).

The two XMLs are samples signed with a throwaway 3-certificate test chain (no real certificate, no private key here).

With JDK 11+, in this folder:

```
java Verify.java signed-invoice.xml
java Verify.java signed-credit-note.xml
```

Expected for each: `SignatureValue valid: true`, three `Reference ... valid: true`, `CORE VALIDATION: OK`.
## Result (2026-12-12)

```
java Verify.java signed-invoice.xml
SignatureValue valid: true
Reference URI="" valid: true
Reference URI="#xmldsig-4eb02375-1667-c2bf-2120-86e44feaf446-keyinfo" valid: true
Reference URI="#xmldsig-4eb02375-1667-c2bf-2120-86e44feaf446-signedprops" valid: true
Signer: EMAILADDRESS=ca@example.test, CN=TEST LEAF, O="Test, Org & \"SCD\"", C=CO
CORE VALIDATION: OK

java Verify.java signed-credit-note.xml
SignatureValue valid: true
Reference URI="" valid: true
Reference URI="#xmldsig-31ac08f5-195f-178a-1f4e-37a2d3f257bc-keyinfo" valid: true
Reference URI="#xmldsig-31ac08f5-195f-178a-1f4e-37a2d3f257bc-signedprops" valid: true
Signer: EMAILADDRESS=ca@example.test, CN=TEST LEAF, O="Test, Org & \"SCD\"", C=CO
CORE VALIDATION: OK
```

This checks the XMLDSig core (digests and signature value) only. It does not check XAdES properties, the policy hash, the certificate chain or DIAN's rules.
