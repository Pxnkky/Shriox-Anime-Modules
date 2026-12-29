# AnimePahe for Shirox

Install the [manifest](https://raw.githubusercontent.com/Pxnkky/Shriox-Anime-Modules/main/AnimePahe/module.json).

## Playback test build 2.2.2

The user confirmed that search and episode listing worked on mobile with 2.2.1. This build leaves those functions unchanged. The player now checks resolution buttons and iframe links for Kwik embed pages, keeps the selected audio and quality labels and looks for explicit HLS or MP4 sources and captions. It skips download pages and does not run fetched scripts.

Player selection has only been tested with simulated responses. The development environment received HTTP 403 during One Piece search. Playback in Shirox is unconfirmed.

If Shirox prompts for a site check, complete it in the app and open the episode again. The module does not collect cookies or verification tokens.
