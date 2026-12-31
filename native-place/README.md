# Native Place

An open-world game set in Kerala, played in the browser: https://ajumenon.com/native-place/

You wake up in your parents' house on the hills near Puthencruz with nothing in your pocket, and you earn everything else: trust, money, a licence, a job in khaki. No weapons and no crime. You clean a canal, pull a fishing net, sell bus tickets, lead tourists through Fort Kochi, bat one over on the Parade Ground, and take the last bus home.

- Two real places: Fort Kochi and Puthencruz, with the road between them. The family house stands on an invented plot.
- Phone, tablet and laptop, always in landscape. Touch, keyboard and mouse, or a gamepad.
- The game is saved in your own browser. Nothing is sent anywhere.

## How it is made

Plain JavaScript modules and three.js r160, no build step on the server: `index.html`, `ui.css` and `js/` are the source.

| Folder | What is in it |
| --- | --- |
| `js/` | The game: map, traffic, buses, people, stories, jobs, sound |
| `cast/` | 29 people, their movements, dogs and cows |
| `img/` | Ground, walls, plants, signs, maps |
| `snd/` | Voices in Malayalam, street, rain, music |

Vehicles, houses, furniture and animals are modelled in Blender with Python scripts. The people, their movements and voices, the music and some wall and street pictures were made with AI tools (Higgsfield, Meshy, ElevenLabs, NVIDIA Kimodo) and finished in Blender and Python. Everybody in the game is invented.

## Credits

- Streets, houses and places: © OpenStreetMap contributors, ODbL.
- Heights: Terrain Tiles on AWS (SRTM and other public sources).
- Children: MakeHuman, some movements: Mesh2Motion, both CC0. three.js: MIT. Delaunator: ISC. Fonts Inter and Noto Sans Malayalam: SIL Open Font License.
- The full list is in the game: phone, Settings, About.
- The game has no connection with KSRTC, Kochi Metro or Kerala Tourism.
