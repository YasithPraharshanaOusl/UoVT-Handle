# Resource Studio: part 1 (academic placements, data layer)
Base commit: 842376f93e7e363b5ec60218ea97a0e0799f9183

Done: migration, rollback, lib/resource-placements.js, unit tests.
Not run: the SQL (no Supabase access). Test it on a copy first.
Not connected: nothing imports the module yet, so the live site behaves as before.

Next
1. Resource editor: placement rows, saved with savePlacements (allowed = null only for System Admin).
2. Learn page: placementsFor + applyPlacements; fetch the placed resources by id.
   Check there that likes, bookmarks and counts cope with one resource listed twice.
3. Library, import, covers, analytics, roles, full documents and preview.

Part 2: Access page saves placements and the student library reads them. Not tried against a real database.
Still open: feedback, report and bookmark checks for resources reached only through a placement.

Part 3: pins, recent, new and counts follow placements. Order: run the SQL, then set RESOURCE_PLACEMENTS=on and redeploy.
