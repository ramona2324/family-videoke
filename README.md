# Family Videoke

*Sa bawat handaan, may kantahan.*

In a Filipino home, no celebration is complete without a song. There's pancit for long life, too much rice, plastic chairs borrowed from the neighbors, and a mic that goes from lola to the youngest apo. Nobody asks if you can sing. They only ask what your song is.

We sing at birthdays, binyags, and fiestas. We sing when someone comes home from abroad, and we sing a little louder when someone couldn't. For a few minutes, a shy cousin is a superstar, a tired parent is young again, and everyone knows the chorus.

This project was made for one family's New Year's Eve, and it's shared for yours. Scan the code, pick a song, and don't worry about your score.

**Kain na, tapos kanta na!**

## Start
1. Double-click **Start Videoke.bat**. Keep the black window open; closing it stops the videoke.
2. The first time on each Wi-Fi, double-click **Allow Phones.bat** and approve the Windows prompt. It marks that Wi-Fi as private and lets devices on it reach the videoke. Only do this on Wi-Fi you trust.
3. Click **Start the videoke** on the big screen.

It needs a Windows PC with [Node.js](https://nodejs.org) (LTS version). There is nothing else to install.

## Choose a screen (use only one, or you'll hear the song twice)
- **Laptop to TV by HDMI:** connect the cable, press Windows+P and pick Duplicate. Choose the TV as the sound output.
- **Laptop or PC only:** nothing else to do.
- **Smart TV browser:** open the address shown under the QR code and add `/tv`, for example `http://192.168.1.20:7464/tv`. Close the page on the PC, but keep the black window open.

## Pick songs
- **Phone:** join the same Wi-Fi and scan the QR code.
- **PC keyboard:** type a song number and press Enter. Space pauses, N skips, F switches full screen.
- **Your own videos:** put MP4 or WebM files in the `songs` folder, which appears after the first start. Each one gets a number. These play without internet.
- **Songbook:** tap Save on a search result to give it a number. Open `/songbook` to print the list.

## New Year
The countdown takes over the big screen at 11:59 PM on December 31, using this PC's clock. A song in progress pauses and carries on afterwards. To preview it, use the button on the big screen, or the Queue tab on a phone while a big screen is on. Press Esc to stop.

## If something goes wrong
- **Phones can't open the page:** check they're on the same Wi-Fi, not mobile data or a guest network. Then run **Allow Phones.bat** again.
- **Search stops working:** it reads YouTube's normal search page, so a YouTube change can break it. Saved songs and your own files still work.
- **Ads:** YouTube may show ads. Use the mouse to skip them.

The score is random and just for fun.

## Online version: a room for each house
For relatives without a PC. Each house gets its own code, queue, songbook and scores. They need a screen (smart TV, tablet or phone) and another phone to choose songs. It plays YouTube songs only.

This version isn't hosted anywhere yet. To try it on one PC, run `npm start` and open `http://localhost:7464`.

1. On the screen everyone will watch, open the link and choose **Set up a new house**. Then choose **Big screen** and press **Start the videoke**.
2. On a phone, scan the QR code. Or open the link, choose **Join a house** and type the house code.
3. Next time, the house is listed under **Your houses** on the same device.

Anyone who has a house code can control that house, so share it only with people singing there. The New Year countdown follows the time zone of each big screen.

Settings for the host (environment variables):

| Name | What it does |
|---|---|
| `FAMILY_CODE` | Word needed to set up a new house. Always set this online. |
| `YOUTUBE_API_KEY` | Google key for YouTube's official search, 100 searches a day by default, shared by all houses. |
| `HOUSE_SEARCHES` | New searches each house can make in a day. Default 40. |
| `MAX_HOUSES` | Default 100. |
| `PUBLIC_URL` | The site's address, only if the QR code shows the wrong one. |
| `DATA_DIR` | Where houses and songbooks are saved. The host must keep this folder after a restart, or every house is lost. |

Never put the real family code or Google key in this repo.

## For developers
`npm test` checks both versions. It needs no internet or key.
