// Offline-Basisbibliothek: Näherungswerte pro 100 g, abgeleitet aus USDA FoodData Central (SR Legacy, Public Domain) & BLS-typischen Werten.
// Format: Name|Kategorie|kcal|Protein|KH|Fett|Ballaststoffe|Zucker|Portion g|Portionsname[|weitere Suchwörter]
// New lines go at the end: the id is the line's position.
// KH ohne Ballaststoffe, wie auf EU-Packungen (USDA zählt sie mit – bei der Übernahme abgezogen, siehe Energieprüfung).
const BASE_FOODS_RAW = `
Apfel|Obst|52|0.3|11.6|0.2|2.4|10|180|1 Apfel
Banane|Obst|89|1.1|20.4|0.3|2.6|12|120|1 Banane
Birne|Obst|57|0.4|11.9|0.1|3.1|10|180|1 Birne
Orange|Obst|47|0.9|9.6|0.1|2.4|9|150|1 Orange
Mandarine|Obst|53|0.8|11.2|0.3|1.8|11|70|1 Mandarine
Grapefruit|Obst|42|0.8|9.4|0.1|1.6|7|250|1 Grapefruit
Zitrone|Obst|29|1.1|6.2|0.3|2.8|2.5|60|1 Zitrone
Erdbeeren|Obst|32|0.7|5.7|0.3|2|4.9|150|1 Schale
Himbeeren|Obst|52|1.2|5.5|0.7|6.5|4.4|125|1 Schale
Heidelbeeren|Obst|57|0.7|11.6|0.3|2.4|10|125|1 Schale
Brombeeren|Obst|43|1.4|4.9|0.5|5.3|4.9|125|1 Schale
Johannisbeeren rot|Obst|56|1.4|9.7|0.2|4.3|7.4|100|
Kirschen|Obst|63|1.1|13.9|0.2|2.1|13|150|1 Handvoll
Weintrauben|Obst|69|0.7|18|0.2|0.9|16|150|1 Schale
Wassermelone|Obst|30|0.6|7.6|0.2|0.4|6.2|300|1 Stück
Honigmelone|Obst|36|0.5|9.1|0.1|0.8|8.1|200|1 Stück
Ananas|Obst|50|0.5|11.6|0.1|1.4|10|150|1 Portion
Mango|Obst|60|0.8|15|0.4|1.6|14|200|1 Mango
Kiwi|Obst|61|1.1|12|0.5|3|9|75|1 Kiwi
Pfirsich|Obst|39|0.9|8.5|0.3|1.5|8.4|150|1 Pfirsich
Nektarine|Obst|44|1.1|9.3|0.3|1.7|7.9|140|1 Nektarine
Aprikose|Obst|48|1.4|11|0.4|2|9.2|35|1 Aprikose
Pflaume|Obst|46|0.7|11|0.3|1.4|9.9|30|1 Pflaume
Granatapfel|Obst|83|1.7|15|1.2|4|14|100|
Avocado|Obst|160|2|1.8|15|6.7|0.7|150|1 Avocado
Feige frisch|Obst|74|0.8|16.1|0.3|2.9|16|50|1 Feige
Datteln getrocknet|Trockenobst|282|2.5|67|0.4|8|63|8|1 Dattel
Rosinen|Trockenobst|299|3.1|75.3|0.5|3.7|59|30|1 Handvoll
Aprikosen getrocknet|Trockenobst|241|3.4|55.7|0.5|7.3|53|30|
Pflaumen getrocknet|Trockenobst|240|2.2|56.9|0.4|7.1|38|30|
Cranberries getrocknet|Trockenobst|308|0.2|77.7|1.4|5.3|65|30|
Apfelmus ungesüßt|Obst|42|0.2|9.9|0.1|1.1|9.4|100|
Tomate|Gemüse|18|0.9|2.7|0.2|1.2|2.6|120|1 Tomate
Cherrytomaten|Gemüse|18|0.9|2.7|0.2|1.2|2.6|100|
Gurke|Gemüse|15|0.7|3.6|0.1|0.5|1.7|100|
Paprika rot|Gemüse|31|1|6|0.3|2.1|4.2|150|1 Paprika
Paprika grün|Gemüse|20|0.9|2.9|0.2|1.7|2.4|150|1 Paprika
Karotte|Gemüse|41|0.9|6.8|0.2|2.8|4.7|80|1 Karotte
Brokkoli|Gemüse|34|2.8|4|0.4|2.6|1.7|150|1 Portion
Blumenkohl|Gemüse|25|1.9|3|0.3|2|1.9|150|1 Portion
Rosenkohl|Gemüse|43|3.4|5.2|0.3|3.8|2.2|150|
Grünkohl|Gemüse|49|4.3|5.2|0.9|3.6|2.3|150|
Weißkohl|Gemüse|25|1.3|3.3|0.1|2.5|3.2|150|
Rotkohl|Gemüse|31|1.4|5.3|0.2|2.1|3.8|150|
Sauerkraut|Gemüse|19|0.9|4.3|0.1|2.9|1.8|150|
Spinat|Gemüse|23|2.9|1.4|0.4|2.2|0.4|100|
Feldsalat|Gemüse|21|2|2.1|0.4|1.5|0.5|50|
Kopfsalat|Gemüse|15|1.4|1.6|0.2|1.3|0.8|50|
Eisbergsalat|Gemüse|14|0.9|3|0.1|1.2|2|50|
Rucola|Gemüse|25|2.6|2.1|0.7|1.6|2|30|
Zucchini|Gemüse|17|1.2|3.1|0.3|1|2.5|200|1 Zucchini
Aubergine|Gemüse|25|1|5.9|0.2|3|3.5|250|1 Aubergine
Zwiebel|Gemüse|40|1.1|7.6|0.1|1.7|4.2|80|1 Zwiebel
Knoblauch|Gemüse|149|6.4|30.9|0.5|2.1|1|4|1 Zehe
Lauch|Gemüse|61|1.5|12.2|0.3|1.8|3.9|100|
Frühlingszwiebeln|Gemüse|32|1.8|4.7|0.2|2.6|2.3|15|
Champignons|Gemüse|22|3.1|2.3|0.3|1|2|100|
Pilze gemischt|Gemüse|28|2.5|2.5|0.4|2|1.5|100|
Erbsen grün|Gemüse|81|5.4|8.3|0.4|5.7|5.7|100|
Grüne Bohnen|Gemüse|31|1.8|4.3|0.2|2.7|3.3|150|
Mais (Dose)|Gemüse|86|3.3|17|1.4|2|3.2|80|
Kürbis Hokkaido|Gemüse|40|1.7|5.8|0.6|2.5|3|200|
Süßkartoffel|Gemüse|86|1.6|17|0.1|3|4.2|200|1 Süßkartoffel
Kartoffeln gekocht|Beilagen|87|1.9|18.2|0.1|1.8|0.9|200|1 Portion
Kartoffeln roh|Gemüse|77|2|14.8|0.1|2.2|0.8|200|
Rote Bete|Gemüse|43|1.6|6.8|0.2|2.8|6.8|100|
Sellerie (Stange)|Gemüse|16|0.7|1.4|0.2|1.6|1.3|40|1 Stange
Spargel weiß|Gemüse|18|1.9|2|0.1|1.5|1.8|250|
Spargel grün|Gemüse|20|2.2|3.9|0.1|2.1|1.9|200|
Radieschen|Gemüse|16|0.7|3.4|0.1|1.6|1.9|50|
Kohlrabi|Gemüse|27|1.7|2.6|0.1|3.6|2.6|150|
Fenchel|Gemüse|31|1.2|4.2|0.2|3.1|3.9|150|
Oliven grün|Gemüse|145|1|0.5|15|3.3|0.5|30|
Oliven schwarz|Gemüse|115|0.8|2.8|11|3.2|0|30|
Essiggurken|Gemüse|12|0.5|1.3|0.2|1|1.3|50|
Tomaten passiert|Gemüse|32|1.4|4.5|0.2|1.5|4|100|
Tomatenmark|Gemüse|82|4.3|14.9|0.5|4.1|12|20|1 EL
Haferflocken|Getreide|372|13.5|59|7|10|1|50|1 Portion
Müsli ungesüßt|Getreide|360|10|62|6|8|12|50|1 Portion
Cornflakes|Getreide|378|7|84|0.9|3.3|8|30|1 Portion
Granola|Getreide|471|10|59|20|5|25|50|1 Portion
Reis weiß roh|Getreide|360|6.7|79|0.6|1.3|0.1|75|1 Portion roh
Reis weiß gekocht|Beilagen|130|2.7|28|0.3|0.4|0.1|200|1 Portion
Vollkornreis roh|Getreide|362|7.5|76|2.7|3.4|0.9|75|
Vollkornreis gekocht|Beilagen|123|2.7|24.4|1|1.6|0.2|200|
Basmatireis gekocht|Beilagen|121|3.5|25|0.4|0.4|0|200|
Nudeln roh|Getreide|359|12.5|72|1.5|3|3|100|1 Portion roh
Nudeln gekocht|Beilagen|158|5.8|31|0.9|1.8|0.6|250|1 Portion
Vollkornnudeln roh|Getreide|348|14|65|2.5|9|3|100|
Vollkornnudeln gekocht|Beilagen|149|6|26.1|1.7|3.9|0.8|250|
Couscous roh|Getreide|376|12.8|77|0.6|5|0|75|
Couscous gekocht|Beilagen|112|3.8|23|0.2|1.4|0.1|200|
Bulgur roh|Getreide|342|12.3|63.5|1.3|12.5|0.4|75|
Quinoa roh|Getreide|368|14|57|6.1|7|0|75|
Quinoa gekocht|Beilagen|120|4.4|18.2|1.9|2.8|0.9|185|
Hirse roh|Getreide|378|11|64.5|4.2|8.5|1.7|75|
Buchweizen roh|Getreide|343|13|62|3.4|10|0|75|
Weizenmehl Type 405|Getreide|364|10|76|1|2.7|0.3|100|
Vollkornmehl|Getreide|340|13|61.3|2.5|10.7|0.4|100|
Grieß|Getreide|360|12.7|73|1.1|3.9|0|50|
Toastbrot|Brot|265|9|49|3.2|2.7|5|28|1 Scheibe
Vollkorntoast|Brot|247|13|34|3.4|7|6|30|1 Scheibe
Weizenbrötchen (Semmel, Schrippe)|Brot|276|9.4|54|1.9|3|3|55|1 Brötchen
Vollkornbrötchen|Brot|250|10|37|3.5|7|3|60|1 Brötchen
Mischbrot|Brot|228|6.5|46|1.3|5|2|50|1 Scheibe
Vollkornbrot|Brot|214|7|39|1.6|8|2|50|1 Scheibe
Roggenbrot|Brot|224|6.5|45|1.2|7|2|50|1 Scheibe
Pumpernickel|Brot|190|5|38|1|9|2|40|1 Scheibe
Baguette|Brot|272|9|52.6|1.8|2.4|3|60|1 Stück
Laugenbrezel|Brot|270|8|53|2|2|1|80|1 Brezel
Croissant|Brot|406|8.2|43.4|21|2.6|11|60|1 Croissant
Knäckebrot|Brot|366|9|69|3|16|2|10|1 Scheibe
Reiswaffel|Brot|387|8|81|2.8|4|0.8|8|1 Waffel
Tortilla Weizen|Brot|306|8|46.5|8|3.5|2|40|1 Wrap
Fladenbrot|Brot|275|9|55|1.2|2.2|1|100|
Vollmilch 3,5%|Milchprodukte|64|3.3|4.8|3.5|0|4.8|250|1 Glas
Milch 1,5%|Milchprodukte|47|3.4|4.9|1.5|0|4.9|250|1 Glas
Magermilch|Milchprodukte|35|3.4|5|0.1|0|5|250|1 Glas
Hafermilch|Milchprodukte|46|0.8|6.7|1.5|0.8|4|250|1 Glas
Sojamilch ungesüßt|Milchprodukte|33|3.3|0.6|1.8|0.5|0.3|250|1 Glas
Mandelmilch ungesüßt|Milchprodukte|15|0.5|0.3|1.1|0.3|0|250|1 Glas
Joghurt 3,5%|Milchprodukte|61|3.5|4|3.5|0|4|150|1 Becher
Joghurt 1,5%|Milchprodukte|47|3.8|4.5|1.5|0|4.5|150|1 Becher
Griechischer Joghurt 10%|Milchprodukte|133|5|4|10|0|4|150|
Skyr|Milchprodukte|63|11|4|0.2|0|4|150|1 Portion
Magerquark|Milchprodukte|67|12|4|0.3|0|4|250|1 Packung
Quark 20%|Milchprodukte|109|11|3|5|0|3|250|
Hüttenkäse|Milchprodukte|98|11|3.4|4.3|0|2.7|200|1 Becher
Buttermilch|Milchprodukte|37|3.3|4|0.5|0|4|250|1 Glas
Kefir|Milchprodukte|55|3.3|4|3|0|4|250|1 Glas
Sahne 30%|Milchprodukte|292|2.4|3.2|30|0|3.2|30|
Saure Sahne|Milchprodukte|115|3|4|10|0|4|30|
Crème fraîche|Milchprodukte|292|2.4|2.8|30|0|2.8|30|
Gouda|Käse|356|25|2.2|27|0|2.2|30|1 Scheibe
Emmentaler|Käse|380|28|0|30|0|0|30|1 Scheibe
Edamer|Käse|357|25|1.4|28|0|1.4|30|1 Scheibe
Mozzarella|Käse|254|18|1|19|0|1|125|1 Kugel
Mozzarella light|Käse|165|19|1|9|0|1|125|1 Kugel
Feta|Käse|264|14|4|21|0|4|50|
Parmesan|Käse|431|38|4|29|0|0.9|10|1 EL
Camembert|Käse|300|20|0.5|24|0|0.5|30|
Frischkäse|Käse|342|6|4|34|0|3.2|30|
Frischkäse light|Käse|150|8|5|11|0|4|30|
Hirtenkäse|Käse|250|17|1|20|0|1|50|
Harzer Käse|Käse|117|28|0|0.7|0|0|50|
Halloumi|Käse|321|21|2|25|0|2|50|
Butter|Fette|717|0.9|0.1|81|0|0.1|10|1 Portion
Margarine|Fette|717|0.2|0.7|80|0|0|10|
Olivenöl|Fette|884|0|0|100|0|0|10|1 EL
Rapsöl|Fette|884|0|0|100|0|0|10|1 EL
Sonnenblumenöl|Fette|884|0|0|100|0|0|10|1 EL
Kokosöl|Fette|862|0|0|100|0|0|10|1 EL
Mayonnaise|Fette|680|1|0.6|75|0|0.6|15|1 EL
Ei|Eier|143|12.6|0.7|9.5|0|0.4|60|1 Ei (M)
Eiweiß|Eier|52|10.9|0.7|0.2|0|0.7|33|1 Eiweiß
Eigelb|Eier|322|16|3.6|27|0|0.6|17|1 Eigelb
Rührei|Eier|149|10|1.6|11|0|1.4|120|
Hähnchenbrust roh|Fleisch|110|23|0|1.2|0|0|150|1 Filet
Hähnchenbrust gebraten|Fleisch|165|31|0|3.6|0|0|150|1 Filet
Hähnchenschenkel|Fleisch|177|19|0|11|0|0|150|
Putenbrust roh|Fleisch|104|24|0|1|0|0|150|
Putenbrust Aufschnitt|Wurst|104|20|1|2|0|1|20|1 Scheibe
Rinderhack|Fleisch|254|17|0|20|0|0|125|
Rinderhack mager (5%)|Fleisch|137|21|0|5|0|0|125|
Gemischtes Hack|Fleisch|260|18|0|21|0|0|125|
Rindersteak|Fleisch|180|26|0|8.5|0|0|200|1 Steak
Rinderfilet|Fleisch|143|22|0|6|0|0|180|
Schweinefilet|Fleisch|122|21|0|4|0|0|150|
Schweineschnitzel|Fleisch|125|22|0|4|0|0|150|
Schweinenacken|Fleisch|220|18|0|16|0|0|150|
Lammfleisch|Fleisch|282|17|0|23|0|0|150|
Speck|Wurst|541|37|1.4|42|0|0|30|
Kochschinken|Wurst|108|19|1|3|0|1|20|1 Scheibe
Schinken roh|Wurst|250|26|0|16|0|0|20|1 Scheibe
Salami|Wurst|380|22|1|32|0|1|10|1 Scheibe
Wiener Würstchen|Wurst|260|13|1|23|0|1|50|1 Würstchen
Bratwurst|Wurst|300|13|1|27|0|0.5|100|1 Bratwurst
Leberwurst|Wurst|326|14|2|29|0|1|20|
Fleischwurst|Wurst|285|12|1|26|0|0.5|30|
Lachs|Fisch|208|20|0|13|0|0|125|1 Filet
Räucherlachs|Fisch|117|18|0|4.3|0|0|50|
Thunfisch (Dose, Wasser)|Fisch|116|26|0|1|0|0|130|1 Dose
Thunfisch (Dose, Öl)|Fisch|198|29|0|8|0|0|130|1 Dose
Kabeljau|Fisch|82|18|0|0.7|0|0|150|
Seelachs|Fisch|92|19|0|1|0|0|150|
Forelle|Fisch|119|20|0|3.5|0|0|150|
Hering|Fisch|158|18|0|9|0|0|100|
Makrele|Fisch|205|19|0|14|0|0|100|
Garnelen|Fisch|85|20|0|0.5|0|0|100|
Fischstäbchen|Fisch|220|12|19|10|1|1|30|1 Stäbchen
Sardinen in Öl|Fisch|208|25|0|11|0|0|90|
Linsen roh|Hülsenfrüchte|352|25|49|1.1|11|2|60|
Linsen gekocht|Hülsenfrüchte|116|9|12.1|0.4|7.9|1.8|200|
Rote Linsen roh|Hülsenfrüchte|358|24|52|2.2|11|2|60|
Kichererbsen gekocht|Hülsenfrüchte|164|8.9|19.4|2.6|7.6|4.8|150|
Kidneybohnen gekocht|Hülsenfrüchte|127|8.7|16.6|0.5|6.4|0.3|150|
Weiße Bohnen gekocht|Hülsenfrüchte|139|9.7|18.7|0.4|6.3|0.3|150|
Schwarze Bohnen gekocht|Hülsenfrüchte|132|8.9|15.3|0.5|8.7|0.3|150|
Edamame|Hülsenfrüchte|121|12|4|5|5|2|100|
Tofu natur|Hülsenfrüchte|144|15|0.7|8.7|2.3|0.6|100|
Räuchertofu|Hülsenfrüchte|170|17|2|10|2|1|100|
Tempeh|Hülsenfrüchte|192|20|7.6|11|0|0|100|
Hummus|Hülsenfrüchte|166|7.9|8|9.6|6|0.3|50|
Sojageschnetzeltes trocken|Hülsenfrüchte|330|50|20|1.5|18|8|50|
Mandeln|Nüsse|579|21|9.5|50|12.5|4.4|30|1 Handvoll
Walnüsse|Nüsse|654|15|7.3|65|6.7|2.6|30|1 Handvoll
Haselnüsse|Nüsse|628|15|7.3|61|9.7|4.3|30|1 Handvoll
Cashewkerne|Nüsse|553|18|26.7|44|3.3|5.9|30|1 Handvoll
Erdnüsse|Nüsse|567|26|7.5|49|8.5|4|30|1 Handvoll
Erdnüsse geröstet gesalzen|Nüsse|599|28|7|52|8|4|30|
Pistazien|Nüsse|560|20|17.4|45|10.6|7.7|30|
Paranüsse|Nüsse|659|14|4.5|67|7.5|2.3|30|
Macadamia|Nüsse|718|7.9|5.4|76|8.6|4.6|30|
Erdnussbutter|Nüsse|588|25|14|50|6|9|15|1 EL
Mandelmus|Nüsse|614|21|9|56|10|4.4|15|1 EL
Chiasamen|Nüsse|486|17|8|31|34|0|15|1 EL
Leinsamen|Nüsse|534|18|2|42|27|1.6|10|1 EL
Sonnenblumenkerne|Nüsse|584|21|11.4|51|8.6|2.6|20|
Kürbiskerne|Nüsse|559|30|5|49|6|1.4|20|
Sesam|Nüsse|573|18|11|50|12|0.3|10|
Kokosraspeln|Nüsse|660|6.9|8|65|16|7.4|10|
Zucker|Süßes|387|0|100|0|0|100|5|1 TL
Honig|Süßes|304|0.3|82|0|0.2|82|20|1 EL
Ahornsirup|Süßes|260|0|67|0.1|0|60|20|1 EL
Marmelade|Süßes|250|0.4|61|0.1|1|50|20|1 EL
Nuss-Nougat-Creme|Süßes|539|6.3|57|31|3.4|56|15|1 EL
Vollmilchschokolade|Süßes|535|7.7|55.6|30|3.4|52|25|1 Riegel
Zartbitterschokolade 70%|Süßes|598|7.8|35|43|11|24|25|
Gummibärchen|Süßes|343|6.9|77|0.1|0|46|25|1 Handvoll
Kekse (Butterkeks)|Süßes|440|7.5|72|12|2.5|23|8|1 Keks
Schokoladenkekse|Süßes|490|5.5|62|23|3|33|12|1 Keks
Croissant mit Schokolade|Süßes|420|7|45.5|22|2.5|17|70|
Muffin|Süßes|377|5|51.5|16|1.5|30|80|1 Muffin
Donut|Süßes|421|5|48.7|23|1.3|22|60|1 Donut
Käsekuchen|Süßes|260|7|23|15|0.3|17|120|1 Stück
Apfelstrudel|Süßes|274|3|39|11|2|20|120|1 Stück
Vanilleeis|Süßes|207|3.5|24|11|0.7|21|100|1 Kugel ≈ 60 g
Pudding Schoko|Süßes|112|3.3|18|3|0.5|14|125|1 Becher
Müsliriegel|Süßes|420|6|65|14|5|28|25|1 Riegel
Proteinriegel|Süßes|360|33|30|11|5|3|60|1 Riegel
Kartoffelchips|Snacks|536|7|48.6|35|4.4|0.4|30|1 Handvoll
Salzstangen|Snacks|380|10|78|2.5|3|2|30|
Popcorn gesalzen|Snacks|500|9|45|28|10|1|30|
Tortillachips|Snacks|489|7|58|23|5|1|30|
Studentenfutter|Snacks|480|13|39|28|6|30|30|1 Handvoll
Proteinpulver Whey|Supplemente|380|78|7|5|0|5|30|1 Messlöffel
Proteinpulver vegan|Supplemente|380|75|3|6|5|2|30|1 Messlöffel
Kreatin|Supplemente|0|0|0|0|0|0|5|
Wasser|Getränke|0|0|0|0|0|0|250|1 Glas
Kaffee schwarz|Getränke|2|0.1|0|0|0|0|200|1 Tasse
Cappuccino|Getränke|35|2|3|1.8|0|3|200|1 Tasse
Latte Macchiato|Getränke|48|2.6|3.8|2.5|0|3.8|300|1 Glas
Tee ungesüßt|Getränke|1|0|0.2|0|0|0|250|1 Tasse
Orangensaft|Getränke|45|0.7|10|0.2|0.2|8.4|250|1 Glas
Apfelsaft|Getränke|46|0.1|11|0.1|0.2|10|250|1 Glas
Apfelschorle|Getränke|24|0|5.5|0|0|5.5|330|1 Glas
Cola|Getränke|42|0|10.6|0|0|10.6|330|1 Dose
Cola Zero|Getränke|0.3|0|0|0|0|0|330|1 Dose
Limonade|Getränke|40|0|10|0|0|10|330|
Eistee|Getränke|30|0|7.5|0|0|7.5|330|
Energy Drink|Getränke|45|0|11|0|0|11|250|1 Dose
Bier (Pils)|Getränke|42|0.5|3|0|0|0|500|1 Flasche 0,5 l
Bier alkoholfrei|Getränke|26|0.4|5.5|0|0|3|500|1 Flasche 0,5 l
Weißwein trocken|Getränke|82|0.1|2.6|0|0|1|200|1 Glas
Rotwein trocken|Getränke|85|0.1|2.6|0|0|0.6|200|1 Glas
Sekt|Getränke|80|0.2|3|0|0|2|100|1 Glas
Smoothie Frucht|Getränke|55|0.6|12|0.2|1.2|10|250|
Ketchup|Saucen|112|1.2|26|0.1|0.3|22|15|1 EL
Senf|Saucen|66|4|2|3.3|3.3|0.9|10|1 TL
Sojasauce|Saucen|53|8|4.9|0.6|0.8|0.4|15|1 EL
Pesto Genovese|Saucen|480|5|6|48|2|2|30|
Tomatensauce (Fertig)|Saucen|50|1.5|6.5|1.2|1.5|6|125|
Balsamico|Saucen|88|0.5|17|0|0|15|10|1 EL
Salatdressing (Joghurt)|Saucen|150|1.5|8|12|0|6|30|
BBQ-Sauce|Saucen|172|0.8|41|0.6|0.9|33|20|
Bratensoße|Saucen|50|1.5|7|1.5|0|1|60|
Pizza Margherita|Gerichte|250|10|29|9.5|2|3.5|350|1 Pizza (halb ≈ 175 g)
Pizza Salami|Gerichte|275|11|27|13|2|3|350|
Tiefkühlpizza|Gerichte|240|10|28|9|2|3|350|1 Pizza
Spaghetti Bolognese|Gerichte|145|7.5|17|5|1.5|2.5|400|1 Teller
Spaghetti Carbonara|Gerichte|210|9|21|10|1|1|400|1 Teller
Lasagne|Gerichte|165|9|12.8|8|1.2|3|350|1 Portion
Nudelsalat|Gerichte|200|4|18.5|12|1.5|3|200|
Kartoffelsalat (Mayo)|Gerichte|170|2.5|11.5|12|1.5|2|200|
Kartoffelsalat (Essig-Öl)|Gerichte|110|2|13.5|5|1.5|1.5|200|
Bratkartoffeln|Gerichte|150|2.5|18|7|2|0.5|250|
Pommes frites|Gerichte|312|3.4|37.2|15|3.8|0.3|150|1 Portion
Kartoffelpüree|Gerichte|88|2|11.8|3.2|1.2|1.5|200|
Kroketten|Gerichte|210|3|28|9|2.5|1|120|
Wiener Schnitzel|Gerichte|235|17|13|13|0.6|0.5|180|1 Schnitzel
Currywurst mit Soße|Gerichte|230|10|10|17|0.5|8|200|
Döner Kebab|Gerichte|215|11|18.5|10|1.5|2.5|350|1 Döner
Falafel|Gerichte|333|13|27|18|5|1|100|
Hamburger|Gerichte|254|13|26.5|10|1.5|5|130|1 Burger
Cheeseburger|Gerichte|263|14|24.5|12|1.5|6|140|1 Burger
Chicken Nuggets|Gerichte|296|15|16|19|1|0.5|100|ca. 6 Stück
Sushi Maki (Lachs)|Gerichte|150|5.8|28|1.5|0.8|5|25|1 Stück
Chili con Carne|Gerichte|110|8|5.5|4.5|3.5|2.5|400|1 Teller
Gulasch|Gerichte|120|13|4|6|0.5|2|300|
Hühnerfrikassee|Gerichte|130|11|5|7|0.5|1|300|
Rinderroulade|Gerichte|170|20|3|9|0.5|1.5|200|
Frikadelle|Gerichte|245|15|9|17|0.5|1|100|1 Frikadelle
Käsespätzle|Gerichte|230|10|21.8|11|1.2|1|350|
Maultaschen|Gerichte|190|8|25|6|1.5|1.5|200|
Gemüsepfanne|Gerichte|70|2.5|5.5|3|2.5|4|300|
Gemüsecurry mit Kokosmilch|Gerichte|105|2.5|5.5|7|2.5|3.5|350|
Hähnchencurry|Gerichte|130|11|4|7.5|1|2.5|350|
Gebratener Reis|Gerichte|170|5|25|5.5|1|1|300|
Gebratene Nudeln|Gerichte|175|6|22.5|6|1.5|2|300|
Rührei mit Speck|Gerichte|215|14|1|17|0|0.8|150|
Omelett|Gerichte|154|11|0.6|12|0|0.4|150|
Pfannkuchen|Gerichte|227|6.4|28|10|0.9|5|80|1 Pfannkuchen
Waffel|Gerichte|291|7.9|31.6|14|1.4|7|75|1 Waffel
Porridge mit Milch|Gerichte|100|4|12.5|3|1.5|5|300|1 Schale
Linsensuppe|Gerichte|75|5|7|1.5|3|1.5|400|1 Teller
Tomatensuppe|Gerichte|45|1|7|1.5|0.8|4.5|300|1 Teller
Kartoffelsuppe|Gerichte|65|2|8|2.5|1|1|400|1 Teller
Hühnersuppe|Gerichte|40|3|4|1.3|0.3|0.5|400|1 Teller
Erbseneintopf|Gerichte|90|6|6.5|3|3.5|1.5|400|
Caesar Salad|Gerichte|130|7|4.5|9|1.5|1.5|250|
Griechischer Salat|Gerichte|105|3.5|3|8.5|1.5|2.5|250|
Gemischter Salat (ohne Dressing)|Gerichte|17|1.2|3|0.2|1.6|1.5|150|
Wrap mit Hähnchen|Gerichte|200|11|20|8|2|2|250|
Belegtes Brötchen (Käse)|Gerichte|280|12|30|12|2|2|100|
Belegtes Brötchen (Schinken)|Gerichte|240|12|31|7|2|2|100|
Bowl (Reis, Huhn, Gemüse)|Gerichte|140|9|15|4|2|2|450|1 Bowl
Burrito|Gerichte|190|8|23|7|3|1.5|300|
Tacos|Gerichte|226|9|17|12|3|1.5|80|1 Taco
Risotto|Gerichte|150|4|22|5|0.8|0.8|300|
Ratatouille|Gerichte|60|1.3|4|3.5|2|4|250|
Ofengemüse|Gerichte|85|1.8|6|4.5|3|4|300|
Leberkäse|Wurst|297|12|3|26|0|1|100|1 Scheibe
Weißwurst|Wurst|285|11|1|26|0|0.5|80|1 Weißwurst
Mortadella|Wurst|311|15|1|28|0|1|20|1 Scheibe
Putenwiener|Wurst|180|14|1|13|0|1|50|1 Würstchen
Chorizo|Wurst|455|24|2|38|0|1|20|
Hähnchenbrust Aufschnitt|Wurst|100|21|1|1.5|0|1|20|1 Scheibe
Rinderhüftsteak|Fleisch|136|23|0|4.5|0|0|200|1 Steak
Hähnchenflügel|Fleisch|203|18|0|14|0|0|100|
Hackbraten|Gerichte|210|15|7|14|0.5|1.5|150|1 Scheibe
Schweinebraten|Gerichte|200|25|1|11|0|0|150|1 Portion
Sauerbraten|Gerichte|160|22|6|5|0.5|4|200|
Kassler|Fleisch|160|21|0.5|8|0|0.5|150|
Döner Teller|Gerichte|180|12|14|8|1.5|2|450|1 Teller
Dürüm|Gerichte|220|11|20|10|2|2|350|1 Dürüm
Lahmacun|Gerichte|210|9|28|6|2|2|200|1 Stück
Flammkuchen|Gerichte|260|8|24.5|14|1.5|2|300|
Spätzle|Beilagen|155|5.5|26.5|2.2|1.5|0.5|200|1 Portion
Semmelknödel|Beilagen|190|6|33|3.5|2|2|120|1 Knödel
Kartoffelknödel|Beilagen|115|2|24|1|2|0.5|120|1 Knödel
Gnocchi|Beilagen|150|3.5|32|0.5|1.5|0.5|200|1 Portion
Schupfnudeln|Beilagen|170|4|33|2|2|0.5|200|
Reibekuchen|Gerichte|220|3|22|12|3|1|100|1 Stück
Rotkohl (Glas)|Gemüse|60|1.2|12|0.5|2|10|150|
Ofenkartoffel|Beilagen|93|2.5|18.8|0.1|2.2|1.2|250|1 Kartoffel
Kartoffelgratin|Gerichte|130|4|10|8|1|1.5|250|
Reis mit Gemüse|Gerichte|120|3|22|2|1.5|1.5|300|
Udon-Nudeln gekocht|Beilagen|105|2.6|21|0.4|1|0.3|200|
Reisnudeln gekocht|Beilagen|108|1.8|24|0.2|1|0|200|
Glasnudeln gekocht|Beilagen|90|0.1|22|0.1|0.5|0|150|
Ramen (Instant)|Gerichte|440|9|57.5|18|2.5|2|80|1 Packung
Pho|Gerichte|60|4.5|7|1.5|0.5|0.8|500|1 Schale
Pad Thai|Gerichte|175|8|20.5|6|1.5|5|350|
Sushi Nigiri (Lachs)|Gerichte|170|8|25|3.5|0.3|5|35|1 Stück
Poke Bowl|Gerichte|140|8|16|4|2|3|450|1 Bowl
Butter Chicken|Gerichte|150|11|4|9.5|1|3|350|
Paella|Gerichte|155|8|20|4.5|1|1|350|
Shakshuka|Gerichte|90|5.5|4.5|5|1.5|4|300|
Moussaka|Gerichte|140|7|7|8.5|2|3.5|350|
Gyros|Gerichte|230|19|3|16|0.5|1|200|
Zaziki|Saucen|110|4|4|8.5|0.3|3.5|50|
Tahini|Nüsse|595|17|12|54|9|0.5|15|1 EL
Guacamole|Saucen|155|2|2.5|13|6|1|50|
Salsa|Saucen|36|1.5|5.2|0.2|1.8|4|50|
Aioli|Saucen|640|1|3|70|0|1|15|1 EL
Remoulade|Saucen|500|1|8|52|0|6|20|
Hollandaise|Saucen|490|3|5|51|0|1.5|30|
Currysauce|Saucen|110|1|19|3|1|17|30|
Süß-sauer-Sauce|Saucen|150|0.4|36|0.2|0.4|30|30|
Ajvar|Saucen|80|1.4|9|4|2|7|30|
Kräuterbutter|Fette|630|1|2|69|0|1|10|
Ghee|Fette|900|0|0|100|0|0|10|1 EL
Leinöl|Fette|884|0|0|100|0|0|10|1 EL
Rinderbrühe|Getränke|5|0.6|0.2|0.2|0|0|250|1 Tasse
Gemüsebrühe|Getränke|6|0.3|1|0.1|0|0.5|250|1 Tasse
Proteinshake mit Milch|Getränke|85|10|5.5|2.5|0|5.5|330|1 Shake
Protein-Pudding|Milchprodukte|80|10|6|1.5|0.5|4|200|1 Becher
Protein-Joghurt|Milchprodukte|60|10|4|0.2|0|4|200|1 Becher
Skyr Vanille|Milchprodukte|75|9|8|0.2|0|8|150|
Fruchtjoghurt|Milchprodukte|95|3.2|14|2.8|0.2|13|150|1 Becher
Grießpudding|Milchprodukte|105|3.5|16|3|0.2|10|150|1 Becher
Milchreis|Milchprodukte|115|3.3|19|2.8|0.3|9|200|1 Becher
Kakao (Milch)|Getränke|80|3.5|10|3|0.5|9.5|250|1 Tasse
Trinkschokolade Pulver|Süßes|380|5|80|3|6|75|15|1 EL
Ayran|Milchprodukte|35|1.7|2.6|1.8|0|2.6|250|1 Glas
Burrata|Käse|330|17|1|29|0|1|125|1 Kugel
Ricotta|Käse|174|11|3|13|0|0.3|50|
Mascarpone|Käse|429|4.6|4|44|0|3.5|30|
Bergkäse|Käse|400|29|0|32|0|0|30|1 Scheibe
Butterkäse|Käse|340|21|0|28|0|0|30|1 Scheibe
Scheibenkäse light|Käse|260|30|0|16|0|0|25|1 Scheibe
Schmelzkäse|Käse|260|11|6|21|0|5|20|1 Ecke
Grillkäse|Käse|320|21|1|26|0|1|100|
Veganer Käse|Käse|280|1|21|22|0|0|25|1 Scheibe
Tofu-Würstchen|Hülsenfrüchte|220|16|3|15|2|1|50|
Vegane Burger-Patty|Hülsenfrüchte|230|17|6|15|3|1|113|1 Patty
Seitan|Hülsenfrüchte|370|75|14|1.9|0.6|0|100|
Erbsenprotein-Hack|Hülsenfrüchte|200|17|4|12|3|0.5|125|
Haferkleie|Getreide|360|17|51|7|15|1.5|30|
Dinkelflocken|Getreide|355|13|64|2.5|9|1.5|50|
Puffreis|Getreide|380|7|84|1|1.5|0.5|20|
Schokomüsli|Getreide|430|8.5|65|14|7|20|50|1 Portion
Overnight Oats|Gerichte|130|5|15.5|4|2.5|6|300|1 Glas
Brezelbrötchen|Brot|265|9|51|2.5|2.5|1|80|1 Stück
Dinkelbrot|Brot|240|8|44|2|5|2|50|1 Scheibe
Körnerbrötchen|Brot|285|11|42|7|6|2|70|1 Brötchen
Ciabatta|Brot|271|9|51|3|2.3|2|80|
Bagel|Brot|257|10|50|1.5|2.2|5|90|1 Bagel
Burger-Brötchen|Brot|280|9|49|5|2.4|6|60|1 Brötchen
Pita|Brot|275|9|56|1.2|2.2|1.3|60|1 Pita
Hefezopf|Süßes|330|8|52|9|2|14|50|1 Scheibe
Berliner|Süßes|370|6|47|17|1.5|17|80|1 Berliner
Franzbrötchen|Süßes|400|6|48|20|1.5|18|90|1 Stück
Streuselkuchen|Süßes|390|5|50.7|18|1.3|25|100|1 Stück
Schwarzwälder Kirschtorte|Süßes|260|4|28|14|1|20|120|1 Stück
Marmorkuchen|Süßes|400|6|50|19|1.2|28|70|1 Stück
Brownie|Süßes|466|6|47.5|27|2.5|36|60|1 Brownie
Tiramisu|Süßes|280|5|28|16|0.5|22|120|1 Portion
Lebkuchen|Süßes|380|5|72|7|3|45|25|1 Stück
Spekulatius|Süßes|480|6|70|19|2|32|10|1 Keks
Marzipan|Süßes|470|8|51|24|5|50|25|
Schokoriegel (Snickers-Typ)|Süßes|488|8.6|57.7|24|2.3|50|50|1 Riegel
Schokoriegel Waffel (KitKat-Typ)|Süßes|518|6.5|61|27|2|48|42|1 Riegel
Fruchtgummi vegan|Süßes|330|0.5|80|0.2|0.5|50|25|
Lakritz|Süßes|375|3.5|83|2|1|40|25|
Eis am Stiel (Schoko)|Süßes|290|3.5|26|19|1|24|70|1 Stück
Sorbet|Süßes|130|0.3|32|0|0.5|28|100|1 Kugel
Frozen Joghurt|Süßes|160|4|30|3|0|26|100|
Erdnussflips|Snacks|550|14|48|32|4|2|30|
Reiscracker|Snacks|390|7|83|2|1|2|25|
Gemüsechips|Snacks|500|4|45|30|10|20|30|
Beef Jerky|Snacks|300|50|12|5|0|10|25|1 Packung
Edamame geröstet|Snacks|420|40|15|15|15|3|30|
Proteinchips|Snacks|420|40|30|13|5|3|30|1 Tüte
Nussmix ungesalzen|Nüsse|610|19|7|52|8|4|30|1 Handvoll
Pekannüsse|Nüsse|691|9|4.4|72|9.6|4|30|
Pinienkerne|Nüsse|673|14|9.3|68|3.7|3.6|10|
Hanfsamen|Nüsse|553|32|5|49|4|1.5|15|1 EL
Mango getrocknet|Trockenobst|320|2.5|75.5|1|2.5|66|30|
Bananenchips|Trockenobst|519|2.3|50.3|34|7.7|35|30|
Physalis|Obst|53|1.9|10|0.7|1|0|50|
Litschi|Obst|66|0.8|15.7|0.4|1.3|15|100|
Papaya|Obst|43|0.5|9.3|0.3|1.7|8|150|
Maracuja|Obst|97|2.2|13|0.7|10|11|20|1 Frucht
Clementine|Obst|47|0.9|10.3|0.2|1.7|9|75|1 Clementine
Rhabarber|Gemüse|21|0.9|2.7|0.2|1.8|1.1|100|
Pak Choi|Gemüse|13|1.5|1.2|0.2|1|1.2|150|
Chinakohl|Gemüse|16|1.2|2|0.2|1.2|1.4|150|
Wirsing|Gemüse|27|2|2.9|0.1|3.1|2.3|150|
Pastinake|Gemüse|75|1.2|13.1|0.3|4.9|4.8|150|
Steckrübe|Gemüse|37|1.1|6.3|0.2|2.3|4.5|150|
Topinambur|Gemüse|73|2|15.4|0|1.6|9.6|100|
Artischockenherzen|Gemüse|47|3.3|4.6|0.2|5.4|1|100|
Kapern|Gemüse|23|2.4|1.7|0.9|3.2|0.4|10|
Getrocknete Tomaten in Öl|Gemüse|213|5|17.2|14|5.8|15|20|
Jalapeños|Gemüse|29|0.9|6.5|0.4|2.8|4|20|
Kimchi|Gemüse|23|1.1|2.4|0.5|1.6|1.1|100|
Sojasprossen|Gemüse|30|3|4.1|0.2|1.8|4|100|
Algen (Nori)|Gemüse|35|5.8|5.1|0.3|0.3|0.5|3|1 Blatt
Kokosmilch|Fette|197|2|2.8|21|0|2|100|
Kokosmilch light|Fette|73|0.7|1.8|7|0|1.5|100|
Mehrkornbrötchen|Brot|265|10|39|5|6|2|65|1 Brötchen
Sandwich Thunfisch|Gerichte|230|11|22|10|2|2.5|180|1 Sandwich
Kartoffelsuppe mit Würstchen|Gerichte|95|4|8|5|1|1|400|1 Teller
Gulaschsuppe|Gerichte|65|5|5|3|0.8|1.5|400|1 Teller
Minestrone|Gerichte|40|1.8|4.5|1|1.5|2|400|1 Teller
Kürbissuppe|Gerichte|55|1|4.8|3|1.2|3|400|1 Teller
Linsen-Dal|Gerichte|120|6|11|4|4|2|350|
Falafel-Wrap|Gerichte|230|7|25|10|4|3|300|1 Wrap
Quarkbällchen|Süßes|370|7|44|18|1|18|25|1 Stück
Käsebrötchen überbacken|Gerichte|300|12|32|13|2|2|90|1 Brötchen
Fischbrötchen (Matjes)|Gerichte|255|10|20.5|14|1.5|3|150|1 Brötchen
Backfisch|Gerichte|230|14|14|13|0.8|0.8|150|
Lachsfilet gebraten|Fisch|206|22|0|13|0|0|125|1 Filet
Matjes|Fisch|260|16|0|22|0|0|50|1 Filet
Tintenfischringe frittiert|Fisch|215|12|16|11|1|0.5|100|
Miesmuscheln|Fisch|86|12|3.7|2.2|0|0|200|
Thunfischsteak|Fisch|130|28|0|1.3|0|0|150|
Zander|Fisch|84|19|0|0.7|0|0|150|
Tofu geräuchert Aufschnitt|Hülsenfrüchte|170|17|2|10|2|1|20|1 Scheibe
Weißweinschorle|Getränke|40|0|1.3|0|0|0.5|250|1 Glas
Radler|Getränke|39|0.3|6|0|0|5.5|500|1 Flasche 0,5 l
Weizenbier|Getränke|45|0.5|3.5|0|0|0|500|1 Flasche 0,5 l
Aperol Spritz|Getränke|90|0|9|0|0|8|200|1 Glas
Gin Tonic|Getränke|85|0|7|0|0|7|250|1 Glas
Wodka|Getränke|231|0|0|0|0|0|20|1 Shot
Spezi|Getränke|42|0|10.5|0|0|10.5|500|1 Flasche
Mate-Limonade|Getränke|26|0|6.5|0|0|6.5|500|1 Flasche
Iso-Drink|Getränke|25|0|6|0|0|5.5|500|1 Flasche
Kokoswasser|Getränke|19|0.7|2.6|0.2|1.1|2.6|330|
Gemüsesaft|Getränke|22|0.9|4|0.2|0.9|3|250|1 Glas
Multivitaminsaft|Getränke|50|0.3|11.5|0.1|0.2|11|250|1 Glas
Espresso|Getränke|2|0.1|0|0.2|0|0|30|1 Tasse
Flat White|Getränke|55|3|4.5|3|0|4.5|180|1 Tasse
Chai Latte|Getränke|70|2.5|11|2|0|10|300|
Matcha Latte|Getränke|50|2.6|6|1.8|0|5.5|300|
Pizza Tonno|Gerichte|240|12|26|9|2|3|350|1 Pizza
Pizza Hawaii|Gerichte|235|11|28|8|2|5|350|1 Pizza
Pizza Funghi|Gerichte|225|10|27|8|2|3|350|1 Pizza
Pizza Prosciutto|Gerichte|240|12|27|9|2|3|350|1 Pizza
Pizza Quattro Formaggi|Gerichte|285|13|26.5|14|1.5|3|350|1 Pizza
Penne Arrabbiata|Gerichte|130|4.5|22|2|2|3|400|1 Teller
Spaghetti Napoli|Gerichte|120|4|20|2|2|3|400|1 Teller
Spaghetti Aglio e Olio|Gerichte|200|5.5|28.5|7|1.5|1|350|1 Teller
Nudeln mit Pesto|Gerichte|240|7|27|11|2|1.5|350|1 Teller
Tortellini à la Panna|Gerichte|220|8|22|11|1|1.5|350|1 Teller
Schinkennudeln|Gerichte|180|9|18.8|7|1.2|1.5|350|1 Teller
Chicken Wings|Gerichte|260|22|4|17|0.2|2|150|ca. 6 Stück
Hot Dog|Gerichte|245|9|25|12|1|4|150|1 Hot Dog
Bratwurst im Brötchen|Gerichte|285|11|21|17|1|2.5|160|1 Brötchen
Leberkäsbrötchen|Gerichte|275|10|24|15|1.2|1.5|170|1 Brötchen
Pommes rot-weiß|Gerichte|330|3|36|19|3|3|200|1 Portion
Dönerbox|Gerichte|240|10|20|13|2|1.5|400|1 Box
Ćevapčići|Gerichte|250|17|2|20|0|0|150|ca. 5 Stück
Grillhähnchen|Gerichte|215|25|0|13|0|0|300|1 halbes Hähnchen
Jägerschnitzel|Gerichte|175|14|7|10|0.7|1.5|300|1 Portion
Cordon bleu|Gerichte|255|18|11|15|0.5|0.5|200|1 Stück
Pulled-Pork-Burger|Gerichte|235|12|25|9.5|1.5|7|250|1 Burger
Club Sandwich|Gerichte|235|12|18.5|12|1.5|3|250|1 Sandwich
Quiche Lorraine|Gerichte|290|10|17|20|0.8|1.5|150|1 Stück
Bauernfrühstück|Gerichte|165|7|10.5|10|1.5|1|350|1 Teller
Kartoffeln mit Quark|Gerichte|95|6|10.7|2.5|1.3|2|400|1 Teller
Kaiserschmarrn|Gerichte|230|6.5|30|9|1|14|250|1 Portion
Germknödel mit Vanillesoße|Gerichte|240|6|40|6|1.5|15|250|1 Knödel
Nasi Goreng|Gerichte|170|7|20.8|6|1.2|2|350|1 Teller
Hähnchen süß-sauer|Gerichte|175|9|19|6.5|1|9|350|1 Portion
Frühlingsrolle|Gerichte|230|5|25|12|2|2|80|1 Rolle
Gyoza|Gerichte|200|8|22.5|8|1.5|1.5|25|1 Stück
Chicken Tikka Masala|Gerichte|140|12|4|8|1|2.5|350|1 Portion
Bibimbap|Gerichte|135|6.5|17.5|3.8|1.5|2|450|1 Schale
Ramen (Restaurant)|Gerichte|85|4.5|10|3|0.8|1|600|1 Schale
Burrito Bowl|Gerichte|140|7|14.5|4.5|3.5|1.5|450|1 Bowl
Enchiladas|Gerichte|170|8.5|13|8.5|2|2.5|350|1 Portion
Pizza Diavola|Gerichte|260|11|27|11|2|3|380|1 Pizza
Pizza Quattro Stagioni|Gerichte|245|11|28|9.5|2|3|400|1 Pizza
Pizza Capricciosa|Gerichte|240|11|28|9|2|3|400|1 Pizza
Pizza Spinaci|Gerichte|225|10|24.5|8.5|2.5|3|400|1 Pizza
Pizza Vegetaria|Gerichte|205|8|28|6.5|2.5|3.5|400|1 Pizza
Pizza Frutti di Mare|Gerichte|215|11|27|6.5|2|3|400|1 Pizza
Pizza Parma mit Rucola|Gerichte|245|12|28|9|2|2.5|380|1 Pizza
Pizza Chicken BBQ|Gerichte|240|12|30|7.5|2|6|400|1 Pizza
Pizza Sucuk|Gerichte|275|11|28|13|2|3|400|1 Pizza
Pizza Döner|Gerichte|250|12|25|10.5|2|3|450|1 Pizza
Calzone|Gerichte|245|11|28|9.5|2|3|450|1 Pizza
Pinsa Margherita|Gerichte|240|9.5|33|7.5|2|3|300|1 Pizza
Focaccia|Brot|290|7|42|10|2|2|100|1 Stück
Bruschetta|Snacks|200|5.5|26|8|2|3|150|ca. 4 Stück
Knoblauchbrot|Brot|340|8|40|15.5|2|2.5|80|1 Portion
Vitello tonnato|Gerichte|190|20|2|11.5|0.2|1|200|1 Portion
Saltimbocca alla Romana|Gerichte|200|25|1.5|10.5|0.1|0.5|200|1 Portion
Ossobuco|Gerichte|140|16|4|6.5|1|2.5|350|1 Portion
Tagliata vom Rind|Gerichte|170|21|1.5|9|0.5|1|250|1 Teller
Antipasti-Teller|Gerichte|215|10|4|17|2|3|250|1 Teller
Insalata Caprese|Gerichte|170|9|3|13.5|1|2.5|250|1 Teller
Carpaccio vom Rind|Gerichte|165|17|1.5|10|0.3|0.5|150|1 Teller
Melanzane alla Parmigiana|Gerichte|135|6|5.5|9|2.5|5|300|1 Portion
Spaghetti Frutti di Mare|Gerichte|150|9|20|3.5|1.5|2|400|1 Teller
Spaghetti alle Vongole|Gerichte|145|8|20|3.5|1.2|1|400|1 Teller
Penne al Salmone|Gerichte|185|8|17.8|8.5|1.2|2|400|1 Teller
Tagliatelle ai Funghi|Gerichte|170|5.5|18.5|7.5|1.5|1.5|400|1 Teller
Penne Gorgonzola|Gerichte|200|7.5|19|10|1|1.5|400|1 Teller
Spaghetti Puttanesca|Gerichte|140|4.5|21|4|2|3|400|1 Teller
Fettuccine Alfredo|Gerichte|230|7.5|22|12|1|1|350|1 Teller
Ravioli in Salbeibutter|Gerichte|210|7.5|24|9|1.5|1|300|1 Teller
Cannelloni|Gerichte|155|7.5|14|7.5|1.5|3|400|1 Portion
Lasagne vegetarisch|Gerichte|130|5.5|13|6|1.8|3|400|1 Portion
Baked Feta Pasta|Gerichte|190|6.5|21|8.5|1.5|3|400|1 Teller
Risotto ai Funghi|Gerichte|145|3.8|20|5.3|0.8|0.8|350|1 Teller
Arancini|Snacks|225|6.5|28|9.5|1.2|1|150|ca. 2 Stück
Panino Tomate-Mozzarella|Gerichte|240|10|28|9.5|1.8|2.5|200|1 Stück
Panino Schinken-Käse|Gerichte|255|13|25.5|10.5|1.5|2|200|1 Stück
Panna cotta|Süßes|220|3|20|14.5|0|19|120|1 Portion
Cannoli|Süßes|360|7|40|19|1|20|80|1 Stück
Dürüm Hähnchen|Gerichte|205|12|19.5|8|1.5|2.5|380|1 Stück
Hähnchendöner|Gerichte|215|12|23|8|1.5|3|350|1 Stück
Gemüsedöner|Gerichte|200|7|22.5|8|2.5|3.5|330|1 Stück
Iskender Kebap|Gerichte|175|9.5|12|9.5|1|2.5|450|1 Teller
Adana Kebap mit Reis und Salat|Gerichte|190|10|11.8|11|1.2|2|450|1 Teller
Köfte (gegrillt)|Fleisch|250|17|4|18.5|0.5|1|150|ca. 6 Stück
Pide mit Käse|Gerichte|265|11|34|9|1.5|2|300|1 Stück
Pide mit Hackfleisch|Gerichte|245|11.5|30|8.5|1.8|2|350|1 Stück
Pide mit Sucuk und Käse|Gerichte|275|12.5|30|11.5|1.5|2|350|1 Stück
Börek mit Schafskäse|Gerichte|300|9.5|25.8|17|1.2|1.5|150|1 Stück
Börek mit Hackfleisch|Gerichte|290|10.5|25|16|1.3|1.5|150|1 Stück
Börek mit Spinat|Gerichte|260|8|25|14|2|1.5|150|1 Stück
Sigara Börek|Snacks|320|9|28|19|1|1.5|100|ca. 4 Stück
Gözleme mit Spinat und Käse|Gerichte|230|8.5|28|8.5|2|1.5|250|1 Stück
Mantı|Gerichte|175|8|20|6.5|1|2|350|1 Teller
Çiğ Köfte Dürüm|Gerichte|175|4.5|28|2.5|5|3|250|1 Stück
Kumpir|Gerichte|170|5|16.5|8.5|2.5|2|500|1 Stück
Simit|Brot|330|11|55|7|3|5|120|1 Stück
Bulgur-Pilav|Beilagen|150|3.5|21|3.5|5|1.5|200|1 Portion
Baba Ghanoush|Saucen|130|2.5|4|10|3|3|60|1 Portion
Muhammara|Saucen|270|5|10.5|21.5|3.5|6|50|1 Portion
Knoblauchsoße (Döner)|Saucen|300|1.5|5|30.5|0.2|3.5|30|1 Portion
Tabouleh|Gerichte|130|2.8|13|6.5|3|2|150|1 Schale
Fattoush|Gerichte|110|2.5|9|6.5|2|3|200|1 Schale
Falafel-Teller|Gerichte|200|6.5|16|10|5|2.5|400|1 Teller
Mezze-Teller|Gerichte|210|6.5|12|13.5|4|3|350|1 Teller
Manakish Zaatar|Brot|330|7.5|39|15|3|2|150|1 Stück
Shawarma Hähnchen|Gerichte|220|12|20.5|9.5|1.5|2|350|1 Stück
Shawarma-Teller|Gerichte|185|11|14.5|8.5|1.5|2|500|1 Teller
Souvlaki (Spieß)|Fleisch|200|24|1.5|11|0.2|0.5|150|ca. 2 Stück
Souvlaki-Teller|Gerichte|185|11|12.5|9.5|1.5|2|500|1 Teller
Bifteki|Fleisch|250|16|4|19|0.5|1.5|200|ca. 2 Stück
Gyros-Teller mit Pommes und Zaziki|Gerichte|200|10.5|12.5|11.5|1.5|1.5|500|1 Teller
Gyros Metaxa|Gerichte|200|13|5|14.5|0.5|2|400|1 Teller
Gyros Pita|Gerichte|230|11.5|24|9.5|1.5|2.5|300|1 Stück
Grillteller griechisch|Gerichte|220|13|10.8|13.5|1.2|1.5|600|1 Teller
Pastitsio|Gerichte|175|9|15|8.5|1|2.5|400|1 Portion
Dolmades|Snacks|170|3|17.5|8.5|2.5|1.5|100|ca. 5 Stück
Saganaki|Gerichte|310|17|8|23.5|0.3|0.5|150|1 Portion
Halloumi-Teller|Gerichte|175|10|4.5|12.5|1.5|3|350|1 Teller
Schafskäse überbacken|Gerichte|210|11|4|16.5|1|3|250|1 Portion
Calamari gegrillt|Fisch|135|17|3|6|0|0|200|1 Portion
Baklava|Süßes|430|6.5|46|23.5|2|30|60|ca. 2 Stück
Künefe|Süßes|330|7|38|17|0.5|25|150|1 Portion
Couscous mit Gemüse|Gerichte|135|4.5|18|3.5|3|3.5|400|1 Teller
Tajine mit Hähnchen|Gerichte|125|12|4|6|2|3|400|1 Teller
Tajine mit Lamm und Pflaumen|Gerichte|160|11|8|8.5|2|7|400|1 Teller
Ente kross mit Reis|Gerichte|205|9.5|19|10|1|3.5|450|1 Teller
Knusprige Ente (ohne Beilage)|Fleisch|300|17|8|22|0.5|3|200|1 Portion
Peking-Ente|Gerichte|260|15|10|18|0.5|7|250|1 Portion
Gebratene Nudeln mit Ente|Gerichte|190|8|21|8|1.5|3|450|1 Teller
Gebratene Nudeln mit Hähnchen|Gerichte|170|8.5|21|5.5|1.5|3|450|1 Teller
Chop Suey mit Hähnchen|Gerichte|85|7.5|3.5|4|1.5|2.5|400|1 Teller
Kung Pao Hähnchen mit Reis|Gerichte|155|8|20|4.5|1.2|3.5|450|1 Teller
Hähnchen mit Cashewkernen und Reis|Gerichte|170|9|18.8|6|1.2|3.5|450|1 Teller
Rindfleisch mit Brokkoli|Gerichte|105|9.5|5|5|1.5|2.5|350|1 Portion
Mapo Tofu|Gerichte|120|7.5|4|8|0.8|1|350|1 Portion
Saté-Spieße mit Erdnusssoße|Fleisch|215|20|5|12.5|1|4|150|ca. 4 Stück
Wan-Tan-Suppe|Gerichte|55|3.5|6|1.8|0.4|0.5|350|1 Schale
Sauer-Scharf-Suppe|Gerichte|45|3|5|1.3|0.5|1.5|350|1 Schale
Wan Tan frittiert|Snacks|330|10|30|18.5|1.2|2|100|ca. 6 Stück
Dim Sum (gedämpft)|Gerichte|190|8|23|7|1.2|1.5|150|ca. 6 Stück
Bao Bun mit Schweinebauch|Gerichte|250|9|28.5|10.5|1.5|6|120|1 Stück
Krabbenchips|Snacks|520|1|62|29.5|0.5|2|30|1 Portion
Gebackene Banane mit Honig|Süßes|250|2.5|34.5|11|1.5|20|150|1 Portion
Glasnudelsalat|Gerichte|130|5|16.8|4.2|1.2|5|250|1 Schale
Grünes Curry mit Hähnchen und Reis|Gerichte|150|7.5|15|6.5|1|2.5|450|1 Teller
Rotes Curry mit Ente und Reis|Gerichte|170|7.5|15|8.5|1|3|450|1 Teller
Massaman Curry mit Hähnchen und Reis|Gerichte|170|8|17|7.5|1.2|3.5|450|1 Teller
Panang Curry mit Rind und Reis|Gerichte|175|8.5|15|8.5|1|3|450|1 Teller
Tom Kha Gai|Gerichte|95|5|3|7|0.5|2|350|1 Schale
Tom Yam Gung|Gerichte|40|4.5|3|1.2|0.5|1.5|350|1 Schale
Som Tam|Gerichte|65|2|8|2|2|7|200|1 Schale
Pad Kra Pao mit Reis und Spiegelei|Gerichte|175|10|18|7|0.8|2.5|450|1 Teller
Mango Sticky Rice|Süßes|200|2.5|34.8|5.5|1.2|18|200|1 Portion
Bun Bo Nam Bo|Gerichte|145|8.5|16.5|4.5|1.5|4|400|1 Schale
Sommerrollen mit Garnelen|Gerichte|108|5|18|1.5|1.2|2|160|ca. 2 Stück
Banh Mi|Gerichte|230|11|28|8|1.8|5|250|1 Stück
California Roll|Gerichte|150|4.5|22.5|4|1.5|4.5|200|ca. 8 Stück
Inside-Out Roll Lachs-Avocado|Gerichte|165|5.5|24|5|1.5|4|200|ca. 8 Stück
Tempura Roll (Ebi)|Gerichte|210|6|27|8.5|1.2|4.5|220|ca. 8 Stück
Kappa Maki (Gurke)|Gerichte|130|2.5|28|0.5|1|4.5|110|ca. 6 Stück
Tekka Maki (Thunfisch)|Gerichte|140|6|26|0.8|0.8|4|110|ca. 6 Stück
Avocado Maki|Gerichte|150|2.5|25|3.5|2|4|110|ca. 6 Stück
Sushi Nigiri (Thunfisch)|Gerichte|140|8|24|1.2|0.3|4|120|ca. 4 Stück
Sushi gemischt (Box)|Gerichte|155|6|26|2.8|1|4.5|300|1 Portion
Temaki Lachs|Gerichte|170|6.5|24|5|1.5|3.5|120|1 Stück
Sashimi Lachs|Fisch|200|20|0|13.4|0|0|100|ca. 6 Stück
Sashimi gemischt|Fisch|160|22|0|8|0|0|120|ca. 8 Stück
Onigiri Lachs|Gerichte|170|4.5|35|1.3|0.8|1|110|1 Stück
Onigiri Thunfisch-Mayo|Gerichte|190|5|34|3.8|0.8|1.5|110|1 Stück
Miso-Suppe|Gerichte|35|2.5|3.5|1.2|0.5|1|250|1 Schale
Teriyaki-Hähnchen mit Reis|Gerichte|165|10|23|3.5|0.6|6|400|1 Teller
Teriyaki-Lachs mit Reis|Gerichte|175|9.5|22|5.5|0.5|5.5|400|1 Teller
Katsu Curry|Gerichte|175|7.5|22.8|5.5|1.2|3|500|1 Teller
Gyudon|Gerichte|165|7|22|5.5|0.5|4|450|1 Schale
Oyakodon|Gerichte|145|8|21|3.2|0.4|3.5|450|1 Schale
Chicken Karaage|Gerichte|250|17|11|15.5|0.3|0.5|150|1 Portion
Yakitori|Fleisch|180|18|8|8.5|0.2|6|120|ca. 4 Stück
Tempura-Garnelen|Fisch|230|10|18|13|0.8|0.5|120|ca. 5 Stück
Yaki Udon|Gerichte|150|6.5|18.7|4.8|1.3|3.5|400|1 Teller
Wakame-Salat|Gerichte|80|1.5|6|4|3|6|100|1 Schale
Mochi-Eis|Süßes|230|3.5|36|8|0.5|24|70|ca. 2 Stück
Korean Fried Chicken|Gerichte|270|16|17|15.5|0.5|7|250|1 Portion
Bulgogi mit Reis|Gerichte|165|9|21|4.8|0.6|5|400|1 Teller
Kimchi Fried Rice|Gerichte|165|5.5|22.5|5.3|1.5|2.5|400|1 Teller
Japchae|Gerichte|150|4.5|20.5|5|1.5|5|300|1 Portion
Tteokbokki|Gerichte|155|3|31|1.6|1|8|300|1 Portion
Korean Corn Dog|Snacks|280|9|29|14|1|7|150|1 Stück
Dal Makhani|Gerichte|130|5|9|6.5|4|1.5|300|1 Schale
Palak Paneer|Gerichte|150|7.5|3|11|2|2|300|1 Portion
Chana Masala|Gerichte|125|5.5|10|4.5|5|3|300|1 Portion
Chicken Biryani|Gerichte|175|9|22|5.5|1|1.5|400|1 Teller
Chicken Korma|Gerichte|170|11|5|11.5|1|3.5|350|1 Portion
Chicken Vindaloo|Gerichte|135|12|3.8|7.5|1.2|2.5|350|1 Portion
Lamm Rogan Josh|Gerichte|150|12|3.8|9|1.2|2.5|350|1 Portion
Paneer Tikka Masala|Gerichte|190|8.5|5.5|14.5|1.5|4|350|1 Portion
Aloo Gobi|Gerichte|95|2.5|8.5|4.5|2.5|3|300|1 Portion
Tandoori Chicken|Fleisch|150|22|3|5.5|0.5|2|250|1 Portion
Samosa|Snacks|260|5|27|13.5|3|2|120|ca. 2 Stück
Gemüse-Pakora|Snacks|260|6.5|20.5|15|3.5|2.5|120|ca. 6 Stück
Naan|Brot|290|9|50|5.5|2|3|90|1 Stück
Knoblauch-Naan|Brot|310|8.5|48|9|2|3|100|1 Stück
Chapati|Brot|270|9|41|5.5|5|1.5|50|1 Stück
Raita|Saucen|65|3.2|4.5|3.5|0.5|4|100|1 Schale
Mango-Chutney|Saucen|230|0.5|55|0.5|1.5|50|20|1 Portion
Mango Lassi|Getränke|85|2.8|14|2|0.3|13.5|300|1 Glas
Gulab Jamun|Süßes|320|5|50|11.5|0.5|40|80|ca. 2 Stück
Quesadilla mit Käse|Gerichte|300|12.5|26.5|15.5|1.5|1.5|200|1 Stück
Quesadilla mit Hähnchen|Gerichte|265|15|22.5|12|1.5|1.5|250|1 Stück
Nachos mit Käsesoße|Snacks|330|8|35|16.5|3|2|150|1 Portion
Nachos überbacken|Gerichte|270|11|19|15.5|3|2|300|1 Teller
Fajitas mit Hähnchen|Gerichte|170|11|15.2|6.5|1.8|2.5|350|1 Portion
Mexikanischer Reis|Beilagen|145|2.8|25|3.3|1|1.5|150|1 Portion
Refried Beans|Beilagen|95|5.5|9|1.8|5|0.5|150|1 Portion
Käsesoße (Nacho-Dip)|Saucen|180|5|7|14.5|0.3|2|50|1 Portion
Chili Cheese Fries|Gerichte|240|7.5|20.5|13|2.5|1.5|300|1 Portion
Chili Cheese Nuggets|Snacks|300|8|27|17.5|1.5|1.5|100|ca. 6 Stück
Empanadas|Snacks|300|9|28.5|16|1.5|2|120|1 Stück
Churros|Süßes|400|5|45|22|1.5|15|100|ca. 5 Stück
Spareribs (BBQ)|Gerichte|290|19|8|20|0.3|7|350|1 Portion
Pulled Pork|Fleisch|190|20|6|9.5|0.3|5.5|150|1 Portion
Mac and Cheese|Gerichte|190|7.5|19|9|1|3|350|1 Portion
Bacon Burger|Gerichte|270|14|18.8|15|1.2|4|250|1 Stück
Smash Burger (Double)|Gerichte|285|15|17|17|1|4|250|1 Stück
Chicken Burger|Gerichte|250|11.5|23.5|11.5|1.5|4|220|1 Stück
Veggie Burger|Gerichte|220|8|24|9|3|5|230|1 Stück
Halloumi Burger|Gerichte|275|12|23.5|14|1.5|5|250|1 Stück
BLT Sandwich|Gerichte|250|9.5|21.2|13.5|1.8|3.5|180|1 Stück
Grilled Cheese Sandwich|Gerichte|340|13|28.5|19|1.5|3|150|1 Stück
Bagel mit Frischkäse|Gerichte|270|9|36|9|2|5|130|1 Stück
Bagel mit Lachs und Frischkäse|Gerichte|245|11|29.2|8.5|1.8|4|160|1 Stück
Chicken Strips|Gerichte|250|17|14|13.5|1|0.5|150|ca. 4 Stück
Popcorn Chicken|Snacks|280|16|16|16.5|1|0.5|150|1 Portion
Mozzarella Sticks|Snacks|300|13|22.8|17|1.2|2|120|ca. 5 Stück
Jalapeño Poppers|Snacks|290|7|24|17.5|2|3|120|ca. 5 Stück
Eggs Benedict|Gerichte|235|11|14|15|0.6|1.5|250|1 Portion
French Toast|Gerichte|230|8|25|10.5|1|9|150|1 Portion
Pancakes (amerikanisch)|Gerichte|230|6.5|31|8.5|1|6|150|ca. 3 Stück
Protein Pancakes|Gerichte|180|15|18|4.5|2|5|200|ca. 3 Stück
Coleslaw|Beilagen|150|1|8.2|12|1.8|8|100|1 Schale
Onion Rings|Beilagen|330|4.5|33|19|2|5|100|1 Portion
Süßkartoffelpommes|Beilagen|210|2|24.5|10|3.5|7|150|1 Portion
Kartoffelwedges|Beilagen|155|2.5|21|6.5|2.5|0.5|150|1 Portion
Apple Pie|Süßes|265|2.5|34.2|12.5|1.8|17|130|1 Stück
Carrot Cake|Süßes|390|4.5|44.5|21|1.5|33|120|1 Stück
Banana Bread|Süßes|320|5|44.2|13|1.8|25|80|1 Scheibe
Cinnamon Roll|Süßes|360|6|48.2|15|1.8|22|100|1 Stück
Schokoladen-Lava-Cake|Süßes|380|6|35.5|23|2.5|30|100|1 Stück
Tortilla de patatas|Gerichte|150|5.5|10.7|9|1.3|1.5|200|1 Stück
Patatas bravas|Beilagen|170|2.3|17.5|9|2.5|2|200|1 Portion
Gambas al ajillo|Fisch|200|15|1.5|15|0.2|0.3|150|1 Portion
Albóndigas|Gerichte|175|10.5|7|11.5|1.2|3.5|200|1 Portion
Croquetas de jamón|Snacks|240|7|22|13.5|1|1.5|100|ca. 4 Stück
Datteln im Speckmantel|Snacks|330|7|30|20|3|28|80|ca. 4 Stück
Pimientos de Padrón|Beilagen|90|1.8|2|7.5|2|2|150|1 Portion
Tapas-Teller gemischt|Gerichte|230|10.5|7.5|17|1.5|2|250|1 Teller
Gazpacho|Gerichte|55|1.2|3.8|3.3|1.2|3.5|250|1 Schale
Pastel de nata|Süßes|300|5|35|15.5|0.6|17|60|1 Stück
Croque Monsieur|Gerichte|265|14|18.8|14.5|1.2|3|200|1 Stück
Croque Madame|Gerichte|255|14|17|14.5|1|2.5|250|1 Stück
Quiche mit Spinat und Feta|Gerichte|250|8.5|15.5|16.5|1.5|2|180|1 Stück
Gemüsequiche|Gerichte|235|7|16.2|15|1.8|2.5|180|1 Stück
Crêpe mit Nuss-Nougat-Creme|Süßes|290|6|38|12.5|1.5|20|150|1 Stück
Crêpe mit Zimt und Zucker|Süßes|240|6.5|34|8.5|0.8|12|120|1 Stück
Coq au Vin|Gerichte|145|15|3|8|0.7|1.5|400|1 Portion
Bœuf bourguignon|Gerichte|145|15|4|7.5|0.8|2|400|1 Portion
Französische Zwiebelsuppe|Gerichte|95|4|9|4.8|0.8|3|350|1 Schale
Salade Niçoise|Gerichte|110|8|3.5|6.5|1.5|2|350|1 Teller
Crème brûlée|Süßes|290|4.5|20|21.5|0|19|120|1 Portion
Mousse au Chocolat|Süßes|300|5.5|24.5|19.5|1.5|22|100|1 Portion
Éclair|Süßes|260|5.5|30|13|0.5|18|80|1 Stück
Macarons|Süßes|420|7|58|17.5|2|52|40|ca. 3 Stück
Pierogi (Kartoffel-Käse)|Gerichte|200|6|30|6|1.5|1.5|250|ca. 8 Stück
Pierogi mit Fleisch|Gerichte|215|9|27|7.5|1.5|1.5|250|ca. 8 Stück
Pelmeni mit Schmand|Gerichte|240|10|25|11|1|1.5|250|1 Portion
Borschtsch|Gerichte|55|2.5|4.5|2.3|1.5|3.5|400|1 Teller
Soljanka|Gerichte|75|5|3.5|4.5|0.8|2|400|1 Teller
Blini mit Lachs und Schmand|Gerichte|210|9|19|10.5|1|2.5|150|ca. 3 Stück
Schaschlik-Spieß|Fleisch|180|17|4|10.5|0.8|2.5|200|1 Stück
Djuvec-Reis|Beilagen|130|2.8|21.8|3|1.2|2.5|200|1 Portion
Lángos mit Schmand und Käse|Gerichte|330|8.5|35|17|1.5|2|250|1 Stück
Açaí Bowl|Gerichte|130|2|18.5|4|3.5|14|350|1 Schale
Smoothie Bowl|Gerichte|105|2.5|16|2.2|3|13|350|1 Schale
Buddha Bowl|Gerichte|145|5.5|12|6.5|4|3.5|450|1 Schale
Falafel Bowl|Gerichte|175|6|13|8.5|5|3|450|1 Schale
Quinoa-Salat|Gerichte|140|4.5|14|6|3|3|250|1 Schale
Avocado Toast|Gerichte|220|5|15|13|5|2|150|1 Portion
Avocado Toast mit Ei|Gerichte|210|7.5|12|13|4|1.5|200|1 Portion
Joghurt-Bowl mit Granola|Gerichte|170|6|19.5|6.5|2.5|11|300|1 Schale
Chia-Pudding mit Kokosmilch|Süßes|170|4|7.5|11|5.5|7|150|1 Glas
Energy Balls|Snacks|400|9|42|19|6|33|30|ca. 2 Stück
Sweet-Chili-Sauce|Saucen|210|0.5|50|0.5|0.5|45|20|1 Portion
Teriyaki-Sauce|Saucen|88|5|16|0.1|0.2|14|20|1 Portion
Erdnusssoße|Saucen|260|8|11.5|19.5|2.5|9|50|1 Portion
Hoisin-Sauce|Saucen|220|3.3|41.2|3.4|2.8|27|20|1 Portion
Sriracha|Saucen|95|1.9|19|0.9|2|15|10|1 Portion
Chimichurri|Saucen|420|1|2.5|44.5|1.5|1|30|1 Portion
Königsberger Klopse mit Kapernsoße|Gerichte|163|10|6|11|0.4|1.2|350|1 Portion
Königsberger Klopse mit Salzkartoffeln|Gerichte|124|6.5|10|6|1|1|450|1 Teller
Labskaus|Gerichte|118|7|8.8|5.5|1.2|2.5|400|1 Teller
Sauerkraut mit Kassler und Kartoffelpüree|Gerichte|110|7.5|6.2|5.3|1.8|1.5|450|1 Teller
Kohlrouladen|Gerichte|125|7.5|2.7|8.5|1.8|2.5|300|ca. 2 Stück
Senfeier mit Kartoffeln|Gerichte|120|5.5|9.8|6|1.2|1.5|400|1 Teller
Arme Ritter|Gerichte|245|7.5|28.5|10.5|1.5|10|200|1 Portion
Dampfnudeln mit Vanillesoße|Gerichte|235|6|36.7|6.5|1.3|14|250|1 Portion
Rinderroulade mit Rotkohl und Klößen|Gerichte|120|7|10.2|4.8|1.8|3.5|500|1 Teller
Schweinebraten mit Knödel und Soße|Gerichte|150|9|12|6.8|1|1|500|1 Teller
Rinderschmorbraten mit Soße|Gerichte|150|22|2|6|0.2|1|200|1 Portion
Tafelspitz mit Meerrettich|Gerichte|137|21|2|5|0.3|1|250|1 Portion
Linseneintopf mit Würstchen|Gerichte|118|7|8|5|3|1.2|400|1 Teller
Bohneneintopf|Gerichte|74|4|4.5|3.5|2|1.5|400|1 Teller
Weißkohleintopf|Gerichte|70|4.5|3.2|3.5|1.8|2.5|400|1 Teller
Steckrübeneintopf|Gerichte|74|4.5|5.2|3|1.8|3.5|400|1 Teller
Gemüseeintopf|Gerichte|50|2|5|1.5|2|2.5|400|1 Teller
Graupensuppe|Gerichte|75|3.5|8|2.5|1.5|1|400|1 Teller
Pichelsteiner Eintopf|Gerichte|84|6|5.5|3.5|1.5|1.5|400|1 Teller
Hochzeitssuppe|Gerichte|45|3.5|3|2|0.3|0.4|350|1 Teller
Leberknödelsuppe|Gerichte|55|3.5|4|2.8|0.3|0.4|400|1 Teller
Grießnockerlsuppe|Gerichte|49|2|5|2.3|0.2|0.3|350|1 Teller
Frittatensuppe|Gerichte|49|2.5|4.5|2.3|0.2|0.5|350|1 Teller
Spargelcremesuppe|Gerichte|60|1.5|4|4.3|0.5|1.5|300|1 Teller
Champignoncremesuppe|Gerichte|60|1.6|3.5|4.4|0.5|1|300|1 Teller
Zwiebelsuppe überbacken|Gerichte|85|3.5|7|4.8|0.8|2.5|350|1 Teller
Serbische Bohnensuppe|Gerichte|85|5|4.5|3.5|3.5|1|400|1 Teller
Fischsuppe|Gerichte|64|6|3.5|2.8|0.5|1.2|350|1 Teller
Szegediner Gulasch|Gerichte|105|8|1.5|6.8|1.5|1.5|350|1 Portion
Erdäpfelgulasch mit Würstchen|Gerichte|99|3.5|9.5|4.5|1.5|1.5|400|1 Teller
Wildgulasch|Gerichte|128|17|3.5|5|0.5|2|250|1 Portion
Zürcher Geschnetzeltes|Gerichte|150|13|3|9.5|0.3|1.5|250|1 Portion
Putengeschnetzeltes in Rahmsoße|Gerichte|130|14|3|7|0.4|1.5|250|1 Portion
Rahmschnitzel|Gerichte|178|15|6|10.5|0.4|1|250|1 Portion
Paprikaschnitzel|Gerichte|169|14|7|9|1|4|300|1 Portion
Schnitzel Holstein|Gerichte|208|18|7|12|0.3|0.5|250|1 Portion
Schnitzel mit Pommes|Gerichte|240|11|20|12|2|0.5|400|1 Teller
Putenschnitzel paniert|Gerichte|192|20|10|8|0.5|0.5|150|1 Stück
Hähnchenschnitzel paniert|Gerichte|210|19|11|10|0.5|0.5|150|1 Stück
Schnitzelbrötchen|Gerichte|252|12|24.5|11|1.5|2|200|1 Brötchen
Schweinekotelett gebraten|Fleisch|220|26|0|13|0|0|180|1 Stück
Leberkäse mit Spiegelei und Kartoffelsalat|Gerichte|184|8|9.5|12.5|1|1.5|400|1 Teller
Bratwurst mit Sauerkraut und Kartoffelpüree|Gerichte|145|6|7.5|9.5|1.5|1.5|450|1 Teller
Bratwurst mit Kartoffelsalat|Gerichte|194|7|10|13.5|1|1.5|350|1 Teller
Würstchen mit Kartoffelsalat|Gerichte|185|6.5|10.5|12.5|1|1.5|350|1 Teller
Grünkohl mit Pinkel|Gerichte|171|7.5|3.5|13|2.5|1.5|400|1 Teller
Himmel und Erde|Gerichte|129|4.5|11.5|6.5|1.5|5|400|1 Teller
Eisbein mit Sauerkraut|Gerichte|164|12|2|12|1.2|1|500|1 Teller
Schweinshaxe|Fleisch|245|23|0|17|0|0|450|1 Stück
Schäufele|Gerichte|239|21|0.5|17|0|0|300|1 Portion
Kalbsleber Berliner Art|Gerichte|164|16|7|7.5|1|5|250|1 Portion
Zwiebelrostbraten|Gerichte|209|18|5|13|0.6|2|300|1 Portion
Backhendl|Gerichte|237|19|11|13|0.5|0.5|250|1 Portion
Gänsebraten|Fleisch|298|25|0|22|0|0|250|1 Portion
Gänsekeule mit Rotkohl und Klößen|Gerichte|174|10|10.5|9.5|1.5|3.5|550|1 Teller
Entenbraten|Fleisch|319|19|0|27|0|0|250|1 Portion
Karpfen gebacken|Fisch|209|16|8|12.5|0.4|0.5|250|1 Portion
Spargel mit Hollandaise, Schinken und Kartoffeln|Gerichte|120|5.5|6.2|7.5|1.3|1.5|500|1 Teller
Frankfurter Grüne Soße mit Eiern und Kartoffeln|Gerichte|121|6|8.5|6.3|1.5|2|400|1 Teller
Dicke Bohnen mit Speck|Gerichte|125|7|9|6|5|1.5|300|1 Portion
Birnen, Bohnen und Speck|Gerichte|110|5|7|5.5|3|5|400|1 Teller
Handkäs mit Musik|Gerichte|128|17|6|4|0.8|4|150|1 Portion
Saumagen|Gerichte|199|11|6|14.5|0.8|1|250|1 Portion
Sülze|Wurst|132|14|1|8|0|0.5|100|1 Portion
Matjes nach Hausfrauenart|Gerichte|192|9|4|15.5|0.4|3.5|200|1 Portion
Bratheringe|Fisch|201|15|6|13|0.2|4|150|1 Stück
Rollmops|Fisch|161|14|5|9.5|0.3|4.5|80|1 Stück
Fischfrikadelle|Fisch|182|11|12|10|0.8|1|80|1 Stück
Scholle Finkenwerder Art|Gerichte|163|14|2|11|0.2|0.5|300|1 Portion
Fischfilet mit Kräuterkruste|Gerichte|149|11|6|9|0.3|1|200|1 Portion
Fischfilet mit Senfsoße und Kartoffeln|Gerichte|100|7.5|8|3.8|1|1|400|1 Teller
Fischstäbchen mit Kartoffelpüree|Gerichte|130|6|13|5.5|1|1.5|350|1 Teller
Steckerlfisch|Fisch|200|19|0.5|13.5|0|0|250|1 Stück
Forelle Müllerin Art|Fisch|165|19|3|8.5|0.1|0.2|250|1 Stück
Krabbenbrötchen|Gerichte|207|11|23.7|7|1.3|2|120|1 Brötchen
Bismarckbrötchen|Gerichte|225|10|23.7|9.5|1.3|3|130|1 Brötchen
Lachsbrötchen|Gerichte|217|11|22.7|8.5|1.3|2|120|1 Brötchen
Backfischbrötchen|Gerichte|239|10|24.7|10.5|1.3|2|170|1 Brötchen
Rösti|Beilagen|155|2.5|15|8.5|2|0.6|200|1 Portion
Petersilienkartoffeln|Beilagen|90|2|13.2|2.4|1.8|0.8|200|1 Portion
Kartoffelspalten|Beilagen|149|2.5|17.5|6.5|2.5|0.5|200|1 Portion
Kartoffelauflauf mit Schinken|Gerichte|129|5.5|9.8|7|1.2|1.5|350|1 Portion
Nudelauflauf mit Schinken und Käse|Gerichte|164|8|15|7.5|1|2|350|1 Portion
Gemüseauflauf mit Käse|Gerichte|100|5|4.2|6.2|1.8|3|350|1 Portion
Schupfnudeln mit Sauerkraut|Gerichte|138|4|15|6|2|1|350|1 Teller
Pommes Spezial|Gerichte|254|3|27.3|13.5|2.7|4|250|1 Portion
Currywurst mit Pommes|Gerichte|215|6|20|11.5|2|5|400|1 Portion
Schaschlik|Gerichte|165|13|6|9.5|1|5|250|1 Portion
Frikadellenbrötchen|Gerichte|256|12|22.5|12.5|1.5|2.5|170|1 Brötchen
Mettbrötchen|Gerichte|257|12|21.8|13|1.2|1.5|120|1 Brötchen
Bockwurst|Wurst|264|12|1|23.5|0|0.5|100|1 Würstchen
Krakauer|Wurst|289|15|1|25|0|0.5|100|1 Würstchen
Käsekrainer|Wurst|301|13|1.5|27|0|0.5|150|1 Würstchen
Nürnberger Rostbratwürstchen|Wurst|312|14|1|28|0|0.5|150|ca. 6 Würstchen
Bosna|Gerichte|275|10|23.5|15|1.5|2.5|200|1 Stück
Langos|Gerichte|318|6.5|36.2|15.5|1.8|2|200|1 Stück
Champignons in Kräutersoße|Gerichte|85|3|2.5|6.3|1.5|2|250|1 Schale
Zwiebelringe frittiert|Snacks|329|4.5|32.5|19|2.5|5|100|1 Portion
Maronen geröstet|Snacks|202|3|35|2|8|11|100|1 Portion
Obatzda|Gerichte|299|12|3|26.5|0.5|2|100|1 Portion
Weißwurstfrühstück|Gerichte|265|9.4|18.7|16.7|1.2|4.5|260|1 Portion
Brotzeitteller|Gerichte|282|13|14.5|18|2.5|1.5|300|1 Teller
Wurstsalat|Gerichte|192|9|3|16|0.5|2|250|1 Portion
Schweizer Wurstsalat|Gerichte|240|12|3|20|0.5|2|250|1 Portion
Butterbrezel|Gerichte|329|8|43|13|2|1.5|100|1 Stück
Laugenstange mit Käse überbacken|Gerichte|307|11|40|10.5|2|1|110|1 Stück
Laugenbrezel mit Schinken und Käse|Gerichte|272|12.5|32.3|9.5|1.7|1.5|150|1 Stück
Laugencroissant|Brot|389|8|40|21|2|4|70|1 Stück
Belegtes Brötchen (Salami)|Gerichte|283|11|25.7|14.5|1.3|1.5|110|1 Brötchen
Belegtes Brötchen (Ei)|Gerichte|252|8.5|22.8|13.5|1.2|1.5|120|1 Brötchen
Belegtes Brötchen (Putenbrust)|Gerichte|192|12|25.5|4|1.5|2|130|1 Brötchen
Belegtes Brötchen (Mozzarella, Tomate)|Gerichte|239|10|23.5|11|1.5|2|150|1 Brötchen
Belegtes Brötchen (Fleischsalat)|Gerichte|281|8|22.8|17|1.2|2|120|1 Brötchen
Brötchen mit Butter und Marmelade|Gerichte|302|6|45.2|10|1.8|17|95|1 Brötchen
Käse-Schinken-Croissant|Gerichte|331|12|26.5|19|1.5|3|120|1 Stück
Käsestange|Snacks|401|13|28.5|25.5|1.5|1|90|1 Stück
Schinken-Käse-Toast|Gerichte|248|13|21.5|11.5|1.5|3|150|1 Stück
Toast Hawaii|Gerichte|212|11|18.7|9.8|1.3|6|180|1 Stück
Strammer Max|Gerichte|209|11|11.5|12.5|1.5|1|200|1 Portion
Schmalzbrot|Gerichte|378|5.5|32.5|23.5|3.5|1.5|80|1 Scheibe
Spiegelei|Eier|196|13.5|0.5|15.5|0|0.4|60|1 Stück
Russische Eier|Eier|175|9|1.5|14.8|0|1|100|ca. 2 Stück
Eiersalat|Gerichte|212|8.5|3|18.5|0.3|2|100|1 Portion
Bircher Müsli|Gerichte|120|3.8|17|3.8|2.2|9|250|1 Schale
Quarkspeise mit Früchten|Süßes|107|7|12|3|1|11|200|1 Schale
Thunfischsalat|Gerichte|172|13|3|12|0.8|2|150|1 Portion
Fleischsalat|Gerichte|287|7|3|27.5|0.3|2|100|1 Portion
Heringssalat|Gerichte|170|5.5|7.8|12.5|1.2|6|150|1 Portion
Geflügelsalat|Gerichte|240|10|5|20|0.5|4|100|1 Portion
Waldorfsalat|Gerichte|199|2.5|8|17.5|2|6.5|150|1 Portion
Schichtsalat|Gerichte|179|6|4|15|1|3.5|250|1 Portion
Feldsalat mit Speck und Croutons|Gerichte|141|4.5|4.5|11|1.5|2|150|1 Portion
Gurkensalat|Beilagen|39|1|3|2.5|0.6|2.5|150|1 Portion
Tomatensalat mit Zwiebeln|Beilagen|59|1|3.5|4.5|1.2|3|150|1 Portion
Bohnensalat|Beilagen|70|2|3.5|4|2.5|3|150|1 Portion
Möhrensalat mit Apfel|Beilagen|66|0.8|8|3|2.5|7|150|1 Portion
Rote-Bete-Salat|Beilagen|60|1.3|8|2.5|2|7|150|1 Portion
Krautsalat|Beilagen|65|1.3|6|4|2|5|150|1 Portion
Speckkrautsalat|Beilagen|106|2.5|5|8.5|2|4|150|1 Portion
Rahmspinat|Beilagen|65|3|1.7|4.3|1.8|1|150|1 Portion
Rahmspinat mit Spiegelei und Kartoffeln|Gerichte|105|5|8|5|2|1|450|1 Teller
Leipziger Allerlei|Beilagen|60|3|3.5|2|3.5|3.5|150|1 Portion
Bayerisch Kraut|Beilagen|84|1.5|5.5|5|2.5|5|150|1 Portion
Semmelknödel mit Pilzrahmsoße|Gerichte|149|4.5|15.5|7|1.5|1.5|400|1 Teller
Pfifferlinge in Rahmsoße|Gerichte|94|2.5|1.5|7.5|2.5|1.5|200|1 Portion
Gefüllte Paprika|Gerichte|109|6.5|4.5|6.5|1.5|3.5|350|1 Portion
Linsen mit Spätzle und Saitenwürstchen|Gerichte|152|7.5|13.5|6|3.5|1|450|1 Teller
Gaisburger Marsch|Gerichte|85|6.5|6.5|3.2|1|1|450|1 Teller
Geröstete Maultaschen mit Ei|Gerichte|200|9.5|15.8|10.5|1.2|1.5|300|1 Portion
Zwiebelkuchen|Gerichte|261|7|18.5|17|1.5|3|150|1 Stück
Käsewähe|Gerichte|262|9.5|20|16|0.8|2|150|1 Stück
Bandnudeln mit Lachs-Sahne-Soße|Gerichte|175|8|18|7.5|1|1.5|400|1 Teller
Älplermagronen|Gerichte|200|7.5|18.8|10|1.2|3|400|1 Teller
Käsefondue mit Brot|Gerichte|258|13|20|13.5|1|1|350|1 Portion
Raclette mit Kartoffeln|Gerichte|200|8.5|9.8|13.5|1.2|1|400|1 Portion
Kasnocken|Gerichte|240|10|21|12.5|1|1|350|1 Portion
Kaspressknödel|Gerichte|237|10|18.5|13|1.5|1.5|150|ca. 2 Stück
Speckknödel|Gerichte|218|8|23.2|9.5|1.8|1.5|180|ca. 2 Stück
Spinatknödel mit Parmesan|Gerichte|175|7|18|7.5|2|1.5|300|ca. 2 Stück
Krautfleckerl|Gerichte|164|4.5|20|6.5|2|3|350|1 Teller
Tiroler Gröstl|Gerichte|159|7|10.5|9.2|1.5|1|350|1 Teller
Eiernockerl|Gerichte|210|9|21|9.5|1|1.5|300|1 Teller
Palatschinken mit Marmelade|Süßes|228|6|33|8|0.8|17|150|ca. 2 Stück
Topfenknödel|Süßes|216|9|26|8|1|12|200|ca. 3 Stück
Marillenknödel|Süßes|199|5.5|31.5|5|1.5|12|240|ca. 3 Stück
Salzburger Nockerl|Süßes|190|8|25|6.5|0.2|22|200|1 Portion
Topfenstrudel|Süßes|260|8|30|11.5|1|15|130|1 Stück
Apfelküchle|Süßes|230|4|28.2|10.5|1.8|16|150|1 Portion
Quarkkeulchen|Süßes|230|8|27|9.5|1|12|150|ca. 3 Stück
Kirschenmichel|Süßes|197|5.5|26.5|7|1.5|15|250|1 Portion
Quarkauflauf mit Obst|Süßes|161|8|21|5|0.8|14|250|1 Portion
Reisauflauf mit Äpfeln|Süßes|135|4|22|3.4|0.8|12|250|1 Portion
Rote Grütze|Süßes|105|0.7|23.5|0.2|1.5|21|150|1 Schale
Vanillesoße|Saucen|110|3.5|15|4|0|13|100|1 Portion
Herrencreme|Süßes|211|3.5|20|13|0.5|18|150|1 Schale
Bayerische Creme|Süßes|231|4|20|15|0|18|120|1 Portion
Götterspeise|Süßes|70|1.5|16|0|0|15|125|1 Schale
Vanillepudding|Süßes|100|3.2|16|2.6|0|12|125|1 Becher
Obstsalat|Süßes|61|0.7|13|0.3|1.8|12|200|1 Schale
Bratapfel|Süßes|118|0.8|22|3|2.5|20|200|1 Stück
Spaghettieis|Süßes|191|3|26|8.3|0.5|23|200|1 Portion
Erdbeerbecher mit Sahne|Süßes|181|2.8|20|9.5|1|19|250|1 Portion
Schlagsahne gesüßt|Süßes|321|2.4|8|31|0|8|30|1 Portion
Schmalzkuchen|Süßes|431|6|48.5|23|1.5|15|100|1 Portion
Bienenstich|Süßes|327|5.5|37|17|1|20|110|1 Stück
Donauwelle|Süßes|378|5|38.8|22|1.2|28|120|1 Stück
Mohnkuchen|Süßes|340|8|42|15|4|22|120|1 Stück
Apfelkuchen|Süßes|253|3.5|33.5|11|1.5|18|120|1 Stück
Pflaumenkuchen|Süßes|197|3.5|29|6.5|2|17|130|1 Stück
Rhabarberkuchen|Süßes|229|4|31.5|9|1.5|20|120|1 Stück
Kirschkuchen|Süßes|300|4.5|36.5|14.5|1.5|22|110|1 Stück
Käsesahnetorte|Süßes|260|6|24|15.5|0.3|18|120|1 Stück
Frankfurter Kranz|Süßes|388|5|38|24|0.8|26|110|1 Stück
Prinzregententorte|Süßes|415|5.5|40.5|25|1.5|30|100|1 Stück
Sachertorte|Süßes|378|5|45|18.5|3|38|100|1 Stück
Linzer Torte|Süßes|417|6|49|20.5|3|28|100|1 Stück
Esterházy-Torte|Süßes|441|8|34|29.5|2|30|100|1 Stück
Zuger Kirschtorte|Süßes|398|5|43.8|22|1.2|32|100|1 Stück
Engadiner Nusstorte|Süßes|453|6.5|52.5|23|2.5|35|80|1 Stück
Buttercremetorte|Süßes|418|4|42|26|0.5|32|110|1 Stück
Erdbeertorte|Süßes|139|3|23.7|3|1.3|17|130|1 Stück
Russischer Zupfkuchen|Süßes|328|7|37.2|16|1.8|24|120|1 Stück
Eierschecke|Süßes|298|6.5|33|15.5|0.6|20|120|1 Stück
Mandarinen-Schmand-Kuchen|Süßes|260|4.5|30|13.5|0.8|20|120|1 Stück
Butterkuchen|Süßes|379|6|44.5|19|1.5|20|90|1 Stück
Gugelhupf|Süßes|377|6|48.5|17|1.5|28|80|1 Stück
Zitronenkuchen|Süßes|399|5|52|19|0.8|35|80|1 Stück
Rüblikuchen|Süßes|370|5|42|20|2|30|100|1 Stück
Kalter Hund|Süßes|481|5|47.5|29|2.5|38|80|1 Stück
Cremeschnitte|Süßes|258|4|29|14|0.5|17|120|1 Stück
Windbeutel|Süßes|302|4.5|18|23.5|0.5|12|90|1 Stück
Punschkrapfen|Süßes|380|3.5|59|14|1|48|60|1 Stück
Schweineohr|Süßes|507|5|50.5|31|1.5|25|60|1 Stück
Nussecke|Süßes|490|7|47|30|3|30|90|1 Stück
Amerikaner|Süßes|363|5|61|10.5|1|36|80|1 Stück
Rosinenschnecke|Süßes|325|6.5|48|11|2|22|100|1 Stück
Nussschnecke|Süßes|378|7|46|18|2.5|22|100|1 Stück
Zimtschnecke|Süßes|359|6|48|15|2|22|90|1 Stück
Puddingplunder|Süßes|337|6|38.7|17|1.3|17|100|1 Stück
Kirschplunder|Süßes|320|5|38.5|15.5|1.5|18|100|1 Stück
Apfeltasche|Süßes|298|3.5|33.5|16|1.5|14|110|1 Stück
Quarktasche (Topfengolatsche)|Süßes|318|8.5|35|15.5|1|16|110|1 Stück
Florentiner|Süßes|500|8|42|32|3|38|40|1 Stück
Kokosmakronen|Süßes|445|5|50|24|8|45|20|1 Stück
Vanillekipferl|Süßes|520|6|49.5|32|2.5|22|10|1 Stück
Zimtsterne|Süßes|417|8|53|17|5|52|10|1 Stück
Butterplätzchen|Süßes|479|6|60.5|23|1.5|28|10|1 Stück
Christstollen|Süßes|385|6|49.5|17|2.5|30|80|1 Scheibe
Quarkstollen|Süßes|349|8|48|13|2|25|80|1 Scheibe
Dominosteine|Süßes|389|5|61|12.5|3|48|10|1 Stück
Printen|Süßes|372|5.5|71|6|3|40|25|1 Stück
Pfeffernüsse|Süßes|377|5|75.5|5|2.5|45|10|1 Stück
Baumkuchen|Süßes|427|6|48.5|22.5|1.5|38|50|1 Stück
Gebrannte Mandeln|Süßes|505|13|47|28.5|7|43|100|1 Packung
Magenbrot|Süßes|376|5|69|7.5|3|42|100|1 Portion
Meringue mit Doppelrahm|Süßes|395|2.5|40|25|0|40|100|1 Portion
Vermicelles|Süßes|305|3|42|13|4|28|120|1 Portion
Kinderpunsch|Getränke|50|0|12|0|0|11|200|1 Tasse
Eiskaffee|Getränke|125|2.5|13|7|0|12|250|1 Glas
Kräuterquark|Saucen|99|10|3.5|5|0.4|3|100|1 Portion
Jägersoße|Saucen|65|1.5|5|4.3|0.5|1.5|100|1 Portion
Preiselbeeren (Kompott)|Saucen|175|0.3|41.5|0.2|1.5|40|30|1 Portion
Süßer Senf|Saucen|180|2|33.5|3.5|1.5|30|20|1 Portion
Glühwein|Getränke|95|0|11|0|0|10|200|1 Tasse
Federweißer|Getränke|65|0.3|8|0|0|7.5|200|1 Glas
Apfelwein|Getränke|40|0|1.5|0|0|1|300|1 Glas
Kaisersemmel|Brot|278|9|55|1.8|2.8|3|60|1 Semmel
Mohnsemmel|Brot|292|10|50|5|3.5|3|60|1 Semmel
Sesambrötchen|Brot|292|10|49|5.5|3.5|3|60|1 Brötchen
Schoko-Nikolaus|Süßes|535|7.7|55.6|30|1.5|54|100|1 Nikolaus (100 g)|weihnachtsmann schokoladen-nikolaus schokoladenweihnachtsmann hohlfigur vollmilch
Mini-Schoko-Nikolaus|Süßes|535|7.7|55.6|30|1.5|54|15|1 Mini-Nikolaus (15 g)|weihnachtsmann klein schokoladen-nikolaus schokoladenweihnachtsmann hohlfigur vollmilch
Schoko-Osterhase|Süßes|535|7.7|55.6|30|1.5|54|100|1 Osterhase (100 g)|hase ostern schokoladenhase schokohase hohlfigur vollmilch
Mini-Schoko-Osterhase|Süßes|535|7.7|55.6|30|1.5|54|15|1 Mini-Hase (15 g)|hase ostern klein schokoladenhase schokohase hohlfigur vollmilch
Schoko-Ostereier (gefüllt, mini)|Süßes|520|6|59|28|1.5|56|6|1 Ei|ostern schokoeier ostereier schokolade
Adventskalender-Schokolade|Süßes|535|7.7|55.6|30|1.5|54|5|1 Türchen|adventskalender schokolade vollmilch
Schokoladentäfelchen (mini)|Süßes|535|7.7|55.6|30|1.5|54|17|1 Täfelchen|mini schokolade minis vollmilch
Pralinen (gemischt)|Süßes|500|5|50|30|2|45|12|1 Praline|praline konfekt
Marzipankartoffeln|Süßes|450|7|55|21|4|50|8|1 Stück|marzipan
Elisenlebkuchen|Süßes|420|7|51|19|5|38|75|1 Stück|lebkuchen nürnberger
Schoko-Lebkuchen|Süßes|400|5.5|66|12.5|3.5|42|25|1 Stück|lebkuchen schokolade
Lebkuchenherz|Süßes|380|4.5|78|4.5|2.5|47|100|1 kleines Herz|lebkuchen herz jahrmarkt
Stollenkonfekt|Süßes|430|6|52|21.5|2.5|35|15|1 Stück|stollen christstollen
Spitzbuben|Süßes|470|5|61|22|1.5|30|10|1 Stück|plätzchen kekse marmelade
Eierpunsch|Getränke|140|2|15|3|0|14|200|1 Tasse|punsch weihnachtsmarkt eierlikör
Weiße Schokolade|Süßes|540|6|59|31|0.2|59|25|1 Riegel|schokolade weiss
`.trim();

const BASE_FOODS = BASE_FOODS_RAW.split('\n').map((l, i) => {
  const [name, cat, kcal, p, c, f, fib, sug, pg, pn, kw] = l.split('|');
  return { id: 'base:' + i, src: 'base', name, cat, n: { kcal:+kcal, p:+p, c:+c, f:+f, fib:+fib, sug:+sug, salt:0 },
    serving: +pg ? { g:+pg, label: pn || (pg + ' g') } : null, ...(kw ? { kw } : {}) };
});
