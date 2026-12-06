/** Jednoduché HTML e-maily v barvách firmy (inline styly kvůli Outlooku). */
export const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

export function emailLayout(params: { title: string; bodyHtml: string; buttonUrl?: string; buttonLabel?: string }): string {
  const button = params.buttonUrl
    ? `<p style="margin:24px 0 0"><a href="${esc(params.buttonUrl)}" style="background:#E60000;color:#fff;text-decoration:none;padding:10px 18px;border-radius:8px;font-weight:600;display:inline-block">${esc(params.buttonLabel ?? 'Otevřít mtSALES')}</a></p>`
    : '';
  return `<!doctype html><html lang="cs"><body style="margin:0;background:#f5f5f5;font-family:Segoe UI,Arial,sans-serif;color:#222">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f5f5f5;padding:16px 0"><tr><td align="center">
<table role="presentation" width="640" cellpadding="0" cellspacing="0" style="max-width:640px;width:100%;background:#fff;border-radius:12px;overflow:hidden">
<tr><td style="background:#E60000;color:#fff;padding:14px 20px;font-size:18px;font-weight:700">mtSALES</td></tr>
<tr><td style="padding:20px"><h1 style="font-size:20px;margin:0 0 12px">${esc(params.title)}</h1>${params.bodyHtml}${button}</td></tr>
<tr><td style="padding:12px 20px;color:#888;font-size:12px;border-top:1px solid #eee">Automatická zpráva z mtSALES (manageTOGETHER s.r.o.). Upozornění si nastavíte v aplikaci v Účtu.</td></tr>
</table></td></tr></table></body></html>`;
}
