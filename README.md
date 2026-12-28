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
The countdown takes over the big screen at 11:59 PM on December 31, using this PC's clock. A song in progress pauses and carries on afterwards. Preview it from the Queue tab on a phone.

## If something goes wrong
- **Phones can't open the page:** check they're on the same Wi-Fi, not mobile data or a guest network. Then run **Allow Phones.bat** again.
- **Search stops working:** it reads YouTube's normal search page, so a YouTube change can break it. Saved songs and your own files still work.
- **Ads:** YouTube may show ads. Use the mouse to skip them.

The score is random and just for fun.
