/**
 * The ideas of the Generate window beyond the 33 Christmas ones (owner answer interface-ideas): winter, birthday, spring,
 * summer, autumn and general ideas, each with a theme and, where it suits, the card styles it leans to. The catalogue is data
 * only and works offline; which dozen is shown is decided by `ideas.ts` from the card style and the date.
 */
import type { QuickPick } from './prompts';

/** A season of the year the list follows, or a theme that is always welcome. */
export type IdeaTheme = 'christmas' | 'winter' | 'spring' | 'summer' | 'autumn' | 'birthday' | 'general';

type More = Omit<QuickPick, 'themes' | 'styles'> & { themes: IdeaTheme[]; styles?: string[] };

/** Ideas that are not Christmas ones (45). Style ids are the card styles of model/styles.ts. */
export const MORE_IDEAS: More[] = [
  // ---- winter (7): January and February, and anything snowy
  { id: 'ice-skates', label: 'Ice skates', emoji: '⛸️', subject: 'a pair of white figure ice skates with a fluffy pompom', themes: ['winter'] },
  { id: 'snowy-owl', label: 'Snowy owl', emoji: '🦉', subject: 'a snowy owl perched on a bare branch, full body', themes: ['winter'], styles: ['silhouette'] },
  { id: 'log-cabin', label: 'Log cabin', emoji: '🏡', subject: 'a cosy log cabin with a snowy roof and smoke from the chimney', themes: ['winter'], styles: ['rustic', 'diorama'] },
  { id: 'striped-scarf', label: 'Woolly scarf', emoji: '🧣', subject: 'a long striped knitted woolly scarf', themes: ['winter'], styles: ['kindergarten'] },
  { id: 'snow-globe', label: 'Snow globe', emoji: '🔮', subject: 'a glass snow globe with a tiny cottage inside and falling snow', themes: ['winter'], styles: ['victorian'] },
  { id: 'wooden-sled', label: 'Wooden sled', emoji: '🛷', subject: 'a little wooden sled with a red rope', themes: ['winter'], styles: ['scrapbook'] },
  { id: 'stag', label: 'Stag', emoji: '🦌', subject: 'a majestic stag with big antlers standing in the snow, full body', themes: ['winter'], styles: ['silhouette', 'rustic'] },
  // ---- birthday (8): not tied to a date
  { id: 'birthday-cake', label: 'Birthday cake', emoji: '🎂', subject: 'a birthday cake with pink icing and lit candles', themes: ['birthday'], styles: ['kindergarten', 'cartoon'] },
  { id: 'balloons', label: 'Balloons', emoji: '🎈', subject: 'a bunch of colourful party balloons tied with curly ribbons', themes: ['birthday'], styles: ['kindergarten', 'tissue'] },
  { id: 'party-hat', label: 'Party hat', emoji: '🥳', subject: 'a striped cone party hat with a pompom on top', themes: ['birthday'], styles: ['zine'] },
  { id: 'cupcake', label: 'Cupcake', emoji: '🧁', subject: 'a cupcake with swirly frosting, sprinkles and a cherry', themes: ['birthday'], styles: ['cartoon'] },
  { id: 'party-popper', label: 'Party popper', emoji: '🎉', subject: 'a party popper with colourful streamers and confetti', themes: ['birthday'], styles: ['zine'] },
  { id: 'birthday-gift', label: 'Birthday present', emoji: '🎁', subject: 'a gift box in polka dot paper with a curly ribbon bow', themes: ['birthday'], styles: ['scrapbook'] },
  { id: 'ice-cream-cone', label: 'Ice cream', emoji: '🍦', subject: 'an ice cream cone with three scoops and a cherry on top', themes: ['birthday', 'summer'], styles: ['cartoon'] },
  { id: 'pinata', label: 'Piñata', emoji: '🪅', subject: 'a bright donkey piñata with fringed paper', themes: ['birthday'], styles: ['matisse'] },
  // ---- spring (8): March to May
  { id: 'tulips', label: 'Tulips', emoji: '🌷', subject: 'a bunch of red and yellow tulips with green leaves', themes: ['spring'], styles: ['matisse', 'tissue'] },
  { id: 'daffodil', label: 'Daffodil', emoji: '🌼', subject: 'a yellow daffodil with a trumpet and long green leaves', themes: ['spring'], styles: ['victorian'] },
  { id: 'chick', label: 'Chick', emoji: '🐥', subject: 'a fluffy yellow chick hatching from an egg shell', themes: ['spring'], styles: ['kindergarten'] },
  { id: 'bunny', label: 'Bunny', emoji: '🐰', subject: 'a sweet bunny with long ears sitting in the grass, full body', themes: ['spring'], styles: ['kindergarten', 'scrapbook'] },
  { id: 'butterfly', label: 'Butterfly', emoji: '🦋', subject: 'a colourful butterfly with spread wings', themes: ['spring', 'summer'], styles: ['victorian', 'tissue', 'matisse'] },
  { id: 'painted-egg', label: 'Painted egg', emoji: '🥚', subject: 'a decorated easter egg with painted flowers and stripes', themes: ['spring'], styles: ['scrapbook'] },
  { id: 'rain-boots', label: 'Rain boots', emoji: '🥾', subject: 'a pair of yellow rain boots with an umbrella', themes: ['spring'], styles: ['cartoon'] },
  { id: 'bird-nest', label: 'Bird nest', emoji: '🪺', subject: 'a bird nest with three speckled blue eggs on a blossom branch', themes: ['spring'], styles: ['rustic'] },
  // ---- summer (8): June to August
  { id: 'sun', label: 'Sun', emoji: '☀️', subject: 'a bright smiling sun with long rays', themes: ['summer'], styles: ['kindergarten', 'matisse'] },
  { id: 'ice-lolly', label: 'Ice lolly', emoji: '🍭', subject: 'a rainbow ice lolly on a wooden stick with a bite taken out', themes: ['summer'], styles: ['cartoon', 'zine'] },
  { id: 'beach-ball', label: 'Beach ball', emoji: '🏐', subject: 'a striped beach ball in bright colours', themes: ['summer'], styles: ['kindergarten'] },
  { id: 'sandcastle', label: 'Sandcastle', emoji: '🏰', subject: 'a sandcastle with little flags and a seashell on top', themes: ['summer'], styles: ['diorama'] },
  { id: 'seashell', label: 'Seashell', emoji: '🐚', subject: 'a pink spiral seashell with a starfish beside it', themes: ['summer'], styles: ['matisse', 'scrapbook'] },
  { id: 'sailboat', label: 'Sailboat', emoji: '⛵', subject: 'a small sailboat with a red and white sail on little waves', themes: ['summer'], styles: ['silhouette', 'diorama'] },
  { id: 'sunflower', label: 'Sunflower', emoji: '🌻', subject: 'a big sunflower with a brown centre and yellow petals', themes: ['summer'], styles: ['tissue', 'victorian'] },
  { id: 'watermelon', label: 'Watermelon', emoji: '🍉', subject: 'a slice of watermelon with black seeds', themes: ['summer'], styles: ['cartoon', 'matisse'] },
  // ---- autumn (8): September to November
  { id: 'autumn-leaves', label: 'Autumn leaves', emoji: '🍂', subject: 'a few autumn leaves in red, orange and gold', themes: ['autumn'], styles: ['rustic', 'matisse'] },
  { id: 'pumpkin', label: 'Pumpkin', emoji: '🎃', subject: 'a round orange pumpkin with a curly green stem', themes: ['autumn'], styles: ['rustic', 'kindergarten'] },
  { id: 'acorns', label: 'Acorns', emoji: '🌰', subject: 'two acorns with their caps and an oak leaf', themes: ['autumn'], styles: ['rustic'] },
  { id: 'toadstool', label: 'Toadstool', emoji: '🍄', subject: 'a red toadstool with white spots in the moss', themes: ['autumn'], styles: ['kindergarten', 'scrapbook'] },
  { id: 'hedgehog', label: 'Hedgehog', emoji: '🦔', subject: 'a little hedgehog carrying an apple, full body', themes: ['autumn'], styles: ['rustic', 'kindergarten'] },
  { id: 'red-apple', label: 'Red apple', emoji: '🍎', subject: 'a shiny red apple with a green leaf', themes: ['autumn'], styles: ['cartoon'] },
  { id: 'scarecrow', label: 'Scarecrow', emoji: '🧑‍🌾', subject: 'a friendly scarecrow in a patched coat and straw hat, full body', themes: ['autumn'], styles: ['rustic', 'diorama'] },
  { id: 'lantern', label: 'Lantern', emoji: '🏮', subject: 'a glowing paper lantern with a warm light inside', themes: ['autumn', 'winter'], styles: ['silhouette'] },
  // ---- general (10): any time of year
  { id: 'heart', label: 'Heart', emoji: '❤️', subject: 'a big red heart with a decorative edge', themes: ['general'], styles: ['victorian', 'scrapbook'] },
  { id: 'rainbow', label: 'Rainbow', emoji: '🌈', subject: 'a rainbow arching over two fluffy clouds', themes: ['general'], styles: ['kindergarten', 'tissue'] },
  { id: 'rose-bouquet', label: 'Bouquet', emoji: '💐', subject: 'a bouquet of pink roses tied with a ribbon', themes: ['general'], styles: ['victorian', 'tissue'] },
  { id: 'songbird', label: 'Songbird', emoji: '🐤', subject: 'a small songbird singing on a branch', themes: ['general'], styles: ['victorian', 'matisse', 'silhouette'] },
  { id: 'cat', label: 'Cat', emoji: '🐱', subject: 'a curious cat sitting with its tail curled around, full body', themes: ['general'], styles: ['zine', 'silhouette', 'cartoon'] },
  { id: 'dog', label: 'Dog', emoji: '🐶', subject: 'a happy dog with floppy ears, full body', themes: ['general'], styles: ['cartoon', 'kindergarten'] },
  { id: 'little-house', label: 'Little house', emoji: '🏠', subject: 'a little house with a red roof, a door and two windows', themes: ['general'], styles: ['kindergarten', 'diorama'] },
  { id: 'teacup', label: 'Teacup', emoji: '🍵', subject: 'a china teacup and saucer with a painted rose pattern', themes: ['general'], styles: ['victorian', 'scrapbook'] },
  { id: 'old-key', label: 'Old key', emoji: '🗝️', subject: 'an old ornate brass key with a curly handle', themes: ['general'], styles: ['scrapbook', 'victorian'] },
  { id: 'hot-air-balloon', label: 'Hot air balloon', emoji: '🎈', subject: 'a striped hot air balloon with a wicker basket', themes: ['general'], styles: ['diorama', 'zine'] },
];
