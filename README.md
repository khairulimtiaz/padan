# Padan

Picks complete outfits from one person's wardrobe and learns from what she chooses. Plain HTML, CSS and JavaScript, with no build step, server or accounts.

## Put it online

1. Create a public GitHub repository and upload everything in this folder, keeping the `fonts` folder.
2. In the repository, open Settings, then Pages. Choose "Deploy from a branch", `main`, `/ (root)`, and save.
3. After a minute or two the page shows the app's link.

**Never upload the wardrobe file or a backup.** They contain her photos, and the repository is public. `.gitignore` blocks them for git, but not for drag-and-drop uploads.

## Set it up on her iPhone

1. Open the link in Safari, tap Share, then "Add to Home Screen".
2. Open Padan from the new icon. Do this before loading anything, because the icon and Safari can keep separate storage.
3. Save `padan-wardrobe.json` to Files, then tap "Load my wardrobe file".

## Updating

Push to `main`. Her wardrobe and history are stored on her phone and are not touched. Keep the database name, store names and item ids the same in `store.js`.

## Files

| File | Job |
|---|---|
| `engine.js` | Outfit rules, ranking, learning, backup checks. No screen code, so it can be tested in Node |
| `store.js` | Saves to IndexedDB on the phone |
| `photo.js` | Cuts items out of photos, evens out the lighting, guesses the colour |
| `vendor/` | ONNX Runtime Web, the small U-2-Net cutter, and TinyCLIP, which tells jackets from tops. Fetched on first use and run on the phone |
| `extras.js` | Weather (Open-Meteo), shop search (public Shopify Storefront API), and the "Which one?" picture |
| `app.js`, `style.css` | Screens |
| `sw.js` | Opens the app offline |

The repeat limits are `LOOK_DAYS` and `GARMENT_DAYS` at the top of `engine.js`. The starting colour and pattern opinions are in `PRIOR`.

The fonts are DynaPuff and Nunito, under the SIL Open Font License (`fonts/LICENSE.txt`).

When you change a script or the stylesheet, raise `?v=` in `index.html` and `sw.js`, and the `CACHE` number in `sw.js`, so phones never mix old and new files.

## What leaves the phone

Nothing, until she turns on weather (the city's rounded coordinates go to Open-Meteo) or looks for a tudung or taps a shop (a phrase such as "navy hijab" goes to that shop). To add a shop, put it in `extras.js` and in the `connect-src` list in `index.html`. Weather data is by Open-Meteo, CC BY 4.0.
