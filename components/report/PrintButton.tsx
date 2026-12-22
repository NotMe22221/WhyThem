/** Downloads a real PDF file (built on the server), so it works in every browser, including in-app ones on phones. */
export function PrintButton({ href }: { href?: string }) {
  if (!href) return null;
  return (
    <a className="btn-ghost" href={href} download>
      Download PDF
    </a>
  );
}
