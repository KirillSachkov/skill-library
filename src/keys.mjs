// What a key looks like: the kinds whose form is known, and values that look random. Knows nothing about files or people,
// so an address and a line of a document are judged by the same rules.

// Only kinds whose form is known exactly: a guess would name half of a document.
export const TOKENS = {
  GitHub: /\bgh[pousr]_[A-Za-z0-9]{36,}|\bgithub_pat_\w{22,}/g,
  GitLab: /\bgl(?:pat|ptt|dt|rt|cbt|ft|soat|agent|oas)-[\w-]{20,}/g,
  npm: /\bnpm_[A-Za-z0-9]{36}/g,
  PyPI: /\bpypi-AgE[\w-]{50,}/g,
  RubyGems: /\brubygems_[a-f0-9]{48}\b/g,
  Docker: /\bdckr_[po]at_[\w-]{27,}/g,
  Anthropic: /(?<![\w-])sk-ant-[\w-]{20,}/g,
  // Other services took the same beginning: OpenRouter, DeepSeek, Langfuse. What follows it is one word without a hyphen, or stands after a known one.
  OpenAI: /(?<![\w-])sk-(?:(?:proj|svcacct|admin|None|or-v1|lf)-[\w-]{20,}|[A-Za-z0-9_]{20,}(?![\w-]))/g,
  'Hugging Face': /\bhf_[A-Za-z0-9]{34,}/g,
  Groq: /\bgsk_[A-Za-z0-9]{52}\b/g,
  xAI: /\bxai-[A-Za-z0-9]{70,}/g,
  Perplexity: /\bpplx-[A-Za-z0-9]{40,}/g,
  Replicate: /\br8_[A-Za-z0-9]{37}\b/g,
  AWS: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g,
  Google: /\bAIza[\w-]{35}|\bGOCSPX-[\w-]{20,}|\bya29\.[\w-]{30,}/g,
  Azure: /\bAccountKey=[A-Za-z0-9+/]{86}==/g,
  DigitalOcean: /\bdo[opr]_v1_[a-f0-9]{64}\b/g,
  Databricks: /\bdapi[a-f0-9]{32}\b/g,
  Supabase: /\bsbp_[a-f0-9]{40}\b|\bsb_secret_[\w-]{20,}/g,
  Vault: /\bhv[sb]\.[\w-]{24,}/g,
  Doppler: /\bdp\.(?:pt|st|ct|sa|scim|audit)\.[\w.-]{40,}/g,
  Grafana: /\bglsa_[A-Za-z0-9]{32}_[a-fA-F0-9]{8}\b|\bglc_[A-Za-z0-9+/]{32,}={0,2}/g,
  Sentry: /\bsntry[su]_[\w+/=-]{40,}/g,
  'New Relic': /\bNRAK-[A-Z0-9]{27}\b/g,
  Slack: /\bx(?:ox[abeprs]|app)-[A-Za-z0-9-]{10,}|hooks\.slack\.com\/services\/T\w+\/B\w+\/\w+/g,
  Discord: /\bdiscord(?:app)?\.com\/api\/webhooks\/\d+\/[\w-]{60,}|(?<![\w.-])[MNO][\w-]{23,27}\.[\w-]{6}\.[\w-]{27,40}(?![\w-])/g,
  Telegram: /(?<![\w:])\d{8,10}:[\w-]{35}(?![\w-])/g,
  Notion: /\bntn_[A-Za-z0-9]{40,}|\bsecret_[A-Za-z0-9]{43}\b/g,
  Linear: /\blin_(?:api|oauth)_[A-Za-z0-9]{40,}/g,
  Atlassian: /\bATATT3[\w=-]{100,}/g,
  Figma: /\bfigd_[\w-]{40,}/g,
  Airtable: /\bpat[A-Za-z0-9]{14}\.[a-f0-9]{64}\b/g,
  Postman: /\bPMAK-[a-f0-9]{24}-[a-f0-9]{34}\b/g,
  Stripe: /\b(?:[sr]k_(?:live|test)|whsec)_[A-Za-z0-9]{16,}/g,
  Square: /\bsq0(?:atp|csp)-[\w-]{22,}/g,
  Shopify: /\bshp(?:at|ca|pa|ss)_[a-fA-F0-9]{32}\b/g,
  SendGrid: /\bSG\.[\w-]{22}\.[\w-]{43}(?![\w-])/g,
  Mailgun: /\bkey-[a-f0-9]{32}\b/g,
  Mailchimp: /\b[a-f0-9]{32}-us\d{1,2}\b/g,
  Twilio: /\bSK[a-f0-9]{32}\b/g,
  age: /\bAGE-SECRET-KEY-1[0-9A-Z]{58}\b/g,
  JWT: /\beyJ[\w-]{10,}\.eyJ[\w-]{10,}\.[\w-]{10,}/g,
};
// Documents are full of made-up keys.
export const isMadeUp = value => /(.)\1{5,}|x{4,}|\*{3}|\.{3}|example|your|placeholder|change.?me|dummy|sample|123456|abc123/i.test(value);

