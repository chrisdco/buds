# Buds and other apps

Written 31 December 2026, for a talk about what to improve next.

**Read this first**

- **Live location, battery use and joining from an iPhone browser have not
  been tested on a real trip yet.** Everything this page says about how well
  Buds works comes from reading the code.
- **Facts about other apps come from web search results only.** The network
  settings of this session did not allow opening most web pages. So each fact
  rests on the search result for that link. Open a link before you make a big
  decision on it.
- All links were checked on **31 December 2026**. Numbers like [7] point to
  the list at the end.
- **"not confirmed"** means I did not find it. It does not mean the app lacks
  it.
- Company pages and small app makers describe their own apps. I did not test
  any of them.

## 1. The short answer

**Where Buds wins**

- No account. A friend joins with a link or a code.
- A friend without the app can join in a phone browser and share their
  location, also on an iPhone (not tested yet).
- Everyone gets a road route and minutes to the place.
- It is made for one trip: the trip ends and sharing stops.
- Trip tools in one place: convoy gap alerts, regroup stop, quick statuses,
  event stops, cars, hold to talk, photos.
- No ads and no payments.

**Where Buds loses**

- WhatsApp and Google Maps are already on the phone. Buds is one more thing.
- Android only. The app comes from a download link, not from Play.
- No proof yet that it works well on a real trip.
- Minutes assume a car. No traffic. No walking or two-wheeler times.
- Weak when the network is weak.
- English only.

**Buds is not alone.** Several small apps now do "join a trip with no account"
or "temporary group map": Meet Easy [30], Arrivo [31], MileVoy [28], iSharing
Meetup [32] and Caravan [33]. The idea alone is not enough. Buds has to be the
one that **works when it matters** and **is honest when it does not**.

**The three most useful things to do next**

1. **Do a real trip.** At least two Android phones and one iPhone in a
   browser. Lock the screens. Write down battery use, gaps and wrong alerts.
2. **Close the safety gap in the browser.** On `main`, a browser guest does not
   see an SOS or a regroup stop. Built on `feat/top-ideas`.
3. **Make trust visible.** Before and during a trip, show whose location is
   really updating and what to do if it is not.

## 2. Comparison table

The table is in two parts, so it is easier to read.

### 2a. Joining, platforms, privacy, routes

| App | Join with no account | Works with no install | Android + iPhone | Time limit and privacy | Routes and minutes for everyone |
|---|---|---|---|---|---|
| **Buds** | Yes | Yes, in a browser; sharing stops when the screen locks | Android app; iPhone browser only | 1 h to 24 h, events up to 72 h, or **no limit**; only trip members see you | Yes, car times only, no traffic |
| WhatsApp live location | No, needs WhatsApp | Not confirmed | Yes [2] | 15 min, 1 h or 8 h [3]; end-to-end encrypted [1] | Not confirmed |
| Google Maps sharing | Link viewers need no account [4] | Yes, by link [4] | Yes [4] | Link up to 24 h [4] | Each person can send their own trip and ETA [4]; for a whole group not confirmed |
| Apple Find My | No, Apple devices [7] | No | No Android app [8] | 1 h, end of day, or no end [7] | Directions to a person [7]; group ETAs not confirmed |
| Life360 | Not confirmed | Not confirmed | Yes [10] [11] | Ongoing family circle; 2 days of history when free [10] | Not confirmed |
| Glympse | Viewers need no login [12] | Yes, viewers [12] | Yes [12] [13] | The sender sets a time limit [13] | Not confirmed |
| Uber share trip | Follower needs no account [17] | Yes, by link [17] | Not confirmed | One ride | The ride's progress only [17] |
| Snap Map | No, Snapchat friends [19] | Not confirmed | Not confirmed | Off by default [19] | Not confirmed; arrival alerts [19] |
| Instagram Map (India) | No, mutual followers [21] | Not confirmed | Not confirmed | Off by default [21]; not live, updates when the app is opened [21] [22] | Not confirmed |
| Bump | Not confirmed | Not confirmed | Yes [23] [24] | Ongoing friends map; ghost mode [23] | Not confirmed |
| Waze share drive | Not confirmed | No; browser viewing was dropped, says a help forum thread [26] | Not confirmed | One drive [25] | Sender's ETA [25]; no convoy mode confirmed |
| Citymapper | Link viewers need no app [27] | Yes, mobile web [27] | Yes [27] | One journey [27] | Sender's ETA [27] |
| Partiful | Guests verify a phone number [15] | Yes, RSVP on the web [14] [16] | Not confirmed | Event page, not live location | Not confirmed |
| Polarsteps | Not confirmed | Not confirmed | Yes [34] | Can hide your live location; public trips can show it [35] [36] | Records your route; group ETAs not confirmed |
| AllTrails Live Share | Sharer needs a paid plan [37]; viewer not confirmed | Viewers open a link [38] | Not confirmed | Link ends with the activity [37] | Viewers see progress on the planned route [38] |
| CRUIZR (India, riders) | Not confirmed | Not confirmed | Android; iPhone "coming soon" [39] | Not confirmed | Group map [39]; ETAs not confirmed |
| MileVoy (convoys) | Link viewers need no app [28] | Yes, for ETA viewers [28] | Yes [29] | ETA link 2 to 24 h or until the ride ends [28] | Share My ETA [28]; for every rider not confirmed |
| Meet Easy | Yes, says the listing [30] | Not confirmed | Not confirmed | Background sharing 1, 3 or 8 h; can hide exact spot [30] | ETAs by travel type, including two-wheeler [30] |
| Caravan | Not confirmed | Not confirmed | iPhone; Android in development [33] | Starts 1 h before the trip, ends when you are home [33] | Live map [33]; ETAs not confirmed |

