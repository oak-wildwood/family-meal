# Installing the two apps on a phone

Family Meal is two installable apps on one site ([ADR 0008](decisions/0008-admin-is-its-own-app.md)):

| App                                    | Address   | Icon                      | Share sheet                                   |
| -------------------------------------- | --------- | ------------------------- | --------------------------------------------- |
| Family Meal (the recipes)              | `/`       | White plate on brown      | No                                            |
| Household (plan, pantry, import, edit) | `/admin/` | Amber plate on near-black | Yes: "Household" imports a shared recipe link |

The recipe site's scope (`/`) contains the household app's (`/admin/`). Chrome won't offer to
install the inner app once the outer one is installed, so the order matters.

## Android (Chrome)

1. If the Family Meal icon is already on the home screen, long-press it and remove it
   (Uninstall or Remove). Nothing is lost: recipes and your sign-in live on the site.
2. In Chrome, open the site's `/admin/` and sign in.
3. Chrome menu (⋮) → **Install app** (or **Add to Home screen**, then **Install**). The
   Household icon appears.
4. In Chrome, open the site's home page `/`.
5. Chrome menu (⋮) → **Install app**. The Family Meal icon appears.
6. Check the share sheet: share a recipe link from another app and pick **Household**. If it
   isn't listed, restart the phone; Android can take a while to pick up a new share target.

## iPhone (Safari)

Share → **Add to Home Screen**, from `/admin/` for Household and from `/` for Family Meal.
Order doesn't matter on iOS, but iOS has no share target, so importing a link means opening
Household and pasting it.

## When an icon goes wrong

- **Two icons that look the same, or Household opens the recipe site:** the household app was
  installed before its own icon shipped, or after the site's. Remove both, then follow the
  steps above in order.
- **Edit on a recipe opens inside the Family Meal window:** expected. Both apps share one site,
  so the recipe app shows the editor in its own window. After publishing, **Open recipe** takes you back.
