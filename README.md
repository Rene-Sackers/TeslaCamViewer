# TeslaCam Viewer

**Open the app: https://rene-sackers.github.io/TeslaCamViewer/**

![The player with four cameras, the calendar, the clip list and the filter menu](docs/screenshot-player.webp)

![Selecting a section of a clip to export](docs/screenshot-export.png)

With https://teslacamviewer.com/ now requiring a "license" to view more than 10 clips and export anything, https://teslacam.martinstockzell.se/ not being quite my style/not fully meeting my needs, and seemingly not working at all right now for me, and my own project https://github.com/Rene-Sackers/TeslaCamPlayer having become very, very stale, I decided to one-shot this tool again using Opus 5.6.

I haven't seen a single line of code, it's fully vibed, but it does exactly what I want. It works on Android with a M.2 SSD plugged into the phone containing the footage, which is my main goal. But it works a lot faster and better on a PC.

As mentioned in the AI generated docs below, it's 100% local. It's literally a static .html page that reads files directly from your disk and keeps them in-browser. No files are uploaded.

I've only tested it with footage from my 2018 Tesla Model S, but Claude has downloaded some HW4 footage to test with, and it _should_ work.

Hope it helps someone else. Enjoy.

---

Watch Tesla dashcam and Sentry clips in the browser, with all cameras in sync. It is a static web
app: there is no server, and your clips never leave your device.

## Features

- **One timeline per clip.** The one-minute files play as a single recording on real clock time.
  Moments the car did not record are hatched and skipped.
- **Jump to the event.** Events are marked on the timeline, with the camera that triggered them where
  that is known. Clips open 3 seconds before their event, with that camera
  enlarged.
- **Any camera setup.** Four cameras, six cameras, or names the app has never seen.
- **Driving data.** Speed, steering, pedals, blinkers, gear, G-force, Autopilot state and the driven
  route, for footage that contains it. Cars leave it out while parked.
- **Browse and filter** by day, clip type and event type.
- **Delete clips**, one at a time or many at once.
- **Export a section** of a clip as one video, with one camera or several in one picture.
- **Large video.** The clip list and the other cameras can both be hidden.
- **Installable**, and works offline after the first visit.

Clips that the car has encrypted are listed, but only Tesla can unlock them.

## Using it

Choose the `TeslaCam` folder of the USB drive, or a copy of it. On iOS this needs version 18.4 or
later.

On a computer, Chrome and Edge remember the last five folders and can delete clips. Other browsers
only give access to the files once, so there you choose the folder on every visit and cannot delete
anything.

On Android you also choose the folder on every visit, because reading it with lasting access is very
slow there. Before you delete something, Chrome asks you to choose the folder once more.

To delete several clips, press _Select_ above the list, or press and hold a clip. Every clip then has
a checkbox. You can still open and watch clips while you decide which ones to select.

The list of events appears first, based on the names of their folders. The app then reads what is in
them, starting with the clips you are looking at. The next time it only reads what is new. If you changed files inside an event folder yourself, press _Read the folder again_.

To export a section of a clip, press the scissors button. Choose the start and the end by dragging
the handles on the timeline, or move to a moment and press `I` or `O`. Then choose the cameras. One
camera is copied without loss of quality. Several cameras are combined into one picture, which is
encoded again and takes longer. Some browsers cannot combine cameras. Parts that the car did not
record are skipped, and location and driving data are removed. When you export one camera, some
video players show up to half a second extra before the start.

Deleted clips do not go to the recycle bin. Files in an event folder that the app does not know are
left alone.

| Key       | Action                    |
| --------- | ------------------------- |
| `Space`   | Play or pause             |
| `←` `→`   | Back or forward 5 seconds |
| `,` `.`   | Previous or next frame    |
| `E`       | Jump to the event         |
| `P` `N`   | Older or newer clip       |
| `1` – `9` | Enlarge a camera          |
| `C`       | Other cameras on or off   |
| `L`       | Clip list on or off       |
| `Delete`  | Delete the clip           |
| `T`       | Driving data on or off    |
| `F`       | Full screen               |
| `X`       | Export on or off          |
| `I` `O`   | Start or end of a section |

## Privacy

The app reads the files directly from your device. Chrome and Edge keep a list of the clips in browser
storage, including the place names in them, to open the folder faster next time. It only asks for permission to change the folder
when you delete a clip. The published build also has a content security
policy that blocks requests to other servers. "Open in maps" is a normal link: following it shows the
location of the event to OpenStreetMap.

If something does not work, _Copy technical details_ in the folder menu copies a short log of steps,
timings and errors. It holds no file names or places, and only leaves the device if you share it.

## Hosting

`npm run build` writes the site to `dist`. All paths are relative, so it works at the root of a domain
and in a subfolder. HTTPS is required for installing the app and for remembering the folder.

- **GitHub Pages:** set _Settings › Pages › Source_ to _GitHub Actions_. Every push to `main` is then
  checked and published, as long as the repository is public, by [the workflow](.github/workflows/deploy.yml).
- **Azure Storage:** enable _Static website_ with `index.html` as the index document, and upload the
  contents of `dist` to the `$web` container.

## Development

Needs Node.js 24.

```sh
npm install
npm run dev
npm test
```

| Folder        | Contents                                                         |
| ------------- | ---------------------------------------------------------------- |
| `src/domain`  | Clips, events, categories and the timeline, without browser code |
| `src/media`   | Reading MP4 files and the driving data inside them               |
| `src/library` | Opening a folder and finding the clips in it                     |
| `src/player`  | Synchronised playback                                            |
| `src/export`  | Exporting a section as one video                                 |
| `src/ui`      | React components                                                 |

Put your own `TeslaCam` folder in `data` to run extra tests against real footage. Git ignores that
folder.

## Credits

Built with what these projects worked out about the format:
[TeslaCamPlayer](https://github.com/Rene-Sackers/TeslaCamPlayer),
[teslacam-viewer](https://github.com/mews-se/teslacam-viewer) and
[TeslaCamViewer](https://github.com/NateMccomb/TeslaCamViewer).

Not affiliated with Tesla. [MIT license](LICENSE).
