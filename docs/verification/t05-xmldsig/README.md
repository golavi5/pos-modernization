# T-05: JDK XMLDSig check (SPEC-FISC-004)

Independent verification of the XAdES signature produced by `XadesSigner` (PR #128). **Not yet run.**

The two XMLs are samples signed with a throwaway 3-certificate test chain (no real certificate, no private key here).

With JDK 11+, in this folder:

```
java Verify.java signed-invoice.xml
java Verify.java signed-credit-note.xml
```

Expected for each: `SignatureValue valid: true`, three `Reference ... valid: true`, `CORE VALIDATION: OK`.
Record the output here. `Verify.java` itself has never been compiled, so a compile error is possible.
