// The editor and singer use the same test for singable English. Keep the
// original message for the end card while giving common symbols a voice.
const names = new Map(), es = new Map();
for (const [symbols, english, spanish] of [
  ['❤💙💜💛🧡💚🤍🖤🩷🩵💕💖😍🥰', 'love', 'amor'],
  ['🎵🎶', 'music', 'música'],
  ['💃🕺', 'dance', 'baile'],
  ['🎉🥳', 'party', 'fiesta'],
  ['🎂', 'birthday cake', 'pastel'],
  ['🍕', 'pizza', 'pizza'],
  ['🍌', 'banana', 'banana'],
  ['🍝', 'pasta', 'pasta'],
  ['🍔', 'burger', 'hamburguesa'],
  ['🍎', 'apple', 'manzana'],
  ['🐱😺😸😹😻🐈', 'cat', 'gato'],
  ['🐶🐕', 'dog', 'perro'],
  ['🐝', 'bee', 'abeja'],
  ['🦄', 'unicorn', 'unicornio'],
  ['💔', 'heartbreak', 'desamor'],
  ['😢😭', 'cry', 'llorar'],
  ['😂🤣', 'ha ha', 'ja ja'],
  ['😃😀😊🙂😁', 'smile', 'sonrisa'],
  ['🔥', 'fire', 'fuego'],
  ['🎤', 'sing', 'cantar'],
  ['👀', 'eyes', 'ojos'],
  ['😎', 'cool', 'genial'],
  ['🍞', 'bread', 'pan'],
  ['👻', 'ghost', 'fantasma'],
  ['💀', 'skull', 'calavera'],
  ['👋', 'hey', 'hola'],
  ['🚀', 'rocket', 'cohete'],
  ['🌍🌎🌏', 'world', 'mundo'],
  ['⭐🌟', 'star', 'estrella'],
  ['✨', 'sparkle', 'brillo'],
  ['⚡', 'lightning', 'rayo'],
  ['🌈', 'rainbow', 'arcoíris'],
  ['☀🌞', 'sun', 'sol'],
  ['🌙', 'moon', 'luna'],
  ['👍', 'yes', 'sí'],
  ['👎', 'no', 'no'],
  ['👏', 'clap', 'aplausos'],
  ['😘💋', 'kiss', 'beso'],
  ['🙏', 'please', 'por favor'],
  ['😱', 'oh no', 'ay no'],
  ['😡🤬', 'angry', 'enojo'],
  ['🎮🕹', 'game', 'juego'],
  ['📱☎📞', 'phone', 'teléfono'],
  ['👁', 'eye', 'ojo'],
  ['💬', 'message', 'mensaje'],
  ['☕', 'coffee', 'café'],
  ['💸💰💵🤑', 'money', 'dinero'],
  ['💿📀', 'record', 'disco'],
  ['❄☃⛄', 'snow', 'nieve'],
  ['🎄🎅', 'Christmas', 'Navidad'],
  ['🚙🚗🏎🚕', 'car', 'carro'],
  ['🎁', 'gift', 'regalo'],
  ['🌭', 'hot dog', 'perrito'],
  ['🌮', 'taco', 'taco'],
]) {
  for (const symbol of symbols) {
    names.set(symbol, english);
    es.set(symbol, spanish);
  }
}

export function spokenInput(text, language = 'en') {
  if (language === 'es') {
    return text.normalize('NFC').replace(/<3/g,' amor ').replace(/&/g, ' y ').replace(/\+/g,' más ')
      .replace(/%/g,' por ciento ').replace(/\$/g,' dólar ')
      .replace(/\p{Extended_Pictographic}/gu,c=>es.has(c)?' '+es.get(c)+' ':' ');
  }
  return text.normalize('NFKD').replace(/\p{M}/gu,'').replace(/[‘’]/g, "'")
    .replace(/<3/g,' love ').replace(/&/g, ' and ').replace(/\+/g,' plus ')
    .replace(/%/g, ' percent ').replace(/\$/g, ' dollar ')
    .replace(/\p{Extended_Pictographic}/gu, c => names.has(c)?' '+names.get(c)+' ':' ');
}
export const canSing = text => /[a-z0-9]/i.test(spokenInput(text));

// A word in capitals gets a stronger attack and a matching lyric card.
// Callers check for lowercase elsewhere to leave all-caps messages alone.
export const hasLowercase = text => /\p{Ll}/u.test(text);
export const singledOut = word => /\p{Lu}.*\p{Lu}/u.test(word) && !hasLowercase(word);