### 2b. Group tools, alerts, after the trip, offline, cost

| App | Group tools | Alerts | Photos and after the trip | Offline | Data and battery | Price and ads |
|---|---|---|---|---|---|---|
| **Buds** | Regroup stop, convoy, event stops, cars, co-host, statuses, SOS, talk | Arrival, gap, drift, detour, SOS, optional spoken alerts; only invites and SOS reach a closed app | 7-day album, recap card, history on phone | Small map around the destination; no live positions | About 4 to 5 MB per hour, worst case, calculated; battery not measured | Free, no ads |
| WhatsApp | Group chat, calls, event reminders [40] | Not confirmed | Not confirmed | Not confirmed | Battery drain is a known concern [3]; updates can stop when the phone saves power [41] | Ads in the Updates tab, not in personal chats [42] |
| Google Maps | No group trip tools confirmed | Arrival and leave alerts, not for link viewers [5] | Not confirmed | Offline maps [6] | Sharing can stop because of battery saving, say guides [43] | Not confirmed |
| Find My | None confirmed | Not confirmed | None confirmed | Not confirmed | Not confirmed | Comes with Apple devices [7] |
| Life360 | Circle, SOS | Place alerts (2 free); crash detection, country list unclear [10] [44] | 2 to 30 days of history by plan [10] [11] | Not confirmed | Battery and wrong location are common complaints on review sites [45] | Free plan; US $9.99, $16.99, $24.99 a month [10] [11]; India price not confirmed |
| Glympse | Private groups by invite [13] | Not confirmed | Not confirmed | Not confirmed | Not confirmed | Free core; paid extras [12] |
| Uber | Up to 5 contacts (UK page) [46] | Not confirmed | Not confirmed | Not confirmed | Not confirmed | Part of a paid ride |
| Snap Map | Friends map | Home Safe and arrival alerts [19] [20] | Not confirmed | Not confirmed | Not confirmed | Not confirmed |
| Instagram Map | Friends map | Parents told when a teen turns it on [21] | Tagged posts on the map [21] | Not confirmed | Not confirmed | Not confirmed |
| Bump | Friends map, widgets [23] | Not confirmed | Not confirmed | Not confirmed | Not confirmed | Free, optional Bump Club [23] |
| Waze | None for groups confirmed | Not confirmed | Not confirmed | Not confirmed | Not confirmed | Not confirmed |
| Citymapper | "Meet me somewhere" [27] | Not confirmed | Not confirmed | Not confirmed | Not confirmed | Not confirmed |
| Partiful | Guest list, messages to guests [15] | Reminders [14] | Photo albums [14] | Not confirmed | Not live | Free; US paid plan and tickets [47] [48] |
| Polarsteps | Travel Buddies on one trip [35] | Not confirmed | Trip map, Reels, books [34] [49] | Tracks the route offline [34] | Not confirmed | Free; paid plan and books [34] |
| AllTrails | One person followed | Start and finish notices [38] | Not confirmed | Offline maps, but Live Share needs data [37] | Viewers see battery and signal [38] | Live Share needs Plus or Peak [37] |
| CRUIZR | Talk, group map, left-behind alert, SOS [39] | Crash and left-behind [39] | Not confirmed | Phone-to-phone talk on Android [39] | Not confirmed | Says free start plan [39] |
| MileVoy | Talk, SOS, convoy [28] [29] | Crash detection [28] | Not confirmed | Trip map; nearby phones pass positions over Bluetooth [28] | Not confirmed | Says free [28] |
| Meet Easy | Venue search and vote, up to 10 [30] | Not confirmed | Not confirmed | Not confirmed | Not confirmed | Not confirmed |
| Caravan | Votes on place, date, hotel [33] | Not confirmed | Not confirmed | Not confirmed | Not confirmed | Free for 3 people; US $4.99 a month for 20 [33] |

