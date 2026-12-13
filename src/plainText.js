// Plain-text mode for screen readers: the bot's messages lean on emoji, strike-through and arrows, which
// a screen reader reads out as "collision symbol", "right arrow" and so on. This rewrites a message into
// plain words: "d8 [~~3~~] · Wild d6 [**6+2💥**] = **8** → 🌟 Success with 1 raise" becomes
// "d8 rolled 3 (not counted), Wild d6 rolled 6+2 (aced), total 8: Success with 1 raise".

// Emoji that carry meaning get words; the rest are decoration and are dropped.
const WORDS = [
  ['💥', ' (aced)'],
  ['💀', ''],
  ['🃏', 'Joker'],
  ['😵', 'Shaken'],
  ['🩸', 'Wounds'],
  ['☠️', 'Incapacitated'],
  ['🪙', 'Bennies'],
  ['😮‍💨', 'Fatigue'],
  ['◀️', '(current turn)'],
  ['⭐', 'saved roll'],
];
const PICTOGRAPH = /[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\u{1F3FB}-\u{1F3FF}\u{FE0F}\u{200D}\u{20E3}]/gu;

export function plainText(s) {
  if (!s) return s;
  let out = String(s);
  out = out.replace(/~~([^~]+)~~/g, '$1 (not counted)');
  out = out.replace(/\*\*|__|\|\|/g, '');
  out = out.replace(/(^|\s)\*([^*\n]+)\*(?=\s|$|[.,!?])/g, '$1$2');
  out = out.replace(/^-# /gm, '');
  out = out.replace(/^> /gm, '');
  out = out.replace(/\[([^\]]*)\](?!\()/g, 'rolled $1'); // dice faces, not [links](url)
  for (const [emoji, word] of WORDS) {
    // "😵 Shaken" already says it: just drop the emoji. Otherwise say the word.
    const parts = out.split(emoji);
    out = parts.reduce((acc, next) => {
      const said = word.trim() && next.trimStart().toLowerCase().startsWith(word.trim().toLowerCase());
      return acc + (said ? '' : word.startsWith(' ') || !word ? word : `${word} `) + next;
    });
  }
  out = out.replace(PICTOGRAPH, '');
  out = out.replace(/\s*→\s*/g, ': ').replace(/\s*·\s*/g, ', ').replace(/\s*•\s*/g, '- ');
  out = out.replace(/ = (\d)/g, ', total $1');
  out = out.replace(/[ \t]{2,}/g, ' ').replace(/^[ \t]+|[ \t]+$/gm, '').replace(/^[:,] ?/gm, '');
  return out;
}

const cap = (s, n) => (s && s.length > n ? `${s.slice(0, n - 1)}…` : s);

function plainEmbed(e) {
  const j = typeof e.toJSON === 'function' ? e.toJSON() : { ...e };
  return {
    ...j,
    title: cap(plainText(j.title), 256),
    description: cap(plainText(j.description), 4096),
    fields: j.fields?.map((f) => ({ ...f, name: cap(plainText(f.name) || '-', 256), value: cap(plainText(f.value) || '-', 1024) })),
    footer: j.footer ? { ...j.footer, text: cap(plainText(j.footer.text), 2048) } : undefined,
  };
}

/** Rewrite a reply payload (a string or {content, embeds, ...}) into plain text. */
export function plainPayload(p) {
  if (typeof p === 'string') return cap(plainText(p), 2000);
  if (!p || typeof p !== 'object') return p;
  return {
    ...p,
    ...(p.content ? { content: cap(plainText(p.content), 2000) } : {}),
    ...(p.embeds ? { embeds: p.embeds.map(plainEmbed) } : {}),
  };
}

/** Is plain text on for this person (their own setting, or the whole server's)? */
export function wantsPlain(db, guildId, userId) {
  return Boolean(db.getPrefs(guildId, userId).plain_text || db.getSettings(guildId).plain_text);
}

/** Make every reply to this interaction plain text. */
export function makePlain(interaction) {
  for (const m of ['reply', 'editReply', 'followUp', 'update']) {
    const orig = interaction[m];
    if (typeof orig === 'function') interaction[m] = (p) => orig.call(interaction, plainPayload(p));
  }
}
