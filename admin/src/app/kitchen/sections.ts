import { PantryPlace } from './kitchen.model';

/**
 * Store sections for the grocery list, in a walk-the-store order. The design groups the
 * list by section ("Produce", "Pantry", "Dairy and breakfast", "Frozen"). Names carry no
 * section in the database yet, so it is guessed from the words in the name and where the
 * pantry keeps it.
 */
export const SECTIONS = [
  'Produce',
  'Meat and fish',
  'Dairy and breakfast',
  'Bakery',
  'Pantry',
  'Frozen',
  'Household',
  'Other',
] as const;

export type Section = (typeof SECTIONS)[number];

const WORDS: [Section, RegExp][] = [
  ['Frozen', /\b(frozen|ice cream)\b/],
  [
    'Household',
    /\b(paper towels?|toilet paper|tissues?|soap|detergent|dish|sponges?|foil|plastic wrap|trash bags?|napkins?|batter(y|ies))\b/,
  ],
  [
    'Produce',
    /\b(lemons?|limes?|oranges?|apples?|bananas?|berries|strawberries|blueberries|grapes|avocados?|tomato(es)?|potato(es)?|onions?|shallots?|garlic|ginger|scallions?|green onions?|leeks?|carrots?|celery|cucumbers?|bell peppers?|jalapeños?|jalapenos?|zucchini|squash|eggplant|broccoli|cauliflower|cabbage|kale|spinach|lettuce|arugula|greens|herbs?|parsley|cilantro|basil|mint|dill|thyme|rosemary|chives|mushrooms?|chanterelles|sweet corn|corn on the cob|peas|bean sprouts?|asparagus|fruit|salad)\b/,
  ],
  [
    'Meat and fish',
    /\b(chicken|beef|pork|lamb|turkey|bacon|sausages?|ham|steak|ground (beef|pork|turkey|chicken|lamb)|salmon|tuna|cod|fish|shrimp|prawns?|crawfish|crab|clams?|mussels|scallops|tofu)\b/,
  ],
  [
    'Dairy and breakfast',
    /\b(milk|cream|butter|cheese|cheddar|parmesan|mozzarella|feta|yogurt|yoghurt|eggs?|sour cream|cereal|oats|oatmeal|granola|bagels?|juice)\b/,
  ],
  ['Bakery', /\b(bread|buns?|rolls?|tortillas?|pita|naan|baguette|croissants?|muffins?)\b/],
];

const PLACE_SECTION: Record<PantryPlace, Section> = {
  pantry: 'Pantry',
  fridge: 'Dairy and breakfast',
  freezer: 'Frozen',
};

/** The section a grocery line goes under. */
export function sectionFor(name: string, place?: PantryPlace): Section {
  if (place === 'freezer') return 'Frozen';
  const text = name.toLowerCase();
  for (const [section, words] of WORDS) if (words.test(text)) return section;
  return place ? PLACE_SECTION[place] : 'Other';
}

/** Where a new pantry item most likely lives, from its name. */
export function placeFor(name: string): PantryPlace {
  const section = sectionFor(name);
  if (section === 'Frozen') return 'freezer';
  if (section === 'Meat and fish' || section === 'Dairy and breakfast') return 'fridge';
  if (
    section === 'Produce' &&
    !/\b(onions?|garlic|potato(es)?|shallots?)\b/.test(name.toLowerCase())
  )
    return 'fridge';
  return 'pantry';
}
