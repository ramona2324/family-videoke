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
- **YouTube link:** in YouTube, tap Share, then Copy link, and paste it into the search box. This works without a Google key.
- **Search:** needs a free Google key for the YouTube Data API v3. Save it in a file named `youtube-key.txt` inside the `data` folder, then restart. Never share that file.
- **Songbook:** tap Save on a search result to give it a number. Open `/songbook` to print the list.

## New Year
The countdown takes over the big screen at 11:59 PM on December 31, using this PC's clock. A song in progress pauses and carries on afterwards. To preview it, use the button on the big screen, or the Queue tab on a phone while a big screen is on. Press Esc to stop.

## If something goes wrong
- **Phones can't open the page:** check they're on the same Wi-Fi, not mobile data or a guest network. Then run **Allow Phones.bat** again.
- **Search stops working:** Google allows 100 new searches a day. Paste a YouTube link, or use the Songbook or your own files.
- **Ads:** YouTube may show ads. Use the mouse to skip them.

The score is random and just for fun.

## Online version: families and houses
For relatives without a PC. Each family has its own name, a code they make up themselves, and its own houses. Each house gets its own code, queue, songbook and scores. A house needs a screen (smart TV, laptop, tablet or phone) and a phone to choose songs. It plays YouTube songs only.

To try it on one PC, run `npm start` and open `http://localhost:7464`.

1. **Start a new family:** choose a family name and make up a family code. Share both with your relatives.
2. **Add a house** for each home. Relatives choose **Open my family** and type the family name and code first.
3. On the screen everyone will watch, choose the house, then **Big screen**, and press **Start the videoke**.
4. On a phone, scan the QR code, or choose **Use a house code**.

**Install it as an app:** on Android or a computer, use the **Install the videoke app** button. On iPhone, tap Share, then Add to Home Screen. The app still needs internet.

Anyone with a house code can control that house, and anyone with the family name and code can see and add houses. The New Year countdown follows the time zone of each big screen.

**Houses made before families existed** keep working with their house code. To move one into a family, open **Add a house**, then **Already have a house code?**

### How searching stays within Google's limit
Google allows 100 new searches a day for the whole site. To need fewer, the site remembers results for up to 29 days, first offers songs other families found and picked, and accepts pasted YouTube links, which don't count as searches.

### Settings for the host (environment variables)

| Name | What it does |
|---|---|
| `YOUTUBE_API_KEY` | Google key for YouTube's official search. Without it, only pasted links and songbooks work. |
| `MY_FAMILY` | Your family's name. Some searches are kept for it each day. |
| `RESERVED_SEARCHES` | How many. Default 30. Only used with `MY_FAMILY`. |
| `FAMILY_SEARCHES` | New searches each family can make in a day. Default 20. |
| `DAILY_SEARCHES` | Google's limit for your key. Default 100. |
| `CONTACT_EMAIL` | Shown on the privacy page. Set this, because anyone with the link can start a family. |
| `CLEANUP_DAYS` | Houses nobody opens for this long are deleted. Default 180. |
| `FAMILY_HOUSES`, `MAX_FAMILIES` | Default 20 houses in a family, and 1000 families. |
| `PUBLIC_URL` | The site's address, only if the QR code shows the wrong one. |
| `DATA_DIR` | Where everything is saved. The host must keep this folder after a restart, or every family is lost. |

Never put real codes or the Google key in this repo.

### Forgotten family codes
Codes are stored scrambled, so nobody can look them up. Run these where the data is saved, then restart the site:

```
node tools/family.js list
node tools/family.js reset "Family name" "new family code"
node tools/family.js delete "Family name" --yes
```

Before resetting a code, make sure the person asking really belongs to that family.

## For developers
`npm test` checks both versions. It needs no internet or key.