// --- A value nobody would read aloud

// Names of the trade that have digits inside.
const TERM = /^(sha\d*|md5|aes\d*|[ehrp]s(256|384|512)|ed25519|x25519|x509|p256|utf\d+|base(32|58|64)(url)?|oauth2?|http2|argon2(id|i|d)?|ipv[46]|pbkdf2|k8s|i18n|l10n|a11y|s3|ec2|r2|d1|web3|mp[34])$/;
// Letters that can be a word: a vowel somewhere and no long heap of consonants. Short ones are abbreviations, sk or sm.
const isWord = text => /^[a-z]{1,3}$/.test(text) || (/[aeiouy]/.test(text) && !/[^aeiouy]{6}/.test(text));
// blue, 500, v2, key1, 4o, 16px, turbo16, 20250929
const isPlain = part => {
  const [, letters, digits] = part.match(/^([a-z]*)(\d*)$/) ?? [];
  if (letters === undefined) return TERM.test(part) || /^\d{1,3}[a-z]{1,3}$/.test(part);
  if (digits.length > 4) return !letters && /^20\d{6}$/.test(digits);
  return !letters || (isWord(letters) && (!digits || TERM.test(part) || (letters.length > 3 ? digits.length < 4 || /^(19|20)\d\d$/.test(digits) : /^([a-z]\d{1,2}|(?=.{0,2}[aeiouy])[a-z]{3}\d)$/.test(part))));
};
// fadingCircleAnimation is three words when each of them is a word and enough of them are long.
const humps = part => {
  const words = part.split(/(?<=[a-z\d])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])/);
  return words.length > 1 && words.every(w => /^[A-Za-z]{2,}\d{0,2}$|^[Vv]?\d{1,4}$/.test(w) || TERM.test(w.toLowerCase())) && words.filter(w => w.length > 3).length * 3 >= words.length ? words : [part];
};
// A name, of a model or of a colour, falls into words and short numbers: gpt-3.5-turbo-0125, color.blue.500. A random value does not.
export function looksRandom(value) {
  if (!/\p{L}/u.test(value)) return false;
  const parts = value.split(/[^A-Za-z\d]+/).filter(Boolean).flatMap(p => (/[a-z]/.test(p) && /[A-Z]/.test(p) ? humps(p) : [p]));
  // One case in one part: Turbo and TURBO are words, tUrBo is not.
  return !parts.length || !parts.every(p => (/^[A-Z]?[a-z\d]*$/.test(p) || /^[A-Z\d]+$/.test(p)) && isPlain(p.toLowerCase()));
}

// A word of the trade alone: sha256, argon2id. It says how a password is kept, not what it is.
export const isTerm = value => TERM.test(value.toLowerCase());

// [start, end, kind] of the keys whose form is known.
export function tokensIn(line) {
  const found = [];
  for (const [kind, pattern] of Object.entries(TOKENS))
    for (const m of line.matchAll(pattern)) if (/[\dA-Z]/.test(m[0].slice(5)) && !isMadeUp(m[0]) && looksRandom(m[0])) found.push([m.index, m.index + m[0].length, kind]);
  return found;
}
