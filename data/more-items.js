/**
 * Everyday Triad staples beyond the original 49-item list.
 * `base` is the Food Lion store-brand package price on the October 18, 2026
 * scale. prices.js multiplies it by each chain's factor. Not a live register.
 * Food is SNAP-eligible through its aisle. Hot deli, alcohol, and non-food
 * set snap: false when the aisle would otherwise include them.
 *
 * Spec: [id, name, size, aisle, base, extra?]
 * extra.n / extra.brand — name-brand price and label (conventional chains)
 * extra.p / extra.premium — premium price and label
 * extra.all — name brand is also carried at Aldi and Lidl
 * extra.org — premium is carried at every chain (organic produce)
 * extra.snap — false when this package is not SNAP-eligible
 * extra.dept — quality department when it is not the aisle default
 */

export const moreItemSpecs = [
  // Produce
  ["carrots", "Carrots", "2 lb", "Produce", 1.99, { p: 2.79, premium: "Organic carrots", org: true, tags: ["Organic"] }],
  ["babycarrots", "Baby carrots", "1 lb", "Produce", 1.79, { p: 2.49, premium: "Organic baby carrots", org: true, tags: ["Organic"] }],
  ["celery", "Celery", "1 bunch", "Produce", 1.79],
  ["grapes", "Red grapes", "1 lb", "Produce", 2.49, { p: 3.49, premium: "Organic red grapes", org: true, tags: ["Organic"] }],
  ["avocados", "Avocados", "4 count", "Produce", 3.99, { p: 4.99, premium: "Organic avocados", org: true, tags: ["Organic"] }],
  ["lemons", "Lemons", "1 lb", "Produce", 2.29, { p: 2.99, premium: "Organic lemons", org: true, tags: ["Organic"] }],
  ["peppers", "Bell peppers", "1 lb", "Produce", 2.99, { p: 3.99, premium: "Organic bell peppers", org: true, tags: ["Organic"] }],
  ["cucumbers", "Cucumbers", "1 lb", "Produce", 1.49],
  ["garlic", "Garlic", "1 head", "Produce", 0.79],
  ["sweets", "Sweet potatoes", "3 lb", "Produce", 3.99, { p: 4.99, premium: "Organic sweet potatoes", org: true, tags: ["Organic"] }],
  ["romaine", "Romaine hearts", "3 count", "Produce", 3.49, { p: 4.49, premium: "Organic romaine", org: true, tags: ["Organic"] }],
  ["blueberries", "Blueberries", "6 oz", "Produce", 3.49, { p: 4.49, premium: "Organic blueberries", org: true, tags: ["Organic"] }],
  ["greenbeans", "Green beans", "1 lb", "Produce", 2.49],
  ["corn", "Sweet corn", "4 count", "Produce", 2.99],
  ["mushrooms", "White mushrooms", "8 oz", "Produce", 2.49],
  ["spinach", "Baby spinach", "5 oz", "Produce", 2.99, { p: 3.99, premium: "Organic baby spinach", org: true, tags: ["Organic"] }],
  ["kale", "Kale", "1 bunch", "Produce", 2.29, { p: 2.99, premium: "Organic kale", org: true, tags: ["Organic"] }],
  ["cabbage", "Green cabbage", "1 head", "Produce", 1.99],
  ["zucchini", "Zucchini", "1 lb", "Produce", 1.69],
  ["oranges", "Navel oranges", "3 lb", "Produce", 4.49, { p: 5.49, premium: "Organic oranges", org: true, tags: ["Organic"] }],
  ["pears", "Bartlett pears", "3 lb", "Produce", 4.99],
  ["cherrytomatoes", "Cherry tomatoes", "12 oz", "Produce", 3.49, { p: 4.29, premium: "Organic cherry tomatoes", org: true, tags: ["Organic"] }],
  ["cilantro", "Cilantro", "1 bunch", "Produce", 0.99],
  ["cauliflower", "Cauliflower", "1 head", "Produce", 2.99, { p: 3.99, premium: "Organic cauliflower", org: true, tags: ["Organic"] }],
  ["asparagus", "Asparagus", "1 lb", "Produce", 3.49],

  // Meat and seafood
  ["turkey", "Ground turkey", "1 lb", "Meat", 4.49, { p: 6.49, premium: "Organic ground turkey" }],
  ["wholechicken", "Whole chicken", "5 lb", "Meat", 7.45],
  ["thighs", "Chicken thighs", "3 lb", "Meat", 6.87],
  ["drumsticks", "Chicken drumsticks", "3 lb", "Meat", 4.47],
  ["sausage", "Italian sausage", "1 lb", "Meat", 4.99, { n: 5.99, brand: "Johnsonville" }],
  ["breakfastsausage", "Breakfast sausage", "12 oz", "Meat", 3.49, { n: 4.79, brand: "Jimmy Dean" }],
  ["brats", "Bratwurst", "19 oz", "Meat", 4.99, { n: 5.99, brand: "Johnsonville" }],
  ["hotdogs", "Hot dogs", "12 oz", "Meat", 2.49, { n: 3.99, brand: "Hebrew National" }],
  ["stew", "Beef stew meat", "1 lb", "Meat", 6.99],
  ["chuck", "Chuck roast", "2 lb", "Meat", 9.98],
  ["steak", "New York strip steak", "1 lb", "Meat", 13.99],
  ["groundpork", "Ground pork", "1 lb", "Meat", 3.99],
  ["porktender", "Pork tenderloin", "1.5 lb", "Meat", 6.99],
  ["shrimp", "Shrimp", "1 lb", "Meat", 8.99, { p: 12.99, premium: "Wild shrimp" }],
  ["tilapia", "Tilapia fillets", "1 lb", "Meat", 6.49],
  ["cod", "Cod fillets", "1 lb", "Meat", 8.99],

  // Deli
  ["slicedturkey", "Sliced turkey", "1 lb", "Deli", 7.99, { n: 10.99, brand: "Boar's Head", dept: "meat" }],
  ["slicedham", "Sliced ham", "1 lb", "Deli", 6.99, { n: 9.49, brand: "Boar's Head", dept: "meat" }],
  ["rotisserie", "Rotisserie chicken", "1 ct", "Deli", 7.99, { snap: false, dept: "meat" }],
  ["potatosalad", "Potato salad", "1 lb", "Deli", 4.49],
  ["macsalad", "Macaroni salad", "1 lb", "Deli", 4.29],
  ["coleslaw", "Coleslaw", "1 lb", "Deli", 3.99],
  ["chickensalad", "Chicken salad", "1 lb", "Deli", 7.49, { dept: "meat" }],
  ["hummus", "Classic hummus", "10 oz", "Deli", 3.49, { n: 4.29, brand: "Sabra" }],

  // Dairy
  ["milk2", "2% milk", "1 gal", "Dairy", 3.49, { p: 6.29, premium: "Organic 2% milk", org: true, tags: ["Organic"] }],
  ["skimmilk", "Skim milk", "1 gal", "Dairy", 3.29],
  ["halfhalf", "Half and half", "32 fl oz", "Dairy", 2.79, { n: 3.49, brand: "Land O Lakes" }],
  ["heavycream", "Heavy cream", "16 fl oz", "Dairy", 3.49],
  ["creamer", "Coffee creamer", "32 fl oz", "Dairy", 3.49, { n: 4.79, brand: "Coffee mate" }],
  ["almondmilk", "Almond milk", "64 fl oz", "Dairy", 2.99, { n: 3.79, brand: "Almond Breeze" }],
  ["mozzarella", "Shredded mozzarella", "8 oz", "Dairy", 2.49, { n: 3.49, brand: "Sargento" }],
  ["swiss", "Swiss cheese", "8 oz", "Dairy", 3.29],
  ["parmesan", "Grated parmesan", "5 oz", "Dairy", 2.99, { n: 4.29, brand: "Kraft" }],
  ["creamcheese", "Cream cheese", "8 oz", "Dairy", 2.19, { n: 3.29, brand: "Philadelphia" }],
  ["sourcream", "Sour cream", "16 oz", "Dairy", 1.99, { n: 2.79, brand: "Daisy" }],
  ["cottage", "Cottage cheese", "16 oz", "Dairy", 2.49],
  ["stringcheese", "String cheese", "12 count", "Dairy", 3.99, { n: 5.49, brand: "Sargento" }],
  ["yogurtcups", "Yogurt cups", "4 × 5.3 oz", "Dairy", 2.99, { n: 4.49, brand: "Yoplait" }],

  // Bakery
  ["bagels", "Plain bagels", "6 count", "Bakery", 3.29, { n: 4.29, brand: "Thomas" }],
  ["muffins", "English muffins", "6 count", "Bakery", 2.79, { n: 3.79, brand: "Thomas" }],
  ["tortillas", "Flour tortillas", "10 count", "Bakery", 2.29, { n: 3.29, brand: "Mission" }],
  ["pita", "Pita bread", "6 count", "Bakery", 2.49],
  ["hotdogbuns", "Hot dog buns", "8 count", "Bakery", 1.69],
  ["subrolls", "Sub rolls", "6 count", "Bakery", 2.99],
  ["croissants", "Butter croissants", "4 count", "Bakery", 3.99],
  ["donuts", "Glazed donuts", "6 count", "Bakery", 3.99],
  ["garlicbread", "Garlic bread", "14 oz", "Bakery", 2.99],

  // Frozen
  ["fries", "French fries", "32 oz", "Frozen", 2.99, { n: 4.29, brand: "Ore-Ida" }],
  ["hashbrowns", "Frozen hash browns", "32 oz", "Frozen", 2.79],
  ["nuggets", "Chicken nuggets", "29 oz", "Frozen", 5.99, { n: 7.49, brand: "Tyson" }],
  ["waffles", "Frozen waffles", "10 count", "Frozen", 2.49, { n: 3.29, brand: "Eggo" }],
  ["fbroccoli", "Frozen broccoli", "12 oz", "Frozen", 1.49],
  ["fberries", "Frozen mixed berries", "16 oz", "Frozen", 3.99],
  ["fcorn", "Frozen corn", "16 oz", "Frozen", 1.29],
  ["fspinach", "Frozen spinach", "10 oz", "Frozen", 1.39],
  ["burritos", "Frozen burritos", "8 count", "Frozen", 5.99],
  ["fmeatballs", "Frozen meatballs", "26 oz", "Frozen", 5.49],
  ["fishsticks", "Fish sticks", "19 oz", "Frozen", 4.49, { n: 5.49, brand: "Gorton's" }],
  ["bfastsandwich", "Frozen breakfast sandwiches", "4 count", "Frozen", 5.99],
  ["pizzasnacks", "Pepperoni pizza snacks", "20 oz", "Frozen", 3.99, { n: 4.79, brand: "Totino's" }],
  ["whipped", "Whipped topping", "8 oz", "Frozen", 1.69, { n: 2.49, brand: "Cool Whip" }],

  // Breakfast
  ["cornflakes", "Corn flakes", "18 oz", "Breakfast", 2.49, { n: 4.29, brand: "Kellogg's" }],
  ["oatmeal", "Instant oatmeal", "10 count", "Breakfast", 2.79, { n: 3.99, brand: "Quaker" }],
  ["granola", "Granola", "12 oz", "Breakfast", 3.99, { p: 5.49, premium: "Organic granola" }],
  ["pancake", "Pancake mix", "32 oz", "Breakfast", 2.49, { n: 3.79, brand: "Bisquick" }],
  ["syrup", "Pancake syrup", "12 fl oz", "Breakfast", 3.29, { n: 4.29, brand: "Pearl Milling" }],
  ["pastries", "Toaster pastries", "8 count", "Breakfast", 2.49, { n: 3.49, brand: "Pop-Tarts" }],
  ["farina", "Farina cereal", "18 oz", "Breakfast", 3.49, { n: 4.29, brand: "Cream of Wheat" }],
  ["bfastbars", "Breakfast bars", "8 count", "Breakfast", 3.49, { n: 4.49, brand: "Nutri-Grain" }],

  // Pantry, pasta, rice, grains
  ["macaroni", "Elbow macaroni", "16 oz", "Pantry", 1.19, { n: 1.89, brand: "Barilla" }],
  ["maccheese", "Macaroni and cheese", "7.25 oz", "Pantry", 0.99, { n: 1.49, brand: "Kraft" }],
  ["brownrice", "Brown rice", "2 lb", "Pantry", 2.49, { n: 3.29, brand: "Minute" }],
  ["quinoa", "Quinoa", "16 oz", "Pantry", 3.99, { p: 5.49, premium: "Organic quinoa" }],
  ["ramen", "Ramen noodles", "12 × 3 oz", "Pantry", 2.99, { n: 3.49, brand: "Maruchan" }],
  ["lentils", "Dry lentils", "16 oz", "Pantry", 1.69],
  ["pintos", "Dry pinto beans", "1 lb", "Pantry", 1.49],
  ["couscous", "Couscous", "16 oz", "Pantry", 2.29],
  ["stuffing", "Stuffing mix", "6 oz", "Pantry", 1.99, { n: 2.79, brand: "Stove Top" }],
  ["alfredo", "Alfredo sauce", "15 oz", "Pantry", 2.49, { n: 3.29, brand: "Classico" }],

  // Canned and jarred
  ["dicedtomatoes", "Diced tomatoes", "14.5 oz", "Canned", 1.09, { n: 1.49, brand: "Hunt's" }],
  ["tomatopaste", "Tomato paste", "6 oz", "Canned", 0.79],
  ["tomatosoup", "Tomato soup", "10.75 oz", "Canned", 1.29, { n: 1.79, brand: "Campbell's" }],
  ["chickensoup", "Chicken noodle soup", "10.75 oz", "Canned", 1.29, { n: 1.79, brand: "Campbell's" }],
  ["ccorn", "Canned corn", "15 oz", "Canned", 0.89, { n: 1.19, brand: "Del Monte" }],
  ["cbeans", "Canned green beans", "14.5 oz", "Canned", 0.89, { n: 1.19, brand: "Del Monte" }],
  ["chickpeas", "Chickpeas", "15 oz", "Canned", 0.99],
  ["refried", "Refried beans", "16 oz", "Canned", 1.29, { n: 1.79, brand: "Old El Paso" }],
  ["peaches", "Canned peaches", "15 oz", "Canned", 1.49, { n: 1.99, brand: "Del Monte" }],
  ["applesauce", "Applesauce", "24 oz", "Canned", 1.99, { n: 2.79, brand: "Mott's" }],
  ["chili", "Canned chili", "15 oz", "Canned", 1.79, { n: 2.49, brand: "Hormel" }],
  ["ravioli", "Canned ravioli", "15 oz", "Canned", 1.49, { n: 1.99, brand: "Chef Boyardee" }],

  // Condiments and sauces
  ["mustard", "Yellow mustard", "20 oz", "Condiments", 1.29, { n: 1.99, brand: "French's" }],
  ["bbq", "Barbecue sauce", "18 oz", "Condiments", 1.79, { n: 2.79, brand: "Sweet Baby Ray's" }],
  ["ranch", "Ranch dressing", "16 fl oz", "Condiments", 2.29, { n: 3.29, brand: "Hidden Valley" }],
  ["italiandressing", "Italian dressing", "16 fl oz", "Condiments", 1.99, { n: 2.79, brand: "Wish-Bone" }],
  ["hotsauce", "Hot sauce", "5 fl oz", "Condiments", 1.79, { n: 3.49, brand: "Tabasco", all: true }],
  ["soysauce", "Soy sauce", "10 fl oz", "Condiments", 1.99, { n: 2.99, brand: "Kikkoman", all: true }],
  ["salsa", "Salsa", "16 oz", "Condiments", 2.49, { n: 3.49, brand: "Tostitos" }],
  ["jelly", "Grape jelly", "18 oz", "Condiments", 1.99, { n: 2.79, brand: "Smucker's" }],
  ["honey", "Honey", "12 oz", "Condiments", 3.99, { p: 6.49, premium: "Local honey" }],
  ["pickles", "Dill pickles", "24 fl oz", "Condiments", 2.49, { n: 3.49, brand: "Vlasic" }],
  ["vinegar", "White vinegar", "16 fl oz", "Condiments", 1.49],
  ["worcestershire", "Worcestershire sauce", "10 fl oz", "Condiments", 2.29, { n: 3.49, brand: "Lea & Perrins" }],

  // Baking and spices
  ["sugar", "Granulated sugar", "4 lb", "Baking", 3.49, { n: 4.49, brand: "Domino" }],
  ["brownsugar", "Brown sugar", "16 oz", "Baking", 1.99],
  ["powdersugar", "Powdered sugar", "16 oz", "Baking", 1.99],
  ["bakingsoda", "Baking soda", "16 oz", "Baking", 1.19, { n: 1.49, brand: "Arm & Hammer" }],
  ["bakingpowder", "Baking powder", "8.1 oz", "Baking", 1.99],
  ["vanilla", "Vanilla extract", "2 fl oz", "Baking", 3.49],
  ["chocchips", "Chocolate chips", "12 oz", "Baking", 2.99, { n: 3.79, brand: "Nestle" }],
  ["salt", "Table salt", "26 oz", "Baking", 1.09, { n: 1.39, brand: "Morton" }],
  ["cinnamon", "Ground cinnamon", "2.37 oz", "Baking", 2.49],
  ["pepper", "Black pepper", "3 oz", "Baking", 2.99],
  ["garlicpowder", "Garlic powder", "3.12 oz", "Baking", 2.49],
  ["oliveoil", "Olive oil", "17 fl oz", "Baking", 6.99, { n: 8.99, brand: "Bertolli" }],
  ["cornstarch", "Cornstarch", "16 oz", "Baking", 1.69, { n: 2.19, brand: "Argo" }],
  ["cookingspray", "Cooking spray", "8 oz", "Baking", 2.99, { n: 3.79, brand: "PAM" }],

  // Snacks
  ["tortillachips", "Tortilla chips", "11 oz", "Snacks", 2.49, { n: 3.79, brand: "Tostitos" }],
  ["pretzels", "Pretzels", "16 oz", "Snacks", 2.49, { n: 3.49, brand: "Snyder's" }],
  ["crackers", "Round crackers", "13.7 oz", "Snacks", 2.99, { n: 4.29, brand: "Ritz" }],
  ["grahams", "Graham crackers", "14.4 oz", "Snacks", 2.99, { n: 3.99, brand: "Honey Maid" }],
  ["popcorn", "Microwave popcorn", "3 count", "Snacks", 2.49, { n: 3.49, brand: "Orville Redenbacher's" }],
  ["granolabars", "Granola bars", "8 count", "Snacks", 2.99, { n: 4.29, brand: "Nature Valley" }],
  ["cookies", "Sandwich cookies", "13 oz", "Snacks", 3.49, { n: 4.79, brand: "Oreo" }],
  ["nuts", "Mixed nuts", "16 oz", "Snacks", 5.99, { n: 7.99, brand: "Planters" }],
  ["raisins", "Raisins", "12 oz", "Snacks", 2.49, { n: 3.29, brand: "Sun-Maid" }],
  ["candy", "Chocolate candy bars", "6 count", "Snacks", 5.99, { n: 6.99, brand: "Snickers" }],
  ["ricecakes", "Rice cakes", "4.9 oz", "Snacks", 2.29, { n: 2.99, brand: "Quaker" }],
  ["fruitsnacks", "Fruit snacks", "10 count", "Snacks", 2.79, { n: 3.49, brand: "Welch's" }],

  // Drinks
  ["applejuice", "Apple juice", "64 fl oz", "Drinks", 2.79, { n: 3.49, brand: "Mott's" }],
  ["cranberry", "Cranberry juice", "64 fl oz", "Drinks", 3.29, { n: 3.99, brand: "Ocean Spray" }],
  ["lemonade", "Lemonade", "52 fl oz", "Drinks", 2.49],
  ["icedtea", "Iced tea", "52 fl oz", "Drinks", 2.19, { n: 2.79, brand: "Luzianne" }],
  ["teabags", "Black tea", "20 count", "Drinks", 2.49, { n: 3.49, brand: "Lipton" }],
  ["sportsdrink", "Sports drink", "8 × 20 fl oz", "Drinks", 4.99, { n: 6.49, brand: "Gatorade" }],
  ["sparkling", "Sparkling water", "12 × 12 fl oz", "Drinks", 3.99, { n: 5.49, brand: "LaCroix" }],
  ["energy", "Energy drinks", "4 × 16 fl oz", "Drinks", 6.49, { n: 8.49, brand: "Monster" }],
  ["coffeepods", "Coffee pods", "12 count", "Drinks", 6.99, { n: 8.99, brand: "Green Mountain" }],
  ["cocoa", "Hot cocoa mix", "12 oz", "Drinks", 2.49, { n: 3.29, brand: "Swiss Miss" }],
  ["juiceboxes", "Juice boxes", "8 × 6.75 fl oz", "Drinks", 2.49, { n: 3.29, brand: "Capri Sun" }],
  ["beer", "Lager beer", "6 × 12 fl oz", "Drinks", 7.99, { n: 9.49, brand: "Budweiser", snap: false }],
  ["wine", "Table wine", "750 ml", "Drinks", 8.99, { n: 12.99, brand: "Barefoot", snap: false }],

  // Baby and kids. Food follows the aisle. Diapers and wipes do not.
  ["formula", "Infant formula", "12.5 oz", "Baby", 16.99, { n: 22.99, brand: "Similac" }],
  ["babypouches", "Baby food pouches", "4 × 4 oz", "Baby", 3.49, { n: 4.99, brand: "Gerber" }],
  ["babycereal", "Baby cereal", "8 oz", "Baby", 2.49, { n: 3.49, brand: "Gerber" }],
  ["diapers", "Diapers", "44 count", "Baby", 12.99, { n: 16.99, brand: "Pampers", snap: false }],
  ["wipes", "Baby wipes", "72 count", "Baby", 4.99, { n: 5.99, brand: "Huggies", snap: false }],

  // Household and paper. Not SNAP-eligible.
  ["pods", "Laundry pods", "42 count", "Household", 8.99, { n: 12.99, brand: "Tide" }],
  ["sheets", "Dryer sheets", "80 count", "Household", 3.99, { n: 5.49, brand: "Bounce" }],
  ["cleaner", "All-purpose cleaner", "32 fl oz", "Household", 2.99, { n: 4.29, brand: "Lysol" }],
  ["bleach", "Bleach", "81 fl oz", "Household", 3.49, { n: 4.29, brand: "Clorox" }],
  ["dishpods", "Dishwasher pods", "20 count", "Household", 5.99, { n: 7.99, brand: "Cascade" }],
  ["sponges", "Sponges", "6 count", "Household", 2.49],
  ["plates", "Paper plates", "50 count", "Household", 3.99, { n: 5.49, brand: "Dixie" }],
  ["napkins", "Paper napkins", "200 count", "Household", 2.99],
  ["foodbags", "Storage bags", "40 count", "Household", 3.49, { n: 4.79, brand: "Ziploc" }],
  ["wrap", "Plastic wrap", "200 sq ft", "Household", 2.79, { n: 3.49, brand: "Saran" }],
  ["tissues", "Facial tissue", "240 count", "Household", 2.49, { n: 3.49, brand: "Kleenex" }],

  // Personal care. Not SNAP-eligible, including vitamins and pain relievers.
  ["shampoo", "Shampoo", "12.6 fl oz", "Personal", 3.99, { n: 5.99, brand: "Pantene" }],
  ["toothpaste", "Toothpaste", "4.8 oz", "Personal", 1.99, { n: 3.49, brand: "Crest" }],
  ["deodorant", "Deodorant", "2.6 oz", "Personal", 3.49, { n: 4.99, brand: "Degree" }],
  ["soap", "Bar soap", "8 count", "Personal", 4.99, { n: 6.49, brand: "Dove" }],
  ["handsoap", "Hand soap", "7.5 fl oz", "Personal", 1.99, { n: 2.79, brand: "Softsoap" }],
  ["lotion", "Body lotion", "18 fl oz", "Personal", 4.49, { n: 5.99, brand: "Jergens" }],
  ["pads", "Menstrual pads", "36 count", "Personal", 6.99, { n: 8.49, brand: "Always" }],
  ["razors", "Disposable razors", "4 count", "Personal", 6.99, { n: 9.99, brand: "Gillette" }],
  ["sunscreen", "Sunscreen", "6 fl oz", "Personal", 7.99, { n: 9.99, brand: "Coppertone" }],
  ["mouthwash", "Mouthwash", "33.8 fl oz", "Personal", 4.49, { n: 6.49, brand: "Listerine" }],
  ["ibuprofen", "Ibuprofen", "24 count", "Personal", 3.99, { n: 5.49, brand: "Advil" }],
  ["vitamins", "Multivitamin", "100 count", "Personal", 8.99, { n: 12.99, brand: "Centrum" }],

  // Pet. Not SNAP-eligible.
  ["dogfood", "Dry dog food", "15 lb", "Pet", 12.99, { n: 16.99, brand: "Pedigree" }],
  ["dogcans", "Canned dog food", "12 × 13.2 oz", "Pet", 11.99, { n: 13.99, brand: "Alpo" }],
  ["dogtreats", "Dog treats", "16 oz", "Pet", 4.99, { n: 6.49, brand: "Milk-Bone" }],
  ["catfood", "Dry cat food", "7 lb", "Pet", 8.99, { n: 11.49, brand: "Purina" }],
  ["catcans", "Canned cat food", "24 × 5.5 oz", "Pet", 16.99, { n: 18.99, brand: "Friskies" }],
  ["litter", "Cat litter", "20 lb", "Pet", 7.99, { n: 11.99, brand: "Tidy Cats" }],
];
