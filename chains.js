'use strict';
/* FitScan – restaurant & fast-food chains in Germany.
   Values PER PORTION from the chains' published German nutrition tables or exact copies of them (Stand 12/2026), converted to
   per 100 g below. Where a chain publishes no portion weight, fibre or sugar, those were estimated. Recipes change.
   Format: Marke|Name|Typ|kcal|Protein|KH|Fett|Ballaststoffe|Zucker|Salz|Portion g (ml for drinks)|Portionsname */
const CHAIN_BRANDS = {
  "McDonald's": 'mcdonalds mcdonald mcd mces', 'Burger King': 'bk burgerking', KFC: 'kentucky fried chicken', Subway: 'sandwich', "Domino's": 'dominos',
  'Five Guys': 'fiveguys', 'Hans im Glück': 'hans im glueck hig', 'Peter Pane': 'peterpane', 'Block House': 'blockhouse steakhaus', 'dean&david': 'dean david',
  'Taco Bell': 'tacobell mexikanisch', IKEA: 'ikea restaurant schwedisch', Nordsee: 'fisch', Starbucks: 'kaffee coffee', Backwerk: 'back werk bäcker baecker',
  Ditsch: 'bäcker baecker brezel', Kamps: 'bäcker baecker', 'Le Crobag': 'crobag bäcker baecker',
};
const CHAIN_FOODS_RAW = `
McDonald's|Big Mac|Burger|545|27|42|29|3.9|8.6|2.3|232|1 Burger
McDonald's|Hamburger|Burger|259|13|29|9.5|2.2|6.9|1.1|106|1 Burger
McDonald's|Cheeseburger|Burger|307|16|30|13|1.9|7.0|1.7|121|1 Burger
McDonald's|Double Cheeseburger|Burger|460|27|31|25|2.4|8.0|2.4|179|1 Burger
McDonald's|Hamburger Royal TS|Burger|536|30|36|29|3.0|8.8|1.9|241|1 Burger
McDonald's|Hamburger Royal Cheese|Burger|549|33|38|29|2.9|10|2.5|213|1 Burger
McDonald's|Big Tasty Bacon|Burger|912|49|51|57|2.5|12|4.0|375|1 Burger
McDonald's|McChicken|Burger|451|18|49|20|3.4|3.9|1.9|177|1 Burger
McDonald's|Chickenburger|Burger|293|11|34|8.7|2.0|5.5|1.2|127|1 Burger
McDonald's|Double Chickenburger|Burger|410|17|34|16|2.3|6.0|1.7|179|1 Burger
McDonald's|McCrispy|Burger|525|24|58|21|2.8|9.8|2.4|220|1 Burger
McDonald's|Fish Filet Classic|Burger|393|17|40|18|2.4|6.0|1.6|165|1 Burger
McDonald's|McVeggie TS|Burger|449|20|50|17|4.5|8.0|2.0|205|1 Burger
McDonald's|Chicken McNuggets 6 Stück|Chicken|267|16|18|14|1.2|0.8|1.1|109|6 Stück
McDonald's|Chicken McNuggets 9 Stück|Chicken|401|24|27|21|1.8|1.2|1.7|163|9 Stück
McDonald's|Chicken McNuggets 20 Stück|Chicken|892|54|60|47|4.1|2.7|3.7|363|20 Stück
McDonald's|McPlant Nuggets 6 Stück|Chicken|284|13|21|16|2.5|0.8|1.2|110|6 Stück
McDonald's|McPlant Nuggets 9 Stück|Chicken|426|20|31|23|3.7|1.2|1.8|165|9 Stück
McDonald's|McWrap Veggie Honig-Senf|Wrap|487|20|52|20|4.5|9.0|2.4|230|1 Wrap
McDonald's|Pommes Frites klein|Beilage|231|2.8|29|11|2.8|0.3|0.37|80|1 Portion
McDonald's|Pommes Frites mittel|Beilage|329|3.9|41|16|4.0|0.4|0.53|114|1 Portion
McDonald's|Pommes Frites groß|Beilage|463|5.5|58|22|5.6|0.5|0.75|160|1 Portion
McDonald's|Big Chicken Salad (ohne Dressing)|Salat|280|14|19|15|3.0|4.0|1.5|250|1 Portion
McDonald's|Big Veggie Salad (ohne Dressing)|Salat|191|13|16|6.9|4.0|4.0|1.3|240|1 Portion
McDonald's|Ketchup|Sauce|28|0.4|6.4|0.1|0.2|5.5|0.45|23|1 Portion
McDonald's|Mayonnaise|Sauce|141|0.2|0.4|15|0|0.3|0.2|19|1 Portion
McDonald's|Süßsauer Sauce|Sauce|49|0.1|11|0.3|0.1|10|0.25|30|1 Portion
McDonald's|Curry Sauce|Sauce|47|0.3|10|0.4|0.2|9.0|0.4|29|1 Portion
McDonald's|Barbecue Sauce|Sauce|48|0.2|11|0.3|0.2|9.5|0.45|30|1 Portion
McDonald's|Senf Sauce|Sauce|59|0.6|6.4|3.3|0.3|5.5|0.4|27|1 Portion
McDonald's|Sour Cream-Schnittlauch Dip|Sauce|112|0.3|0.5|12|0|0.4|0.3|24|1 Portion
McDonald's|Sweet Chili Sauce|Sauce|67|0.2|16|0|0.2|14|0.4|30|1 Portion
McDonald's|Honig-Senf Dressing|Sauce|118|0.6|9.3|8.4|0.2|8.0|0.6|50|1 Portion
McDonald's|Balsamico Dressing|Sauce|22|0|3.2|0.8|0|3.0|0.4|30|1 Portion
McDonald's|McMuffin Bacon & Egg|Frühstück|297|17|26|13|2.0|2.4|1.4|130|1 Stück
McDonald's|McMuffin Egg|Frühstück|273|16|26|12|2.0|2.3|1.1|125|1 Stück
McDonald's|McMuffin Sausage & Egg|Frühstück|417|25|26|23|2.0|2.5|1.8|165|1 Stück
McDonald's|6 Mini Pancakes|Frühstück|183|3.4|19|10|0.6|6.0|0.4|70|6 Stück
McDonald's|Buttercroissant|Frühstück|335|6.1|39|17|1.8|6.0|0.9|80|1 Stück
McDonald's|McToast Bacon & Cheese|Frühstück|279|13|27|13|1.5|3.0|1.6|110|1 Stück
McDonald's|McFlurry Original (ohne Topping)|Dessert|197|4.8|33|5.2|0.2|29|0.2|146|1 Becher
McDonald's|McSundae Original|Dessert|155|4|25|4.1|0|23|0.16|115|1 Becher
McDonald's|McSundae Schoko|Dessert|285|5.5|46|8.4|0.8|40|0.3|155|1 Becher
McDonald's|McSundae Karamell|Dessert|286|4.7|53|6.1|0|45|0.4|160|1 Becher
McDonald's|Heiße Apfeltasche|Dessert|228|2.3|28|12|1.5|9.2|0.33|80|1 Stück
McDonald's|Triple Choc Cookie|Dessert|383|4.2|46|19|2.5|28|0.5|80|1 Stück
McDonald's|Milchshake Vanille 0,4 l|Getränk|313|8.1|57|5.9|0|52.6|0.4|350|1 Becher
McDonald's|Milchshake Erdbeer 0,4 l|Getränk|316|8.1|58|5.9|0|53|0.4|350|1 Becher
McDonald's|Coca-Cola 0,5 l|Getränk|200|0|50|0|0|50|0|500|0,5 l
McDonald's|Coca-Cola 0,4 l|Getränk|160|0|40|0|0|40|0|400|0,4 l
McDonald's|Coca-Cola Zero 0,5 l|Getränk|1|0|0.1|0|0|0|0.05|500|0,5 l
McDonald's|Fanta 0,5 l|Getränk|185|0|45|0|0|45|0|500|0,5 l
McDonald's|Sprite 0,5 l|Getränk|159|0|38|0|0|38|0|500|0,5 l
McDonald's|Lift Apfelschorle 0,5 l|Getränk|128|0|31|0|0|30|0|500|0,5 l
McDonald's|Orangensaft 0,25 l|Getränk|120|2|25|0|0.5|22|0|250|0,25 l
McDonald's|Cappuccino Small|Kaffee|41|2.2|3.1|2.2|0|3.1|0.07|140|1 Tasse
McDonald's|Cappuccino Grande|Kaffee|82|4.3|6.1|4.4|0|6.1|0.15|280|1 Tasse
McDonald's|Latte Macchiato Grande|Kaffee|110|5.7|8.1|6.0|0|8.1|0.2|262|1 Glas
Burger King|Whopper|Burger|613|27.3|51.0|32.6|3.9|11.3|2.3|285|1 Burger
Burger King|Double Whopper|Burger|846|47.1|51.1|49.6|3.9|11.3|2.5|363|1 Burger
Burger King|Whopper Jr.|Burger|315|13.4|29.3|15.3|2.0|5.8|1.2|145|1 Burger
Burger King|Plant-based Whopper|Burger|565|24.9|53.0|26.1|11.0|11.8|3.4|292|1 Burger
Burger King|Big King|Burger|501|26.5|30.4|29.4|1.7|7.5|2.6|192|1 Burger
Burger King|Big King XXL|Burger|940|53.7|50.4|57.2|3.3|14.9|5.1|363|1 Burger
Burger King|Bacon King|Burger|1026|59.7|49.5|64.6|2.0|10.0|5.0|320|1 Burger
Burger King|Hamburger|Burger|267|13.3|30.5|9.4|1.5|6.0|1.3|116|1 Burger
Burger King|Cheeseburger|Burger|307|15.6|30.8|12.5|1.5|6.2|1.7|128|1 Burger
Burger King|Double Cheeseburger|Burger|435|26.5|30.5|22.1|1.5|6.5|2.4|165|1 Burger
Burger King|Chili Cheese Burger|Burger|381|15.7|28.8|21.5|1.6|5.5|2.0|139|1 Burger
Burger King|Double Chili Cheese Burger|Burger|475|24.3|28.9|28.1|1.6|5.8|2.6|180|1 Burger
Burger King|X-tra Long Chili Cheese|Burger|703|37.5|43.1|40.9|2.5|6.0|3.5|268|1 Burger
Burger King|Long Chicken|Chicken|595|22.1|53.9|31.4|2.2|7.0|3.1|215|1 Burger
Burger King|Crispy Chicken|Chicken|493|16.2|40.8|28.6|2.7|5.1|2.2|179|1 Burger
Burger King|Chicken Nugget Burger|Chicken|357|12.5|38.7|16.0|2.0|5.0|1.8|141|1 Burger
Burger King|King Nuggets 6 Stück|Chicken|271|15.7|18.4|14.7|1.0|0.9|1.5|114|6 Stück
Burger King|King Nuggets 9 Stück|Chicken|407|23.6|27.5|22.0|1.5|1.4|2.2|171|9 Stück
Burger King|King Nuggets 20 Stück|Chicken|904|52.4|61.2|49.0|3.4|3.0|4.9|380|20 Stück
Burger King|Plant-based Nuggets 6 Stück|Chicken|284|9.7|24.2|15.0|5.8|1.0|1.3|120|6 Stück
Burger King|Plant-based Nuggets 9 Stück|Chicken|426|14.6|36.3|22.6|8.6|1.4|2.0|180|9 Stück
Burger King|Chili Cheese Nuggets 6 Stück|Beilage|318|10.1|31.1|16.7|2.0|2.5|1.7|105|6 Stück
Burger King|Chili Cheese Nuggets 9 Stück|Beilage|477|15.1|46.7|25.0|3.0|3.8|2.5|158|9 Stück
Burger King|Chili Cheese Nuggets 20 Stück|Beilage|1061|33.5|103.7|55.7|6.7|8.4|5.6|350|20 Stück
Burger King|Onion Rings 6 Stück|Beilage|171|2.8|21.4|8.2|1.5|2.5|0.9|70|6 Stück
Burger King|Onion Rings 9 Stück|Beilage|256|4.1|32.1|12.3|2.2|3.7|1.4|105|9 Stück
Burger King|King Pommes klein|Beilage|243|3.1|32.3|11.1|2.7|0.3|0.4|90|1 Portion
Burger King|King Pommes mittel|Beilage|313|3.9|41.6|14.3|3.5|0.3|0.5|116|1 Portion
Burger King|King Pommes groß|Beilage|429|5.4|57.1|19.6|4.8|0.5|0.6|159|1 Portion
Burger King|Snack Salat|Salat|15|0.9|2.2|0.2|1.2|1.7|0.0|100|1 Portion
Burger King|King Salat|Salat|28|1.6|4.2|0.4|2.1|3.0|0.0|177|1 Portion
Burger King|King Sundae Vanille|Dessert|171|3.8|28.3|4.6|0.0|24.0|0.2|125|1 Becher
Burger King|King Sundae Karamell|Dessert|224|4.2|41.0|4.6|0.0|36.0|0.4|150|1 Becher
Burger King|King Sundae Schoko|Dessert|227|4.6|40.5|4.8|0.8|35.0|0.3|150|1 Becher
Burger King|King Sundae Erdbeere|Dessert|229|3.8|42.4|4.6|0.3|38.0|0.2|150|1 Becher
Burger King|King Fusion|Dessert|211|4.6|34.9|5.6|0.0|29.0|0.3|160|1 Becher
Burger King|King Fusion Oreo|Dessert|352|6.2|55.2|11.3|1.0|43.0|0.5|180|1 Becher
Burger King|Donut|Dessert|305|4.4|28.0|19.0|1.2|13.0|0.5|70|1 Stück
Burger King|Hot Brownie|Dessert|326|4.8|33.0|18.7|2.0|24.0|0.2|75|1 Stück
Burger King|King Shake Vanille mittel|Getränk|254|7.9|41.3|6.4|0.0|37.0|0.4|400|1 Becher
Burger King|King Shake Schoko mittel|Getränk|440|8.6|84.9|7.0|1.5|75.0|0.5|400|1 Becher
Burger King|King Shake Erdbeere mittel|Getränk|374|7.9|71.2|6.4|0.0|65.0|0.4|400|1 Becher
Burger King|Coca-Cola 0,4 l|Getränk|168|0.0|42.4|0.0|0.0|42.4|0.0|400|0,4 l
Burger King|Coca-Cola 0,5 l|Getränk|210|0.0|53.0|0.0|0.0|53.0|0.0|500|0,5 l
Burger King|Coca-Cola Zero 0,4 l|Getränk|1|0.0|0.0|0.0|0.0|0.0|0.04|400|0,4 l
Burger King|Fanta 0,4 l|Getränk|128|0.0|32.0|0.0|0.0|32.0|0.0|400|0,4 l
Burger King|Sprite 0,4 l|Getränk|132|0.0|31.6|0.0|0.0|31.6|0.0|400|0,4 l
Burger King|Fuze Tea 0,4 l|Getränk|120|0.0|28.8|0.0|0.0|28.8|0.0|400|0,4 l
Burger King|Ketchup|Sauce|23|0.2|5.3|0.1|0.2|4.6|0.4|20|1 Portion
Burger King|Pommes-Sauce|Sauce|65|0.1|2.9|6.0|0.0|2.0|0.2|17|1 Portion
Burger King|BBQ Dip|Sauce|45|0.3|10.5|0.3|0.2|9.0|0.5|30|1 Portion
Burger King|Sweet & Sour Dip|Sauce|47|0.1|9.3|0.8|0.1|8.5|0.3|30|1 Portion
Burger King|Curry Dip|Sauce|46|0.1|11.0|0.3|0.2|10.0|0.5|30|1 Portion
Burger King|Sour Cream Dip|Sauce|61|0.3|4.0|4.8|0.0|2.5|0.3|25|1 Portion
KFC|Original Hähnchenteil Brust|Chicken|234|23|9|12|0.5|1|1.8|110|1 Stück
KFC|Original Hähnchenteil Unterkeule|Chicken|122|11|4|7|0.2|0|0.8|52|1 Stück
KFC|Original Hähnchenteil Oberkeule|Chicken|264|16|11|18|0.5|1|1.6|97|1 Stück
KFC|Original Hähnchenteil Rippe|Chicken|315|26|12|18|0.6|1|1.7|128|1 Stück
KFC|Original Hähnchenteil Flügel|Chicken|245|21.4|8.9|13.8|0.4|0|1.3|89|1 Stück
KFC|Hot Wings Oberflügel|Chicken|100|6|4|7|0.2|0|0.7|31|1 Stück
KFC|Hot Wings Unterflügel|Chicken|66|4|2|4|0.1|0|0.4|21|1 Stück
KFC|Original Bites|Chicken|58|5|3|3|0.1|0|0.6|25|1 Stück
KFC|Crispys 3 Stück|Chicken|295|23.4|12.3|17.2|0.6|1.2|1.6|123|3 Stück
KFC|Classic Original Burger|Burger|494|26|48|21|2.5|6|3|205|1 Burger
KFC|Classic Zinger Burger|Burger|490|27|46|22|2.5|6|2.1|200|1 Burger
KFC|Colonel Original Burger|Burger|567|29|49|28|3|9|3.6|243|1 Burger
KFC|Double Crispy Classic Burger|Burger|399|20|38|18|2|4|2.2|167|1 Burger
KFC|Classic Veggie Burger|Burger|433|16|48|18|5|6|2.1|191|1 Burger
KFC|Twister|Wrap|433|21|42|19|2.5|3|2.3|223|1 Wrap
KFC|Pommes Frites klein|Beilage|239|3|30|11|3.5|0|0.5|108|1 Portion
KFC|Pommes Frites groß|Beilage|347|4|44|16|5|0|0.7|157|1 Portion
KFC|Coleslaw|Beilage|227|1.4|16.5|16.5|2|15|1.2|150|1 Portion
KFC|Halber Maiskolben|Beilage|139|5|24|3|3|3|0|125|1 Stück
KFC|Kartoffelpüree|Beilage|99|3|20|1|1.5|1|0.8|170|1 Portion
KFC|Kartoffelpüree mit Gravy|Beilage|112|3|23|1|1.5|1|1.1|200|1 Portion
KFC|Salad (ohne Dressing)|Salat|45|2|6|1|2|5|0.1|197|1 Portion
KFC|Double Chocolate Cookie|Dessert|346|3.6|43.9|16.6|2|27.4|0.4|72|1 Stück
KFC|Original Dip|Sauce|89|0.1|2.8|8.5|0.1|1.5|0.4|23|1 Portion
KFC|Garlic Sauce Dip|Sauce|79|0.2|3.7|7.1|0|1.8|0.4|23|1 Portion
KFC|Sweet & Sour Dip|Sauce|33|0.1|7.6|0.3|0.1|6.7|0.3|23|1 Portion
KFC|Smokey BBQ Dip|Sauce|39|0.1|9.3|0.1|0.2|8|0.6|25|1 Portion
KFC|Creamy Curry Dip|Sauce|93|0.2|4.4|8.3|0.1|2.5|0.5|23|1 Portion
Subway|Chicken Teriyaki Sub|Sandwich|270|22|38|3.3|3|10|1.3|227|15 cm
Subway|Plant-based Chicken Teriyaki Sub|Sandwich|289|19|42|4.3|6.4|9.4|2.2|227|15 cm
Subway|Chicken Fajita Sub|Sandwich|250|21|36|2.6|3|8|1.8|209|15 cm
Subway|Pulled Chicken Breast Sub|Sandwich|260|21|34|4|2.9|7.1|1.1|209|15 cm
Subway|Chicken Tandoori Sub|Sandwich|388|26|39|14|2.8|10|2.3|199|15 cm
Subway|Tuna Sub|Sandwich|334|20|37|12|2.9|8|1.6|227|15 cm
Subway|Italian B.M.T. Sub|Sandwich|369|21|36|16|3.2|7.6|2.3|217|15 cm
Subway|BBQ Rib Sub|Sandwich|474|23|38|26|3.9|7.8|2.4|217|15 cm
Subway|Philly Beef & Cheese Sub|Sandwich|304|20|39|7.2|3.3|9.7|1.7|221|15 cm
Subway|Ham Sub|Sandwich|240|17|35|3.6|3.3|7.6|1.2|195|15 cm
Subway|Veggie Delite Sub|Sandwich|231|11|35|5.5|2.9|7.4|0.9|165|15 cm
Subway|Chicken Teriyaki Sub Footlong|Sandwich|540|44|76|6.6|6|20|2.6|454|30 cm
Subway|Italian B.M.T. Sub Footlong|Sandwich|738|42|72|32|6.4|15.2|4.6|434|30 cm
Subway|Tuna Sub Footlong|Sandwich|668|40|74|24|5.8|16|3.2|454|30 cm
Subway|Chicken Fajita Sub Footlong|Sandwich|500|42|72|5.2|6|16|3.6|418|30 cm
Subway|Chicken Teriyaki Salat|Salat|118|15|10|1.6|2.9|7.7|0.73|293|1 Portion
Subway|Double Chocolate Cookie|Dessert|209|2.3|27|9.5|0.5|18|0.4|45|1 Stück
Subway|Chocolate Chunk Cookie|Dessert|214|2.3|28|10|1.2|16|0.3|45|1 Stück
Subway|White Chip Macadamia Nut Cookie|Dessert|215|2.3|27|10|0.5|16|0.4|45|1 Stück
Subway|Honey Mustard Sauce|Sauce|29|0.3|2.7|1.9|0.2|2.3|0.2|14|1 Portion
Subway|Sweet Onion Sauce|Sauce|23|0.1|5.6|0.1|0.1|4.8|0.1|14|1 Portion
Subway|Chipotle Southwest Sauce|Sauce|62|0.1|1.3|6.3|0|0.8|0.2|14|1 Portion
Subway|Lite Mayonnaise|Sauce|46|0|0.6|4.9|0|0.6|0.2|14|1 Portion
Subway|BBQ Sauce|Sauce|21|0.1|4.9|0|0.3|4.2|0.4|14|1 Portion
Domino's|Pizza Margherita Medium|Pizza|924|39.2|118.8|30.8|6.2|7.9|6.2|440|1 Pizza
Domino's|Pizza Salami Medium|Pizza|1053|47.0|117.5|43.7|5.6|7.5|7.5|470|1 Pizza
Domino's|Pizza Funghi Medium|Pizza|879|37.6|108.1|31.0|5.6|7.1|5.6|470|1 Pizza
Domino's|Pizza Waikiki (Schinken-Ananas) Medium|Pizza|918|43.9|122.4|27.5|5.6|16.8|6.6|510|1 Pizza
Domino's|Pizza Tuna Medium|Pizza|875|50.0|115.0|22.5|6.5|9.5|6.0|500|1 Pizza
Domino's|Pizza Teriyaki Chicken Medium|Pizza|860|48.0|120.0|19.0|6.5|20.0|7.0|500|1 Pizza
Domino's|Pizza Veggie Supreme Medium|Pizza|748|30.8|110.0|18.7|7.2|11.6|4.5|550|1 Pizza
Domino's|Chicken Wings 7 Stück|Chicken|394|32.0|8.0|26.0|0.0|2.0|2.0|200|7 Stück
Five Guys|Hamburger (ohne Toppings)|Burger|633|42.9|37.0|35.3|1.0|6.7|1.2|210|1 Burger
Five Guys|Cheeseburger (ohne Toppings)|Burger|773|50.3|38.2|46.7|1.0|7.9|2.6|248|1 Burger
Five Guys|Bacon Cheeseburger (ohne Toppings)|Burger|851|56.7|38.9|52.2|1.0|7.9|3.5|262|1 Burger
Five Guys|Little Hamburger (ohne Toppings)|Burger|438|24.9|37.0|21.3|1.0|6.7|1.0|143|1 Burger
Five Guys|Little Cheeseburger (ohne Toppings)|Burger|508|28.6|37.6|27.0|1.0|7.3|1.7|162|1 Burger
Five Guys|Hot Dog|Sandwich|418|17.1|37.1|21.6|1.0|7.0|2.7|147|1 Hot Dog
Five Guys|Veggie Sandwich mit Käse|Sandwich|428|14.0|57.0|14.0|5.9|15.0|2.5|293|1 Sandwich
Five Guys|Grilled Cheese|Sandwich|434|12.0|42.0|24.0|2.2|7.3|2.2|118|1 Sandwich
Five Guys|BLT|Sandwich|652|22.0|45.0|41.0|3.6|8.8|2.7|200|1 Sandwich
Five Guys|Little Fries|Beilage|659|10.0|70.0|39.0|6.3|1.0|1.1|243|1 Portion
Five Guys|Regular Fries|Beilage|1073|16.0|115.0|63.0|10.0|1.6|1.7|396|1 Portion
Five Guys|Loaded Fries|Beilage|751|14.0|77.0|41.0|8.9|4.3|4.0|331|1 Portion
Five Guys|Milchshake (ohne Mix-ins)|Getränk|625|7.8|75.0|33.0|0.0|69.0|0.7|355|1 Becher
Hans im Glück|Klassik Burger|Burger|681.2|36.8|48.5|37.1|2.6|8.5|3.1|282|1 Burger
Hans im Glück|Hans im Glück Burger|Burger|764.4|41.8|48.5|44.1|2.6|8.5|3.4|302|1 Burger
Hans im Glück|Avocado Burger|Burger|827.1|42.7|49.1|50.0|4.7|9.1|3.8|338|1 Burger
Hans im Glück|Käse & Speck Burger|Burger|839.0|46.5|48.5|50.3|2.6|8.5|3.8|320|1 Burger
Hans im Glück|Wilder Westen Burger|Burger|931.6|43.7|75.7|49.3|3.6|20.6|4.7|366|1 Burger
Hans im Glück|Double Smash Burger|Burger|826.4|39.6|54.1|49.3|0.3|13.5|4.2|294|1 Burger
Hans im Glück|Meisterwerk Burger|Burger|648.8|42.8|52.4|28.8|4.5|11.6|4.0|365|1 Burger
Hans im Glück|Ziegenhirte Burger|Burger|692.5|46.9|61.9|27.9|3.7|20.9|3.5|354|1 Burger
Hans im Glück|Erbsenkönigin Burger|Burger|684.7|26.4|62.0|36.2|2.6|14.9|4.8|290|1 Burger
Hans im Glück|Farbenspiel Burger|Burger|970.3|27.5|79.9|50.4|10.6|14.0|4.5|399|1 Burger
Hans im Glück|Federvieh (Salat)|Salat|648.5|49.0|27.9|37.6|5.0|7.7|3.2|431|1 Teller
Hans im Glück|Champion Bowl|Bowl|684.7|18.4|59.0|39.6|12.8|22.4|4.0|475|1 Schale
Hans im Glück|Goldfritten|Beilage|429.7|4.9|57.8|19.9|4.5|0.6|0.6|154|1 Portion
Hans im Glück|Süßkartoffel-Fritten|Beilage|387.2|2.8|44.5|20.1|8.0|20.4|0.9|141|1 Portion
Hans im Glück|Omas Geheimnis (Dessert)|Dessert|672.5|6.2|66.9|41.1|0.7|46.3|0.8|207|1 Portion
Peter Pane|Klassik Burger|Burger|820|36|49|51|5|6.1|3.2|300|1 Burger
Peter Pane|Klassik Cheese Burger|Burger|902|41|49|58|5|6.1|3.5|320|1 Burger
Peter Pane|Käse-Speck Burger|Burger|940|44|50|61|5|6.8|3.9|330|1 Burger
Peter Pane|Avocado Burger|Burger|901|42|48|58|5.8|5.5|3.4|350|1 Burger
Peter Pane|Doppelter Peter|Burger|1469|73|52|106|5|6.6|5.7|480|1 Burger
Peter Pane|Holzfäller Burger|Burger|984|42|58|63|5|11|4.1|340|1 Burger
Peter Pane|Lagerfeuer Burger|Burger|997|45|61|63|5|14|4.2|350|1 Burger
Peter Pane|Der Getrüffelte Burger|Burger|1048|43|49|73|5|5.4|3.8|340|1 Burger
Peter Pane|Klassik Chicken Burger|Burger|539|39|51|18|5|6.1|3.6|300|1 Burger
Peter Pane|Caesar's Burger|Burger|643|49|52|25|5|7.4|4.6|320|1 Burger
Peter Pane|Trüffelfee Burger|Burger|661|20|76|28|15|9.4|2.9|320|1 Burger
Peter Pane|Original Veggie Burger|Burger|695|26.1|64.9|35.6|6.3|12.0|3.4|300|1 Burger
Peter Pane|Traumzeit (brotlos)|Burger|381|34.7|19.3|17.3|7.5|14.3|3.6|300|1 Burger
Peter Pane|Fritten|Beilage|349|5.6|56|10|5.6|2.0|2.0|145|1 Portion
Peter Pane|1 Pfund Fritten|Beilage|1333|20|164|62|16|9.3|8.4|500|1 Portion
Peter Pane|1/2 Pfund Süßkartoffelfritten|Beilage|745|7|77|42|10|26|2.7|280|1 Portion
Peter Pane|Zickensalat|Salat|949|18|76|59|2.1|23|4.4|400|1 Teller
Peter Pane|Erntedank (Salat)|Salat|771|41|69|33|5|8.8|5.6|400|1 Teller
Block House|Mrs. Rumpsteak|Fleisch|284.4|37.9|0.0|14.4|0|0.0|0.2|180|1 Stück
Block House|Mr. Rumpsteak|Fleisch|395.0|52.7|0.0|20.0|0|0.0|0.3|230|1 Stück
Block House|Hereford Rib-Eye|Fleisch|555.0|50.0|0.0|39.0|0|0.0|0.3|250|1 Stück
Block House|Rib-Eye Mastercut 12 oz.|Fleisch|732.6|66.0|0.0|51.5|0|0.0|0.3|330|1 Stück
Block House|Filet Mignon|Fleisch|224.0|36.6|0.0|9.6|0|0.0|0.2|160|1 Stück
Block House|American Tenderloin|Fleisch|322.0|48.3|0.0|13.8|0|0.0|0.2|220|1 Stück
Block House|Classic Block Burger|Burger|937.6|41.7|24.5|74.6|3|5.6|4.8|400|1 Burger
Block House|New York Cheese Burger mit Pommes|Burger|1178.0|40.7|83.4|61.8|6|8.7|3.7|550|1 Teller
Block House|Barbecue Steak Teller|Fleisch|1024.2|52.8|83.4|41.1|5|10.4|3.8|500|1 Teller
Block House|Fitness-Pfanne|Fleisch|723.8|48.7|31.6|42.9|7|9.8|8.0|500|1 Teller
Block House|Block House Salat (ohne Dressing)|Salat|29.4|3.1|2.9|0.5|1.5|1.0|0.3|100|1 Portion
Block House|Caesar Salad|Salat|408.1|13.7|12.0|33.4|2.5|2.9|2.2|250|1 Portion
Block House|American Dressing|Sauce|103.6|0.3|3.9|9.5|0|3.7|0.8|40|1 Portion
Block House|Baked Potato mit Sour Cream|Beilage|367.1|13.7|57.4|8.1|5|2.5|1.0|350|1 Portion
Block House|Pommes frites|Beilage|233.0|3.8|33.6|8.6|3|0.2|0.5|100|1 Portion
Block House|Block House Brot|Beilage|113.9|1.5|9.1|7.8|0.5|0.9|0.6|30|1 Scheibe
Block House|Pfefferrahm-Sauce|Sauce|81.6|1.0|9.4|3.9|0.3|5.2|2.0|60|1 Portion
Block House|Chocolate Lava Cake|Dessert|609.0|6.4|52.7|40.7|3|37.7|0.0|150|1 Portion
Block House|Apfelstrudel|Dessert|343.0|4.9|55.0|11.0|2.5|38.0|0.4|150|1 Portion
dean&david|Salmon Avocado Bowl|Bowl|806|27.0|69.0|45.5|9|8.2|3.1|488|1 Schale
dean&david|California Poke Bowl|Bowl|1023|22.9|95.7|60.4|8|15.1|4.8|516|1 Schale
dean&david|Japanese Beef Bowl|Bowl|1053|27.1|92.0|63.2|7|15.2|4.2|540|1 Schale
dean&david|Crunchy Chicken Bowl|Bowl|785|29.0|74.6|39.8|8|20.3|2.8|533|1 Schale
dean&david|Chicken Teriyaki Bowl|Bowl|680|24.8|94.3|21.7|7|16.6|4.9|505|1 Schale
dean&david|Avocado Chicken Bowl|Bowl|571|23.3|58.7|26.4|9|6.4|3.1|491|1 Schale
dean&david|Vegan Falafel Bowl|Bowl|696|15.5|75.4|35.5|13|13.4|3.1|534|1 Schale
dean&david|Veggie Buddha Bowl|Bowl|883|19.6|90.2|48.3|12|24.7|2.0|558|1 Schale
dean&david|Caesar Chicken Salat (ohne Dressing)|Salat|312|28.8|16.5|14.3|4|3.0|2.1|294|1 Portion
dean&david|Paris Salat (ohne Dressing)|Salat|335|16.2|14.0|23.9|5|10.4|1.0|245|1 Portion
dean&david|Avocado Halloumi Salat (ohne Dressing)|Salat|367|21.9|9.0|26.6|7|5.9|2.0|304|1 Portion
dean&david|Chicken Vitality Salat (ohne Dressing)|Salat|400|32.8|8.9|25.8|6|4.4|2.9|345|1 Portion
dean&david|Caesar Dressing|Sauce|234|1.2|5.4|23.2|0|4.0|1.0|80|1 Portion
dean&david|Caesar Chicken Wrap|Wrap|494|28.3|47.0|19.9|4|6.5|3.1|303|1 Wrap
dean&david|Falafel Mezze Wrap|Wrap|438|14.8|55.9|15.1|8|7.7|2.8|264|1 Wrap
dean&david|Chicken Avocado Sandwich|Sandwich|422|18.9|53.4|13.2|5|4.3|2.3|253|1 Sandwich
dean&david|Mango Passion Smoothie|Getränk|283|3.6|61.6|1.0|3|58.6|0.0|400|0,4 l
dean&david|Carrot Cake|Dessert|246|2.9|20.7|16.7|1.5|14.1|0.7|67|1 Stück
Taco Bell|Crunchy Taco Rind|Taco|196|8.4|12.0|13.0|2.0|1.0|0.81|80|1 Stück
Taco Bell|Crunchy Taco Supreme Rind|Taco|220|8.9|13.0|15.0|2.5|1.9|0.87|106|1 Stück
Taco Bell|Soft Taco Rind|Taco|206|9.9|17.0|11.0|1.5|1.9|1.30|95|1 Stück
Taco Bell|Soft Taco Supreme Rind|Taco|230|10.0|18.0|12.0|2.0|2.8|1.40|121|1 Stück
Taco Bell|Crispy Chicken Soft Taco|Taco|316|13.0|25.0|18.0|1.5|2.6|1.40|111|1 Stück
Taco Bell|Volcano Burrito Rind|Burrito|662|16.0|65.0|37.0|6.0|5.6|3.40|218|1 Stück
Taco Bell|Beefy Melt Burrito|Burrito|602|21.0|66.0|28.0|6.0|5.2|3.50|232|1 Stück
Taco Bell|Grilled Chicken Chipotle Burrito|Burrito|510|17.0|51.0|26.0|5.0|5.3|2.40|206|1 Stück
Taco Bell|Chicken Snack Burrito scharf|Burrito|282|14.0|39.0|6.9|3.0|3.1|2.20|137|1 Stück
Taco Bell|Quesarito Rind|Burrito|712|23.0|72.0|36.0|6.0|6.7|4.00|263|1 Stück
Taco Bell|Crunchwrap Supreme Rind|Wrap|537|15.0|61.0|25.0|5.0|7.3|2.60|243|1 Stück
Taco Bell|Quesadilla Hähnchen|Wrap|508|26.0|43.0|25.0|3.0|4.8|2.80|185|1 Stück
Taco Bell|Quesadilla Käse|Wrap|463|18.0|42.0|24.0|2.5|4.7|2.20|142|1 Stück
Taco Bell|Cheesy Roll Up|Wrap|188|8.6|17.0|9.2|1.0|1.2|0.99|59|1 Stück
Taco Bell|Nachos Bell Grande|Beilage|660|14.0|63.0|40.0|8.0|6.1|2.30|246|1 Portion
Taco Bell|Gewürzte Fries|Beilage|261|4.3|40.0|10.0|4.0|0.4|0.73|100|1 Portion
Taco Bell|Fries Supreme|Beilage|549|13.0|59.0|30.0|6.0|3.8|2.20|248|1 Portion
Taco Bell|Crispy Chicken Tenders 3 Stück|Chicken|324|26.0|22.0|15.0|1.0|0.8|1.70|135|3 Stück
Taco Bell|Cali Chicken Bowl|Bowl|562|26.0|64.0|23.0|6.0|3.9|4.10|327|1 Schale
Taco Bell|Churros mit Karamellsauce|Dessert|245|2.3|42.0|8.2|1.5|16.0|0.94|71|2 Stück
IKEA|Köttbullar mit Kartoffelpüree, Erbsen, Rahmsoße und Preiselbeeren|Fleisch|575|22.9|49.8|29.9|4.5|18.2|2.83|399|1 Teller (8 Stück)
IKEA|Köttbullar Kindergericht mit Kartoffelpüree|Fleisch|342|13.8|30.3|17.5|2.7|13.5|1.56|231|1 Teller (5 Stück)
IKEA|Plantbullar mit Kartoffelpüree, Erbsen, Rahmsoße und Preiselbeeren|Vegetarisch|587|20.9|57.5|30.5|7.0|17.7|3.19|399|1 Teller (8 Stück)
IKEA|Plant Schnitzel mit Pommes frites|Vegetarisch|684|17.8|52.6|43.3|6.0|1.5|3.37|281|1 Teller
IKEA|Lachsfilet mit Gemüsemedaillon, Bohnen und Sauce hollandaise|Fisch|738|31.1|16.0|60.0|5.0|4.4|2.39|340|1 Teller
IKEA|Gravad Lax mit Senfsoße|Fisch|262|15.7|8.8|18.1|0.5|8.4|1.96|115|1 Portion
IKEA|Lachsbrötchen|Sandwich|512|26.8|48.6|22.0|3.0|4.2|2.86|245|1 Brötchen
IKEA|Hotdog|Sandwich|227|10.6|21.2|13.2|1.0|3.2|1.34|85|1 Hot Dog
IKEA|Geflügel-Hotdog|Sandwich|207|10.2|21.2|8.9|1.0|3.1|1.43|85|1 Hot Dog
IKEA|Veggie-Hotdog|Sandwich|175|7.8|27.0|3.6|2.2|3.7|1.22|86|1 Hot Dog
IKEA|Fisch-Hotdog|Fisch|355|11.7|36.0|17.9|1.5|4.6|1.12|130|1 Hot Dog
IKEA|Panzerotti|Gebäck|296|13.2|42.0|8.4|2.0|6.5|2.04|120|1 Stück
IKEA|Plant-Nuggets mit Preiselbeer-BBQ-Soße|Vegetarisch|208|5.3|26.0|8.8|4.1|13.0|1.18|110|1 Portion (4 Stück)
IKEA|Schwedischer Apfelkuchen (Appeltårta)|Dessert|310|5.3|33.5|16.7|1.9|20.5|0.16|93|1 Stück
IKEA|Softeis Vanille|Dessert|171|3.8|30.9|3.6|0.0|22.7|0.22|99|1 Portion
IKEA|Erdbeersofteis pflanzlich|Dessert|147|1.4|34.1|0.6|0.5|26.4|0.07|112|1 Portion
IKEA|Softeis Zimt pflanzlich|Dessert|165|1.4|29.3|4.6|0.5|14.5|0.18|90|1 Portion
IKEA|Zimtschnecke (Kanelbulle)|Gebäck|258|5.5|38.7|6.6|2.2|14.6|0.27|85|1 Stück
IKEA|XL-Schokoschnecke (Chokladbulle)|Gebäck|511|11.7|72.6|19.2|4.4|31.5|1.14|137|1 Stück
IKEA|Schwedischer Schokoladenkuchen (Kladdkaka)|Dessert|220|2.5|33.8|7.8|1.5|22.5|0.19|58|1 Stück
Nordsee|Backfisch-Baguette|Sandwich|450|17.5|54.3|15.6|2.3|2.5|2.3|175|1 Baguette
Nordsee|Matjes-Baguette|Sandwich|331|14.2|40.7|11.5|2.4|3.0|2.8|185|1 Baguette
Nordsee|Bismarck-Baguette|Sandwich|324|17.0|42.0|9.5|2.3|3.2|3.5|175|1 Baguette
Nordsee|Seelachs-Ei-Baguette|Sandwich|310|14.5|33.4|12.3|1.9|1.6|2.6|145|1 Baguette
Nordsee|Garnelen-Ei-Baguette|Sandwich|293|17.1|34.1|9.8|2.0|2.2|1.5|155|1 Baguette
Nordsee|Bremer (Fischfrikadellen-Brötchen)|Sandwich|355|14.5|51.2|9.1|2.3|7.3|2.0|165|1 Brötchen
Nordsee|Räucherlachs-Bagel|Sandwich|413|16.5|37.4|20.4|2.4|2.9|2.5|170|1 Bagel
Nordsee|Fish & Chips|Fisch|545|16.5|75.0|18.5|5.0|1.4|1.8|250|1 Portion
Starbucks|Caffè Latte Tall|Kaffee|129|9.4|12.7|4.5|0.1|12.3|0.28|284|1 Becher
Starbucks|Cappuccino Tall|Kaffee|105|7.6|10.4|3.7|0.1|10.0|0.23|234|1 Becher
Starbucks|Flat White Short|Kaffee|76|4.1|5.8|4.0|0.3|5.0|0.11|153|1 Becher
Starbucks|Latte Macchiato Tall|Kaffee|110|7.9|10.8|3.8|0.1|10.4|0.24|244|1 Becher
Starbucks|Caramel Macchiato Tall|Kaffee|164|8.3|21.7|4.8|0.1|20.9|0.27|275|1 Becher
Starbucks|White Chocolate Mocha Tall|Kaffee|272|8.7|35.0|10.8|0.2|34.6|0.38|266|1 Becher
Starbucks|Caffè Mocha Tall|Kaffee|223|9.0|24.2|9.5|2.0|22.8|0.19|251|1 Becher
Starbucks|Chai Latte Tall|Getränk|129|5.1|21.4|2.5|0.2|21.4|0.17|316|1 Becher
Starbucks|Matcha Latte Tall|Getränk|137|10.0|13.6|4.7|0.9|12.7|0.29|271|1 Becher
Starbucks|Caramel Frappuccino Tall|Kaffee|282|3.8|35.4|13.8|0.1|34.2|0.46|357|1 Becher
Starbucks|Mocha Frappuccino Tall|Kaffee|251|4.5|29.5|12.6|0.7|28.5|0.40|346|1 Becher
Starbucks|Classic Hot Chocolate Tall|Getränk|247|10.5|27.2|10.3|2.1|26.1|0.24|274|1 Becher
Starbucks|White Hot Chocolate Tall|Getränk|288|9.9|36.4|11.4|0.0|36.4|0.43|284|1 Becher
Starbucks|Blaubeer Muffin|Gebäck|435|6.7|52.9|21.9|1.5|21.9|0.77|115|1 Stück
Starbucks|Choc Chunk Cookie|Gebäck|322|4.9|42.8|13.7|2.6|32.2|0.64|75|1 Stück
Starbucks|Croissant|Gebäck|245|4.9|28.0|13.0|1.5|4.8|0.50|70|1 Stück
Starbucks|Pain au Chocolat|Gebäck|316|6.9|38.4|14.4|2.5|9.6|0.88|80|1 Stück
Backwerk|Laugenbrezel|Gebäck|254|8.4|45.5|3.7|2.5|3.1|1.57|90|1 Stück
Backwerk|Butter-Croissant|Gebäck|246|5.5|23.3|14.3|1.3|4.9|0.62|65|1 Stück
Backwerk|Schokocreme-Croissant|Gebäck|305|6.0|36.0|14.7|1.9|13.4|0.73|85|1 Stück
Backwerk|Franzbrötchen|Gebäck|373|4.6|54.7|15.2|1.8|28.1|0.71|100|1 Stück
Backwerk|Käsebrötchen|Gebäck|194|8.3|26.9|5.5|1.8|1.6|1.06|80|1 Brötchen
Backwerk|Frischkäsebrezel|Sandwich|349|12.3|50.7|10.1|3.1|4.8|2.00|140|1 Stück
Backwerk|Laugenspitz Tomate Mozzarella|Sandwich|485|14.5|38.1|30.0|2.7|5.6|1.62|150|1 Stück
Backwerk|Pane Vitale|Sandwich|404|15.8|40.2|17.6|5.0|2.4|2.14|200|1 Brötchen
Backwerk|Pane Caprese|Sandwich|377|11.2|44.1|14.6|4.8|3.2|1.92|190|1 Brötchen
Backwerk|Crunchy Chicken|Sandwich|374|19.4|48.2|10.8|4.0|4.8|2.32|200|1 Brötchen
Backwerk|Baguette BBQ Chicken|Sandwich|424|23.0|62.1|8.7|4.6|5.1|2.44|230|1 Stück
Backwerk|Hot Sandwich Chicken Kebab|Sandwich|536|21.6|52.0|15.6|4.0|6.4|3.54|200|1 Stück
Backwerk|Hot Dog Classic|Sandwich|408|14.7|44.2|18.9|2.2|11.4|1.19|150|1 Hot Dog
Backwerk|Pizza Margherita (Stück)|Pizza|382|16.0|55.8|9.8|3.0|4.5|5.00|150|1 Stück
Backwerk|Geflügelrolle|Gebäck|360|10.3|27.6|25.6|2.0|2.3|2.17|130|1 Stück
Backwerk|Börek Käse|Gebäck|409|8.7|42.3|22.6|2.2|2.1|2.70|150|1 Stück
Backwerk|Blueberry Muffin|Dessert|407|5.8|58.5|17.1|1.3|37.5|0.43|110|1 Stück
Backwerk|Chocolate Muffin|Dessert|440|5.9|58.6|21.6|2.8|36.6|0.45|110|1 Stück
Backwerk|Schoggi-Donut|Dessert|323|4.9|31.5|19.5|1.5|8.2|0.83|75|1 Stück
Backwerk|Chocolate Chunk Cookie|Dessert|343|3.8|45.8|15.7|1.9|27.6|0.45|75|1 Stück
Ditsch|Laugenbrezel|Gebäck|303|9.5|53.0|5.3|2.8|3.0|2.05|100|1 Stück
Ditsch|Laugenstange|Gebäck|230|7.1|41.0|3.7|2.1|2.9|1.44|85|1 Stück
Ditsch|Laugencroissant|Gebäck|296|5.7|29.8|16.6|1.4|2.0|0.98|70|1 Stück
Ditsch|XL-Butter-Brezel|Gebäck|393|8.3|47.3|18.2|2.8|2.9|2.16|120|1 Stück
Ditsch|Laugenbrezel mit Kürbiskernen|Gebäck|361|15.4|41.8|13.2|4.4|3.5|1.32|110|1 Stück
Ditsch|XL-Schinken-Brezel|Sandwich|562|27.4|82.5|12.2|4.4|4.0|3.42|190|1 Stück
Ditsch|Schinken-Käse-Stange|Gebäck|378|17.6|48.4|11.9|2.4|2.6|2.76|120|1 Stück
Ditsch|Schlemmerzunge|Gebäck|362|16.9|42.5|13.1|2.8|2.5|2.25|125|1 Stück
Ditsch|Laugenstange mit Debrecziner|Gebäck|447|19.8|42.8|21.0|3.0|2.7|2.85|150|1 Stück
Ditsch|Laugenstange mit Frischkäse|Sandwich|337|7.4|38.8|16.5|2.2|3.3|1.54|110|1 Stück
Ditsch|Pizza Salami|Pizza|509|23.8|49.7|22.7|3.2|4.7|4.14|180|1 Stück
Ditsch|Pizza Margherita|Pizza|401|16.6|50.9|13.1|3.4|5.8|3.24|180|1 Stück
Ditsch|Pizza Classico|Pizza|430|19.8|47.7|16.6|3.4|6.3|3.78|180|1 Stück
Ditsch|Pizza Thunfisch|Pizza|412|20.2|45.9|15.8|3.4|5.4|2.70|180|1 Stück
Ditsch|Pizza Spinat & Pilze|Pizza|430|20.2|48.2|16.4|4.0|4.7|3.78|180|1 Stück
Ditsch|Nuss-Nougatcreme-Croissant|Gebäck|313|6.7|33.2|16.6|2.1|12.0|0.68|85|1 Stück
Ditsch|Schokocreme-Croissant|Gebäck|343|7.0|38.8|17.2|2.1|12.4|0.77|85|1 Stück
Kamps|Laugenbrezel|Gebäck|298|9.4|51.9|5.0|4.1|0.4|2.30|85|1 Stück
Kamps|Laugenbrezel XL|Gebäck|442|13.8|78.2|6.9|6.1|5.6|3.15|150|1 Stück
Kamps|Laugenstange|Gebäck|280|8.7|50.0|4.6|2.6|3.2|1.76|85|1 Stück
Kamps|Laugenecke|Gebäck|315|7.0|36.1|15.3|2.2|1.5|0.84|80|1 Stück
Kamps|Käsebrötchen|Gebäck|222|9.5|29.6|6.9|1.6|1.4|0.86|75|1 Brötchen
Kamps|Kaiserbrötchen|Gebäck|152|4.6|30.4|1.0|1.8|0.8|0.83|55|1 Brötchen
Kamps|Franzbrötchen|Gebäck|482|4.6|40.5|33.3|1.7|10.8|0.63|90|1 Stück
Kamps|Französisches Buttercroissant|Gebäck|291|5.4|30.9|15.9|1.7|6.1|0.78|65|1 Stück
Kamps|Apfeltasche|Gebäck|396|4.2|61.2|14.5|2.0|31.3|0.60|150|1 Stück
Kamps|Puddingbrezel|Gebäck|366|5.7|55.2|13.6|1.5|22.5|0.90|150|1 Stück
Kamps|Nussecke|Gebäck|573|8.4|53.2|35.3|4.3|36.0|0.22|110|1 Stück
Kamps|Bienenstich|Dessert|370|6.1|33.7|23.2|1.1|21.8|0.08|120|1 Stück
Kamps|Streuselkuchen|Dessert|393|6.2|59.2|14.4|1.9|20.9|0.55|110|1 Stück
Kamps|Käsetorte|Dessert|309|8.5|38.0|13.8|0.4|26.4|0.26|130|1 Stück
Kamps|Streuseltaler|Gebäck|440|6.6|67.1|15.4|1.5|27.5|0.44|110|1 Stück
Kamps|Wuppi Schoko|Gebäck|328|7.5|45.2|8.6|2.2|21.5|1.89|90|1 Stück
Kamps|Hot Toast Käse-Schinken|Sandwich|390|17.1|42.0|16.5|2.5|4.5|2.13|150|1 Stück
Kamps|Käsebrötchen mit Gouda und Kochschinken|Sandwich|330|15.7|26.5|17.5|1.5|2.5|1.57|130|1 Brötchen
Kamps|Schnittbrötchen mit Fleischkäse|Sandwich|357|14.4|25.3|21.7|1.5|1.3|2.56|150|1 Brötchen
Kamps|Wrap Crispy Chicken|Wrap|520|17.2|54.0|26.0|2.7|5.2|2.80|200|1 Wrap
Le Crobag|Butter-Croissant|Gebäck|367|6.0|34.5|21.4|1.5|5.0|0.8|75|1 Stück
Le Crobag|Pain au chocolat|Gebäck|328|5.9|34.3|17.6|2.0|9.0|0.6|70|1 Stück
Le Crobag|Käse-Butter-Croissant|Gebäck|509|16.2|34.9|33.4|1.5|3.0|1.6|120|1 Stück
Le Crobag|Schinken-Käse-Croissant|Gebäck|412|16.1|31.3|24.3|1.5|3.0|1.8|115|1 Stück
Le Crobag|Nuss-Nougat-Croissant|Gebäck|475|8.0|39.7|31.3|2.0|15.0|0.6|100|1 Stück
Le Crobag|Marzipan-Croissant|Gebäck|386|8.6|36.5|22.4|2.5|14.0|0.5|95|1 Stück
Le Crobag|Wurst-Croissant|Gebäck|476|12.7|32.3|32.3|1.5|3.0|1.9|120|1 Stück
Le Crobag|Butter-Franzbrötchen|Gebäck|516|8.4|77.1|18.6|2.5|30.0|0.8|130|1 Stück
Le Crobag|Apfeltasche|Gebäck|376|4.2|40.8|21.6|2.0|15.0|0.5|110|1 Stück
Le Crobag|Quarktasche|Gebäck|291|6.5|32.0|15.0|1.0|12.0|0.5|100|1 Stück
Le Crobag|Pudding-Rosinen-Schnecke|Gebäck|272|6.4|42.7|8.4|1.5|18.0|0.4|100|1 Stück
Le Crobag|Blueberry Muffin|Dessert|530|7.3|56.3|30.3|1.5|32.0|0.6|120|1 Stück
Le Crobag|Double Choc Muffin|Dessert|569|8.5|62.5|31.1|3.0|38.0|0.6|120|1 Stück
Le Crobag|Cookie|Dessert|228|2.6|29.4|11.2|1.0|17.0|0.2|50|1 Stück
Le Crobag|Donut gezuckert|Dessert|202|3.3|19.8|11.9|0.8|7.0|0.3|45|1 Stück
Le Crobag|Tomate-Mozzarella Baguette|Sandwich|587|24.5|44.7|33.5|3.0|4.0|2.0|230|1 Stück
Le Crobag|Hühnchen Baguette|Sandwich|478|28.7|44.5|20.6|3.0|7.0|2.3|230|1 Stück
Le Crobag|Truthahnbrust Baguette|Sandwich|421|19.9|45.3|17.5|3.0|6.0|2.5|210|1 Stück
Le Crobag|Gouda-Kochschinken Baguette|Sandwich|494|19.5|40.1|28.1|2.5|3.0|2.5|200|1 Stück
Le Crobag|Serrano-Schinken Ficelle|Sandwich|437|16.9|44.8|21.1|2.5|2.0|2.4|150|1 Stück
`.trim();

const CHAIN_FOODS = (() => {
  const ids = new Set(), slug = s => s.toLowerCase().replace(/['’]/g, '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ß/g, 'ss').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return CHAIN_FOODS_RAW ? CHAIN_FOODS_RAW.split('\n').map(l => {
    const [brand, name, typ, ...rest] = l.split('|'), label = rest.pop(), [kcal, p, c, f, fib, sug, salt, g] = rest.map(x => parseFloat(x.replace('~', '')) || 0);
    let id = 'base:' + slug(brand + ' ' + name).slice(0, 40);
    for (let i = 2; ids.has(id); i++) id = id.slice(0, 37).replace(/-\d+$/, '') + '-' + i;
    ids.add(id);
    const k = 100 / g, per = x => Math.round(x * k * 10) / 10;
    const drink = typ === 'Getränk' || typ === 'Kaffee';
    return { id, src: 'base', name, brand, cat: drink ? 'Getränke' : typ, kw: CHAIN_BRANDS[brand] || '',
      n: { kcal: Math.round(kcal * k), p: per(p), c: per(c), f: per(f), fib: per(fib), sug: per(sug), salt: Math.round(salt * k * 100) / 100 },
      serving: { g, label: label || '1 Portion' } };
  }) : [];
})();
