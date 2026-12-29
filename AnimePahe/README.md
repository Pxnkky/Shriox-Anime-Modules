# AnimePahe for Shirox

Install the [manifest](https://raw.githubusercontent.com/Pxnkky/Shriox-Anime-Modules/main/AnimePahe/module.json).

## Episode test build 2.2.1

Search is unchanged from 2.2.0. For a title with an anime session ID, the module requests pages of releases on the same provider. It uses the release's episode number for display and both the title and release IDs for the watch URL. It retains numbered links on the detail page as a fallback. An unnumbered Watch Now link alone cannot establish an episode list.

The release route, response schema and watch URL format are provisional for animepahe.pw. The test environment received HTTP 403 before a live title could be selected. Automated tests use simulated release data. No live playback is claimed.

If Shirox prompts for a site check, complete it in the app and open the title again. The module does not collect cookies or verification tokens.