Three more that matter:

- **Android Find Hub:** another built-in way to share on Android [18]. It has
  arrival alerts, but not for people who only have a link [9].
- **iSharing Meetup:** up to 30 people join by link or QR code [32].
- **India, maps:** Mappls (MapmyIndia) has live location sharing [50] and opens
  places shared in the Arattai chat app [51]. On 27 December 2026 a report
  said MapmyIndia asked the government to act because WhatsApp does not offer
  Mappls for location sharing [52].

## 3. What we took, and what to still take

| App | Already in Buds | Where | Still to take |
|---|---|---|---|
| Uber | Search first, then "how are you going?"; pinned main button; bottom sheet; progress | `src/app/(tabs)/index.tsx`, `src/features/create/GoTogether.tsx`, `src/features/room/RoomSheet.tsx` | A "share my trip" text with the ETA written in the message itself |
| Google Maps | Three-height sheet, blue self dot, adjust the pin, time limit chips, share a place into Buds | `src/features/room/RoomSheet.tsx`, `src/features/room/useDestinationPicker.ts`, `src/app/share.tsx` | Offline area for the whole route, not only the destination |
| Life360 | Member rows, "I'm here", SOS | `src/features/room/MemberList.tsx`, `src/features/room/useRoomSos.ts` | Clear battery and signal state. Not: always-on circles |
| Zenly (closed in February 2023 [53]; Bump, by people from Zenly [23], and apps like Jagat [54] followed) | Faces on the map, a shareable recap card, widgets | `src/features/faces/`, `src/features/photos/RecapCard.tsx`, `src/widgets/` | A nicer end-of-trip picture to share. Not: Pops or points |
| Find My | "Tell me when they arrive", with consent | `src/features/room/useWatchAsks.ts`, `src/features/room/arrivalWatch.ts` | Make it work when the asker's app is closed |
| Glympse | Time limit, link, watch in a browser | `web/invite/watch/app.js`, room settings | Watch-only as the first choice for "Share live" |
| Partiful | Invite page with a WhatsApp preview; join on the web | `web/invite/api/join.js` | RSVP for a planned trip; a photo page for guests |
| Polarsteps | Trip history, path map, recap | `src/app/(tabs)/trips.tsx`, `src/app/trip/[id].tsx` | A recap link the group can reopen. Keep it private by default [36] |
| AllTrails Live Share | Link that ends with the trip; last seen time | `web/invite/watch/app.js` | Show battery and signal to the watcher; "started" and "arrived" notices |

## 4. Where we cannot compete well

