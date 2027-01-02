# Native Place

An open-world game set in Kerala, played in the browser: https://ajumenon.com/native-place/

You wake up in your parents' house on the hills near Puthencruz with nothing in your pocket, and you earn everything else: trust, money, a licence, a job in khaki. No weapons and no crime. You clean a canal, pull a fishing net, sell bus tickets, lead tourists through Fort Kochi, bat one over on the Parade Ground, and take the last bus home. Later you build a tea shop, a reading room and a house on the ground by the canal, and a letter offers work in Sweden.

- Two real places in Kerala: Fort Kochi and Puthencruz, with the road between them. The family house stands on an invented plot.
- Three towns in Sweden: the middle of Jönköping, Gothenburg and Stockholm, with their real streets, lanes, signs and lights, and traffic that follows Swedish rules. "Drive in Sweden" on the first screen opens them at once, with a driving school: six lessons, a teacher who can drive the way first, a book of signs, questions and a driving test. It is a game for practice, not the law and not a substitute for a driving school.
- Phone, tablet and laptop, always in landscape. Touch, keyboard and mouse, or a gamepad.
- The game is saved in your own browser. Nothing is sent anywhere.

## How it is made

Plain JavaScript modules and three.js r160, no build step on the server: `index.html`, `ui.css` and `js/` are the source.

| Folder | What is in it |
| --- | --- |
| `js/` | The game: map, traffic, buses, people, stories, jobs, sound; the files beginning `se` are Sweden |
| `cast/` | 29 people, their movements, dogs and cows |
| `img/` | Ground, walls, plants, signs, maps |
| `snd/` | Voices in Malayalam, street, rain, music |
| `se/` | The three Swedish towns, cut into tiles that load as you drive |
| `mo/` | Recorded human movement for the player: walking, running, turning, jumping, climbing, falling |

Vehicles, houses, furniture and animals are modelled in Blender with Python scripts. The people, their movements and voices, the music and some wall and street pictures were made with AI tools (Higgsfield, Meshy, ElevenLabs, NVIDIA Kimodo) and finished in Blender and Python. Everybody in the game is invented.

## Credits

- Streets, houses and places, in Kerala and in Sweden: © OpenStreetMap contributors, ODbL.
- The player's movement: the data used in this project was obtained from mocap.cs.cmu.edu. The database was created with funding from NSF EIA-0196217. BVH conversion by B. Hahne.
- Heights: Terrain Tiles on AWS (SRTM and other public sources).
- Children: MakeHuman, some movements: Mesh2Motion, both CC0. three.js: MIT. Delaunator: ISC. Fonts Inter and Noto Sans Malayalam: SIL Open Font License.
- The full list is in the game: phone, Settings, About.
- The game has no connection with KSRTC, Kochi Metro or Kerala Tourism.
