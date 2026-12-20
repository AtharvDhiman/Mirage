# Mirage ko Windows par kaise chalayein

**One signal. Who gets filled?**

[Mirage ka live demo kholiye](https://atharvdhiman.github.io/Mirage/) ya [seedha Compare par jaiye](https://atharvdhiman.github.io/Mirage/#/compare). Saare trades kalpanik hain. Demo ke liye wallet, API key, card ya paise ki zaroorat nahi hai. Public website par synthetic replay hai. In dono entries ke liye testnet ki zaroorat nahi hai.

## Dono competitions

**Camera bina key ke check karo.** `Check-Camera.cmd` kholo ya `Start-Pulse.cmd` mein **Check camera** chuno. Sirf apni marzi se preview shuru karo. Kuch seconds mein camera ka mode select ho jaayega. Guide mein chehra aur dono shoulders fit karo. 30 FPS ka target hai. Agar 25 se neeche rahe toh saamne se roshni badhao aur baaki video apps band karo. Esc se preview band karo. Ismein video save nahi hota aur Presage credits nahi lagte. Live pulse ke liye alag consent dena hoga.

**Pulse pehle bina camera ke seekho.** [How to play](https://atharvdhiman.github.io/Mirage/?learn=1#/pulse) kholo. **Add one follower** dabane par orange Flash $2.00 par aa jaata hai aur blue Harbor $2.40 par pahunchta hai. Ab **Call the flip** dabao. Har round mein pehli baar blue aage nikalte hi tap karna hai. Barabari par ruko. **Try practice** mein 60 ticks/min chunoge toh har second ek follower judega.

Live pulse mein camera chalu hone ke baad bhi signal ka wait ho sakta hai. **Call the flip** aur badalte totals dikhein tab khelo. Pulse sirf speed set karti hai. **No score** ka matlab hai ki game ne us round ko count nahi kiya. Neeche wali line mein wajah dekho. Tab badalte hi camera band ho jaata hai.

- **Presage key lagane ke liye** [register karo](https://physiology.presagetech.com/auth/register), email verify karo aur [portal](https://physiology.presagetech.com/auth/login) se API key copy karo. Free credits check karo. Build aur SDK install ke baad project mein `Start-Pulse.cmd` double-click karo, key paste karo aur **Open Pulse** chuno. **Remember** se Windows par encrypted copy save hoti hai. Camera ke liye alag consent chahiye. Key chat mein kabhi mat bhejna.
- **DEV** ke liye [Pulse](https://atharvdhiman.github.io/Mirage/#/pulse) par Practice khelo. Blue Harbor pehli baar Flash se aage nikle tab tap karo. Asli video ke liye [local setup aur consent](docs/PULSE.md) padho. Apni free key sirf apne computer par rakho. Free credits confirm hone par hi camera start karo. Presage derived measurements Anthropic ke saath share karta hai.
- **DoraHacks** ke liye [Lens](https://atharvdhiman.github.io/Mirage/#/lens) mein Hidden net select karo. Khaali amount ko khaali chhodkar Compare dabao. Apne screenshot par model chalane ke liye [local setup](tools/vision/README.md) use karo. January mein jo kaam hoga uska alag record chahiye.
- [Dono drafts aur pending kaam](submission/READINESS.md) dekho. Purane TAIKAI, wallet aur CoinGecko steps alag hain.

## Seedha demo

Agar built copy hai toh `dist/Mirage.html` ko double-click kijiye. **Mirage** bina internet ke khul jayega. Scroll karte waqt screen par followers ki ginti aur Flash aur Harbor ka kul nafa ya nuksaan dikhega. **In aankdon par click kijiye** toh Compare mein utne hi followers ka hisaab khulega.

1. **The signal** mein ek follower se shuru kijiye. **Start replay** ya **Open app** se seedha Compare khulta hai.
2. **Order book** mein daayein ya baayein drag karke price levels ghumaiye. Flash ke pehle aath log $100 par kharidte hain. Agle baarah ko $101 dene padte hain.
3. **Crossover** mein 12 followers par Harbor aage nikalta hai. **Replay rank 9** se pehle nau logon ka hisaab dekhiye. Flash mein pehla nuksaan nauve follower ko hua.
4. **The crowd** mein 100 mein se sirf 20 Flash orders poore hote hain. **Compare all 100** ya aakhir mein **Open replay** se sabhi 100 ka result dekhiye.

Browser saare scenes khud banata hai. WebGL 2 na chale toh Canvas 2D mein wahi kahani dikhegi. Awaaz sunne ke liye sound button dabaiye.

**Menu → Casebook** se kitab khulegi. Motion chalu ho toh chart par lens ghumaiye ya phone par ungli se kheechiye. Followers ki ginti badalne par chart ke neeche ka hisaab bhi badlega. Saath ka gol diagram orders dikhata hai. Motion band ho toh **Open replay** mein ginti badal kar hisaab dekhiye. Page palatne ke liye arrow keys ya case number use kijiye. Phone par kitab ke bahar swipe kijiye.

Casebook ka **Open replay** button har case ko uski shuruati ginti par kholta hai. Case 07 mein ek follower se shuru kijiye. Case 08 mein 100 mein se sirf 20 log cap ke andar kharid paate hain. Case 09 mein 20 log kharidte hain, par sirf 15 bech paate hain. Compare mein **Casebook** se usi case par laut sakte hain.

Dashboard par tabs badalne se ribbons ka shape badlega. Mouse se viewing angle badal sakte hain. **Pause motion** se animation ruk jayegi. Doosra tab kholne par bhi yeh setting bani rahegi. **Play motion** se dobara chala sakte hain.

**Compare** mein graph aur dono strategy cards ke saath scroll kijiye. Dono boards par pehle 100 followers mein se har ek ki apni tile hai. Order fill hone par tile upar uthti hai. **Lead change · 12** dabakar dono ka result dekhiye. **Use 12 in comparison** se hi graph ka count badlega. Motion band ho toh bhi teenon buttons kaam karte hain.

**Run lab**, **Evidence**, **History** aur **Method** mein model page ke saath chalega. Neeche scroll karne se agla step dikhega, upar scroll karne se pichhla. Model ko ghumane ke liye drag kijiye. Motion band ho toh neeche diye gaye buttons se step badaliye.

- **Run lab** mein apni settings par pehle 100 tak followers ka preview dekhiye. Har taraf pehle teen price levels tak dikhte hain. Hisaab mein sabhi levels shaamil hain.
- **Evidence** mein entry aur exit ke baad file ke digest ke 32 bytes dekhiye.
- **History** mein filter lagakar har scenario ke closed trades dekhiye. **Inspect scenario** se uski details khulengi.
- **Method** mein Flash ke 100 paper orders mein se 20 fill hote hain. Aath ko faayda aur baarah ko nuksaan hota hai.

## Pehli baar

PowerShell kholiye. Is machine par Node 22.19.0 aur npm 11.6.2 the. Agar npm ke cache mein packages nahi hain toh pehli baar unhein install karne ke liye internet chahiye.

```powershell
Set-Location -LiteralPath 'D:\Mirage'
npm.cmd ci
npm.cmd run demo
```

Packages install hone ke baad demo aur build ke liye tasveerein, 3D models ya video download karne ki zaroorat nahi hai. Offline file banane ke liye `npm.cmd run build` chalaiye.

Browser mein [Mirage kholiye](http://127.0.0.1:5173/#/mirage), [Case 07 dekhiye](http://127.0.0.1:5173/#/casebook/07) ya [seedha Compare par jaiye](http://127.0.0.1:5173/#/compare). Purana `#/northline` link bhi `#/mirage` par le jayega. Agar terminal doosra port dikhaye toh wahi URL use kijiye. Yeh links isi computer par chalte hain. Agli baar project folder mein sirf `npm.cmd run demo` kaafi hai. Server band karne ke liye Ctrl+C dabaiye.

## Ek minute mein demo

1. **Start replay** dabaiye. Compare mein ek follower ke saath Flash ka result +$0.50 aur Harbor ka +$0.20 hai. Flash ki ribbon sunahri hai aur Harbor ki halki neeli. Jo aage hai uski ribbon zyada chamakti hai. **Pause motion** se animation rok sakte hain.
2. **Try 100 followers** dabaiye. Ab Flash −$2 aur Harbor +$8 hai. 11 se 12 followers karne par pehli baar leader badalta hai.
3. **Why did the winner change?** kholiye. Flash ke rank 9 ne $101 par kharida aur $100.50 par becha. Rank 21 ko cap ke andar poora order nahi mila.
4. Flash ka **Inspect receipt** kholiye. **Export JSON** se file save kijiye. **Import and replay** mein wahi file chuniye. **Test a changed quantity** se dekhiye ki badli hui copy kaise pakdi jaati hai. Original file nahi badalti.
5. Ek follower par lautkar **CoinGecko stress test** mein 10 bps aur 60 bps chuniye. Flash ka badge pass se fail hota hai. Dono misaalon ka data synthetic hai.

## Khud verify kijiye

Nayi PowerShell window mein project folder kholiye. Browser tests ke liye matching Chromium pehle se ho toh installation chhod sakte hain.

```powershell
Set-Location -LiteralPath 'D:\Mirage'
npx.cmd playwright install chromium
npm.cmd run verify:receipt -- evidence/mirage-flash-100.json
npm.cmd run check
npm.cmd run deploy:dry-run
npm.cmd run evidence
```

Download ki hui receipt ke liye command mein example ki jagah apni JSON file ka poora path quotes mein dijiye. **Replay matches** ka matlab hisaab wahi aaya. Isse kisi trade ka asli hona saabit nahi hota. [Test record](docs/VERIFICATION.md) aur [readiness](submission/READINESS.md) alag se dekhiye.

## Free access kaise milega

- [TAIKAI overview](https://taikai.network/en/kinetiq/hackathons/ElysiumPrecompilesHackathon/overview) par har member khud register kare. Solo ho tab bhi [team lead form](https://docs.google.com/forms/d/e/1FAIpQLSdenr-FwPJM9VodprTGSk_gbFqJHxsQr_Su1TaStJIKl25-qA/viewform) bharna hai. [Rules](docs/RULES.md) mein eligibility, license aur deadlines padhiye.
- Team lead ko organizer se aayi email aur [bounty page](https://taikai.network/en/kinetiq/hackathons/ElysiumPrecompilesHackathon/bounties) par current offer check karna hai. Team ka offer sirf ek baar claim karein. Card, deposit, paid renewal ya extra charge ka risk ho toh chhod dijiye.
- Mirage ka relay **CoinGecko Demo** key ke liye hai. [Free plan](https://www.coingecko.com/en/api/pricing) aur terms dekhkar hi access lijiye. Analyst key is client mein mat daaliye. [Setup guide](docs/COINGECKO.md) ke mutabik key sirf ignored `.env.local` mein rakhiye. `npm.cmd run probe:coingecko` se check kijiye. Phir ek terminal mein `npm.cmd run relay` aur doosre mein demo chalakar **Check local relay** chuniye. Key chat, Git, screenshot ya recording mein kabhi mat daaliye.
- `npm.cmd run probe:elysium` sirf public network padhta hai. Testnet 99801 ka RPC mila tha, lekin native spot read ki details abhi confirm nahi hui hain. [EL1Read checklist](docs/ENABLE_EL1READ.md) ke bina deployment band hai. Gas mat kharidiye. Seed phrase ya private key kabhi share mat kijiye.

## Submission se pehle

Website ya recording public karne se pehle owner ki manzoori lijiye. Code, brand, data aur submission ki files share karne ke rights check kijiye. Fonts aur libraries ki jaankari [Notices](docs/NOTICES.md) mein hai.

**21 January 2027, 10:30 IST** par registration aur team changes band honge aur building shuru hogi. Is December baseline ko pehle se bana hua dikhana hai. Main track mein sirf build window ka naya kaam judge hoga. Deadline **5 February 2027, 10:29 IST** hai. Final dates dobara check kar lijiye.

Asli native read, approved testnet deployment, dono captures aur CoinGecko ka real input dikhana abhi baaki hai. Owner ko team details, rights, repo access, signed-out demo links, asli video aur [submission draft](submission/TAIKAI.md) khud final karne hain. Registration, terms, publication, transaction approval aur zaroorat padne par KYC bhi owner ke kaam hain. Local rehearsal ko real entry batakar submit mat kijiye.