| Area | Who is ahead | Does it matter? |
|---|---|---|
| Convenience | WhatsApp: the group is already there. No new app. | **Yes, a lot.** Buds must give something WhatsApp does not: one map, minutes, trip tools. |
| Reliability | Big apps have years of testing on many phones. Phone power saving can still stop sharing, even in Google Maps and WhatsApp [41] [43]. | **Most of all.** One frozen dot and people go back to WhatsApp. |
| Speed | Apps you already have are probably quicker to a shared map (not measured). | Somewhat. Measure time from tapping the link to seeing the map. |
| Battery | Not measured for Buds. Buds asks GPS every few seconds while sharing. | Yes for bikers and long days. Measure before changing. |
| Map quality | Google Maps has traffic and rich places. Buds uses free OpenFreeMap tiles and free routing. | Yes in Indian cities with traffic. "Open in Google Maps" covers driving. It does not fix the minutes shown to others. |
| Number of users | WhatsApp, Google, Snap, Instagram. | Only a little. Buds needs one group of friends, not a network. |
| iPhone | Almost all big apps have a real iPhone app. | Yes. A browser cannot share with the screen locked. An iPhone app is already planned for later. |
| Trust | Known names. Buds is new and is installed from a download link. | Yes. Say clearly what is stored and for how long. |
| Crash detection | Life360, CRUIZR and MileVoy say they have it [44] [39] [28]. Buds has none. | No. A half-working version is worse than none. |

One trust gap in Buds itself: positions are removed soon after a trip, and
photos after 7 days. But I found **no job that deletes ended trips, member
names or destinations** from the server. They go when a person uses "Delete my
data" (`supabase/migrations/`).

A warning from another app: in September 2026 Polarsteps had to answer a news
investigation about public trip data [36]. Even without a leak, live location
stories damage trust.

## 5. What nobody does well that Buds could own

I did not find these done well. That does not prove nobody does them.

1. **Honest live location.** "Rohan's phone stopped sharing 4 minutes ago.
   Here is why and what to do." Guides about WhatsApp and Google Maps show
   that people struggle with silent stops [41] [43]. Buds already has a start
   (`src/services/location/sharingGap.ts`).
2. **One trip for a mixed group, with no sign-up:** Android app, iPhone
   browser, same map, same safety messages.
3. **Weak network on Indian roads.** A trip that still helps with no data:
   saved map of the route, last known spots, and an SMS with your position.
   MileVoy uses Bluetooth for nearby riders [28]; that does not help when the
   group is far apart.
4. **The whole evening, then forget:** meet, travel, arrive, "got home safe",
   a few photos, and then everything goes away.
5. **Minutes for the way people really travel:** car, two-wheeler and walking
   in one group.

## 6. Ideas, ranked

Best first. **TOP** marks the eight to discuss first.

- **OTA:** ships as an app update, no new build.
- **Web:** ships with the website; no app update.
- **Build:** needs a new APK.
- "+ server" also needs a database or function change.
- Effort is a first guess from reading the code.

