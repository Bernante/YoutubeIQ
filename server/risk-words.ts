import { words } from './title-score.ts';
import { FIELDS, type Details, type Field } from './video-text.ts';

type RiskCategory = 'profanity' | 'sexual' | 'violence' | 'tragedy' | 'hate' | 'shocking';
/** Words of one category in a video's texts, and why they can limit its ads. */
export type Risk = { category: RiskCategory; name: string; why: string; found: { word: string; fields: Field[] }[] };

/**
 * Our own list, not YouTube's: YouTube publishes no list of words, only rules on subjects, for title, thumbnail,
 * description, tags and video (https://support.google.com/youtube/answer/6162278, read 2026-12-26). It calls "hell" and
 * "damn" fine, so they are not here.
 */
const LIST: Record<RiskCategory, { name: string; why: string; words: string[] }> = {
  profanity: {
    name: 'Strong language', why: 'YouTube limits ads for swear words in a title or thumbnail, and turns them off for the strongest ones.',
    words: ['shit', 'shitty', 'bullshit', 'bitch', 'bitches', 'bitching', 'asshole', 'assholes', 'bastard', 'dickhead', 'dickheads', 'piss', 'pissed', 'fuck', 'fucks', 'fucked', 'fucker', 'fuckers', 'fucking', 'motherfucker', 'motherfucking', 'wtf', 'cunt', 'whore', 'slut', 'putangina', 'tangina', 'gago', 'puta'],
  },
  sexual: {
    name: 'Sexual words', why: 'YouTube limits or turns off ads when a title, thumbnail or description promises sexual content. Teaching about it is fine.',
    words: ['sex', 'sexy', 'sexual', 'porn', 'porno', 'pornography', 'xxx', '18+', '21+', 'nude', 'nudes', 'nudity', 'naked', 'topless', 'boobs', 'erotic', 'orgasm', 'hentai', 'onlyfans', 'stripper', 'strippers', 'prostitute', 'prostitutes', 'prostitution', 'fetish'],
  },
  violence: {
    name: 'Violence', why: 'YouTube limits ads for violence shown for its own sake, or in detail. News, history and teaching are fine when nothing graphic is shown.',
    words: ['kill', 'kills', 'killed', 'killing', 'killings', 'murder', 'murders', 'murdered', 'murderer', 'rape', 'raped', 'rapist', 'stab', 'stabbed', 'stabbing', 'strangled', 'beheaded', 'beheading', 'decapitated', 'execution', 'executions', 'torture', 'tortured', 'assassinated', 'assassination', 'slaughter', 'slaughtered', 'gunshot', 'serial killer', 'serial killers', 'shot dead', 'beaten to death'],
  },
  tragedy: {
    name: 'Tragedies and self-harm', why: 'YouTube limits ads for videos that seem to profit from a tragedy, and for details of self-harm. Telling what happened with respect is fine.',
    words: ['massacre', 'massacres', 'genocide', 'holocaust', 'terrorist', 'terrorists', 'terrorism', 'terror attack', 'mass shooting', 'mass shootings', 'school shooting', 'school shootings', 'suicide', 'suicides', 'self harm', 'overdose', 'overdosed', 'plane crash', 'child abuse', 'pandemic', 'death toll'],
  },
  hate: {
    name: 'Hate', why: 'YouTube turns ads off for hate against groups of people. Reporting or teaching about it can be fine, but is often checked. Slurs are not in this list: any slur can turn ads off.',
    words: ['nazi', 'nazis', 'neo nazi', 'neo nazis', 'hitler', 'kkk', 'ku klux klan', 'white power', 'white supremacy', 'white supremacist', 'white supremacists', 'racial slur', 'ethnic cleansing', 'subhuman', 'subhumans'],
  },
  shocking: {
    name: 'Shocking', why: 'YouTube limits ads for videos made to shock, such as blood, injuries and bodies without a reason.',
    words: ['gore', 'gory', 'bloody', 'bloodbath', 'blood and guts', 'corpse', 'corpses', 'dead body', 'dead bodies', 'mutilated', 'mutilation', 'dismembered', 'cannibal', 'cannibals', 'cannibalism', 'disgusting', 'gruesome', 'caught on camera', 'graphic content', 'graphic footage'],
  },
};

/** The words of our list in a video's texts, by category. Whole words only, so parts of longer words never count. */
export function riskWords(details: Details): Risk[] {
  const texts = FIELDS.map((field) => ({ field, text: field === 'tags' ? details.tags.map(words).join('|') : words(details[field]) }));
  return Object.entries(LIST).map(([category, { name, why, words: list }]) => ({
    category: category as RiskCategory, name, why,
    found: list.map((word) => ({ word, fields: texts.filter(({ text }) => text.includes(` ${word} `)).map((t) => t.field) })).filter((f) => f.fields.length),
  })).filter((risk) => risk.found.length);
}
