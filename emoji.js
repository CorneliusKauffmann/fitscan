'use strict';
/* FitScan – a fitting emoji for every food: first by name (most specific rules first), then by category.
   Names are matched after norm() (lower case, no umlauts/accents, ß → ss). */
const FOOD_EMOJI = [
  // drinks first, so "Apfelsaft" is juice and not an apple
  [/saft|smoothie|juice|schorle|nektar/, '🧃'], [/milchshake|shake|frappuccino|frappe/, '🥤'], [/kaffee|cappuccino|latte|espresso|coffee|macchiato|flat white|americano|mocca|mokka/, '☕'],
  [/\btee\b|\btea\b|chai|matcha/, '🍵'], [/\bbier|\bbeer\b|radler|weizenbier|weissbier|\bpils\b|hefeweizen/, '🍺'], [/\bwein\b|rotwein|weisswein|\bwine\b|\bsekt\b|prosecco|champagner|aperol|spritz/, '🍷'], [/cocktail|\bgin\b|vodka|wodka|\brum\b|whisk/, '🍸'],
  [/cola|limo|fanta|sprite|soda|eistee|energy|red bull|mezzo/, '🥤'], [/wasser\b|water/, '💧'], [/kakao|hot chocolate|heisse schokolade/, '☕'],
  // dishes and fast food
  [/pizza/, '🍕'], [/burger|whopper|big mac|mcchicken|mccrispy|royal|mcveggie|cheeseburger|mcrib|big tasty/, '🍔'], [/pommes|fries|wedges|kroketten/, '🍟'], [/hot ?dog|bratwurst|currywurst|wiener|bockwurst|weisswurst/, '🌭'],
  [/taco|nachos/, '🌮'], [/doner|kebab|durum|gyros|wrap|burrito|quesadilla|fajita|falafel/, '🌯'], [/sushi|maki|nigiri|sashimi|onigiri/, '🍣'], [/ramen|pho\b|udon|mie\b|glasnudel|noodle|wok|pad thai/, '🍜'],
  [/nudel|pasta|spaghetti|penne|lasagne|tagliatelle|maultasche|ravioli|tortellini|gnocchi|spatzle|spaetzle|carbonara|bolognese|fusilli|farfalle|makkaroni|rigatoni/, '🍝'],
  [/curry(?!wurst)|dal\b|tikka|masala/, '🍛'], [/suppe|soup|eintopf|chili|gulasch|brühe|bruhe|ramen/, '🍲'], [/salat\b|salad|bowl|caesar/, '🥗'], [/paella|risotto|bibimbap|gebratener reis|fried rice/, '🥘'],
  [/croissant|plunder|franzbrotchen|schnecke/, '🥐'], [/brezel|breze|laugen/, '🥨'], [/bagel/, '🥯'], [/pfannkuchen|pancake|crepe|waffel|waffle|kaiserschmarrn|palatschinken/, '🥞'],
  [/donut|berliner|krapfen/, '🍩'], [/muffin|cupcake/, '🧁'], [/kuchen|torte|cake|brownie|cheesecake|strudel|tiramisu|tarte|baklava/, '🍰'], [/pudding|creme brulee|panna cotta|flan/, '🍮'],
  [/\beis\b|eiscreme|ice cream|gelato|mcflurry|sundae|magnum|softeis|frozen yogurt|sorbet/, '🍦'], [/keks|cookie|biscuit|platzchen|spekulatius|lebkuchen/, '🍪'],
  [/schoko|chocolate|nutella|praline|kitkat|snickers|mars\b|twix|bounty|kinder|milka|ritter sport|toblerone/, '🍫'], [/riegel|bar\b/, '🍫'],
  [/gummi|bonbon|candy|lakritz|haribo|marshmallow|fruchtgummi/, '🍬'], [/popcorn/, '🍿'], [/chips|crisps|flips|tortilla chips|pringles/, '🥔'], [/salzstange|cracker|knabber/, '🥨'],
  [/sandwich|baguette|panini|\bsub\b|ficelle|toast(?!brot)|brotchen|wecken|schrippe|club/, '🥪'],
  // protein
  [/erdnussbutter|peanut butter|mandelmus|nussmus/, '🥜'],
  [/garnele|shrimp|scampi|krabben|gambas|prawn/, '🍤'], [/lachs|salmon|thunfisch|tuna|fisch|fish|forelle|hering|makrele|kabeljau|seelachs|backfisch|matjes|sardine|dorade|zander|pangasius|scholle|tilapia/, '🐟'],
  [/hahnchen|huhn|chicken|pute|truthahn|nugget|wings|geflugel|turkey|hendl|crispy strips/, '🍗'], [/speck|bacon|schinken|salami|mortadella|chorizo|aufschnitt|leberwurst|wurst|leberkase|lyoner|cabanossi|teewurst|mettwurst/, '🥓'],
  [/steak|rind|beef|schwein|braten|schnitzel|kotelett|hack|frikadelle|bulette|lamm|kalb|filet|roastbeef|cevapcici|fleischkase|haxe|ribs|spare/, '🥩'],
  [/\bei\b|eier|egg|omelett|ruhrei|spiegelei|eiklar/, '🥚'], [/tofu|tempeh|seitan|edamame/, '🫘'], [/linsen|kichererbs|bohnen|hummus|lentil|chickpea|beans/, '🫘'],
  [/kase|cheese|gouda|emmentaler|mozzarella|feta|parmesan|camembert|brie|halloumi|cheddar|mascarpone|ricotta|harzer|bergkase|tilsiter/, '🧀'],
  [/joghurt|jogurt|yogurt|skyr|quark|kefir|buttermilch|sahne|schmand|creme fraiche|milch|milk|ayran|lassi/, '🥛'], [/butter|margarine|ghee/, '🧈'], [/\bol\b|olivenol|rapsol|sonnenblumenol|kokosol|leinol|oil/, '🫒'],
  [/protein ?pulver|whey|casein|kreatin|eiweisspulver/, '💪'], [/vitamin|magnesium|omega|kapsel|tablette|supplement/, '💊'],
  // carbs
  [/reis|rice|couscous|bulgur|quinoa/, '🍚'], [/kartoffel|potato|pueree|puree|knodel|kloss|rosti|gratin|bratkartoffel|kroquette/, '🥔'], [/suesskartoffel|susskartoffel|sweet potato/, '🍠'],
  [/haferflocken|musli|muesli|porridge|granola|cornflakes|oats|cereal|flocken|overnight/, '🥣'], [/brot|bread|vollkorn|knacke|pumpernickel|ciabatta|fladenbrot|tortilla|pita|naan|zwieback|baguette/, '🍞'],
  // fruit
  [/erdbeer|strawberr/, '🍓'], [/heidelbeer|blaubeer|blueberr|himbeer|johannisbeer|brombeer|beeren|berr|cranberr|acai/, '🫐'], [/kirsch|cherr/, '🍒'], [/traube|grape|rosine/, '🍇'],
  [/orange|mandarin|clementin|grapefruit/, '🍊'], [/zitron|limette|lemon|lime\b/, '🍋'], [/birne|pear/, '🍐'], [/pfirsich|nektarin|peach|aprikos|apricot|mirabell|pflaume|zwetsch|plum/, '🍑'],
  [/ananas|pineapple/, '🍍'], [/mango|papaya/, '🥭'], [/melone|melon/, '🍉'], [/kiwi/, '🥝'], [/avocado|guacamole/, '🥑'], [/kokos|coconut/, '🥥'], [/banane|banana/, '🍌'], [/apfel|apple/, '🍎'],
  [/dattel|feige|date\b|fig\b/, '🍇'],
  // vegetables
  [/tomate|tomato/, '🍅'], [/brokkoli|broccoli|blumenkohl|cauliflower|romanesco/, '🥦'], [/karotte|mohre|carrot|rubli/, '🥕'], [/gurke|cucumber|zucchini/, '🥒'], [/paprika|bell pepper|peperoni|chili\b/, '🫑'],
  [/mais\b|corn\b|maiskolben/, '🌽'], [/pilz|champignon|mushroom|pfifferling|steinpilz/, '🍄'], [/zwiebel|onion|knoblauch|garlic|lauch|porree/, '🧅'], [/aubergine|eggplant/, '🍆'],
  [/spinat|kohl|mangold|rucola|feldsalat|eisberg|kopfsalat|spargel|erbse|pak choi|kresse|grunkohl|wirsing|sellerie|fenchel|lettuce|kale|spinach/, '🥬'],
  [/nuss|nusse|mandel|almond|cashew|erdnuss|peanut|pistazie|walnuss|haselnuss|macadamia|pekan|nut\b|nuts|samen|kerne|seeds|chia|leinsamen/, '🥜'],
  [/honig|honey|marmelade|konfiture|jam\b|sirup|agave/, '🍯'], [/ketchup|mayo|senf|sauce|sosse|dressing|pesto|dip\b|aioli|tzatziki|remoulade|bbq/, '🥫'], [/zucker|sugar|sussstoff/, '🍬'],
];
const CAT_EMOJI = {
  'Gerichte': '🍽️', 'Gericht': '🍽️', 'Süßes': '🍬', 'Gemüse': '🥦', 'Getränke': '🥤', 'Beilagen': '🍚', 'Beilage': '🍟', 'Saucen': '🥫', 'Snacks': '🍿', 'Snack': '🥨', 'Obst': '🍎',
  'Brot': '🍞', 'Fleisch': '🥩', 'Fisch': '🐟', 'Milchprodukte': '🥛', 'Nüsse': '🥜', 'Käse': '🧀', 'Wurst': '🥓', 'Getreide': '🌾', 'Hülsenfrüchte': '🫘', 'Fette': '🫒',
  'Trockenobst': '🍇', 'Eier': '🥚', 'Supplemente': '💊', 'Burger': '🍔', 'Chicken': '🍗', 'Sandwich': '🥪', 'Pizza': '🍕', 'Pasta': '🍝', 'Salat': '🥗', 'Kaffee': '☕',
  'Dessert': '🍨', 'Frühstück': '🥐', 'Bowl': '🥗', 'Steak': '🥩', 'Wrap': '🌯', 'Taco': '🌮', 'Gebäck': '🥐', 'Suppe': '🍲', 'Sushi': '🍣', 'Backwaren': '🥐', 'Kuchen': '🍰', 'Eis': '🍦',
};
const emojiCache = new Map();
function foodEmoji(f) {
  const key = (f.name || '') + '|' + (f.cat || '');
  if (emojiCache.has(key)) return emojiCache.get(key);
  const n = norm(f.name), hit = FOOD_EMOJI.find(([re]) => re.test(n));
  const e = hit ? hit[1] : CAT_EMOJI[f.cat] || '';
  emojiCache.set(key, e); return e;
}
