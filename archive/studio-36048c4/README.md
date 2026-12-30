# GitTidy Studio archive

This snapshot includes the Studio integration and roadmap. The files here do not change the running application.

- [Source ZIP](GitTidy-with-roadmap.zip) contains a complete project snapshot at 36048c4.
- [Combined patch](GitTidy-with-roadmap.patch) applies to a clean checkout of 0e54807. Use the ZIP or the patch, not both.
- [Setup and feature guide](HEALTH-STUDIO.md) covers OAuth, optional services, exports and testing.
- [Roadmap](ROADMAP.md) describes proposed features.
- [Optional score database schema](scores.sql) is for a dedicated Neon database.

Run `sha256sum -c SHA256SUMS` from this folder to verify the downloads. To try the patch, create a branch from 0e54807 and run `git apply --check /path/to/GitTidy-with-roadmap.patch` before `git apply /path/to/GitTidy-with-roadmap.patch`. Keep credentials in the deployment's secret store.
