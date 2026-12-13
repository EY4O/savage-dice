// The SWADE Action Deck: 52 cards plus two Jokers, dealt each round for initiative.
// Order: Joker > Ace > King > ... > 2. Ties by suit: Spades > Hearts > Diamonds > Clubs.
// Shuffle the whole deck after any round in which a Joker was dealt.

const RANKS = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
const SUITS = ['♣', '♦', '♥', '♠']; // low to high
const JOKERS = [52, 53];

export function cardInfo(id) {
  if (id >= 52) return { id, joker: true, value: 15, label: id === 52 ? '🃏 Red Joker' : '🃏 Black Joker', score: 1000 + id };
  const rank = id % 13;
  const suit = Math.floor(id / 13);
  return { id, joker: false, value: rank + 2, label: `${RANKS[rank]}${SUITS[suit]}`, score: (rank + 2) * 4 + suit };
}

function shuffle(cards, rng) {
  const a = [...cards];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function newDeckState(rng = Math.random) {
  return { deck: shuffle([...Array(54).keys()], rng), discard: [], round: 0, reshuffle: false, combatants: [], order: [] };
}

function draw(state, rng) {
  if (!state.deck.length) {
    state.deck = shuffle(state.discard, rng);
    state.discard = [];
  }
  if (!state.deck.length) throw new Error('The Action Deck is empty.');
  return state.deck.pop();
}

/** Initiative Edges/Hindrances from a character's edge and hindrance text. */
export function initiativeTraits(text = '') {
  const t = text.toLowerCase();
  return {
    improvedLevelHeaded: /improved level[- ]headed/.test(t),
    levelHeaded: /level[- ]headed/.test(t),
    quick: /\bquick\b(?!\s*draw)/.test(t),
    hesitant: /\bhesitant\b/.test(t),
  };
}

/** Draw a card for one combatant, applying Level Headed, Quick and Hesitant. */
function dealOne(state, traits, rng) {
  const extra = traits.improvedLevelHeaded ? 2 : traits.levelHeaded ? 1 : 0;
  const hesitant = traits.hesitant && !extra;
  const drawn = Array.from({ length: hesitant ? 2 : 1 + extra }, () => draw(state, rng)).map(cardInfo);
  drawn.sort((a, b) => b.score - a.score);
  let kept = hesitant && !drawn[0].joker ? drawn[drawn.length - 1] : drawn[0];
  const notes = [];
  if (extra) notes.push(`Level Headed: drew ${drawn.map((c) => c.label).join(', ')}`);
  if (hesitant) notes.push(`Hesitant: drew ${drawn.map((c) => c.label).join(', ')}`);
  for (const c of drawn) if (c !== kept) state.discard.push(c.id);
  while (traits.quick && !kept.joker && kept.value <= 5) {
    notes.push(`Quick: redrew ${kept.label}`);
    state.discard.push(kept.id);
    kept = cardInfo(draw(state, rng));
  }
  return { card: kept, notes };
}

/**
 * Start a new round: discard last round's cards (or reshuffle after a Joker), deal everyone,
 * and return the order from first to last.
 * combatants: [{key, name, traits?}]
 */
export function dealRound(state, rng = Math.random) {
  for (const o of state.order) state.discard.push(o.card.id);
  if (state.reshuffle) {
    state.deck = shuffle([...Array(54).keys()], rng);
    state.discard = [];
  }
  state.round += 1;
  state.order = state.combatants.map((c) => {
    const { card, notes } = dealOne(state, c.traits ?? {}, rng);
    return { key: c.key, name: c.name, card, notes };
  });
  state.order.sort((a, b) => b.card.score - a.card.score);
  state.reshuffle = state.order.some((o) => o.card.joker);
  return state.order;
}

export { JOKERS };
