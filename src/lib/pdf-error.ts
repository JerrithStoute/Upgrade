/** A PDF that won't open, in words a contractor can act on (pdf.js messages mean nothing to them). */
export function pdfErrorMessage(e: unknown, fallback = "This PDF could not be opened."): string {
  const name = e instanceof Error ? e.name : "";
  const msg = e instanceof Error ? e.message : "";
  if (name === "InvalidPDFException" || /invalid pdf|pdf structure|bad xref|startxref/i.test(msg))
    return "This PDF is damaged. Request a new copy and upload it again.";
  if (name === "PasswordException" || /password/i.test(msg))
    return "This PDF is password-protected. Request a copy without a password.";
  if (name === "MissingPDFException" || /missing pdf|404/i.test(msg)) return "This PDF's file is missing. Upload it again.";
  return fallback;
}
