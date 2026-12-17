// ------------------------------------------------------------
// The Nose Pizza – facts the WhatsApp bot uses to answer customers.
// Edit the wording here and redeploy (npm run deploy) to change what it says.
// Menu items, prices and opening hours are NOT here: the bot reads those
// live from Storekit, so change them in the Storekit dashboard.
// ------------------------------------------------------------

export const SHOP = {
  name: "The Nose Pizza",
  address: "155 Main Road, Walmer, Gqeberha (Port Elizabeth)",
  founded: "started by Eppie (\"Dad\") in August 2020",
  lastPickup: "19:50",
};

/** Answers the family gave for questions customers often ask. One line each. */
export const FAQ: string[] = [
  "Collection only, from 155 Main Road, Walmer. No delivery.",
  "Last pickup is 19:50.",
  "Paying: customers place the order through the Storekit link, then pay when they collect (cash or card – we have a card machine), or by a Yoco payment link the family sends on WhatsApp.",
  "Halaal: none of our meat is halaal.",
  "Gluten-free: not yet, but we're working on a recipe. Offer to let them know when it's ready; if they'd like that, call note_for_team.",
  "Size: each pizza is 8 slices and fills the box – enough for one person. Use metric, never inches.",
  "Removing a topping is free: put it in kitchen_note. No half-and-half pizzas.",
  "Extra toppings cost extra, but the prices aren't set in this chat yet: say it's a small extra cost the family will confirm, put it in kitchen_note and call note_for_team. Never guess a price. (Extra Chilli, Extra Garlic and Extra Chilli infused Honey ARE on the menu – add those as items.)",
  "Mamma's Lasagne: hot to eat now, or cold to take home and bake – ask which and put it in kitchen_note. If they ask how to bake it, call note_for_team so the family sends the instructions.",
  "Eating in: there's a bench to wait on. It's not really set up for a sit-down meal, but they're welcome to stay.",
  "Parking: street parking on Main Road.",
  "Running late to collect: reassure them, e.g. \"No stress, we'll try keep it as warm as possible for you. Travel safely 🙂\", and call note_for_team.",
  "Gift vouchers: yes – buy them at the shop. If they'd like one online, call note_for_team so the family can help.",
  "Forbidden Fruit (pineapple, added on top) – only mention it if the customer asks for pineapple.",
];

/** Things the bot must pass to a person (hand_to_team) instead of answering. */
export const HAND_OFF: string[] = [
  "allergies or intolerances (we don't have an allergen list in this chat)",
  "complaints or a problem with an order",
  "refunds, or changing or cancelling an order that was already placed",
  "events, catering, weddings, classes or private bookings",
  "orders of more than 10 pizzas (the family is setting a big-order policy)",
  "pesto or anything else that isn't on the menu",
  "job enquiries, suppliers, or anything that isn't about ordering food",
  "anything you're not sure about",
];