| # | Idea | For whom | Shown to work by | Value | Effort | Ships as |
|---|---|---|---|---|---|---|
| 1 **TOP** | Show SOS and the regroup stop on the browser page, loud and clear | Browser guests | MileVoy (SOS) [28] | High | Small | Web |
| 2 **TOP** | "Ready to go?" check: who is really sharing, whose phone may pause Buds | Whole group | New | High | Medium | OTA |
| 3 **TOP** | "Share live" opens as watch-only for the other person, as its text promises | Person going home, family | Glympse [13] | High | Small | OTA + Web |
| 4 **TOP** | "Got home at 11:42" for watchers, also as a message to send | Person going home, family | Snap Home Safe [20] | High | Small | OTA + Web + server |
| 5 **TOP** | No network: one button to send your last position by SMS | Road trips, hills | New | High | Small | OTA |
| 6 **TOP** | Walking and two-wheeler minutes (server already accepts walk and cycle; two-wheeler would be an estimate) | City meetups, India | Meet Easy [30] | High | Medium | OTA |
| 7 **TOP** | Save the map along the whole route for offline use | Road trips | Google Maps [6], MileVoy [28] | High | Medium | OTA |
| 8 **TOP** | "Send everyone's ETA" as plain text to a WhatsApp group | Host, people not in Buds | Waze, Citymapper [25] [27] | High | Small | OTA |
| 9 | One-tap replies to a status: "On my way", "Waiting", "Seen" (designed, not built) | Drivers, riders | New | High | Small | OTA |
| 10 | "Are you OK?" when someone stops for long in the middle of a route | Riders, night travel | CRUIZR [39] | High | Medium | OTA |
| 11 | Show battery level and "no signal" next to a person, with their consent | Group, watchers | AllTrails [38] | Medium | Small | OTA + Web |
| 12 | Delete ended trips and names from the server after a set time | Everyone (trust) | iSharing says it deletes location data [32] | Medium | Small | Server |
| 13 | Browser guests can send a status and "I'm here" | Browser guests | New | Medium | Small | Web |
| 14 | Regroup "here" and "next fuel stop" in one tap (designed) | Convoy leader | New | Medium | Small | OTA |
| 15 | Anyone can suggest a stop; the leader accepts | Road trips | Caravan votes [33] | Medium | Medium | OTA + server |
| 16 | Suggest "Running late?" when the ETA slips | Meetups | New | Medium | Small | OTA |
| 17 | "Leave now" reminder for a planned meet up (events already have it) | Planner | New | Medium | Small | OTA |
| 18 | "Who can see me now" in one place, with stop for all | Everyone | Instagram's status line [21] | Medium | Small | OTA |
| 19 | Replace "No limit" with a long maximum, or warn clearly | Everyone | WhatsApp's fixed limits [3] | Medium | Small | OTA + server |
| 20 | Join and invite pages in Hindi, then more languages | Friends and family in India | New | Medium | Medium | Web |
| 21 | Low data mode: send less often, smaller map use | Weak networks | New | Medium | Small | OTA |
| 22 | Convoy strip: faces in order along the route (designed) | Convoys | CRUIZR left-behind alert [39] | Medium | Medium | OTA |
| 23 | "Sweep" role for the last vehicle | Riding groups | New | Medium | Small | OTA + server |
| 24 | Big-text ride screen for a phone on a mount | Riders, drivers | Waze motorcycle mode [55] | Medium | Medium | OTA |
| 25 | Vote on a meeting place, show the fairest one (designed) | Friends choosing where | Meet Easy [30] | Medium | Large | OTA + server |
| 26 | Browser guests add and see trip photos | Guests | Partiful [14] | Medium | Medium | Web + server |
| 27 | Planned trip as a link with RSVP | Organisers | Partiful [14] | Medium | Large | OTA + Web + server |
| 28 | Private recap web link that expires | Whole group | Polarsteps [49] | Low | Medium | Web + server |
| 29 | More than 10 travellers for events | Weddings, colleges | iSharing 30 [32], Caravan 20 [33] | Low | Medium | OTA + server |
| 30 | Start and stop talk from a headset button | Riders | CRUIZR talk [39] | Medium | Large | Build |

Already on purpose for later, so not ranked here: app store release, iPhone
build, contacts discovery, and new home page text.

**Update, 31 December 2026:** the eight TOP ideas are built on the branch
`feat/top-ideas`, not released and not tried on a phone. What to know:

- 4: a watcher sees "got home" only while the page or app is open. Someone who
  closed it gets nothing by itself; the person who got home can send a message.
- 6: walking has its own routes and minutes. A two-wheeler still gets the car's
  minutes, because I found no source for a fair difference.
- 7: about 400 km of road at most, and it goes away when you leave the trip.
- Also built: seeing people as cars and scooters ([car-view.md](car-view.md)).

## 7. Five questions for the owner

**1. Who is Buds for first: city meetups or road trips?**
My recommendation: **road trips and rides with friends.** WhatsApp is good
enough for many meetups. It is weak for a moving group. Keep meetups simple.

