/**
 * Consumer email providers. An agency trial needs an email at the agency's own domain; these domains belong to
 * mail providers, never to an agency, so "you@gmail.com for gmail.com" is refused.
 */
const FREE_MAIL = new Set([
  "gmail.com",
  "googlemail.com",
  "outlook.com",
  "hotmail.com",
  "hotmail.co.uk",
  "live.com",
  "msn.com",
  "yahoo.com",
  "yahoo.co.uk",
  "ymail.com",
  "rocketmail.com",
  "icloud.com",
  "me.com",
  "mac.com",
  "proton.me",
  "protonmail.com",
  "pm.me",
  "aol.com",
  "gmx.com",
  "gmx.net",
  "gmx.de",
  "web.de",
  "zoho.com",
  "zohomail.com",
  "yandex.com",
  "yandex.ru",
  "mail.ru",
  "mail.com",
  "fastmail.com",
  "hey.com",
  "tutanota.com",
  "tuta.io",
  "qq.com",
  "163.com",
  "126.com",
  "naver.com",
  "seznam.cz",
  "orange.fr",
  "free.fr",
  "laposte.net",
  "libero.it",
  "t-online.de",
  "comcast.net",
  "att.net",
  "verizon.net",
]);

export function isFreeMailDomain(domain: string) {
  const d = domain.trim().toLowerCase().replace(/\.$/, "");
  if (FREE_MAIL.has(d)) return true;
  // Subdomains of a provider (e.g. "eu.gmail.com") are the provider too.
  for (const f of FREE_MAIL) if (d.endsWith(`.${f}`)) return true;
  return false;
}
