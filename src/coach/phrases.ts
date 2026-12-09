/**
 * The coach's voice. These are only the "colour": every factual sentence
 * (what was captured, what was missed, the numbers) comes from compose.ts and the engine.
 * Tone rules: witty and warm, never insulting or discouraging.
 */
export interface Side {
  subj: string;
  Subj: string;
  poss: string;
  third: boolean;
}

export const YOU: Side = { subj: 'you', Subj: 'You', poss: 'your', third: false };
export const OPPONENT: Side = { subj: 'your opponent', Subj: 'Your opponent', poss: 'their', third: true };
export const colorSide = (name: 'White' | 'Black'): Side => ({ subj: name, Subj: name, poss: `${name}'s`, third: true });

type Pool = readonly string[];

export const OPENERS: Record<string, Pool> = {
  // ----- your own moves -----
  'brilliant:you': [
    'EXCUSE ME?! That was actually brilliant! 🔥',
    'Hold on... you gave up material ON PURPOSE and it works?! 🔥',
    'Wow. Okay. That is the kind of move that ends up in highlight reels. ✨',
    'Now THAT is a chess move! Take a bow. 🎩',
  ],
  'best-notable:you': [
    'Look at you! Playing like a pro!',
    'Yes! Exactly what the engine wanted. 🎯',
    'Chef\'s kiss. 👌',
    'Nailed it! Stockfish just nodded approvingly.',
    'That is the top engine move. Nicely done!',
  ],
  'best-defence:neutral': ['A strong defensive move, and the engine\'s top choice. 🛡️'],
  'best-defence:you': [
    'Nice defending! That was not an easy position to hold.',
    'Tough spot, and you found the best reply. Respect! 🛡️',
    'Under pressure and still accurate. I like it!',
  ],
  'good:you': [
    'Interesting choice... and Stockfish is fine with it 😂',
    'Solid. Nothing to see here, move along!',
    'Sensible stuff. The engine gives it a thumbs up.',
    'Quietly good. I approve!',
    'No drama, no problem.',
  ],
  'inaccuracy:you': [
    'A tiny slip, nothing to panic about.',
    'Close, but not quite the sharpest.',
    'Playable! Though the engine had a juicier idea.',
    'Almost. There was a slightly better option.',
  ],
  'mistake:you': [
    'Okay, we need to talk about this move 😂',
    'Okay, we need to talk about that move.',
    'Hmm, that one let some air out of the position. 😬',
    'Not your finest moment, but totally fixable.',
    'That move cost you something. Let\'s look at why.',
  ],
  'blunder:you': [
    'Oh no... that was an expensive mistake! 😅',
    'Ouch. That one is going to sting a little.',
    'Yikes, hold on. That changes everything.',
    'Okay, deep breath. That was a big one.',
  ],
  'queen-hanging:you': [
    'Oh no, your queen is hanging! 👀',
    'WAIT! That leaves your queen in danger! 👀',
  ],
  'missed-mate:you': [
    'Wait, wait, wait... there was a checkmate on the board! 👀',
    'Plot twist: you could have ended the game right there! 😱',
    'The mate was RIGHT there. It happens to everyone!',
  ],
  // ----- the opponent's moves (from your side of the board) -----
  'brilliant:opponent': ['Whoa, your opponent found something special there. Respect (and a little fear). 😅'],
  'best-notable:opponent': ['Your opponent found a strong one there.', 'Good move by your opponent. We\'ll need to be careful.'],
  'mistake:opponent': [
    'Your opponent just gifted you an opportunity! 🎁',
    'Oh! They slipped. Pounce time!',
    'That was not their best. Let\'s see if you can take advantage!',
  ],
  'blunder:opponent': [
    'Your opponent just blundered! 🎁',
    'Big mistake from your opponent! Stay sharp and punish it!',
    'Oh my, that is a gift. Do you see what to do? 👀',
  ],
  'inaccuracy:opponent': ['A small slip from your opponent. Not huge, but worth knowing.'],
  'good:opponent': ['Fair enough from your opponent.', 'Solid reply from your opponent.'],
  // the USER's queen is attacked
  'queen-danger:yours': [
    'WAIT! Your queen is in danger! 👀',
    'Heads up, your queen is under attack! 👀',
    'Careful! Something is attacking your queen! 👀',
  ],
  // the user attacks the OPPONENT's queen
  'queen-danger:theirs': [
    'Ooh, you are attacking their queen! 👑 Let\'s see if they notice.',
    'Your move hits their queen. That should get their attention! 👀',
  ],
  // ----- no user selected (both sides described by colour) -----
  'brilliant:neutral': ['Now THAT is a brilliant move! 🔥', 'Wow, a stunner! ✨'],
  'best-notable:neutral': ['A strong move, and the top choice of the engine. 🎯', 'Exactly what Stockfish wanted.'],
  'good:neutral': ['A solid move.', 'Quietly good.', 'The engine is happy with that.'],
  'inaccuracy:neutral': ['A small slip.', 'Not the sharpest, but nothing dramatic.'],
  'mistake:neutral': ['That was a mistake.', 'Hmm, that one let the position slip.'],
  'blunder:neutral': ['Ouch, a big blunder!', 'Yikes, that was an expensive one!'],
  'queen-hanging:neutral': ['The queen is hanging! 👀'],
  'missed-mate:neutral': ['A checkmate was available and got missed! 👀'],
  'queen-danger:neutral': ['A queen is under attack! 👀'],
};

export const CHECKMATE: Record<'you' | 'opponent' | 'neutral', Pool> = {
  you: ['Checkmate! And that is a wrap! 🏁', 'CHECKMATE! Beautifully finished! 🏆', 'And that is mate. Take a bow! 🎩'],
  opponent: [
    'That is checkmate. A tough finish, but there is plenty to learn here.',
    'Checkmate. It happens to everyone, and it makes great practice material!',
  ],
  neutral: ['Checkmate! The game is over. 🏁', 'And that is mate. 🏁'],
};

export const STALEMATE: Pool = ['Stalemate! The game ends in a draw.', 'Stalemate, so it is a draw. 🤝'];
export const STALEMATE_THROWN: Pool = [
  'Stalemate! The game is drawn, even though the position was winning. A heartbreaker. 💔',
  'Oh no... stalemate! The win slipped away right at the end.',
];

export const INTROS: Pool = [
  'Hi! I\'m your chess coach. Step through the game and I\'ll chime in when something interesting happens. ♟️',
  'Hello there! Let\'s look at this game together. I\'ll speak up for the big moments, and stay quiet for the boring ones. ♟️',
  'Ready when you are! Move through the game and I\'ll tell you what Stockfish really thinks. ♟️',
];

export const HINT_NO_ENGINE: Pool = [
  'Start the engine below and I\'ll have real opinions about these moves. Until then I\'m just guessing, and I don\'t guess. 😉',
];

export function verb(side: Side, base: string, third: string): string {
  return side.third ? third : base;
}