**2. Should a trip be allowed to have no end?**
Buds offers "No limit". This is close to the always-on tracking that the
product plan rejects. My recommendation: **set a maximum of a few days** and
let the host extend.

**3. How long should the server keep a finished trip?**
My recommendation: **30 days, then delete** names, trip and destinations.
Then write this in the privacy policy, which still has blank parts.

**4. How much should a browser guest get?**
`docs/web-plan.md` says no SOS button, because it might not send. I agree for
sending. My recommendation: **let them see SOS and regroup stops now**, and
send statuses later. Keep the screen-lock warning.

**5. Do you want to change anything in "What we won't do"?**
My recommendation: **no.** I agree with all four points. Note that Life360,
Caravan and others charge money [10] [33]. That is a reason to wait, not to
copy them before people use Buds every week.

## Sources

All checked on 31 December 2026, through search results (see the note at the
top).

1. WhatsApp help, live location: https://faq.whatsapp.com/480865177351335/?cms_platform=android
2. Sharing between iPhone and Android: https://www.gpsforfamily.com/blog/share-location-iphone-android
3. Ride app maker on WhatsApp limits and battery: https://www.traxl.in/blog/best-group-ride-tracking-apps-india
4. Google Maps help, share real-time location: https://support.google.com/maps/answer/15437054?hl=en&co=GENIE.Platform%3DAndroid and https://support.google.com/maps/answer/15437054?hl=en-GB&co=GENIE.Platform%3DiOS
5. Google Maps help, sharing notifications: https://support.google.com/maps/answer/11966807?hl=en&co=GENIE.Platform%3DAndroid
6. Google Maps help, offline maps: https://support.google.com/maps/answer/6291838?hl=en&co=GENIE.Platform%3DAndroid
7. Apple, share your location: https://support.apple.com/en-us/105104
8. Apple community answer on Android: https://discussions.apple.com/thread/254489068
9. Android help, Find Hub notifications (not for link viewers): https://support.google.com/android/answer/16984593?hl=en
10. Life360, free and paid: https://www.life360.com/blog/life360-free-vs-paid
11. Life360, App Store: https://apps.apple.com/us/app/life360-stay-connected-safe/id384830320
12. Glympse, App Store: https://apps.apple.com/us/app/glympse-share-your-location/id330316698
13. Glympse, Google Play: https://play.google.com/store/apps/details?id=com.glympse.android.glympse&hl=en_US
14. Partiful, online RSVP: https://partiful.com/invitations/online-rsvp
15. Partiful help, email invites and phone login: https://help.partiful.com/en-us/articles/15525331-how-can-i-send-partiful-invites-via-email
16. Partiful home: https://partiful.com/
17. Uber, share your ride: https://www.uber.com/pl/en/blog/share-your-ride/
18. Android Authority, ways to share live location: https://www.androidauthority.com/ways-share-live-location-android-3727606/
19. Snap, arrival notifications: https://newsroom.snap.com/expanded-arrival-notifications-snap-map
20. Snap, Home Safe: https://newsroom.snap.com/introducing-home-safe-alerts
21. Business Standard, Instagram Map in India (October 2025): https://www.business-standard.com/technology/tech-news/instagram-s-map-feature-debuts-in-india-what-is-it-how-it-works-and-more-125100600853_1.html
22. TechCrunch, using Instagram Map: https://techcrunch.com/2025/08/07/how-to-use-instagram-map-and-set-your-location-sharing-preferences
23. Bump, Google Play: https://play.google.com/store/apps/details?id=co.amo.android.location&hl=en_IN (made by people from Zenly: https://apkpure.com/bump-ex-zenly-team/co.amo.android.location)
24. Bump, App Store: https://apps.apple.com/us/app/bump-real-life-is-happening/id6471519217
25. Waze help, share your drive: https://support.google.com/waze/answer/6273627?hl=en
26. Waze community thread on browser viewing: https://support.google.com/waze/thread/474218495/shared-drive-links-no-longer-offer-browser-based-tracking-on-windows-11?hl=en
27. Citymapper, share your ETA: https://citymapper.com/news/867/share-your-eta-as-you-move (apps: https://apps.apple.com/us/app/citymapper-all-live-transit/id469463298 and https://play.google.com/store/apps/details?id=com.citymapper.app.release)
28. MileVoy, convoy app: https://milevoy.com/road-trip-convoy-app/
29. MileVoy, App Store: https://apps.apple.com/us/app/milevoy-group-rides/id6817886910
30. Meet Easy, Google Play: https://play.google.com/store/apps/details?id=com.avenue.meet_easy
31. Arrivo: https://arrivolive.com/
32. iSharing Meetup: https://isharingsoft.com/isharing-meetups-temporary-group-location-sharing/
33. Caravan launch release (October 2026): https://www.prweb.com/releases/caravan-launches-to-end-the-where-are-you-group-text-302915199.html
34. Polarsteps, App Store and Google Play: https://apps.apple.com/us/app/polarsteps/id947925763 and https://play.google.com/store/apps/details?id=com.polarsteps
35. Polarsteps help, hide live location: https://support.polarsteps.com/hc/en-us/articles/34424572094482-Hide-your-live-location-on-Polarsteps
36. Polarsteps answer to Follow the Money: https://www.polarsteps.com/news/follow-the-money-response
37. AllTrails help, Live Share: https://support.alltrails.com/hc/en-us/articles/37212858771348-How-to-use-Live-Share
38. AllTrails, Live Share launch: https://www.alltrails.com/press/alltrails-launches-live-share-real-time-location-sharing
39. CRUIZR: https://www.cruizr.in/ and https://play.google.com/store/apps/details?id=com.cruizr.app&hl=en
40. WhatsApp group features, January 2026: https://alternativeto.net/news/2026/1/whatsapp-rolls-out-new-group-chat-features-member-tags-text-stickers-and-event-reminders/
41. Guide, WhatsApp live location not updating: https://www.guidingtech.com/fix-whatsapp-live-location-not-updating-on-android-and-iphone/
42. Meta, ads in the Updates tab: https://about.fb.com/news/2025/06/helping-you-find-more-channels-businesses-on-whatsapp/
43. Guide, Google Maps sharing not updating: https://www.guidingtech.com/fix-google-maps-location-sharing-not-updating/
44. Life360 support, crash detection: https://support.life360.com/hc/en-us/articles/23053468035095-Crash-Detection-Location-Sharing
45. Review analysis site, Life360 complaints: https://glotier.com/apps/life360-family-safety-gps
46. Uber, share trip status (UK): https://www.uber.com/gb/en/ride/how-it-works/share-status/
47. Partiful Plus release (October 2026): https://www.prnewswire.com/news-releases/partiful-launches-partiful-plus-subscription-with-new-customization-features-302907923.html
48. Partiful ticketing (June 2026): https://www.prnewswire.com/news-releases/partiful-launches-ticketing-bringing-paid-events-into-the-social-platform-where-people-already-make-plans-302789410.html
49. Polarsteps summer 2026 release: https://www.polarsteps.com/news/polarsteps-launches-summer-2026-release-new-tools-for-planning-privacy-and-sharing
50. Mappls, Google Play: https://play.google.com/store/apps/details?id=com.mmi.maps&hl=en_IN
51. Mappls and Arattai: https://www.analyticsinsight.net/news/mapmyindia-mappls-integrates-with-zohos-arattai-for-direct-location-navigation-in-india
52. Mappls and WhatsApp (December 2026): https://menafn.com/1112167595/Why-Cant-Whatsapp-Users-Share-Mappls-Locations-Directly-Mapmyindia-Seeks-Centres-Intervention
53. Zenly shutdown: https://alternativeto.net/news/2022/12/zenly-social-mapping-network-shutting-down-on-february-3rd-2023/
54. TechCrunch on Jagat: https://techcrunch.com/2023/12/15/jagat-location-based-social-network-focuses-on-real-life-connections-surpasses-10m-users
55. PhoneArena, Waze features (July 2026): https://www.phonearena.com/news/new-improved-features-roll-out-now-for-waze_id181810
