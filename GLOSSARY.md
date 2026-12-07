# Glossary

Words this project uses with a specific meaning. Decisions behind them are in
[docs/decisions](docs/decisions/README.md).

**Household.** The people who share a pantry and a meal plan. One `households` row; the site has
one household ([0007](docs/decisions/0007-households-and-roles.md)).

**Admin.** A household member with the `admin` role: edits and publishes recipes, uploads photos,
and invites, changes or removes members. A household always keeps at least one.

**Member.** A household member with the `member` role: reads and edits the pantry and the meal
plan, and reads recipes like anyone else.

**Public viewer.** Anyone without a household membership, signed in or not. Reads recipes and
cook mode only.

**Admin mode.** Edit affordances on public recipe pages, shown only in an admin's browser after
the page loads, never in the HTML the server sends.
