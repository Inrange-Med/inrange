/**
 * Indian address parts that must not break across lines ("Sector / 25", found in design review): the space
 * after Sector, Phase, Block, Plot, Pocket, Tower, Flat, House or No. becomes a no-break space.
 */
const PARTS = /\b(Sector|Sec\.?|Phase|Block|Plot|Pocket|Tower|Flat|House|Gali|No\.?|H\.? ?No\.?)\s+(?=\S)/gi;

export const keepTogether = (text: string) => text.replace(PARTS, (match, word: string) => `${word} `);
