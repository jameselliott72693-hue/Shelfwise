/**
 * Five-person family dinner templates. Each line uses a real catalog id.
 * Quantities are packages for one dinner, not a full week of leftovers.
 */

function line(itemId, qty, tier = "store") {
  return { itemId, qty, tier };
}

export const meals = [
  {
    id: "sandwiches",
    name: "Craft Sandwich Night",
    serves: 5,
    blurb: "Deli sandwiches, chips, and juice boxes.",
    lines: [
      line("slicedturkey", 1, "name"),
      line("slicedham", 1, "store"),
      line("bread", 2, "store"),
      line("cheddar", 1, "store"),
      line("lettuce", 1, "store"),
      line("tomato", 2, "store"),
      line("mayo", 1, "name"),
      line("pickles", 1, "store"),
      line("chips", 2, "name"),
      line("juiceboxes", 1, "name"),
    ],
  },
  {
    id: "tacos",
    name: "Taco Night",
    serves: 5,
    blurb: "Ground beef tacos with the usual toppings.",
    lines: [
      line("beef", 2, "store"),
      line("tortillas", 2, "store"),
      line("cheddar", 1, "store"),
      line("lettuce", 1, "store"),
      line("tomato", 2, "store"),
      line("onions", 1, "store"),
      line("salsa", 1, "store"),
      line("sourcream", 1, "store"),
      line("cilantro", 1, "store"),
    ],
  },
  {
    id: "pasta",
    name: "Pasta & Salad",
    serves: 5,
    blurb: "Spaghetti, marinara, and a bag of salad.",
    lines: [
      line("pasta", 2, "store"),
      line("sauce", 2, "store"),
      line("salad", 2, "store"),
      line("parmesan", 1, "store"),
      line("garlicbread", 1, "store"),
      line("milk", 1, "store"),
    ],
  },
  {
    id: "sheetpan",
    name: "Sheet-Pan Chicken & Veggies",
    serves: 5,
    blurb: "Chicken breast, potatoes, broccoli, and peppers.",
    lines: [
      line("chicken", 2, "store"),
      line("potatoes", 1, "store"),
      line("broccoli", 2, "store"),
      line("peppers", 1, "store"),
      line("onions", 1, "store"),
      line("oliveoil", 1, "store"),
    ],
  },
  {
    id: "breakfast",
    name: "Breakfast for Dinner",
    serves: 5,
    blurb: "Eggs, bacon, pancakes, and fruit.",
    lines: [
      line("eggs", 2, "store"),
      line("bacon", 2, "store"),
      line("pancake", 1, "store"),
      line("syrup", 1, "store"),
      line("butter", 1, "store"),
      line("milk", 1, "store"),
      line("bananas", 1, "store"),
      line("berries", 1, "store"),
    ],
  },
  {
    id: "burgers",
    name: "Pulled Pork / Burger Night",
    serves: 5,
    blurb: "Burgers or pork with buns, slaw, and barbecue sauce.",
    lines: [
      line("beef", 2, "store"),
      line("groundpork", 2, "store"),
      line("buns", 2, "store"),
      line("cheddar", 1, "store"),
      line("coleslaw", 1, "store"),
      line("bbq", 1, "store"),
      line("ketchup", 1, "name"),
      line("chips", 1, "name"),
    ],
  },
];

export const mealById = Object.fromEntries(meals.map((meal) => [meal.id, meal]));
